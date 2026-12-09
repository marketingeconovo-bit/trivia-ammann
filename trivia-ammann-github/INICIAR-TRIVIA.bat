@echo off
chcp 65001 >nul
title Trivia Tecnica AMMANN
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Falta instalar Node.js. Descargalo de https://nodejs.org (version LTS^) y volve a abrir este archivo.
  echo.
  pause
  exit /b
)
if not exist node_modules (
  echo Instalando componentes por unica vez...
  call npm install --omit=dev
)
start "" http://localhost:3000
node server.js
pause
