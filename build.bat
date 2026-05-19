@echo off
chcp 65001 >nul
title Alice AI 助手 - 构建打包
echo ==========================================
echo   Alice AI 助手 - 构建打包脚本
echo ==========================================
echo.

cd /d "%~dp0"

REM 检查依赖
if not exist "node_modules" (
    echo [提示] 正在安装依赖...
    npm install
    if errorlevel 1 (
        echo [错误] 依赖安装失败
        pause
        exit /b 1
    )
)

echo [1/2] 构建前端...
npm run build
if errorlevel 1 (
    echo [错误] 前端构建失败
    pause
    exit /b 1
)

echo.
echo [2/2] 构建桌面端...
echo [提示] 首次构建需要下载 Rust 依赖，可能需要较长时间...
echo.

npm run tauri build
if errorlevel 1 (
    echo [错误] 桌面端构建失败
    pause
    exit /b 1
)

echo.
echo ==========================================
echo   [成功] 构建完成！
echo   安装包位置: src-tauri\target\release\bundle\
echo ==========================================
pause
