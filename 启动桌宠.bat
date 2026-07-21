@echo off
chcp 65001 >nul
title 虚拟桌宠
set "ELECTRON_RUN_AS_NODE="
cd /d "%~dp0"
if not exist ".\node_modules\electron\dist\electron.exe" (
  echo 未找到 Electron，请先运行 npm install
  pause
  exit /b 1
)
start "" ".\node_modules\electron\dist\electron.exe" .
