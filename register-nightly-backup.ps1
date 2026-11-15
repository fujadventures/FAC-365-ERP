# Registers the nightly database backup as a scheduled task.
# Run once from an elevated PowerShell; the task backs up erp.db every night.
$taskName = 'FAC ERP Nightly Backup'
$script = Join-Path $PSScriptRoot 'scripts\backup-db.ps1'
if (-not (Test-Path $script)) { Write-Error "Backup script not found: $script"; exit 1 }

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument ('-NoProfile -ExecutionPolicy Bypass -File "{0}"' -f $script)
$trigger = New-ScheduledTaskTrigger -Daily -At 23:30
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger `
  -Settings $settings -Description 'Backs up the FAC 360 ERP database every night.' -Force | Out-Null

Get-ScheduledTask -TaskName $taskName | Select-Object TaskName, State
