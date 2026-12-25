@echo off
setlocal
cd /d "%~dp0"

rem Starts the app for phones in the same Wi-Fi: the server listens on the
rem local network and prints the address to open on the phone.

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

echo.
echo Phone mode: the server is reachable on the local network.
echo Open the shown "Phone" address in the phone browser ^(same Wi-Fi^).
echo.
node server\serve.mjs --lan %*
if errorlevel 1 pause
