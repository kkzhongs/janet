@echo off
chcp 65001 >nul
title Alice AI 助手 - 前端开发模式
echo ==========================================
echo   Alice AI 助手 - 前端开发模式
echo   (仅启动前端，不启动 Tauri 桌面端)
echo ==========================================
echo.

cd /d "%~dp0"

REM 检查依赖
if not exist "node_modules" (
    echo [提示] 正在安装依赖...
    npm install
)

echo [启动] 正在启动前端开发服务器...
echo [地址] http://localhost:1420
echo.

npm run dev

pause
