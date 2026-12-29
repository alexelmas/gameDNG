@echo off
title npx copilot en el directorio del juego
set "GAME_DIR=C:\Users\aleja\OneDrive\Escritorio\gpt\game"

echo.
echo Abriendo Windows Terminal en: %GAME_DIR%
echo Ejecutando: npx copilot
echo.

:: Abrir Windows Terminal con una pestaña que ejecuta npx copilot en el directorio del juego
"%windir%\System32\cmd.exe" /c "cd /d %GAME_DIR% & npx copilot"

echo.
echo Windows Terminal se ha cerrado.
pause