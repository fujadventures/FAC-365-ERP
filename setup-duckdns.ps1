# Fujairah ERP — DuckDNS Auto-Updater Setup
# Run this once on the target PC (192.168.60.143) as Administrator

Write-Host "=== Fujairah ERP — DuckDNS Setup ===" -ForegroundColor Cyan
Write-Host ""

$domain = Read-Host "Enter your DuckDNS domain (e.g., fujairaherp)"
$token = Read-Host "Enter your DuckDNS token (from duckdns.org)"

if (-not $domain -or -not $token) {
    Write-Host "Domain and token are required." -ForegroundColor Red
    exit 1
}

# Create the updater script
$updaterPath = "$env:USERPROFILE\duckdns-updater.ps1"
@"
`$domain = "$domain"
`$token = "$token"
try {
    `$ip = (Invoke-WebRequest -Uri "https://api.ipify.org" -UseBasicParsing -TimeoutSec 5).Content
    `$url = "https://www.duckdns.org/update?domains=`$domain&token=`$token&ip=`$ip"
    Invoke-WebRequest -Uri `$url -UseBasicParsing -TimeoutSec 5 | Out-Null
    Write-Host "DuckDNS updated: `$domain -> `$ip" -ForegroundColor Green
} catch {
    Write-Host "DuckDNS update failed: `$_" -ForegroundColor Red
}
"@ | Out-File -FilePath $updaterPath -Encoding ASCII

Write-Host "Updater script created at: $updaterPath" -ForegroundColor Green

# Test it once
Write-Host "Testing update..." -ForegroundColor Yellow
& $updaterPath

# Create scheduled task (every 5 minutes)
$taskName = "DuckDNS-Updater-$domain"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$updaterPath`""
$trigger = New-ScheduledTaskTrigger -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 365) -At (Get-Date) -Once
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

try {
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force
    Write-Host ""
    Write-Host "Scheduled task created: $taskName (runs every 5 minutes)" -ForegroundColor Green
    Write-Host "Your ERP will always be accessible at: http://$domain.duckdns.org:3000" -ForegroundColor Cyan
} catch {
    Write-Host "Failed to create scheduled task. Run as Administrator." -ForegroundColor Red
    Write-Host "Manual: Open Task Scheduler, create task to run '$updaterPath' every 5 min" -ForegroundColor Yellow
}
