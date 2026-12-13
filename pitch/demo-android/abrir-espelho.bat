@echo off
rem Abre o celular espelhado no lado direito da tela
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0espelhar.ps1" %*
if errorlevel 1 pause
