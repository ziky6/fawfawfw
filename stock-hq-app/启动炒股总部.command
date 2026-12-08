#!/bin/bash
cd "$(dirname "$0")"

echo "========================================"
echo "  炒股总部 · Wealthsimple 实时版 启动中..."
echo "========================================"

if ! command -v node &> /dev/null; then
  echo "未检测到 Node.js，请先前往 https://nodejs.org 安装（选 LTS 版）后再双击本文件。"
  read -p "按回车退出..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "首次运行，正在自动安装依赖（约 30 秒）..."
  npm install
fi

echo "正在启动实时行情服务（每 10 秒自动刷新）..."
(sleep 3 && open "http://localhost:3000") &
npm run dev
