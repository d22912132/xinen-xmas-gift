@echo off
chcp 65001 >nul
title 昕恩科技 115年度 聖誕交換禮物派對 - 即時互動伺服器
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [錯誤] 找不到 Node.js！請先安裝 Node.js，或直接雙擊 index.html 使用單機離線備援版。
  pause
  exit /b 1
)

echo.
echo ====================================================================
echo   🎄 昕恩科技 115年度 聖誕交換禮物派對 · 即時雙螢幕互動伺服器
echo ====================================================================
echo   1. 正在啟動區網互動伺服器（Port 3000）...
echo   2. 請確認筆電與同事手機連在【同一個會議室／公司 Wi-Fi】
echo   3. ⚠️ 防火牆提醒：若 Windows 防火牆跳出視窗，請務必同時勾選
echo      「私人網路」與「公用網路」允許存取 Port 3000，手機才連得上！
echo --------------------------------------------------------------------
echo   📺 正式大螢幕主機：http://localhost:3000/host
echo   🧪 一人雙螢幕實測：http://localhost:3000/demo
echo   🛟 單機離線備援版：http://localhost:3000/offline
echo ====================================================================
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000/"
node server.js
pause
