@echo off
chcp 65001 >nul
title 昕恩科技 115年度 聖誕交換禮物活動 - DEVIL'S EVE 伺服器
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [錯誤] 找不到 Node.js！請先安裝 Node.js，或直接雙擊 index.html 使用單機離線備援版。
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   🎄 昕恩科技 115年度 聖誕交換禮物活動 · DEVIL'S EVE
echo ============================================================
echo   1. 正在啟動公司區網即時互動伺服器...
echo   2. 請確認筆電與同事手機連在【同一個公司 Wi-Fi】
echo   3. 若 Windows 防火牆跳出詢問，請務必勾選「私人/公用網路」並按允許！
echo ============================================================
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000/"
node server.js
pause
