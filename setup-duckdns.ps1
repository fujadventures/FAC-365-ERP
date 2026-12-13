# Fujairah ERP - Public HTTPS setup (DuckDNS + Caddy)
#
#   .\setup-duckdns.ps1 -Check                        read-only: what is ready, what is missing
#   .\setup-duckdns.ps1 -Domain fac-erp -Token ***    configure (asks to run as Administrator)
#   .\setup-duckdns.ps1 ... -AllowPublic              also open 80/443 to the internet
#
# What this does:
#   1. Stores the DuckDNS token in a SYSTEM-only file and refreshes the
#      dynamic DNS record every 5 minutes.
#   2. Installs Caddy (if missing) and runs it as a startup task to terminate
#      TLS on :80/:443 and reverse-proxy to the ERP on 127.0.0.1:3404.
#   3. Firewall: 3404 always stays LAN-only. 80/443 reach the internet only
#      with -AllowPublic, because publishing an ERP whose accounts still use
#      the default password cannot be un-seen once a bot finds it.
#
# The old script advertised http://<domain>:3000, which sent passwords and
# bearer tokens in clear text and silently broke Secure cookies.

param(
    [string]$Domain,
    [string]$Token,
    [switch]$Check,
    [switch]$AllowPublic
)

$ErpPort = 3404
$configDir = Join-Path $env:ProgramData "FAC-ERP"

