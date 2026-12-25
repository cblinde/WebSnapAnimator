@echo off
setlocal
cd /d "%~dp0"

rem Starts the app for phones in the same Wi-Fi: the server listens on the
rem local network and prints the address to open on the phone.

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

echo.
echo Handy-Modus: Der Server ist im lokalen Netzwerk erreichbar.
echo Oeffne die angezeigte "Handy"-Adresse im Browser des Handys ^(gleiches WLAN^).
echo.
node server\serve.mjs --lan %*
if errorlevel 1 pause
