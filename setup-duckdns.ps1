# Fujairah ERP - Public HTTPS setup (DuckDNS + Caddy)
#
# Run once as Administrator on the ERP host.
#
# What this does:
#   1. Stores the DuckDNS token in a SYSTEM-only file and refreshes the
#      dynamic DNS record every 5 minutes.
#   2. Installs Caddy (if missing) and runs it as a startup task to terminate
#      TLS on :80/:443 and reverse-proxy to the ERP on 127.0.0.1:3404.
#   3. Opens only 80/443 to the internet; port 3404 stays LAN-only.
#
# The old script advertised http://<domain>:3000, which sent passwords and
# bearer tokens in clear text and silently broke Secure cookies.

# --- Elevation check --------------------------------------------------------
if (-NOT ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole] "Administrator")) {
    Start-Process -Verb RunAs -FilePath "powershell.exe" -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    exit
}

$ErrorActionPreference = "Stop"

Write-Host "=== Fujairah ERP - HTTPS (DuckDNS + Caddy) ===" -ForegroundColor Cyan
Write-Host ""

$domain = (Read-Host "DuckDNS subdomain (the part before .duckdns.org)").Trim()
$token  = (Read-Host "DuckDNS token (from duckdns.org)").Trim()

if (-not $domain -or -not $token) {
    Write-Host "Domain and token are required." -ForegroundColor Red
    exit 1
}

$configDir = Join-Path $env:ProgramData "FAC-ERP"
New-Item -ItemType Directory -Force -Path $configDir | Out-Null
$tokenFile = Join-Path $configDir "duckdns.token"
$updaterPath = Join-Path $configDir "duckdns-updater.ps1"
$caddyfile = Join-Path $configDir "Caddyfile"

# --- Token file, SYSTEM/Administrators only --------------------------------
Set-Content -Path $tokenFile -Value $token -Encoding ASCII -NoNewline
icacls $tokenFile /inheritance:r /grant:r "SYSTEM:(R)" "Administrators:(R)" | Out-Null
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
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$updaterPath`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Write-Host "DuckDNS updater task registered (every 5 minutes)." -ForegroundColor Green

# --- Caddy -----------------------------------------------------------------
$caddy = (Get-Command caddy.exe -ErrorAction SilentlyContinue).Source
if (-not $caddy) {
    $candidates = @(
        (Join-Path $env:ProgramFiles "Caddy\caddy.exe"),
        (Join-Path ${env:ProgramFiles(x86)} "Caddy\caddy.exe")
    ) | Where-Object { $_ -and (Test-Path $_) }
    if ($candidates.Count -gt 0) { $caddy = $candidates[0] }
}

if (-not $caddy) {
    Write-Host "Caddy is not installed. Installing with winget..." -ForegroundColor Yellow
    try {
        winget install --id CaddyServer.Caddy -e --accept-source-agreements --accept-package-agreements --silent
        $caddy = (Get-Command caddy.exe -ErrorAction SilentlyContinue).Source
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

# --- Firewall: public 80/443 only, ERP port LAN-only -----------------------
Get-NetFirewallRule -DisplayName "ERP Server 3000","ERP 3000" -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
Get-NetFirewallRule -DisplayName "FAC ERP LAN 3404" -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue

New-NetFirewallRule -DisplayName "FAC ERP HTTP 80" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 80 -Profile Any | Out-Null
New-NetFirewallRule -DisplayName "FAC ERP HTTPS 443" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 443 -Profile Any | Out-Null
New-NetFirewallRule -DisplayName "FAC ERP LAN 3404" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3404 -RemoteAddress LocalSubnet -Profile Any | Out-Null

Write-Host ""
Write-Host "Done. Public URL: https://$domain.duckdns.org" -ForegroundColor Cyan
Write-Host "Port 3404 is restricted to the local subnet; internet traffic goes through Caddy on 443." -ForegroundColor Cyan
Write-Host "Allow a few minutes for the certificate to be issued." -ForegroundColor Yellow
