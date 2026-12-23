(() => {
  'use strict';

  const EMOJIS = ['🎅', '🦌', '😈', '🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🦄', '🐨', '🐧', '🐻', '🐰', '🐱', '⛄', '🎁', '⭐'];
  const PLAYER_ID_KEY = 'xinen_115_player_id';
  const params = new URLSearchParams(location.search);
  const isDemoPhone = params.get('demo') === '1';
  const storage = isDemoPhone ? sessionStorage : localStorage;

  let playerId = storage.getItem(PLAYER_ID_KEY) || '';
  let roomCodeFromUrl = (location.pathname.split('/')[2] || '').toUpperCase();
  let state = null;
  let joined = false;
  let pickAvatarType = 'emoji';
  let pickAvatarData = isDemoPhone ? '🎅' : EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
  let lastKnownGiftNum = null;
  let es = null;
  let activeDrawTaskKey = '';

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function toast(msg) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    document.getElementById('toastStack').appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }
  function postJson(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  }

  function compressSelfie(file, cb) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = 160; c.height = 160;
        const ctx = c.getContext('2d');
        const min = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, 160, 160);
        cb(c.toDataURL('image/jpeg', 0.72));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  function connectSse() {
    if (es) es.close();
    es = new EventSource(`/api/events?role=player&playerId=${encodeURIComponent(playerId)}`);
    es.addEventListener('state', (e) => {
      state = JSON.parse(e.data);
      const me = state.players.find((p) => p.id === playerId);
      joined = Boolean(me);
      if (me) {
        const myGift = state.gifts.find((g) => g.ownerId === me.id);
        if (myGift && lastKnownGiftNum !== null && myGift.num !== lastKnownGiftNum) {
          if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
          toast(`🌪️ 命運交換！你的禮物編號變成 #${pad2(myGift.num)}！`);
        }
        if (myGift) lastKnownGiftNum = myGift.num;
      }
      render();
    });
  }

  function render() {
    const main = document.getElementById('phoneMain');
    const hud = document.getElementById('phoneTopUser');

    if (!joined || !state) {
      hud.innerHTML = `🎄 房間碼 <strong class="gold">${esc(roomCodeFromUrl || state?.roomCode || '----')}</strong>`;
      renderJoinForm(main);
      return;
    }
    const me = state.players.find((p) => p.id === playerId);
    if (!me) { joined = false; renderJoinForm(main); return; }

    const pMap = { lobby: '派對大廳', curse: '秘密詛咒', trial_minority: '少數決', trial_number: '獨佔數字', appraiser: '黃金估價師', drawing: '靈魂傳畫', fate: '命運翻牌', assign: '拉霸配號', swap: '強迫交換', unbox: '開箱驗貨', report: '終局戰報' };
    const av = me.avatarType === 'photo' ? `<span class="avatar-circle" style="width:28px;height:28px;"><img src="${me.avatarData}" alt=""/></span>` : `<span class="avatar-circle" style="width:28px;height:28px;font-size:1rem;">${esc(me.avatarData)}</span>`;
    hud.innerHTML = `${av} <span>${esc(me.name)}</span> · <span class="gold small">${me.score}分</span> · <span class="muted small">${pMap[state.stage] || ''}</span>`;

    // Shield interception priority
    const shPrompt = state.swap.activeModal === 'wheel' ? state.swap.wheelState?.pendingShieldPrompt : state.swap.activeModal === 'miniquiz' ? state.swap.miniQuizState?.pendingShieldPrompt : null;
    if (shPrompt && shPrompt.shieldedIds.includes(me.id)) return renderShieldPrompt(main, me, shPrompt);

    // Survival mini-quiz priority
    if (state.swap.activeModal === 'miniquiz' && state.swap.miniQuizState && !state.swap.miniQuizState.resultChanges) {
      return renderMiniQuiz(main, state.swap.miniQuizState);
    }

    // Do not wipe active drawing canvas on unrelated SSE ticks!
    if (state.stage === 'drawing' && state.drawing.phase === 'play' && state.drawing.myTask?.role === 'draw') {
      const key = `${state.drawing.roundNum}_${state.drawing.myTask.chainIdx}_${state.drawing.myTask.stepIdx}`;
      if (activeDrawTaskKey === key) return;
      activeDrawTaskKey = key;
      return renderDrawingPad(main, state.drawing.myTask, state.drawing.roundNum || 1);
    } else {
      activeDrawTaskKey = '';
    }

    if (state.stage === 'lobby') {
      const n = state.players.filter((p) => !p.isOffsite).length;
      const myNum = state.mySecretGiftNum ? `#${pad2(state.mySecretGiftNum)}` : '--';
      main.innerHTML = `
        <div class="phone-center">
          <div style="font-size:3.8rem;">🎄</div>
          <h2 style="font-size:1.65rem;">已加入，${esc(me.name)}</h2>
          <div class="glass" style="border-color:var(--gold);padding:16px 22px;width:100%;">
            <div class="small muted">你帶來的禮物今日專屬秘密代號</div>
            <div style="font-size:2.8rem;font-weight:900;" class="gold">${myNum}</div>
            <div class="small muted">對應角落貼著你名字的禮物・請對同事保密！</div>
          </div>
          <p class="muted small">目前 ${n} 人・等待主持人開始（請保持此頁開啟）</p>
        </div>`;
    } else if (state.stage === 'curse') renderCurse(main, me);
    else if (state.stage === 'trial_minority') renderMinority(main);
    else if (state.stage === 'trial_number') renderNumber(main);
    else if (state.stage === 'appraiser') renderAppraiser(main);
    else if (state.stage === 'drawing') renderDrawingWaitOrGuess(main);
    else if (state.stage === 'fate') renderFate(main);
    else if (state.stage === 'assign' || state.stage === 'swap' || state.stage === 'unbox') renderGiftCard(main, me);
    else if (state.stage === 'report') renderBattleReport(main, me);
  }

  function renderJoinForm(main) {
    const codeVal = roomCodeFromUrl || state?.roomCode || '';
    const prev = pickAvatarType === 'photo' ? `<img src="${pickAvatarData}" alt=""/>` : esc(pickAvatarData);
    main.innerHTML = `
      <div class="glass phone-center">
        <div class="phase-eyebrow">DEVIL'S EVE · XINEN 115</div>
        <h2 style="font-size:1.5rem;">加入聖誕生存戰</h2>
        <div class="avatar-preview-lg">${prev}</div>
        <div style="display:flex;gap:8px;">
          <label class="btn btn-glass btn-sm" style="cursor:pointer;">📷 自拍<input type="file" accept="image/*" capture="user" id="inSelf" style="display:none;"/></label>
          <label class="btn btn-glass btn-sm" style="cursor:pointer;">🖼️ 相簿<input type="file" accept="image/*" id="inAlb" style="display:none;"/></label>
          <button type="button" class="btn btn-glass btn-sm" id="btnRand">🎲 隨機</button>
        </div>
        <form id="fJoin" style="width:100%;display:flex;flex-direction:column;gap:12px;margin-top:6px;">
          <input type="text" id="inCode" value="${esc(codeVal)}" maxlength="4" placeholder="4 碼房間碼" style="text-align:center;font-weight:900;letter-spacing:0.2em;text-transform:uppercase;" required />
          <input type="text" id="inName" maxlength="10" placeholder="輸入你的暱稱（最多 10 字）" style="text-align:center;font-size:1.1rem;" required />
          <button type="submit" class="btn btn-devil btn-lg btn-block">🔥 加入遊戲</button>
        </form>
      </div>`;
    const onF = (e) => { const f = e.target.files?.[0]; if (f) compressSelfie(f, (d) => { pickAvatarType = 'photo'; pickAvatarData = d; renderJoinForm(main); }); };
    document.getElementById('inSelf').onchange = onF;
    document.getElementById('inAlb').onchange = onF;
    document.getElementById('btnRand').onclick = () => { pickAvatarType = 'emoji'; pickAvatarData = EMOJIS[Math.floor(Math.random() * EMOJIS.length)]; renderJoinForm(main); };
    document.getElementById('fJoin').onsubmit = async (e) => {
      e.preventDefault();
      const d = await postJson('/api/player/join', { code: document.getElementById('inCode').value, playerId, name: document.getElementById('inName').value, avatarType: pickAvatarType, avatarData: pickAvatarData });
      if (!d.ok) return toast('❌ ' + (d.error || '加入失敗'));
      playerId = d.playerId; storage.setItem(PLAYER_ID_KEY, playerId); joined = true; connectSse();
    };
  }

  function renderCurse(main, me) {
    if (state.curse.myTargetId) {
      const t = state.players.find((x) => x.id === state.curse.myTargetId);
      main.innerHTML = `<div class="phone-center"><div style="font-size:4rem;">🕯️😈</div><h2>秘密詛咒契約已封印</h2><p class="crimson">你偷偷詛咒了：<strong>${esc(t?.name || '')}</strong></p><p class="muted small">這份秘密將在終局前夕大公開，請先保密！</p></div>`;
      return;
    }
    const others = state.players.filter((p) => !p.isOffsite && p.id !== me.id);
    main.innerHTML = `
      <div class="phone-center" style="width:100%;">
        <div class="phase-eyebrow">SECRET CURSE CONTRACT</div>
        <h2>🕯️ 偷偷詛咒一位同事</h2>
        <p class="muted small">被詛咒最多次的人將成為「全場公敵」並扣分！</p>
        <div class="avatar-cloud" style="justify-content:center;width:100%;">
          ${others.map((p) => `<button class="avatar-chip" style="color:#fff;" data-curse="${p.id}"><span>${p.avatarType === 'photo' ? '😈' : esc(p.avatarData)}</span><span>${esc(p.name)}</span></button>`).join('')}
        </div>
      </div>`;
    main.querySelectorAll('[data-curse]').forEach((b) => (b.onclick = () => postJson('/api/player/curse', { playerId, targetId: b.dataset.curse })));
  }

  function renderMinority(main) {
    const m = state.minority; const q = m.question;
    if (!q) return;
    if (m.revealed) {
      const won = m.winningSide === 'TIE' || m.myVote === m.winningSide;
      main.innerHTML = `<div class="phone-center"><div style="font-size:4rem;">${won ? '🏆' : '💥'}</div><h2>${m.winningSide === 'TIE' ? '平手 +50 分！' : won ? '少數派獲勝 +150 分！' : '落入多數派！'}</h2><p class="muted">A: ${m.countA} 票 vs B: ${m.countB} 票</p></div>`;
      return;
    }
    main.innerHTML = `
      <div class="phone-center" style="width:100%;">
        <span class="tag tag-gold">⚖️ 少數派獲勝 (+150 分)</span>
        <h3 style="font-size:1.25rem;">${esc(q.q)}</h3>
        <button class="btn ${m.myVote === 'A' ? 'btn-devil' : 'btn-glass'} btn-lg btn-block" data-mv="A" ${m.myVote ? 'disabled' : ''}>A. ${esc(q.a)}</button>
        <button class="btn ${m.myVote === 'B' ? 'btn-primary' : 'btn-glass'} btn-lg btn-block" data-mv="B" ${m.myVote ? 'disabled' : ''}>B. ${esc(q.b)}</button>
        ${m.myVote ? '<div class="gold small">✅ 已鎖定選項 ' + m.myVote + '，等待開票！</div>' : ''}
      </div>`;
    main.querySelectorAll('[data-mv]').forEach((b) => (b.onclick = () => postJson('/api/player/minority', { playerId, side: b.dataset.mv })));
  }

  function renderNumber(main) {
    const nt = state.numberTrial;
    if (nt.revealed) {
      main.innerHTML = `<div class="phone-center"><div style="font-size:4rem;">💎</div><h2>獨佔數字已揭曉！</h2><p class="gold">請看大螢幕確認你是否撞號爆掉！</p></div>`;
      return;
    }
    main.innerHTML = `
      <div class="phone-center" style="width:100%;">
        <span class="tag tag-gold">💎 最高且不撞號者 +250 分</span>
        <h3>秘密選擇 1 ～ 10</h3>
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;width:100%;margin:10px 0;">
          ${Array.from({ length: 10 }, (_, i) => {
            const n = i + 1;
            return `<button class="btn ${nt.myPick === n ? 'btn-gold' : 'btn-glass'}" style="padding:18px 0;font-size:1.3rem;" data-np="${n}" ${nt.myPick ? 'disabled' : ''}>${n}</button>`;
          }).join('')}
        </div>
        ${nt.myPick ? `<div class="gold">✅ 已鎖定數字【${nt.myPick}】，祝你不要撞號！</div>` : '<div class="muted small">跟任何同事撞號就會直接歸零！</div>'}
      </div>`;
    main.querySelectorAll('[data-np]').forEach((b) => (b.onclick = () => postJson('/api/player/number', { playerId, num: Number(b.dataset.np) })));
  }

  function renderAppraiser(main) {
    const app = state.appraiser; const it = app.item;
    if (!it) return;
    if (it.mode === 'price') {
      if (app.revealed) {
        main.innerHTML = `<div class="phone-center"><div style="font-size:3.6rem;">${it.emoji}</div><h2>官方原價 NT$ ${it.officialPrice.toLocaleString()}</h2><p class="muted">你猜了：${app.myPriceGuess !== null ? 'NT$ ' + app.myPriceGuess.toLocaleString() : '未出價'}</p></div>`;
        return;
      }
      if (app.myPriceGuess !== null) {
        main.innerHTML = `<div class="phone-center"><div style="font-size:3.6rem;">💰</div><h2>已出價 NT$ ${app.myPriceGuess.toLocaleString()}</h2><p class="muted">等待大螢幕揭曉官方價格！</p></div>`;
        return;
      }
      main.innerHTML = `
        <div class="phone-center glass" style="width:100%;">
          <span class="tag tag-gold">💰 黃金估價師</span>
          <div style="font-size:3.5rem;">${it.emoji}</div>
          <h3>${esc(it.name)}</h3>
          <p class="muted small">${esc(it.hint)}</p>
          <form id="fPrice" style="width:100%;display:flex;flex-direction:column;gap:12px;">
            <input type="number" id="inPrice" min="1" placeholder="輸入台幣價格（例如 189）" style="text-align:center;font-size:1.5rem;font-weight:900;" required />
            <button type="submit" class="btn btn-gold btn-lg btn-block">💰 鎖定估價！</button>
          </form>
        </div>`;
      document.getElementById('fPrice').onsubmit = (e) => { e.preventDefault(); postJson('/api/player/appraise', { playerId, price: Number(document.getElementById('inPrice').value) }); };
    } else {
      const letters = ['A', 'B', 'C', 'D'];
      const myC = app.myQuizChoice;
      main.innerHTML = `
        <div class="phone-center" style="width:100%;">
          <span class="tag tag-crimson">${esc(it.catLabel)}</span>
          <h3 style="font-size:1.15rem;">${esc(it.q)}</h3>
          ${app.revealed ? `<div class="glass" style="width:100%;"><h2 style="color:${myC === it.correctIdx ? '#6ee7b7' : '#fda4af'};">${myC === it.correctIdx ? '✅ 答對 +100！' : '❌ 答錯了！'}</h2><p class="small gold">正解：${letters[it.correctIdx]} · ${esc(it.opts[it.correctIdx])}</p></div>` : `<div class="phone-abcd-grid">${it.opts.map((o, i) => `<button class="phone-opt-btn ${myC === i ? 'picked' : ''}" data-qa="${i}" ${myC !== -1 ? 'disabled' : ''}><span class="opt-badge" style="background:${['#e11d48', '#2563eb', '#d97706', '#059669'][i]};">${letters[i]}</span><span class="small">${esc(o)}</span></button>`).join('')}</div>`}
        </div>`;
      main.querySelectorAll('[data-qa]').forEach((b) => (b.onclick = () => postJson('/api/player/answer', { playerId, choice: Number(b.dataset.qa), mode: 'quiz' })));
    }
  }

  function renderDrawingPad(main, task, roundNum = 1) {
    main.innerHTML = `
      <div class="phone-center" style="width:100%;">
        <span class="tag tag-gold">🎨 靈魂傳畫 第 ${roundNum} 回 · 第 ${task.stepIdx + 1} / ${task.totalSteps} 棒</span>
        ${task.prompt ? `<h2 class="gold">題目：「${esc(task.prompt)}」</h2>` : `<div class="small muted">請看上一棒的靈魂畫作並接力重畫：</div><img src="${task.prevImage}" style="width:190px;border-radius:10px;border:1px solid var(--gold);" />`}
        <canvas id="drawPad" width="320" height="240" class="draw-canvas"></canvas>
        <div class="draw-tools">
          <button class="swatch" style="background:#ffffff;" data-col="#ffffff" title="白"></button>
          <button class="swatch" style="background:#e11d48;" data-col="#e11d48" title="紅"></button>
          <button class="swatch" style="background:#f59e0b;" data-col="#f59e0b" title="金"></button>
          <button class="swatch" style="background:#38bdf8;" data-col="#38bdf8" title="藍"></button>
          <button class="swatch" style="background:#10b981;" data-col="#10b981" title="綠"></button>
          <button class="swatch" style="background:#c084fc;" data-col="#c084fc" title="紫"></button>
          <button class="btn btn-glass btn-sm" data-col="#0b0c14">🧽 橡皮擦</button>
        </div>
        <div class="draw-tools">
          <button class="btn btn-glass btn-sm" data-sz="3">細</button>
          <button class="btn btn-gold btn-sm" data-sz="6">中</button>
          <button class="btn btn-glass btn-sm" data-sz="11">粗</button>
          <button class="btn btn-glass btn-sm" id="btnUndoStroke">↩ 復原一筆</button>
          <button class="btn btn-glass btn-sm" id="btnClrPad">🗑️ 清除</button>
        </div>
        <button class="btn btn-gold btn-lg btn-block" id="btnSubDraw">🚀 送出靈魂畫作！</button>
      </div>`;

    const c = document.getElementById('drawPad');
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0b0c14'; ctx.fillRect(0, 0, 320, 240);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = '#ffffff';
    let drawing = false;
    const strokeHistory = [];

    const saveSnap = () => {
      try {
        strokeHistory.push(ctx.getImageData(0, 0, 320, 240));
        if (strokeHistory.length > 15) strokeHistory.shift();
      } catch (_) {}
    };

    const getPos = (ev) => {
      const r = c.getBoundingClientRect();
      return { x: ((ev.clientX - r.left) / r.width) * 320, y: ((ev.clientY - r.top) / r.height) * 240 };
    };
    c.addEventListener('pointerdown', (e) => {
      saveSnap();
      drawing = true;
      c.setPointerCapture(e.pointerId);
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    });
    c.addEventListener('pointermove', (e) => { if (!drawing) return; const p = getPos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); });
    c.addEventListener('pointerup', () => { drawing = false; });

    main.querySelectorAll('[data-col]').forEach((b) => (b.onclick = () => { ctx.strokeStyle = b.dataset.col; }));
    main.querySelectorAll('[data-sz]').forEach((b) => (b.onclick = () => {
      ctx.lineWidth = Number(b.dataset.sz);
      main.querySelectorAll('[data-sz]').forEach((x) => { x.classList.remove('btn-gold'); x.classList.add('btn-glass'); });
      b.classList.remove('btn-glass'); b.classList.add('btn-gold');
    }));
    document.getElementById('btnUndoStroke').onclick = () => {
      if (strokeHistory.length > 0) ctx.putImageData(strokeHistory.pop(), 0, 0);
    };
    document.getElementById('btnClrPad').onclick = () => { saveSnap(); ctx.fillStyle = '#0b0c14'; ctx.fillRect(0, 0, 320, 240); };
    document.getElementById('btnSubDraw').onclick = () => {
      const imgData = c.toDataURL('image/jpeg', 0.65);
      activeDrawTaskKey = '';
      postJson('/api/player/draw', { playerId, chainIdx: task.chainIdx, stepIdx: task.stepIdx, imageData: imgData });
    };
  }

  function renderDrawingWaitOrGuess(main) {
    const task = state.drawing.myTask;
    if (state.drawing.phase === 'showcase') {
      main.innerHTML = `<div class="phone-center"><div style="font-size:4rem;">🖼️</div><h2>靈魂畫廊大公開！</h2><p class="gold">請看大螢幕笑到流淚！</p></div>`;
      return;
    }
    if (task && task.role === 'guess') {
      main.innerHTML = `
        <div class="phone-center glass" style="width:100%;">
          <span class="tag tag-crimson">🎨 壓軸猜題棒！</span>
          <h3>請問這張靈魂畫作到底畫了什麼？</h3>
          <img src="${task.prevImage}" style="width:100%;max-width:300px;border-radius:12px;border:2px solid var(--gold);" />
          <form id="fGuess" style="width:100%;display:flex;flex-direction:column;gap:10px;margin-top:8px;">
            <input type="text" id="inGuess" placeholder="輸入你的答案..." required style="text-align:center;" />
            <button type="submit" class="btn btn-devil btn-lg btn-block">✨ 送出猜題！</button>
          </form>
        </div>`;
      document.getElementById('fGuess').onsubmit = (e) => { e.preventDefault(); postJson('/api/player/drawGuess', { playerId, chainIdx: task.chainIdx, guess: document.getElementById('inGuess').value }); };
      return;
    }
    main.innerHTML = `<div class="phone-center"><div style="font-size:3.8rem;">🎨</div><h2>靈魂傳畫進行中…</h2><p class="muted">輪到你作畫或猜題時，手機會自動跳出畫板！</p></div>`;
  }

  function renderFate(main) {
    const my = state.fate.myFlip;
    if (my) {
      main.innerHTML = `<div class="phone-center glass" style="border-color:var(--gold);"><div style="font-size:3.5rem;">🃏</div><h2 class="gold">${esc(my.card.title)}</h2><p>${esc(my.card.desc)}</p><p class="muted small">等待大螢幕清算秘密詛咒契約！</p></div>`;
      return;
    }
    main.innerHTML = `
      <div class="phone-center" style="width:100%;">
        <div class="phase-eyebrow">FINAL FATE FLIP</div>
        <h2>🃏 最後機會：翻開一張命運牌！</h2>
        <div class="fate-cards-row">
          <button class="fate-pick-card" data-fc="0">😈<span class="small">I</span></button>
          <button class="fate-pick-card" data-fc="1">😈<span class="small">II</span></button>
          <button class="fate-pick-card" data-fc="2">😈<span class="small">III</span></button>
        </div>
      </div>`;
    main.querySelectorAll('[data-fc]').forEach((b) => (b.onclick = () => postJson('/api/player/fate', { playerId, cardIdx: Number(b.dataset.fc) })));
  }

  function renderMiniQuiz(main, mq) {
    const q = mq.question; const letters = ['A', 'B', 'C', 'D']; const myC = mq.myAnswer;
    main.innerHTML = `
      <div class="phone-center" style="width:100%;">
        <span class="tag tag-crimson">⚔️ 生存加賽題（答錯強制洗牌！）</span>
        <h3 style="font-size:1.15rem;">${esc(q.q)}</h3>
        ${mq.revealed ? `<div class="glass" style="width:100%;"><h2 style="color:${myC === q.correctIdx ? '#6ee7b7' : '#fda4af'};">${myC === q.correctIdx ? '✅ 安全免疫！' : '🌪️ 準備被大洗牌！'}</h2></div>` : `<div class="phone-abcd-grid">${q.opts.map((o, i) => `<button class="phone-opt-btn ${myC === i ? 'picked' : ''}" data-ma="${i}" ${myC !== -1 ? 'disabled' : ''}><span class="opt-badge" style="background:${['#e11d48', '#2563eb', '#d97706', '#059669'][i]};">${letters[i]}</span><span class="small">${esc(o)}</span></button>`).join('')}</div>`}
      </div>`;
    main.querySelectorAll('[data-ma]').forEach((b) => (b.onclick = () => postJson('/api/player/answer', { playerId, choice: Number(b.dataset.ma), mode: 'miniquiz' })));
  }

  function renderShieldPrompt(main, me, pr) {
    const using = pr.decisions[me.id] !== false;
    main.innerHTML = `<div class="phone-center glass" style="border-color:var(--emerald);"><div style="font-size:3.8rem;">🛡️</div><h2 style="color:#6ee7b7;">你被大風吹點名了！</h2><button class="btn ${using ? 'btn-emerald' : 'btn-glass'} btn-lg btn-block" id="bShY">🛡️ 消耗護盾抵擋！</button><button class="btn ${!using ? 'btn-gold' : 'btn-glass'} btn-block" id="bShN">接受交換，保留護盾</button></div>`;
    document.getElementById('bShY').onclick = () => postJson('/api/player/shield', { playerId, useShield: true });
    document.getElementById('bShN').onclick = () => postJson('/api/player/shield', { playerId, useShield: false });
  }

  function renderGiftCard(main, me) {
    const g = state.gifts.find((x) => x.ownerId === me.id);
    const isSelfGift = Boolean(g && state.mySecretGiftNum && g.num === state.mySecretGiftNum);
    main.innerHTML = `
      <div class="phone-center" style="width:100%;">
        ${state.mySecretGiftNum ? `<div class="tag tag-gold">🔒 我帶來的禮物秘密代號：#${pad2(state.mySecretGiftNum)}</div>` : ''}
        <div class="phone-gift-hero" style="${isSelfGift ? 'border-color:var(--crimson);background:rgba(225,29,72,0.22);' : ''}">
          <div class="small muted">${isSelfGift ? '🚨 警報！你目前拿到的是自己送的禮物！' : '你目前持有的禮物編號'}</div>
          <div class="giant-num">${g ? `#${pad2(g.num)}` : '??'}</div>
          ${
            state.giftsRevealed && g && g.donorName
              ? `<div style="font-size:1.3rem;font-weight:900;color:#6ee7b7;margin-top:6px;">🎉 請去角落領取【${esc(g.donorName)}】的禮物！</div>`
              : isSelfGift
                ? `<div class="crimson small" style="font-weight:900;">快按下方紅色按鈕啟動宿命反彈！</div>`
                : '<div class="muted small">請盯緊大螢幕，隨時可能強制大風吹！</div>'
          }
          ${g && g.opened ? `<div class="gold" style="margin-top:6px;font-weight:800;">🎁 ${esc(g.name)}</div>` : ''}
          <div style="display:flex;gap:8px;justify-content:center;margin-top:10px;">${me.hasShield ? '<span class="tag tag-gold">🛡️ 護盾待命</span>' : ''}${me.locked ? '<span class="tag tag-gold">🔒 已永久封印</span>' : ''}</div>
        </div>
        ${g && (state.stage === 'swap' || state.stage === 'unbox') ? `<button class="btn btn-devil btn-lg btn-block" id="bReb">🚨 ${isSelfGift ? '我拿到自己的禮物了！立即啟動宿命反彈！' : '碰到自己買的禮物（宿命反彈）'}</button>` : ''}
      </div>`;
    const rb = document.getElementById('bReb');
    if (rb) rb.onclick = () => { if (isSelfGift || confirm(`確定 #${pad2(g.num)} 是你自己準備的禮物？`)) postJson('/api/player/rebound', { playerId }); };
  }

  function renderBattleReport(main, me) {
    const g = state.gifts.find((x) => x.ownerId === me.id);
    let en = 'SURVIVOR OF EVE', zh = '平安夜倖存者';
    if (state.curse.publicEnemyId === me.id) { en = 'PUBLIC ENEMY'; zh = '全場公敵'; }
    else if (me.rank === 1) { en = 'THE CHOSEN DEVIL'; zh = '生存總冠軍魔王'; }
    else if (me.reboundCount > 0) { en = 'CURSED MIRROR'; zh = '宿命反彈之子'; }
    else if (me.swapCount >= 3) { en = 'GOD OF FATE'; zh = '命運大風吹之神'; }
    else if (me.locked) { en = 'DIVINE GUARDIAN'; zh = '天選封印守護者'; }

    main.innerHTML = `<div class="phone-center"><div class="gold small">🎉 你的 DEVIL'S EVE 專屬終局戰報卡已生成</div><canvas id="repC" width="720" height="1040" class="report-canvas-preview"></canvas><button class="btn btn-gold btn-lg btn-block" id="btnDlC">📥 儲存終局戰報卡</button></div>`;
    const c = document.getElementById('repC'); const ctx = c.getContext('2d');
    const draw = (img = null) => {
      const gr = ctx.createLinearGradient(0, 0, 720, 1040);
      gr.addColorStop(0, '#140610'); gr.addColorStop(0.5, '#040509'); gr.addColorStop(1, '#1c0913');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, 720, 1040);
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 8; ctx.strokeRect(24, 24, 672, 992);
      ctx.textAlign = 'center'; ctx.fillStyle = '#e11d48'; ctx.font = 'bold 26px sans-serif'; ctx.fillText("DEVIL'S EVE · 終局戰報卡", 360, 86);
      ctx.fillStyle = '#fde68a'; ctx.font = 'bold 30px sans-serif'; ctx.fillText('昕恩科技 115年度 聖誕交換禮物', 360, 134);
      ctx.save(); ctx.beginPath(); ctx.arc(360, 265, 90, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = '#f59e0b'; ctx.stroke(); ctx.clip();
      if (img) ctx.drawImage(img, 270, 175, 180, 180); else { ctx.font = '94px sans-serif'; ctx.textBaseline = 'middle'; ctx.fillText(me.avatarData || '🎅', 360, 270); }
      ctx.restore(); ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#fff'; ctx.font = 'bold 44px sans-serif'; ctx.fillText(me.name, 360, 418);
      ctx.fillStyle = '#e11d48'; ctx.font = '900 40px sans-serif'; ctx.fillText(en, 360, 486);
      ctx.fillStyle = '#fcd34d'; ctx.font = 'bold 30px sans-serif'; ctx.fillText(`【${zh}】`, 360, 532);
      ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(68, 574, 584, 150);
      ctx.fillStyle = '#9ca3b8'; ctx.font = '24px sans-serif'; ctx.fillText('生存總分', 165, 622); ctx.fillText('被詛咒', 360, 622); ctx.fillText('換禮次數', 555, 622);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 42px sans-serif'; ctx.fillText(`${me.score}`, 165, 684); ctx.fillText(`${me.cursedCount || 0} 次`, 360, 684); ctx.fillText(`${me.swapCount || 0} 次`, 555, 684);
      ctx.fillStyle = 'rgba(245,158,11,0.14)'; ctx.fillRect(68, 758, 584, 170); ctx.strokeStyle = 'rgba(245,158,11,0.6)'; ctx.lineWidth = 2; ctx.strokeRect(68, 758, 584, 170);
      ctx.fillStyle = '#fde68a'; ctx.font = 'bold 26px sans-serif'; ctx.fillText('最終獲得聖誕禮物', 360, 804);
      ctx.fillStyle = '#fff'; ctx.font = '900 50px sans-serif'; ctx.fillText(g ? `#${pad2(g.num)}` : '--', 360, 862);
      ctx.fillStyle = '#6ee7b7'; ctx.font = 'bold 28px sans-serif';
      const giftLabel = g ? (g.donorName ? `拿【${g.donorName}】的禮物${g.opened ? ' · ' + g.name : ''}` : g.opened ? g.name : '神秘聖誕好禮') : '神秘聖誕好禮';
      ctx.fillText(giftLabel, 360, 912);
      ctx.fillStyle = '#6b7280'; ctx.font = '20px sans-serif'; ctx.fillText('2026.12.24 · XINEN TECH DEVIL\'S EVE', 360, 980);
    };
    if (me.avatarType === 'photo' && me.avatarData) { const i = new Image(); i.onload = () => draw(i); i.onerror = () => draw(); i.src = me.avatarData; } else draw();
    document.getElementById('btnDlC').onclick = () => { const a = document.createElement('a'); a.download = `昕恩科技_DEVILS_EVE戰報卡_${me.name}.png`; a.href = c.toDataURL('image/png'); a.click(); };
  }

  if (isDemoPhone && roomCodeFromUrl) {
    postJson('/api/player/join', {
      code: roomCodeFromUrl,
      playerId,
      name: params.get('name') || '我(測試玩家)',
      avatarType: 'emoji',
      avatarData: '🎅'
    }).then((d) => {
      if (d.ok) {
        playerId = d.playerId;
        storage.setItem(PLAYER_ID_KEY, playerId);
        joined = true;
      }
      connectSse();
    }).catch(() => connectSse());
  } else {
    connectSse();
  }
})();
