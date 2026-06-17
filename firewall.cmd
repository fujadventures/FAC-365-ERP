@echo off
powershell -Command "Start-Process -Verb RunAs -FilePath 'netsh' -ArgumentList 'advfirewall firewall add rule name=""ERP 3000"" dir=in action=allow protocol=TCP localport=3000'"
pause
