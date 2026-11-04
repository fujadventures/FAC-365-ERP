# Fujairah ERP - database + attachment backup
#
# Copies data\erp.db and zips data\employee-files into data\backups with a
# timestamp, then prunes old generations. Run nightly (scheduled task
# "FAC ERP Nightly Backup") or manually: npm run backup

param(
    [int]$KeepDb = 14,
    [int]$KeepFiles = 7,
    [int]$KeepLogArchives = 5
)

$ErrorActionPreference = "Stop"

$Root    = Split-Path -Parent $PSScriptRoot
$DataDir = Join-Path $Root "data"
$DbPath  = Join-Path $DataDir "erp.db"
$Files   = Join-Path $DataDir "employee-files"
$Dest    = Join-Path $DataDir "backups"
$LogDir  = Join-Path $Root "logs"

New-Item -ItemType Directory -Force -Path $Dest | Out-Null

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$log = Join-Path $LogDir "backup.log"
function Write-BackupLog([string]$message) {
    $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $message
    Add-Content -Path $log -Value $line
    Write-Host $line
}

if (-not (Test-Path $DbPath)) {
    Write-BackupLog "erp.db not found at $DbPath - nothing to back up."
    exit 1
}

$dbTarget = Join-Path $Dest "erp-$stamp.db"
Copy-Item -Path $DbPath -Destination $dbTarget -Force
Write-BackupLog "Database copied to $dbTarget ($([math]::Round((Get-Item $dbTarget).Length/1MB,2)) MB)"

if (Test-Path $Files) {
    $children = Get-ChildItem -Path $Files -Recurse -File -ErrorAction SilentlyContinue
    if ($children.Count -gt 0) {
        $zipTarget = Join-Path $Dest "employee-files-$stamp.zip"
        Compress-Archive -Path (Join-Path $Files "*") -DestinationPath $zipTarget -Force
        Write-BackupLog "Employee files archived to $zipTarget ($([math]::Round((Get-Item $zipTarget).Length/1MB,2)) MB)"
    } else {
        Write-BackupLog "Employee files directory is empty - skipped archive."
    }
}

# Retention
Get-ChildItem -Path $Dest -Filter "erp-*.db" |
    Where-Object { $_.Name -match '^erp-\d{8}-\d{6}\.db$' } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -Skip $KeepDb |
    ForEach-Object { Remove-Item $_.FullName -Force; Write-BackupLog "Pruned $($_.Name)" }

Get-ChildItem -Path $Dest -Filter "employee-files-*.zip" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -Skip $KeepFiles |
    ForEach-Object { Remove-Item $_.FullName -Force; Write-BackupLog "Pruned $($_.Name)" }

# Rotate oversized runtime logs so a crash loop cannot fill the disk.
if (Test-Path $LogDir) {
    Get-ChildItem -Path $LogDir -Filter "*.log" -File |
        Where-Object { $_.Length -gt 20MB -and $_.Name -notmatch '\.\d{8}-\d{6}\.log$' } |
        ForEach-Object {
            $file = $_
            $archive = Join-Path $LogDir ("{0}.{1}.log" -f $file.BaseName, $stamp)
            try {
                Move-Item -Path $file.FullName -Destination $archive -Force -ErrorAction Stop
                Write-BackupLog "Rotated oversized log $($file.Name)"
            } catch {
                Write-BackupLog "Could not rotate $($file.Name) (in use) - will retry next run."
            }
        }
    Get-ChildItem -Path $LogDir -Filter "*.log" -File |
        Where-Object { $_.Name -match '\.\d{8}-\d{6}\.log$' } |
        Sort-Object LastWriteTime -Descending |
        Select-Object -Skip $KeepLogArchives |
        ForEach-Object { Remove-Item $_.FullName -Force }
}

Write-BackupLog "Backup complete."
