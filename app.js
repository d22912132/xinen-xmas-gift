(() => {
  'use strict';

  const STORAGE_KEY = 'xinen_115_xmas_state_v2';
  const MAX_SEALED = 4;

  const WHEEL_SLICES = [
    { key: 'all_right', label: '🌪️ 全體順時針右移', color: '#e11d48', desc: '全場所有「未封印」同仁的禮物編號，順時針全部往下一位移動一格！' },
    { key: 'odd_even', label: '🔀 單雙數大對調', color: '#2563eb', desc: '持有「單數編號」與「偶數編號」的未封印同仁，由電腦隨機兩兩配對強制互換！' },
    { key: 'triple', label: '🎯 天選三人順時針轉', color: '#d97706', desc: '電腦隨機抽出 3 位未封印同仁（含外點！），3 人禮物順時針輪轉一格！' },
    { key: 'duo', label: '⚡ 天意雙人互換', color: '#7c3aed', desc: '電腦隨機抽出 2 位未封印同仁，直接強制互換手上的禮物編號！' },
    { key: 'offsite_raid', label: '🛰️ 外點幽靈亂入', color: '#0284c7', desc: '電腦隨機抽 1 位外點同仁與 1 位現場未封印同仁，遠端強制對調禮物！' },
    { key: 'seal', label: '🔒 天選永久封印', color: '#059669', desc: '電腦隨機抽 1 位尚未封印的同仁，直接蓋上「🔒 永久封印」，免疫後續大風吹！' }
  ];

  const REBOUND_SLICES = [
    { key: 'scapegoat', label: '💥 天意替死鬼', color: '#e11d48', desc: '電腦 1 秒拉霸隨機抽出 1 位同仁，直接強制與苦主互換禮物！' },
    { key: 'blackhole', label: '🌪️ 三人命運黑洞', color: '#7c3aed', desc: '電腦隨機再抓 2 位同仁共 3 人進黑洞，數學保證錯排洗牌、絕不拿回原盒！' },
    { key: 'rps', label: '✊ 猜拳抓交替', color: '#d97706', desc: '電腦隨機點名 2 位現場同仁上台跟苦主剪刀石頭布，輸家強制與苦主互換！' }
  ];

  const GUIDED_ROUNDS = [
    { num: 1, type: 'wheel', label: 'R1 轉盤大風吹' },
    { num: 2, type: 'miniquiz', label: 'R2 生存加賽題' },
    { num: 3, type: 'wheel', label: 'R3 轉盤大風吹' },
    { num: 4, type: 'miniquiz', label: 'R4 生存加賽題' },
    { num: 5, type: 'wheel', label: 'R5 壓軸大風吹' }
  ];

  let state = createDefaultState();
  let historyStack = [];
  let soundEnabled = true;
  let audioCtx = null;
  let quizTimerId = null;
  let miniTimerId = null;
  let selectedAssignPlayerId = null;
  let isSlotRolling = false;
  let wheelRotationDeg = 0;
  let reboundRotationDeg = 0;

  function createDefaultState() {
    return {
      stage: 'setup', // setup | quiz | assign | swap | report
      hideOffsiteGiftNum: true,
      onsitePlayers: [], // { id, name, score, rank, hasShield, locked, swapCount, reboundCount }
      offsitePlayers: [], // { id, name, selfGiftNum, hasShield, locked, swapCount, reboundCount }
      gifts: [], // { id, num, name, donor, opened, ownerId } -> SINGLE SOURCE OF TRUTH: ownerId
      usedQuizIds: [],
      quiz: {
        active: false,
        finished: false,
        questionIds: [],
        currentIdx: 0,
        revealed: false,
        selectedCorrectIds: []
      },
      swapRoundDone: 0,
      unboxMode: false,
      swapFilter: 'all',
      reportFilter: 'all',
      lastSwappedIds: [],
      totalRebounds: 0,
      logs: []
    };
  }

  // ---------- Audio (Web Audio API Synth) ----------
  function playSound(type) {
    if (!soundEnabled) return;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const beep = (freq, start, dur, wave = 'sine', vol = 0.14) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(vol, now + start);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur);
      };

      if (type === 'tick') {
        beep(720, 0, 0.04, 'square', 0.06);
      } else if (type === 'reveal' || type === 'unbox') {
        beep(523.25, 0, 0.11, 'triangle', 0.15);
        beep(659.25, 0.09, 0.12, 'triangle', 0.15);
        beep(783.99, 0.18, 0.25, 'triangle', 0.17);
      } else if (type === 'swap') {
        beep(440, 0, 0.1, 'sawtooth', 0.12);
        beep(587.33, 0.1, 0.12, 'sawtooth', 0.12);
        beep(880, 0.2, 0.22, 'triangle', 0.15);
      } else if (type === 'alarm') {
        beep(740, 0, 0.14, 'sawtooth', 0.14);
        beep(493.88, 0.15, 0.14, 'sawtooth', 0.14);
        beep(740, 0.3, 0.22, 'sawtooth', 0.15);
      } else if (type === 'lock') {
        beep(523.25, 0, 0.08, 'square', 0.12);
        beep(1046.5, 0.09, 0.3, 'triangle', 0.16);
      }
    } catch (_) {}
  }

  // ---------- Persistence & Undo ----------
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function loadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = Object.assign(createDefaultState(), parsed);
        if (!state.quiz) state.quiz = createDefaultState().quiz;
      }
    } catch (_) {}
  }

  function pushHistory() {
    historyStack.push(JSON.parse(JSON.stringify(state)));
    if (historyStack.length > 25) historyStack.shift();
    updateUndoBtn();
  }

  function undo() {
    if (historyStack.length === 0) return;
    clearTimers();
    state = historyStack.pop();
    saveState();
    updateUndoBtn();
    renderAll();
    showToast('↩ 已復原上一步操作');
  }

  function updateUndoBtn() {
    const btn = document.getElementById('btnUndo');
    const cnt = document.getElementById('undoCount');
    if (btn && cnt) {
      btn.disabled = historyStack.length === 0;
      cnt.textContent = String(historyStack.length);
    }
  }

  function clearTimers() {
    if (quizTimerId) { clearInterval(quizTimerId); quizTimerId = null; }
    if (miniTimerId) { clearInterval(miniTimerId); miniTimerId = null; }
  }

  // ---------- Core Math & Helpers ----------
  function uid(prefix) {
    return prefix + '_' + Math.random().toString(36).slice(2, 9);
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Sattolo's algorithm: GUARANTEED single-cycle derangement (result[i] !== arr[i] for ALL i when length >= 2)
  function sattoloDerange(arr) {
    const a = [...arr];
    if (a.length < 2) return a;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * i); // strictly < i
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function getAllPlayers() {
    return [
      ...state.onsitePlayers.map((p) => ({ ...p, isOffsite: false })),
      ...state.offsitePlayers.map((p) => ({ ...p, isOffsite: true }))
    ];
  }

  function getPlayerRef(id) {
    let p = state.onsitePlayers.find((x) => x.id === id);
    if (p) return p;
    return state.offsitePlayers.find((x) => x.id === id) || null;
  }

  function getPlayerInfo(id) {
    const on = state.onsitePlayers.find((x) => x.id === id);
    if (on) return { ...on, isOffsite: false };
    const off = state.offsitePlayers.find((x) => x.id === id);
    if (off) return { ...off, isOffsite: true };
    return null;
  }

  function getPlayerGift(playerId) {
    return state.gifts.find((g) => g.ownerId === playerId) || null;
  }

  function syncGiftPool() {
    const total = state.onsitePlayers.length + state.offsitePlayers.length;
    while (state.gifts.length < total) {
      const num = state.gifts.length + 1;
      state.gifts.push({ id: uid('gift'), num, name: '', donor: '', opened: false, ownerId: null });
    }
    if (state.gifts.length > total) {
      state.gifts = state.gifts.slice(0, total);
    }
    state.gifts.forEach((g, idx) => (g.num = idx + 1));
    // Clear orphaned owners
    const validIds = new Set(getAllPlayers().map((p) => p.id));
    state.gifts.forEach((g) => {
      if (g.ownerId && !validIds.has(g.ownerId)) g.ownerId = null;
    });
  }

  function addLog(text, type = 'info') {
    const now = new Date();
    const t = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    state.logs.unshift({ time: t, text, type });
    if (state.logs.length > 90) state.logs.pop();
  }

  function showToast(msg, isDanger = false) {
    const c = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = 'toast' + (isDanger ? ' danger' : '');
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    clearTimers();
    document.getElementById(id).classList.add('hidden');
  }

  // ---------- Atomic Gift Swap Operations (1-to-1 Conservation Guaranteed) ----------
  function applyGiftPermutation(playerIds, newGiftIds) {
    // Returns list of { playerId, playerName, oldNum, newNum }
    const changes = [];
    const oldGifts = playerIds.map((pid) => getPlayerGift(pid));
    // Temporarily clear ownerIds on involved gifts
    oldGifts.forEach((g) => { if (g) g.ownerId = null; });
    // Assign newGiftIds to playerIds
    playerIds.forEach((pid, idx) => {
      const g = state.gifts.find((x) => x.id === newGiftIds[idx]);
      const pRef = getPlayerRef(pid);
      if (g) g.ownerId = pid;
      if (pRef) pRef.swapCount = (pRef.swapCount || 0) + 1;
      changes.push({
        playerId: pid,
        playerName: pRef ? pRef.name : '',
        oldNum: oldGifts[idx] ? oldGifts[idx].num : 0,
        newNum: g ? g.num : 0
      });
    });
    state.lastSwappedIds = [...playerIds];
    return changes;
  }

  function rotatePlayersClockwise(playerIds) {
    if (playerIds.length < 2) return [];
    const oldGiftIds = playerIds.map((pid) => getPlayerGift(pid)?.id).filter(Boolean);
    if (oldGiftIds.length !== playerIds.length) return [];
    // p[0] gets p[n-1]'s gift, p[1] gets p[0]'s gift...
    const rotated = [oldGiftIds[oldGiftIds.length - 1], ...oldGiftIds.slice(0, -1)];
    return applyGiftPermutation(playerIds, rotated);
  }

  function derangePlayersGifts(playerIds) {
    if (playerIds.length < 2) return [];
    const oldGiftIds = playerIds.map((pid) => getPlayerGift(pid)?.id).filter(Boolean);
    if (oldGiftIds.length !== playerIds.length) return [];
    const deranged = sattoloDerange(oldGiftIds);
    return applyGiftPermutation(playerIds, deranged);
  }

  function swapTwoPlayers(pIdA, pIdB) {
    const gA = getPlayerGift(pIdA);
    const gB = getPlayerGift(pIdB);
    if (!gA || !gB || pIdA === pIdB) return [];
    return applyGiftPermutation([pIdA, pIdB], [gB.id, gA.id]);
  }

  function getOffsiteSelfGiftCollisions() {
    const hits = [];
    state.offsitePlayers.forEach((off) => {
      if (off.selfGiftNum && Number(off.selfGiftNum) > 0) {
        const g = getPlayerGift(off.id);
        if (g && g.num === Number(off.selfGiftNum)) {
          hits.push({ player: off, gift: g });
        }
      }
    });
    return hits;
  }

  // ---------- Demo & Config Import/Export ----------
  function loadDemoData() {
    pushHistory();
    const s = createDefaultState();
    const onsiteNames = [
      '主持人 (我本人)', '陳雅婷', '張志明', '王大衛', '李小美',
      '黃阿哲', '吳欣怡', '劉冠宇', '蔡佳穎', '鄭凱文',
      '許佩珊', '謝明哲', '郭怡君', '曾建宏', '周小宇'
    ];
    s.onsitePlayers = onsiteNames.map((name, idx) => ({
      id: uid('on'),
      name,
      score: 0,
      rank: idx + 1,
      hasShield: false,
      locked: false,
      swapCount: 0,
      reboundCount: 0
    }));

    s.offsitePlayers = [
      { id: uid('off'), name: '外點-小陳', selfGiftNum: 5, hasShield: false, locked: false, swapCount: 0, reboundCount: 0 },
      { id: uid('off'), name: '外點-阿華', selfGiftNum: 10, hasShield: false, locked: false, swapCount: 0, reboundCount: 0 },
      { id: uid('off'), name: '外點-佩佩', selfGiftNum: 15, hasShield: false, locked: false, swapCount: 0, reboundCount: 0 },
      { id: uid('off'), name: '外點-老周', selfGiftNum: 19, hasShield: false, locked: false, swapCount: 0, reboundCount: 0 }
    ];

    state = s;
    syncGiftPool();
    addLog('✨ 已載入 19 人測試範例（15 現場含主持人＋4 外點），準備開戰！', 'info');
    saveState();
    renderAll();
    showToast('✨ 已載入 19 人測試範例！點右上「進入 Act 1 快問快答」開始試玩');
  }

  function exportConfigJson() {
    const payload = {
      title: '昕恩科技 115年度 聖誕交換禮物活動',
      onsiteNames: state.onsitePlayers.map((p) => p.name),
      offsite: state.offsitePlayers.map((p) => ({ name: p.name, selfGiftNum: p.selfGiftNum || 0 }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '昕恩科技_115年度_聖誕交換名單設定.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('📤 已匯出名單設定檔（12/24 可帶到會議室電腦一鍵匯入）');
  }

  function importConfigJson(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (!Array.isArray(data.onsiteNames)) throw new Error('Invalid format');
        pushHistory();
        const s = createDefaultState();
        s.onsitePlayers = data.onsiteNames.map((name, idx) => ({
          id: uid('on'),
          name: String(name).trim() || `同仁 ${idx + 1}`,
          score: 0,
          rank: idx + 1,
          hasShield: false,
          locked: false,
          swapCount: 0,
          reboundCount: 0
        }));
        s.offsitePlayers = (data.offsite || []).map((o, idx) => ({
          id: uid('off'),
          name: String(o.name || `外點 ${idx + 1}`).trim(),
          selfGiftNum: Number(o.selfGiftNum) || 0,
          hasShield: false,
          locked: false,
          swapCount: 0,
          reboundCount: 0
        }));
        state = s;
        syncGiftPool();
        saveState();
        renderAll();
        showToast(`📥 成功匯入 ${s.onsitePlayers.length} 位現場＋${s.offsitePlayers.length} 位外點名單！`);
      } catch (_) {
        showToast('❌ 設定檔格式錯誤，請確認是本系統匯出的 JSON 檔。', true);
      }
    };
    reader.readAsText(file);
  }

  // ---------- Render Master ----------
  function renderAll() {
    renderHeader();
    ['setup', 'quiz', 'assign', 'swap', 'report'].forEach((s) => {
      const el = document.getElementById(`stage-${s}`);
      if (el) el.classList.toggle('active', state.stage === s);
    });
    if (state.stage === 'setup') renderSetup();
    if (state.stage === 'quiz') renderQuiz();
    if (state.stage === 'assign') renderAssign();
    if (state.stage === 'swap') renderSwap();
    if (state.stage === 'report') renderReport();
  }

  function renderHeader() {
    document.getElementById('headerStats').textContent =
      `DEVIL'S EVE · 現場 ${state.onsitePlayers.length} 人 · 外點 ${state.offsitePlayers.length} 人 · 禮物 ${state.gifts.length} 份`;
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.stage === state.stage);
    });
  }

  // ---------- Stage 1: Setup ----------
  function renderSetup() {
    syncGiftPool();
    document.getElementById('onsiteCountBadge').textContent = `${state.onsitePlayers.length} 人`;
    document.getElementById('offsiteCountBadge').textContent = `${state.offsitePlayers.length} 人`;
    document.getElementById('chkHideOffsiteGift').checked = state.hideOffsiteGiftNum;

    const total = state.gifts.length;
    document.getElementById('giftPoolSummary').textContent =
      total > 0 ? `#01 ～ #${pad2(total)}（共 ${total} 份實體禮物）` : '尚未建立';

    const onList = document.getElementById('onsiteList');
    onList.innerHTML = state.onsitePlayers.length
      ? state.onsitePlayers
          .map(
            (p, idx) => `
          <div class="player-row">
            <span class="badge badge-emerald">#${idx + 1}</span>
            <input type="text" value="${esc(p.name)}" data-onsite-name="${p.id}" />
            <button class="btn btn-outline-danger btn-sm" data-del-onsite="${p.id}">✕</button>
          </div>`
          )
          .join('')
      : '<div class="muted small" style="padding:10px;">尚未加入現場同事，可貼上名單或按右上「載入 19 人測試範例」。</div>';

    const offList = document.getElementById('offsiteList');
    const giftOpts = (selectedNum) => {
      let html = `<option value="0" ${!selectedNum ? 'selected' : ''}>未標記</option>`;
      for (let i = 1; i <= total; i++) {
        html += `<option value="${i}" ${Number(selectedNum) === i ? 'selected' : ''}>#${pad2(i)}</option>`;
      }
      return html;
    };

    offList.innerHTML = state.offsitePlayers.length
      ? state.offsitePlayers
          .map(
            (p) => `
          <div class="offsite-row">
            <input type="text" value="${esc(p.name)}" data-off-name="${p.id}" placeholder="外點同事姓名" />
            ${
              state.hideOffsiteGiftNum
                ? `<span class="badge badge-gold">🙈 ${p.selfGiftNum ? '已秘密標記防自肥' : '未標記'}</span>`
                : `<label class="small muted" style="display:flex;align-items:center;gap:6px;">
                     寄來編號
                     <select data-off-selfnum="${p.id}">${giftOpts(p.selfGiftNum)}</select>
                   </label>`
            }
            <button class="btn btn-outline-danger btn-sm" data-del-offsite="${p.id}">✕</button>
          </div>`
          )
          .join('')
      : '<div class="muted small" style="padding:10px;">目前無外點人員。</div>';
  }

  // ---------- Stage 2: Quiz (Act 1A) ----------
  function startQuizSession() {
    if (state.onsitePlayers.length === 0) {
      showToast('請先在「① 名單設定」加入現場同事！', true);
      return;
    }
    const count = parseInt(document.getElementById('selQuizCount').value, 10) || 6;
    const style = document.getElementById('selQuizStyle').value;
    const bank = window.DEVILS_QUIZ_BANK || [];

    const officeQs = shuffle(bank.filter((q) => q.cat === 'office'));
    const priceQs = shuffle(bank.filter((q) => q.cat === 'price'));
    const xmasQs = shuffle(bank.filter((q) => q.cat === 'xmas'));

    let picked = [];
    if (style === 'office_heavy') {
      picked = [
        ...officeQs.slice(0, Math.ceil(count * 0.5)),
        ...priceQs.slice(0, Math.ceil(count * 0.35)),
        ...xmasQs.slice(0, Math.max(1, Math.floor(count * 0.2)))
      ];
    } else if (style === 'price_heavy') {
      picked = [
        ...priceQs.slice(0, Math.ceil(count * 0.6)),
        ...officeQs.slice(0, Math.ceil(count * 0.25)),
        ...xmasQs.slice(0, Math.max(1, Math.floor(count * 0.2)))
      ];
    } else {
      picked = shuffle(bank);
    }

    picked = shuffle(picked).slice(0, count);

    pushHistory();
    clearTimers();
    state.onsitePlayers.forEach((p) => {
      p.score = 0;
      p.hasShield = false;
    });
    state.quiz = {
      active: true,
      finished: false,
      questionIds: picked.map((q) => q.id),
      currentIdx: 0,
      revealed: false,
      selectedCorrectIds: []
    };
    state.usedQuizIds = [...new Set([...state.usedQuizIds, ...picked.map((q) => q.id)])];
    addLog(`🧠 Act 1 快問快答開戰！隨機抽出 ${picked.length} 題（答案已加密遮蔽）。`, 'info');
    saveState();
    renderQuiz();
  }

  function finalizeQuizRankings(skipped = false) {
    pushHistory();
    clearTimers();
    // Sort by score desc, tie-break randomly!
    const withTie = state.onsitePlayers.map((p) => ({ p, tie: Math.random() }));
    withTie.sort((a, b) => (b.p.score !== a.p.score ? b.p.score - a.p.score : b.tie - a.tie));
    state.onsitePlayers = withTie.map((item, idx) => {
      item.p.rank = idx + 1;
      item.p.hasShield = !skipped && idx < 3; // Top 3 earn Divine Shield!
      return item.p;
    });
    state.quiz.active = false;
    state.quiz.finished = true;

    const top3Names = state.onsitePlayers.slice(0, 3).map((p) => p.name).join('、');
    addLog(
      skipped
        ? '🎲 已略過問答，隨機決定現場順位！'
        : `🏆 快問快答結算完成！前 3 名【${top3Names}】獲得 🛡️ 神聖護盾 (1次) 與優先挑號權！`,
      'lock'
    );
    playSound('reveal');
    saveState();
    renderQuiz();
    if (skipped) {
      state.stage = 'assign';
      saveState();
      renderAll();
      showToast('🎲 已隨機排好順位，進入命運拉霸配號！');
    }
  }

  function renderQuiz() {
    // Render Leaderboard
    const lbEl = document.getElementById('quizLeaderboard');
    const sorted = [...state.onsitePlayers].sort((a, b) => b.score - a.score || a.rank - b.rank);
    lbEl.innerHTML = sorted
      .map(
        (p, idx) => `
        <div class="lb-row ${idx < 3 ? 'top3' : ''}">
          <span>${idx < 3 ? ['🥇', '🥈', '🥉'][idx] : `${idx + 1}.`} ${esc(p.name)} ${p.hasShield ? '🛡️' : ''}</span>
          <strong class="gold-text">${p.score} 分</strong>
        </div>`
      )
      .join('');

    const area = document.getElementById('quizStageArea');
    if (state.quiz.finished) {
      const top3 = state.onsitePlayers.slice(0, 3);
      area.innerHTML = `
        <div class="empty-stage">
          <div style="font-size:3.5rem;margin-bottom:8px;">🏆🛡️🎉</div>
          <h2 style="margin-bottom:10px;">Act 1 快問快答結算完成！</h2>
          <p style="font-size:1.1rem;color:#fde68a;margin-bottom:18px;">
            恭喜前 3 名：<strong>${top3.map((p) => esc(p.name)).join('、')}</strong><br/>
            獲得【🛡️ 神聖免死護盾 (可擋 1 次大風吹)】＋【👑 優先挑號特權】！
          </p>
          <button class="btn btn-gold btn-lg" id="btnGoAssignFromQuiz">🎰 前往 Act 1-B：命運拉霸配號 →</button>
        </div>
      `;
      return;
    }

    if (!state.quiz.active || state.quiz.questionIds.length === 0) {
      area.innerHTML = `
        <div class="empty-stage">
          <div style="font-size:3.5rem;margin-bottom:10px;">🧠💰💼</div>
          <h3>準備好開戰了嗎？</h3>
          <p class="muted" style="margin-top:6px;">點擊上方「🎲 開始／重抽題組」，系統將從 48 題庫中隨機抽題，答案完全遮蔽，連主持人也能一起比手勢搶分！</p>
        </div>
      `;
      return;
    }

    const qId = state.quiz.questionIds[state.quiz.currentIdx];
    const q = (window.DEVILS_QUIZ_BANK || []).find((x) => x.id === qId);
    if (!q) return;

    const correctIdx = state.quiz.revealed ? window.decodeQuizAnswer(q.code) : -1;
    const letters = ['A', 'B', 'C', 'D'];
    const isLastQ = state.quiz.currentIdx >= state.quiz.questionIds.length - 1;

    area.innerHTML = `
      <div class="quiz-header-row">
        <div style="display:flex;gap:8px;align-items:center;">
          <span class="badge badge-devil">第 ${state.quiz.currentIdx + 1} / ${state.quiz.questionIds.length} 題</span>
          <span class="badge badge-gold">${esc(q.catLabel)}</span>
        </div>
        <div style="display:flex;gap:8px;">
          ${!state.quiz.revealed ? `<button class="btn btn-ghost btn-sm" id="btnQuizTimer">⏱️ 啟動 10 秒倒數</button>` : ''}
          ${!state.quiz.revealed ? `<button class="btn btn-gold" id="btnRevealAnswer">✨ 揭曉正確答案</button>` : ''}
        </div>
      </div>

      <div class="timer-track"><div class="timer-fill" id="quizTimerFill"></div></div>
      <div class="quiz-question-text">${esc(q.q)}</div>

      <div class="quiz-options-grid">
        ${q.opts
          .map((opt, idx) => {
            let cls = `quiz-opt-card opt-${idx}`;
            if (state.quiz.revealed) {
              cls += idx === correctIdx ? ' correct' : ' wrong-dim';
            }
            return `
              <div class="${cls}">
                <span class="opt-letter">${letters[idx]}</span>
                <span>${esc(opt)}</span>
              </div>`;
          })
          .join('')}
      </div>

      ${
        state.quiz.revealed
          ? `
        <div class="quiz-explain-box">💡 <strong>解析：</strong>${esc(q.explain)}</div>
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <strong>✅ 點選本題答對的同事（+100 分，主持人自己答對也要勾喔！）：</strong>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-ghost btn-sm" id="btnQuizSelectAll">全選</button>
              <button class="btn btn-ghost btn-sm" id="btnQuizSelectNone">全不選</button>
            </div>
          </div>
          <div class="score-chips-grid">
            ${state.onsitePlayers
              .map((p) => {
                const sel = state.quiz.selectedCorrectIds.includes(p.id);
                return `<button class="score-chip ${sel ? 'selected' : ''}" data-quiz-chip="${p.id}">${sel ? '✓ ' : ''}${esc(p.name)}</button>`;
              })
              .join('')}
          </div>
          <div style="display:flex;justify-content:flex-end;">
            <button class="btn btn-emerald btn-lg" id="btnQuizCommitNext">
              ${isLastQ ? '🏆 確認加分並結算最終排名！' : '✅ 確認加分 (+100) ➔ 下一題'}
            </button>
          </div>
        </div>
      `
          : `<div class="muted small">👉 請大家倒數同時用手比出 <strong>1(A) / 2(B) / 3(C) / 4(D)</strong>，主持人比完再按「✨ 揭曉正確答案」！</div>`
      }
    `;
  }

  function runCountdownBar(barId, seconds, timerRefSetter) {
    clearTimers();
    const start = Date.now();
    const totalMs = seconds * 1000;
    const id = setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.max(0, 100 - (elapsed / totalMs) * 100);
      const el = document.getElementById(barId);
      if (el) el.style.width = `${pct}%`;
      if (elapsed >= totalMs) {
        clearInterval(id);
        playSound('alarm');
        showToast('⏰ 時間到！請立刻亮出答案手勢！');
      }
    }, 100);
    timerRefSetter(id);
  }

  // ---------- Stage 3: Assign / Slot Machine (Act 1B) ----------
  function renderAssign() {
    syncGiftPool();
    const allPlayers = getAllPlayers();
    const assignedCount = state.gifts.filter((g) => g.ownerId).length;
    document.getElementById('assignProgressBadge').textContent = `${assignedCount} / ${state.gifts.length} 已配號`;
    document.getElementById('assignTotalNum').textContent = String(state.gifts.length);

    const allAssigned = state.gifts.length > 0 && assignedCount === state.gifts.length;
    document.getElementById('btnGoSwapStage').disabled = !allAssigned;

    const selPlayer = getPlayerInfo(selectedAssignPlayerId);
    document.getElementById('assignSelectedHint').textContent = selPlayer
      ? `👉 目前選中【${selPlayer.name}】，點下方任一未配號碼即可指定！`
      : '點左側任一位同事（如前 3 名）再點號碼可手動先挑，或直接按上方一鍵拉霸！';

    // Players grid (ranked on-site first, then off-site)
    const pGrid = document.getElementById('assignPlayersGrid');
    pGrid.innerHTML = allPlayers
      .map((p) => {
        const g = getPlayerGift(p.id);
        const isSel = selectedAssignPlayerId === p.id;
        return `
          <div class="assign-player-card ${isSel ? 'selected' : ''} ${p.isOffsite ? 'offsite' : ''}" data-select-assign="${p.id}">
            <div style="display:flex;justify-content:center;gap:4px;margin-bottom:4px;">
              ${p.isOffsite ? '<span class="badge badge-sky">🛰️ 外點</span>' : `<span class="badge badge-emerald">第 ${p.rank} 名</span>`}
              ${p.hasShield ? '<span class="badge badge-gold">🛡️ 護盾</span>' : ''}
            </div>
            <strong>${esc(p.name)}</strong>
            <div class="slot-reel ${isSlotRolling && !g ? 'rolling' : ''}" id="reel_${p.id}">
              ${g ? `#${pad2(g.num)}` : '??'}
            </div>
          </div>
        `;
      })
      .join('');

    // Number Pool
    const nGrid = document.getElementById('numberPoolGrid');
    nGrid.innerHTML = state.gifts
      .map((g) => {
        const taken = Boolean(g.ownerId);
        return `<button class="num-pill" data-pick-num="${g.id}" ${taken ? 'disabled' : ''}>#${pad2(g.num)}</button>`;
      })
      .join('');
  }

  function runSlotMachineAssign() {
    if (isSlotRolling) return;
    syncGiftPool();
    const allPlayers = getAllPlayers();
    const unassignedPlayers = allPlayers.filter((p) => !getPlayerGift(p.id));
    const freeGifts = state.gifts.filter((g) => !g.ownerId);

    if (unassignedPlayers.length === 0) {
      showToast('✅ 全體同仁皆已完成配號！');
      return;
    }

    isSlotRolling = true;
    renderAssign();
    const total = state.gifts.length;

    const rollInterval = setInterval(() => {
      playSound('tick');
      unassignedPlayers.forEach((p) => {
        const el = document.getElementById(`reel_${p.id}`);
        if (el) el.textContent = `#${pad2(Math.floor(Math.random() * total) + 1)}`;
      });
    }, 75);

    setTimeout(() => {
      clearInterval(rollInterval);
      pushHistory();
      const shuffledGifts = shuffle(freeGifts);
      unassignedPlayers.forEach((p, idx) => {
        if (shuffledGifts[idx]) shuffledGifts[idx].ownerId = p.id;
      });
      isSlotRolling = false;
      selectedAssignPlayerId = null;
      playSound('reveal');
      addLog(`🎰 惡魔拉霸配號完成！全部 ${allPlayers.length} 位同仁（含外點）已鎖定初始禮物編號！`, 'lock');
      saveState();
      renderAssign();
      showToast('🎰 19 格拉霸配號完成！準備進入 Act 2 強迫交換戰！');
    }, 1650);
  }

  // ---------- Stage 4: Swap & Unbox (Act 2 + Act 3) ----------
  function renderSwap() {
    // 5-round guided bar
    const tracker = document.getElementById('roundTracker');
    tracker.innerHTML =
      GUIDED_ROUNDS.map((r) => {
        const cls = state.swapRoundDone >= r.num ? 'done' : state.swapRoundDone + 1 === r.num ? 'current' : '';
        return `<span class="round-step ${cls}">${state.swapRoundDone >= r.num ? '✓ ' : ''}${r.label}</span>`;
      }).join('') +
      `<span class="round-step ${state.unboxMode ? 'current' : ''}">📦 全場開箱驗貨</span>`;

    document.getElementById('btnToggleUnboxMode').textContent = state.unboxMode
      ? '📦 正在開箱驗貨模式中'
      : '📦 進入全場開箱驗貨模式';
    document.getElementById('unboxModeBanner').classList.toggle('hidden', !state.unboxMode);

    // Off-site automatic self-gift collision detector!
    const collisions = getOffsiteSelfGiftCollisions();
    const alertBanner = document.getElementById('offsiteSelfAlert');
    if (collisions.length > 0) {
      alertBanner.classList.remove('hidden');
      const first = collisions[0];
      alertBanner.innerHTML = `
        <div>
          <strong style="font-size:1.15rem;">🚨 系統自動防自肥警報！</strong>
          <span>偵測到外點同仁 <strong>【${esc(first.player.name)}】</strong> 目前手上剛好停在自己寄來的 <strong>#${pad2(first.gift.num)}</strong>！</span>
        </div>
        <button class="btn btn-gold" data-trigger-rebound="${first.player.id}">🚨 立即啟動外點宿命反彈！</button>
      `;
    } else {
      alertBanner.classList.add('hidden');
    }

    // Board Stats & Filter Pills
    const allPlayers = getAllPlayers();
    const sealedCount = allPlayers.filter((p) => p.locked).length;
    const unboxedCount = state.gifts.filter((g) => g.opened).length;
    document.getElementById('swapBoardStats').textContent =
      `已完成 ${state.swapRoundDone} 回交換 · 🔒 已封印 ${sealedCount}/${MAX_SEALED} · 🎁 已開箱 ${unboxedCount}/${state.gifts.length}`;
    document.getElementById('reboundStatBadge').textContent = `宿命反彈 ${state.totalRebounds} 次`;

    document.querySelectorAll('#stage-swap .pill').forEach((p) => {
      p.classList.toggle('active', p.dataset.sfilter === state.swapFilter);
    });

    // Player Cards Grid
    const filtered = allPlayers.filter((p) => {
      const g = getPlayerGift(p.id);
      if (state.swapFilter === 'onsite') return !p.isOffsite;
      if (state.swapFilter === 'offsite') return p.isOffsite;
      if (state.swapFilter === 'unboxed') return g && g.opened;
      return true;
    });

    const grid = document.getElementById('swapCardsGrid');
    grid.innerHTML = filtered
      .map((p) => {
        const g = getPlayerGift(p.id);
        const justSwapped = state.lastSwappedIds.includes(p.id);
        const cls = [
          'arena-player-card',
          p.isOffsite ? 'offsite-card' : '',
          p.locked ? 'locked-card' : '',
          justSwapped ? 'just-swapped' : ''
        ]
          .filter(Boolean)
          .join(' ');

        return `
          <div class="${cls}">
            <div>
              <div class="card-top-row">
                <span class="player-name-lg">${p.isOffsite ? '🛰️ ' : ''}${esc(p.name)}</span>
                <button class="btn btn-ghost btn-sm" style="padding:2px 6px;" data-edit-card="${p.id}" title="主持微調">✏️</button>
              </div>
              <div class="card-badges-row" style="margin-top:6px;">
                ${p.isOffsite ? '<span class="badge badge-sky">外點</span>' : `<span class="badge badge-emerald">第 ${p.rank} 名</span>`}
                ${p.hasShield ? '<span class="badge badge-gold">🛡️ 護盾</span>' : ''}
                ${p.locked ? '<span class="badge badge-gold">🔒 已封印</span>' : ''}
                ${p.reboundCount > 0 ? `<span class="badge badge-devil">💥 反彈×${p.reboundCount}</span>` : ''}
              </div>
            </div>

            <div class="big-gift-num">
              <div class="num">${g ? `#${pad2(g.num)}` : '--'}</div>
              <div class="gname">${g && g.opened ? `🎁 ${esc(g.name)}` : '<span class="muted small">未拆封盲盒</span>'}</div>
            </div>

            <div class="card-btn-row">
              <button class="btn btn-devil btn-sm" data-trigger-rebound="${p.id}" ${!g ? 'disabled' : ''}>🚨 碰到自己!</button>
              <button class="btn ${state.unboxMode && g && !g.opened ? 'btn-gold' : 'btn-ghost'} btn-sm" data-open-unbox="${p.id}" ${!g ? 'disabled' : ''}>
                ${g && g.opened ? '✏️ 改品名' : '🎁 拆箱登錄'}
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    // Battle Log
    const logEl = document.getElementById('battleLogList');
    logEl.innerHTML = state.logs.length
      ? state.logs
          .map((l) => `<div class="log-entry ${l.type}"><span class="muted">[${l.time}]</span> ${esc(l.text)}</div>`)
          .join('')
      : '<div class="muted small">尚無戰況紀錄</div>';
  }

  // ---------- Forced Swap Wheel Modal ----------
  function openWheelModal() {
    const allPlayers = getAllPlayers();
    if (state.gifts.some((g) => !g.ownerId)) {
      showToast('請先在「③ 命運拉霸配號」完成全員配號！', true);
      return;
    }
    const body = document.getElementById('wheelModalBody');
    body.innerHTML = `
      <div class="wheel-stage">
        <div class="wheel-container">
          <div class="wheel-pointer"></div>
          <div class="wheel-disc" id="mainWheelDisc" style="transform: rotate(${wheelRotationDeg}deg);">
            <div class="wheel-center-hub">😈</div>
          </div>
        </div>

        <div class="wheel-legend">
          ${WHEEL_SLICES.map(
            (s) => `<div class="legend-item"><span class="legend-dot" style="background:${s.color};"></span><span>${s.label}</span></div>`
          ).join('')}
        </div>

        <div id="wheelOutcomeArea" style="width:100%;text-align:center;">
          <button class="btn btn-devil btn-lg" id="btnSpinMainWheel">🎰 轉動惡魔強制交換輪盤！</button>
        </div>
      </div>
    `;
    openModal('modalWheel');

    document.getElementById('btnSpinMainWheel').onclick = () => {
      const btn = document.getElementById('btnSpinMainWheel');
      btn.disabled = true;

      // Pick slice (avoid 'seal' if already at MAX_SEALED)
      const sealedCount = allPlayers.filter((p) => p.locked).length;
      let sliceIdx = Math.floor(Math.random() * WHEEL_SLICES.length);
      if (WHEEL_SLICES[sliceIdx].key === 'seal' && sealedCount >= MAX_SEALED) {
        sliceIdx = Math.floor(Math.random() * (WHEEL_SLICES.length - 1));
      }

      const targetCenter = sliceIdx * 60 + 30;
      const desiredMod = (360 - targetCenter) % 360;
      const currentMod = wheelRotationDeg % 360;
      const delta = ((desiredMod - currentMod + 360) % 360) + 5 * 360;
      wheelRotationDeg += delta;

      const disc = document.getElementById('mainWheelDisc');
      if (disc) disc.style.transform = `rotate(${wheelRotationDeg}deg)`;
      playSound('swap');

      setTimeout(() => {
        playSound('reveal');
        prepareWheelResolution(WHEEL_SLICES[sliceIdx]);
      }, 3450);
    };
  }

  function prepareWheelResolution(slice) {
    const unlocked = getAllPlayers().filter((p) => !p.locked && getPlayerGift(p.id));
    const outcomeEl = document.getElementById('wheelOutcomeArea');

    if (slice.key === 'seal') {
      if (unlocked.length === 0) {
        outcomeEl.innerHTML = `<div class="swap-result-box"><h3>🔒 全場皆已封印！</h3></div>`;
        return;
      }
      const lucky = unlocked[Math.floor(Math.random() * unlocked.length)];
      pushHistory();
      getPlayerRef(lucky.id).locked = true;
      state.swapRoundDone += 1;
      const g = getPlayerGift(lucky.id);
      playSound('lock');
      addLog(`🔒 輪盤天選永久封印！【${lucky.name}】手上的 #${pad2(g.num)} 永久鎖死，免疫後續大風吹！`, 'lock');
      saveState();
      renderSwap();
      outcomeEl.innerHTML = `
        <div class="swap-result-box" style="border-color:var(--emerald);">
          <h2 style="color:#6ee7b7;">🔒 天選永久封印！</h2>
          <p style="font-size:1.25rem;margin:10px 0;">恭喜 <strong>【${esc(lucky.name)}】</strong> 手上的 <strong>#${pad2(g.num)}</strong> 永久封印鎖死！</p>
          <button class="btn btn-gold" data-close="modalWheel">太爽啦！關閉返回</button>
        </div>
      `;
      outcomeEl.querySelector('[data-close]').onclick = () => closeModal('modalWheel');
      return;
    }

    // Determine candidate participants for swap
    let candidates = [];
    if (slice.key === 'all_right') {
      candidates = unlocked.map((p) => p.id);
    } else if (slice.key === 'odd_even') {
      const odds = shuffle(unlocked.filter((p) => getPlayerGift(p.id).num % 2 === 1));
      const evens = shuffle(unlocked.filter((p) => getPlayerGift(p.id).num % 2 === 0));
      const pairs = Math.min(odds.length, evens.length);
      for (let i = 0; i < pairs; i++) {
        candidates.push(odds[i].id, evens[i].id);
      }
    } else if (slice.key === 'triple') {
      candidates = shuffle(unlocked).slice(0, Math.min(3, unlocked.length)).map((p) => p.id);
    } else if (slice.key === 'duo') {
      candidates = shuffle(unlocked).slice(0, Math.min(2, unlocked.length)).map((p) => p.id);
    } else if (slice.key === 'offsite_raid') {
      const offUn = shuffle(unlocked.filter((p) => p.isOffsite));
      const onUn = shuffle(unlocked.filter((p) => !p.isOffsite));
      if (offUn.length > 0 && onUn.length > 0) {
        candidates = [offUn[0].id, onUn[0].id];
      } else {
        candidates = shuffle(unlocked).slice(0, Math.min(2, unlocked.length)).map((p) => p.id);
      }
    }

    if (candidates.length < 2) {
      outcomeEl.innerHTML = `<div class="swap-result-box"><h3>目前未封印人數不足 2 人，安全過關！</h3></div>`;
      return;
    }

    // Check Shield Interception!
    const shielded = candidates.map(getPlayerInfo).filter((p) => p && p.hasShield);
    if (shielded.length > 0) {
      renderShieldPrompt(outcomeEl, slice, candidates, shielded, (finalIds, usedShieldIds) => {
        executeWheelSwap(outcomeEl, slice, finalIds, usedShieldIds);
      });
    } else {
      executeWheelSwap(outcomeEl, slice, candidates, []);
    }
  }

  function renderShieldPrompt(container, slice, candidateIds, shieldedPlayers, onConfirm) {
    const namesPreview = candidateIds.map((id) => getPlayerInfo(id)?.name).join('、');
    container.innerHTML = `
      <div class="shield-prompt-box">
        <h3 style="color:#6ee7b7;margin-bottom:6px;">${slice.label} ➔ 🛡️ 護盾攔截觸發！</h3>
        <p class="small" style="margin-bottom:10px;">本次被點名交換：${esc(namesPreview)}</p>
        <p style="margin-bottom:12px;">下列持有 <strong>🛡️ 神聖護盾</strong> 的同仁，請問要不要消耗護盾抵擋本次大風吹？</p>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
          ${shieldedPlayers
            .map(
              (p) => `
            <label class="toggle-label" style="background:rgba(0,0,0,0.35);padding:10px 14px;border-radius:10px;justify-content:space-between;">
              <span>🛡️ <strong>${esc(p.name)}</strong>（目前持有 #${pad2(getPlayerGift(p.id).num)}）</span>
              <span><input type="checkbox" class="chk-use-shield" value="${p.id}" checked /> 消耗護盾抵擋！</span>
            </label>`
            )
            .join('')}
        </div>
        <button class="btn btn-gold btn-lg" id="btnConfirmShields">⚡ 確認護盾決定並執行交換！</button>
      </div>
    `;
    document.getElementById('btnConfirmShields').onclick = () => {
      const usedIds = [...container.querySelectorAll('.chk-use-shield:checked')].map((el) => el.value);
      const remaining = candidateIds.filter((id) => !usedIds.includes(id));
      onConfirm(remaining, usedIds);
    };
  }

  function executeWheelSwap(container, slice, finalIds, usedShieldIds) {
    pushHistory();
    usedShieldIds.forEach((id) => {
      const ref = getPlayerRef(id);
      if (ref) {
        ref.hasShield = false;
        addLog(`🛡️ 【${ref.name}】消耗神聖護盾，成功擋掉「${slice.label}」！`, 'lock');
      }
    });

    state.swapRoundDone += 1;

    if (finalIds.length < 2) {
      saveState();
      renderSwap();
      container.innerHTML = `
        <div class="swap-result-box" style="border-color:var(--emerald);">
          <h2>🛡️ 神聖護盾瓦解了這次大風吹！</h2>
          <p class="muted" style="margin:10px 0;">剩餘可交換人數不足 2 人，全場安全過關！</p>
          <button class="btn btn-gold" data-close="modalWheel">關閉返回戰場</button>
        </div>
      `;
      container.querySelector('[data-close]').onclick = () => closeModal('modalWheel');
      return;
    }

    let changes = [];
    if (slice.key === 'odd_even') {
      // Pairwise swap
      for (let i = 0; i + 1 < finalIds.length; i += 2) {
        changes.push(...swapTwoPlayers(finalIds[i], finalIds[i + 1]));
      }
    } else if (slice.key === 'duo' || slice.key === 'offsite_raid') {
      changes = swapTwoPlayers(finalIds[0], finalIds[1]);
    } else {
      changes = rotatePlayersClockwise(finalIds);
    }

    playSound('swap');
    const summaryTxt = changes.map((c) => `${c.playerName}(#${pad2(c.oldNum)}➔#${pad2(c.newNum)})`).join('、');
    addLog(`${slice.label}：${summaryTxt}`, 'swap');
    saveState();
    renderSwap();

    container.innerHTML = `
      <div class="swap-result-box">
        <h2 style="color:#fcd34d;">${slice.label} · 強制交換完成！</h2>
        <div class="swap-arrow-list">
          ${changes
            .map(
              (c) => `<div class="swap-arrow-pill">${esc(c.playerName)}：<span class="muted">#${pad2(c.oldNum)}</span> ➔ <span class="gold-text">#${pad2(c.newNum)}</span></div>`
            )
            .join('')}
        </div>
        <button class="btn btn-gold btn-lg" style="margin-top:16px;" data-close="modalWheel">✅ 確認返回大螢幕戰場</button>
      </div>
    `;
    container.querySelector('[data-close]').onclick = () => closeModal('modalWheel');
  }

  // ---------- Survival Mini-Quiz Modal (Wrong Camp Shuffle) ----------
  function openMiniQuizModal() {
    if (state.gifts.some((g) => !g.ownerId)) {
      showToast('請先在「③ 命運拉霸配號」完成全員配號！', true);
      return;
    }
    const bank = window.DEVILS_QUIZ_BANK || [];
    let unused = bank.filter((q) => !state.usedQuizIds.includes(q.id));
    if (unused.length === 0) unused = bank;
    const q = unused[Math.floor(Math.random() * unused.length)];
    state.usedQuizIds = [...new Set([...state.usedQuizIds, q.id])];
    saveState();

    let revealed = false;
    let correctIds = [];
    let includeOffsite = true;

    const renderMini = () => {
      const body = document.getElementById('miniQuizBody');
      const ansIdx = revealed ? window.decodeQuizAnswer(q.code) : -1;
      const letters = ['A', 'B', 'C', 'D'];

      body.innerHTML = `
        <div class="quiz-header-row">
          <span class="badge badge-devil">⚔️ 生存加賽題 · 答錯陣營強制大洗牌！</span>
          <div style="display:flex;gap:8px;">
            ${!revealed ? `<button class="btn btn-ghost btn-sm" id="btnMiniTimer">⏱️ 10 秒倒數</button>` : ''}
            ${!revealed ? `<button class="btn btn-gold" id="btnMiniReveal">✨ 揭曉答案</button>` : ''}
          </div>
        </div>
        <div class="timer-track"><div class="timer-fill" id="miniTimerFill"></div></div>
        <div class="quiz-question-text" style="font-size:1.4rem;">${esc(q.q)}</div>
        <div class="quiz-options-grid">
          ${q.opts
            .map((opt, idx) => {
              let cls = `quiz-opt-card opt-${idx}`;
              if (revealed) cls += idx === ansIdx ? ' correct' : ' wrong-dim';
              return `<div class="${cls}"><span class="opt-letter">${letters[idx]}</span><span>${esc(opt)}</span></div>`;
            })
            .join('')}
        </div>
        ${
          revealed
            ? `
          <div class="quiz-explain-box">💡 ${esc(q.explain)}</div>
          <div style="margin-bottom:10px;">
            <strong>🟢 請點選本題「答對免疫」的現場同事（未勾選者將進入答錯洗牌區！）：</strong>
            <div class="score-chips-grid">
              ${state.onsitePlayers
                .map((p) => {
                  const sel = correctIds.includes(p.id);
                  return `<button class="score-chip ${sel ? 'selected' : ''}" data-mini-chip="${p.id}">${sel ? '✓ 免疫 ' : ''}${esc(p.name)}</button>`;
                })
                .join('')}
            </div>
            <label class="toggle-label" style="margin-bottom:12px;">
              <input type="checkbox" id="chkMiniOffsite" ${includeOffsite ? 'checked' : ''} />
              <span>🛰️ 外點同仁也隨機抽一半一起加入本輪大洗牌（增加驚喜度！）</span>
            </label>
          </div>
          <div id="miniOutcomeArea" style="text-align:right;">
            <button class="btn btn-devil btn-lg" id="btnExecMiniShuffle">🌪️ 答錯陣營強制大洗牌！</button>
          </div>
        `
            : `<p class="muted small">👉 現場全員倒數同時比手勢 1/2/3/4！答對的人安全免疫，答錯的人將被電腦強制互相大風吹！</p>`
        }
      `;

      const tBtn = document.getElementById('btnMiniTimer');
      if (tBtn) tBtn.onclick = () => runCountdownBar('miniTimerFill', 10, (id) => (miniTimerId = id));

      const rBtn = document.getElementById('btnMiniReveal');
      if (rBtn) {
        rBtn.onclick = () => {
          clearTimers();
          revealed = true;
          playSound('reveal');
          renderMini();
        };
      }

      body.querySelectorAll('[data-mini-chip]').forEach((chip) => {
        chip.onclick = () => {
          const pid = chip.dataset.miniChip;
          if (correctIds.includes(pid)) correctIds = correctIds.filter((x) => x !== pid);
          else correctIds.push(pid);
          renderMini();
        };
      });

      const offChk = document.getElementById('chkMiniOffsite');
      if (offChk) offChk.onchange = (e) => (includeOffsite = e.target.checked);

      const execBtn = document.getElementById('btnExecMiniShuffle');
      if (execBtn) {
        execBtn.onclick = () => {
          let wrongPool = state.onsitePlayers
            .filter((p) => !correctIds.includes(p.id) && !p.locked)
            .map((p) => p.id);

          if (includeOffsite && state.offsitePlayers.length > 0) {
            const offUn = shuffle(state.offsitePlayers.filter((p) => !p.locked));
            const pickCnt = Math.max(1, Math.ceil(offUn.length / 2));
            wrongPool.push(...offUn.slice(0, pickCnt).map((p) => p.id));
          }

          const outArea = document.getElementById('miniOutcomeArea');
          if (wrongPool.length === 0) {
            pushHistory();
            state.swapRoundDone += 1;
            saveState();
            renderSwap();
            outArea.innerHTML = `<div class="swap-result-box" style="border-color:var(--emerald);"><h3>🎉 全員答對（或皆已封印）！本輪無人洗牌！</h3></div>`;
            return;
          }
          if (wrongPool.length === 1) {
            // Only 1 person got it wrong -> pull 1 random unlocked colleague or safe pass
            const others = shuffle(getAllPlayers().filter((p) => !p.locked && p.id !== wrongPool[0]));
            if (others.length > 0) wrongPool.push(others[0].id);
          }

          const shielded = wrongPool.map(getPlayerInfo).filter((p) => p && p.hasShield);
          const doShuffle = (finalIds, usedShieldIds) => {
            pushHistory();
            usedShieldIds.forEach((id) => {
              const ref = getPlayerRef(id);
              if (ref) {
                ref.hasShield = false;
                addLog(`🛡️ 【${ref.name}】消耗護盾免疫「生存加賽答錯洗牌」！`, 'lock');
              }
            });
            state.swapRoundDone += 1;
            if (finalIds.length < 2) {
              saveState();
              renderSwap();
              outArea.innerHTML = `<div class="swap-result-box"><h3>🛡️ 護盾擋下後剩不到 2 人，安全過關！</h3></div>`;
              return;
            }
            const changes = derangePlayersGifts(finalIds);
            playSound('swap');
            addLog(
              `⚔️ 生存加賽答錯大洗牌（共 ${changes.length} 人錯排互換）：${changes
                .map((c) => `${c.playerName}(#${pad2(c.oldNum)}➔#${pad2(c.newNum)})`)
                .join('、')}`,
              'swap'
            );
            saveState();
            renderSwap();
            outArea.innerHTML = `
              <div class="swap-result-box">
                <h2 style="color:#fcd34d;">🌪️ 答錯陣營強制大洗牌完成！（保證全員換新號）</h2>
                <div class="swap-arrow-list">
                  ${changes
                    .map(
                      (c) => `<div class="swap-arrow-pill">${esc(c.playerName)}：<span class="muted">#${pad2(c.oldNum)}</span> ➔ <span class="gold-text">#${pad2(c.newNum)}</span></div>`
                    )
                    .join('')}
                </div>
                <button class="btn btn-gold btn-lg" style="margin-top:14px;" data-close="modalMiniQuiz">✅ 關閉返回戰場</button>
              </div>
            `;
            outArea.querySelector('[data-close]').onclick = () => closeModal('modalMiniQuiz');
          };

          if (shielded.length > 0) {
            renderShieldPrompt(outArea, { label: '⚔️ 生存加賽答錯大洗牌' }, wrongPool, shielded, doShuffle);
          } else {
            doShuffle(wrongPool, []);
          }
        };
      }
    };

    openModal('modalMiniQuiz');
    renderMini();
  }

  // ---------- Self-Gift Rebound Modal (Second Swap Mechanism!) ----------
  function openReboundModal(victimId) {
    const victim = getPlayerInfo(victimId);
    const victimGift = getPlayerGift(victimId);
    if (!victim || !victimGift) return;

    playSound('alarm');
    const isDouble = state.totalRebounds >= 1;
    document.getElementById('reboundModalTitle').textContent = isDouble
      ? `🔥 DOUBLE 宿命暴擊！🚨 【${victim.name}】竟碰到自己送的 #${pad2(victimGift.num)}！`
      : `🚨 宿命反彈警報！【${victim.name}】碰到自己送的 #${pad2(victimGift.num)}！`;

    const body = document.getElementById('reboundModalBody');
    body.innerHTML = `
      <div class="wheel-stage">
        <p style="font-size:1.08rem;text-align:center;">
          系統偵測到宿命迴圈！請轉動 <strong>「💥 宿命反彈三選一小輪盤」</strong>，或直接由主持人指定一種第二交換機制解套！
        </p>

        <div class="wheel-container" style="width:260px;height:260px;">
          <div class="wheel-pointer"></div>
          <div class="wheel-disc rebound-disc" id="reboundWheelDisc" style="transform: rotate(${reboundRotationDeg}deg);">
            <div class="wheel-center-hub">🚨</div>
          </div>
        </div>

        <div class="wheel-legend">
          ${REBOUND_SLICES.map(
            (s) => `<div class="legend-item"><span class="legend-dot" style="background:${s.color};"></span><span>${s.label}</span></div>`
          ).join('')}
        </div>

        <div id="reboundActionArea" style="width:100%;text-align:center;">
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-bottom:10px;">
            <button class="btn btn-devil btn-lg" id="btnSpinRebound">🎰 轉動宿命反彈三選一小輪盤！</button>
          </div>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
            <span class="muted small" style="align-self:center;">或主持人直接指定：</span>
            <button class="btn btn-ghost btn-sm" data-direct-rebound="scapegoat">💥 天意替死鬼</button>
            <button class="btn btn-ghost btn-sm" data-direct-rebound="blackhole">🌪️ 三人黑洞錯排</button>
            <button class="btn btn-ghost btn-sm" data-direct-rebound="rps">✊ 現場猜拳抓交替</button>
          </div>
        </div>
      </div>
    `;

    openModal('modalRebound');

    const runMech = (key) => executeReboundMechanism(victimId, key);

    document.getElementById('btnSpinRebound').onclick = () => {
      document.getElementById('btnSpinRebound').disabled = true;
      const sliceIdx = Math.floor(Math.random() * REBOUND_SLICES.length);
      const targetCenter = sliceIdx * 120 + 60;
      const desiredMod = (360 - targetCenter) % 360;
      const currentMod = reboundRotationDeg % 360;
      const delta = ((desiredMod - currentMod + 360) % 360) + 4 * 360;
      reboundRotationDeg += delta;
      const disc = document.getElementById('reboundWheelDisc');
      if (disc) disc.style.transform = `rotate(${reboundRotationDeg}deg)`;
      playSound('swap');
      setTimeout(() => {
        playSound('alarm');
        runMech(REBOUND_SLICES[sliceIdx].key);
      }, 3450);
    };

    body.querySelectorAll('[data-direct-rebound]').forEach((btn) => {
      btn.onclick = () => runMech(btn.dataset.directRebound);
    });
  }

  function getEligibleReboundPartners(victimId, preferOnsiteOnly = false) {
    const victimGift = getPlayerGift(victimId);
    const allOthers = getAllPlayers().filter((p) => p.id !== victimId && getPlayerGift(p.id));

    // Avoid swapping victim's gift to an off-site player whose marked selfGiftNum equals victimGift.num
    const safeFilter = (p) => {
      if (p.isOffsite && p.selfGiftNum && victimGift && Number(p.selfGiftNum) === victimGift.num) {
        return false;
      }
      return true;
    };

    // Tier 1: Unlocked (and onsite if requested)
    let pool = allOthers.filter((p) => !p.locked && safeFilter(p) && (!preferOnsiteOnly || !p.isOffsite));
    // Tier 2: Supreme priority deadlock-free fallback (break lock if everyone is locked!)
    if (pool.length === 0) {
      pool = allOthers.filter((p) => safeFilter(p) && (!preferOnsiteOnly || !p.isOffsite));
    }
    if (pool.length === 0) {
      pool = allOthers;
    }
    return shuffle(pool);
  }

  function executeReboundMechanism(victimId, mechKey) {
    const victim = getPlayerInfo(victimId);
    const area = document.getElementById('reboundActionArea');

    if (mechKey === 'rps') {
      const candidates = getEligibleReboundPartners(victimId, true).slice(0, 2);
      if (candidates.length === 0) {
        executeReboundMechanism(victimId, 'scapegoat');
        return;
      }
      area.innerHTML = `
        <div class="swap-result-box" style="border-color:var(--crimson);">
          <h2 style="color:#fda4af;">✊ 現場猜拳抓交替！</h2>
          <p style="margin:8px 0;">請下列候選同事上台與苦主 <strong>【${esc(victim.name)}】</strong> 剪刀石頭布，點擊<strong>「猜拳輸家」</strong>立刻強制互換！</p>
          <div class="rps-candidates">
            ${candidates
              .map((c) => {
                const cg = getPlayerGift(c.id);
                return `
                  <button class="btn btn-devil btn-lg" style="flex-direction:column;padding:16px;" data-rps-loser="${c.id}">
                    <span style="font-size:1.2rem;">😭 ${esc(c.name)} 輸了！</span>
                    <span class="small" style="opacity:0.9;">目前持有 #${pad2(cg.num)}（點此強制互換）</span>
                  </button>`;
              })
              .join('')}
          </div>
        </div>
      `;
      area.querySelectorAll('[data-rps-loser]').forEach((btn) => {
        btn.onclick = () => {
          const loserId = btn.dataset.rpsLoser;
          pushHistory();
          const changes = swapTwoPlayers(victimId, loserId);
          getPlayerRef(victimId).reboundCount += 1;
          state.totalRebounds += 1;
          playSound('swap');
          addLog(
            `🚨 宿命反彈【猜拳抓交替】：${changes.map((c) => `${c.playerName}(#${pad2(c.oldNum)}➔#${pad2(c.newNum)})`).join('、')}`,
            'rebound'
          );
          saveState();
          renderSwap();
          showReboundResult(area, '✊ 猜拳抓交替完成！', changes);
        };
      });
      return;
    }

    if (mechKey === 'blackhole') {
      const partners = getEligibleReboundPartners(victimId, false).slice(0, 2);
      if (partners.length < 2) {
        executeReboundMechanism(victimId, 'scapegoat');
        return;
      }
      pushHistory();
      const group = [victimId, partners[0].id, partners[1].id];
      const changes = derangePlayersGifts(group);
      getPlayerRef(victimId).reboundCount += 1;
      state.totalRebounds += 1;
      playSound('swap');
      addLog(
        `🚨 宿命反彈【三人命運黑洞錯排】：${changes.map((c) => `${c.playerName}(#${pad2(c.oldNum)}➔#${pad2(c.newNum)})`).join('、')}`,
        'rebound'
      );
      saveState();
      renderSwap();
      showReboundResult(area, '🌪️ 三人命運黑洞錯排完成！（數學保證全員換新號）', changes);
      return;
    }

    // Default: scapegoat
    const partners = getEligibleReboundPartners(victimId, false);
    if (partners.length === 0) return;
    pushHistory();
    const changes = swapTwoPlayers(victimId, partners[0].id);
    getPlayerRef(victimId).reboundCount += 1;
    state.totalRebounds += 1;
    playSound('swap');
    addLog(
      `🚨 宿命反彈【天意替死鬼】：${changes.map((c) => `${c.playerName}(#${pad2(c.oldNum)}➔#${pad2(c.newNum)})`).join('、')}`,
      'rebound'
    );
    saveState();
    renderSwap();
    showReboundResult(area, '💥 天意替死鬼強制互換完成！', changes);
  }

  function showReboundResult(container, title, changes) {
    container.innerHTML = `
      <div class="swap-result-box" style="border-color:var(--crimson);">
        <h2 style="color:#fda4af;">${title}</h2>
        <div class="swap-arrow-list">
          ${changes
            .map(
              (c) => `<div class="swap-arrow-pill">${esc(c.playerName)}：<span class="muted">#${pad2(c.oldNum)}</span> ➔ <span class="gold-text">#${pad2(c.newNum)}</span></div>`
            )
            .join('')}
        </div>
        <p class="muted small" style="margin-top:10px;">💡 如果替死鬼換完後竟然又碰到自己送的禮物，回到戰場再按一次「🚨 碰到自己!」即可觸發 DOUBLE 宿命暴擊！</p>
        <button class="btn btn-gold btn-lg" style="margin-top:14px;" data-close="modalRebound">✅ 確認返回戰場</button>
      </div>
    `;
    container.querySelector('[data-close]').onclick = () => closeModal('modalRebound');
  }

  // ---------- Unbox & Host Edit Modals ----------
  function openUnboxModal(playerId) {
    const p = getPlayerInfo(playerId);
    const g = getPlayerGift(playerId);
    if (!p || !g) return;

    document.getElementById('unboxModalTitle').textContent = `🎁 開箱驗貨登錄：${p.name}（#${pad2(g.num)}）`;
    document.getElementById('unboxModalBody').innerHTML = `
      <form id="unboxForm">
        <div class="form-group">
          <label>拆開後的禮物名稱</label>
          <input type="text" id="inpUnboxName" value="${esc(g.name)}" placeholder="例如：象印保溫杯、無線充電盤、星巴克禮盒..." required />
        </div>
        <div class="form-group">
          <label>送禮人姓名（選填）</label>
          <input type="text" id="inpUnboxDonor" value="${esc(g.donor)}" placeholder="例如：陳雅婷" />
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:16px;">
          <button type="button" class="btn btn-outline-danger btn-sm" id="btnUnboxSelfTrigger">🚨 哎呀！這是我自己送的 ➔ 啟動宿命反彈</button>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-ghost" data-close="modalUnbox">取消</button>
            <button type="submit" class="btn btn-gold">✨ 確認開箱登錄</button>
          </div>
        </div>
      </form>
    `;
    openModal('modalUnbox');
    setTimeout(() => document.getElementById('inpUnboxName')?.focus(), 60);

    document.getElementById('btnUnboxSelfTrigger').onclick = () => {
      closeModal('modalUnbox');
      openReboundModal(playerId);
    };

    document.getElementById('unboxForm').onsubmit = (e) => {
      e.preventDefault();
      pushHistory();
      g.name = document.getElementById('inpUnboxName').value.trim();
      g.donor = document.getElementById('inpUnboxDonor').value.trim();
      g.opened = true;
      playSound('unbox');
      addLog(`🎁 【${p.name}】開箱 #${pad2(g.num)}，獲得「${g.name}」！`, 'info');
      saveState();
      closeModal('modalUnbox');
      renderSwap();
    };
  }

  function openEditCardModal(playerId) {
    const p = getPlayerInfo(playerId);
    const g = getPlayerGift(playerId);
    if (!p) return;

    document.getElementById('editCardTitle').textContent = `✏️ 主持微調：${p.name}`;
    const others = getAllPlayers().filter((x) => x.id !== playerId && getPlayerGift(x.id));
    document.getElementById('editCardBody').innerHTML = `
      <form id="editCardForm">
        <div class="form-group" style="display:flex;gap:16px;flex-wrap:wrap;">
          <label class="toggle-label"><input type="checkbox" id="ecShield" ${p.hasShield ? 'checked' : ''} /> <span>🛡️ 持有神聖護盾</span></label>
          <label class="toggle-label"><input type="checkbox" id="ecLocked" ${p.locked ? 'checked' : ''} /> <span>🔒 永久封印鎖死</span></label>
        </div>
        <div class="form-group">
          <label>緊急手動與另一位同仁互換編號（選填）</label>
          <select id="ecManualSwap" style="width:100%;">
            <option value="">-- 不進行手動互換 --</option>
            ${others.map((o) => `<option value="${o.id}">${esc(o.name)}（目前 #${pad2(getPlayerGift(o.id).num)}）</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
          <button type="button" class="btn btn-ghost" data-close="modalEditCard">取消</button>
          <button type="submit" class="btn btn-primary">💾 儲存微調</button>
        </div>
      </form>
    `;
    openModal('modalEditCard');

    document.getElementById('editCardForm').onsubmit = (e) => {
      e.preventDefault();
      pushHistory();
      const ref = getPlayerRef(playerId);
      ref.hasShield = document.getElementById('ecShield').checked;
      ref.locked = document.getElementById('ecLocked').checked;
      const swapTarget = document.getElementById('ecManualSwap').value;
      if (swapTarget && g) {
        const changes = swapTwoPlayers(playerId, swapTarget);
        addLog(`✏️ 主持手動微調互換：${changes.map((c) => `${c.playerName}(#${pad2(c.oldNum)}➔#${pad2(c.newNum)})`).join('、')}`, 'swap');
      }
      saveState();
      closeModal('modalEditCard');
      renderSwap();
    };
  }

  // ---------- Stage 5: Final Report ----------
  function renderReport() {
    const allPlayers = getAllPlayers();
    const quizChamp = [...state.onsitePlayers].sort((a, b) => b.score - a.score || a.rank - b.rank)[0];
    const swapKing = [...allPlayers].sort((a, b) => (b.swapCount || 0) - (a.swapCount || 0))[0];
    const reboundKing = [...allPlayers].sort((a, b) => (b.reboundCount || 0) - (a.reboundCount || 0))[0];
    const collisions = getOffsiteSelfGiftCollisions();

    document.getElementById('awardsGrid').innerHTML = `
      <div class="award-card">
        <div class="award-title">🧠 估價快問快答冠軍</div>
        <div class="award-winner">${quizChamp ? esc(quizChamp.name) : '-'}</div>
        <div class="muted small">${quizChamp ? `總積分 ${quizChamp.score} 分` : ''}</div>
      </div>
      <div class="award-card">
        <div class="award-title">🌪️ 大風吹轉運王</div>
        <div class="award-winner">${swapKing && swapKing.swapCount > 0 ? esc(swapKing.name) : '全場平靜'}</div>
        <div class="muted small">${swapKing && swapKing.swapCount > 0 ? `共經歷 ${swapKing.swapCount} 次強制換禮` : ''}</div>
      </div>
      <div class="award-card">
        <div class="award-title">🚨 宿命反彈苦主王</div>
        <div class="award-winner">${reboundKing && reboundKing.reboundCount > 0 ? esc(reboundKing.name) : '無人碰到自己禮物！'}</div>
        <div class="muted small">${reboundKing && reboundKing.reboundCount > 0 ? `共觸發 ${reboundKing.reboundCount} 次宿命反彈` : ''}</div>
      </div>
      <div class="award-card">
        <div class="award-title">🛰️ 外點防自肥總檢核</div>
        <div class="award-winner" style="color:${collisions.length === 0 ? '#6ee7b7' : '#fda4af'};">
          ${collisions.length === 0 ? '✅ 100% 過關' : `⚠️ 尚有 ${collisions.length} 筆待反彈`}
        </div>
        <div class="muted small">${collisions.length === 0 ? '所有外點同仁皆未拿回自己寄來的禮物' : '請回 Stage ④ 點擊紅色警報反彈'}</div>
      </div>
    `;

    document.querySelectorAll('#stage-report .pill').forEach((p) => {
      p.classList.toggle('active', p.dataset.rfilter === state.reportFilter);
    });

    const filtered = allPlayers.filter((p) => {
      if (state.reportFilter === 'onsite') return !p.isOffsite;
      if (state.reportFilter === 'offsite') return p.isOffsite;
      return true;
    });

    document.getElementById('reportTableBody').innerHTML = filtered
      .map((p) => {
        const g = getPlayerGift(p.id);
        return `
          <tr>
            <td><strong>${esc(p.name)}</strong></td>
            <td>${p.isOffsite ? '<span class="badge badge-gold">📦 外點待寄送/轉交</span>' : `<span class="badge badge-emerald">🟢 現場領取 (第${p.rank}名)</span>`}</td>
            <td><strong class="gold-text">${g ? `#${pad2(g.num)}` : '-'}</strong></td>
            <td>${g && g.opened ? esc(g.name) : '<span class="muted">（尚未輸入品名）</span>'}</td>
            <td>${p.isOffsite ? '-' : `${p.score} 分`}</td>
            <td>${p.swapCount || 0} 次</td>
            <td>${p.reboundCount || 0} 次</td>
          </tr>`;
      })
      .join('');
  }

  function copySummaryText() {
    const allPlayers = getAllPlayers();
    const lines = [
      '🎄✨【昕恩科技 115年度 聖誕交換禮物活動 · 終局戰報】✨🎄',
      '--------------------------------------------'
    ];
    allPlayers.forEach((p) => {
      const g = getPlayerGift(p.id);
      const tag = p.isOffsite ? '[📦外點]' : `[現場第${p.rank}名]`;
      const gTxt = g ? `#${pad2(g.num)}${g.name ? ` ${g.name}` : ''}` : '未配對';
      lines.push(`${tag} ${p.name} ➔ ${gTxt}`);
    });
    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('📋 已複製終局戰報文字，可直接貼到公司群組！'));
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('📋 已複製終局戰報文字！');
    }
  }

  function exportCsv() {
    const allPlayers = getAllPlayers();
    const rows = [['同仁姓名', '身分/配送', '問答名次', '問答積分', '最終禮物編號', '禮物內容', '送禮人', '大風吹次數', '宿命反彈次數']];
    allPlayers.forEach((p) => {
      const g = getPlayerGift(p.id);
      rows.push([
        p.name,
        p.isOffsite ? '外點待寄送/轉交' : '現場領取',
        p.isOffsite ? '-' : String(p.rank),
        p.isOffsite ? '-' : String(p.score || 0),
        g ? `#${pad2(g.num)}` : '',
        g ? g.name || '' : '',
        g ? g.donor || '' : '',
        String(p.swapCount || 0),
        String(p.reboundCount || 0)
      ]);
    });
    const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `昕恩科技_115年度_聖誕交換禮物總表_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('📥 已下載 Excel CSV 總表！');
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearTimers();
        state.stage = btn.dataset.stage;
        saveState();
        renderAll();
      });
    });

    document.getElementById('btnUndo').addEventListener('click', undo);
    document.getElementById('btnSound').addEventListener('click', (e) => {
      soundEnabled = !soundEnabled;
      e.currentTarget.textContent = soundEnabled ? '🔊 音效：開' : '🔇 音效：關';
    });
    document.getElementById('btnFullscreen').addEventListener('click', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else document.exitFullscreen().catch(() => {});
    });

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });

    // Stage 1: Setup
    document.getElementById('btnLoadDemo').addEventListener('click', loadDemoData);
    document.getElementById('btnExportConfig').addEventListener('click', exportConfigJson);
    document.getElementById('inputImportConfig').addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        importConfigJson(e.target.files[0]);
        e.target.value = '';
      }
    });
    document.getElementById('btnResetBlank').addEventListener('click', () => {
      if (!confirm('確定要清空目前所有名單與遊戲進度嗎？')) return;
      pushHistory();
      state = createDefaultState();
      saveState();
      renderAll();
      showToast('🧹 已清空重設');
    });
    document.getElementById('btnStartQuiz').addEventListener('click', () => {
      if (state.onsitePlayers.length === 0) {
        showToast('請先加入現場同事名單（或點「載入 19 人測試範例」）！', true);
        return;
      }
      state.stage = 'quiz';
      saveState();
      renderAll();
    });

    document.getElementById('btnApplyBulkOnsite').addEventListener('click', () => {
      const names = document
        .getElementById('onsiteBulkInput')
        .value.split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (!names.length) return showToast('請先輸入至少一位同事姓名！', true);
      pushHistory();
      state.onsitePlayers = names.map((name, idx) => ({
        id: uid('on'),
        name,
        score: 0,
        rank: idx + 1,
        hasShield: false,
        locked: false,
        swapCount: 0,
        reboundCount: 0
      }));
      syncGiftPool();
      saveState();
      renderSetup();
      renderHeader();
      showToast(`✅ 已套用 ${names.length} 位現場同事名單！`);
    });

    document.getElementById('btnAddOnsite').addEventListener('click', () => {
      pushHistory();
      const n = state.onsitePlayers.length + 1;
      state.onsitePlayers.push({ id: uid('on'), name: `現場同仁 ${n}`, score: 0, rank: n, hasShield: false, locked: false, swapCount: 0, reboundCount: 0 });
      syncGiftPool();
      saveState();
      renderSetup();
      renderHeader();
    });

    document.getElementById('btnAddOffsite').addEventListener('click', () => {
      pushHistory();
      const n = state.offsitePlayers.length + 1;
      state.offsitePlayers.push({ id: uid('off'), name: `外點同仁 ${n}`, selfGiftNum: 0, hasShield: false, locked: false, swapCount: 0, reboundCount: 0 });
      syncGiftPool();
      saveState();
      renderSetup();
      renderHeader();
    });

    document.getElementById('chkHideOffsiteGift').addEventListener('change', (e) => {
      state.hideOffsiteGiftNum = e.target.checked;
      saveState();
      renderSetup();
    });

    const setupEl = document.getElementById('stage-setup');
    setupEl.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.onsiteName) {
        const p = state.onsitePlayers.find((x) => x.id === t.dataset.onsiteName);
        if (p) { p.name = t.value; saveState(); }
      } else if (t.dataset.offName) {
        const p = state.offsitePlayers.find((x) => x.id === t.dataset.offName);
        if (p) { p.name = t.value; saveState(); }
      }
    });
    setupEl.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.offSelfnum) {
        const p = state.offsitePlayers.find((x) => x.id === t.dataset.offSelfnum);
        if (p) { p.selfGiftNum = parseInt(t.value, 10) || 0; saveState(); }
      }
    });
    setupEl.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.delOnsite) {
        pushHistory();
        state.onsitePlayers = state.onsitePlayers.filter((x) => x.id !== b.dataset.delOnsite);
        syncGiftPool();
        saveState();
        renderSetup();
        renderHeader();
      } else if (b.dataset.delOffsite) {
        pushHistory();
        state.offsitePlayers = state.offsitePlayers.filter((x) => x.id !== b.dataset.delOffsite);
        syncGiftPool();
        saveState();
        renderSetup();
        renderHeader();
      }
    });

    // Stage 2: Quiz
    document.getElementById('btnStartQuizSession').addEventListener('click', startQuizSession);
    document.getElementById('btnSkipQuiz').addEventListener('click', () => finalizeQuizRankings(true));

    document.getElementById('quizStageArea').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.id === 'btnQuizTimer') {
        runCountdownBar('quizTimerFill', 10, (id) => (quizTimerId = id));
      } else if (b.id === 'btnRevealAnswer') {
        clearTimers();
        state.quiz.revealed = true;
        playSound('reveal');
        saveState();
        renderQuiz();
      } else if (b.dataset.quizChip) {
        const pid = b.dataset.quizChip;
        if (state.quiz.selectedCorrectIds.includes(pid)) {
          state.quiz.selectedCorrectIds = state.quiz.selectedCorrectIds.filter((x) => x !== pid);
        } else {
          state.quiz.selectedCorrectIds.push(pid);
        }
        renderQuiz();
      } else if (b.id === 'btnQuizSelectAll') {
        state.quiz.selectedCorrectIds = state.onsitePlayers.map((p) => p.id);
        renderQuiz();
      } else if (b.id === 'btnQuizSelectNone') {
        state.quiz.selectedCorrectIds = [];
        renderQuiz();
      } else if (b.id === 'btnQuizCommitNext') {
        pushHistory();
        state.quiz.selectedCorrectIds.forEach((pid) => {
          const p = state.onsitePlayers.find((x) => x.id === pid);
          if (p) p.score += 100;
        });
        state.quiz.selectedCorrectIds = [];
        state.quiz.revealed = false;
        if (state.quiz.currentIdx + 1 >= state.quiz.questionIds.length) {
          finalizeQuizRankings(false);
        } else {
          state.quiz.currentIdx += 1;
          saveState();
          renderQuiz();
        }
      } else if (b.id === 'btnGoAssignFromQuiz') {
        state.stage = 'assign';
        saveState();
        renderAll();
      }
    });

    // Stage 3: Assign
    document.getElementById('btnRunSlotMachine').addEventListener('click', runSlotMachineAssign);
    document.getElementById('btnResetAssign').addEventListener('click', () => {
      pushHistory();
      state.gifts.forEach((g) => (g.ownerId = null));
      selectedAssignPlayerId = null;
      saveState();
      renderAssign();
      showToast('🔄 已清空配號，可重新拉霸或手動挑選');
    });
    document.getElementById('btnGoSwapStage').addEventListener('click', () => {
      state.stage = 'swap';
      saveState();
      renderAll();
    });

    document.getElementById('stage-assign').addEventListener('click', (e) => {
      const card = e.target.closest('[data-select-assign]');
      if (card && !isSlotRolling) {
        selectedAssignPlayerId = card.dataset.selectAssign;
        renderAssign();
        return;
      }
      const numBtn = e.target.closest('[data-pick-num]');
      if (numBtn && !isSlotRolling) {
        if (!selectedAssignPlayerId) {
          showToast('請先點左側一位同仁，再點要配給他的號碼！', true);
          return;
        }
        pushHistory();
        const prev = getPlayerGift(selectedAssignPlayerId);
        if (prev) prev.ownerId = null;
        const g = state.gifts.find((x) => x.id === numBtn.dataset.pickNum);
        if (g) g.ownerId = selectedAssignPlayerId;
        const p = getPlayerInfo(selectedAssignPlayerId);
        playSound('tick');
        addLog(`🎯 【${p.name}】選定初始禮物編號 #${pad2(g.num)}！`, 'info');
        selectedAssignPlayerId = null;
        saveState();
        renderAssign();
      }
    });

    // Stage 4: Swap & Unbox
    document.getElementById('btnOpenWheel').addEventListener('click', openWheelModal);
    document.getElementById('btnOpenMiniQuiz').addEventListener('click', openMiniQuizModal);
    document.getElementById('btnToggleUnboxMode').addEventListener('click', () => {
      state.unboxMode = !state.unboxMode;
      saveState();
      renderSwap();
      if (state.unboxMode) {
        playSound('reveal');
        showToast('📦 已進入全場開箱驗貨模式！請大家依編號去角落抱回自己的禮物拆開！');
      }
    });
    document.getElementById('btnExitUnboxMode').addEventListener('click', () => {
      state.unboxMode = false;
      saveState();
      renderSwap();
    });
    document.getElementById('btnGoReport').addEventListener('click', () => {
      state.stage = 'report';
      saveState();
      renderAll();
    });

    document.getElementById('stage-swap').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.sfilter) {
        state.swapFilter = b.dataset.sfilter;
        renderSwap();
      } else if (b.dataset.triggerRebound) {
        openReboundModal(b.dataset.triggerRebound);
      } else if (b.dataset.openUnbox) {
        openUnboxModal(b.dataset.openUnbox);
      } else if (b.dataset.editCard) {
        openEditCardModal(b.dataset.editCard);
      }
    });

    // Stage 5: Report
    document.getElementById('btnCopySummary').addEventListener('click', copySummaryText);
    document.getElementById('btnExportCsv').addEventListener('click', exportCsv);
    document.getElementById('stage-report').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b && b.dataset.rfilter) {
        state.reportFilter = b.dataset.rfilter;
        renderReport();
      }
    });
  }

  // ---------- Boot ----------
  loadStorage();
  syncGiftPool();
  bindEvents();
  updateUndoBtn();
  renderAll();
})();
