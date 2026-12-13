@echo off
rem Desliga o servidor pelo cabo (rodar antes do modo aviao)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0servidor-pelo-cabo.ps1" -Desligar
pause
