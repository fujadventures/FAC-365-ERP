# Fujairah ERP - backup restore and restore drill
#
# A restore is the only operation in this repo that overwrites live data, so it
# is deliberately explicit:
#
#   powershell -File scripts\restore-db.ps1 -List
#       newest generations in data\backups
#
#   powershell -File scripts\restore-db.ps1 -Verify erp-20261112-020001.db
#       opens that backup read-only and reports integrity + row counts.
#       Safe: touches nothing else. This is the monthly restore drill.
#
#   powershell -File scripts\restore-db.ps1 -From erp-20261112-020001.db -Apply
#       stops the ERP, keeps a safety copy of the current database as
#       data\erp.before-restore-<stamp>.db, restores the chosen generation,
#       restarts the server and re-checks /api/health.
#       Needs Administrator (it pauses the watchdog task while it works).

param(
    [switch]$List,
    [string]$Verify = '',
    [string]$From = '',
    [switch]$Apply
)

$ErrorActionPreference = 'Stop'

$Root      = Split-Path -Parent $PSScriptRoot
$DataDir   = Join-Path $Root 'data'
$DbPath    = Join-Path $DataDir 'erp.db'
$BackupDir = Join-Path $DataDir 'backups'
$Launcher  = Join-Path $Root 'run-erp-3404.ps1'
$Port      = 3404

function Resolve-Backup([string]$name) {
    if (Test-Path $name) { return (Resolve-Path $name).Path }
    $candidate = Join-Path $BackupDir $name
    if (Test-Path $candidate) { return $candidate }
    throw "No such backup: $name (looked in $BackupDir)"
}

function Get-BackupChildren {
    if (-not (Test-Path $BackupDir)) { return @() }
    Get-ChildItem -Path $BackupDir -Filter 'erp-*.db' |
        Where-Object { $_.Name -match '^erp-\d{8}-\d{6}\.db$' } |
        Sort-Object LastWriteTime -Descending
}

if ($List -or (-not $Verify -and -not $Apply)) {
    $children = Get-BackupChildren
    if ($children.Count -eq 0) {
        Write-Host "No database generations in $BackupDir - run: npm run backup" -ForegroundColor Yellow
    } else {
        Write-Host "Latest $($children.Count) generations in $BackupDir" -ForegroundColor Cyan
        $children | Select-Object -First 14 Name,
            @{n='MB';e={[math]::Round($_.Length/1MB,2)}}, LastWriteTime | Format-Table -AutoSize
    }
    if (-not $List) { Write-Host "`nNothing was changed. Use -Verify <name> for a drill or -From <name> -Apply to restore." -ForegroundColor Yellow }
    exit 0
}

if ($Verify) {
    $file = Resolve-Backup $Verify
    & node (Join-Path $Root 'scripts\verify-db.mjs') $file
    if ($LASTEXITCODE -ne 0) { throw "Verification failed for $file" }
    Write-Host "Restore drill passed: $file is a usable database. Nothing was written." -ForegroundColor Green
    exit 0
}

if (-not $Apply) { throw 'Refusing to restore without -Apply.' }
if (-not $From)  { throw 'Refusing to restore without -From <backup>.' }

$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()
    ).IsInRole([Security.Principal.WindowsBuiltInRole] 'Administrator')
if (-not $isAdmin) { throw 'Restoring live data requires an Administrator shell.' }

$source = Resolve-Backup $From
& node (Join-Path $Root 'scripts\verify-db.mjs') $source
if ($LASTEXITCODE -ne 0) { throw "Refusing to restore a backup that does not verify: $source" }

$stamp  = Get-Date -Format 'yyyyMMdd-HHmmss'
$safety = Join-Path $DataDir "erp.before-restore-$stamp.db"
$watchdog = Get-ScheduledTask -TaskName 'FAC ERP Watchdog 3404' -ErrorAction SilentlyContinue

Write-Host "Pausing the watchdog so it cannot restart the server mid-restore." -ForegroundColor Cyan
if ($watchdog) { Disable-ScheduledTask -TaskName $watchdog.TaskName | Out-Null }

try {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($conn) {
        Write-Host "Stopping ERP (pid $($conn.OwningProcess))." -ForegroundColor Yellow
        Stop-Process -Id $conn.OwningProcess -Force
        Start-Sleep -Seconds 3
    }

    if (Test-Path $DbPath) {
        Copy-Item -Path $DbPath -Destination $safety -Force
        Write-Host "Safety copy of the live database: $safety" -ForegroundColor Green
    } else {
        Write-Host "No live erp.db present - nothing to safeguard." -ForegroundColor Yellow
    }

    Copy-Item -Path $source -Destination $DbPath -Force
    Write-Host "Restored $(Split-Path -Leaf $source) over $DbPath" -ForegroundColor Green

    & $Launcher
    Start-Sleep -Seconds 6
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 20
    Write-Host ("Health after restore: " + ($health | ConvertTo-Json -Compress)) -ForegroundColor Cyan
} finally {
    if ($watchdog) { Enable-ScheduledTask -TaskName $watchdog.TaskName | Out-Null; Write-Host 'Watchdog re-enabled.' -ForegroundColor Green }
}

Write-Host "`nDone. If this is wrong, restore the safety copy the same way: -From $(Split-Path -Leaf $safety) -Apply" -ForegroundColor Yellow
