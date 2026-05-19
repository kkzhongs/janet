@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title Janet Launcher

echo [1/5] Cleaning up environment variables...
set "JANET_CARGO_HOME=%~dp0.cargo-home"
set "JANET_RUSTUP_HOME=F:\Rust\.rustup"
set "CARGO_TARGET_DIR=%~dp0.cargo-target"
if not exist "%JANET_CARGO_HOME%" mkdir "%JANET_CARGO_HOME%"
if not exist "%JANET_CARGO_HOME%\bin" mkdir "%JANET_CARGO_HOME%\bin"
if not exist "%CARGO_TARGET_DIR%" mkdir "%CARGO_TARGET_DIR%"
set "CARGO_HOME=%JANET_CARGO_HOME%"
set "RUSTUP_HOME=%JANET_RUSTUP_HOME%"

set "CLEAN_PATH=%PATH%"
set "CLEAN_PATH=!CLEAN_PATH:C:\Users\k2_zhong\.cargo\bin;=!"
set "CLEAN_PATH=!CLEAN_PATH:C:\Users\k2_zhong\.cargo\bin=!"
set "PATH=F:\Rust\.cargo\bin;!CLEAN_PATH!"

set "CARGO_BUILD_JOBS=4"

echo ==========================================
echo Janet Launcher
echo ==========================================
echo.

echo [2/6] Launch Ollama...
start "" "C:\Users\k2_zhong\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\ollama"
echo Done.
echo.

echo [3/6] Kill stale process on port 1420...
powershell -Command "try { Get-NetTCPConnection -LocalPort 1420 -ErrorAction SilentlyContinue | ForEach-Object { if ($_.OwningProcess -ne 0) { Write-Host 'Killing PID:' $_.OwningProcess; Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } } } catch {}"
call npx.cmd --yes kill-port 1420 >nul 2>&1
echo Kill stale Janet / Cargo / Rust processes...
powershell -Command "$targets = @('janet','cargo','rustc','ld'); foreach ($name in $targets) { Get-Process -Name $name -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue }"
if exist "%CARGO_TARGET_DIR%\debug\janet.exe" (
    echo Waiting for old janet.exe handle to be released...
    powershell -Command "$path = '%CARGO_TARGET_DIR%\debug\janet.exe'; for ($i = 0; $i -lt 10; $i++) { try { $stream = [System.IO.File]::Open($path, 'Open', 'ReadWrite', 'None'); $stream.Close(); exit 0 } catch { Start-Sleep -Milliseconds 500 } }; exit 0"
)
echo Done.
echo.

echo [4/6] Check Node.js and Rust...
where node >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js was not found in PATH.
    pause
    exit /b 1
)
where cargo >nul 2>&1
if errorlevel 1 (
    echo ERROR: cargo was not found in PATH.
    pause
    exit /b 1
)
echo Environment OK.
echo.

echo [5/6] Check dependencies...
if not exist "node_modules" (
    echo node_modules not found, running npm install...
    call npm.cmd install
    if errorlevel 1 (
        echo ERROR: npm install failed.
        pause
        exit /b 1
    )
) else (
    echo Dependencies OK.
)
echo.

echo [6/6] Start Tauri desktop app...
echo The first launch may take a few minutes to compile Rust dependencies.
echo Cargo target dir: %CARGO_TARGET_DIR%
echo.
echo *** IMPORTANT ***
echo If the compilation fails or crashes, it is usually because
echo antivirus software blocked the background processes.
echo Please add F:\Rust and F:\janet to your antivirus whitelist.
echo.
echo Press Ctrl+C in this window to stop Janet.
echo.
call npm.cmd run tauri-dev

echo.
echo Janet exited, or startup failed.
pause