function Test-Admin {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    return (New-Object Security.Principal.WindowsPrincipal($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-PublicIp {
    try { return (Invoke-WebRequest -Uri "https://api.ipify.org" -UseBasicParsing -TimeoutSec 10).Content.Trim() }
    catch { return "" }
}

# A shared address is not reachable from outside, so DuckDNS alone cannot work.
function Get-ReachabilityProblem([string]$ip) {
    if (-not $ip) { return "unknown - this host could not reach api.ipify.org" }
    if ($ip -match "^(10\.|192\.168\.)|^172\.(1[6-9]|2[0-9]|3[01])\.|^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.") {
        return "the ISP gives a shared address ($ip). Inbound 443 will never arrive; ask for a public IP or use an outbound tunnel instead."
    }
    return ""
}

function Get-CaddyPath {
    $found = (Get-Command caddy.exe -ErrorAction SilentlyContinue).Source
    if ($found) { return $found }
    $candidates = @(
        (Join-Path $env:ProgramFiles "Caddy\caddy.exe"),
        (Join-Path ${env:ProgramFiles(x86)} "Caddy\caddy.exe"),
        (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\caddy.exe")
    ) | Where-Object { $_ -and (Test-Path $_) }
    if ($candidates.Count -gt 0) { return $candidates[0] }
    # winget installs Caddy as a portable package, and a freshly added PATH
    # entry is not visible to the session that installed it.
    $packageRoot = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages"
    if (Test-Path $packageRoot) {
        $package = Get-ChildItem -Path $packageRoot -Recurse -Filter "caddy.exe" -ErrorAction SilentlyContinue |
            Select-Object -First 1
        if ($package) { return $package.FullName }
    }
    return ""
}

function Line([string]$label, [string]$value, [string]$state) {
    $mark = switch ($state) {
        "ok" { "[ok]  " }
        "warn" { "[warn]" }
        "fail" { "[FAIL]" }
        default { "[info]" }
    }
    Write-Host ("{0} {1,-30} {2}" -f $mark, $label, $value)
}

function Pick($condition, [string]$whenTrue, [string]$whenFalse) {
    if ($condition) { return $whenTrue }
    return $whenFalse
}

# --- Read-only pre-flight ---------------------------------------------------
if ($Check) {
    Write-Host "=== Fujairah ERP - public HTTPS readiness ===" -ForegroundColor Cyan
    $ip = Get-PublicIp
    Line "public IP seen outside" (Pick ([bool]$ip) $ip "unavailable") (Pick ([bool]$ip) "ok" "fail")
    $problem = Get-ReachabilityProblem $ip
    if ($problem) { Line "reachable from internet" $problem "fail" }
    else { Line "reachable from internet" "yes, once the router forwards 443 here" "ok" }

    $lan = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -like "192.168.*" -or $_.IPAddress -like "10.*" } |
        Select-Object -First 1).IPAddress
    $gateway = (Get-NetRoute -DestinationPrefix "0.0.0.0/0" -ErrorAction SilentlyContinue | Select-Object -First 1).NextHop
    Line "this host on the LAN" (Pick ([bool]$lan) "$lan via gateway $gateway" "not found") "info"

    foreach ($port in 80, 443) {
        $used = (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Measure-Object).Count
        Line "port $port" (Pick ([bool]$used) "already in use by another service" "free for Caddy") (Pick ([bool]$used) "fail" "ok")
    }
    $healthy = $false
    try { $healthy = [bool](Invoke-RestMethod -Uri "http://127.0.0.1:$ErpPort/api/health" -TimeoutSec 6).ok } catch { $healthy = $false }
    Line "ERP on port $ErpPort" (Pick $healthy "healthy" "not answering /api/health - run .\run-erp-3404.ps1") (Pick $healthy "ok" "fail")

    $caddy = Get-CaddyPath
    Line "Caddy" (Pick ([bool]$caddy) $caddy "not installed - this script installs it with winget") (Pick ([bool]$caddy) "ok" "warn")

    $tokenFile = Join-Path $configDir "duckdns.token"
    $hasToken = Test-Path $tokenFile
    Line "DuckDNS token on file" (Pick $hasToken "yes" "no - claim a subdomain at duckdns.org, then pass -Token") (Pick $hasToken "ok" "warn")

    $savedDomain = ""
    $caddyfile = Join-Path $configDir "Caddyfile"
    if (Test-Path $caddyfile) {
        $match = [regex]::Match((Get-Content $caddyfile -Raw), "([a-z0-9-]+)\.duckdns\.org")
        if ($match.Success) { $savedDomain = $match.Groups[1].Value }
    }
    Line "domain configured" (Pick ([bool]$savedDomain) "https://$savedDomain.duckdns.org" "none yet") "info"

    foreach ($task in "DuckDNS-Updater", "FAC ERP Caddy HTTPS") {
        $found = Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -like "*$task*" } | Select-Object -First 1
        $state = "not registered"
        if ($found) { $state = [string]$found.State }
        Line "task $task" $state (Pick ([bool]$found) "ok" "warn")
    }
    $httpsRule = Get-NetFirewallRule -DisplayName "FAC ERP HTTPS 443" -ErrorAction SilentlyContinue | Select-Object -First 1
    $scope = "no - LAN only until -AllowPublic is used"
    if ($httpsRule -and $httpsRule.Enabled -eq "True") {
        $remote = (Get-NetFirewallAddressFilter -InputObject $httpsRule -ErrorAction SilentlyContinue).RemoteAddress
        if (-not $remote -or ($remote -join "") -match "Any") { $scope = "yes, port 443 accepts internet traffic" }
    }
    Line "443 to the internet" $scope "info"

    Write-Host ""
    Write-Host "Steps that belong to a person, not to this script:" -ForegroundColor Cyan
    Write-Host "  1. https://www.duckdns.org - sign in, claim a subdomain, copy its token."
    Write-Host "  2. On the router ($gateway) - forward TCP 443 to ${lan}:443."
    Write-Host "  3. Change every ERP password before -AllowPublic, if any account is still on the default."
    exit 0
}

# --- Elevation check --------------------------------------------------------
if (-not (Test-Admin)) {
    $forward = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$PSCommandPath`"")
    if ($Domain) { $forward += @("-Domain", $Domain) }
    if ($Token) { $forward += @("-Token", "`"$Token`"") }
    if ($AllowPublic) { $forward += "-AllowPublic" }
    try {
        Start-Process -Verb RunAs -Wait -FilePath "powershell.exe" -ArgumentList $forward | Out-Null
    } catch {
        Write-Host "Elevation was declined, so nothing changed. Accept the Windows prompt, or run this file from a PowerShell that says Administrator." -ForegroundColor Red
        exit 1
    }
    exit 0
}

$ErrorActionPreference = "Stop"

Write-Host "=== Fujairah ERP - HTTPS (DuckDNS + Caddy) ===" -ForegroundColor Cyan
Write-Host ""

if (-not $Domain) { $Domain = Read-Host "DuckDNS subdomain (the part before .duckdns.org)" }
if (-not $Token) { $Token = Read-Host "DuckDNS token (from duckdns.org)" }
$domain = $Domain.Trim()
$token = $Token.Trim()

if (-not $domain -or -not $token) {
    Write-Host "Domain and token are required." -ForegroundColor Red
    exit 1
}

New-Item -ItemType Directory -Force -Path $configDir | Out-Null
# The elevated window closes as soon as it finishes, so the run has to be
# readable afterwards.
try { Start-Transcript -Path (Join-Path $configDir "setup-duckdns.log") -Force | Out-Null } catch { }
$tokenFile = Join-Path $configDir "duckdns.token"
$updaterPath = Join-Path $configDir "duckdns-updater.ps1"
$caddyfile = Join-Path $configDir "Caddyfile"

$problem = Get-ReachabilityProblem (Get-PublicIp)
if ($problem) {
    Write-Host "WARNING: $problem" -ForegroundColor Yellow
    Write-Host "The record and Caddy are still configured, but the public URL will time out." -ForegroundColor Yellow
}

# --- Token file, SYSTEM/Administrators only --------------------------------
# Re-running has to work: the previous file was granted Administrators read
# only, which locked every later run out of its own secret.
if (Test-Path $tokenFile) {
    try { Remove-Item $tokenFile -Force -ErrorAction Stop } catch { icacls $tokenFile /reset | Out-Null }
}
Set-Content -Path $tokenFile -Value $token -Encoding ASCII -NoNewline
icacls $tokenFile /inheritance:r /grant:r "SYSTEM:(R)" "Administrators:(F)" | Out-Null
Write-Host "Token stored at $tokenFile (SYSTEM read-only)." -ForegroundColor Green

# --- DuckDNS updater --------------------------------------------------------
@"
`$ErrorActionPreference = 'SilentlyContinue'
`$domain = '$domain'
`$token = (Get-Content '$tokenFile' -Raw).Trim()
try {
    `$ip = (Invoke-WebRequest -Uri 'https://api.ipify.org' -UseBasicParsing -TimeoutSec 10).Content.Trim()
    `$url = "https://www.duckdns.org/update?domains=`$domain&token=`$token&ip=`$ip"
    Invoke-WebRequest -Uri `$url -UseBasicParsing -TimeoutSec 10 | Out-Null
} catch {
    Add-Content -Path (Join-Path '$configDir' 'duckdns.log') -Value ("[{0}] update failed: {1}" -f (Get-Date -Format s), `$_)
}
"@ | Out-File -FilePath $updaterPath -Encoding ASCII

