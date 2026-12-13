# Fujairah ERP - deployment pre-flight and post-deploy check
#
# Read-only. Starts nothing, stops nothing, writes nothing.
#
#   powershell -ExecutionPolicy Bypass -File scripts\deploy-check.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\deploy-check.ps1 -Port 3405
#
# Exits 1 if any check FAILs, so it can gate a deploy:
#   powershell -File scripts\deploy-check.ps1; if ($?) { powershell -File run-erp-3404.ps1 -Rebuild }

param(
    [int]$Port = 3404,
    [int]$MaxBackupAgeHours = 26,
    [int]$MinFreeDiskGB = 10
)

$ErrorActionPreference = 'Stop'

$Root      = Split-Path -Parent $PSScriptRoot
$DataDir   = Join-Path $Root 'data'
$DbPath    = Join-Path $DataDir 'erp.db'
$BackupDir = Join-Path $DataDir 'backups'
$Base      = "http://127.0.0.1:$Port"

$script:Fail = 0
$script:Warn = 0

function Step([string]$name, [string]$level, [string]$detail) {
    $color = switch ($level) { 'PASS' { 'Green' } 'WARN' { 'Yellow' } 'FAIL' { 'Red' } default { 'Gray' } }
    if ($level -eq 'FAIL') { $script:Fail++ } elseif ($level -eq 'WARN') { $script:Warn++ }
    Write-Host ("[{0,-4}] {1,-34} {2}" -f $level, $name, $detail) -ForegroundColor $color
}

Write-Host "FAC ERP deploy check - $Root  (port $Port)  $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')`n" -ForegroundColor Cyan

# --- Runtime ----------------------------------------------------------------
$node = try { (node --version) } catch { '' }
$major = if ($node -match 'v(\d+)') { [int]$Matches[1] } else { 0 }
if ($major -ge 20) { Step 'node' 'PASS' "$node" }
else { Step 'node' 'FAIL' "found '$node', need >= 20 LTS" }

# --- Secrets ----------------------------------------------------------------
# Values are never printed - only whether the keys are present and non-empty.
$envLocal = Join-Path $Root '.env.local'
if (Test-Path $envLocal) {
    $keys = Get-Content $envLocal | ForEach-Object {
        if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*$' -and $Matches[2] -ne '') { $Matches[1] }
    }
    foreach ($key in 'TOKEN_SECRET', 'CSRF_SECRET') {
        if ($keys -contains $key) { Step "env:$key" 'PASS' 'set (value hidden)' }
        else {
            Step "env:$key" 'FAIL' 'missing or empty - sessions/signatures break on every restart'
        }
    }
} else {
    Step 'env:.env.local' 'FAIL' "not found at $envLocal"
}

# --- Who owns the port ------------------------------------------------------
# Get-NetTCPConnection can report pid 0 behind a proxy; the command line is the
# only trustworthy way to tell `next start` from `next dev`.
$nodeProcs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'next' }

$listenerPid = 0
$conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($conn -and $conn.OwningProcess -ne 0) { $listenerPid = [int]$conn.OwningProcess }

$serving = $nodeProcs | Where-Object { $_.ProcessId -eq $listenerPid }
if (-not $serving) { $serving = $nodeProcs | Where-Object { $_.CommandLine -match "-p\s*$Port\b" } }

if (-not $serving) {
    Step "port $Port" 'WARN' 'no next process is listening - start it with .\run-erp-3404.ps1'
} else {
    foreach ($p in $serving) {
        $listenerPid = [int]$p.ProcessId
        if ($p.CommandLine -match '\bnext\s+dev\b') {
            Step "port $Port" 'FAIL' "pid $($p.ProcessId) is running next DEV - production must serve a build (netstat reports pid 0, which is why the command line is checked)"
        } else {
            Step "port $Port" 'PASS' "pid $($p.ProcessId) - next start"
        }
    }
}
# Only a dev server of THIS app shares data\erp.db and .next. Another project's
# dev server on the same machine is noise, and a warning nobody can act on trains
# everyone to skim past the warnings that matter.
$allDev = $nodeProcs | Where-Object { $_.CommandLine -match '\bnext\s+dev\b' }
$devElsewhere = $allDev | Where-Object {
    $_.CommandLine -match '-p\s*(3404|3405)\b' -or $_.CommandLine -match [regex]::Escape($Root)
}
if ($devElsewhere) {
    $other = ($devElsewhere | ForEach-Object { $_.CommandLine }) -join ' | '
    Step 'next dev (this app)' 'WARN' "an ERP dev server shares data\erp.db and .next: $other"
} elseif ($allDev) {
    $other = ($allDev | ForEach-Object { $_.CommandLine }) -join ' | '
    Step 'next dev (other projects)' 'INFO' "not this app: $other"
}

