# Fujairah ERP — Full Setup for Target PC (192.168.60.143)
# Run this as Administrator on the PC that will host the ERP

$ErrorActionPreference = "Stop"
$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$hostname = hostname
$ip = "192.168.60.143"

Write-Host "=======================================" -ForegroundColor Cyan
Write-Host " Fujairah ERP - Production Setup" -ForegroundColor Cyan
Write-Host " Target PC: $hostname ($ip)" -ForegroundColor Cyan
Write-Host "=======================================" -ForegroundColor Cyan
Write-Host ""

# ── Step 1: Check Node.js ──
Write-Host "[1/5] Checking Node.js..." -ForegroundColor Yellow
try {
    $nodeVer = node -v
    Write-Host "  Node.js $nodeVer detected" -ForegroundColor Green
} catch {
    Write-Host "  Node.js not found. Download from https://nodejs.org (v20+ LTS)" -ForegroundColor Red
    Write-Host "  After installing, run this script again."
    Read-Host "Press Enter after installing Node.js"
}

# ── Step 2: Install dependencies ──
Write-Host "[2/5] Installing dependencies..." -ForegroundColor Yellow
Set-Location $projectDir
npm install --production
if ($?) { Write-Host "  Done" -ForegroundColor Green }

# ── Step 3: Create production environment ──
Write-Host "[3/5] Setting up environment..." -ForegroundColor Yellow
@"
SMTP_HOST=smtp.office365.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=info@fujairahadventures.ae
SMTP_PASSWORD=Fac@2025**
SMTP_FROM=info@fujairahadventures.ae
SMTP_FROM_NAME=Fujairah ERP System
TOKEN_SECRET=6aaa838ffea388b259265172393ea6447628cbdede77dc75b00a04376d4b338c67a0d47da12d7cbdad027b0aa31a9df5
CSRF_SECRET=bb34f71e8c2a9d4f6e1b3c5a7d9f0e2c4a6b8d0f1e3c5a7b9d1f3e5a7c9b1d3
NODE_ENV=production
HOST=0.0.0.0
PORT=3000
"@ | Out-File -FilePath ".env.local" -Encoding ASCII
Write-Host "  .env.local created" -ForegroundColor Green

# ── Step 4: Open firewall ──
Write-Host "[4/5] Opening firewall port 3000..." -ForegroundColor Yellow
$ruleName = "ERP Server 3000"
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if (-not $existing) {
    netsh advfirewall firewall add rule name="$ruleName" dir=in action=allow protocol=TCP localport=3000 | Out-Null
    Write-Host "  Firewall rule added" -ForegroundColor Green
} else {
    Write-Host "  Firewall rule already exists" -ForegroundColor Green
}

# ── Step 5: Build ──
Write-Host "[5/5] Building for production..." -ForegroundColor Yellow
npm run build
if ($?) {
    Write-Host "  Build successful!" -ForegroundColor Green
}

# ── Done ──
Write-Host ""
Write-Host "=======================================" -ForegroundColor Cyan
Write-Host " SETUP COMPLETE!" -ForegroundColor Green
Write-Host "=======================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "To start the server:" -ForegroundColor White
Write-Host "  $env:NODE_ENV='production'; npm run start" -ForegroundColor Yellow
Write-Host ""
Write-Host "Access locally:  http://localhost:3000" -ForegroundColor Yellow
Write-Host "Access on network: http://$ip`:3000" -ForegroundColor Yellow
Write-Host ""
Write-Host "IMPORTANT NEXT STEPS:" -ForegroundColor Cyan
Write-Host "1. Set static IP on this PC:" -ForegroundColor White
Write-Host "   IP: $ip" -ForegroundColor Gray
Write-Host "   Subnet: 255.255.255.0" -ForegroundColor Gray
Write-Host "   Gateway: 192.168.60.1" -ForegroundColor Gray
Write-Host ""
Write-Host "2. Set up DuckDNS:" -ForegroundColor White
Write-Host "   Run: .\setup-duckdns.ps1" -ForegroundColor Yellow
Write-Host ""
Write-Host "3. Port forward on router:" -ForegroundColor White
Write-Host "   Forward port 3000 -> $ip`:3000" -ForegroundColor Gray
Write-Host ""
Write-Host "4. Start server (hidden background):" -ForegroundColor White
Write-Host "   Run: .\start-hidden.vbs" -ForegroundColor Yellow
