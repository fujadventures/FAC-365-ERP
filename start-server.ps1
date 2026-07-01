$LogFile = "C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp\next-erp\server-output.log"
$ErrFile = "C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp\next-erp\server-err.log"
Set-Location "C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp\next-erp"
Remove-Item -Recurse -Force ".next" -ErrorAction SilentlyContinue

# Run dev server in background, redirect output
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = "cmd.exe"
$psi.Arguments = "/c npm run dev"
$psi.WorkingDirectory = "C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp\next-erp"
$psi.UseShellExecute = $false
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true

$proc = [System.Diagnostics.Process]::Start($psi)
$proc.Id | Out-File -FilePath "C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp\next-erp\server-pid.txt"

# Wait a bit then check
Start-Sleep -Seconds 5
$running = Get-Process -Id $proc.Id -ErrorAction SilentlyContinue
if ($running) {
    Write-Output "Server started with PID $($proc.Id) on http://localhost:3000"
} else {
    Write-Output "Server failed to start"
}
