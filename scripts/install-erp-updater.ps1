# Installs the ERP Updater on this PC (docs/erp-updater.md). Run it once:
#
#   powershell -ExecutionPolicy Bypass -File scripts\install-erp-updater.ps1 -Live D:\Devloping\erp\next-erp
#
# It does not touch the live ERP. It makes the folder "erp-updater" beside the live one, prepares a
# separate copy of the code there, runs the tests of the live version once to learn which already fail,
# and adds a scheduled task (every 15 minutes, for the signed-in user) and a desktop shortcut.
#
#   -Elevated    the live server runs as SYSTEM: give the task administrator rights (needs an administrator window)
#   -Remove      remove the task and the shortcut; files stay
param(
    [Parameter(Mandatory = $true)][string]$Live,
    [string]$RemoteBranch = 'pc-backup-llgaxc',
    [string]$LocalBranch = 'pc-backup',
    [int]$LivePort = 3404,
    [int]$CheckPort = 3416,
    [switch]$Elevated,
    [switch]$Remove
)
$ErrorActionPreference = 'Stop'
$task = 'FAC ERP Updater'
$link = Join-Path ([Environment]::GetFolderPath('Desktop')) 'ERP Update.lnk'

if ($Remove) {
    Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path $link) { Remove-Item $link }
    Write-Host 'The ERP Updater is off.'
    exit 0
}

$Live = (Resolve-Path $Live).Path.TrimEnd('\')
$launcher = Join-Path $Live 'run-erp-3404.ps1'
foreach ($f in @($launcher, (Join-Path $Live 'data\erp.db'), (Join-Path $Live '.next\BUILD_ID'))) {
    if (-not (Test-Path $f)) { throw "Not the live ERP folder, missing: $f" }
}
$branch = (& git -C $Live rev-parse --abbrev-ref HEAD)
if ($branch -ne $LocalBranch) { throw "The live folder is on branch '$branch', expected '$LocalBranch'." }

$updaterHome = Join-Path (Split-Path -Parent $Live) 'erp-updater'
if ($updaterHome -match '\s') { throw "The folder name must not contain a space: $updaterHome" }
$bin = Join-Path $updaterHome 'bin'
New-Item -ItemType Directory -Force -Path $bin | Out-Null
foreach ($f in 'erp-updater.mjs', 'erp-updater-window.ps1', 'run-hidden.vbs') { Copy-Item (Join-Path $PSScriptRoot $f) $bin -Force }

$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$run = @($ps, '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File')
$config = [ordered]@{
    live         = $Live
    remoteBranch = $RemoteBranch
    localBranch  = $LocalBranch
    livePort     = $LivePort
    checkPort    = $CheckPort
    waitMs       = 360000
    healthMs     = 180000
    launcher     = $run + $launcher
    window       = $run + (Join-Path $bin 'erp-updater-window.ps1')
}
$utf8 = New-Object Text.UTF8Encoding $false
[IO.File]::WriteAllText((Join-Path $updaterHome 'config.json'), ($config | ConvertTo-Json), $utf8)
$node = (Get-Command node).Source
$cmd = Join-Path $bin 'check.cmd'
[IO.File]::WriteAllText($cmd, "@`"$node`" `"%~dp0erp-updater.mjs`" %*`r`n", (New-Object Text.ASCIIEncoding))

Write-Host 'Preparing the check folder and running the tests of the live version. This takes a while; the live ERP keeps running.'
& $cmd --setup
if ($LASTEXITCODE -ne 0) { throw "Setup failed. See $updaterHome\logs" }

$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
$vbs = Join-Path $bin 'run-hidden.vbs'
$action = New-ScheduledTaskAction -Execute $wscript -Argument "//nologo $vbs 1 $cmd"
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 15)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$level = if ($Elevated) { 'Highest' } else { 'Limited' }
$who = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $who -LogonType Interactive -RunLevel $level
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force `
    -Description 'Checks GitHub for a new ERP version, tests it on a copy and asks before going live.' | Out-Null

$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$s.TargetPath = $wscript
$s.Arguments = "//nologo $vbs 1 `"$cmd --now`""
$s.WorkingDirectory = $updaterHome
$s.Description = 'Look for an ERP update now'
$s.Save()

Get-ScheduledTask -TaskName $task | Select-Object TaskName, State
Write-Host "Ready. Folder: $updaterHome"
