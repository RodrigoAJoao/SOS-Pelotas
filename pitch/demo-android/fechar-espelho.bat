@echo off
rem Fecha o espelho do celular
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0fechar.ps1"
if errorlevel 1 pause
