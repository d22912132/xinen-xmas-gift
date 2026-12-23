# 🏠 回家接續開發專用 Prompt（整段複製貼給 AI 即可自動 Clone＋接續調整！）

```text
請幫我接續開發「昕恩科技 115年度 聖誕交換禮物活動」雙螢幕互動網頁專案。

【第一步：自動取得專案並熟悉架構】
1. 如果目前工作目錄還沒有 `server.js`，請先幫我執行：
   git clone https://github.com/d22912132/xinen-xmas-gift.git
   （如果已經在專案目錄裡，請先 `git pull` 確認是最新版本）。
2. 請先閱讀 `README.md`、`server.js`、`game_data.js`、`quiz_bank.js`、`public/host.js`、`public/play.js` 與 `public/demo.html`，完全掌握現有架構後再開始動工。

【專案背景與核心原則（修改時請務必保留！）】
- 活動時間與人數：明天 12/24 登場，預計暢玩 35～55 分鐘；全公司約 19 人（14～16 位現場同仁含我本人當主持人一起盲玩 ＋ 3～5 位外點駐點同仁不到場但要一起交換禮物）。
- 實體禮物零貼紙設計：19 份禮物已收齊在公司角落且「上面都已貼好送禮人的名字」，不要改成需要貼號碼貼紙的做法！
  - 系統在同仁加入大廳（含外點）時，會自動從 `lobbyNumPool` 隨機配發一個專屬秘密代號綁定 `gift.donorId = player.id`（代表角落貼著本人名字的禮物）。
  - 遊戲全程（PHASE 01～07）隱藏 `donorName` 防暴雷，但每位同仁手機會私密顯示自己的 `mySecretGiftNum`。
  - `gift.ownerId` 是「目前誰持有哪個號碼」的唯一真相來源，任何交換皆須維持 19 人對 19 盒 1 對 1 守恆。
- 零外部套件原則：維持「免 npm install」，純使用 Node.js 內建 `http` + Server-Sent Events (SSE) + 原生前端與離線純 JS QR Code（`public/qrcode.js`），確保 12/24 會議室筆電雙擊 `啟動活動伺服器.bat` 就能離線區網 Wi-Fi 100% 穩跑。

【目前已完成功能總覽】
- 154 題不重複題庫：`quiz_bank.js`（72 題 ABCD，答案以 `((idx+7)*13)^42` 編碼防主持人暴雷）＋ `game_data.js`（20 題少數決、26 項台灣實價黃金估價、36 題靈魂傳畫題目、命運翻牌池）。
- 10 階段 DEVIL'S EVE 完整流程：
  lobby（掃碼入場配發秘密代號）➔ curse（開局秘密詛咒）➔ trial_minority（4 題少數決）➔ trial_number（2 局 1～10 獨佔數字）➔ appraiser（10 題黃金估價＋上班族快問快答，可現場一鍵加碼）➔ drawing（2 回合靈魂傳畫接力＋手機 6 色畫板含粗細／橡皮擦／復原）➔ fate（命運翻牌＋清算 PUBLIC ENEMY＋前 3 名贈 🛡️ 神聖護盾）➔ assign（19 格拉霸配號）➔ swap（5 回合強制交換輪盤＆生存加賽錯排洗牌＋手機即時護盾攔截）➔ unbox（自動掃描全場 19 人含外點 `donorId === ownerId` 觸發 🚨 宿命反彈三選一小輪盤：替死鬼／三人黑洞錯排／猜拳抓交替，全員清查無誤後一鍵 `revealGiftDonors` 揭曉去角落拿誰名字的禮物）➔ report（Excel CSV 匯出＋手機 Canvas 產出 DEVIL'S EVE 終局戰報卡 PNG）。
- 測試方式：啟動 `node server.js` 後開 `http://localhost:3000/demo` 即可一人雙螢幕同頁實測（`autoBotEnabled` 會自動模擬 18 位同事跟玩）。
- 紀錄規則：每次問答完請幫我將對話紀錄附加存成 `作業紀錄.md`。

【請你現在先幫我】：
1. 確認專案已抓下來並啟動 `node server.js` 讓我能用 http://localhost:3000/demo 測試。
2. 接著幫我調整以下我想改的地方：
（在這裡直接打上你回家後想改的需求，沒要改也可以先請它幫你開啟試玩！）
```
