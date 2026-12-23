(() => {
  'use strict';

  const STAGE_LABELS = {
    lobby: '派對大廳',
    curse: 'PHASE 01 · 秘密詛咒契約',
    trial_minority: 'PHASE 02 · 惡魔試煉 I：少數決',
    trial_number: 'PHASE 02 · 惡魔試煉 II：獨佔數字',
    appraiser: 'PHASE 03 · 黃金估價師＆快問快答',
    drawing: 'PHASE 04 · 靈魂傳畫接力賽',
    fate: 'PHASE 05 · 命運翻牌＆詛咒清算',
    assign: 'PHASE 06 · 19 格惡魔拉霸配號',
    swap: 'PHASE 07 · 強迫交換大風吹',
    unbox: 'PHASE 08 · 開箱驗貨＆宿命反彈',
    report: 'FINAL · 終局戰報總覽'
  };

  const WHEEL_SLICES = [
    { label: '🌪️ 全體順時針右移', color: '#e11d48' },
    { label: '🔀 單雙數大對調', color: '#2563eb' },
    { label: '🎯 天選三人轉', color: '#d97706' },
    { label: '⚡ 天意雙人互換', color: '#7c3aed' },
    { label: '🛰️ 外點幽靈亂入', color: '#0284c7' },
    { label: '🔒 天選永久封印', color: '#059669' }
  ];

  const REBOUND_SLICES = [
    { label: '💥 天意替死鬼', color: '#e11d48' },
    { label: '🌪️ 三人命運黑洞', color: '#7c3aed' },
    { label: '✊ 猜拳抓交替', color: '#d97706' }
  ];

  let state = null;
  let netInfo = { port: 3000, ips: [], defaultIp: 'localhost' };
  let selectedIp = 'localhost';
  let soundOn = true;
  let audioCtx = null;
  let drawerOpen = false;
  let selectedAssignId = null;
  let localWheelDeg = 0;
  let localReboundDeg = 0;
  let localModalType = null;
  let localModalPlayerId = null;

  function playFx(type) {
    if (!soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const tone = (f, s, d, w = 'triangle', g = 0.13) => {
        const o = audioCtx.createOscillator();
        const ga = audioCtx.createGain();
        o.type = w; o.frequency.setValueAtTime(f, now + s);
        ga.gain.setValueAtTime(g, now + s); ga.gain.exponentialRampToValueAtTime(0.001, now + s + d);
        o.connect(ga); ga.connect(audioCtx.destination); o.start(now + s); o.stop(now + s + d);
      };
      if (type === 'player_join') tone(660, 0, 0.14, 'sine', 0.1);
      else if (['quiz_reveal', 'unbox', 'slot_done', 'phase_change'].includes(type)) { tone(523, 0, 0.1); tone(659, 0.09, 0.12); tone(784, 0.18, 0.25); }
      else if (['wheel_spin', 'swap_done'].includes(type)) { tone(392, 0, 0.1, 'sawtooth', 0.1); tone(587, 0.1, 0.12, 'sawtooth', 0.1); tone(880, 0.2, 0.22); }
      else if (['rebound_alarm', 'rebound_spin'].includes(type)) { tone(740, 0, 0.14, 'sawtooth', 0.15); tone(494, 0.15, 0.14, 'sawtooth', 0.15); tone(740, 0.3, 0.25, 'sawtooth', 0.15); }
      else if (type === 'lock') { tone(523, 0, 0.08, 'square', 0.1); tone(1046, 0.09, 0.28); }
    } catch (_) {}
  }

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function toast(msg) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    document.getElementById('toastStack').appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }
  async function hostAct(payload) {
    const res = await fetch('/api/host/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const d = await res.json();
    if (!d.ok && d.error) toast('⚠️ ' + d.error);
    return d;
  }
  function avatarHtml(p, size = 38) {
    if (p.avatarType === 'photo' && p.avatarData) return `<span class="avatar-circle" style="width:${size}px;height:${size}px;"><img src="${p.avatarData}" alt=""/></span>`;
    return `<span class="avatar-circle" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.52)}px;">${esc(p.avatarData || '🎅')}</span>`;
  }
  function giftOf(pid) { return state ? state.gifts.find((g) => g.ownerId === pid) || null : null; }

  function render() {
    if (!state) return;
    const onsite = state.players.filter((p) => !p.isOffsite);
    const offsite = state.players.filter((p) => p.isOffsite);

    document.getElementById('hudStatusPill').innerHTML =
      `🎄 <span>昕恩科技 115年度</span> · <span class="gold">${STAGE_LABELS[state.stage] || state.stage}</span> · 房間碼 <strong class="gold">${esc(state.roomCode)}</strong> · ${onsite.length} 現場${offsite.length ? ` + ${offsite.length} 外點` : ''}`;
    document.getElementById('btnUndo').disabled = !state.undoCount;

    const el = document.getElementById('tvStage');
    if (state.stage === 'lobby') renderLobby(el, onsite, offsite);
    else if (state.stage === 'curse') renderCurse(el, onsite);
    else if (state.stage === 'trial_minority') renderMinority(el, onsite);
    else if (state.stage === 'trial_number') renderNumberTrial(el, onsite);
    else if (state.stage === 'appraiser') renderAppraiser(el, onsite);
    else if (state.stage === 'drawing') renderDrawing(el);
    else if (state.stage === 'fate') renderFate(el, onsite);
    else if (state.stage === 'assign') renderAssign(el);
    else if (state.stage === 'swap' || state.stage === 'unbox') renderSwapUnbox(el);
    else if (state.stage === 'report') renderReport(el);

    renderDrawer(onsite, offsite);
    renderModals();
  }

  // ---------- Lobby ----------
  function renderLobby(el, onsite, offsite) {
    const joinUrl = `http://${selectedIp}:${netInfo.port}/play/${state.roomCode}`;
    const qrSvg = window.renderQrSvg ? window.renderQrSvg(joinUrl, 225) : '';
    el.innerHTML = `
      <div class="lobby-grid">
        <div class="glass qr-panel">
          <div class="phase-eyebrow">DEVIL'S EVE · XINEN 115</div>
          <div class="qr-frame">${qrSvg}</div>
          <div class="room-code-giant">${esc(state.roomCode)}</div>
          <div class="small muted" style="word-break:break-all;">${esc(joinUrl)}</div>
          ${netInfo.ips.length > 1 ? `<select id="selIp" style="width:100%;font-size:0.84rem;">${netInfo.ips.map((x) => `<option value="${esc(x.address)}" ${x.address === selectedIp ? 'selected' : ''}>${esc(x.name)} (${esc(x.address)})</option>`).join('')}</select>` : ''}
        </div>

        <div class="glass" style="min-height:440px;display:flex;flex-direction:column;justify-content:space-between;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
              <div>
                <h2 style="font-size:1.85rem;">派對大廳 · 掃碼入場自動領取秘密禮物代號</h2>
                <p class="muted small">🎁 <strong>免貼號碼貼紙！</strong>每位同仁（含外點）一加入，系統即秘密分配一個隨機代號代表角落貼著本人名字的禮物，最後一鍵揭曉拿誰的禮物！</p>
              </div>
              <div style="display:flex;gap:6px;">
                <button class="btn ${state.durationPreset === '30min' ? 'btn-gold' : 'btn-glass'} btn-sm" data-preset="30min">⚡ 35分鐘精簡版</button>
                <button class="btn ${state.durationPreset === '45min' ? 'btn-gold' : 'btn-glass'} btn-sm" data-preset="45min">🔥 45～55分鐘完整版（含2回傳畫）</button>
              </div>
            </div>

            <div class="avatar-cloud">
              ${onsite.length ? onsite.map((p) => `<div class="avatar-chip" data-kick="${p.id}">${avatarHtml(p, 36)}<span>${esc(p.name)}</span></div>`).join('') : '<div class="muted" style="padding:28px 0;">等待現場同仁掃碼加入…（或按 H 鍵打開主持面板點「✨ 載入 19 人測試模擬」）</div>'}
            </div>

            ${offsite.length ? `<div style="margin-top:22px;"><div class="muted small" style="margin-bottom:8px;">🛰️ 外點駐點同仁（自動編入 19 人命運棋盤）</div><div class="avatar-cloud" style="margin-top:0;">${offsite.map((p) => `<div class="avatar-chip offsite">${avatarHtml(p, 32)}<span>${esc(p.name)}</span></div>`).join('')}</div></div>` : ''}
          </div>

          <div style="display:flex;gap:12px;justify-content:flex-end;flex-wrap:wrap;margin-top:24px;padding-top:16px;border-top:1px solid var(--border);">
            <a href="/demo" target="_top" class="btn btn-gold">🧪 一人雙螢幕體驗測試</a>
            <button class="btn btn-glass" id="btnDirectAssign" ${state.players.length < 2 ? 'disabled' : ''}>⏭️ 直接跳至 19 格拉霸配號</button>
            <button class="btn btn-devil btn-lg" id="btnStartGame" ${onsite.length < 2 ? 'disabled' : ''}>🕯️ 開始遊戲：簽下開局秘密詛咒契約 →</button>
          </div>
        </div>
      </div>`;

    const selIp = document.getElementById('selIp');
    if (selIp) selIp.onchange = (e) => { selectedIp = e.target.value; render(); };
    el.querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => hostAct({ action: 'setPreset', preset: b.dataset.preset })));
    el.querySelectorAll('[data-kick]').forEach((c) => (c.onclick = () => { if (confirm('確定移出此同仁？')) hostAct({ action: 'kickPlayer', playerId: c.dataset.kick }); }));
    document.getElementById('btnStartGame').onclick = () => hostAct({ action: 'setStage', stage: 'curse' });
    document.getElementById('btnDirectAssign').onclick = () => hostAct({ action: 'setStage', stage: 'assign' });
  }

  // ---------- Phase 1: Secret Curse Contract ----------
  function renderCurse(el, onsite) {
    const signed = state.curse.signedIds.length;
    el.innerHTML = `
      <div class="glass" style="text-align:center;padding:52px 32px;border-color:rgba(225,29,72,0.5);">
        <div class="phase-eyebrow">PHASE 01 · SECRET CURSE CONTRACT</div>
        <div style="font-size:4.5rem;margin-bottom:10px;">🕯️😈</div>
        <h2 style="font-size:2.4rem;margin-bottom:12px;">開局秘密詛咒契約</h2>
        <p style="font-size:1.2rem;max-width:680px;margin:0 auto 24px;" class="muted">
          請所有人看著自己的手機，<strong>偷偷點選一位你想詛咒的同事</strong>！<br/>
          這份契約將全程保密，直到終局前夕才會公開清算——被最多人詛咒的同事將成為 <strong class="crimson">💀 PUBLIC ENEMY（全場公敵）</strong> 並扣除積分！
        </p>
        <div style="font-size:1.6rem;font-weight:900;margin-bottom:28px;" class="gold">
          📱 已簽下秘密契約：${signed} / ${onsite.length} 人
        </div>
        <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
          <button class="btn btn-glass" id="btnSimCurse">🤖 模擬測試玩家簽約</button>
          <button class="btn btn-devil btn-lg" id="btnToMinority">⚖️ 進入 PHASE 02：惡魔試煉 I《少數決》→</button>
        </div>
      </div>`;
    document.getElementById('btnSimCurse').onclick = () => hostAct({ action: 'simulateBots' });
    document.getElementById('btnToMinority').onclick = () => hostAct({ action: 'setStage', stage: 'trial_minority' });
  }

  // ---------- Phase 2A: Minority Rule ----------
  function renderMinority(el, onsite) {
    const m = state.minority;
    const q = m.question;
    if (!q) return;
    const tot = Math.max(1, m.countA + m.countB);
    const pctA = Math.round((m.countA / tot) * 100);
    const pctB = 100 - pctA;

    el.innerHTML = `
      <div class="glass" style="padding:34px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
          <div>
            <div class="phase-eyebrow">PHASE 02 · 惡魔試煉 I · 少數決生存戰（第 ${m.currentIdx + 1} / ${m.total} 題）</div>
            <h2 style="font-size:2rem;">${esc(q.q)}</h2>
          </div>
          <span class="tag tag-sky" style="font-size:1rem;padding:7px 14px;">📱 已投票：${m.votedIds.length} / ${onsite.length}</span>
        </div>

        <p class="gold" style="font-size:1.1rem;margin-bottom:14px;">⚠️ 魔鬼規則：<strong>投給「人數較少的那一邊（少數派）」獨得 +150 分！</strong>大家快互相喊話騙票！</p>

        <div class="minority-grid">
          <div class="minority-card ${m.revealed ? (m.winningSide === 'A' ? 'win' : m.winningSide === 'B' ? 'lose' : '') : ''}">
            <span class="tag tag-crimson" style="font-size:1rem;padding:5px 16px;">選項 A</span>
            <h3 style="font-size:1.7rem;margin:16px 0;">${esc(q.a)}</h3>
            ${m.revealed ? `<div style="font-size:2.6rem;font-weight:900;color:#fda4af;">${m.countA} 票 (${pctA}%)</div>` : '<div class="muted">投票隱藏中...</div>'}
          </div>
          <div class="minority-card ${m.revealed ? (m.winningSide === 'B' ? 'win' : m.winningSide === 'A' ? 'lose' : '') : ''}">
            <span class="tag tag-sky" style="font-size:1rem;padding:5px 16px;">選項 B</span>
            <h3 style="font-size:1.7rem;margin:16px 0;">${esc(q.b)}</h3>
            ${m.revealed ? `<div style="font-size:2.6rem;font-weight:900;color:#7dd3fc;">${m.countB} 票 (${pctB}%)</div>` : '<div class="muted">投票隱藏中...</div>'}
          </div>
        </div>

        ${m.revealed ? `<div class="tug-bar"><div class="tug-a" style="width:${pctA}%;"></div><div class="tug-b" style="width:${pctB}%;"></div></div><h3 style="text-align:center;color:#6ee7b7;font-size:1.5rem;margin-bottom:16px;">${m.winningSide === 'TIE' ? '🤝 居然平手！全場各得 +50 分！' : `🏆 選項 ${m.winningSide} 少數派大逆轉！全員 +150 分！`}</h3>` : ''}

        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
          ${!m.revealed ? `<button class="btn btn-glass" id="btnSimMin">🤖 模擬投票</button><button class="btn btn-gold btn-lg" id="btnRevMin">✨ 開票揭曉少數派！</button>` : `<button class="btn btn-devil btn-lg" id="btnNextMin">${m.currentIdx + 1 < m.total ? '下一題少數決 →' : '💎 進入惡魔試煉 II：獨佔數字心理戰 →'}</button>`}
        </div>
      </div>`;

    const sBtn = document.getElementById('btnSimMin'); if (sBtn) sBtn.onclick = () => hostAct({ action: 'simulateBots' });
    const rBtn = document.getElementById('btnRevMin'); if (rBtn) rBtn.onclick = () => hostAct({ action: 'revealMinority' });
    const nBtn = document.getElementById('btnNextMin'); if (nBtn) nBtn.onclick = () => hostAct({ action: 'nextMinority' });
  }

  // ---------- Phase 2B: Number Gamble 1..10 ----------
  function renderNumberTrial(el, onsite) {
    const nt = state.numberTrial;
    const res = nt.results;
    const winNums = new Set((res?.winners || []).map((w) => w.num));

    el.innerHTML = `
      <div class="glass" style="padding:34px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
          <div>
            <div class="phase-eyebrow">PHASE 02 · 惡魔試煉 II · 獨佔數字心理戰（第 ${nt.currentRound || 1} / ${nt.totalRounds || 2} 局）</div>
            <h2 style="font-size:2rem;">💎 秘密選擇 1 ～ 10：最高且不撞號者獨得 +250 分！</h2>
          </div>
          <span class="tag tag-sky" style="font-size:1rem;padding:7px 14px;">📱 已鎖定：${nt.pickedIds.length} / ${onsite.length}</span>
        </div>
        <p class="muted">選越大分越高，但只要跟任何一位同事「撞號」就直接 <strong>💥 爆炸歸零</strong>！</p>

        <div class="num-gamble-grid">
          ${Array.from({ length: 10 }, (_, i) => {
            const n = i + 1;
            const list = res ? res.buckets[n] || [] : [];
            const exploded = nt.revealed && list.length >= 2;
            const isWin = nt.revealed && winNums.has(n);
            return `
              <div class="num-pedestal ${isWin ? 'unique-win' : exploded ? 'exploded' : ''}">
                <div class="n-big">${n}</div>
                ${
                  nt.revealed
                    ? list.length === 0
                      ? '<div class="muted small">無人選</div>'
                      : exploded
                        ? `<div class="crimson small">💥 撞號 (${list.length}人)<br/>${list.map((x) => esc(x.name)).join('、')}</div>`
                        : `<div class="gold small">👑 獨佔成功！<br/><strong>${esc(list[0].name)}</strong></div>`
                    : '<div class="muted small">🔒 隱藏中</div>'
                }
              </div>`;
          }).join('')}
        </div>

        ${nt.revealed && res ? `<div style="text-align:center;font-size:1.3rem;margin-bottom:16px;" class="gold">${res.winners.length ? '🏆 得獎名單：' + res.winners.map((w) => `${esc(w.name)} (獨佔${w.num}號 +${w.bonus})`).join(' ｜ ') : '💥 全場大撞號，無人得分！'}</div>` : ''}

        <div style="display:flex;gap:10px;justify-content:flex-end;">
          ${!nt.revealed ? `<button class="btn btn-glass" id="btnSimNum">🤖 模擬選號</button><button class="btn btn-gold btn-lg" id="btnRevNum">💥 揭曉所有人的數字！</button>` : `<button class="btn btn-devil btn-lg" id="btnNextNum">${(nt.currentRound || 1) < (nt.totalRounds || 2) ? '💎 進入第 2 局獨佔數字（加碼再戰！）→' : '💰 進入 PHASE 03：黃金估價師＆職場快問快答 →'}</button>`}
        </div>
      </div>`;

    const sBtn = document.getElementById('btnSimNum'); if (sBtn) sBtn.onclick = () => hostAct({ action: 'simulateBots' });
    const rBtn = document.getElementById('btnRevNum'); if (rBtn) rBtn.onclick = () => hostAct({ action: 'revealNumber' });
    const nBtn = document.getElementById('btnNextNum'); if (nBtn) nBtn.onclick = () => hostAct({ action: 'nextNumberRound' });
  }

  // ---------- Phase 3: Gold Appraiser + Office Quiz ----------
  function renderAppraiser(el, onsite) {
    const app = state.appraiser;
    const it = app.item;
    if (!it) return;
    const isLast = app.currentIdx + 1 >= app.total;
    const nextLabel = isLast
      ? state.durationPreset === '45min' ? '🎨 進入 PHASE 04：靈魂傳畫接力賽 →' : '🃏 進入 PHASE 05：最後機會命運翻牌 →'
      : '下一題 →';

    if (it.mode === 'price') {
      el.innerHTML = `
        <div class="glass" style="padding:34px;text-align:center;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <span class="tag tag-gold">💰 黃金估價師（第 ${app.currentIdx + 1} / ${app.total} 題）· ${esc(it.cat)}</span>
            <span class="tag tag-sky">📱 已出價：${app.submittedIds.length} / ${onsite.length}</span>
          </div>
          <div style="font-size:5rem;margin:10px 0;">${it.emoji}</div>
          <h2 style="font-size:2.3rem;margin-bottom:8px;">${esc(it.name)}</h2>
          <p class="muted" style="margin-bottom:20px;">提示：${esc(it.hint)}（最接近台灣官方原價前 3 名得分 +200 / +150 / +100！）</p>
          ${
            app.revealed
              ? `<div class="glass" style="border-color:var(--gold);max-width:680px;margin:0 auto 20px;">
                  <div class="small muted">台灣官方參考售價</div>
                  <div style="font-size:3.4rem;font-weight:900;" class="gold">NT$ ${it.officialPrice.toLocaleString()}</div>
                  <div class="small muted" style="margin-bottom:14px;">${esc(it.note)}</div>
                  <div style="display:flex;flex-direction:column;gap:8px;">
                    ${app.priceTop3.map((r, i) => `<div style="display:flex;justify-content:space-between;padding:8px 14px;background:rgba(255,255,255,0.06);border-radius:10px;"><strong>${['🥇', '🥈', '🥉'][i]} ${esc(r.name)}</strong><span>猜 NT$${r.guess.toLocaleString()}（誤差 ${r.diff}）</span><strong class="gold">+${r.bonus} 分</strong></div>`).join('')}
                  </div>
                 </div>`
              : ''
          }
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            ${!app.revealed ? `<button class="btn btn-glass" id="btnSimApp">🤖 模擬估價</button><button class="btn btn-gold btn-lg" id="btnRevApp">✨ 揭曉官方售價！</button>` : `<button class="btn btn-glass btn-sm" id="btnAddPrice">➕ 加碼 1 題估價</button><button class="btn btn-glass btn-sm" id="btnAddQuiz">➕ 加碼 1 題問答</button><button class="btn btn-devil btn-lg" id="btnNextApp">${nextLabel}</button>`}
          </div>
        </div>`;
    } else {
      const letters = ['A', 'B', 'C', 'D'];
      el.innerHTML = `
        <div class="glass" style="padding:32px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <span class="tag tag-crimson">${esc(it.catLabel)}（第 ${app.currentIdx + 1} / ${app.total} 題）</span>
            <span class="tag tag-sky">📱 已作答：${app.submittedIds.length} / ${onsite.length}</span>
          </div>
          <div class="quiz-q-cinema">${esc(it.q)}</div>
          <div class="quiz-opts-cinema">
            ${it.opts.map((o, i) => `<div class="opt-tile opt-${i} ${app.revealed ? (i === it.correctIdx ? 'correct' : 'dim') : ''}"><span class="opt-badge">${letters[i]}</span><span>${esc(o)}</span></div>`).join('')}
          </div>
          ${app.revealed ? `<div style="background:rgba(245,158,11,0.12);border-left:4px solid var(--gold);padding:12px 16px;border-radius:8px;margin-bottom:14px;color:#fde68a;">💡 ${esc(it.explain)}</div>
          <div style="margin-bottom:14px;">
            <div class="small muted" style="margin-bottom:6px;">✅ 手機答對已自動勾選（最快 +20 速攻獎！沒用手機也可手動點選加分）：</div>
            <div class="avatar-cloud" style="margin-top:0;">
              ${onsite.map((p) => { const ok = app.manualCorrectIds.includes(p.id); return `<div class="avatar-chip" data-app-ok="${p.id}" style="${ok ? 'border-color:var(--emerald);background:rgba(16,185,129,0.22);' : 'opacity:0.5;'}">${avatarHtml(p, 28)}<span>${ok ? '✓ ' : ''}${esc(p.name)}</span></div>`; }).join('')}
            </div>
          </div>` : ''}
          <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
            ${!app.revealed ? `<button class="btn btn-glass" id="btnSimApp">🤖 模擬作答</button><button class="btn btn-gold btn-lg" id="btnRevApp">✨ 揭曉正確答案</button>` : `<button class="btn btn-glass btn-sm" id="btnAddPrice">➕ 加碼 1 題估價</button><button class="btn btn-glass btn-sm" id="btnAddQuiz">➕ 加碼 1 題問答</button><button class="btn btn-devil btn-lg" id="btnNextApp">${nextLabel}</button>`}
          </div>
        </div>`;
    }

    const sBtn = document.getElementById('btnSimApp'); if (sBtn) sBtn.onclick = () => hostAct({ action: 'simulateBots' });
    const rBtn = document.getElementById('btnRevApp'); if (rBtn) rBtn.onclick = () => hostAct({ action: 'revealAppraiser' });
    const nBtn = document.getElementById('btnNextApp'); if (nBtn) nBtn.onclick = () => hostAct({ action: 'nextAppraiser' });
    const apBtn = document.getElementById('btnAddPrice'); if (apBtn) apBtn.onclick = () => hostAct({ action: 'addExtraAppraiser', mode: 'price' });
    const aqBtn = document.getElementById('btnAddQuiz'); if (aqBtn) aqBtn.onclick = () => hostAct({ action: 'addExtraAppraiser', mode: 'quiz' });
    el.querySelectorAll('[data-app-ok]').forEach((c) => (c.onclick = () => hostAct({ action: 'toggleAppraiserCorrect', playerId: c.dataset.appOk })));
  }

  // ---------- Phase 4: Soul Drawing ----------
  function renderDrawing(el) {
    const dr = state.drawing;
    if (dr.phase === 'play') {
      el.innerHTML = `
        <div class="glass" style="padding:36px;text-align:center;">
          <div class="phase-eyebrow">PHASE 04 · SOUL DRAWING RELAY（第 ${dr.roundNum || 1} / ${dr.targetRounds || 2} 回合）</div>
          <h2 style="font-size:2.3rem;margin-bottom:10px;">🎨 靈魂傳畫接力賽 · 第 ${dr.roundNum || 1} 回合！</h2>
          <p class="muted" style="margin-bottom:24px;">各組依序在手機偷看題目／前一張畫作並手繪接力，最後一棒負責猜題！看看誰是公司靈魂畫手！</p>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin-bottom:26px;">
            ${dr.chainSummaries.map((c) => `
              <div class="glass" style="border-color:${c.done ? 'var(--emerald)' : 'var(--gold)'};">
                <h3>第 ${c.idx + 1} 條傳畫線</h3>
                <div style="font-size:1.5rem;font-weight:900;margin:8px 0;" class="gold">${c.step} / ${c.total} 棒</div>
                <div class="small muted">${c.done ? '✅ 已完成！' : `🎨 正在作畫/猜題：${esc(c.activePlayerName)}`}</div>
              </div>`).join('')}
          </div>
          <div style="display:flex;gap:10px;justify-content:center;">
            <button class="btn btn-glass" id="btnSimDraw">🤖 模擬完成所有傳畫</button>
            <button class="btn btn-gold btn-lg" id="btnShowGallery">🖼️ 提前揭曉靈魂畫廊！</button>
          </div>
        </div>`;
      document.getElementById('btnSimDraw').onclick = () => hostAct({ action: 'simulateBots' });
      document.getElementById('btnShowGallery').onclick = () => hostAct({ action: 'drawingShowcase' });
      return;
    }

    const ch = dr.showcaseChain;
    if (!ch) return;
    const isLastChain = dr.showcaseIdx + 1 >= dr.chainSummaries.length;
    const needMoreRound = (dr.roundNum || 1) < (dr.targetRounds || 2);
    el.innerHTML = `
      <div class="glass" style="padding:30px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <div>
            <div class="phase-eyebrow">🎨 靈魂傳畫畫廊（第 ${dr.roundNum || 1} 回合 · 第 ${dr.showcaseIdx + 1} / ${dr.chainSummaries.length} 組）</div>
            <h2 style="font-size:2rem;">原題：<span class="gold">「${esc(ch.prompt)}」</span></h2>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-emerald" id="btnAwardChain" ${ch.awarded ? 'disabled' : ''}>${ch.awarded ? '✅ 已頒發 +150' : '🏆 猜對/超神！全組 +150 分'}</button>
            ${
              !isLastChain
                ? `<button class="btn btn-devil" id="btnNextChain">看下一組畫作 →</button>`
                : needMoreRound
                  ? `<button class="btn btn-gold btn-lg" id="btnMoreDraw">🎨 進入第 ${(dr.roundNum || 1) + 1} 回合靈魂傳畫（全新題目＋換棒接力！）→</button>
                     <button class="btn btn-glass" id="btnNextChain">直接進入命運翻牌 →</button>`
                  : `<button class="btn btn-gold" id="btnMoreDraw">🎨 再加碼一輪靈魂傳畫！</button>
                     <button class="btn btn-devil btn-lg" id="btnNextChain">🃏 進入 PHASE 05：最後機會命運翻牌 →</button>`
            }
          </div>
        </div>

        <div class="gallery-strip">
          ${ch.drawings.map((d, i) => `
            <div class="gallery-card">
              <div class="small gold">第 ${i + 1} 棒：${esc(ch.playerNames[i] || '')}</div>
              <img src="${d.imageData}" alt="畫作" />
            </div>
            <div style="font-size:2rem;color:var(--gold);">➔</div>`).join('')}
          <div class="gallery-card" style="border-color:var(--crimson);min-width:260px;">
            <div class="small crimson">最終猜題：${esc(ch.playerNames[ch.playerNames.length - 1] || '')}</div>
            <div style="font-size:1.7rem;font-weight:900;margin:28px 0;color:#fff;">「${esc(ch.finalGuess || '（放棄作答）')}」</div>
          </div>
        </div>
      </div>`;
    document.getElementById('btnAwardChain').onclick = () => hostAct({ action: 'drawingAwardChain' });
    document.getElementById('btnNextChain').onclick = () => hostAct({ action: 'drawingNextChain' });
    const moreBtn = document.getElementById('btnMoreDraw');
    if (moreBtn) moreBtn.onclick = () => hostAct({ action: 'startNextDrawingRound' });
  }

  // ---------- Phase 5: Final Fate Flip + Curse Settlement ----------
  function renderFate(el, onsite) {
    const f = state.fate;
    if (!f.cursesSettled) {
      el.innerHTML = `
        <div class="glass" style="text-align:center;padding:48px 32px;border-color:rgba(245,158,11,0.5);">
          <div class="phase-eyebrow">PHASE 05 · FINAL OPPORTUNITY FATE FLIP</div>
          <div style="font-size:4.2rem;margin-bottom:8px;">🃏⚡🕯️</div>
          <h2 style="font-size:2.3rem;margin-bottom:10px;">最後機會：命運翻牌逆轉！</h2>
          <p class="muted" style="font-size:1.15rem;margin-bottom:22px;">
            請在手機上從 3 張惡魔命運牌中<strong>翻開一張</strong>！可能瞬間 +200 分翻盤或直接天降 🛡️ 神聖護盾！
          </p>
          <div style="font-size:1.5rem;font-weight:900;margin-bottom:26px;" class="gold">
            🃏 已翻牌：${f.flippedIds.length} / ${onsite.length} 人
          </div>
          <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
            <button class="btn btn-glass" id="btnSimFate">🤖 模擬全員翻牌</button>
            <button class="btn btn-devil btn-lg" id="btnSettleCurse">🕯️ 揭曉開局秘密詛咒契約＆總排名清算！</button>
          </div>
        </div>`;
      document.getElementById('btnSimFate').onclick = () => hostAct({ action: 'simulateBots' });
      document.getElementById('btnSettleCurse').onclick = () => hostAct({ action: 'settleCursesAndRank' });
      return;
    }

    const enemy = state.players.find((p) => p.id === state.curse.publicEnemyId);
    const top3 = onsite.slice(0, 3);
    el.innerHTML = `
      <div class="glass" style="padding:36px;text-align:center;">
        <div class="phase-eyebrow">CURSE SETTLEMENT · SURVIVAL FINAL RANKING</div>
        <div class="alert-red" style="justify-content:center;flex-direction:column;gap:6px;">
          <div style="font-size:1.1rem;">🕯️ 開局秘密詛咒大清算！全場被詛咒最多次（每票 -30 分）：</div>
          <div style="font-size:2.3rem;font-weight:900;">💀 PUBLIC ENEMY：【${enemy ? esc(enemy.name) : '無'}】（被詛咒 ${enemy?.cursedCount || 0} 次）</div>
        </div>

        <h2 style="font-size:2rem;margin:16px 0 10px;">🏆 最終生存戰排行榜（前 3 名獲得 🛡️ 神聖護盾）</h2>
        <div class="avatar-cloud" style="justify-content:center;margin-bottom:26px;">
          ${onsite.map((p, i) => `<div class="avatar-chip" style="${i < 3 ? 'border-color:var(--gold);background:rgba(245,158,11,0.16);' : ''}">${avatarHtml(p, 34)}<span>#${p.rank} ${esc(p.name)} · <strong class="gold">${p.score}分</strong> ${p.hasShield ? '🛡️' : ''}</span></div>`).join('')}
        </div>

        <button class="btn btn-gold btn-lg" id="btnToAssign">🎰 進入 PHASE 06：19 格惡魔拉霸配號 →</button>
      </div>`;
    document.getElementById('btnToAssign').onclick = () => hostAct({ action: 'setStage', stage: 'assign' });
  }

  // ---------- Phase 6: Assign / Slot Machine ----------
  function renderAssign(el) {
    const assignedCnt = state.gifts.filter((g) => g.ownerId).length;
    const allDone = state.gifts.length > 0 && assignedCnt === state.gifts.length;
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;margin-bottom:18px;">
        <div>
          <div class="phase-eyebrow">PHASE 06 · 19-SLOT DEVIL MACHINE</div>
          <h2 style="font-size:1.9rem;">🎰 命運拉霸配號（${assignedCnt} / ${state.gifts.length}）</h2>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-gold btn-lg" id="btnRunSlot">🎰 一鍵啟動 19 格惡魔拉霸配號！</button>
          <button class="btn btn-glass" id="btnResetSlot">🔄 重配</button>
          <button class="btn btn-devil btn-lg" id="btnToSwap" ${!allDone ? 'disabled' : ''}>🌪️ 進入 PHASE 07：強迫交換大風吹 →</button>
        </div>
      </div>

      <div class="neon-board" style="margin-bottom:18px;">
        ${state.players.map((p) => {
          const g = giftOf(p.id);
          return `
            <div class="neon-card ${p.isOffsite ? 'offsite' : ''} ${selectedAssignId === p.id ? 'selected' : ''}" data-sel-p="${p.id}" style="cursor:pointer;">
              <div style="display:flex;align-items:center;gap:8px;">
                ${avatarHtml(p, 34)}
                <div><strong>${esc(p.name)}</strong><div style="display:flex;gap:4px;margin-top:2px;">${p.isOffsite ? '<span class="tag tag-sky">外點</span>' : `<span class="tag tag-emerald">#${p.rank}</span>`}${p.hasShield ? '<span class="tag tag-gold">🛡️</span>' : ''}</div></div>
              </div>
              <div class="gift-num-box"><div class="gift-num-big" id="reel_${p.id}">${g ? `#${pad2(g.num)}` : '??'}</div></div>
            </div>`;
        }).join('')}
      </div>

      <div class="glass">
        <div class="small muted" style="margin-bottom:8px;">🎁 前 3 名可先點自己卡片再點下方號碼優先鎖定，其餘人點上方一鍵拉霸：</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${state.gifts.map((g) => `<button class="btn ${g.ownerId ? 'btn-glass' : 'btn-gold'} btn-sm" data-pick-gift="${g.id}" ${g.ownerId ? 'disabled' : ''}>#${pad2(g.num)}</button>`).join('')}
        </div>
      </div>`;

    el.querySelectorAll('[data-sel-p]').forEach((c) => (c.onclick = () => { selectedAssignId = c.dataset.selP; render(); }));
    el.querySelectorAll('[data-pick-gift]').forEach((b) => (b.onclick = () => {
      if (!selectedAssignId) return toast('請先點上方一位同仁再點號碼！');
      hostAct({ action: 'assignManual', playerId: selectedAssignId, giftId: b.dataset.pickGift });
      selectedAssignId = null;
    }));
    document.getElementById('btnResetSlot').onclick = () => hostAct({ action: 'resetAssign' });
    document.getElementById('btnToSwap').onclick = () => hostAct({ action: 'setStage', stage: 'swap' });
    document.getElementById('btnRunSlot').onclick = () => {
      const un = state.players.filter((p) => !giftOf(p.id));
      if (!un.length) return toast('全員皆已配號！');
      const total = state.gifts.length;
      const t = setInterval(() => un.forEach((p) => { const r = document.getElementById(`reel_${p.id}`); if (r) { r.classList.add('rolling'); r.textContent = `#${pad2(Math.floor(Math.random() * total) + 1)}`; } }), 75);
      setTimeout(() => { clearInterval(t); hostAct({ action: 'runSlotMachine' }); }, 1500);
    };
  }

  // ---------- Phase 7 & 8: Swap & Unbox ----------
  function renderSwapUnbox(el) {
    const isUnbox = state.stage === 'unbox';
    const rounds = ['R1 轉盤', 'R2 加賽題', 'R3 轉盤', 'R4 加賽題', 'R5 壓軸轉盤'];
    const cols = state.selfCollisions || [];

    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${rounds.map((lbl, i) => `<span class="tag ${state.swap.roundDone > i ? 'tag-emerald' : !isUnbox && state.swap.roundDone === i ? 'tag-gold' : ''}" style="font-size:0.86rem;padding:6px 12px;border:1px solid var(--border);">${state.swap.roundDone > i ? '✓ ' : ''}${lbl}</span>`).join('')}
          <span class="tag ${isUnbox ? 'tag-crimson' : ''}" style="font-size:0.86rem;padding:6px 12px;border:1px solid var(--border);">📦 防自肥清查＆揭曉原主</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-devil" id="btnOpenWheel">🎰 強制交換輪盤</button>
          <button class="btn btn-primary" id="btnOpenMini">⚔️ 生存加賽題</button>
          <button class="btn btn-gold" id="btnToggleUnbox">${isUnbox ? '返回交換模式' : '📦 進入清查＆揭曉階段'}</button>
          <button class="btn btn-emerald" id="btnToReport">🏆 終局戰報 →</button>
        </div>
      </div>

      ${
        isUnbox && cols.length > 0
          ? `<div class="alert-red" style="flex-direction:column;align-items:stretch;">
              <div style="font-size:1.15rem;"><strong>🚨 系統自動抓包！偵測到 ${cols.length} 位同仁目前拿到自己送的禮物！</strong>（點擊下方立即觸發宿命反彈三選一小輪盤）</div>
              <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px;">
                ${cols.map((c) => `<button class="btn btn-gold" data-rebound="${c.playerId}">🚨 啟動【${c.isOffsite ? '🛰️ ' : ''}${esc(c.playerName)}】(#${pad2(c.giftNum)}) 的宿命反彈！</button>`).join('')}
              </div>
             </div>`
          : isUnbox && !state.giftsRevealed
            ? `<div class="glass" style="border-color:var(--emerald);margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
                <div>
                  <strong style="color:#6ee7b7;font-size:1.15rem;">✅ 全場 ${state.players.length} 人（含外點）100% 確認無人拿到自己送的禮物！</strong>
                  <div class="muted small">按下右側金色按鈕，大螢幕與全員手機將同時揭曉「你拿到誰送的禮物」，大家直接去角落抱對應名字的盒子即可！</div>
                </div>
                <button class="btn btn-gold btn-lg" id="btnRevealDonors">✨ 一鍵揭曉所有號碼的原主名字！</button>
               </div>`
            : state.giftsRevealed
              ? `<div class="glass" style="border-color:var(--gold);margin-bottom:16px;padding:14px 20px;">
                  <strong class="gold" style="font-size:1.15rem;">🎉 原主名字已全部揭曉！</strong> 請大家依下方卡片顯示的「原主名字」，直接去公司角落抱走貼著那個名字的禮物拆開歡呼吧！（也可點「🎁 拆箱」順手登錄禮物內容留作戰報）
                 </div>`
              : ''
      }

      <div class="neon-board">
        ${state.players.map((p) => {
          const g = giftOf(p.id);
          const sw = (state.swap.lastSwappedIds || []).includes(p.id);
          return `
            <div class="neon-card ${p.isOffsite ? 'offsite' : ''} ${p.locked ? 'locked' : ''} ${sw ? 'swapped' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <div style="display:flex;align-items:center;gap:8px;">${avatarHtml(p, 32)}<strong>${esc(p.name)}</strong></div>
                <button class="btn btn-glass btn-sm" style="padding:2px 6px;" data-edit-p="${p.id}">✏️</button>
              </div>
              <div style="display:flex;gap:4px;flex-wrap:wrap;">
                ${p.isOffsite ? '<span class="tag tag-sky">🛰️ 外點</span>' : `<span class="tag tag-emerald">#${p.rank}</span>`}
                ${p.hasShield ? '<span class="tag tag-gold">🛡️ 護盾</span>' : ''}
                ${p.locked ? '<span class="tag tag-gold">🔒 封印</span>' : ''}
                ${p.reboundCount ? `<span class="tag tag-crimson">💥 反彈×${p.reboundCount}</span>` : ''}
              </div>
              <div class="gift-num-box">
                <div class="gift-num-big">${g ? `#${pad2(g.num)}` : '--'}</div>
                ${
                  state.giftsRevealed && g
                    ? `<div style="font-size:0.98rem;font-weight:900;color:#6ee7b7;margin-top:4px;">📦 拿【${esc(g.donorName)}】的禮物！</div>`
                    : ''
                }
                <div class="small" style="color:#fde68a;margin-top:2px;">${g && g.opened ? `🎁 ${esc(g.name)}` : state.giftsRevealed ? '' : '<span class="muted">原主保密中</span>'}</div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <button class="btn btn-devil btn-sm" data-rebound="${p.id}" ${!g ? 'disabled' : ''}>🚨 宿命反彈</button>
                <button class="btn ${state.giftsRevealed && g && !g.opened ? 'btn-gold' : 'btn-glass'} btn-sm" data-unbox="${p.id}" ${!g ? 'disabled' : ''}>${g && g.opened ? '改品名' : '🎁 登錄品名'}</button>
              </div>
            </div>`;
        }).join('')}
      </div>`;

    document.getElementById('btnOpenWheel').onclick = () => hostAct({ action: 'openWheel' });
    document.getElementById('btnOpenMini').onclick = () => hostAct({ action: 'openMiniQuiz' });
    document.getElementById('btnToggleUnbox').onclick = () => hostAct({ action: 'setStage', stage: isUnbox ? 'swap' : 'unbox' });
    document.getElementById('btnToReport').onclick = () => hostAct({ action: 'setStage', stage: 'report' });
    const revD = document.getElementById('btnRevealDonors');
    if (revD) revD.onclick = () => hostAct({ action: 'revealGiftDonors' });
    el.querySelectorAll('[data-rebound]').forEach((b) => (b.onclick = () => hostAct({ action: 'openRebound', playerId: b.dataset.rebound })));
    el.querySelectorAll('[data-unbox]').forEach((b) => (b.onclick = () => { localModalType = 'unbox'; localModalPlayerId = b.dataset.unbox; renderModals(); }));
    el.querySelectorAll('[data-edit-p]').forEach((b) => (b.onclick = () => { localModalType = 'edit'; localModalPlayerId = b.dataset.editP; renderModals(); }));
  }

  // ---------- Final Report ----------
  function renderReport(el) {
    const onsite = state.players.filter((p) => !p.isOffsite);
    const champ = [...onsite].sort((a, b) => b.score - a.score || a.rank - b.rank)[0];
    const enemy = state.players.find((p) => p.id === state.curse.publicEnemyId);
    const swapKing = [...state.players].sort((a, b) => (b.swapCount || 0) - (a.swapCount || 0))[0];

    el.innerHTML = `
      <div class="glass" style="margin-bottom:18px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;">
        <div>
          <span class="tag tag-gold">📱 所有同仁手機已生成 DEVIL'S EVE 專屬「終局戰報卡」PNG 可下載！</span>
          <h2 style="font-size:2rem;margin-top:6px;">🏆 昕恩科技 115年度 聖誕交換禮物終局戰報</h2>
        </div>
        <div style="display:flex;gap:10px;">
          <button class="btn btn-primary" id="btnCopyTxt">📋 複製群組戰報</button>
          <button class="btn btn-gold" id="btnDlCsv">📥 下載 Excel CSV</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin-bottom:18px;">
        <div class="glass"><div class="small gold">👑 THE CHOSEN DEVIL（生存總冠軍）</div><h3 style="font-size:1.45rem;margin-top:4px;">${champ ? esc(champ.name) : '-'}</h3><div class="muted small">${champ ? champ.score + ' 分' : ''}</div></div>
        <div class="glass"><div class="small crimson">💀 PUBLIC ENEMY（全場公敵）</div><h3 style="font-size:1.45rem;margin-top:4px;">${enemy ? esc(enemy.name) : '和平平安夜'}</h3><div class="muted small">${enemy ? '被秘密詛咒 ' + enemy.cursedCount + ' 次' : ''}</div></div>
        <div class="glass"><div class="small gold">🌪️ LORD OF CHAOS（命運轉運王）</div><h3 style="font-size:1.45rem;margin-top:4px;">${swapKing && swapKing.swapCount ? esc(swapKing.name) : '-'}</h3><div class="muted small">${swapKing && swapKing.swapCount ? '共強制換禮 ' + swapKing.swapCount + ' 次' : ''}</div></div>
      </div>

      <div class="glass table-wrap">
        <table class="report-table">
          <thead><tr><th>得主同仁</th><th>身分</th><th>最終編號</th><th>去角落拿誰的禮物（原主）</th><th>禮物內容</th><th>換禮 / 反彈</th></tr></thead>
          <tbody>
            ${state.players.map((p) => {
              const g = giftOf(p.id);
              return `<tr>
                <td><div style="display:flex;align-items:center;gap:8px;">${avatarHtml(p, 28)}<strong>${esc(p.name)}</strong></div></td>
                <td>${p.isOffsite ? '<span class="tag tag-sky">📦 外點待寄送</span>' : `<span class="tag tag-emerald">🟢 現場 #${p.rank}</span>`}</td>
                <td class="gold"><strong>${g ? '#' + pad2(g.num) : '-'}</strong></td>
                <td><strong style="color:#6ee7b7;">${g && g.donorName ? `🎁 ${esc(g.donorName)} 的禮物` : '<span class="muted">尚未揭曉</span>'}</strong></td>
                <td>${g && g.opened ? esc(g.name) : '<span class="muted">未輸入</span>'}</td>
                <td>${p.swapCount || 0} / ${p.reboundCount || 0}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;

    document.getElementById('btnCopyTxt').onclick = () => {
      const lines = ['🎄😈【DEVIL\'S EVE × 昕恩科技 115年度 聖誕交換禮物終局戰報】😈🎄', '---------------------------------------'];
      state.players.forEach((p) => { const g = giftOf(p.id); lines.push(`${p.isOffsite ? '[📦外點]' : `[#${p.rank}]`} ${p.name} ➔ ${g ? '#' + pad2(g.num) + (g.donorName ? `【拿 ${g.donorName} 的禮物】` : '') + (g.name ? ' ' + g.name : '') : '-'}`); });
      navigator.clipboard?.writeText(lines.join('\n')).then(() => toast('📋 已複製群組戰報！'));
    };
    document.getElementById('btnDlCsv').onclick = () => {
      const rows = [['得主姓名', '身分', '排名', '總分', '最終編號', '去角落拿誰的禮物(原送禮人)', '禮物內容', '大風吹次數', '宿命反彈次數']];
      state.players.forEach((p) => { const g = giftOf(p.id); rows.push([p.name, p.isOffsite ? '外點待寄送' : '現場領取', p.isOffsite ? '-' : p.rank, p.isOffsite ? '-' : p.score, g ? '#' + pad2(g.num) : '', g ? g.donorName || '' : '', g ? g.name || '' : '', p.swapCount || 0, p.reboundCount || 0]); });
      const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      a.download = `昕恩科技_115年度_聖誕交換禮物總表_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    };
  }

  // ---------- Modals (Wheel / MiniQuiz / Rebound / Unbox / Edit) ----------
  function renderModals() {
    const bd = document.getElementById('hostModal');
    const box = document.getElementById('hostModalBox');
    const m = state?.swap?.activeModal;

    if (m === 'wheel' && state.swap.wheelState) {
      bd.classList.remove('hidden'); box.className = 'modal-box';
      const ws = state.swap.wheelState;
      let bottom = '';
      if (ws.phase === 'ready') bottom = `<button class="btn btn-devil btn-lg" id="btnSpinNow">🎰 轉動惡魔強制交換輪盤！</button>`;
      else if (ws.phase === 'spinning') bottom = `<div class="gold" style="font-size:1.3rem;font-weight:900;">🔥 惡魔命運轉動中...</div>`;
      else if (ws.phase === 'shield_prompt' && ws.pendingShieldPrompt) {
        const pr = ws.pendingShieldPrompt;
        bottom = `<div class="glass" style="border-color:var(--emerald);text-align:left;"><h3 style="color:#6ee7b7;margin-bottom:8px;">${esc(ws.slice.label)} ➔ 🛡️ 護盾攔截！</h3>${pr.shieldedIds.map((id) => { const p = state.players.find((x) => x.id === id); const chk = pr.decisions[id] !== false; return `<label style="display:flex;justify-content:space-between;padding:8px 12px;background:rgba(0,0,0,0.35);border-radius:10px;margin-bottom:6px;"><span>🛡️ <strong>${esc(p?.name)}</strong></span><input type="checkbox" class="chk-sh" value="${id}" ${chk ? 'checked' : ''} /></label>`; }).join('')}<button class="btn btn-gold btn-block" id="btnResSh">⚡ 確認護盾並執行交換！</button></div>`;
      } else if (ws.phase === 'done') {
        bottom = `<div class="glass" style="border-color:var(--gold);"><h2 class="gold">${esc(ws.note)}</h2>${ws.resultChanges?.length ? `<div class="swap-arrows-grid">${ws.resultChanges.map((c) => `<div class="swap-arrow-card">${esc(c.playerName)}：<span class="muted">#${pad2(c.oldNum)}</span> ➔ <span class="gold">#${pad2(c.newNum)}</span></div>`).join('')}</div>` : ''}<button class="btn btn-gold" style="margin-top:14px;" id="btnClM">✅ 返回大螢幕</button></div>`;
      }
      box.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:14px;"><h3>🎰 惡魔強制交換輪盤</h3><button class="btn btn-glass btn-sm" id="btnClTop">✕</button></div><div style="display:flex;flex-direction:column;align-items:center;gap:16px;text-align:center;"><div class="wheel-wrap"><div class="wheel-ptr"></div><div class="wheel-disc" id="tvWheelDisc" style="transform:rotate(${localWheelDeg}deg);"><div class="wheel-hub">😈</div></div></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:100%;">${WHEEL_SLICES.map((s) => `<div class="small" style="display:flex;align-items:center;gap:6px;background:rgba(255,255,255,0.04);padding:6px 10px;border-radius:8px;"><span style="width:10px;height:10px;border-radius:50%;background:${s.color};"></span>${s.label}</div>`).join('')}</div><div style="width:100%;">${bottom}</div></div>`;
      document.getElementById('btnClTop').onclick = () => hostAct({ action: 'closeModal' });
      const cm = document.getElementById('btnClM'); if (cm) cm.onclick = () => hostAct({ action: 'closeModal' });
      const sp = document.getElementById('btnSpinNow'); if (sp) sp.onclick = () => hostAct({ action: 'spinWheel' });
      const rs = document.getElementById('btnResSh'); if (rs) rs.onclick = () => hostAct({ action: 'resolveShieldPrompt', usedShieldIds: [...box.querySelectorAll('.chk-sh:checked')].map((x) => x.value) });
      return;
    }

    if (m === 'miniquiz' && state.swap.miniQuizState) {
      bd.classList.remove('hidden'); box.className = 'modal-box';
      const mq = state.swap.miniQuizState; const q = mq.question; const onsite = state.players.filter((p) => !p.isOffsite); const letters = ['A', 'B', 'C', 'D'];
      let foot = '';
      if (mq.resultChanges) foot = `<div class="glass" style="border-color:var(--gold);text-align:center;"><h2 class="gold">${esc(mq.resultNote)}</h2><div class="swap-arrows-grid">${mq.resultChanges.map((c) => `<div class="swap-arrow-card">${esc(c.playerName)}：<span class="muted">#${pad2(c.oldNum)}</span> ➔ <span class="gold">#${pad2(c.newNum)}</span></div>`).join('')}</div><button class="btn btn-gold" style="margin-top:14px;" id="btnClM">✅ 返回大螢幕</button></div>`;
      else if (mq.pendingShieldPrompt) foot = `<div class="glass" style="border-color:var(--emerald);"><h3 style="color:#6ee7b7;margin-bottom:8px;">🛡️ 護盾攔截！</h3>${mq.pendingShieldPrompt.shieldedIds.map((id) => `<label style="display:flex;justify-content:space-between;padding:8px;background:rgba(0,0,0,0.35);border-radius:8px;margin-bottom:6px;"><span>🛡️ ${esc(state.players.find((x) => x.id === id)?.name)}</span><input type="checkbox" class="chk-msh" value="${id}" checked /></label>`).join('')}<button class="btn btn-gold btn-block" id="btnResMSh">⚡ 確認並洗牌</button></div>`;
      else if (mq.revealed) foot = `<div class="small muted" style="margin-bottom:8px;">🟢 已答對免疫（未選者將進入大洗牌）：</div><div class="avatar-cloud" style="margin:0 0 12px;">${onsite.map((p) => { const ok = mq.manualCorrectIds.includes(p.id); return `<div class="avatar-chip" data-mok="${p.id}" style="${ok ? 'border-color:var(--emerald);background:rgba(16,185,129,0.22);' : 'opacity:0.5;'}">${avatarHtml(p, 26)}<span>${ok ? '✓ ' : ''}${esc(p.name)}</span></div>`; }).join('')}</div><div style="text-align:right;"><button class="btn btn-devil btn-lg" id="btnExMini">🌪️ 答錯陣營強制大洗牌！</button></div>`;
      else foot = `<div style="display:flex;justify-content:space-between;align-items:center;"><span class="tag tag-sky">📱 手機已作答：${mq.answeredIds.length} / ${onsite.length}</span><button class="btn btn-gold" id="btnMRev">✨ 揭曉答案</button></div>`;

      box.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:12px;"><h3>⚔️ 生存加賽題 · 答錯陣營大洗牌</h3><button class="btn btn-glass btn-sm" id="btnClTop">✕</button></div><div class="quiz-q-cinema" style="font-size:1.4rem;margin-bottom:14px;">${esc(q.q)}</div><div class="quiz-opts-cinema" style="margin-bottom:14px;">${q.opts.map((o, i) => `<div class="opt-tile opt-${i} ${mq.revealed ? (i === q.correctIdx ? 'correct' : 'dim') : ''}" style="padding:10px 14px;font-size:1rem;"><span class="opt-badge">${letters[i]}</span><span>${esc(o)}</span></div>`).join('')}</div>${foot}`;
      document.getElementById('btnClTop').onclick = () => hostAct({ action: 'closeModal' });
      const cm = document.getElementById('btnClM'); if (cm) cm.onclick = () => hostAct({ action: 'closeModal' });
      const rv = document.getElementById('btnMRev'); if (rv) rv.onclick = () => hostAct({ action: 'revealMiniQuiz' });
      box.querySelectorAll('[data-mok]').forEach((c) => (c.onclick = () => hostAct({ action: 'toggleMiniCorrect', playerId: c.dataset.mok })));
      const ex = document.getElementById('btnExMini'); if (ex) ex.onclick = () => hostAct({ action: 'execMiniShuffle' });
      const ms = document.getElementById('btnResMSh'); if (ms) ms.onclick = () => hostAct({ action: 'resolveShieldPrompt', usedShieldIds: [...box.querySelectorAll('.chk-msh:checked')].map((x) => x.value) });
      return;
    }

    if (m === 'rebound' && state.swap.reboundState) {
      bd.classList.remove('hidden'); box.className = 'modal-box rebound';
      const rs = state.swap.reboundState;
      let inner = '';
      if (rs.phase === 'ready' || rs.phase === 'spinning') {
        inner = `<div class="wheel-wrap" style="width:240px;height:240px;"><div class="wheel-ptr"></div><div class="wheel-disc rebound-disc" id="tvReboundDisc" style="transform:rotate(${localReboundDeg}deg);"><div class="wheel-hub">🚨</div></div></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:100%;">${REBOUND_SLICES.map((s) => `<div class="small" style="display:flex;align-items:center;gap:6px;background:rgba(255,255,255,0.05);padding:6px 10px;border-radius:8px;"><span style="width:10px;height:10px;border-radius:50%;background:${s.color};"></span>${s.label}</div>`).join('')}</div>${rs.phase === 'ready' ? `<button class="btn btn-devil btn-lg" id="btnSpReb">🎰 轉動宿命反彈三選一小輪盤！</button><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;"><button class="btn btn-glass btn-sm" data-dreb="scapegoat">💥 替死鬼</button><button class="btn btn-glass btn-sm" data-dreb="blackhole">🌪️ 三人黑洞</button><button class="btn btn-glass btn-sm" data-dreb="rps">✊ 猜拳抓交替</button></div>` : `<div class="crimson" style="font-size:1.3rem;font-weight:900;">🚨 宿命反彈轉動中...</div>`}`;
      } else if (rs.phase === 'rps') {
        inner = `<h2 class="crimson">✊ 現場猜拳抓交替！</h2><p>請候選同事與【${esc(rs.victimName)}】剪刀石頭布，點「輸家」立刻互換！</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;width:100%;">${rs.rpsCandidates.map((c) => `<button class="btn btn-devil btn-lg" style="flex-direction:column;" data-rps="${c.id}"><span>😭 ${esc(c.name)} 輸了！</span><span class="small">#${pad2(c.giftNum)}</span></button>`).join('')}</div>`;
      } else {
        inner = `<h2 class="gold">${esc(rs.resultTitle)}</h2><div class="swap-arrows-grid" style="width:100%;">${(rs.resultChanges || []).map((c) => `<div class="swap-arrow-card">${esc(c.playerName)}：<span class="muted">#${pad2(c.oldNum)}</span> ➔ <span class="gold">#${pad2(c.newNum)}</span></div>`).join('')}</div><button class="btn btn-gold btn-lg" id="btnClM">✅ 返回大螢幕</button>`;
      }
      box.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:12px;"><h3 class="crimson">${rs.isDouble ? '🔥 DOUBLE 宿命暴擊！' : ''}🚨 【${esc(rs.victimName)}】碰到自己送的 #${pad2(rs.victimGiftNum)}！</h3><button class="btn btn-glass btn-sm" id="btnClTop">✕</button></div><div style="display:flex;flex-direction:column;align-items:center;gap:16px;text-align:center;">${inner}</div>`;
      document.getElementById('btnClTop').onclick = () => hostAct({ action: 'closeModal' });
      const cm = document.getElementById('btnClM'); if (cm) cm.onclick = () => hostAct({ action: 'closeModal' });
      const sr = document.getElementById('btnSpReb'); if (sr) sr.onclick = () => hostAct({ action: 'spinRebound' });
      box.querySelectorAll('[data-dreb]').forEach((b) => (b.onclick = () => hostAct({ action: 'execRebound', mechKey: b.dataset.dreb })));
      box.querySelectorAll('[data-rps]').forEach((b) => (b.onclick = () => hostAct({ action: 'pickRpsLoser', loserId: b.dataset.rps })));
      return;
    }

    if (localModalType === 'unbox' && localModalPlayerId) {
      bd.classList.remove('hidden'); box.className = 'modal-box';
      const p = state.players.find((x) => x.id === localModalPlayerId); const g = giftOf(localModalPlayerId);
      box.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:12px;"><h3>🎁 開箱登錄：${esc(p?.name)} (#${pad2(g?.num || 0)})</h3><button class="btn btn-glass btn-sm" id="btnClLoc">✕</button></div><form id="fUnbox" style="display:flex;flex-direction:column;gap:12px;"><input type="text" id="inGN" value="${esc(g?.name)}" placeholder="輸入拆開後的禮物名稱..." required /><div style="display:flex;justify-content:space-between;gap:8px;"><button type="button" class="btn btn-devil btn-sm" id="btnSelfT">🚨 是我自己的 ➔ 宿命反彈</button><button type="submit" class="btn btn-gold">✨ 確認登錄</button></div></form>`;
      document.getElementById('btnClLoc').onclick = () => { localModalType = null; renderModals(); };
      document.getElementById('btnSelfT').onclick = () => { const id = localModalPlayerId; localModalType = null; hostAct({ action: 'openRebound', playerId: id }); };
      document.getElementById('fUnbox').onsubmit = (e) => { e.preventDefault(); hostAct({ action: 'unboxGift', playerId: localModalPlayerId, name: document.getElementById('inGN').value }); localModalType = null; renderModals(); };
      return;
    }

    if (localModalType === 'edit' && localModalPlayerId) {
      bd.classList.remove('hidden'); box.className = 'modal-box';
      const p = state.players.find((x) => x.id === localModalPlayerId);
      box.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:12px;"><h3>✏️ 微調：${esc(p?.name)}</h3><button class="btn btn-glass btn-sm" id="btnClLoc">✕</button></div><form id="fEd" style="display:flex;flex-direction:column;gap:12px;"><label><input type="checkbox" id="edSh" ${p?.hasShield ? 'checked' : ''} /> 🛡️ 護盾</label><label><input type="checkbox" id="edLk" ${p?.locked ? 'checked' : ''} /> 🔒 封印</label><button type="submit" class="btn btn-primary">💾 儲存</button></form>`;
      document.getElementById('btnClLoc').onclick = () => { localModalType = null; renderModals(); };
      document.getElementById('fEd').onsubmit = (e) => { e.preventDefault(); hostAct({ action: 'manualEditPlayer', playerId: localModalPlayerId, hasShield: document.getElementById('edSh').checked, locked: document.getElementById('edLk').checked }); localModalType = null; renderModals(); };
      return;
    }

    bd.classList.add('hidden');
  }

  // ---------- Collapsible Host Drawer (H Key) ----------
  function renderDrawer(onsite, offsite) {
    const el = document.getElementById('hostDrawer');
    el.classList.toggle('hidden', !drawerOpen);
    if (!drawerOpen) return;
    const stages = [
      ['lobby', '大廳'], ['curse', '01詛咒'], ['trial_minority', '02少數決'], ['trial_number', '02數字戰'],
      ['appraiser', '03估價問答'], ['drawing', '04靈魂傳畫'], ['fate', '05命運翻牌'],
      ['assign', '06拉霸配號'], ['swap', '07強迫交換'], ['unbox', '08開箱反彈'], ['report', '終局戰報']
    ];
    el.innerHTML = `
      <div class="drawer-section">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><strong>🎛️ 主持控制面板 (按 H 隱藏)</strong><button class="btn btn-glass btn-sm" id="drX">✕</button></div>
        <div style="display:flex;flex-wrap:wrap;gap:5px;">
          ${stages.map(([k, lbl]) => `<button class="btn ${state.stage === k ? 'btn-gold' : 'btn-glass'} btn-sm" data-st="${k}" style="padding:5px 8px;font-size:0.78rem;">${lbl}</button>`).join('')}
        </div>
      </div>
      <div class="drawer-section">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><strong class="small">🛰️ 外點同仁 (${offsite.length}人 · 已自動秘密配號防自肥)</strong><button class="btn btn-glass btn-sm" id="drAddO">+ 新增外點</button></div>
        <div style="display:flex;flex-direction:column;gap:5px;max-height:140px;overflow-y:auto;">
          ${offsite.map((o) => `<div style="display:flex;gap:5px;align-items:center;"><input type="text" value="${esc(o.name)}" data-on="${o.id}" style="padding:4px 8px;font-size:0.82rem;flex:1;" /><span class="tag tag-sky">已綁定</span><button class="btn btn-glass btn-sm" data-ko="${o.id}">✕</button></div>`).join('')}
        </div>
      </div>
      <div class="drawer-section" style="display:flex;flex-direction:column;gap:7px;">
        <button class="btn btn-gold btn-sm" id="drDemo">✨ 載入 19 人測試模擬（15現場+4外點）</button>
        <button class="btn btn-glass btn-sm" id="drSim">🤖 模擬所有測試玩家完成本輪</button>
        <button class="btn btn-devil btn-sm" id="drNew">🔄 開新房間（重置全部）</button>
      </div>`;

    document.getElementById('drX').onclick = () => { drawerOpen = false; renderDrawer(onsite, offsite); };
    el.querySelectorAll('[data-st]').forEach((b) => (b.onclick = () => hostAct({ action: 'setStage', stage: b.dataset.st })));
    document.getElementById('drAddO').onclick = () => hostAct({ action: 'addOffsite' });
    el.querySelectorAll('[data-on]').forEach((i) => (i.onchange = () => hostAct({ action: 'updateOffsite', playerId: i.dataset.on, name: i.value })));
    el.querySelectorAll('[data-ko]').forEach((b) => (b.onclick = () => hostAct({ action: 'kickPlayer', playerId: b.dataset.ko })));
    document.getElementById('drDemo').onclick = () => hostAct({ action: 'loadDemo19' });
    document.getElementById('drSim').onclick = () => hostAct({ action: 'simulateBots' });
    document.getElementById('drNew').onclick = () => { if (confirm('確定要開新房間嗎？')) hostAct({ action: 'newRoom' }); };
  }

  async function init() {
    try { netInfo = await (await fetch('/api/info')).json(); selectedIp = netInfo.defaultIp || 'localhost'; } catch (_) {}
    const es = new EventSource('/api/events?role=host');
    es.addEventListener('state', (e) => { state = JSON.parse(e.data); render(); });
    es.addEventListener('fx', (e) => {
      const fx = JSON.parse(e.data); playFx(fx.type);
      if (fx.type === 'wheel_spin') {
        const mod = (360 - (fx.sliceIdx * 60 + 30)) % 360;
        localWheelDeg += ((mod - (localWheelDeg % 360) + 360) % 360) + 5 * 360;
        setTimeout(() => { const d = document.getElementById('tvWheelDisc'); if (d) d.style.transform = `rotate(${localWheelDeg}deg)`; }, 40);
      } else if (fx.type === 'rebound_spin') {
        const mod = (360 - (fx.sliceIdx * 120 + 60)) % 360;
        localReboundDeg += ((mod - (localReboundDeg % 360) + 360) % 360) + 4 * 360;
        setTimeout(() => { const d = document.getElementById('tvReboundDisc'); if (d) d.style.transform = `rotate(${localReboundDeg}deg)`; }, 40);
      }
    });
    document.getElementById('btnToggleDrawer').onclick = () => { drawerOpen = !drawerOpen; render(); };
    document.getElementById('btnUndo').onclick = () => hostAct({ action: 'undo' });
    document.getElementById('btnSound').onclick = (e) => { soundOn = !soundOn; e.currentTarget.textContent = soundOn ? '🔊' : '🔇'; };
    document.getElementById('btnFullscreen').onclick = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); else document.exitFullscreen().catch(() => {}); };
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.key.toLowerCase() === 'h') { drawerOpen = !drawerOpen; render(); }
    });
  }
  init();
})();
