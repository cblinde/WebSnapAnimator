@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js was not found.
  echo Please install Node.js 20 or newer: https://nodejs.org
  echo.
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo Installing and building the app ^(inside the project folder only^) ...
  call node scripts\setup.mjs
  if errorlevel 1 (
    echo.
    echo Installation failed. Details in logs\install.log
    pause
    exit /b 1
  )
)

node server\serve.mjs %*
if errorlevel 1 pause
