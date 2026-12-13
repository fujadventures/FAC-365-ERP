param(
  [switch]$Strict
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$fail = @()
$warn = @()

function Ok($m){ Write-Host "[OK]  $m" -ForegroundColor Green }
function Bad($m){ Write-Host "[BAD] $m" -ForegroundColor Red; $script:fail += $m }
function Warn($m){ Write-Host "[WARN] $m" -ForegroundColor Yellow; $script:warn += $m }

Write-Host "FAC 360 ERP production preflight`n"

# Env/secrets
if (Test-Path '.env.local') { Ok '.env.local exists (not tracked by git)' } else { Warn '.env.local not found; ensure env vars are set in host/service' }
$trackedEnv = git ls-files -- '.env' '.env.local' '.env.production' '.env.development'
if ($trackedEnv) { Bad "Env file tracked by git: $trackedEnv" } else { Ok 'No env files tracked by git' }

# Required secrets in env (best-effort local check)
$envText = if (Test-Path '.env.local') { Get-Content '.env.local' -Raw } else { '' }
foreach ($name in 'TOKEN_SECRET','CSRF_SECRET') {
  if ($envText -match "(?m)^$name=.+") { Ok "$name is set in .env.local" }
  elseif ([Environment]::GetEnvironmentVariable($name)) { Ok "$name is set in environment" }
  else { Bad "$name is missing (required in production)" }
}
if ($envText -match '(?m)^ALLOW_SEED=1') { Bad 'ALLOW_SEED=1 is set; disable for production' } else { Ok 'ALLOW_SEED is not enabled' }

# Build/audit/auth coverage
Write-Host "`nChecks you should run before release:" -ForegroundColor Cyan
Write-Host "  npm audit --omit=dev --audit-level=high"
Write-Host "  npm run build"
Write-Host "  npx vitest run src/__tests__/ApiAuthCoverage.test.ts"
Write-Host "  gitleaks detect --source . --verbose"

# Backups
if (Test-Path 'scripts/backup-db.ps1') { Ok 'Backup script exists (scripts/backup-db.ps1)' } else { Bad 'Backup script missing' }
if (Test-Path 'data/erp.db') { Ok 'data/erp.db exists' } else { Warn 'data/erp.db not found in workspace (ok if using ERP_DATA_DIR on server)' }

# Health endpoint (if running)
try {
  $r = Invoke-WebRequest -Uri 'http://localhost:3404/api/health' -UseBasicParsing -TimeoutSec 5
  if ($r.StatusCode -eq 200) { Ok 'Local health endpoint responded 200 on :3404' } else { Warn "Health endpoint returned $($r.StatusCode)" }
} catch { Warn 'Local health endpoint not reachable on :3404 (ok if server not running here)' }

Write-Host "`nSummary:" -ForegroundColor Cyan
Write-Host "  Failures: $($fail.Count)"
Write-Host "  Warnings: $($warn.Count)"
if ($fail.Count -gt 0) { exit 1 }
if ($Strict -and $warn.Count -gt 0) { exit 2 }
exit 0