$taskName = "DuckDNS-Updater-$domain"
# This machine may already refresh the same record (an older .bat task). Two
# updaters for one domain just hide which one is failing.
$alreadyUpdating = $false
foreach ($existing in (Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -like "DuckDNS*" })) {
    foreach ($a in $existing.Actions) {
        $text = "$($a.Execute) $($a.Arguments)"
        if ($text -match [regex]::Escape($domain)) { $alreadyUpdating = $true }
        if ($a.Execute -match "\.bat$" -and (Test-Path $a.Execute) -and ((Get-Content $a.Execute -Raw) -match [regex]::Escape($domain))) { $alreadyUpdating = $true }
    }
}

$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

if ($alreadyUpdating) {
    Write-Host "An updater for $domain is already scheduled - keeping the existing one." -ForegroundColor Yellow
} else {
    $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$updaterPath`""
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    Write-Host "DuckDNS updater task registered (every 5 minutes)." -ForegroundColor Green
}

# --- Caddy -----------------------------------------------------------------
$caddy = Get-CaddyPath

if (-not $caddy) {
    Write-Host "Caddy is not installed. Installing with winget..." -ForegroundColor Yellow
    try {
        winget install --id CaddyServer.Caddy -e --accept-source-agreements --accept-package-agreements --silent
        $caddy = Get-CaddyPath
    } catch {
        Write-Host "Automatic install failed." -ForegroundColor Red
    }
}

if (-not $caddy) {
    Write-Host ""
    Write-Host "Install Caddy manually, then re-run this script:" -ForegroundColor Yellow
    Write-Host "  https://caddyserver.com/docs/install#windows" -ForegroundColor Yellow
    exit 1
}

@"
{
    email admin@fujairahadventures.ae
}

$domain.duckdns.org {
    encode gzip
    reverse_proxy 127.0.0.1:3404
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "strict-origin-when-cross-origin"
    }
}
"@ | Out-File -FilePath $caddyfile -Encoding ASCII

$caddyTask = "FAC ERP Caddy HTTPS"
$caddyAction = New-ScheduledTaskAction -Execute $caddy -Argument "run --config `"$caddyfile`" --adapter caddyfile"
$caddyTrigger = New-ScheduledTaskTrigger -AtStartup
$caddyPrincipal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName $caddyTask -Action $caddyAction -Trigger $caddyTrigger -Principal $caddyPrincipal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $caddyTask

# --- Firewall --------------------------------------------------------------
Get-NetFirewallRule -DisplayName "ERP Server 3000", "ERP 3000" -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
Get-NetFirewallRule -DisplayName "FAC ERP LAN 3404" -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
Get-NetFirewallRule -DisplayName "FAC ERP HTTP 80", "FAC ERP HTTPS 443" -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue

New-NetFirewallRule -DisplayName "FAC ERP LAN 3404" -Direction Inbound -Action Allow -Protocol TCP -LocalPort $ErpPort -RemoteAddress LocalSubnet -Profile Any | Out-Null

if ($AllowPublic) {
    New-NetFirewallRule -DisplayName "FAC ERP HTTP 80" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 80 -Profile Any | Out-Null
    New-NetFirewallRule -DisplayName "FAC ERP HTTPS 443" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 443 -Profile Any | Out-Null
    Write-Host "80/443 now accept traffic from the internet." -ForegroundColor Yellow
} else {
    New-NetFirewallRule -DisplayName "FAC ERP HTTP 80" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 80 -RemoteAddress LocalSubnet -Profile Any | Out-Null
    New-NetFirewallRule -DisplayName "FAC ERP HTTPS 443" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 443 -RemoteAddress LocalSubnet -Profile Any | Out-Null
    Write-Host ""
    Write-Host "80/443 were left LAN-only, so nothing is published yet." -ForegroundColor Cyan
    Write-Host "Change every ERP password, then re-run with -AllowPublic to open the address." -ForegroundColor Cyan
}

Write-Host ""
Write-Host "Public URL: https://$domain.duckdns.org" -ForegroundColor Cyan
Write-Host "Port $ErpPort stays LAN-only; internet traffic goes through Caddy on 443." -ForegroundColor Cyan
Write-Host "Router: forward TCP 443 to this machine, otherwise the URL times out from outside." -ForegroundColor Yellow
Write-Host "Allow a few minutes for the certificate to be issued." -ForegroundColor Yellow
try { Stop-Transcript | Out-Null } catch { }
