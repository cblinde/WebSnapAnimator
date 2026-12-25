@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte Node.js 20 oder neuer installieren: https://nodejs.org
  pause
  exit /b 1
)
call node scripts\setup.mjs %*
if errorlevel 1 (
  echo.
  echo Installation fehlgeschlagen. Details in logs\install.log
  pause
  exit /b 1
)
echo.
echo Fertig. Start mit Doppelklick auf Polaroid-Flythrough.cmd oder Start.cmd
pause
