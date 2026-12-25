@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js wurde nicht gefunden.
  echo Bitte Node.js 20 oder neuer installieren: https://nodejs.org
  echo.
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo Die App wird installiert und gebaut ^(nur im Projektordner^) ...
  call node scripts\setup.mjs
  if errorlevel 1 (
    echo.
    echo Installation fehlgeschlagen. Details in logs\install.log
    pause
    exit /b 1
  )
)

node server\serve.mjs %*
if errorlevel 1 pause
