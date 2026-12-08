@echo off
setlocal
cd /d "%~dp0"
title Portal RvR Tecnologias
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0backend\iniciar-local.ps1"
if errorlevel 1 (
  pause
  exit /b 1
)
exit /b 0
