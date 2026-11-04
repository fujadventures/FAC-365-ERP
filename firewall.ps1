# Fujairah ERP - firewall rules
#
# LAN clients reach the ERP directly on 3404. Internet clients must go through
# the HTTPS reverse proxy (setup-duckdns.ps1) on 80/443, so 3404 is scoped to
# the local subnet instead of being world-open.

if (-NOT ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole] "Administrator")) {
    Start-Process -Verb RunAs -FilePath "powershell.exe" -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    exit
}

$ErrorActionPreference = "SilentlyContinue"

# Remove the old world-open rules from the previous launcher.
Get-NetFirewallRule -DisplayName "ERP 3000","ERP Server 3000" | Remove-NetFirewallRule
Get-NetFirewallRule -DisplayName "FAC ERP LAN 3404","FAC ERP HTTP 80","FAC ERP HTTPS 443" | Remove-NetFirewallRule

New-NetFirewallRule -DisplayName "FAC ERP LAN 3404" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3404 -RemoteAddress LocalSubnet -Profile Any | Out-Null
New-NetFirewallRule -DisplayName "FAC ERP HTTP 80" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 80 -Profile Any | Out-Null
New-NetFirewallRule -DisplayName "FAC ERP HTTPS 443" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 443 -Profile Any | Out-Null

Write-Host "Firewall configured:" -ForegroundColor Green
Write-Host "  3404  -> local subnet only" -ForegroundColor Gray
Write-Host "  80/443 -> HTTPS reverse proxy" -ForegroundColor Gray
Write-Host ""
Read-Host "Press Enter to close"