# --- Served build is current ------------------------------------------------
$buildIdPath = Join-Path $Root '.next\BUILD_ID'
if (Test-Path $buildIdPath) {
    $built = (Get-Item $buildIdPath).LastWriteTime
    $newer = Get-ChildItem -Path (Join-Path $Root 'src') -Recurse -File -Include '*.ts', '*.tsx', '*.css', '*.json' -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notmatch '\\__tests__\\' -and $_.Name -notmatch '\.(test|spec)\.' -and $_.LastWriteTime -gt $built }
    Step 'build id' 'INFO' "$((Get-Content $buildIdPath -Raw).Trim()) built $(& { $built.ToString('yyyy-MM-dd HH:mm') })"
    if ($newer) {
        $names = (($newer | Sort-Object LastWriteTime -Descending | Select-Object -First 4 | ForEach-Object { $_.FullName.Substring($Root.Length + 1) }) -join ', ')
        Step 'build freshness' 'WARN' "$($newer.Count) source file(s) newer than the build ($names) - run .\run-erp-3404.ps1 -Rebuild"
    } else {
        Step 'build freshness' 'PASS' 'no source newer than the build'
    }
} else {
    Step 'build freshness' 'FAIL' 'no .next/BUILD_ID - nothing to serve until npm run build'
}

# --- HTTP surface -----------------------------------------------------------
function Probe([string]$path, [int[]]$expected, [string]$name) {
    try {
        $resp = Invoke-WebRequest -Uri ($Base + $path) -UseBasicParsing -TimeoutSec 20 -ErrorAction Stop
        $code = [int]$resp.StatusCode
    } catch {
        $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
        if ($code -eq 0) { Step $name 'FAIL' "$path unreachable ($($_.Exception.Message))"; return }
    }
    if ($expected -contains $code) { Step $name 'PASS' "$path -> $code" }
    else { Step $name 'FAIL' "$path -> $code, expected $($expected -join '/')" }
}

if ($listenerPid) {
    try {
        $health = Invoke-RestMethod -Uri "$Base/api/health" -TimeoutSec 20
        if ($health.ok) { Step 'health' 'PASS' ($health | ConvertTo-Json -Compress -Depth 3) }
        else { Step 'health' 'FAIL' ($health | ConvertTo-Json -Compress -Depth 3) }
    } catch { Step 'health' 'FAIL' "/api/health threw $($_.Exception.Message)" }

    Probe '/' @(200) 'app shell'
    # Unauthenticated must be refused, and the refusal must be an auth error, not a 500.
    Probe '/api/projects/finance' @(401, 403) 'auth enforced'
    Probe '/api/does-not-exist'   @(404)       '404 handling'
} else {
    Step 'http checks' 'WARN' 'skipped - nothing is listening'
}

# --- Data + backup ----------------------------------------------------------
if (Test-Path $DbPath) {
    $db = Get-Item $DbPath
    Step 'erp.db' 'INFO' "$([math]::Round($db.Length/1MB,2)) MB, last written $($db.LastWriteTime.ToString('yyyy-MM-dd HH:mm'))"
    if ($db.Length -gt 500MB) { Step 'erp.db size' 'WARN' 'sql.js loads the whole file into RAM - size drives the memory ceiling' }
} else { Step 'erp.db' 'FAIL' "missing at $DbPath" }

$latest = Get-ChildItem -Path $BackupDir -Filter 'erp-*.db' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^erp-\d{8}-\d{6}\.db$' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $latest) {
    Step 'backup' 'FAIL' "no generations in $BackupDir - run npm run backup"
} else {
    $age = (Get-Date) - $latest.LastWriteTime
    if ($age.TotalHours -le $MaxBackupAgeHours) {
        Step 'backup' 'PASS' "$($latest.Name) is $([math]::Round($age.TotalHours,1)) h old"
    } else {
        Step 'backup' 'FAIL' "$($latest.Name) is $([math]::Round($age.TotalHours,1)) h old (limit $MaxBackupAgeHours h)"
    }
    Step 'backup drill' 'INFO' "test it: powershell -File scripts\restore-db.ps1 -Verify $($latest.Name)"
}

# --- Disk -------------------------------------------------------------------
$drive = (Get-Item $Root).PSDrive.Name
$free = (Get-PSDrive $drive).Free / 1GB
if ($free -ge $MinFreeDiskGB) { Step 'disk free' 'PASS' ("{0:N1} GB free on {1}:" -f $free, $drive) }
else { Step 'disk free' 'FAIL' ("{0:N1} GB free on {1}:, need $MinFreeDiskGB GB" -f $free, $drive) }

# --- Scheduled tasks --------------------------------------------------------
foreach ($task in 'FAC ERP Watchdog 3404', 'FAC ERP Nightly Backup') {
    $t = Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
    if (-not $t) { Step $task 'FAIL' 'not registered - run scripts\install-scheduled-tasks.ps1 as Administrator' }
    elseif ($t.State -eq 'Disabled') { Step $task 'WARN' "state $($t.State)" }
    else { Step $task 'PASS' "state $($t.State)" }
}

Write-Host ("`n{0} FAIL, {1} WARN" -f $script:Fail, $script:Warn) -ForegroundColor $(if ($script:Fail) { 'Red' } elseif ($script:Warn) { 'Yellow' } else { 'Green' })
exit $(if ($script:Fail) { 1 } else { 0 })
