# Fujairah ERP - Production Startup Script
#
# Thin wrapper around the single production launcher. This keeps one code
# path for the port, lock and log handling (the old script started a second
# server on :3000 and duplicated firewall rules).
#
#   .\start-production.ps1            start if not already running
#   .\start-production.ps1 -Rebuild   rebuild and restart

param(
    [switch]$Rebuild
)

$ErrorActionPreference = "Stop"
$launcher = Join-Path $PSScriptRoot "run-erp-3404.ps1"

Write-Host "=== Fujairah ERP Production Server ===" -ForegroundColor Cyan
Write-Host "Local:   http://localhost:3404" -ForegroundColor Yellow
Write-Host "Network: http://<this-host-LAN-ip>:3404" -ForegroundColor Yellow
Write-Host "Public:  configure once with .\setup-duckdns.ps1 (HTTPS)" -ForegroundColor Yellow
Write-Host ""

if ($Rebuild) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $launcher -Rebuild
} else {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $launcher
}
exit $LASTEXITCODE
