# Auto-elevate and add firewall rule
if (-NOT ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole] "Administrator")) {
    Start-Process -Verb RunAs -FilePath "powershell.exe" -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    exit
}
netsh advfirewall firewall add rule name="ERP 3000" dir=in action=allow protocol=TCP localport=3000
Write-Host "Firewall rule added! Press any key to exit..."
Read-Host
