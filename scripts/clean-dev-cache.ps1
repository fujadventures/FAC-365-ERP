# Clean the Next.js dev build cache and the design-check build folder.
#
# Usage (from the project root):
#   powershell -ExecutionPolicy Bypass -File .\scripts\clean-dev-cache.ps1
#
# What it does:
#   - Stops with an error if the dev server is still running on port 3405.
#   - Deletes .next/cache (Turbopack dev cache) and .next-check (design check build).
#   - Leaves .next, node_modules, src, data, and everything else untouched.
#
# Run it only when the dev server is stopped. The cache rebuilds on the next
# "npm run dev", so the first start after cleaning is slower.

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# 1. Refuse to run while the dev server is up.
$listeners = Get-NetTCPConnection -LocalPort 3405 -State Listen -ErrorAction SilentlyContinue
if ($listeners) {
    $pids = ($listeners | Select-Object -ExpandProperty OwningProcess -Unique) -join ", "
    Write-Host "Dev server is still running on port 3405 (PID $pids)." -ForegroundColor Red
    Write-Host "Stop it first, then run this script again." -ForegroundColor Red
    exit 1
}

# 2. Measure what will be removed.
function SizeMB($path) {
    if (-not (Test-Path $path)) { return 0 }
    $files = Get-ChildItem $path -Recurse -File -ErrorAction SilentlyContinue
    $sum = ($files | Measure-Object Length -Sum).Sum
    return [math]::Round($sum / 1MB, 2)
}

$targets = @(".next/cache", ".next-check")
$total = 0
foreach ($t in $targets) {
    $mb = SizeMB $t
    $total += $mb
    if (Test-Path $t) {
        Write-Host "Removing $t ($mb MB)..."
        Remove-Item -Recurse -Force $t
    } else {
        Write-Host "$t not present, skipping."
    }
}

Write-Host ""
Write-Host "Removed about $total MB of dev cache." -ForegroundColor Green
Write-Host "Run 'npm run dev' to rebuild the cache on the next start."