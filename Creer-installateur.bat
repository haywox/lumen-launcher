@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
call npm run dist
echo L installateur et la version portable sont dans le dossier "dist".
pause
