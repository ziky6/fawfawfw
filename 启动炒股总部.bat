@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ========================================
echo   炒股总部 · Wealthsimple 实时版 启动中...
echo ========================================

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo 未检测到 Node.js，请先前往 https://nodejs.org 安装（选 LTS 版）后再双击本文件。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo 首次运行，正在自动安装依赖（约 30 秒）...
  call npm install
)

echo 正在启动实时行情服务（每 10 秒自动刷新）...
start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"
call npm run dev
pause
