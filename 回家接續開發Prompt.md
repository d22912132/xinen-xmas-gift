# 🏠 回家接續開發專用 Prompt（直接複製貼給 AI 即可無縫接軌！）

```text
請先閱讀這個專案資料夾內的 README.md、server.js、game_data.js、quiz_bank.js、public/host.js、public/play.js 與 public/demo.html，掌握目前的專案架構後再幫我繼續調整。

【專案背景與核心需求】
- 活動名稱：昕恩科技 115年度 聖誕交換禮物活動（12/24 登場，預計玩 35～55 分鐘）
- 參與人數：約 19 人（14～16 位現場同仁含主持人本人公平盲玩 ＋ 3～5 位外點駐點同仁不到場但要一起交換禮物）
- 實體禮物狀態：19 份禮物已收齊在公司角落，上面「已經貼有送禮人的名字」，不想再額外貼 #01～#19 號碼標籤！
- 技術原則：維持「零 npm install / 零外部套件」，純使用 Node.js 內建 http + Server-Sent Events (SSE) + 原生前端與離線純 JS QR Code（public/qrcode.js），確保 12/24 帶到會議室電腦雙擊 `啟動活動伺服器.bat` 就能 100% 離線區網 Wi-Fi 穩跑。

【目前已完成的核心架構與不變量（修改時請務必保留）】
1. 入場自動隨機秘密代號（免貼號碼貼紙）：
   - 每個同仁加入大廳（含外點）時，server.js 自動從 lobbyNumPool 配發唯一隨機代號綁定 gift.donorId = player.id（代表角落貼著本人名字的禮物）。
   - 遊戲全程（PHASE 01～07）隱藏 donorName 防暴雷，但每位同仁手機會私密顯示自己的 mySecretGiftNum。
   - gift.ownerId 是「目前誰持有哪個號碼」的唯一真相來源，任何交換皆須維持 19 人對 19 盒 1 對 1 守恆。
2. 154 題擴充題庫：
   - quiz_bank.js：72 題 ABCD（32 上班族共鳴 / 24 全民估價 / 16 聖誕趣味），答案以 code = ((idx+7)*13)^42 編碼防主持人暴雷。
   - game_data.js：20 題少數決、26 項台灣實價黃金估價商品、36 題靈魂傳畫題目、命運翻牌池。
3. 完整 10 階段 DEVIL'S EVE 流程：
   - lobby ➔ curse（開局秘密詛咒）➔ trial_minority（4 題少數決）➔ trial_number（2 局 1～10 獨佔數字）➔ appraiser（10 題估價＋上班族問答，可動態加碼）➔ drawing（2 回合靈魂傳畫接力＋6 色畫板含粗細/橡皮擦/復原）➔ fate（命運翻牌＋清算 PUBLIC ENEMY＋前 3 名贈 🛡️ 神聖護盾）➔ assign（19 格拉霸配號）➔ swap（5 回合強制交換輪盤＆生存加賽錯排洗牌＋手機即時護盾攔截）➔ unbox（自動掃描全場 19 人含外點 donorId === ownerId 觸發 🚨 宿命反彈三選一小輪盤：替死鬼/三人黑洞錯排/猜拳抓交替，清查無誤後一鍵 revealGiftDonors 揭曉去角落拿誰名字的禮物）➔ report（Excel CSV 匯出＋手機 Canvas 產出 DEVIL'S EVE 終局戰報卡 PNG）。
4. 測試與紀錄規則：
   - 啟動 `node server.js` 後可開 http://localhost:3000/demo 一人雙螢幕同頁實測（autoBotEnabled 自動模擬 18 位同事跟玩）。
   - 每次問答完請幫我將對話紀錄附加存到 `作業紀錄.md`。

【我回家後想調整／新增的需求】：
（在這裡直接打上你回家後想改的內容，例如：想再加公司內部專屬題目、微調輪盤機率、調整字體或特效等！）
```
