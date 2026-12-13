@echo off
rem Plano B sem Wi-Fi: celular usa o servidor do notebook pelo cabo
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0servidor-pelo-cabo.ps1"
pause
