@echo off
rem Abre o celular espelhado dentro da moldura de celular do slide da demo
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0espelhar.ps1" %*
if errorlevel 1 pause
