(() => {
  'use strict';

  // Spoiler-proof answer decoder: code = ((idx + 7) * 13) ^ 42
  // 0 -> 113, 1 -> 66, 2 -> 95, 3 -> 168
  window.decodeQuizAnswer = function decodeQuizAnswer(code) {
    return Math.round(((code ^ 42) / 13) - 7);
  };

  window.DEVILS_QUIZ_BANK = [
    // ==================== 💼 台灣上班族／辦公室日常共鳴題 (20 題) ====================
    {
      id: 'off_01',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '在職場 Email 或通訊軟體裡，同事寫了「FYI」通常是什麼意思？',
      opts: ['請立刻火速處理', '提供你參考（不一定要回覆）', '這件事我不想負責', '下班前要開會討論'],
      code: 66,
      explain: 'FYI = For Your Information（供您參考），但有時候也隱含「我已經告知你了喔」的微妙氣場。'
    },
    {
      id: 'off_02',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '依台灣《勞基法》規定，員工在同一公司連續工作「滿 6 個月以上、未滿 1 年」，依法有幾天特別休假（特休）？',
      opts: ['0 天（滿一年才有）', '3 天', '5 天', '7 天'],
      code: 66,
      explain: '滿 6 個月未滿 1 年依法即享有 3 天特休；滿 1 年未滿 2 年則是 7 天！'
    },
    {
      id: 'off_03',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '台灣勞工退休金新制中，員工每月「自願提繳（勞退自提）」最高可以提撥工資的多少百分比，且可免計入當年度所得稅？',
      opts: ['3%', '5%', '6%', '10%'],
      code: 95,
      explain: '雇主強制提撥至少 6%，員工自己最高也可再自提 6% 享免稅優惠！'
    },
    {
      id: 'off_04',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '職場英文縮寫「EOD」在專案排程上常看到（例如：Please send it by EOD），它代表什麼時間點？',
      opts: ['明天中午前', '今天下班前（End of Day）', '本週五結束前', '月底結算日'],
      code: 66,
      explain: 'EOD = End of Day（本日工作結束前）；如果是本週結束前則是 EOW（End of Week）。'
    },
    {
      id: 'off_05',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '在 Windows 電腦上班趕簡報時，按下哪一組快捷鍵可以「一秒鎖定螢幕」安心去倒咖啡或上廁所？',
      opts: ['Ctrl + L', 'Win + L', 'Alt + F4', 'Ctrl + Shift + D'],
      code: 66,
      explain: 'Win + L 一秒鎖屏保護資安！千萬不要按成 Alt + F4 把沒存檔的簡報關掉。'
    },
    {
      id: 'off_06',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '辦公室訂飲料常聽到「微糖去冰」，一般台灣連鎖手搖飲的「微糖」大約是全糖甜度的幾分？',
      opts: ['1 分糖', '3 分糖', '5 分糖', '7 分糖'],
      code: 66,
      explain: '手搖飲口訣：無糖 0%、一分 10%、微糖 30%、半糖 50%、少糖 70%、全糖 100%！'
    },
    {
      id: 'off_07',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '職場簡報或會議紀錄裡常寫「TBD」，請問它代表什麼意思？',
      opts: ['已經確認完成', '待決定／尚未確定（To Be Determined）', '總監已核准', '今日必辦事項'],
      code: 66,
      explain: 'TBD = To Be Determined（待定），是所有企劃書裡最萬用的拖延…呃、保留彈性神詞！'
    },
    {
      id: 'off_08',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '在 Excel 裡想要在「同一個儲存格內強制換行」輸入第二行文字，Windows 應該按哪個組合鍵？',
      opts: ['Enter', 'Shift + Enter', 'Alt + Enter', 'Ctrl + Enter'],
      code: 95,
      explain: 'Alt + Enter 才能在同一個儲存格內換行，單按 Enter 只會跳到下一格喔！'
    },
    {
      id: 'off_09',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '寄送公司外部 Email 時，「BCC」欄位的功能是什麼？',
      opts: ['標記為最高緊急郵件', '密件副本（其他收件人看不到名單）', '自動附帶公司簽名檔', '延遲 5 分鐘再寄出'],
      code: 66,
      explain: 'BCC = Blind Carbon Copy（密件副本），群發給客戶時務必放 BCC 才不會洩漏名單！'
    },
    {
      id: 'off_10',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '台灣上班族最愛的「週三小週末」或「下午茶救星」——請問便利商店大杯冰美式咖啡，一般標準容量大約是多少 ml？',
      opts: ['約 240 ml', '約 360 ml', '約 480 ml', '約 700 ml'],
      code: 95,
      explain: '台灣四大超商大杯咖啡容量普遍落在 480 ml（約 16 oz）左右，中杯約 360 ml。'
    },
    {
      id: 'off_11',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '如果同事不小心把一個剛開的分頁關掉了，在 Chrome / Edge 瀏覽器按哪組快捷鍵可以「一秒救回剛剛關掉的分頁」？',
      opts: ['Ctrl + Z', 'Ctrl + Shift + T', 'Ctrl + R', 'Alt + Tab'],
      code: 66,
      explain: 'Ctrl + Shift + T 是上班族最常救命的瀏覽器復活鍵，連按還能救回好幾個！'
    },
    {
      id: 'off_12',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '依台灣《勞基法》規定，一般正常工作時間每日不得超過 8 小時，每週不得超過幾小時？',
      opts: ['36 小時', '40 小時', '42 小時', '48 小時'],
      code: 66,
      explain: '現行法定正常工時為每日 8 小時、每週 40 小時（週休二日基準）。'
    },
    {
      id: 'off_13',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '辦公室印表機最常見的標準「A4 影印紙」，它的正確尺寸大約是多少公分？',
      opts: ['18 × 25 公分', '21 × 29.7 公分', '25 × 35 公分', '30 × 42 公分'],
      code: 66,
      explain: 'A4 標準規格為 210 × 297 mm（21 × 29.7 公分），兩張 A4 拼起來就是 A3！'
    },
    {
      id: 'off_14',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '職場常用術語「KPI」用來衡量工作績效，它的英文全稱是什麼？',
      opts: ['Key Performance Indicator（關鍵績效指標）', 'Keep Pushing Individuals（持續督促個人）', 'Knowledge Process Integration（知識流程整合）', 'Key Project Investment（關鍵專案投資）'],
      code: 113,
      explain: 'KPI = Key Performance Indicator（關鍵績效指標），年底考核最常聽到的三個字母！'
    },
    {
      id: 'off_15',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '在公司茶水間用微波爐加熱便當時，下列哪一種材質「絕對不能」直接放進微波爐？',
      opts: ['耐熱玻璃保鮮盒', '純陶瓷碗盤（無金邊）', '鋁箔紙或帶金屬金邊的碗', '標示 PP（5號）的耐熱餐盒'],
      code: 95,
      explain: '金屬與鋁箔紙放進微波爐會反射微波產生電弧火花，非常危險喔！'
    },
    {
      id: 'off_16',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '職場上收到訊息寫「ASAP」，這四個字母代表什麼？',
      opts: ['下週再說（After Sunday Afternoon Please）', '盡快處理（As Soon As Possible）', '先暫停專案（Always Stop All Plans）', '交給主管審核（Ask Supervisor And Proceed）'],
      code: 66,
      explain: 'ASAP = As Soon As Possible（越快越好），看到這個通常代表火燒眉毛了！'
    },
    {
      id: 'off_17',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '台灣上班族開會最常用「白板筆」，如果不小心拿到油性奇異筆寫在白板上擦不掉，用哪招最能輕鬆擦乾淨？',
      opts: ['用清水狂擦', '用白板筆覆蓋描一次再擦掉', '用衛生紙用力乾搓', '用橡皮擦慢慢擦'],
      code: 66,
      explain: '白板筆含有機溶劑，直接疊寫在奇異筆痕跡上就能把油性墨水溶解，一擦就乾淨！'
    },
    {
      id: 'off_18',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '台灣多數上班族每天看電腦超過 8 小時，眼科醫師常推「20-20-20 護眼法則」，請問這三個 20 分別指什麼？',
      opts: ['每 20 分鐘、看 20 英尺（約 6 公尺）遠、看 20 秒', '每 20 小時、閉眼 20 分鐘、滴 20 滴眼藥水', '每天 20 次、轉眼球 20 圈、熱敷 20 分鐘', '螢幕亮度 20%、距離 20 公分、休息 20 分鐘'],
      code: 113,
      explain: '每用眼 20 分鐘，眺望 20 英尺（約 6 公尺）遠方至少 20 秒，最能放鬆睫狀肌！'
    },
    {
      id: 'off_19',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '在團隊協作中常聽到「OOO」（例如行事曆寫：Alex OOO），請問 OOO 是什麼意思？',
      opts: ['加班中（Overtime On Office）', '不在辦公室／休假中（Out of Office）', '線上開會中（Online On Office）', '專案已完成（Order Officially Over）'],
      code: 66,
      explain: 'OOO = Out of Office（不在辦公室／休假外出中），看到同事寫 OOO 就先別催他啦！'
    },
    {
      id: 'off_20',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '台灣職場文化中，許多工程師與行政人員會在機台或電腦主機上放哪一款台灣經典零食，祈求系統「一路順暢不當機」？',
      opts: ['綠色包裝的乖乖（奶油椰子）', '黃色包裝的乖乖（五香）', '紅色包裝的可樂果', '藍色包裝的義美小泡芙'],
      code: 113,
      explain: '「綠色乖乖」代表綠燈正常運作，而且絕對不能過期、也不能偷吃，是台灣科技業最強護國結界！'
    },
    {
      id: 'off_21',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '台灣開發票報公司帳時，一定要請店員打上「統一編號」，請問台灣營利事業統一編號總共是幾碼數字？',
      opts: ['6 碼', '8 碼', '10 碼', '12 碼'],
      code: 66,
      explain: '台灣公司統一編號固定是 8 碼數字，每次去買便當或文具報帳都要倒背如流！'
    },
    {
      id: 'off_22',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '在職場通訊中看到同事問「請問這份報告的 ETA 是什麼時候？」，請問 ETA 代表什麼？',
      opts: ['預計完成／到達時間（Estimated Time of Arrival）', '額外加班時數（Extra Time Allowed）', '緊急任務警報（Emergency Task Alert）', '電子簽核附件（Electronic Transfer Attachment）'],
      code: 113,
      explain: 'ETA 原意是預計抵達時間，在辦公室就是委婉問你「什麼時候交得出來？」！'
    },
    {
      id: 'off_23',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '在 Windows 電腦上，想要快速呼叫系統內建的「局部螢幕截圖工具」截一段畫面貼進群組，應按哪組快捷鍵？',
      opts: ['Win + Shift + S', 'Ctrl + Alt + P', 'Alt + Shift + C', 'Win + D'],
      code: 113,
      explain: 'Win + Shift + S 一秒框選截圖並複製到剪貼簿，上班回報進度必備神鍵！'
    },
    {
      id: 'off_24',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '依台灣《勞基法》規定，平日延長工時（加班）在「前 2 小時以內」，加班費至少應按平日每小時工資額加給多少？',
      opts: ['加給 1/4（約 1.25 倍）', '加給 1/3 以上（約 1.34 倍）', '加給 2/3 以上（約 1.67 倍）', '加給 1 倍（2 倍）'],
      code: 66,
      explain: '平日加班前 2 小時為 1.34 倍（加給 1/3 以上），第 3 小時起為 1.67 倍（加給 2/3 以上）！'
    },
    {
      id: 'off_25',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '從網頁複製一段文字貼到 Word 或簡報時，常連同原本的怪異底色字體一起貼上；在多數軟體按哪組鍵可以「只貼上純文字」？',
      opts: ['Ctrl + V', 'Ctrl + Shift + V', 'Ctrl + Alt + X', 'Shift + Insert'],
      code: 66,
      explain: 'Ctrl + Shift + V（貼上純文字）是做簡報跟寫 Email 保持排版乾淨的救星！'
    },
    {
      id: 'off_26',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '跟客戶或廠商合作前常需要簽署「NDA」，請問 NDA 的中文意思是什麼？',
      opts: ['年度採購合約', '保密協議（Non-Disclosure Agreement）', '新產品開發計畫', '免責賠償聲明'],
      code: 66,
      explain: 'NDA = Non-Disclosure Agreement（保密協議），科技業與專案合作最常見的文件！'
    },
    {
      id: 'off_27',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '在 Excel 裡想要直接編輯選中儲存格內的文字（不用滑鼠點兩下），按下鍵盤上哪一個功能鍵最快？',
      opts: ['F1', 'F2', 'F5', 'F12'],
      code: 66,
      explain: '按 F2 就能直接進入儲存格編輯模式（在檔案總管按 F2 則是快速重新命名檔案）！'
    },
    {
      id: 'off_28',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '依台灣《勞工請假規則》，勞工結婚依法可以請幾天「有薪婚假」？',
      opts: ['5 天', '7 天', '8 天', '14 天'],
      code: 95,
      explain: '台灣法定婚假為 8 日（工資照給），而且通常可於結婚日前 10 日起 3 個月內請畢！'
    },
    {
      id: 'off_29',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '辦公室聊天或行事曆上看到「WFH」，它代表什麼意思？',
      opts: ['每週五快樂（Weekly Friday Happy）', '在家工作（Work From Home）', '等待主管核准（Wait For Head）', '本週休假（Week Free Holiday）'],
      code: 66,
      explain: 'WFH = Work From Home（居家辦公），疫情後成為全球上班族最熟悉的縮寫之一！'
    },
    {
      id: 'off_30',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '寄送工作 Email 時，把主管放進「CC」欄位，其中 CC 原本是英文哪兩個字的縮寫？',
      opts: ['Company Chief（公司主管）', 'Carbon Copy（複寫紙副本）', 'Close Contact（緊密聯絡人）', 'Check Confirm（確認查核）'],
      code: 66,
      explain: 'CC = Carbon Copy，源自早期打字機墊複寫紙的年代，現在用來副知相關同事或主管！'
    },
    {
      id: 'off_31',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '台灣上班族外食常點排骨便當或雞腿便當，請問一顆正常大小的「超商茶葉蛋」熱量大約是多少大卡？',
      opts: ['約 25 大卡', '約 75 大卡', '約 180 大卡', '約 320 大卡'],
      code: 66,
      explain: '一顆茶葉蛋熱量約 70～75 大卡、富含優質蛋白質，是下午嘴饞最不罪惡的選擇！'
    },
    {
      id: 'off_32',
      cat: 'office',
      catLabel: '💼 上班族共鳴',
      q: '在 Windows 電腦同時開了十幾個視窗，想按一組鍵「一秒全部縮小回到桌面」，應該按哪一組？',
      opts: ['Win + D', 'Ctrl + D', 'Alt + D', 'Shift + D'],
      code: 113,
      explain: 'Win + D（Desktop）一秒切回桌面，再按一次就能把所有視窗全部還原！'
    },

    // ==================== 💰 全民估價王：台灣生活與 3C 物價 (18 題) ====================
    {
      id: 'pri_01',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【3C 配件比一比】下列哪一樣 Apple 台灣官網原價「最貴」？',
      opts: ['AirTag（單顆裝）', 'AirPods 4（一般無降噪版）', 'Apple Pencil（USB-C 版）', 'MagSafe 充電器（1 公尺）'],
      code: 66,
      explain: 'AirPods 4 一般版定價 NT$4,490 最貴；Apple Pencil (USB-C) 約 NT$2,690，MagSafe 約 NT$1,290，AirTag 單顆 NT$990。'
    },
    {
      id: 'pri_02',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【好市多熱銷估價】台灣好市多（Costco）美食部經典「烤全雞（美式烤雞）」一隻的售價大約落在哪個區間？',
      opts: ['NT$ 150 以下', 'NT$ 180 ～ 210', 'NT$ 280 ～ 320', 'NT$ 380 ～ 420'],
      code: 66,
      explain: '好市多烤全雞長年維持在 NT$189 左右，堪稱台灣抗通膨神物！'
    },
    {
      id: 'pri_03',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【超商銅板美食】台灣 7-ELEVEN 一顆經典「茶葉蛋」目前的標準售價是多少元？',
      opts: ['8 元', '10 元', '13 元', '15 元'],
      code: 66,
      explain: '7-ELEVEN 茶葉蛋一直堅守 10 元銅板價，是月底上班族的好朋友！'
    },
    {
      id: 'pri_04',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【交通估價王】台北車站搭台灣高鐵「標準車廂對號座」直達左營站，單程全票票價是多少？',
      opts: ['NT$ 1,190', 'NT$ 1,350', 'NT$ 1,490', 'NT$ 1,680'],
      code: 95,
      explain: '高鐵台北－左營標準車廂全票為 NT$1,490（商務車廂則是 NT$2,440）。'
    },
    {
      id: 'pri_05',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【好市多會員年費】台灣好市多一般「金星會員」一年的年費是多少元？',
      opts: ['NT$ 990', 'NT$ 1,200', 'NT$ 1,350', 'NT$ 1,800'],
      code: 95,
      explain: '一般金星會員年費為 NT$1,350；黑鑽卡會員則是 NT$3,000！'
    },
    {
      id: 'pri_06',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【訂閱經濟大比拚】下列哪一項台灣「個人標準月費方案」每月扣款金額最高？',
      opts: ['Spotify Individual 個人方案', 'YouTube Premium 個人方案', 'Netflix 標準方案（1080p）', 'iCloud+ 200GB 方案'],
      code: 95,
      explain: 'Netflix 標準方案每月約 NT$380 最高；YouTube Premium 個人約 NT$199、Spotify 約 NT$149、iCloud+ 200GB 為 NT$90。'
    },
    {
      id: 'pri_07',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【手搖飲與咖啡】台灣星巴克（Starbucks）一杯「特大杯（Venti）冰那堤」的門市原價大約落在哪裡？',
      opts: ['NT$ 110 ～ 125', 'NT$ 150 ～ 165', 'NT$ 190 ～ 210', 'NT$ 230 以上'],
      code: 66,
      explain: '星巴克特大杯那堤原價約 NT$155～160 左右，所以大家最愛等買一送一！'
    },
    {
      id: 'pri_08',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【台灣國民美食】鼎泰豐經典「小籠包（一籠 10 顆）」目前的門市售價最接近哪一個數字？',
      opts: ['NT$ 180', 'NT$ 220', 'NT$ 280', 'NT$ 360'],
      code: 95,
      explain: '鼎泰豐原味小籠包一籠 10 顆約 NT$280（另加 10% 服務費），平均一顆快 30 元啦！'
    },
    {
      id: 'pri_09',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【景點門票排排站】下列哪一個台灣知名景點的「一般成人全票」門票價格最高？',
      opts: ['台北市立動物園', '國立故宮博物院（國人優惠票）', '台北 101 觀景台（國人一般票）', '國立自然科學博物館（展示場）'],
      code: 95,
      explain: '台北 101 觀景台成人全票約 NT$600 最高！台北市立動物園只需 NT$100、故宮國人票 NT$150、科博館 NT$100。'
    },
    {
      id: 'pri_10',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【3C 家電估價】知名的「Dyson Supersonic 吹風機」台灣官方定價大約落在哪個區間？',
      opts: ['NT$ 5,000 ～ 7,900', 'NT$ 8,000 ～ 10,900', 'NT$ 12,900 ～ 15,600', 'NT$ 22,000 以上'],
      code: 95,
      explain: 'Dyson Supersonic 吹風機官方售價多在 NT$12,900～14,600 區間，是尾牙抽獎熱門常客！'
    },
    {
      id: 'pri_11',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【出國規費常識】在台灣自己去外交部領事事務局新辦／換發一本「一般成人 10 年期護照」，規費是多少元？',
      opts: ['NT$ 900', 'NT$ 1,300', 'NT$ 1,800', 'NT$ 2,400'],
      code: 66,
      explain: '台灣成人護照規費為 NT$1,300（未滿 14 歲為 NT$900），效期 10 年超划算！'
    },
    {
      id: 'pri_12',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【速食套餐比價】台灣麥當勞單點一個經典「大麥克（Big Mac）」漢堡的售價大約是多少？',
      opts: ['NT$ 55 ～ 60', 'NT$ 75 ～ 80', 'NT$ 105 ～ 115', 'NT$ 135 以上'],
      code: 66,
      explain: '單點大麥克約 NT$75～78 左右（經濟學人還拿大麥克指數來算各國物價呢！）。'
    },
    {
      id: 'pri_13',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【超商寄件運費】台灣 7-ELEVEN 交貨便或全家店到店（常溫一般件），寄送一次的標準運費是多少元？',
      opts: ['35 元', '45 元', '60 元', '80 元'],
      code: 95,
      explain: '超商常溫店到店標準運費為 60 元（如果買東西走賣貨便優惠活動則常是 38 元）。'
    },
    {
      id: 'pri_14',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【IKEA 必吃估價】去逛 IKEA 結帳出來必買一支經典「霜淇淋」，一支的售價是多少元？',
      opts: ['10 元', '20 元', '35 元', '49 元'],
      code: 113,
      explain: 'IKEA 原味霜淇淋多年來維持超佛心 10 元銅板價！'
    },
    {
      id: 'pri_15',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【3C 遊戲機】任天堂「Nintendo Switch OLED 主機」台灣官方建議售價最接近哪一個金額？',
      opts: ['NT$ 6,980', 'NT$ 8,880', 'NT$ 10,480', 'NT$ 15,980'],
      code: 95,
      explain: 'Switch OLED 台灣官方建議售價為 NT$10,480！'
    },
    {
      id: 'pri_16',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【電影票價】在台北市區大型連鎖影城（如威秀影城）買一張一般 2D 數位電影「全票」，大約落在哪個價格區間？',
      opts: ['NT$ 220 ～ 260', 'NT$ 340 ～ 390', 'NT$ 460 ～ 520', 'NT$ 580 以上'],
      code: 66,
      explain: '台北威秀一般 2D 全票約 NT$350～360 左右，刷信用卡優惠比較划算！'
    },
    {
      id: 'pri_17',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【生活小物比一比】下列哪一樣商品在一般市售原價通常「最便宜」？',
      opts: ['象印不鏽鋼保溫杯（480ml）', '知名品牌無線靜音滑鼠（如羅技 M331）', '一盒 12 顆裝金莎巧克力（T12/T16 禮盒）', '星巴克經典馬克杯'],
      code: 95,
      explain: '金莎巧克力禮盒約 NT$180～280；其餘三樣原價多落在 NT$500～900 以上。'
    },
    {
      id: 'pri_18',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【好市多必買】好市多美食部一杯「熱狗堡＋無限暢飲汽水」套餐，在台灣長年維持多少元？',
      opts: ['35 元', '50 元', '75 元', '99 元'],
      code: 66,
      explain: '好市多熱狗配汽水套餐從以前到現在一直維持 50 元，連創辦人都曾放話不准漲價！'
    },
    {
      id: 'pri_19',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【通勤估價】北北基（台北／新北／基隆）計程車「日間起跳價（1.25 公里內）」目前是多少元？',
      opts: ['70 元', '85 元', '100 元', '115 元'],
      code: 66,
      explain: '北北基計程車日間起跳價已調整為 85 元（夜間加成另加 20 元）！'
    },
    {
      id: 'pri_20',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【捷運通勤】台北捷運單程票「最低起跳票價」是多少元？',
      opts: ['15 元', '20 元', '25 元', '30 元'],
      code: 66,
      explain: '台北捷運單程起跳價為 20 元，搭通勤月票 TPASS 1200 更划算！'
    },
    {
      id: 'pri_21',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【IKEA 必買】紅遍全球、台灣 IKEA 超人氣「BLÅHAJ 經典大鯊魚玩偶（100 公分）」原價最接近多少？',
      opts: ['NT$ 299', 'NT$ 499', 'NT$ 699', 'NT$ 1,290'],
      code: 95,
      explain: 'IKEA 經典大鯊魚（100cm）定價約 NT$699，是無數辦公室午睡抱枕神物！'
    },
    {
      id: 'pri_22',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【超商咖啡比價】7-ELEVEN CITY CAFE 一杯「大杯冰美式」的門市原價是多少元？',
      opts: ['35 元', '45 元', '55 元', '65 元'],
      code: 66,
      explain: '超商大杯美式原價 45 元、大杯拿鐵 55 元，搭配寄杯優惠更省！'
    },
    {
      id: 'pri_23',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【零食估價】台灣國民零食「義美小泡芙（一盒 57g 經典包裝）」在一般超商的原價最接近多少元？',
      opts: ['20 元', '39 元', '65 元', '89 元'],
      code: 66,
      explain: '超商單盒原價約 39 元（大賣場三入組常特價更便宜），牛奶跟巧克力口味各有擁護者！'
    },
    {
      id: 'pri_24',
      cat: 'price',
      catLabel: '💰 全民估價王',
      q: '【蘋果全家桶】下列哪一樣 Apple 台灣官網原價最接近「一萬元台幣（NT$10,000）」？',
      opts: ['AirPods Pro 2（NT$7,490）', 'Apple Watch SE（NT$7,900 起）', 'iPad 第 10 代 Wi-Fi 版（NT$11,900）', 'MacBook Air M3（NT$35,900）'],
      code: 95,
      explain: 'iPad 第 10 代入門款官方價約 NT$11,900，最接近萬元大關！'
    },

    // ==================== 🎄 聖誕節＆交換禮物趣味冷知識 (10 題) ====================
    {
      id: 'xma_01',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '大家常把聖誕節縮寫成「Xmas」，請問其中的字母「X」原本是源自哪一種語言中代表「基督」的首字母？',
      opts: ['拉丁文', '古希臘文', '法文', '德文'],
      code: 66,
      explain: '源自古希臘文 Χριστός（Christos）的首字母 Χ（Chi），長得像英文 X，並不是隨便亂縮寫喔！'
    },
    {
      id: 'xma_02',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '傳說中幫聖誕老人拉雪橇、擁有發光紅鼻子的領頭馴鹿叫什麼名字？',
      opts: ['魯道夫（Rudolph）', '羅伯特（Robert）', '雷克斯（Rex）', '路易斯（Louis）'],
      code: 113,
      explain: '紅鼻子馴鹿魯道夫（Rudolph）負責在暴風雪夜裡用發光紅鼻子替大家照路！'
    },
    {
      id: 'xma_03',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '在歐美傳統裡，如果兩個人在聖誕派對上剛好同時站在「某種植物」下方，習俗上會要親吻一下？',
      opts: ['聖誕紅', '槲寄生（Mistletoe）', '迷迭香', '蒲公英'],
      code: 66,
      explain: '在槲寄生（Mistletoe）下親吻象徵祝福與好運，不過公司派對還是擊掌就好！'
    },
    {
      id: 'xma_04',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '經典聖誕神曲《Jingle Bells（鈴兒響叮噹）》在 1857 年剛創作完成時，原本其實是為了哪一個節日寫的歌？',
      opts: ['感恩節', '萬聖節', '情人節', '復活節'],
      code: 113,
      explain: '它原本是為了「感恩節」寫的冬季雪橇歌，後來因為太洗腦才變成聖誕節代表曲！'
    },
    {
      id: 'xma_05',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '「聖誕老人穿著大紅色套裝、白鬍子笑咪咪」的現代經典形象，主要是在 1930 年代被哪一家飲料公司的冬季廣告發揚光大？',
      opts: ['百事可樂', '可口可樂', '星巴克', '立頓紅茶'],
      code: 66,
      explain: '可口可樂在 1931 年請插畫家畫出紅衣白鬚的慈祥聖誕老人，從此定型全世界對聖誕老人的印象！'
    },
    {
      id: 'xma_06',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '世界上公認的「聖誕老人村（Santa Claus Village）」位於北極圈線上，請問它在哪一個北歐國家？',
      opts: ['瑞典', '挪威', '芬蘭', '冰島'],
      code: 95,
      explain: '位於芬蘭拉普蘭省的羅瓦涅米（Rovaniemi），寄信到那裡真的會收到聖誕老人回信！'
    },
    {
      id: 'xma_07',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '在日本，12 月 24 日平安夜有一個非常特別、甚至要提前幾週預訂的全民飲食習俗，請問他們都去買什麼吃？',
      opts: ['拉麵', '肯德基炸雞（KFC）', '壽司拼盤', '牛丼'],
      code: 66,
      explain: '因為 1970 年代肯德基「クリスマスにはケンタッキー（聖誕節就要吃肯德基）」廣告大成功，至今仍是日本平安夜必吃！'
    },
    {
      id: 'xma_08',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '每年 12 月 26 日（聖誕節隔天）在英國、加拿大、澳洲等國被稱為什麼節日，也是年終大打折的日子？',
      opts: ['節禮日（Boxing Day）', '開箱日（Opening Day）', '雪人日（Snowman Day）', '感恩返還日（Return Day）'],
      code: 113,
      explain: '12/26 是 Boxing Day（節禮日），最初是把裝滿禮物的聖誕盒送給僕人與基層工作者的日子！'
    },
    {
      id: 'xma_09',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '我們常玩的「交換禮物」如果在歐美派對變成互相搶禮物、帶點惡搞趣味的版本，英文通常稱為什麼遊戲？',
      opts: ['Black Cat（黑貓遊戲）', 'White Elephant（白象交換禮物）', 'Red Fox（紅狐狸遊戲）', 'Golden Bear（金熊遊戲）'],
      code: 66,
      explain: 'White Elephant（白象交換禮物）是歐美最經典的派對交換禮物玩法，今天我們升級成「電腦強迫交換版」更不傷和氣！'
    },
    {
      id: 'xma_10',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '經典聖誕歌《All I Want for Christmas Is You》每年冬天都會重返排行榜冠軍，請問原唱是哪位天后？',
      opts: ['泰勒絲（Taylor Swift）', '瑪麗亞・凱莉（Mariah Carey）', '席琳・狄翁（Celine Dion）', '愛黛兒（Adele）'],
      code: 66,
      explain: '瑪麗亞・凱莉每年 11 月一到就會「解凍」收版稅，堪稱全球最強聖誕養老金神曲！'
    },
    {
      id: 'xma_11',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '傳說中幫聖誕老人拉雪橇的馴鹿總共有幾隻（包含紅鼻子領頭鹿魯道夫在內）？',
      opts: ['6 隻', '8 隻', '9 隻', '12 隻'],
      code: 95,
      explain: '原本有 8 隻經典馴鹿，1939 年加上紅鼻子魯道夫後就變成 9 隻超強團隊！'
    },
    {
      id: 'xma_12',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '在台灣，每年的 12 月 25 日除了是聖誕節之外，也是哪一個國家紀念日？',
      opts: ['台灣光復節', '行憲紀念日', '青年節', '教師節'],
      code: 66,
      explain: '12 月 25 日同時是台灣的行憲紀念日（老一輩上班族都還記得以前這天有放假呢！）。'
    },
    {
      id: 'xma_13',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '在現代裝飾聖誕樹的習俗中，歷史上最早開始在家裡擺放並裝飾「聖誕樹」的是哪一個國家？',
      opts: ['美國', '德國', '英國', '澳洲'],
      code: 66,
      explain: '16 世紀德國人率先在冬季把常青樹搬進屋內裝飾，後來經英國王室推廣到全世界！'
    },
    {
      id: 'xma_14',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '經典聖誕名曲《平安夜（Silent Night）》最初是在 1818 年的哪一個歐洲國家誕生並首演的？',
      opts: ['法國', '義大利', '奧地利', '瑞士'],
      code: 95,
      explain: '《平安夜》誕生於奧地利薩爾斯堡附近的小教堂，因為當時管風琴壞了才改用吉他伴奏首演！'
    },
    {
      id: 'xma_15',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '聖誕節常見的「薑餅屋（Gingerbread House）」之所以廣為流行，主要受到哪一篇格林童話的影響？',
      opts: ['白雪公主', '糖果屋（韓賽爾與葛麗特）', '灰姑娘', '小紅帽'],
      code: 66,
      explain: '19 世紀《糖果屋》出版大紅後，德國麵包師傅便開始流行製作精緻的聖誕薑餅屋！'
    },
    {
      id: 'xma_16',
      cat: 'xmas',
      catLabel: '🎄 聖誕趣味題',
      q: '當北半球（像台灣與歐美）在冷颼颼的冬天過聖誕節時，位於南半球的澳洲人 12 月 25 日最常見的慶祝活動是什麼？',
      opts: ['去滑雪場堆雪人', '去海邊衝浪＆沙灘烤肉（BBQ）', '賞櫻花野餐', '泡露天溫泉看雪'],
      code: 66,
      explain: '澳洲 12 月正值盛夏，穿著短褲戴聖誕帽在海灘 BBQ 衝浪是澳洲最經典的聖誕風景！'
    }
  ];
})();
