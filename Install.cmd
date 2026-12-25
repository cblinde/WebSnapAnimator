@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Please install Node.js 20 or newer: https://nodejs.org
  pause
  exit /b 1
)
call node scripts\setup.mjs %*
if errorlevel 1 (
  echo.
  echo Installation failed. Details in logs\install.log
  pause
  exit /b 1
)
echo.
echo Done. Double-click Polaroid-Flythrough.cmd or Start.cmd to start.
pause
