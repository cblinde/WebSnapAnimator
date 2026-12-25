@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Please install Node.js 20 or newer: https://nodejs.org
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  call node scripts\setup.mjs
  if errorlevel 1 (
    echo Installation failed. Details in logs\install.log
    pause
    exit /b 1
  )
)
node server\serve.mjs %*
if errorlevel 1 pause
