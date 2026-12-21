@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe. Telecharge-le sur https://nodejs.org puis relance ce fichier.
  start https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo Premiere installation, ca peut prendre une minute...
  call npm install
)
call npm start
