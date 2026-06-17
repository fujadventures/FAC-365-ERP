@echo off
title Fujairah ERP (Next.js)
cd /d "%~dp0"
echo Starting Fujairah Adventures ERP (Next.js)...
echo.
echo Local:   http://localhost:3001
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /C:"IPv4 Address"') do for %%b in (%%a) do echo Network: http://%%b:3001
echo.
call node_modules\.bin\next.cmd start -p 3001
pause
