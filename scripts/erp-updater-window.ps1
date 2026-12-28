# ERP Updater: shows one message on the screen. The words come from a UTF-8 JSON file.
# Exit code 6 = Yes. Everything else (No, closed, nobody there for 12 hours) means "not now".
param([Parameter(Mandatory = $true)][string]$File)
$ErrorActionPreference = 'Stop'
$m = [IO.File]::ReadAllText($File, [Text.Encoding]::UTF8) | ConvertFrom-Json
# 4 = Yes/No, 32 = question, 256 = "No" is the default button, 64 = information, 4096 = in front of other windows
$kind = if ($m.ask) { 4 + 32 + 256 + 4096 } else { 64 + 4096 }
$shell = New-Object -ComObject WScript.Shell
exit $shell.Popup($m.text, 43200, $m.title, $kind)
