@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
call npm run dist
echo L'installateur se trouve dans le dossier "dist".
pause
