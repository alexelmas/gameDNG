@echo off
title Aperador de Windows Terminal - 3 Pestañas
set "GAME_DIR=C:\Users\aleja\OneDrive\Escritorio\gpt\game"
set "WT_PATH=C:\Program Files\WindowsApps\Microsoft.WindowsTerminal_1.25.3131.0_x64__8wekyb3d8bbwe\wt.exe"

echo.
echo Abriendo Windows Terminal con 3 pestañas en: %GAME_DIR%
echo.

:: Método: Usar wt.exe para crear pestañas en una instancia única
:: Primero abrimos WT, luego creamos 2 pestas adicionales

:: Intentar abrir Windows Terminal
if not exist "%GAME_DIR%" (
    echo El directorio no existe: %GAME_DIR%
    pause
    exit /b 1
)

:: Abrir primera pestaña (ChatGPT)
"%WT_PATH%" new-tab --title "ChatGPT Terminal" --working-directory "%GAME_DIR%" powershell -noe -command "Set-Location '%GAME_DIR%'; Write-Host '=== ChatGPT Terminal ===' -ForegroundColor Cyan; Write-Host 'Directorio: $pwd' -ForegroundColor Yellow"

:: Segunda pestaña (opencode)
"%WT_PATH%" new-tab --title "opencode Terminal" --working-directory "%GAME_DIR%" powershell -noe -command "Set-Location '%GAME_DIR%'; Write-Host '=== opencode Terminal ===' -ForegroundColor Cyan; Write-Host 'Directorio: $pwd' -ForegroundColor Yellow"

:: Tercera pestaña (Claude Code)
"%WT_PATH%" new-tab --title "Claude Code Terminal" --working-directory "%GAME_DIR%" powershell -noe -command "Set-Location '%GAME_DIR%'; Write-Host '=== Claude Code Terminal ===' -ForegroundColor Cyan; Write-Host 'Directorio: $pwd' -ForegroundColor Yellow"

echo.
echo Tres pestañas de Windows Terminal deberían estar abiertas en: %GAME_DIR%
echo.
echo Si no se abrieron, intenta abrir Windows Terminal manualmente y usa
echo   wt.exe new-tab para crear pestañas adicionales.
echo.
pause