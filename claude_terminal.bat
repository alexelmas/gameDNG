@echo off
title Claude Code en el directorio del juego
set "GAME_DIR=C:\Users\aleja\OneDrive\Escritorio\gpt\game"

echo.
echo Abriendo Windows Terminal en: %GAME_DIR%
echo Ejecutando: claude.exe
echo.

:: Ejecutar claude.exe directamente
start "" cmd /k cd /d "%GAME_DIR%" & claude.exe

echo.
echo Windows Terminal se ha cerrado.
pause