@echo off
rem Abre o celular espelhado em modo Alt+Tab: janela comum, atras dos slides ate o Alt+Tab
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0espelhar.ps1" -AltTab %*
if errorlevel 1 pause
