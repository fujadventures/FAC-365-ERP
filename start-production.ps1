# Fujairah ERP - Production Startup Script
# Run this as Administrator

Write-Host "=== Fujairah ERP Production Server ===" -ForegroundColor Cyan

# Set production environment
$env:NODE_ENV = "production"
$env:HOST = "0.0.0.0"
$env:PORT = "3000"

Write-Host "Starting server on http://0.0.0.0:3000" -ForegroundColor Green
Write-Host "Local access:  http://localhost:3000" -ForegroundColor Yellow
Write-Host "Network access: http://192.168.60.140:3000" -ForegroundColor Yellow
Write-Host ""

# Open firewall if not already open
$rule = Get-NetFirewallRule -DisplayName "ERP Server 3000" -ErrorAction SilentlyContinue
if (-not $rule) {
    Write-Host "Adding firewall rule for port 3000..." -ForegroundColor Yellow
    netsh advfirewall firewall add rule name="ERP Server 3000" dir=in action=allow protocol=TCP localport=3000
}

npm run start
