# Alice AI 助手 - 一键启动脚本 (PowerShell)
$Host.UI.RawUI.WindowTitle = "Alice AI 助手 - 一键启动"

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  Alice AI 助手 - 一键启动脚本" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host ""

# 检查 Node.js
Write-Host "[1/3] 检查 Node.js 环境..." -ForegroundColor Yellow
$nodeVersion = node --version 2>$null
if (-not $nodeVersion) {
    Write-Host "[错误] 未检测到 Node.js，请先安装 Node.js" -ForegroundColor Red
    Read-Host "按 Enter 键退出"
    exit 1
}
Write-Host "[OK] Node.js 已安装: $nodeVersion" -ForegroundColor Green

# 检查依赖
Write-Host ""
Write-Host "[2/3] 检查依赖..." -ForegroundColor Yellow
Set-Location $PSScriptRoot
if (-not (Test-Path "node_modules")) {
    Write-Host "[提示] 未检测到 node_modules，正在安装依赖..." -ForegroundColor Yellow
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[错误] 依赖安装失败" -ForegroundColor Red
        Read-Host "按 Enter 键退出"
        exit 1
    }
} else {
    Write-Host "[OK] 依赖已安装" -ForegroundColor Green
}

# 启动开发服务器
Write-Host ""
Write-Host "[3/3] 启动 Alice 开发服务器..." -ForegroundColor Yellow
Write-Host ""
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  正在启动..." -ForegroundColor Cyan
Write-Host "  前端地址: http://localhost:1420" -ForegroundColor Cyan
Write-Host "  按 Ctrl+C 停止服务" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host ""

npm run tauri dev

Read-Host "按 Enter 键退出"
