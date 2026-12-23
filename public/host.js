(() => {
  'use strict';

  const STAGE_LABELS = {
    lobby: '🎄 派對大廳',
    curse: 'PHASE 01 · SOCIAL ENGINEERING · 秘密詛咒契約',
    trial_minority: 'PHASE 02 · CONSENSUS VOTE · 全場默契多數決',
    intermission: 'MID-GAME · TELEMETRY · 中場積分排行焦點',
    appraiser: 'PHASE 03 · THREAT INTEL · 黃金估價 × 聖誕快問快答',
    drawing: 'PHASE 04 · SOUL PAINTER · 靈魂畫師大賽',
    fate: 'PHASE 05 · ZERO-DAY TWIST · 命運翻牌 × 積分逆轉',
    top5_pick: 'PHASE 06 · PRIVILEGED ACCESS · 階梯式盲盒挑禮',
    unbox: 'PHASE 07 · MASTER KEY DECRYPT · 總揭曉與開箱',
    report: 'FINAL · INTEGRITY AUDIT · 終局總結戰報'
  };

  const DRAWER_STAGES = [
    ['lobby', '大廳'],
    ['curse', '01詛咒'],
    ['trial_minority', '02 默契多數決'],
    ['intermission', '中場榜'],
    ['appraiser', '03估價問答'],
    ['drawing', '04靈魂畫師'],
    ['fate', '05命運轉盤'],
    ['top5_pick', '06盲盒配對'],
    ['unbox', '07開箱揭曉'],
    ['report', '終局戰報']
  ];

  let state = null;
  let netInfo = { port: 3000, ips: [], defaultIp: 'localhost' };
  let selectedIp = 'localhost';
  let serverOffsetMs = 0;

  let drawerOpen = false;
  let lastStageKey = '';
  let lastDrawerKey = '';
  let lastMiniQrKey = '';
  let qrZoomOpen = false;
  let lastDeltaTs = 0;
  let lastPickEventTs = 0;
  let lastRemainingCascadeKey = '';
  let lastTimerKey = '';
  let lastTimerSec = -1;

  // Persistent Wheel Overlay State (immune to SSE re-renders!)
  let wheelMode = null; // null | 'fate' | 'tie'
  let wheelSpinning = false;
  let wheelCtrl = null;
  let wheelCurrentSlices = [];
  let wheelHitIdx = -1;
  let wheelTieResultText = '';

  // Custom Non-Blocking Confirm State
  let confirmCallback = null;

  // Persistent Artwork Lightbox State (Mounted on document.body — SSE-Immune!)
  let lightboxOpen = false;
  let lightboxItems = [];
  let lightboxIdx = 0;
  let lightboxPrompt = '';
  let lastDrawingResultKey = '';

  // ---------- Helpers ----------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pad2(n) {
    return String(Math.max(0, Number(n) || 0)).padStart(2, '0');
  }

  function playSfx(type) {
    if (window.SFX && typeof window.SFX.play === 'function') {
      window.SFX.play(type);
    }
  }

  function fireConfetti(count = 100) {
    if (window.FX && typeof window.FX.confetti === 'function') {
      window.FX.confetti(count);
    }
  }

  const DEFAULT_WEIGHT_OPTIONS = [
    { id: 'light', label: '🪶 輕巧隨身', desc: '手掌／口袋大小' },
    { id: 'medium', label: '📦 中等紮實', desc: '書本／禮盒手感' },
    { id: 'heavy', label: '🏋️ 沉甸甸有份量', desc: '拿起來很有感' },
    { id: 'soft', label: '🧸 軟綿綿好捏', desc: '織品／療癒觸感' },
    { id: 'tall', label: '📏 細長造型', desc: '杯瓶／條狀包裝' }
  ];

  const DEFAULT_SCENE_OPTIONS = [
    { id: 'office', label: '💻 上班救星', desc: '辦公桌／電腦旁' },
    { id: 'home', label: '🏠 居家耍廢', desc: '下班放鬆／睡前' },
    { id: 'foodie', label: '☕ 吃貨享受', desc: '飲品／零食／美食' },
    { id: 'travel', label: '✈️ 外出通勤', desc: '隨身／車上／旅行' },
    { id: 'warm', label: '❄️ 冬季保暖', desc: '寒流／冷氣房必備' },
    { id: 'vibe', label: '✨ 儀式感生活', desc: '香氛／擺設／質感' }
  ];

  function getWeightOptions() {
    return (state && Array.isArray(state.giftWeightOptions) && state.giftWeightOptions.length)
      ? state.giftWeightOptions
      : DEFAULT_WEIGHT_OPTIONS;
  }

  function getSceneOptions() {
    return (state && Array.isArray(state.giftSceneOptions) && state.giftSceneOptions.length)
      ? state.giftSceneOptions
      : DEFAULT_SCENE_OPTIONS;
  }

  function dossierTagsHtml(item, compact = false) {
    if (!item) return '';
    const weight = item.weight || item.giftWeight || '';
    const scene = item.scene || item.giftScene || '';
    if (!weight && !scene) return '';
    return `
      <div class="dossier-tags ${compact ? 'is-compact' : ''}">
        ${weight ? `<span class="dossier-pill-weight">${esc(weight)}</span>` : ''}
        ${scene ? `<span class="dossier-pill-scene">${esc(scene)}</span>` : ''}
      </div>`;
  }

  function dossierQuoteHtml(hint, fallback = '神祕包裝，等有緣人揭曉！', compact = false) {
    const text = (hint || '').trim() || fallback;
    if (!text) return '';
    return `<div class="dossier-quote ${compact ? 'is-compact' : ''}">「${esc(text)}」</div>`;
  }

  function giftImg(num) {
    if (window.FX && typeof window.FX.giftBoxImg === 'function') {
      return window.FX.giftBoxImg(num);
    }
    const styles = ['red', 'pine', 'gold', 'navy', 'striped'];
    return `/assets/gift-box-${styles[(Math.max(1, Number(num) || 1) - 1) % 5]}.png`;
  }

  function toast(msg) {
    const stack = document.getElementById('toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3400);
  }

  let lastPrimaryActTs = 0;
  const PRIMARY_TRANSITION_RE = /^(setStage|reveal|next|start|finalize|assignRemainingRandom|settleCursesAndRank)/;

  async function hostAct(payload) {
    const actName = String(payload?.action || '');
    if (PRIMARY_TRANSITION_RE.test(actName)) {
      const now = Date.now();
      if (now - lastPrimaryActTs < 450) {
        return { ok: false, debounced: true };
      }
      lastPrimaryActTs = now;
    }
    playSfx('click');
    try {
      const res = await fetch('/api/host/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const d = await res.json();
      if (!d.ok && d.error) toast('⚠️ ' + d.error);
      return d;
    } catch (err) {
      toast('⚠️ 網路連線異常：' + err.message);
      return { ok: false, error: err.message };
    }
  }

  function hasBots() {
    return Boolean(state && (state.players || []).some((p) => p.isBot));
  }

  function allDoneCueHtml(isDone, text = '✅ 全員完成！可立即開票') {
    return `<span class="all-done-pill ${isDone ? '' : 'hidden'}" data-live="all-done-cue">${esc(text)}</span>`;
  }

  async function copyReportText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {
        // Fallback below for non-HTTPS LAN IPs
      }
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  function avatarHtml(p, size = 38) {
    if (p && p.avatarType === 'photo' && p.avatarData) {
      return `<span class="avatar-circle" style="width:${size}px;height:${size}px;"><img src="${esc(p.avatarData)}" alt=""/></span>`;
    }
    const emo = (p && p.avatarData) || (p && p.isOffsite ? '🛰️' : '🎅');
    return `<span class="avatar-circle" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.52)}px;">${esc(emo)}</span>`;
  }

  function getOnsite() {
    return state ? state.players.filter((p) => !p.isOffsite) : [];
  }

  function getOffsite() {
    return state ? state.players.filter((p) => p.isOffsite) : [];
  }

  function countdownHtml(label = '倒數計時') {
    const r = 20;
    const circ = (2 * Math.PI * r).toFixed(2);
    return `
      <div class="countdown-wrap" data-countdown-wrap="1" data-circ="${circ}">
        <div class="countdown-ring">
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <circle class="ring-bg" cx="24" cy="24" r="${r}"></circle>
            <circle class="ring-fg" cx="24" cy="24" r="${r}" stroke-dasharray="${circ}" stroke-dashoffset="0"></circle>
          </svg>
          <span class="countdown-secs" data-countdown-secs="1">--</span>
        </div>
        <div style="flex:1;min-width:0;">
          <div class="flex-between xs muted" style="margin-bottom:5px;font-weight:800;">
            <span>⏳ ${esc(label)}${state && state.fastTimerMode ? '（⚡ 6秒快轉中）' : ''}</span>
            <span data-countdown-label="1">計時中…</span>
          </div>
          <div class="countdown-bar">
            <div class="countdown-fill" data-countdown-fill="1" style="width:100%;"></div>
          </div>
        </div>
      </div>`;
  }

  function progressChipsHtml(players, doneSet) {
    return players.map((p) => {
      const done = doneSet.has(p.id);
      return `<div class="avatar-chip ${done ? 'is-done' : ''}" data-player-id="${esc(p.id)}">
        ${avatarHtml(p, 30)}
        <span>${esc(p.name)}</span>
        <span class="xs" style="font-weight:900;">${done ? '✓' : '…'}</span>
      </div>`;
    }).join('');
  }

  // ---------- Custom Non-Blocking Confirm Dialog (No window.confirm!) ----------
  function showConfirm(title, message, onConfirm) {
    confirmCallback = onConfirm;
    document.getElementById('confirmTitle').textContent = title || '確認操作';
    document.getElementById('confirmMsg').textContent = message || '';
    document.getElementById('confirmOverlay').classList.remove('hidden');
  }

  function closeConfirm() {
    confirmCallback = null;
    document.getElementById('confirmOverlay').classList.add('hidden');
  }

  // ---------- Live 100ms Ticker (Elapsed Pacing Clock + Countdown Ring/Bar) ----------
  function tickLiveTimers() {
    if (!state) return;

    // 1. Live Elapsed Pacing Clock (⏱️ mm:ss / 45:00)
    const clockEl = document.getElementById('hudClock');
    if (clockEl) {
      const targetMin = state.durationPreset === '30min' ? 30 : 45;
      let elapsedSec = 0;
      if (state.gameStartedAt > 0) {
        const nowServer = Date.now() + serverOffsetMs;
        elapsedSec = Math.max(0, Math.floor((nowServer - state.gameStartedAt) / 1000));
      }
      const mm = pad2(Math.floor(elapsedSec / 60));
      const ss = pad2(elapsedSec % 60);
      clockEl.textContent = `⏱️ ${mm}:${ss} / ${pad2(targetMin)}:00`;
      clockEl.classList.toggle('is-warn', elapsedSec > targetMin * 60);
    }

    // 2. Countdown Ring & Bar
    const wraps = document.querySelectorAll('[data-countdown-wrap]');
    if (!wraps.length) return;

    const endsAt = (state.stage === 'drawing' && state.drawing?.timerEndsAt)
      ? state.drawing.timerEndsAt
      : (state.timerEndsAt || 0);
    const totalMs = (state.stage === 'drawing' && state.drawing?.timerDurationMs)
      ? state.drawing.timerDurationMs
      : (state.timerDurationMs || 20000);
    const info = window.FX
      ? window.FX.formatCountdown(endsAt, serverOffsetMs, totalMs)
      : { secsLeft: 0, pct: 0, urgent: false, active: false };

    wraps.forEach((wrap) => {
      if (!endsAt) {
        wrap.classList.add('hidden');
        return;
      }
      wrap.classList.remove('hidden');
      wrap.classList.toggle('is-urgent', info.urgent);

      const fill = wrap.querySelector('[data-countdown-fill]');
      if (fill) {
        fill.style.width = `${info.pct.toFixed(1)}%`;
        fill.classList.toggle('is-urgent', info.urgent);
      }

      const secsEl = wrap.querySelector('[data-countdown-secs]');
      if (secsEl) {
        secsEl.textContent = info.active ? `${info.secsLeft}` : '0';
      }

      const lbl = wrap.querySelector('[data-countdown-label]');
      if (lbl) {
        lbl.textContent = info.active
          ? (info.urgent ? `🔥 最後 ${info.secsLeft} 秒！` : `剩餘 ${info.secsLeft} 秒`)
          : '⏰ 時間到！請主持人結算';
      }

      const ringFg = wrap.querySelector('.ring-fg');
      const circ = Number(wrap.dataset.circ) || 125.66;
      if (ringFg) {
        const offset = circ * (1 - info.pct / 100);
        ringFg.setAttribute('stroke-dashoffset', offset.toFixed(2));
      }
    });

    // Urgent tick SFX in final 5 seconds
    const timerKey = `${state.stage}|${endsAt}`;
    if (timerKey !== lastTimerKey) {
      lastTimerKey = timerKey;
      lastTimerSec = info.secsLeft;
    } else if (endsAt && info.secsLeft !== lastTimerSec) {
      if (info.secsLeft >= 1 && info.secsLeft <= 5 && info.secsLeft < lastTimerSec) {
        playSfx('urgentTick');
      } else if (info.secsLeft === 0 && lastTimerSec === 1) {
        playSfx('reveal');
      }
      lastTimerSec = info.secsLeft;
    }
  }

  // ---------- Floating Score Deltas Watcher ----------
  function checkScoreDeltas() {
    if (!state || !state.lastScoreDeltas || !window.FX) return;
    const entries = Object.entries(state.lastScoreDeltas)
      .filter(([, rec]) => rec && rec.ts > lastDeltaTs && rec.delta !== 0);
    if (!entries.length) return;

    const maxTs = Math.max(...entries.map(([, r]) => r.ts));
    lastDeltaTs = maxTs;

    let anyPos = false;
    entries.slice(0, 6).forEach(([pid, rec], idx) => {
      if (rec.delta > 0) anyPos = true;
      const player = state.players.find((p) => p.id === pid);
      const name = player ? player.name : '';
      const sign = rec.delta > 0 ? '+' : '';
      const label = `${name ? name + ' ' : ''}${sign}${rec.delta}`;
      const target = document.querySelector(`[data-player-id="${pid}"]`);
      setTimeout(() => {
        if (target) {
          window.FX.spawnDelta(target, label, rec.delta < 0);
        } else {
          // Stagger neatly across upper-center stage if chip isn't rendered
          const fakeRect = {
            getBoundingClientRect() {
              const cols = Math.min(entries.length, 3);
              const col = idx % cols;
              const row = Math.floor(idx / cols);
              return {
                left: window.innerWidth * (0.28 + col * 0.22),
                top: 130 + row * 48,
                width: 10,
                height: 10
              };
            }
          };
          window.FX.spawnDelta(fakeRect, label, rec.delta < 0);
        }
      }, idx * 140);
    });
    if (anyPos) playSfx('win');
  }

  // ---------- HUD Bar Update (In-Place, Zero Flicker) ----------
  function updateHud() {
    if (!state) return;
    const onsite = getOnsite();
    const offsite = getOffsite();
    const stagePill = document.getElementById('hudStagePill');
    const roomPill = document.getElementById('hudRoomPill');
    const countPill = document.getElementById('hudCountPill');
    const btnUndo = document.getElementById('btnUndo');
    const btnDrawer = document.getElementById('btnToggleDrawer');

    if (stagePill) {
      stagePill.innerHTML = `🎄 <span>昕恩科技 115年度</span> · <span class="gold">${esc(STAGE_LABELS[state.stage] || state.stage)}</span>`;
    }
    if (roomPill) {
      roomPill.textContent = `房號 ${state.roomCode}`;
    }
    if (countPill) {
      countPill.textContent = `👥 ${onsite.length} 現場 · ${offsite.length} 外點`;
    }
    if (btnUndo) {
      btnUndo.disabled = !state.undoCount;
    }
    if (btnDrawer) {
      btnDrawer.classList.toggle('is-open', drawerOpen);
    }
    updateMiniQrWidget();
    tickLiveTimers();
  }

  // ---------- Corner Mini-QR Widget & Zoom Modal (Zero Flicker!) ----------
  function getJoinUrl() {
    return `http://${selectedIp}:${netInfo.port}/play/${state ? state.roomCode : ''}`;
  }

  function updateMiniQrWidget() {
    const widget = document.getElementById('miniQrWidget');
    if (!widget || !state) return;
    const show = state.stage !== 'lobby' && state.stage !== 'report' && Boolean(state.lateJoinAllowed);
    widget.classList.toggle('hidden', !show);
    if (!show) {
      if (qrZoomOpen) closeQrZoomOverlay();
      return;
    }

    const key = `${state.roomCode}|${selectedIp}|${netInfo.port}`;
    if (key !== lastMiniQrKey) {
      lastMiniQrKey = key;
      const svgEl = document.getElementById('miniQrSvg');
      const codeEl = document.getElementById('miniQrCode');
      if (svgEl && window.renderQrSvg) {
        svgEl.innerHTML = window.renderQrSvg(getJoinUrl(), 64);
      }
      if (codeEl) {
        codeEl.textContent = state.roomCode || '----';
      }
      if (qrZoomOpen) renderQrZoomModal();
    }
  }

  function renderQrZoomModal() {
    if (!state) return;
    const joinUrl = getJoinUrl();
    const svgEl = document.getElementById('zoomQrSvg');
    const codeEl = document.getElementById('zoomQrCode');
    const urlEl = document.getElementById('zoomQrUrl');
    const selIp = document.getElementById('zoomSelIp');

    if (svgEl && window.renderQrSvg) {
      svgEl.innerHTML = window.renderQrSvg(joinUrl, 260);
    }
    if (codeEl) codeEl.textContent = state.roomCode || '----';
    if (urlEl) urlEl.textContent = joinUrl;
    if (selIp) {
      if (netInfo.ips && netInfo.ips.length > 1) {
        selIp.classList.remove('hidden');
        selIp.innerHTML = netInfo.ips
          .map((x) => `<option value="${esc(x.address)}" ${x.address === selectedIp ? 'selected' : ''}>${esc(x.name)} (${esc(x.address)})</option>`)
          .join('');
        selIp.onchange = (e) => {
          selectedIp = e.target.value;
          lastStageKey = '';
          lastMiniQrKey = '';
          renderQrZoomModal();
          updateMiniQrWidget();
          render();
        };
      } else {
        selIp.classList.add('hidden');
      }
    }
  }

  function openQrZoomOverlay() {
    if (!state) return;
    playSfx('click');
    qrZoomOpen = true;
    renderQrZoomModal();
    const overlay = document.getElementById('qrZoomOverlay');
    if (overlay) overlay.classList.remove('hidden');
  }

  function closeQrZoomOverlay() {
    qrZoomOpen = false;
    const overlay = document.getElementById('qrZoomOverlay');
    if (overlay) overlay.classList.add('hidden');
  }

  // ---------- Full-Screen Artwork Lightbox Modal (Mounted on body — SSE-Immune!) ----------
  function ensureArtLightboxEl() {
    let el = document.getElementById('artLightboxOverlay');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'artLightboxOverlay';
    el.className = 'art-lightbox-backdrop hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.onclick = (e) => {
      if (e.target === el) closeArtLightbox();
    };
    document.body.appendChild(el);
    return el;
  }

  function renderArtLightbox() {
    const el = ensureArtLightboxEl();
    if (!lightboxOpen || !lightboxItems.length) {
      el.classList.add('hidden');
      return;
    }
    const idx = ((lightboxIdx % lightboxItems.length) + lightboxItems.length) % lightboxItems.length;
    lightboxIdx = idx;
    const item = lightboxItems[idx];
    const hasMany = lightboxItems.length > 1;

    el.innerHTML = `
      <div class="art-lightbox-box">
        <div class="flex-between">
          <div class="flex flex-wrap gap-sm">
            <span class="gift-ticket">#${item.galleryNum}</span>
            ${item.authorName
              ? `<span class="tag tag-holly" style="font-size:0.95rem;padding:5px 14px;">🎨 作者：${esc(item.authorName)}</span>`
              : `<span class="tag tag-gold" style="font-size:0.92rem;padding:5px 14px;">🎭 匿名展出中（投票結束揭曉作者！）</span>`}
            ${item.metaHtml || ''}
          </div>
          <div class="flex gap-sm">
            ${hasMany ? `<span class="small muted" style="font-weight:800;">${idx + 1} / ${lightboxItems.length}</span>` : ''}
            <button type="button" class="btn btn-ghost btn-sm" id="btnCloseArtLightbox">✕ 關閉 (ESC)</button>
          </div>
        </div>
        ${lightboxPrompt ? `<div class="small muted text-center" style="font-weight:900;">題目：「<span class="crimson">${esc(lightboxPrompt)}</span>」</div>` : ''}
        <div class="art-lightbox-stage">
          ${hasMany ? `<button type="button" class="art-lightbox-nav" id="btnArtPrev" title="上一幅 (←)">‹</button>` : ''}
          <img src="${esc(item.image)}" alt="畫作 #${item.galleryNum}" class="art-lightbox-img" />
          ${hasMany ? `<button type="button" class="art-lightbox-nav" id="btnArtNext" title="下一幅 (→)">›</button>` : ''}
        </div>
      </div>`;

    el.classList.remove('hidden');
    const closeBtn = document.getElementById('btnCloseArtLightbox');
    if (closeBtn) closeBtn.onclick = () => closeArtLightbox();
    const prevBtn = document.getElementById('btnArtPrev');
    if (prevBtn) prevBtn.onclick = () => { playSfx('click'); lightboxIdx -= 1; renderArtLightbox(); };
    const nextBtn = document.getElementById('btnArtNext');
    if (nextBtn) nextBtn.onclick = () => { playSfx('click'); lightboxIdx += 1; renderArtLightbox(); };
  }

  function openArtLightbox(items, idx = 0, promptText = '') {
    if (!items || !items.length) return;
    playSfx('click');
    lightboxItems = items;
    lightboxIdx = idx;
    lightboxPrompt = promptText || '';
    lightboxOpen = true;
    renderArtLightbox();
  }

  function closeArtLightbox() {
    lightboxOpen = false;
    const el = document.getElementById('artLightboxOverlay');
    if (el) el.classList.add('hidden');
  }

  // ---------- Stage Render-Key Diffing ----------
  function computeStageKey() {
    const s = state;
    if (!s) return '';
    if (s.stage === 'lobby') {
      const pSig = s.players
        .map((p) => `${p.id}:${p.name}:${p.hasGiftHint ? 1 : 0}:${p.isOffsite}:${p.avatarType || ''}:${(p.avatarData || '').length}:${(p.avatarData || '').slice(-10)}`)
        .join('|');
      return `lobby|${s.roomCode}|${selectedIp}|${s.durationPreset}|${s.topPickCount}|${s.fastTimerMode}|${pSig}`;
    }
    const botsFlag = hasBots() ? 1 : 0;
    if (s.stage === 'curse') {
      return `curse|${s.timerEndsAt}|${s.fastTimerMode}|${getOnsite().length}|${botsFlag}`;
    }
    if (s.stage === 'trial_minority') {
      const m = s.minority || {};
      return `minority|${m.currentIdx}|${m.total}|${m.revealed}|${m.winningSide}|${(m.pickersA || []).length}|${(m.pickersB || []).length}|${s.timerEndsAt}|${s.fastTimerMode}|${botsFlag}`;
    }
    if (s.stage === 'intermission') {
      const im = s.intermission || {};
      const rSig = (im.rankedOnsite || []).map((p) => `${p.id}:${p.score}:${p.rank}`).join(',');
      return `intermission|${im.topK}|${rSig}`;
    }
    if (s.stage === 'appraiser') {
      const a = s.appraiser || {};
      return `appraiser|${a.currentIdx}|${a.total}|${a.item?.mode}|${a.revealed}|${(a.manualCorrectIds || []).join(',')}|${(a.wrongPickers || []).length}|${(a.priceAllGuesses || []).length}|${s.timerEndsAt}|${s.fastTimerMode}|${botsFlag}`;
    }
    if (s.stage === 'drawing') {
      const d = s.drawing || {};
      const gSig = (d.gallery || []).map((g) => `${g.id}:${g.galleryNum}`).join(',');
      const rSig = d.results
        ? `${d.results.round}:${(d.results.entries || []).length}:${(d.results.bestWinners || []).length}:${(d.results.funnyWinners || []).length}`
        : '';
      return `draw|${d.round}|${d.totalRounds}|${d.subPhase}|${d.prompt}|${gSig}|${rSig}|${d.timerEndsAt || s.timerEndsAt}|${s.fastTimerMode}|${d.totalOnsite}|${botsFlag}`;
    }
    if (s.stage === 'fate') {
      const f = s.fate || {};
      if (f.subPhase === 'cards') {
        return `fate|cards|${s.timerEndsAt}|${s.fastTimerMode}|${getOnsite().length}|${botsFlag}`;
      }
      if (f.subPhase === 'wheel') {
        return `fate|wheel|${f.wheelRound}|${f.wheelTotalRounds}|${f.wheelState?.phase}|${f.wheelState?.applied}|${(f.wheelHistory || []).length}`;
      }
      const tb = f.tieBreaker;
      return `fate|settle|${s.curse?.publicEnemyId}|${tb ? (tb.resolved ? 'res:' + tb.winnerOrder.join(',') : 'open:' + tb.tiedIds.join(',')) : 'none'}|${s.topPickCount}`;
    }
    if (s.stage === 'top5_pick') {
      const t5 = s.top5Pick || {};
      const candSig = (t5.candidates || []).map((c) => `${c.id}:${c.weight || ''}:${c.scene || ''}:${c.hint || ''}`).join(',');
      const planSig = (t5.tierPlan || []).join(',');
      return `top5|${t5.topK}|${t5.currentIndex}|${t5.currentPickerId}|${t5.currentCandidateLimit || ''}|${planSig}|${t5.rerollUsed}|${candSig}|${t5.allTopKPicked}|${t5.remainingAssigned}|${t5.lastPickEvent?.ts || 0}|${botsFlag}`;
    }
    if (s.stage === 'unbox') {
      const gSig = s.gifts.map((g) => `${g.id}:${g.ownerId}:${g.opened ? 1 : 0}:${g.name}:${g.weight || ''}:${g.scene || ''}:${g.hint || ''}`).join('|');
      return `unbox|${s.giftsRevealed}|${gSig}`;
    }
    if (s.stage === 'report') {
      const gSig = s.gifts.map((g) => `${g.id}:${g.ownerId}:${g.name}:${g.weight || ''}:${g.scene || ''}:${g.hint || ''}`).join('|');
      return `report|${s.giftsRevealed}|${gSig}`;
    }
    return s.stage;
  }

  function render() {
    if (!state) return;
    updateHud();
    checkScoreDeltas();

    const stageEl = document.getElementById('stage');
    const nextKey = computeStageKey();

    // Protect active inline inputs in unbox stage from SSE rebuilds
    const activeInStage = stageEl.contains(document.activeElement)
      && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

    if (state.stage !== 'drawing' && lightboxOpen) {
      closeArtLightbox();
    }

    if (nextKey !== lastStageKey && !(state.stage === 'unbox' && activeInStage)) {
      lastStageKey = nextKey;
      if (state.stage === 'lobby') renderLobby(stageEl);
      else if (state.stage === 'curse') renderCurse(stageEl);
      else if (state.stage === 'trial_minority') renderMinority(stageEl);
      else if (state.stage === 'intermission') renderIntermission(stageEl);
      else if (state.stage === 'appraiser') renderAppraiser(stageEl);
      else if (state.stage === 'drawing') renderDrawing(stageEl);
      else if (state.stage === 'fate') renderFate(stageEl);
      else if (state.stage === 'top5_pick') renderTop5Pick(stageEl);
      else if (state.stage === 'unbox') renderUnbox(stageEl);
      else if (state.stage === 'report') renderReport(stageEl);
    } else {
      patchStageInPlace(stageEl);
    }

    // Update persistent wheel overlay text if open (NEVER rebuilds canvas while spinning!)
    if (wheelMode === 'fate') {
      updateFateWheelOverlayUI();
    } else if (wheelMode === 'tie') {
      updateTieWheelOverlayUI();
    }

    renderDrawer();
    tickLiveTimers();
  }

  // ---------- Targeted In-Place Live Patches (Zero Flicker!) ----------
  function patchStageInPlace(el) {
    if (!state) return;
    const onsite = getOnsite();
    const syncAllDone = (isDone) => {
      const cue = el.querySelector('[data-live="all-done-cue"]');
      if (cue) cue.classList.toggle('hidden', !isDone);
      const btn = el.querySelector('[data-live-primary="1"]');
      if (btn) btn.classList.toggle('is-all-done', Boolean(isDone));
    };

    if (state.stage === 'curse') {
      const signedSet = new Set(state.curse.signedIds || []);
      const cnt = el.querySelector('[data-live="curse-count"]');
      if (cnt) cnt.textContent = `${signedSet.size} / ${onsite.length} 人`;
      const bar = el.querySelector('[data-live="curse-bar"]');
      if (bar) bar.style.width = `${Math.round((signedSet.size / Math.max(1, onsite.length)) * 100)}%`;
      const chips = el.querySelector('[data-live="curse-chips"]');
      if (chips) chips.innerHTML = progressChipsHtml(onsite, signedSet);
      syncAllDone(onsite.length > 0 && signedSet.size >= onsite.length);
    } else if (state.stage === 'trial_minority') {
      const votedSet = new Set(state.minority.votedIds || []);
      const cnt = el.querySelector('[data-live="min-count"]');
      if (cnt) cnt.textContent = `📱 已投票：${votedSet.size} / ${onsite.length} 人`;
      const chips = el.querySelector('[data-live="min-chips"]');
      if (chips) chips.innerHTML = progressChipsHtml(onsite, votedSet);
      syncAllDone(!state.minority.revealed && onsite.length > 0 && votedSet.size >= onsite.length);
    } else if (state.stage === 'appraiser') {
      const subSet = new Set(state.appraiser.submittedIds || []);
      const cnt = el.querySelector('[data-live="app-count"]');
      if (cnt) cnt.textContent = `📱 已作答：${subSet.size} / ${onsite.length} 人`;
      const chips = el.querySelector('[data-live="app-chips"]');
      if (chips) chips.innerHTML = progressChipsHtml(onsite, subSet);
      syncAllDone(!state.appraiser.revealed && onsite.length > 0 && subSet.size >= onsite.length);
    } else if (state.stage === 'drawing') {
      const dr = state.drawing || {};
      const total = dr.totalOnsite || onsite.length;
      if (dr.subPhase === 'draw') {
        const subSet = new Set(dr.submittedIds || []);
        const cnt = el.querySelector('[data-live="draw-count"]');
        if (cnt) cnt.textContent = `已交稿 ${subSet.size} / ${total} 人`;
        const bar = el.querySelector('[data-live="draw-bar"]');
        if (bar) bar.style.width = `${Math.round((subSet.size / Math.max(1, total)) * 100)}%`;
        const chips = el.querySelector('[data-live="draw-chips"]');
        if (chips) chips.innerHTML = progressChipsHtml(onsite, subSet);
        syncAllDone(total > 0 && subSet.size >= total);
      } else if (dr.subPhase === 'vote') {
        const votedSet = new Set(dr.votedIds || []);
        const vCnt = el.querySelector('[data-live="draw-vote-count"]');
        if (vCnt) vCnt.textContent = `📱 已完成投票：${votedSet.size} / ${total} 人`;
        const vChips = el.querySelector('[data-live="draw-vote-chips"]');
        if (vChips) vChips.innerHTML = progressChipsHtml(onsite, votedSet);
        syncAllDone(total > 0 && votedSet.size >= total);
      }
    } else if (state.stage === 'fate' && state.fate.subPhase === 'cards') {
      const flipSet = new Set(state.fate.flippedIds || []);
      const cnt = el.querySelector('[data-live="fate-count"]');
      if (cnt) cnt.textContent = `${flipSet.size} / ${onsite.length} 人已翻牌`;
      const bar = el.querySelector('[data-live="fate-bar"]');
      if (bar) bar.style.width = `${Math.round((flipSet.size / Math.max(1, onsite.length)) * 100)}%`;
      const ticker = el.querySelector('[data-live="fate-ticker"]');
      if (ticker) ticker.innerHTML = buildFateLiveTickerHtml();
      syncAllDone(onsite.length > 0 && flipSet.size >= onsite.length);
    }
  }

  // =========================================================================
  // STAGE 1: LOBBY
  // =========================================================================
  function renderLobby(el) {
    const onsite = getOnsite();
    const offsite = getOffsite();
    const joinUrl = `http://${selectedIp}:${netInfo.port}/play/${state.roomCode}`;
    const qrSvg = window.renderQrSvg ? window.renderQrSvg(joinUrl, 215) : '';

    el.innerHTML = `
      <div class="lobby-hero-banner">
        <img src="/assets/hero-party-stage.png" alt="昕恩科技聖誕交換禮物派對主視覺" />
        <div class="lobby-hero-overlay">
          <div class="phase-eyebrow" style="color:var(--gold-bright);">🛡️ ZERO-TRUST GIFT EXCHANGE · 昕恩資安 115 年度聖誕暖爐派對</div>
          <h1>🎄 昕恩科技 115年度 聖誕交換禮物派對</h1>
          <div class="sec-chip-row mt-sm">
            <span class="sec-chip">🔐 AES-256 零知識密號</span>
            <span class="sec-chip">🛡️ Zero-Trust 0 自抽驗證</span>
          </div>
          <p class="small" style="color:#E7F2EC;max-width:780px;margin-top:6px;">
            🎁 <strong>零貼紙神秘代號！</strong>掃碼加入即自動領取專屬密號並建立神祕檔案；總積分前 ${state.topPickCount} 名享「5選1 → 4選1 → 3選1」神祕禮物檔案優先挑選權，其餘全員保證 0 自抽！
          </p>
        </div>
      </div>

      <div class="lobby-grid">
        <div class="card-dark qr-panel">
          <div class="phase-eyebrow">SCAN TO JOIN</div>
          <div class="qr-frame">${qrSvg}</div>
          <div class="room-code-giant">${esc(state.roomCode)}</div>
          <div class="xs muted" style="word-break:break-all;">${esc(joinUrl)}</div>
          ${netInfo.ips.length > 1 ? `
            <select id="selIp" style="width:100%;font-size:0.84rem;">
              ${netInfo.ips.map((x) => `<option value="${esc(x.address)}" ${x.address === selectedIp ? 'selected' : ''}>${esc(x.name)} (${esc(x.address)})</option>`).join('')}
            </select>` : ''}
        </div>

        <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;min-height:430px;">
          <div>
            <div class="flex-between mb-sm">
              <div>
                <div class="phase-eyebrow">PARTY LOBBY · 現場報到區</div>
                <h2 style="font-size:1.55rem;font-weight:900;">現場同仁報到（${onsite.length} 人）</h2>
              </div>
              <div class="flex flex-wrap gap-sm">
                <button class="btn ${state.durationPreset === '45min' ? 'btn-gold' : 'btn-ghost'} btn-sm" data-preset="45min">🔥 45分完整版</button>
                <button class="btn ${state.durationPreset === '30min' ? 'btn-gold' : 'btn-ghost'} btn-sm" data-preset="30min">⚡ 30分精簡版</button>
                <button class="btn ${state.topPickCount === 5 ? 'btn-primary' : 'btn-ghost'} btn-sm" data-topk="5">👑 前 5 名挑禮</button>
                <button class="btn ${state.topPickCount === 3 ? 'btn-primary' : 'btn-ghost'} btn-sm" data-topk="3">👑 前 3 名挑禮</button>
              </div>
            </div>

            <div class="avatar-cloud">
              ${onsite.length
                ? onsite.map((p) => `
                    <div class="avatar-chip" data-kick="${esc(p.id)}" data-name="${esc(p.name)}" data-player-id="${esc(p.id)}" title="點擊可移出此玩家">
                      ${avatarHtml(p, 36)}
                      <div style="display:flex;flex-direction:column;line-height:1.2;">
                        <span>${esc(p.name)}</span>
                        <span class="player-mini-meta">
                          <span class="mini-num-tag">🔒 已領密號</span>
                          ${p.hasGiftHint ? `<span class="mini-hint-tag">📋 檔案已建</span>` : ''}
                        </span>
                      </div>
                    </div>`).join('')
                : `<div class="muted" style="padding:26px 0;font-weight:700;">等待現場同仁掃碼加入…（或按右上角「主持面板 H」載入 19 人測試局）</div>`
              }
            </div>

            <div class="offsite-lobby-zone">
              <div class="flex-between mb-sm">
                <strong style="font-size:1rem;">🛰️ 駐點／遠端節點 (VPN)（已自動就位 · ${offsite.length} 人）</strong>
                <div class="flex flex-wrap gap-sm">
                  <span class="badge-offsite">免作答 · 密號保密至開箱揭曉</span>
                  <button type="button" class="btn btn-ice btn-sm" id="btnLobbyAddOffsite" style="padding:5px 12px;min-height:32px;font-size:0.8rem;">+ 新增未到場(外點)</button>
                </div>
              </div>
              <div class="avatar-cloud" style="margin-top:6px;">
                ${offsite.length
                  ? offsite.map((o) => `
                      <div class="avatar-chip offsite" data-player-id="${esc(o.id)}" title="按 H 打開主持面板可編輯姓名與外觀提示">
                        ${avatarHtml(o, 32)}
                        <div style="display:flex;flex-direction:column;line-height:1.2;">
                          <span>${esc(o.name)}</span>
                          <span class="player-mini-meta">
                            <span class="mini-num-tag">🔒 已配密號</span>
                            ${o.hasGiftHint ? `<span class="mini-hint-tag">📋 檔案已建</span>` : ''}
                          </span>
                        </div>
                        <div class="flex" style="gap:4px;margin-left:auto;">
                          <button type="button" class="offsite-toggle-btn" data-lobby-edit-offsite="${esc(o.id)}" title="編輯姓名、檔案或移除">✏️ 編輯</button>
                          <button type="button" class="offsite-toggle-btn" data-lobby-to-onsite="${esc(o.id)}" title="切換為現場參與（保留原禮物密號）">🙋 改現場</button>
                        </div>
                      </div>`).join('')
                  : '<span class="small">尚未設定外點人員（點擊右上方「+ 新增未到場(外點)」新增）</span>'
                }
              </div>
            </div>
          </div>

          <div class="stage-actions-bar">
            <a href="/demo" target="_top" class="btn btn-ghost">🧪 單人雙螢幕測試模式</a>
            <div class="stage-actions-right">
              <button class="btn btn-ghost" id="btnDirectPick" ${state.players.length < 2 ? 'disabled' : ''}>⏭️ 直接跳至盲盒配對</button>
              <button class="btn btn-primary btn-lg" id="btnStartGame" ${onsite.length < 2 ? 'disabled' : ''}>🕯️ 開始遊戲：PHASE 01 秘密詛咒契約 →</button>
            </div>
          </div>
        </div>
      </div>`;

    const selIp = document.getElementById('selIp');
    if (selIp) {
      selIp.onchange = (e) => {
        selectedIp = e.target.value;
        lastStageKey = '';
        render();
      };
    }
    el.querySelectorAll('[data-preset]').forEach((b) => {
      b.onclick = () => hostAct({ action: 'setPreset', preset: b.dataset.preset });
    });
    el.querySelectorAll('[data-topk]').forEach((b) => {
      b.onclick = () => hostAct({ action: 'setTopPickCount', count: Number(b.dataset.topk) });
    });
    el.querySelectorAll('[data-kick]').forEach((c) => {
      c.onclick = () => {
        showConfirm('移出現場玩家', `確定要將【${c.dataset.name}】移出大廳嗎？其秘密禮物代號將釋出回號碼池。`, () => {
          hostAct({ action: 'kickPlayer', playerId: c.dataset.kick });
        });
      };
    });
    const btnLobbyAddOffsite = document.getElementById('btnLobbyAddOffsite');
    if (btnLobbyAddOffsite) {
      btnLobbyAddOffsite.onclick = () => hostAct({ action: 'addOffsite' });
    }
    el.querySelectorAll('[data-lobby-edit-offsite]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        openOffsiteEditModal(b.dataset.lobbyEditOffsite);
      };
    });
    el.querySelectorAll('[data-lobby-to-onsite]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        hostAct({ action: 'togglePlayerOffsite', playerId: b.dataset.lobbyToOnsite });
      };
    });
    document.getElementById('btnStartGame').onclick = () => hostAct({ action: 'setStage', stage: 'curse' });
    document.getElementById('btnDirectPick').onclick = () => hostAct({ action: 'setStage', stage: 'top5_pick' });
  }

  // =========================================================================
  // STAGE 2: CURSE (Phase 01)
  // =========================================================================
  function renderCurse(el) {
    const onsite = getOnsite();
    const signedSet = new Set(state.curse.signedIds || []);
    const pct = Math.round((signedSet.size / Math.max(1, onsite.length)) * 100);
    const allDone = onsite.length > 0 && signedSet.size >= onsite.length;

    el.innerHTML = `
      <div class="card">
        <div class="stage-head-row">
          <div class="stage-title-group">
            <img src="/assets/art-curse.png" class="stage-art-badge art-lg" alt="秘密詛咒契約" />
            <div>
              <div class="phase-eyebrow">PHASE 01 · SOCIAL ENGINEERING · 秘密詛咒契約</div>
              <h2>🕯️ 開局秘密詛咒契約</h2>
              <p class="muted" style="margin-top:6px;font-size:1.05rem;">
                請現場同仁低頭看手機，<strong>偷偷點選一位你想密告詛咒的同事</strong>！<br/>
                契約全程保密至終局清算——得票最高者將成為 <strong class="crimson">💀 全場公敵</strong> 並扣除積分（每票 -30 分）！
              </p>
            </div>
          </div>
          <div class="text-center" style="min-width:170px;">
            <div class="small muted" style="font-weight:800;">📱 已密告進度</div>
            <div class="font-display crimson" style="font-size:2.2rem;font-weight:900;" data-live="curse-count">${signedSet.size} / ${onsite.length} 人</div>
          </div>
        </div>

        ${countdownHtml('秘密簽約倒數')}

        <div class="score-bar-track" style="height:18px;margin-bottom:14px;">
          <div class="score-bar-fill" data-live="curse-bar" style="width:${pct}%;background:linear-gradient(90deg,var(--crimson),var(--gold));"></div>
        </div>

        <div class="avatar-cloud" data-live="curse-chips">
          ${progressChipsHtml(onsite, signedSet)}
        </div>

        <div class="stage-actions-bar">
          ${hasBots() ? `<button class="btn btn-ghost" id="btnSimCurse">🤖 模擬測試玩家密告</button>` : `<span></span>`}
          <div class="stage-actions-right">
            ${allDoneCueHtml(allDone, '✅ 全員完成！可立即鎖定')}
            <button class="btn btn-primary btn-lg ${allDone ? 'is-all-done' : ''}" id="btnLockCurse" data-live-primary="1">⚖️ 鎖定所有契約！進入 PHASE 02 默契多數決 →</button>
          </div>
        </div>
      </div>`;

    const simCurse = document.getElementById('btnSimCurse');
    if (simCurse) simCurse.onclick = () => hostAct({ action: 'simulateBots' });
    document.getElementById('btnLockCurse').onclick = () => {
      playSfx('curse');
      hostAct({ action: 'setStage', stage: 'trial_minority' });
    };
  }

  // =========================================================================
  // STAGE 3: CONSENSUS MAJORITY VOTE (Phase 02, internal key: trial_minority)
  // =========================================================================
  function renderMinority(el) {
    const onsite = getOnsite();
    const m = state.minority;
    const q = m.question;
    if (!q) {
      el.innerHTML = `<div class="card text-center"><h3>準備題目中…</h3></div>`;
      return;
    }
    const votedSet = new Set(m.votedIds || []);
    const allDone = !m.revealed && onsite.length > 0 && votedSet.size >= onsite.length;
    const totalVotes = (m.countA || 0) + (m.countB || 0);
    const pctA = totalVotes ? Math.round(((m.countA || 0) / totalVotes) * 100) : 0;
    const pctB = totalVotes ? (100 - pctA) : 0;
    const barA = totalVotes ? pctA : 50;
    const barB = totalVotes ? pctB : 50;
    const pickersA = m.pickersA || [];
    const pickersB = m.pickersB || [];

    const renderSidePickers = (list, side) => {
      if (!m.revealed) return '';
      const isTie = m.winningSide === 'TIE';
      const isWin = m.winningSide === side || isTie;
      const chipCls = isWin ? 'is-correct' : 'is-wrong';
      const headText = isTie
        ? `🤝 平手陣營（${list.length} 人 · +50 分）`
        : isWin
          ? `🏆 多數勝出陣營（${list.length} 人 · +150 分）`
          : `😅 少數落單陣營（${list.length} 人）`;
      return `
        <div class="opt-pickers-row is-minority">
          <div class="opt-pickers-head ${isWin ? 'is-correct' : 'is-wrong'}">
            ${headText}
          </div>
          <div class="opt-pickers-chips">
            ${list.length
              ? list.map((p) => `
                  <span class="opt-picker-chip ${chipCls}" data-player-id="${esc(p.id)}">
                    ${avatarHtml(p, 22)}
                    <span>${esc(p.name)}</span>
                  </span>`).join('')
              : `<span class="xs muted">無人選這一邊</span>`}
          </div>
        </div>`;
    };

    el.innerHTML = `
      <div class="card">
        <div class="stage-head-row">
          <div class="stage-title-group">
            <img src="/assets/art-minority.png" class="stage-art-badge" alt="默契多數決天秤" />
            <div>
              <div class="phase-eyebrow">PHASE 02 · CONSENSUS VOTE · 全場默契多數決（第 ${m.currentIdx + 1} / ${m.total} 題）</div>
              <h2>${esc(q.q)}</h2>
              <div class="flex flex-wrap gap-sm mt-sm">
                <button type="button" class="btn btn-ghost btn-sm" id="btnAddMin" ${m.total >= 30 ? 'disabled' : ''}>+1 加題</button>
                <button type="button" class="btn btn-ghost btn-sm" id="btnSubMin" ${m.currentIdx + 1 >= m.total ? 'disabled' : ''}>-1 減題</button>
                <span class="gold small" style="font-weight:800;">⚖️ 規則：投給「人數較多的那一邊（多數派）」獨得 +150 分！平手保底 +50 分！</span>
              </div>
            </div>
          </div>
          <span class="tag tag-ice" style="font-size:1rem;padding:8px 14px;" data-live="min-count">📱 已投票：${votedSet.size} / ${onsite.length} 人</span>
        </div>

        ${!m.revealed ? countdownHtml('默契多數決投票倒數') : ''}

        <div class="minority-grid">
          <div class="minority-card ${m.revealed ? (m.winningSide === 'A' ? 'win' : m.winningSide === 'B' ? 'lose' : '') : ''}">
            <span class="tag tag-crimson" style="font-size:1rem;padding:6px 18px;">選項 A</span>
            <h3 style="font-size:1.85rem;font-weight:900;margin:16px 0;">${esc(q.a)}</h3>
            ${m.revealed
              ? `<div class="font-display crimson" style="font-size:2.6rem;font-weight:900;">${m.countA} 票 <span class="small muted">(${pctA}%)</span></div>${renderSidePickers(pickersA, 'A')}`
              : `<div class="muted" style="font-weight:700;">🔒 票數秘密計票中…</div>`}
          </div>
          <div class="minority-card ${m.revealed ? (m.winningSide === 'B' ? 'win' : m.winningSide === 'A' ? 'lose' : '') : ''}">
            <span class="tag tag-ice" style="font-size:1rem;padding:6px 18px;">選項 B</span>
            <h3 style="font-size:1.85rem;font-weight:900;margin:16px 0;">${esc(q.b)}</h3>
            ${m.revealed
              ? `<div class="font-display ice" style="font-size:2.6rem;font-weight:900;">${m.countB} 票 <span class="small muted">(${pctB}%)</span></div>${renderSidePickers(pickersB, 'B')}`
              : `<div class="muted" style="font-weight:700;">🔒 票數秘密計票中…</div>`}
          </div>
        </div>

        ${m.revealed ? `
          <div class="tug-bar">
            <div class="tug-a" style="width:${barA}%;"></div>
            <div class="tug-b" style="width:${barB}%;"></div>
          </div>
          <div class="text-center" style="margin:12px 0;">
            <span class="rank-crown rank-1" style="font-size:1.2rem;padding:8px 22px;">
              ${m.winningSide === 'TIE'
                ? '🤝 兩邊平手！有投票全員保底 +50 分！'
                : `🏆 選項 ${m.winningSide} 多數派默契勝出！全員 +150 分！`}
            </span>
          </div>` : `
          <div class="avatar-cloud" data-live="min-chips">${progressChipsHtml(onsite, votedSet)}</div>`}

        <div class="stage-actions-bar">
          ${!m.revealed && hasBots() ? `<button class="btn btn-ghost" id="btnSimMin">🤖 模擬投票</button>` : `<span></span>`}
          <div class="stage-actions-right">
            ${!m.revealed ? allDoneCueHtml(allDone, '✅ 全員完成！可立即開票') : ''}
            ${!m.revealed
              ? `<button class="btn btn-gold btn-lg ${allDone ? 'is-all-done' : ''}" id="btnRevMin" data-live-primary="1">⚖️ 開票揭曉多數派！</button>`
              : `<button class="btn btn-primary btn-lg" id="btnNextMin">${m.currentIdx + 1 < m.total ? `下一題（第 ${m.currentIdx + 2} / ${m.total} 題）→` : '📊 進入中場積分排行榜 →'}</button>`}
          </div>
        </div>
      </div>`;

    const addMinBtn = document.getElementById('btnAddMin');
    if (addMinBtn) addMinBtn.onclick = () => hostAct({ action: 'addExtraMinority' });
    const subMinBtn = document.getElementById('btnSubMin');
    if (subMinBtn) subMinBtn.onclick = () => hostAct({ action: 'removeExtraMinority' });
    const sBtn = document.getElementById('btnSimMin');
    if (sBtn) sBtn.onclick = () => hostAct({ action: 'simulateBots' });
    const rBtn = document.getElementById('btnRevMin');
    if (rBtn) rBtn.onclick = () => hostAct({ action: 'revealMinority' });
    const nBtn = document.getElementById('btnNextMin');
    if (nBtn) nBtn.onclick = () => hostAct({ action: 'nextMinority' });
  }

  // =========================================================================
  // STAGE 5: INTERMISSION (Mid-Game Top-5 Spotlight)
  // =========================================================================
  function renderIntermission(el) {
    const im = state.intermission || {};
    const list = im.rankedOnsite || [];
    const topK = im.topK || state.topPickCount || 5;
    const maxScore = Math.max(100, ...list.map((p) => p.score || 0));
    const cutoffScore = list[topK - 1]?.score ?? 0;

    el.innerHTML = `
      <div class="card">
        <div class="stage-head-row">
          <div class="stage-title-group">
            <img src="/assets/art-podium.png" class="stage-art-badge" style="width:160px;height:96px;" alt="中場排行榜" />
            <div>
              <div class="phase-eyebrow">MID-GAME SPOTLIGHT · 中場積分焦點</div>
              <h2>🏆 即時戰況：誰目前穩居「前 ${topK} 名盲盒挑禮區」？</h2>
              <p class="muted">目前第 ${topK} 名門檻為 <strong class="gold">${cutoffScore} 分</strong>，接下來還有估價師、靈魂畫師與命運轉盤，隨時大翻盤！</p>
            </div>
          </div>
          <button class="btn btn-primary btn-lg" id="btnStartAppraiser">💰 進入 PHASE 03：黃金估價師 × 快問快答 →</button>
        </div>

        <div class="score-board-list">
          ${list.map((p, idx) => {
            const rank = idx + 1;
            const isTop = rank <= topK;
            const isChase = rank > topK && rank <= topK + 3;
            const gap = Math.max(0, cutoffScore - p.score);
            const pct = Math.max(6, Math.round((Math.max(0, p.score) / maxScore) * 100));
            return `
              <div class="score-row ${isTop ? 'is-top5' : isChase ? 'is-chase' : ''}" data-player-id="${esc(p.id)}">
                <div class="text-center">
                  ${isTop ? `<span class="rank-crown ${rank === 1 ? 'rank-1' : ''}">#${rank}</span>` : `<strong class="muted">#${rank}</strong>`}
                </div>
                <div class="flex" style="min-width:0;">
                  ${avatarHtml(p, 34)}
                  <div style="min-width:0;">
                    <div style="font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)}</div>
                    <div class="xs ${isTop ? 'gold' : isChase ? 'crimson' : 'muted'}" style="font-weight:800;">
                      ${isTop ? `👑 前 ${topK} 名挑禮區` : isChase ? `🔥 追擊中（差 ${gap} 分）` : '蓄力反超中'}
                    </div>
                  </div>
                </div>
                <div class="score-bar-track">
                  <div class="score-bar-fill" style="width:${pct}%;"></div>
                </div>
                <div class="font-display text-center" style="font-size:1.25rem;font-weight:900;color:${isTop ? 'var(--crimson)' : 'var(--ink)'};">
                  ${p.score} 分
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>`;

    document.getElementById('btnStartAppraiser').onclick = () => hostAct({ action: 'startAppraiser' });
  }

  function appraiserPhotoHtml(it, sizeClass = 'appraiser-photo-tv') {
    const emoji = esc(it?.emoji || '🎁');
    const hasImg = Boolean(it && it.img);
    return `
      <div class="appraiser-photo-wrap">
        <div class="appraiser-photo-frame ${sizeClass}${hasImg ? '' : ' is-fallback'}">
          ${hasImg ? `<img src="${esc(it.img)}" alt="${esc(it.name || '商品照片')}" onerror="this.parentElement.classList.add('is-fallback')" />` : ''}
          <span class="appraiser-photo-fallback" aria-hidden="${hasImg ? 'true' : 'false'}">${emoji}</span>
        </div>
      </div>`;
  }

  // =========================================================================
  // STAGE 6: APPRAISER & OFFICE/XMAS QUIZ (Phase 03)
  // =========================================================================
  function renderAppraiser(el) {
    const onsite = getOnsite();
    const app = state.appraiser;
    const it = app.item;
    if (!it) return;
    const subSet = new Set(app.submittedIds || []);
    const allDone = !app.revealed && onsite.length > 0 && subSet.size >= onsite.length;
    const isLast = app.currentIdx + 1 >= app.total;
    const nextLabel = isLast
      ? '🎨 進入 PHASE 04：靈魂畫師大賽 →'
      : `下一題（第 ${app.currentIdx + 2} / ${app.total} 題）→`;

    let bodyHtml = '';
    if (it.mode === 'price') {
      const wildest = app.priceWildest || {};
      const hi = wildest.highest;
      const lo = wildest.lowest;
      const allGuesses = app.priceAllGuesses || [];
      bodyHtml = `
        <div class="text-center" style="padding:10px 0 18px;">
          <span class="tag tag-gold" style="font-size:0.95rem;margin-bottom:8px;">💰 黃金估價師 · ${esc(it.cat)}</span>
          ${appraiserPhotoHtml(it, 'appraiser-photo-tv')}
          <h2 style="font-size:clamp(1.8rem,3vw,2.6rem);font-weight:900;margin-bottom:8px;">${esc(it.name)}</h2>
          <p class="muted" style="font-size:1.1rem;">💡 提示：${esc(it.hint)}（最接近官方原價前 3 名得 +200 / +150 / +100，精準命中 +300！）</p>

          ${app.revealed ? `
            <div style="margin:20px auto;max-width:860px;padding:20px;border-radius:20px;background:linear-gradient(180deg,#FFF8DC,#FBE2A0);border:3px solid var(--gold);">
              <div class="small gold" style="font-weight:900;">🏷️ 台灣官方參考原價</div>
              <div class="font-display crimson" style="font-size:3.4rem;font-weight:900;margin:4px 0;">NT$ ${Number(it.officialPrice).toLocaleString()}</div>
              ${it.note ? `<p class="small muted">${esc(it.note)}</p>` : ''}
              ${app.priceTop3 && app.priceTop3.length ? `
                <div class="flex-center flex-wrap gap-sm mt-md">
                  ${app.priceTop3.map((w, i) => `
                    <span class="rank-crown ${i === 0 ? 'rank-1' : ''}" data-player-id="${esc(w.pid || w.playerId || '')}">
                      ${['🥇', '🥈', '🥉'][i]} ${esc(w.name)}（估 $${Number(w.guess).toLocaleString()} · 差 $${Number(w.diff).toLocaleString()} · +${w.bonus}）
                    </span>`).join('')}
                </div>` : '<div class="muted mt-sm">本題無人出價</div>'}

              ${(hi || lo) ? `
                <div class="mt-md">
                  <div class="xs crimson" style="font-weight:900;letter-spacing:0.06em;">💸 本題極端估價王（全場大吐槽！）</div>
                  <div class="wildest-price-row">
                    ${hi ? `
                      <div class="wildest-price-card is-highest">
                        <span style="font-size:1.45rem;">🚀</span>
                        <div>
                          <div>盤子最高估價：${esc(hi.name)}（估 $${Number(hi.guess).toLocaleString()}）</div>
                          <div class="xs" style="opacity:0.82;">與原價差距 $${Number(hi.diff).toLocaleString()}</div>
                        </div>
                      </div>` : ''}
                    ${lo ? `
                      <div class="wildest-price-card is-lowest">
                        <span style="font-size:1.45rem;">🪙</span>
                        <div>
                          <div>最狂低估價：${esc(lo.name)}（估 $${Number(lo.guess).toLocaleString()}）</div>
                          <div class="xs" style="opacity:0.82;">與原價差距 $${Number(lo.diff).toLocaleString()}</div>
                        </div>
                      </div>` : ''}
                  </div>
                </div>` : ''}

              ${allGuesses.length ? `
                <div class="all-guesses-strip">
                  ${allGuesses.map((g) => `
                    <span class="opt-picker-chip">
                      ${avatarHtml(g, 20)}
                      <span>${esc(g.name)}</span>
                      <span class="gold" style="font-weight:900;">$${Number(g.guess).toLocaleString()}</span>
                    </span>`).join('')}
                </div>` : ''}
            </div>` : ''}
        </div>`;
    } else {
      const letters = ['A', 'B', 'C', 'D'];
      const optPickersList = app.quizOptionPickers || [[], [], [], []];
      const wrongPickers = app.wrongPickers || [];
      const unanswered = app.unansweredPlayers || [];

      bodyHtml = `
        <div>
          <span class="tag tag-crimson" style="font-size:0.95rem;margin-bottom:10px;">⚡ 快問快答 · ${esc(it.catLabel || '聖誕職場')}</span>
          <div class="quiz-q-cinema">${esc(it.q)}</div>
          <div class="quiz-opts-cinema">
            ${(it.opts || []).map((opt, idx) => {
              const pickers = Array.isArray(optPickersList[idx]) ? optPickersList[idx] : [];
              const isCorrect = idx === it.correctIdx;
              const cls = app.revealed
                ? (isCorrect ? 'correct' : pickers.length > 0 ? 'has-wrong-pickers' : 'dim')
                : '';
              const pickersHtml = app.revealed ? `
                <div class="opt-pickers-row">
                  ${isCorrect
                    ? `<div class="opt-pickers-head is-correct">✅ 答對陣營（${pickers.length} 人）</div>`
                    : pickers.length > 0
                      ? `<div class="opt-pickers-head is-wrong">😂 翻車陣營（${pickers.length} 人）</div>`
                      : `<div class="xs muted" style="font-weight:700;">0 人選此項</div>`}
                  ${pickers.length > 0 ? `
                    <div class="opt-pickers-chips">
                      ${pickers.map((p) => `
                        <span class="opt-picker-chip ${isCorrect ? 'is-correct' : 'is-wrong'}" data-player-id="${esc(p.id)}">
                          ${avatarHtml(p, 22)}
                          <span>${esc(p.name)}</span>
                        </span>`).join('')}
                    </div>` : ''}
                </div>` : '';
              return `
                <div class="opt-tile opt-${idx} ${cls}">
                  <div class="opt-tile-main">
                    <span class="opt-badge">${letters[idx]}</span>
                    <span>${esc(opt)}</span>
                  </div>
                  ${pickersHtml}
                </div>`;
            }).join('')}
          </div>

          ${app.revealed ? `
            <div class="roast-banner ${wrongPickers.length === 0 ? 'is-miracle' : ''}">
              ${wrongPickers.length > 0 ? `
                <div class="roast-banner-title">
                  <span>👀 本題翻車名單（公開點名！共 ${wrongPickers.length} 人）</span>
                  ${unanswered.length ? `<span class="xs" style="color:#7A3422;">⏰ 未作答：${unanswered.map((u) => esc(u.name)).join('、')}</span>` : ''}
                </div>
                <div class="opt-pickers-chips mt-sm">
                  ${wrongPickers.map((wp) => `
                    <span class="opt-picker-chip is-wrong" data-player-id="${esc(wp.id)}">
                      ${avatarHtml(wp, 24)}
                      <span>${esc(wp.name)}</span>
                      <span class="opt-pick-letter">選${letters[wp.choiceIdx] || '?'}</span>
                    </span>`).join('')}
                </div>` : `
                <div class="roast-banner-title">
                  <span>🎉 全員答對！零翻車奇蹟！</span>
                  ${unanswered.length ? `<span class="xs muted">（⏰ 未作答：${unanswered.map((u) => esc(u.name)).join('、')}）</span>` : ''}
                </div>`}
            </div>

            <div style="padding:14px 18px;border-radius:16px;background:#E8F7F0;border:2px solid var(--holly);margin-bottom:14px;">
              <div class="flex-between">
                <strong class="holly" style="font-size:1.08rem;">✅ 正解：${letters[it.correctIdx] || ''} · ${esc((it.opts || [])[it.correctIdx] || '')}</strong>
                ${app.fastestName ? `<span class="rank-crown rank-1">⚡ 全場最快神手：${esc(app.fastestName)} (+120)</span>` : ''}
              </div>
              ${it.explain ? `<p class="small muted mt-sm">${esc(it.explain)}</p>` : ''}
              <details style="margin-top:10px;">
                <summary class="xs muted" style="cursor:pointer;font-weight:800;">🛠️ 主持人手動補判／取消答對（+100 分）</summary>
                <div class="avatar-cloud" style="margin-top:8px;">
                  ${onsite.map((p) => {
                    const ok = (app.manualCorrectIds || []).includes(p.id);
                    return `<div class="avatar-chip ${ok ? 'is-done' : ''}" data-toggle-ok="${esc(p.id)}" data-player-id="${esc(p.id)}" style="${ok ? '' : 'opacity:0.55;'}">
                      ${avatarHtml(p, 24)}<span>${ok ? '✓ ' : ''}${esc(p.name)}</span>
                    </div>`;
                  }).join('')}
                </div>
              </details>
            </div>` : ''}
        </div>`;
    }

    el.innerHTML = `
      <div class="card">
        <div class="stage-head-row">
          <div class="stage-title-group">
            <img src="/assets/art-appraiser.png" class="stage-art-badge" alt="黃金估價師" />
            <div>
              <div class="phase-eyebrow">PHASE 03 · THREAT INTEL · 黃金估價 × 聖誕快問快答（第 ${app.currentIdx + 1} / ${app.total} 題）</div>
              <div class="flex flex-wrap gap-sm mt-sm">
                <button class="btn btn-ghost btn-sm" id="btnAddPrice">+1 估價題</button>
                <button class="btn btn-ghost btn-sm" id="btnAddQuiz">+1 快問題</button>
                <button class="btn btn-ghost btn-sm" id="btnSubApp" ${isLast ? 'disabled' : ''}>-1 減題</button>
              </div>
            </div>
          </div>
          <span class="tag tag-ice" style="font-size:1rem;padding:8px 14px;" data-live="app-count">📱 已作答：${subSet.size} / ${onsite.length} 人</span>
        </div>

        ${!app.revealed ? countdownHtml(it.mode === 'price' ? '估價出價倒數' : '快問快答倒數') : ''}

        ${bodyHtml}

        ${!app.revealed ? `<div class="avatar-cloud" data-live="app-chips">${progressChipsHtml(onsite, subSet)}</div>` : ''}

        <div class="stage-actions-bar">
          ${!app.revealed && hasBots() ? `<button class="btn btn-ghost" id="btnSimApp">🤖 模擬作答</button>` : `<span></span>`}
          <div class="stage-actions-right">
            ${!app.revealed ? allDoneCueHtml(allDone, '✅ 全員完成！可立即開票') : ''}
            ${!app.revealed
              ? `<button class="btn btn-gold btn-lg ${allDone ? 'is-all-done' : ''}" id="btnRevApp" data-live-primary="1">✨ 揭曉正解與得分！</button>`
              : `<button class="btn btn-primary btn-lg" id="btnNextApp">${nextLabel}</button>`}
          </div>
        </div>
      </div>`;

    document.getElementById('btnAddPrice').onclick = () => hostAct({ action: 'addExtraAppraiser', mode: 'price' });
    document.getElementById('btnAddQuiz').onclick = () => hostAct({ action: 'addExtraAppraiser', mode: 'quiz' });
    const subApp = document.getElementById('btnSubApp');
    if (subApp) subApp.onclick = () => hostAct({ action: 'removeExtraAppraiser' });
    const sim = document.getElementById('btnSimApp');
    if (sim) sim.onclick = () => hostAct({ action: 'simulateBots' });
    const rev = document.getElementById('btnRevApp');
    if (rev) rev.onclick = () => hostAct({ action: 'revealAppraiser' });
    const nxt = document.getElementById('btnNextApp');
    if (nxt) nxt.onclick = () => hostAct({ action: 'nextAppraiser' });
    el.querySelectorAll('[data-toggle-ok]').forEach((chip) => {
      chip.onclick = () => hostAct({ action: 'toggleAppraiserCorrect', playerId: chip.dataset.toggleOk });
    });
  }

  // =========================================================================
  // STAGE 6: DRAWING (Phase 04 — Soul Painter Gallery)
  // =========================================================================
  function renderDrawing(el) {
    const onsite = getOnsite();
    const dr = state.drawing || {};
    const round = dr.round || 1;
    const totalRounds = dr.totalRounds || 4;
    const total = dr.totalOnsite || onsite.length;

    // --- SubPhase 1: DRAW (Simultaneous Drawing) ---
    if (dr.subPhase === 'draw') {
      const subSet = new Set(dr.submittedIds || []);
      const pct = Math.round((subSet.size / Math.max(1, total)) * 100);
      const allDone = total > 0 && subSet.size >= total;

      el.innerHTML = `
        <div class="card">
          <div class="stage-head-row">
            <div class="stage-title-group">
              <img src="/assets/art-drawing.png" class="stage-art-badge art-lg" alt="靈魂畫師馴鹿" />
              <div>
                <div class="phase-eyebrow">PHASE 04 · 靈魂畫師大賽（第 ${round} / ${totalRounds} 回合）</div>
                <h2>🎨 全員同題靈魂作畫時間！</h2>
                <div class="flex flex-wrap gap-sm mt-sm">
                  <button type="button" class="btn btn-ghost btn-sm" id="btnRerollDrawPrompt">🎲 換一題</button>
                  <button type="button" class="btn btn-ghost btn-sm" id="btnAddDrawRound">+1 加賽回合</button>
                  <button type="button" class="btn btn-ghost btn-sm" id="btnSubDrawRound" ${totalRounds <= round ? 'disabled' : ''}>-1 減回合</button>
                  <span class="soul-rule-note">🏆 每票 +30 分・冠軍加碼 +100｜😂 每票 +20 分・冠軍加碼 +80</span>
                </div>
              </div>
            </div>
            <div class="text-center" style="min-width:170px;">
              <div class="small muted" style="font-weight:800;">🎨 交稿進度</div>
              <div class="font-display holly" style="font-size:1.85rem;font-weight:900;" data-live="draw-count">已交稿 ${subSet.size} / ${total} 人</div>
            </div>
          </div>

          <div class="soul-prompt-banner">
            <div class="small gold" style="font-weight:900;letter-spacing:0.12em;">🎯 本回合全體繪畫題目（${round >= 2 ? 90 : 80} 秒自由發揮！）</div>
            <div class="soul-prompt-text">「${esc(dr.prompt || '聖誕派對')}」</div>
          </div>

          ${countdownHtml('靈魂作畫倒數')}

          <div class="score-bar-track" style="height:16px;margin-bottom:14px;">
            <div class="score-bar-fill" data-live="draw-bar" style="width:${pct}%;"></div>
          </div>

          <div class="avatar-cloud" data-live="draw-chips">
            ${progressChipsHtml(onsite, subSet)}
          </div>

          <div class="stage-actions-bar">
            ${hasBots() ? `<button type="button" class="btn btn-ghost" id="btnSimDraw">🤖 模擬全員交畫</button>` : `<span></span>`}
            <div class="stage-actions-right">
              ${allDoneCueHtml(allDone, '✅ 全員完成！可立即開展')}
              <button type="button" class="btn btn-primary btn-lg ${allDone ? 'is-all-done' : ''}" id="btnStartDrawVote" data-live-primary="1">🖼️ 截止作畫 ➔ 開啟匿名畫廊投票！</button>
            </div>
          </div>
        </div>`;

      const rerollPromptBtn = document.getElementById('btnRerollDrawPrompt');
      if (rerollPromptBtn) rerollPromptBtn.onclick = () => hostAct({ action: 'rerollDrawingPrompt' });
      document.getElementById('btnAddDrawRound').onclick = () => hostAct({ action: 'addExtraDrawingRound' });
      const subBtn = document.getElementById('btnSubDrawRound');
      if (subBtn) subBtn.onclick = () => hostAct({ action: 'removeExtraDrawingRound' });
      const simDrawBtn = document.getElementById('btnSimDraw');
      if (simDrawBtn) simDrawBtn.onclick = () => hostAct({ action: 'simulateBots' });
      document.getElementById('btnStartDrawVote').onclick = () => hostAct({ action: 'startDrawingVote' });
      return;
    }

    // --- SubPhase 2: VOTE (Anonymous Gallery + Click-to-Zoom Lightbox) ---
    if (dr.subPhase === 'vote') {
      const gallery = dr.gallery || [];
      const votedSet = new Set(dr.votedIds || []);
      const allDone = total > 0 && votedSet.size >= total;
      const lbItems = gallery.map((g) => ({
        galleryNum: g.galleryNum,
        image: g.image,
        authorName: ''
      }));

      el.innerHTML = `
        <div class="card">
          <div class="stage-head-row">
            <div class="stage-title-group">
              <img src="/assets/art-drawing.png" class="stage-art-badge art-sm" alt="匿名靈魂畫廊" />
              <div>
                <div class="phase-eyebrow">PHASE 04 · 靈魂畫師大賽（第 ${round} / ${totalRounds} 回合）· 匿名畫廊票選</div>
                <h2>🖼️ 題目：「<span class="crimson">${esc(dr.prompt || '')}</span>」— 匿名畫廊展覽中！</h2>
                <p class="small muted" style="font-weight:800;margin-top:4px;">
                  🔍 點擊任一畫作可全螢幕放大欣賞！請用手機投下 <strong class="gold">🏆 最佳靈魂畫作</strong> &amp; <strong class="crimson">😂 最爆笑歪樓</strong>！
                </p>
              </div>
            </div>
            <span class="tag tag-ice" style="font-size:1rem;padding:8px 14px;" data-live="draw-vote-count">📱 已完成投票：${votedSet.size} / ${total} 人</span>
          </div>

          ${countdownHtml('匿名畫廊投票倒數')}

          ${gallery.length ? `
            <div class="soul-gallery">
              ${gallery.map((g, idx) => `
                <div class="speed-art-card soul-art-card" data-lb-idx="${idx}" role="button" tabindex="0" aria-label="放大檢視作品 #${g.galleryNum}">
                  <div class="flex-between">
                    <span class="tag tag-gold" style="font-size:0.9rem;">#${g.galleryNum} 號作品</span>
                    <span class="zoom-cue">🔍 點擊放大</span>
                  </div>
                  <img src="${esc(g.image)}" alt="匿名作品 #${g.galleryNum}" />
                  <div class="xs muted text-center" style="font-weight:800;">🎭 匿名展出 · 揭曉才公開作者</div>
                </div>`).join('')}
            </div>` : `
            <div class="text-center muted" style="padding:32px 0;font-weight:800;">尚無交稿作品，可直接揭曉或讓模擬同事作畫！</div>`}

          <div class="avatar-cloud" data-live="draw-vote-chips">
            ${progressChipsHtml(onsite, votedSet)}
          </div>

          <div class="stage-actions-bar">
            ${hasBots() ? `<button type="button" class="btn btn-ghost" id="btnSimDrawVote">🤖 模擬手機投票</button>` : `<span></span>`}
            <div class="stage-actions-right">
              ${allDoneCueHtml(allDone, '✅ 全員完成！可立即開票')}
              <button type="button" class="btn btn-gold btn-lg ${allDone ? 'is-all-done' : ''}" id="btnFinDrawVotes" data-live-primary="1">🎉 揭曉作者與投票得分！</button>
            </div>
          </div>
        </div>`;

      el.querySelectorAll('[data-lb-idx]').forEach((card) => {
        const idx = Number(card.dataset.lbIdx);
        card.onclick = () => openArtLightbox(lbItems, idx, dr.prompt || '');
        card.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openArtLightbox(lbItems, idx, dr.prompt || '');
          }
        };
      });
      const simVoteBtn = document.getElementById('btnSimDrawVote');
      if (simVoteBtn) simVoteBtn.onclick = () => hostAct({ action: 'simulateBots' });
      document.getElementById('btnFinDrawVotes').onclick = () => hostAct({ action: 'finalizeDrawingVotes' });
      return;
    }

    // --- SubPhase 3: RESULT (Full Author Reveal + Champions Spotlight) ---
    const res = dr.results || {};
    const entries = res.entries || [];
    const bestWinners = (res.bestWinners && res.bestWinners.length)
      ? res.bestWinners
      : entries.filter((e) => e.isBestChamp);
    const funnyWinners = (res.funnyWinners && res.funnyWinners.length)
      ? res.funnyWinners
      : entries.filter((e) => e.isFunnyChamp);

    const resKey = `${round}|${entries.length}|${bestWinners.map((w) => w.playerId).join(',')}`;
    if (resKey !== lastDrawingResultKey && entries.length > 0) {
      lastDrawingResultKey = resKey;
      playSfx('fanfare');
      fireConfetti(125);
    }

    const lbResultItems = entries.map((e) => ({
      galleryNum: e.galleryNum,
      image: e.image,
      authorName: e.playerName,
      metaHtml: `<span class="tag tag-gold">🏆 ${e.bestVotes || 0} 票</span><span class="tag tag-crimson">😂 ${e.funnyVotes || 0} 票</span><span class="tag tag-holly">+${e.pointsEarned || 0} 分</span>`
    }));

    const hasNextRound = round < totalRounds;
    const nextBtnLabel = hasNextRound
      ? `🎨 進入第 ${round + 1} 回合（換新題目）→`
      : '🔮 進入 PHASE 05：命運翻牌與逆轉轉盤 →';

    const renderChampCard = (list, type) => {
      const isBest = type === 'best';
      const first = list[0];
      const names = list.map((w) => esc(w.playerName)).join('、');
      return `
        <div class="speed-art-card ${isBest ? 'is-winner-best' : 'is-winner-funny'}" style="padding:18px;text-align:center;" ${first ? `data-player-id="${esc(first.playerId)}"` : ''}>
          <span class="${isBest ? 'rank-crown rank-1' : 'tag tag-crimson'}" style="margin:0 auto;font-size:1.08rem;padding:6px 18px;">
            ${isBest ? '🏆 最佳畫作冠軍' : '😂 最爆笑歪樓冠軍'}
          </span>
          ${first ? `
            <div class="flex-center gap-sm mt-sm">
              ${avatarHtml(first, 44)}
              <div style="text-align:left;">
                <h3 style="font-size:1.65rem;font-weight:900;line-height:1.15;">${names}</h3>
                <div class="small ${isBest ? 'gold' : 'crimson'}" style="font-weight:900;">
                  ${isBest ? `🏆 ${first.bestVotes || 0} 票` : `😂 ${first.funnyVotes || 0} 票`} · 本回合共得 +${first.pointsEarned || 0} 分
                </div>
              </div>
            </div>
            ${first.image ? `<img src="${esc(first.image)}" alt="冠軍作品" style="max-height:240px;margin-top:6px;" />` : ''}
          ` : `<div class="muted" style="padding:28px 0;font-weight:800;">本回合從缺</div>`}
        </div>`;
    };

    el.innerHTML = `
      <div class="card">
        <div class="stage-head-row">
          <div class="stage-title-group">
            <img src="/assets/art-drawing.png" class="stage-art-badge art-sm" alt="靈魂畫師頒獎" />
            <div>
              <div class="phase-eyebrow">PHASE 04 · 靈魂畫師大賽（第 ${round} / ${totalRounds} 回合）· 作者大公開</div>
              <h2>🎉 題目：「<span class="crimson">${esc(dr.prompt || '')}</span>」— 雙冠得主與全員揭曉！</h2>
              <div class="flex flex-wrap gap-sm mt-sm">
                <span class="soul-rule-note">🏆 每票 +30 分・冠軍加碼 +100｜😂 每票 +20 分・冠軍加碼 +80</span>
                <button type="button" class="btn btn-ghost btn-sm" id="btnAddDrawRoundRes">+1 加賽回合</button>
                <button type="button" class="btn btn-ghost btn-sm" id="btnSubDrawRoundRes" ${totalRounds <= round ? 'disabled' : ''}>-1 減回合</button>
              </div>
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-lg" id="btnNextDrawRound">${nextBtnLabel}</button>
        </div>

        <div class="grid-2" style="margin:14px 0;">
          ${renderChampCard(bestWinners, 'best')}
          ${renderChampCard(funnyWinners, 'funny')}
        </div>

        <div class="small muted" style="font-weight:900;margin-top:16px;">🖼️ 全場靈魂畫作完整作者揭曉（點擊可放大回味！）：</div>
        <div class="soul-gallery">
          ${entries.map((e, idx) => `
            <div class="speed-art-card soul-art-card ${e.isBestChamp ? 'is-winner-best' : e.isFunnyChamp ? 'is-winner-funny' : ''}" data-player-id="${esc(e.playerId)}" data-lb-res="${idx}" role="button" tabindex="0">
              <div class="flex-between">
                <span class="tag tag-gold">#${e.galleryNum}</span>
                <span class="tag tag-holly">+${e.pointsEarned || 0} 分</span>
              </div>
              <img src="${esc(e.image)}" alt="作品 #${e.galleryNum}" />
              <div class="flex" style="gap:8px;justify-content:center;">
                ${avatarHtml(e, 30)}
                <strong style="font-size:1rem;">${esc(e.playerName)}</strong>
              </div>
              <div class="flex-between xs" style="font-weight:900;padding-top:4px;border-top:1px dashed #E0CFAF;">
                <span class="gold">🏆 ${e.bestVotes || 0} 票</span>
                <span class="crimson">😂 ${e.funnyVotes || 0} 票</span>
              </div>
            </div>`).join('')}
        </div>
      </div>`;

    el.querySelectorAll('[data-lb-res]').forEach((card) => {
      const idx = Number(card.dataset.lbRes);
      card.onclick = () => openArtLightbox(lbResultItems, idx, dr.prompt || '');
      card.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openArtLightbox(lbResultItems, idx, dr.prompt || '');
        }
      };
    });
    document.getElementById('btnAddDrawRoundRes').onclick = () => hostAct({ action: 'addExtraDrawingRound' });
    const subBtnRes = document.getElementById('btnSubDrawRoundRes');
    if (subBtnRes) subBtnRes.onclick = () => hostAct({ action: 'removeExtraDrawingRound' });
    document.getElementById('btnNextDrawRound').onclick = () => hostAct({ action: 'nextDrawingRound' });
  }

  // =========================================================================
  // STAGE 8: FATE (Phase 05 — Cards -> Chaos Wheel -> Curse Settle & Tie-Break)
  // =========================================================================
  function buildFateLiveTickerHtml() {
    const flips = state.fate.recentFlips || [];
    if (!flips.length) {
      return `<div class="muted small" style="padding:14px 0;">等待現場同仁在手機翻開命運牌…</div>`;
    }
    return flips.map((f) => `
      <div class="fate-feed-card is-flipped" data-player-id="${esc(f.playerId)}">
        <div style="font-size:1.5rem;">🃏</div>
        <div style="min-width:0;">
          <div style="font-weight:900;">${esc(f.playerName)}</div>
          <div class="xs ${f.delta >= 0 ? 'holly' : 'crimson'}" style="font-weight:800;">
            ${esc(f.title)} (${f.delta >= 0 ? '+' : ''}${f.delta})
          </div>
        </div>
      </div>`).join('');
  }

  function renderFate(el) {
    const onsite = getOnsite();
    const f = state.fate;

    // --- 5A: Fortune Cards ---
    if (f.subPhase === 'cards') {
      const flipSet = new Set(f.flippedIds || []);
      const pct = Math.round((flipSet.size / Math.max(1, onsite.length)) * 100);
      const allDone = onsite.length > 0 && flipSet.size >= onsite.length;

      el.innerHTML = `
        <div class="card">
          <div class="stage-head-row">
            <div class="stage-title-group">
              <img src="/assets/art-fate-back.png" class="stage-art-badge" style="width:94px;height:136px;" alt="命運塔羅牌背" />
              <div>
                <div class="phase-eyebrow">PHASE 05 · ZERO-DAY TWIST · 命運翻牌 × 積分逆轉</div>
                <h2>🃏 聖誕塔羅 3 選 1：最後衝刺翻盤機會！</h2>
                <p class="muted" style="margin-top:4px;">每位現場同仁在手機翻開 1 張命運牌，有機會拿到 <strong>+200 分聖誕奇蹟</strong> 或 <strong>🛡️ 詛咒減半護身符</strong>！</p>
              </div>
            </div>
            <div class="text-center" style="min-width:170px;">
              <div class="small muted" style="font-weight:800;">🃏 翻牌進度</div>
              <div class="font-display gold" style="font-size:1.85rem;font-weight:900;" data-live="fate-count">${flipSet.size} / ${onsite.length} 人已翻牌</div>
            </div>
          </div>

          ${countdownHtml('命運翻牌倒數')}

          <div class="score-bar-track" style="height:16px;margin-bottom:14px;">
            <div class="score-bar-fill" data-live="fate-bar" style="width:${pct}%;background:linear-gradient(90deg,var(--gold),var(--crimson));"></div>
          </div>

          <div class="small muted" style="font-weight:800;">✨ 即時翻牌速報：</div>
          <div class="fate-live-grid" data-live="fate-ticker">
            ${buildFateLiveTickerHtml()}
          </div>

          <div class="stage-actions-bar">
            ${hasBots() ? `<button class="btn btn-ghost" id="btnSimFate">🤖 模擬全員翻牌</button>` : `<span></span>`}
            <div class="stage-actions-right">
              ${allDoneCueHtml(allDone, '✅ 全員完成！可啟動轉盤')}
              <button class="btn btn-primary btn-lg ${allDone ? 'is-all-done' : ''}" id="btnToWheel" data-live-primary="1">🎡 進入積分逆轉轉盤（${f.wheelTotalRounds || 3} 局大洗牌）→</button>
            </div>
          </div>
        </div>`;

      const simFateBtn = document.getElementById('btnSimFate');
      if (simFateBtn) simFateBtn.onclick = () => hostAct({ action: 'simulateBots' });
      document.getElementById('btnToWheel').onclick = () => hostAct({ action: 'startFateWheel' });
      return;
    }

    // --- 5B: Point-Chaos Roulette Wheel ---
    if (f.subPhase === 'wheel') {
      const doneRounds = f.wheelRound || 0;
      const totalRounds = f.wheelTotalRounds || 3;
      const allDone = doneRounds >= totalRounds;
      const sorted = [...onsite].sort((a, b) => a.rank - b.rank).slice(0, 8);
      const topK = Math.min(state.topPickCount || 5, onsite.length);

      el.innerHTML = `
        <div class="card">
          <div class="stage-head-row">
            <div class="stage-title-group">
              <img src="/assets/art-fate-back.png" class="stage-art-badge" style="width:86px;height:124px;" alt="命運轉盤" />
              <div>
                <div class="phase-eyebrow">PHASE 05 · ZERO-DAY TWIST · 積分逆轉轉盤（已完成 ${doneRounds} / ${totalRounds} 局）</div>
                <h2>🎡 終局前最後震撼：積分逆轉大轉盤！</h2>
                <p class="muted">本轉盤只撼動總積分與排名，<strong>絕不搶走待會前 ${topK} 名親手挑中的盲盒</strong>！</p>
              </div>
            </div>
            <div class="flex flex-wrap gap-sm">
              ${!allDone
                ? `<button class="btn btn-gold btn-xl" id="btnOpenFateWheel">🎡 啟動積分逆轉轉盤（第 ${doneRounds + 1} / ${totalRounds} 局）</button>`
                : `<button class="btn btn-ghost" id="btnOpenFateWheel">🎡 再開轉盤視窗</button>`}
            </div>
          </div>

          ${f.wheelHistory && f.wheelHistory.length ? `
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">
              ${f.wheelHistory.map((h) => `
                <div style="padding:12px 16px;border-radius:14px;background:linear-gradient(90deg,#FFF6DC,#FFFDF7);border:2px solid var(--border-gold);font-weight:800;">
                  <span class="tag tag-crimson" style="margin-right:8px;">第 ${h.round} 局 · ${esc(h.label)}</span>
                  ${esc(h.resultText)}
                </div>`).join('')}
            </div>` : ''}

          <div class="small muted" style="font-weight:800;margin-bottom:8px;">📊 目前即時前 8 名戰況（轉盤後立即刷新）：</div>
          <div class="score-board-list">
            ${sorted.map((p) => `
              <div class="score-row ${p.rank <= topK ? 'is-top5' : ''}" data-player-id="${esc(p.id)}">
                <div class="text-center">${p.rank <= topK ? `<span class="rank-crown ${p.rank === 1 ? 'rank-1' : ''}">#${p.rank}</span>` : `<strong>#${p.rank}</strong>`}</div>
                <div class="flex">${avatarHtml(p, 30)}<strong>${esc(p.name)}</strong></div>
                <div class="score-bar-track"><div class="score-bar-fill" style="width:${Math.max(8, Math.round((Math.max(0, p.score) / Math.max(100, sorted[0]?.score || 100)) * 100))}%;"></div></div>
                <div class="font-display text-center" style="font-weight:900;">${p.score} 分</div>
              </div>`).join('')}
          </div>

          <div class="stage-actions-bar">
            <span class="small muted">提示：轉盤開啟於獨立圖層，旋轉流暢不被打斷！</span>
            <div class="stage-actions-right">
              <button class="btn btn-primary btn-lg" id="btnSettleCurses">🕯️ 揭曉開局秘密詛咒＆鎖定最終前 ${topK} 名！ →</button>
            </div>
          </div>
        </div>`;

      document.getElementById('btnOpenFateWheel').onclick = () => openFateWheelOverlay();
      document.getElementById('btnSettleCurses').onclick = () => {
        playSfx('curse');
        hostAct({ action: 'settleCursesAndRank' });
      };
      return;
    }

    // --- 5C: Curse Unveil & Final Top-K Lock (+ Tie-Breaker!) ---
    const enemy = state.players.find((p) => p.id === state.curse.publicEnemyId);
    const tb = f.tieBreaker;
    const topK = Math.min(state.topPickCount || 5, Math.max(0, state.players.length - 2), onsite.length);
    const sortedOnsite = [...onsite].sort((a, b) => a.rank - b.rank);

    el.innerHTML = `
      <div class="card">
        <div class="stage-head-row">
          <div class="stage-title-group">
            <img src="/assets/art-curse.png" class="stage-art-badge" alt="秘密詛咒大清算" />
            <div>
              <div class="phase-eyebrow">PHASE 05 · ZERO-DAY TWIST · 秘密詛咒清算與最終鎖定</div>
              <h2>🕯️ 秘密詛咒總清算 × 最終前 ${topK} 名鎖定！</h2>
            </div>
          </div>
          <div class="flex gap-sm">
            ${tb && !tb.resolved
              ? `<button class="btn btn-gold btn-xl" id="btnOpenTieWheel">⚡ 啟動同分生死抽籤轉盤！</button>`
              : `<button class="btn btn-primary btn-xl" id="btnStartTop5">🎁 進入 PHASE 06：前 ${topK} 名階梯式神祕盲盒挑禮 →</button>`}
          </div>
        </div>

        <div class="grid-2" style="margin-bottom:16px;">
          <div style="padding:18px;border-radius:18px;background:linear-gradient(180deg,#FDECEE,#FAD6DC);border:2.5px solid var(--crimson);">
            <div class="small crimson" style="font-weight:900;">💀 PUBLIC ENEMY · 全場公敵</div>
            <div class="flex mt-sm">
              ${enemy ? avatarHtml(enemy, 52) : ''}
              <div>
                <h3 style="font-size:1.75rem;font-weight:900;color:var(--crimson);">${enemy ? esc(enemy.name) : '和平平安夜！'}</h3>
                <div class="small muted">${enemy ? `共被秘密密告 ${enemy.cursedCount} 次（${enemy.hasShield ? '🛡️ 護身符減半扣分！' : `-${enemy.cursedCount * 30} 分`}）` : '無人被詛咒'}</div>
              </div>
            </div>
            ${state.curse.revealList?.length ? `
              <div class="flex flex-wrap gap-sm mt-md" style="max-height:110px;overflow-y:auto;">
                ${state.curse.revealList.map((r) => `<span class="tag tag-crimson">${esc(r.fromName)} ➔ ${esc(r.toName)}</span>`).join('')}
              </div>` : ''}
          </div>

          <div style="padding:18px;border-radius:18px;background:linear-gradient(180deg,#FFF8DC,#FBE5AE);border:2.5px solid var(--gold);">
            <div class="small gold" style="font-weight:900;">👑 最終前 ${topK} 名選禮順位</div>
            ${tb && !tb.resolved ? `
              <div class="alert-red mt-sm">
                <div>
                  <strong>⚡ 偵測到關鍵同分！</strong><br/>
                  <span class="small">${esc(tb.reason)}（${(tb.tiedNames || []).map(esc).join(' vs ')}）</span>
                </div>
                <button class="btn btn-primary btn-sm" id="btnOpenTieWheelInline">🎡 轉盤抽籤</button>
              </div>` : ''}
            ${tb && tb.resolved ? `
              <div class="tag tag-holly mt-sm" style="font-size:0.9rem;padding:6px 12px;">
                ⚡ 生死抽籤勝出順位：${(tb.winnerNames || []).map(esc).join(' ➔ ')}
              </div>` : ''}
            <div style="display:flex;flex-direction:column;gap:7px;margin-top:10px;">
              ${sortedOnsite.slice(0, topK).map((p) => `
                <div class="flex-between" style="padding:7px 12px;border-radius:12px;background:var(--card-paper);border:1.5px solid var(--border-gold);">
                  <div class="flex">
                    <span class="rank-crown ${p.rank === 1 ? 'rank-1' : ''}">#${p.rank}</span>
                    ${avatarHtml(p, 28)}
                    <strong>${esc(p.name)}</strong>
                  </div>
                  <strong class="font-display crimson">${p.score} 分</strong>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </div>`;

    const tieBtn = document.getElementById('btnOpenTieWheel');
    const tieBtn2 = document.getElementById('btnOpenTieWheelInline');
    if (tieBtn) tieBtn.onclick = () => openTieWheelOverlay();
    if (tieBtn2) tieBtn2.onclick = () => openTieWheelOverlay();
    const goTop5 = document.getElementById('btnStartTop5');
    if (goTop5) goTop5.onclick = () => hostAct({ action: 'startTop5Pick' });
  }

  // =========================================================================
  // PERSISTENT WHEEL OVERLAY (Mounted OUTSIDE #stage — SSE-Immune!)
  // =========================================================================
  function openFateWheelOverlay() {
    wheelMode = 'fate';
    wheelSpinning = false;
    wheelHitIdx = -1;
    const slices = (state?.fate?.wheelSlices || []).map((s) => ({
      label: s.label,
      short: s.short,
      color: s.color,
      desc: s.desc
    }));
    wheelCurrentSlices = slices;

    document.getElementById('wheelEyebrow').textContent = 'PHASE 05 · POINT-CHAOS ROULETTE';
    document.getElementById('wheelTitle').textContent = '🎡 命運積分逆轉轉盤';
    document.getElementById('wheelOverlay').classList.remove('hidden');

    const canvas = document.getElementById('wheelCanvas');
    requestAnimationFrame(() => {
      if (window.FX) window.FX.drawWheel(canvas, slices, canvas._fxWheelAngle || 0, 0);
    });
    updateFateWheelOverlayUI();
  }

  function updateFateWheelOverlayUI() {
    if (wheelMode !== 'fate' || !state) return;
    const f = state.fate || {};
    const ws = f.wheelState;
    const doneRounds = f.wheelRound || 0;
    const totalRounds = f.wheelTotalRounds || 3;
    const slices = f.wheelSlices || [];
    const maxRounds = Math.max(totalRounds, slices.length || 6);

    const legendEl = document.getElementById('wheelLegend');
    if (legendEl) {
      legendEl.innerHTML = slices.map((s, idx) => `
        <div class="wheel-legend-item ${wheelHitIdx === idx ? 'is-hit' : ''}">
          <span class="wheel-dot" style="background:${esc(s.color)};"></span>
          <div>
            <strong>${esc(s.label)}</strong>
            <div class="xs muted">${esc(s.desc)}</div>
          </div>
        </div>`).join('');
    }

    const footerEl = document.getElementById('wheelFooter');
    if (!footerEl) return;

    if (wheelSpinning) {
      footerEl.innerHTML = `<div class="text-center gold" style="font-size:1.35rem;font-weight:900;padding:12px;">🔥 命運齒輪高速轉動中…全場屏息！</div>`;
      return;
    }

    if (ws && ws.applied && ws.resultText && wheelHitIdx >= 0) {
      footerEl.innerHTML = `
        <div style="padding:14px 16px;border-radius:16px;background:#FFF4D2;border:2.5px solid var(--crimson);margin-bottom:10px;">
          <div class="small crimson" style="font-weight:900;">🎉 轉盤結果（第 ${doneRounds} / ${totalRounds} 局）</div>
          <div style="font-size:1.1rem;font-weight:900;margin-top:4px;">${esc(ws.resultText)}</div>
        </div>
        <div class="flex flex-wrap gap-sm">
          ${doneRounds < totalRounds
            ? `<button class="btn btn-gold btn-lg" style="flex:1;" id="btnSpinFateAgain">🎡 啟動第 ${doneRounds + 1} / ${totalRounds} 局轉盤！</button>`
            : `<button class="btn btn-primary btn-lg" style="flex:1;" id="btnWheelDoneClose">✅ ${totalRounds} 局完成！返回清算秘密詛咒</button>
               ${totalRounds < maxRounds ? `<button class="btn btn-gold btn-lg" id="btnAddFateWheel">➕ 加轉 1 局！</button>` : ''}`}
        </div>`;
      const spA = document.getElementById('btnSpinFateAgain');
      if (spA) spA.onclick = () => triggerFateWheelSpin();
      const cl = document.getElementById('btnWheelDoneClose');
      if (cl) cl.onclick = () => closeWheelOverlay();
      const addW = document.getElementById('btnAddFateWheel');
      if (addW) addW.onclick = () => hostAct({ action: 'addExtraFateWheel' });
      return;
    }

    footerEl.innerHTML = `
      <div class="flex flex-wrap gap-sm">
        ${doneRounds < totalRounds
          ? `<button class="btn btn-primary btn-xl" style="flex:1;" id="btnSpinFateNow">
               🎡 啟動積分逆轉轉盤（第 ${doneRounds + 1} / ${totalRounds} 局）
             </button>`
          : `<button class="btn btn-primary btn-lg" style="flex:1;" id="btnWheelDoneClose2">✅ ${totalRounds} 局完成！返回清算秘密詛咒</button>
             ${totalRounds < maxRounds ? `<button class="btn btn-gold btn-lg" id="btnAddFateWheel2">➕ 加轉 1 局！</button>` : ''}`}
      </div>`;
    const sp = document.getElementById('btnSpinFateNow');
    if (sp) sp.onclick = () => triggerFateWheelSpin();
    const cl2 = document.getElementById('btnWheelDoneClose2');
    if (cl2) cl2.onclick = () => closeWheelOverlay();
    const addW2 = document.getElementById('btnAddFateWheel2');
    if (addW2) addW2.onclick = () => hostAct({ action: 'addExtraFateWheel' });
  }

  async function triggerFateWheelSpin() {
    if (wheelSpinning) return;
    wheelSpinning = true;
    wheelHitIdx = -1;
    updateFateWheelOverlayUI();
    playSfx('drumroll');

    const res = await hostAct({ action: 'spinFateWheel' });
    if (!res || !res.ok || res.sliceIdx === undefined) {
      wheelSpinning = false;
      updateFateWheelOverlayUI();
      return;
    }

    const canvas = document.getElementById('wheelCanvas');
    const slices = state?.fate?.wheelSlices || wheelCurrentSlices;
    wheelCtrl = window.FX.spinWheel(canvas, slices, res.sliceIdx, async () => {
      wheelSpinning = false;
      wheelHitIdx = res.sliceIdx;
      playSfx('fanfare');
      fireConfetti(120);
      await hostAct({ action: 'applyFateWheel' });
      updateFateWheelOverlayUI();
    });
  }

  // --- Tie-Breaker Wheel Overlay ---
  function openTieWheelOverlay() {
    const tb = state?.fate?.tieBreaker;
    if (!tb || !tb.tiedNames?.length) return;
    wheelMode = 'tie';
    wheelSpinning = false;
    wheelHitIdx = -1;
    wheelTieResultText = '';
    const palette = ['#C82333', '#1F6F54', '#D49B35', '#2B5B84', '#8B2635', '#2E5E4E'];
    wheelCurrentSlices = tb.tiedNames.map((name, i) => ({
      label: `⚡ ${name}`,
      color: palette[i % palette.length],
      playerId: tb.tiedIds[i]
    }));

    document.getElementById('wheelEyebrow').textContent = 'SUDDEN-DEATH TIE-BREAKER';
    document.getElementById('wheelTitle').textContent = '⚡ 同分生死抽籤轉盤';
    document.getElementById('wheelOverlay').classList.remove('hidden');

    const canvas = document.getElementById('wheelCanvas');
    requestAnimationFrame(() => {
      if (window.FX) window.FX.drawWheel(canvas, wheelCurrentSlices, canvas._fxWheelAngle || 0, 0);
    });
    updateTieWheelOverlayUI();
  }

  function updateTieWheelOverlayUI() {
    if (wheelMode !== 'tie' || !state) return;
    const tb = state.fate?.tieBreaker;
    const legendEl = document.getElementById('wheelLegend');
    if (legendEl) {
      legendEl.innerHTML = wheelCurrentSlices.map((s, idx) => `
        <div class="wheel-legend-item ${wheelHitIdx === idx ? 'is-hit' : ''}">
          <span class="wheel-dot" style="background:${esc(s.color)};"></span>
          <div><strong>${esc(s.label)}</strong>${wheelHitIdx === idx ? ' <span class="rank-crown rank-1">👑 抽中勝出！</span>' : ''}</div>
        </div>`).join('');
    }
    const footerEl = document.getElementById('wheelFooter');
    if (!footerEl) return;

    if (wheelSpinning) {
      footerEl.innerHTML = `<div class="text-center crimson" style="font-size:1.3rem;font-weight:900;padding:12px;">⚡ 生死轉盤飛速旋轉中！誰能搶下優先順位？</div>`;
      return;
    }

    if (wheelTieResultText) {
      footerEl.innerHTML = `
        <div style="padding:14px 16px;border-radius:16px;background:#FFF4D2;border:2.5px solid var(--gold);margin-bottom:10px;">
          <strong style="font-size:1.1rem;">${esc(wheelTieResultText)}</strong>
        </div>
        <button class="btn btn-primary btn-lg btn-block" id="btnCloseTieDone">✅ 確認順位並返回</button>`;
      document.getElementById('btnCloseTieDone').onclick = () => closeWheelOverlay();
      return;
    }

    footerEl.innerHTML = `
      <p class="small muted mb-sm">${esc(tb?.reason || '同分抽籤決定優先順位')}</p>
      <button class="btn btn-gold btn-xl btn-block" id="btnSpinTieNow">⚡ 啟動同分生死抽籤轉盤！</button>`;
    document.getElementById('btnSpinTieNow').onclick = () => triggerTieWheelSpin();
  }

  async function triggerTieWheelSpin() {
    if (wheelSpinning) return;
    wheelSpinning = true;
    wheelHitIdx = -1;
    updateTieWheelOverlayUI();
    playSfx('drumroll');

    // Resolve on server first so visual wheel lands 100% accurately on the official winner!
    await hostAct({ action: 'resolveTieBreaker' });
    // Fetch fresh state immediately to get official winnerOrder[0]
    let latestState = state;
    try {
      latestState = await (await fetch('/api/state?role=host')).json();
    } catch (_) {}
    const winnerId = latestState?.fate?.tieBreaker?.winnerOrder?.[0];
    const winnerNames = latestState?.fate?.tieBreaker?.winnerNames || [];
    const targetIdx = Math.max(0, wheelCurrentSlices.findIndex((s) => s.playerId === winnerId));

    const canvas = document.getElementById('wheelCanvas');
    wheelCtrl = window.FX.spinWheel(canvas, wheelCurrentSlices, targetIdx, () => {
      wheelSpinning = false;
      wheelHitIdx = targetIdx;
      wheelTieResultText = `👑 抽籤勝出順位：${winnerNames.join(' ➔ ')}！`;
      playSfx('fanfare');
      fireConfetti(130);
      updateTieWheelOverlayUI();
    });
  }

  function closeWheelOverlay() {
    if (wheelSpinning) return;
    if (wheelCtrl && typeof wheelCtrl.cancel === 'function') wheelCtrl.cancel();
    wheelMode = null;
    wheelHitIdx = -1;
    document.getElementById('wheelOverlay').classList.add('hidden');
  }

  // =========================================================================
  // STAGE 9: TOP-5 PICK (Phase 06 — Sequential 5-Pick-1 + Remaining Cascade)
  // =========================================================================
  function renderTop5Pick(el) {
    const t5 = state.top5Pick || {};
    const queue = t5.queue || [];
    const candidates = t5.candidates || [];
    const history = t5.history || [];

    // Trigger celebration when a new pick arrives
    if (t5.lastPickEvent && t5.lastPickEvent.ts && t5.lastPickEvent.ts !== lastPickEventTs) {
      lastPickEventTs = t5.lastPickEvent.ts;
      playSfx('giftOpen');
      fireConfetti(110);
      toast(`🎁 第 ${t5.lastPickEvent.rank} 名【${t5.lastPickEvent.playerName}】鎖定盲盒 #${pad2(t5.lastPickEvent.giftNum)}！`);
    }

    // Trigger cascade sound once when remainingAssigned becomes true
    const cascadeKey = t5.remainingAssigned ? (t5.remainingResults || []).map((r) => r.giftNum).join(',') : '';
    const playCascadeAnim = Boolean(cascadeKey && cascadeKey !== lastRemainingCascadeKey);
    if (playCascadeAnim) {
      lastRemainingCascadeKey = cascadeKey;
      fireConfetti(140);
      playSfx('fanfare');
    }

    const tierPlan = Array.isArray(t5.tierPlan) && t5.tierPlan.length
      ? t5.tierPlan
      : (t5.topK === 3 ? [5, 4, 3] : [5, 4, 4, 3, 3]);

    const queueHtml = `
      <div class="top5-queue">
        ${queue.map((q, idx) => {
          const isActive = !t5.allTopKPicked && idx === t5.currentIndex;
          const isDone = Boolean(q.pickedGiftNum);
          const qLimit = q.candidateLimit || tierPlan[idx] || 3;
          const tierText = q.rank === 1 ? `${qLimit}選1+換批` : `${qLimit}選1`;
          return `
            <div class="queue-pill ${isActive ? 'is-active' : isDone ? 'is-done' : ''}" data-player-id="${esc(q.playerId)}">
              ${avatarHtml(q, 38)}
              <div style="min-width:0;flex:1;">
                <div class="flex" style="gap:6px;flex-wrap:wrap;">
                  <span class="tier-pill ${q.rank === 1 ? 'is-top1' : ''}">第 ${q.rank} 名 · ${tierText}</span>
                  <strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(q.playerName)}</strong>
                </div>
                <div class="xs ${isActive ? 'crimson' : isDone ? 'holly' : 'muted'}" style="font-weight:900;margin-top:3px;">
                  ${isDone ? `🎀 已鎖定 #${pad2(q.pickedGiftNum)}` : isActive ? '👑 正在挑選盲盒…' : '等待選禮中'}
                </div>
              </div>
            </div>`;
        }).join('')}
      </div>`;

    let mainBody = '';
    if (!t5.allTopKPicked) {
      const pickerRank = (t5.currentIndex || 0) + 1;
      const limit = t5.currentCandidateLimit || tierPlan[t5.currentIndex || 0] || candidates.length || 3;
      const colCount = Math.min(5, Math.max(3, candidates.length || limit));
      mainBody = `
        <div class="card">
          <div class="stage-head-row">
            <div>
              <div class="phase-eyebrow">PHASE 06 · PRIVILEGED ACCESS · 階梯式盲盒挑禮（5選1 → 4選1 → 3選1）</div>
              <h2>👑 輪到第 ${pickerRank} 名【<span class="crimson">${esc(t5.currentPickerName)}</span>】優先挑禮！（專屬特權：${limit} 選 1${t5.canReroll ? ' ＋ 1次換批' : ''}）</h2>
              <p class="muted">以下 ${candidates.length} 份神祕禮物檔案已自動排除本人禮物！參考「份量 × 使用情境 × 一句線索」，可由得主手機選擇或主持人直接按下鎖定！</p>
            </div>
            <div class="flex flex-wrap gap-sm">
              ${t5.canReroll ? `<button class="btn btn-gold" id="btnTop5Reroll">🎲 換一批盲盒（剩 1 次）</button>` : ''}
              ${hasBots() ? `<button class="btn btn-ghost btn-sm" id="btnSimTop5">🤖 模擬此位選禮</button>` : ''}
            </div>
          </div>

          <div class="mystery-grid cols-${colCount}">
            ${candidates.map((c) => `
              <div class="mystery-box-card" data-pick-card="${esc(c.id)}" role="button" tabindex="0" aria-label="鎖定神祕盲盒 #${pad2(c.num)}">
                <img src="${esc(giftImg(c.num))}" class="mystery-box-img" alt="神秘盲盒 #${pad2(c.num)}" />
                <span class="gift-ticket">#${pad2(c.num)}</span>
                ${dossierTagsHtml(c, false)}
                ${dossierQuoteHtml(c.hint, '神祕包裝，等有緣人揭曉！', false)}
                <button type="button" class="btn btn-primary btn-sm btn-block mystery-lock-btn" data-pick-gift="${esc(c.id)}">
                  🎁 鎖定 #${pad2(c.num)}
                </button>
              </div>`).join('')}
          </div>

          ${history.length ? `
            <div class="mt-md">
              <div class="small muted" style="font-weight:800;margin-bottom:6px;">🎀 已鎖定盲盒展示架：</div>
              <div class="claimed-shelf">
                ${history.map((h) => `
                  <div class="claimed-chip">
                    <img src="${esc(giftImg(h.giftNum))}" alt="" />
                    <span>#${h.rank} ${esc(h.playerName)}</span>
                    <span class="mini-num-tag">#${pad2(h.giftNum)}</span>
                    ${h.giftWeight ? `<span class="dossier-pill-weight" style="padding:2px 7px;font-size:0.72rem;">${esc(h.giftWeight)}</span>` : ''}
                    ${h.giftScene ? `<span class="dossier-pill-scene" style="padding:2px 7px;font-size:0.72rem;">${esc(h.giftScene)}</span>` : ''}
                  </div>`).join('')}
              </div>
            </div>` : ''}
        </div>`;
    } else if (!t5.remainingAssigned) {
      const offsiteList = getOffsite();
      const offsiteNames = offsiteList.map((o) => o.name).join('、');
      mainBody = `
        <div class="card text-center" style="padding:36px 28px;">
          <div class="phase-eyebrow" style="justify-content:center;">ALL TOP-${t5.topK} PICKED!</div>
          <h2 style="font-size:2.1rem;font-weight:900;margin-bottom:10px;">🎉 前 ${t5.topK} 名神秘盲盒全數鎖定完畢！</h2>
          <p class="muted" style="font-size:1.1rem;max-width:700px;margin:0 auto 18px;">
            接下來由系統為其餘 <strong>${t5.remainingCount} 位同仁</strong>（${offsiteList.length ? `含 ${offsiteList.length} 位駐點／外點：${esc(offsiteNames)}` : '全體剩餘現場同仁'}）執行<strong>零自抽隨機拉霸配對</strong>，數學保證 100% 絕不抽到自己！
          </p>

          ${history.length ? `
            <div class="claimed-shelf" style="justify-content:center;margin-bottom:24px;">
              ${history.map((h) => `
                <div class="claimed-chip">
                  <img src="${esc(giftImg(h.giftNum))}" alt="" />
                  <span>👑 #${h.rank} ${esc(h.playerName)}</span>
                  <span class="mini-num-tag">#${pad2(h.giftNum)}</span>
                </div>`).join('')}
            </div>` : ''}

          <button class="btn btn-primary btn-xl" id="btnAssignRemaining" style="font-size:1.3rem;padding:20px 42px;">
            🎰 啟動其餘全員隨機配對（保證 0 自抽）
          </button>
        </div>`;
    } else {
      const results = t5.remainingResults || [];
      const offsiteCount = getOffsite().length;
      mainBody = `
        <div class="card">
          <div class="stage-head-row">
            <div>
              <div class="phase-eyebrow">ZERO-SELF-GIFT CASCADE COMPLETE</div>
              <h2>🎰 全員 ${state.players.length} 份神秘盲盒配對完成！（0 人自抽 ✓）</h2>
              <p class="muted">前 ${t5.topK} 名自選盲盒與其餘 ${results.length} 位${offsiteCount ? `（含 ${offsiteCount} 位外點）` : ''}皆已安全鎖定！下一步總揭曉誰是送禮人！</p>
            </div>
            <button class="btn btn-primary btn-xl" id="btnToUnbox">🎁 進入 PHASE 07：大開箱與送禮人總揭曉 →</button>
          </div>

          <div class="gift-board">
            ${results.map((r, idx) => `
              <div class="gift-board-card ${r.isOffsite ? 'offsite' : ''} is-cascade" style="animation-delay:${Math.min(idx * 90, 1400)}ms;">
                <div class="flex-between">
                  <strong>${esc(r.playerName)}</strong>
                  ${r.isOffsite ? '<span class="badge-offsite">🛰️ 外點</span>' : `<span class="tag tag-holly">現場 #${r.rank}</span>`}
                </div>
                <div class="flex-center" style="gap:12px;padding:6px 0;">
                  <img src="${esc(giftImg(r.giftNum))}" style="width:62px;height:62px;border-radius:12px;object-fit:contain;" alt="" />
                  <div>
                    <span class="gift-ticket">#${pad2(r.giftNum)}</span>
                  </div>
                </div>
                ${dossierTagsHtml(r, true)}
                ${r.hint ? dossierQuoteHtml(r.hint, '', true) : ''}
              </div>`).join('')}
          </div>
        </div>`;
    }

    el.innerHTML = `${queueHtml}${mainBody}`;

    // Bind events (clicking card OR lock button locks cleanly without double-firing)
    let pickLocked = false;
    const triggerPick = (cardEl, gid) => {
      if (pickLocked || !gid) return;
      pickLocked = true;
      el.querySelectorAll('[data-pick-gift]').forEach((b) => { b.disabled = true; });
      if (cardEl) cardEl.classList.add('is-shaking');
      playSfx('giftShake');
      setTimeout(() => {
        hostAct({ action: 'top5PickGift', giftId: gid });
      }, 360);
    };

    el.querySelectorAll('[data-pick-card]').forEach((card) => {
      const gid = card.dataset.pickCard;
      card.onclick = () => triggerPick(card, gid);
      card.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerPick(card, gid);
        }
      };
    });
    el.querySelectorAll('[data-pick-gift]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        triggerPick(btn.closest('.mystery-box-card'), btn.dataset.pickGift);
      };
    });
    const rerollBtn = document.getElementById('btnTop5Reroll');
    if (rerollBtn) rerollBtn.onclick = () => hostAct({ action: 'top5Reroll' });
    const simTop5 = document.getElementById('btnSimTop5');
    if (simTop5) simTop5.onclick = () => hostAct({ action: 'simulateBots' });
    const assignBtn = document.getElementById('btnAssignRemaining');
    if (assignBtn) assignBtn.onclick = () => hostAct({ action: 'assignRemainingRandom' });
    const toUnbox = document.getElementById('btnToUnbox');
    if (toUnbox) toUnbox.onclick = () => hostAct({ action: 'startUnbox' });
  }

  // =========================================================================
  // STAGE 10: UNBOX & DONOR REVEAL (Phase 07)
  // =========================================================================
  function renderUnbox(el) {
    const revealed = Boolean(state.giftsRevealed);
    const topK = state.top5Pick?.topK || state.topPickCount || 5;
    const orderedPlayers = [...state.players].sort((a, b) => (a.isOffsite ? 1 : 0) - (b.isOffsite ? 1 : 0) || (a.rank || 999) - (b.rank || 999));

    el.innerHTML = `
      <div class="card">
        <div class="stage-head-row">
          <div>
            <div class="phase-eyebrow">PHASE 07 · MASTER KEY DECRYPT · 總揭曉與開箱</div>
            <h2>🎁 全場 ${state.players.length} 份聖誕禮物大開箱！</h2>
            <p class="muted">
              ${revealed
                ? '🎉 神秘送禮人已全體公開！請大家去角落抱回貼著「送禮人名字」的禮物，並可於下方即時登錄拆開的內容物！'
                : '全員都已拿到專屬禮物代號！準備好倒數三、二、一，按下右側金色按鈕總揭曉所有神秘送禮人！'}
            </p>
          </div>
          <div class="flex flex-wrap gap-sm">
            ${revealed
              ? `<span class="rank-crown rank-1" style="padding:10px 18px;font-size:1rem;">✨ 神秘送禮人已全數揭曉！</span>`
              : ''}
            <button class="btn btn-primary btn-lg" id="btnToReport">🏆 前往終局總結戰報 →</button>
          </div>
        </div>

        ${!revealed ? `
          <div class="text-center mb-md" style="padding:20px;border-radius:20px;background:linear-gradient(135deg,#FFF8DC,#FBE09B);border:3px solid var(--gold);box-shadow:0 10px 28px var(--gold-glow);">
            <div style="font-size:1.1rem;font-weight:900;color:var(--ink);margin-bottom:10px;">🥁 目前大家只知道抽到的「禮物代號 #XX」，還不知道是誰送的！準備好全場一起倒數了嗎？</div>
            <button class="btn btn-gold btn-xl" id="btnRevealDonors" style="font-size:1.25rem;padding:16px 34px;">✨ 倒數 3、2、1 ➔ 揭曉所有神秘送禮人！</button>
          </div>` : ''}

        <div class="gift-board">
          ${orderedPlayers.map((p) => {
            const g = state.gifts.find((x) => x.ownerId === p.id);
            const isTop = !p.isOffsite && p.rank <= topK;
            return `
              <div class="gift-board-card ${p.isOffsite ? 'offsite' : isTop ? 'is-top5' : ''}">
                <div class="flex-between">
                  <div class="flex" style="gap:7px;min-width:0;">
                    ${avatarHtml(p, 30)}
                    <div style="min-width:0;">
                      <div class="xs muted" style="font-weight:800;line-height:1;">🙋 收到禮物（得主）</div>
                      <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)}</strong>
                    </div>
                  </div>
                  ${p.isOffsite ? '<span class="badge-offsite">🛰️ 外點</span>' : isTop ? `<span class="rank-crown">#${p.rank}</span>` : `<span class="tag tag-holly">#${p.rank}</span>`}
                </div>

                ${g ? `
                  <div class="flex-center" style="gap:10px;padding:4px 0;">
                    <img src="${esc(giftImg(g.num))}" style="width:58px;height:58px;border-radius:12px;object-fit:contain;" alt="" />
                    <span class="gift-ticket">#${pad2(g.num)}</span>
                  </div>
                  ${dossierTagsHtml(g, true)}
                  ${g.hint ? dossierQuoteHtml(g.hint, '', true) : ''}
                  <div class="text-center" style="padding:10px 8px;border-radius:12px;background:${revealed ? 'linear-gradient(135deg,#DCF4EA,#FFF7DC)' : 'rgba(36,23,18,0.06)'};border:2px solid ${revealed ? 'var(--holly)' : '#DEC8A4'};">
                    ${revealed
                      ? `<div class="xs holly" style="font-weight:900;">🎁 這份禮物是誰送的？</div>
                         <div style="font-size:1.15rem;font-weight:900;color:var(--ink);margin-top:2px;">送禮人：【${esc(g.donorName)}】</div>`
                      : `<span class="xs muted" style="font-weight:800;">🔒 按上方金色按鈕揭曉送禮人</span>`}
                  </div>
                  <form class="unbox-inline-row" data-unbox-form="${esc(g.id)}">
                    <input type="text" data-unbox-input="${esc(g.id)}" value="${esc(g.name || '')}" placeholder="輸入開箱禮物內容…" maxlength="40" />
                    <button type="submit" class="btn btn-holly btn-sm" style="padding:6px 10px;min-height:34px;">儲存</button>
                  </form>` : `<div class="muted small text-center">尚未配對禮物</div>`}
              </div>`;
          }).join('')}
        </div>
      </div>`;

    const revBtn = document.getElementById('btnRevealDonors');
    if (revBtn) {
      revBtn.onclick = () => {
        playSfx('fanfare');
        fireConfetti(170);
        hostAct({ action: 'revealGiftDonors' });
      };
    }
    document.getElementById('btnToReport').onclick = () => hostAct({ action: 'startReport' });

    el.querySelectorAll('[data-unbox-form]').forEach((form) => {
      form.onsubmit = (e) => {
        e.preventDefault();
        const gid = form.dataset.unboxForm;
        const input = form.querySelector('[data-unbox-input]');
        if (input) {
          input.blur();
          hostAct({ action: 'logGiftName', giftId: gid, name: input.value });
          toast('🎁 已登錄禮物內容！');
        }
      };
    });
  }

  // =========================================================================
  // STAGE 11: FINAL REPORT (Grand Podium + Full Table + 4 Offsite Recap + Copy/CSV)
  // =========================================================================
  function renderReport(el) {
    const onsite = getOnsite().sort((a, b) => (a.rank || 999) - (b.rank || 999));
    const offsite = getOffsite();
    const allOrdered = [...onsite, ...offsite];
    const [p1, p2, p3] = onsite;
    const enemy = state.players.find((p) => p.id === state.curse.publicEnemyId);
    const collisions = (state.selfCollisions || []).length;

    el.innerHTML = `
      <div class="card">
        <div class="stage-head-row">
          <div class="stage-title-group">
            <img src="/assets/art-podium.png" class="stage-art-badge" style="width:170px;height:98px;" alt="聖誕頒獎台" />
            <div>
              <div class="phase-eyebrow">FINAL · INTEGRITY AUDIT · 昕恩資安 115年度 聖誕交換禮物派對</div>
              <h2>🏆 終局榮耀總結與完整交換禮物總表</h2>
              <div class="flex flex-wrap gap-sm mt-sm">
                <span class="sec-badge">🛡️ SHA-256 零自抽完整性驗證：${collisions === 0 ? 'PASSED (0 Collisions)' : `WARNING (${collisions} Collisions)`}</span>
                ${enemy ? `<span class="tag tag-crimson">💀 全場公敵：${esc(enemy.name)}（被密告 ${enemy.cursedCount} 次）</span>` : ''}
                <span class="tag tag-gold">📱 全體同仁手機已生成紀念戰報卡 PNG！</span>
              </div>
            </div>
          </div>
          <div class="flex flex-wrap gap-sm">
            <button class="btn btn-primary btn-lg" id="btnCopyReport">📋 複製群組戰報（含外點明細）</button>
            <button class="btn btn-gold btn-lg" id="btnExportCsv">📥 匯出 CSV</button>
          </div>
        </div>

        ${p1 ? `
          <div class="podium-stage">
            <div class="podium-col rank-2">
              ${p2 ? `${avatarHtml(p2, 54)}<strong>${esc(p2.name)}</strong><div class="podium-base"><div>🥈 第 2 名</div><div class="font-display" style="font-size:1.35rem;">${p2.score} 分</div></div>` : ''}
            </div>
            <div class="podium-col rank-1">
              ${avatarHtml(p1, 68)}<strong style="font-size:1.15rem;">👑 ${esc(p1.name)}</strong>
              <div class="podium-base">
                <div style="font-size:1.1rem;">🥇 總冠軍</div>
                <div class="font-display crimson" style="font-size:1.7rem;">${p1.score} 分</div>
                ${p1.wonGift ? `<div class="xs mt-sm">🎁 挑中 #${pad2(p1.wonGift.num)}（${esc(p1.wonGift.donorName || '')}）</div>` : ''}
              </div>
            </div>
            <div class="podium-col rank-3">
              ${p3 ? `${avatarHtml(p3, 50)}<strong>${esc(p3.name)}</strong><div class="podium-base"><div>🥉 第 3 名</div><div class="font-display" style="font-size:1.25rem;">${p3.score} 分</div></div>` : ''}
            </div>
          </div>` : ''}
      </div>

      <!-- Dedicated 4 Offsite Summary Card (Screenshot-Ready for Group Chat!) -->
      <div class="offsite-summary-card">
        <div class="flex-between mb-md">
          <div>
            <div class="phase-eyebrow" style="color:var(--ice-dark);">OFFSITE VPN RECAP · 寄送與回報專用</div>
            <h3 style="font-size:1.45rem;font-weight:900;">🛰️ 駐點／遠端節點 (VPN) · ${offsite.length} 人專屬交換禮物摘要</h3>
          </div>
          <span class="badge-offsite">📸 適合直接截圖貼到公司群組</span>
        </div>
        <div class="grid-4">
          ${offsite.map((o) => {
            const wg = o.wonGift;
            return `
              <div style="background:#FFFFFF;border:2px solid var(--ice);border-radius:16px;padding:14px;color:var(--ink);display:flex;flex-direction:column;gap:8px;">
                <div class="flex-between">
                  <strong style="font-size:1.08rem;">🛰️ ${esc(o.name)}</strong>
                  <span class="mini-num-tag">帶來 #${o.ownGiftNum ? pad2(o.ownGiftNum) : '--'}</span>
                </div>
                <div class="flex" style="gap:10px;padding:4px 0;">
                  ${wg ? `<img src="${esc(giftImg(wg.num))}" style="width:52px;height:52px;border-radius:10px;object-fit:contain;" alt="" />` : ''}
                  <div>
                    <div class="xs muted">抽到的禮物：</div>
                    <div class="font-display crimson" style="font-size:1.35rem;font-weight:900;">${wg ? '#' + pad2(wg.num) : '-'}</div>
                    <div class="small holly" style="font-weight:900;">送禮人：${wg && wg.donorName ? esc(wg.donorName) : '—'}</div>
                  </div>
                </div>
                ${wg ? dossierTagsHtml(wg, true) : ''}
                ${wg && wg.hint ? dossierQuoteHtml(wg.hint, '', true) : ''}
                <div class="xs muted" style="border-top:1px dashed #CCE2EE;padding-top:6px;">
                  內容物：<strong>${wg && wg.name ? esc(wg.name) : '待開箱回報'}</strong>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>

      <!-- Full Exchange Gift Master Table -->
      <div class="card">
        <h3 style="font-size:1.35rem;font-weight:900;margin-bottom:12px;">📋 完整交換禮物對照總表（全體 ${allOrdered.length} 人）</h3>
        <div class="table-wrap">
          <table class="report-table">
            <thead>
              <tr>
                <th>名次</th>
                <th>姓名</th>
                <th>身分</th>
                <th>自己帶來的禮物編號</th>
                <th>抽到的禮物編號</th>
                <th>神祕檔案線索</th>
                <th>送禮人</th>
                <th>內容物</th>
              </tr>
            </thead>
            <tbody>
              ${allOrdered.map((p) => {
                const wg = p.wonGift;
                return `
                  <tr class="${p.isOffsite ? 'row-offsite' : ''}">
                    <td><strong>${p.isOffsite ? '—' : `#${p.rank}`}</strong></td>
                    <td><div class="flex" style="gap:8px;">${avatarHtml(p, 28)}<strong>${esc(p.name)}</strong></div></td>
                    <td>${p.isOffsite ? '<span class="badge-offsite">🛰️ 外點</span>' : `<span class="tag tag-holly">🎄 現場 (${p.score}分)</span>`}</td>
                    <td><span class="mini-num-tag">${p.ownGiftNum ? '#' + pad2(p.ownGiftNum) : '-'}</span></td>
                    <td><strong class="font-display crimson" style="font-size:1.1rem;">${wg ? '#' + pad2(wg.num) : '-'}</strong></td>
                    <td style="min-width:190px;">
                      ${wg && (wg.weight || wg.scene || wg.hint)
                        ? `<div style="display:flex;flex-direction:column;gap:4px;">
                            ${dossierTagsHtml(wg, true)}
                            ${wg.hint ? `<span class="xs" style="color:var(--ink);font-weight:800;">「${esc(wg.hint)}」</span>` : ''}
                           </div>`
                        : '<span class="xs muted">—</span>'}
                    </td>
                    <td><strong class="holly">${wg && wg.donorName ? `🎁 ${esc(wg.donorName)}` : '<span class="muted">未揭曉</span>'}</strong></td>
                    <td>${wg && wg.name ? esc(wg.name) : '<span class="muted">未登錄</span>'}</td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById('btnCopyReport').onclick = async () => {
      const lines = [
        '🎄✨【昕恩科技 115年度 聖誕交換禮物派對 · 終局總戰報】✨🎄',
        p1 ? `👑 積分總冠軍：${p1.name}（${p1.score} 分）` : '',
        enemy ? `💀 全場公敵：${enemy.name}（被密告 ${enemy.cursedCount} 次）` : '',
        '━━━━━━━━━━━━━━━━━━━━━━',
        `🛰️【駐點／外點 ${offsite.length} 人專屬明細】`
      ].filter(Boolean);

      offsite.forEach((o) => {
        const wg = o.wonGift;
        lines.push(`• ${o.name}（帶來 #${o.ownGiftNum ? pad2(o.ownGiftNum) : '--'}）➔ 抽到 #${wg ? pad2(wg.num) : '--'}【${wg?.donorName || '?'} 的禮物】${wg?.name ? `（${wg.name}）` : ''}`);
      });

      lines.push('━━━━━━━━━━━━━━━━━━━━━━', '📋【全體交換禮物完整對照表】');
      allOrdered.forEach((p) => {
        const wg = p.wonGift;
        const tag = p.isOffsite ? '[🛰️外點]' : `[#${p.rank}]`;
        lines.push(`${tag} ${p.name}（帶來 #${p.ownGiftNum ? pad2(p.ownGiftNum) : '--'}）➔ 抽到 #${wg ? pad2(wg.num) : '--'}【拿 ${wg?.donorName || '?'} 的禮物】${wg?.name ? ' · ' + wg.name : ''}`);
      });

      const ok = await copyReportText(lines.join('\n'));
      if (ok) {
        playSfx('win');
        toast(`📋 已複製完整群組戰報（含外點 ${offsite.length} 人明細）！`);
      } else {
        toast('⚠️ 瀏覽器不支援自動複製，請改用匯出 CSV');
      }
    };

    document.getElementById('btnExportCsv').onclick = () => {
      const rows = [['名次', '姓名', '身分', '總分', '自己帶來的禮物編號', '抽到的禮物編號', '送禮人', '內容物']];
      allOrdered.forEach((p) => {
        const wg = p.wonGift;
        rows.push([
          p.isOffsite ? '外點' : p.rank,
          p.name,
          p.isOffsite ? '駐點/外點' : '現場',
          p.isOffsite ? '' : p.score,
          p.ownGiftNum ? '#' + pad2(p.ownGiftNum) : '',
          wg ? '#' + pad2(wg.num) : '',
          wg && wg.donorName ? wg.donorName : '',
          wg && wg.name ? wg.name : ''
        ]);
      });
      const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      a.download = `昕恩科技_115年度_聖誕交換禮物總表_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      playSfx('win');
      toast('📥 已匯出 Excel CSV 總表！');
    };
  }

  // =========================================================================
  // HOST DRAWER (H Key — Protected Against SSE Input Wipes!)
  // =========================================================================
  function renderDrawer(force = false) {
    const el = document.getElementById('hostDrawer');
    if (!el) return;
    el.classList.toggle('hidden', !drawerOpen);
    if (!drawerOpen || !state) return;

    // CRITICAL: Never wipe Host Drawer while user is typing in an input inside it!
    if (!force && el.contains(document.activeElement) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      return;
    }

    const onsite = getOnsite();
    const offsite = getOffsite();
    const canToggleOffsite = !['top5_pick', 'unbox', 'report'].includes(state.stage);
    const weightOpts = getWeightOptions();
    const sceneOpts = getSceneOptions();
    const key = [
      state.stage,
      state.topPickCount,
      state.fastTimerMode,
      state.durationPreset,
      state.autoBotEnabled,
      state.giftsRevealed,
      onsite.map((p) => `${p.id}:${p.name}:${p.score}`).join(','),
      offsite.map((o) => `${o.id}:${o.name}:${o.hasGiftHint ? 1 : 0}:${state.giftsRevealed ? (o.ownGiftNum || '') + ':' + (o.ownGiftWeight || '') + ':' + (o.ownGiftScene || '') + ':' + (o.ownGiftHint || '') : 'secret'}`).join(',')
    ].join('|');

    if (!force && key === lastDrawerKey) return;
    lastDrawerKey = key;

    el.innerHTML = `
      <div class="drawer-section">
        <div class="flex-between mb-sm">
          <strong class="gold">🎛️ 主持控制面板 (按 H 收合)</strong>
          <button class="btn btn-ghost btn-sm" id="drClose" type="button">✕</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:5px;">
          ${DRAWER_STAGES.map(([k, lbl]) => `
            <button type="button" class="btn ${state.stage === k ? 'btn-gold' : 'btn-ghost'} btn-sm" data-dr-stage="${k}" style="padding:5px 9px;min-height:30px;font-size:0.78rem;">
              ${lbl}
            </button>`).join('')}
        </div>
      </div>

      <div class="drawer-section">
        <strong class="small gold" style="display:block;margin-bottom:8px;">⚙️ 節奏與選禮設定</strong>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <button type="button" class="btn ${state.topPickCount === 5 ? 'btn-gold' : 'btn-ghost'} btn-sm" data-dr-topk="5">👑 前 5 名挑禮</button>
          <button type="button" class="btn ${state.topPickCount === 3 ? 'btn-gold' : 'btn-ghost'} btn-sm" data-dr-topk="3">👑 前 3 名挑禮</button>
          <button type="button" class="btn ${state.fastTimerMode ? 'btn-primary' : 'btn-ghost'} btn-sm" id="drFastTimer">⏩ 6秒快轉：${state.fastTimerMode ? '開' : '關'}</button>
          <button type="button" class="btn ${state.autoBotEnabled ? 'btn-holly' : 'btn-ghost'} btn-sm" id="drAutoBot">🤖 自動Bot：${state.autoBotEnabled ? '開' : '關'}</button>
        </div>
      </div>

      <div class="drawer-section">
        <div class="flex-between mb-sm">
          <strong class="small gold">🛰️ 駐點／遠端節點 (VPN)（${offsite.length} 人）</strong>
          <button type="button" class="btn btn-ice btn-sm" id="drAddOffsite" style="padding:4px 10px;min-height:28px;">+ 新增外點</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:240px;overflow-y:auto;padding-right:2px;">
          ${offsite.map((o) => `
            <div style="background:rgba(255,248,236,0.08);border:1px solid rgba(212,155,53,0.35);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:6px;">
              <div class="flex" style="gap:5px;">
                <span class="mini-num-tag">${state.giftsRevealed && o.ownGiftNum ? `#${pad2(o.ownGiftNum)}` : '🔒 密號'}</span>
                <input type="text" data-off-name="${esc(o.id)}" value="${esc(o.name)}" placeholder="姓名" maxlength="14" style="padding:5px 8px;font-size:0.84rem;flex:1;min-width:0;" />
                ${canToggleOffsite ? `<button type="button" class="btn btn-holly btn-sm" data-dr-toggle-offsite="${esc(o.id)}" title="切換為現場參與（保留原禮物密號）" style="padding:4px 7px;min-height:30px;font-size:0.74rem;white-space:nowrap;">🙋 改現場</button>` : ''}
                <button type="button" class="btn btn-ghost btn-sm" data-off-del="${esc(o.id)}" data-off-label="${esc(o.name)}" style="padding:4px 8px;min-height:30px;">✕</button>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;">
                <select data-off-weight="${esc(o.id)}" style="padding:5px 6px;font-size:0.78rem;width:100%;">
                  <option value="">${state.giftsRevealed ? '⚖️ 份量（未選）' : (o.hasGiftHint ? '⚖️ 覆蓋份量（保密中）' : '⚖️ 選擇份量')}</option>
                  ${weightOpts.map((w) => `<option value="${esc(w.label)}" ${state.giftsRevealed && o.ownGiftWeight === w.label ? 'selected' : ''}>${esc(w.label)}</option>`).join('')}
                </select>
                <select data-off-scene="${esc(o.id)}" style="padding:5px 6px;font-size:0.78rem;width:100%;">
                  <option value="">${state.giftsRevealed ? '🎯 情境（未選）' : (o.hasGiftHint ? '🎯 覆蓋情境（保密中）' : '🎯 選擇情境')}</option>
                  ${sceneOpts.map((sc) => `<option value="${esc(sc.label)}" ${state.giftsRevealed && o.ownGiftScene === sc.label ? 'selected' : ''}>${esc(sc.label)}</option>`).join('')}
                </select>
              </div>
              <input type="text" data-off-hint="${esc(o.id)}" value="${state.giftsRevealed ? esc(o.ownGiftHint || '') : ''}" placeholder="${o.hasGiftHint ? '📋 檔案已建（輸入新線索覆蓋，18字內）' : '💬 新增一句神祕線索（18字內）'}" maxlength="18" style="padding:5px 8px;font-size:0.8rem;width:100%;" />
            </div>`).join('')}
        </div>
      </div>

      <div class="drawer-section">
        <strong class="small gold" style="display:block;margin-bottom:6px;">👥 現場玩家管理（${onsite.length} 人 · 支援改外點或移出）</strong>
        <div style="display:flex;flex-direction:column;gap:5px;max-height:150px;overflow-y:auto;padding-right:2px;">
          ${onsite.length
            ? onsite.map((p) => `
                <div class="flex-between" style="padding:5px 8px;border-radius:10px;background:rgba(255,248,236,0.07);border:1px solid rgba(212,155,53,0.28);gap:6px;">
                  <span class="xs" style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)} <span class="gold">(${p.score}分)</span></span>
                  <div class="flex" style="gap:4px;flex-shrink:0;">
                    ${canToggleOffsite ? `<button type="button" class="btn btn-ice btn-sm" data-dr-toggle-offsite="${esc(p.id)}" title="切換為外點／未到場（保留原禮物密號）" style="padding:3px 7px;min-height:26px;font-size:0.72rem;">🛰️ 改外點</button>` : ''}
                    <button type="button" class="btn btn-ghost btn-sm" data-dr-kick="${esc(p.id)}" data-dr-kname="${esc(p.name)}" title="移出此玩家" style="padding:3px 7px;min-height:26px;font-size:0.72rem;">✕</button>
                  </div>
                </div>`).join('')
            : '<span class="xs muted">目前無現場玩家</span>'}
        </div>
      </div>

      <div class="drawer-section" style="display:flex;flex-direction:column;gap:7px;">
        <button type="button" class="btn btn-gold btn-sm" id="drDemo19">✨ 載入 19 人測試模擬（15現場+4外點）</button>
        <button type="button" class="btn btn-holly btn-sm" id="drSimRound">⚡ 模擬測試玩家完成本輪</button>
        <button type="button" class="btn btn-primary btn-sm" id="drNewRoom">🔄 開新房間（重置全部進度）</button>
      </div>`;

    document.getElementById('drClose').onclick = () => {
      drawerOpen = false;
      updateHud();
      renderDrawer();
    };
    el.querySelectorAll('[data-dr-stage]').forEach((b) => {
      b.onclick = () => hostAct({ action: 'setStage', stage: b.dataset.drStage });
    });
    el.querySelectorAll('[data-dr-topk]').forEach((b) => {
      b.onclick = () => hostAct({ action: 'setTopPickCount', count: Number(b.dataset.drTopk) });
    });
    document.getElementById('drFastTimer').onclick = () => hostAct({ action: 'toggleFastTimer' });
    document.getElementById('drAutoBot').onclick = () => hostAct({ action: 'toggleAutoBot' });
    document.getElementById('drAddOffsite').onclick = () => hostAct({ action: 'addOffsite' });

    el.querySelectorAll('[data-off-name]').forEach((inp) => {
      inp.onchange = () => {
        const pid = inp.dataset.offName;
        hostAct({ action: 'updateOffsite', playerId: pid, name: inp.value });
      };
    });
    el.querySelectorAll('[data-off-weight]').forEach((sel) => {
      sel.onchange = async () => {
        const pid = sel.dataset.offWeight;
        const val = sel.value;
        if (!val) return;
        const res = await hostAct({ action: 'updateOffsite', playerId: pid, weight: val });
        if (res && res.ok) {
          toast('⚖️ 已保密更新外點禮物份量！');
          if (!state.giftsRevealed) sel.value = '';
        }
      };
    });
    el.querySelectorAll('[data-off-scene]').forEach((sel) => {
      sel.onchange = async () => {
        const pid = sel.dataset.offScene;
        const val = sel.value;
        if (!val) return;
        const res = await hostAct({ action: 'updateOffsite', playerId: pid, scene: val });
        if (res && res.ok) {
          toast('🎯 已保密更新外點使用情境！');
          if (!state.giftsRevealed) sel.value = '';
        }
      };
    });
    el.querySelectorAll('[data-off-hint]').forEach((inp) => {
      inp.onchange = async () => {
        const pid = inp.dataset.offHint;
        const val = inp.value.trim();
        if (!val) return;
        const res = await hostAct({ action: 'updateOffsite', playerId: pid, hint: val });
        if (res && res.ok) {
          toast('💬 已保密更新外點神祕線索！');
          if (!state.giftsRevealed) inp.value = '';
        }
      };
    });
    el.querySelectorAll('[data-dr-toggle-offsite]').forEach((b) => {
      b.onclick = () => hostAct({ action: 'togglePlayerOffsite', playerId: b.dataset.drToggleOffsite });
    });
    el.querySelectorAll('[data-off-del]').forEach((b) => {
      b.onclick = () => {
        showConfirm('移除駐點／外點人員', `確定移除【${b.dataset.offLabel}】嗎？`, () => {
          hostAct({ action: 'removeOffsite', playerId: b.dataset.offDel });
        });
      };
    });
    el.querySelectorAll('[data-dr-kick]').forEach((b) => {
      b.onclick = () => {
        showConfirm('踢除現場玩家', `確定要移出【${b.dataset.drKname}】嗎？`, () => {
          hostAct({ action: 'kickPlayer', playerId: b.dataset.drKick });
        });
      };
    });
    document.getElementById('drDemo19').onclick = () => hostAct({ action: 'loadDemo19' });
    document.getElementById('drSimRound').onclick = () => hostAct({ action: 'simulateBots' });
    document.getElementById('drNewRoom').onclick = () => {
      showConfirm('開新房間（重置全部）', '確定要清除目前房間紀錄並開啟全新派對房間嗎？駐點／外點人員會自動重新就位。', () => {
        hostAct({ action: 'newRoom' });
      });
    };
  }

  // ---------- Server FX Event Reactions ----------
  function handleServerFx(fx) {
    if (!fx || !fx.type) return;
    if (fx.type === 'player_join') {
      playSfx('click');
      if (fx.lateJoin) {
        toast(`🛡️ 新成員【${fx.name || '同事'}】中途連線成功！已自動配發專屬禮物密號！`);
      }
    } else if (fx.type === 'quiz_reveal') {
      playSfx('fanfare');
      fireConfetti(105);
    } else if (fx.type === 'drawing_reveal_step') {
      playSfx(fx.revealStep === 4 ? 'reveal' : 'flip');
    } else if (fx.type === 'fate_flipped') {
      playSfx('flip');
    } else if (fx.type === 'curse_settled') {
      playSfx('curse');
    } else if (fx.type === 'donors_revealed') {
      playSfx('fanfare');
      fireConfetti(160);
    } else if (fx.type === 'top5_reroll') {
      playSfx('giftShake');
      toast('🎲 第 1 名發動特權：已換一批全新神秘盲盒！');
    } else if (fx.type === 'phase_change') {
      playSfx('reveal');
      if (fx.stage === 'report' || fx.stage === 'intermission') {
        fireConfetti(90);
      }
    } else if (fx.type === 'room_reset') {
      lastStageKey = '';
      lastDrawerKey = '';
      lastMiniQrKey = '';
      lastPickEventTs = 0;
      lastRemainingCascadeKey = '';
      lastDrawingResultKey = '';
      closeWheelOverlay();
      closeQrZoomOverlay();
      closeArtLightbox();
      toast('🎄 已建立全新派對房間！');
    }
  }

  // ---------- Bootstrap ----------
  let editingOffsiteId = null;

  function openOffsiteEditModal(pid) {
    const overlay = document.getElementById('offsiteEditOverlay');
    const target = (state?.players || []).find((p) => p.id === pid && p.isOffsite);
    if (!overlay || !target) return;
    editingOffsiteId = pid;

    const nameIn = document.getElementById('offEditName');
    const weightSel = document.getElementById('offEditWeight');
    const sceneSel = document.getElementById('offEditScene');
    const hintIn = document.getElementById('offEditHint');
    const wOpts = state.giftWeightOptions || [];
    const sOpts = state.giftSceneOptions || [];

    if (nameIn) nameIn.value = target.name || '';
    if (weightSel) {
      weightSel.innerHTML = `<option value="">（保留原保密設定）</option>`
        + wOpts.map((w) => `<option value="${esc(w.label)}">${esc(w.label)}</option>`).join('');
      weightSel.value = '';
    }
    if (sceneSel) {
      sceneSel.innerHTML = `<option value="">（保留原保密設定）</option>`
        + sOpts.map((s) => `<option value="${esc(s.label)}">${esc(s.label)}</option>`).join('');
      sceneSel.value = '';
    }
    if (hintIn) hintIn.value = '';

    overlay.classList.remove('hidden');
    if (nameIn) {
      setTimeout(() => { nameIn.focus(); nameIn.select(); }, 30);
    }
  }

  function closeOffsiteEditModal() {
    const overlay = document.getElementById('offsiteEditOverlay');
    if (overlay) overlay.classList.add('hidden');
    editingOffsiteId = null;
  }

  async function init() {
    if (window.FX && typeof window.FX.initSnow === 'function') {
      window.FX.initSnow('fxCanvas');
    }

    // Wire Sound Button to window.SFX
    const btnSound = document.getElementById('btnSound');
    const syncSoundIcon = () => {
      if (!btnSound) return;
      const on = window.SFX ? window.SFX.enabled : true;
      btnSound.textContent = on ? '🔊' : '🔇';
      btnSound.title = on ? '音效已開啟（點擊靜音）' : '音效已靜音（點擊開啟）';
    };
    syncSoundIcon();
    if (window.SFX && typeof window.SFX.onChange === 'function') {
      window.SFX.onChange(syncSoundIcon);
    }
    if (btnSound) {
      btnSound.onclick = () => {
        if (window.SFX) window.SFX.toggle();
        syncSoundIcon();
      };
    }

    // Fullscreen, Undo, Drawer, Confirm, Wheel Close
    document.getElementById('btnFullscreen').onclick = () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else document.exitFullscreen().catch(() => {});
    };
    document.getElementById('btnUndo').onclick = () => hostAct({ action: 'undo' });
    document.getElementById('btnToggleDrawer').onclick = () => {
      drawerOpen = !drawerOpen;
      updateHud();
      renderDrawer(true);
    };
    document.getElementById('btnCloseWheel').onclick = () => closeWheelOverlay();
    const miniQrBtn = document.getElementById('miniQrWidget');
    if (miniQrBtn) miniQrBtn.onclick = () => openQrZoomOverlay();
    const btnCloseQrZoom = document.getElementById('btnCloseQrZoom');
    if (btnCloseQrZoom) btnCloseQrZoom.onclick = () => closeQrZoomOverlay();
    const qrZoomOverlay = document.getElementById('qrZoomOverlay');
    if (qrZoomOverlay) {
      qrZoomOverlay.onclick = (e) => {
        if (e.target === qrZoomOverlay) closeQrZoomOverlay();
      };
    }
    const offEditOverlay = document.getElementById('offsiteEditOverlay');
    const btnOffEditClose = document.getElementById('btnOffEditClose');
    const btnOffEditCancel = document.getElementById('btnOffEditCancel');
    const btnOffEditDelete = document.getElementById('btnOffEditDelete');
    const offEditForm = document.getElementById('offsiteEditForm');
    if (btnOffEditClose) btnOffEditClose.onclick = () => closeOffsiteEditModal();
    if (btnOffEditCancel) btnOffEditCancel.onclick = () => closeOffsiteEditModal();
    if (offEditOverlay) {
      offEditOverlay.onclick = (e) => {
        if (e.target === offEditOverlay) closeOffsiteEditModal();
      };
    }
    if (btnOffEditDelete) {
      btnOffEditDelete.onclick = () => {
        if (!editingOffsiteId) return;
        const pid = editingOffsiteId;
        const target = (state?.players || []).find((p) => p.id === pid);
        const label = target ? target.name : '這位同仁';
        closeOffsiteEditModal();
        showConfirm('移除駐點／外點人員', `確定移除【${label}】嗎？移除後也會同步更新預設名單。`, () => {
          hostAct({ action: 'removeOffsite', playerId: pid });
          toast(`🗑️ 已移除【${label}】`);
        });
      };
    }
    if (offEditForm) {
      offEditForm.onsubmit = (e) => {
        e.preventDefault();
        if (!editingOffsiteId) return;
        const nameVal = (document.getElementById('offEditName')?.value || '').trim();
        if (!nameVal) return;
        const payload = { action: 'updateOffsite', playerId: editingOffsiteId, name: nameVal };
        const wVal = document.getElementById('offEditWeight')?.value || '';
        const sVal = document.getElementById('offEditScene')?.value || '';
        const hVal = (document.getElementById('offEditHint')?.value || '').trim();
        if (wVal) payload.weight = wVal;
        if (sVal) payload.scene = sVal;
        if (hVal) payload.hint = hVal;
        closeOffsiteEditModal();
        hostAct(payload);
        toast(`💾 已更新【${nameVal}】並儲存為下次開局預設！`);
      };
    }

    document.getElementById('btnConfirmCancel').onclick = () => closeConfirm();
    document.getElementById('btnConfirmOk').onclick = () => {
      const fn = confirmCallback;
      closeConfirm();
      if (typeof fn === 'function') fn();
    };

    // Keyboard shortcuts (H for drawer, Escape to close overlays, Arrows for Lightbox)
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (lightboxOpen) {
        if (e.key === 'Escape') {
          closeArtLightbox();
          return;
        }
        if (e.key === 'ArrowLeft' && lightboxItems.length > 1) {
          playSfx('click');
          lightboxIdx -= 1;
          renderArtLightbox();
          return;
        }
        if (e.key === 'ArrowRight' && lightboxItems.length > 1) {
          playSfx('click');
          lightboxIdx += 1;
          renderArtLightbox();
          return;
        }
      }
      if (e.key.toLowerCase() === 'h') {
        drawerOpen = !drawerOpen;
        updateHud();
        renderDrawer(true);
      } else if (e.key === 'Escape') {
        if (!document.getElementById('confirmOverlay').classList.contains('hidden')) {
          closeConfirm();
        } else if (offEditOverlay && !offEditOverlay.classList.contains('hidden')) {
          closeOffsiteEditModal();
        } else if (qrZoomOpen) {
          closeQrZoomOverlay();
        } else if (!document.getElementById('wheelOverlay').classList.contains('hidden') && !wheelSpinning) {
          closeWheelOverlay();
        } else if (drawerOpen) {
          drawerOpen = false;
          updateHud();
          renderDrawer();
        }
      }
    });

    // Fetch network info for LAN QR code
    try {
      netInfo = await (await fetch('/api/info')).json();
      selectedIp = netInfo.defaultIp || 'localhost';
      lastMiniQrKey = '';
      updateMiniQrWidget();
    } catch (_) {}

    // Live 100ms ticker for elapsed clock & countdown bar/ring
    setInterval(tickLiveTimers, 100);

    // Connect SSE as Host (close cleanly on unload so browser never hits 6-connection HTTP/1.1 limit!)
    const es = new EventSource('/api/events?role=host');
    const closeHostSse = () => { try { es.close(); } catch (_) {} };
    window.addEventListener('beforeunload', closeHostSse);
    window.addEventListener('pagehide', closeHostSse);
    es.addEventListener('state', (e) => {
      try {
        const next = JSON.parse(e.data);
        if (next.serverNow) {
          serverOffsetMs = next.serverNow - Date.now();
        }
        state = next;
        render();
      } catch (err) {
        console.error('SSE state parse error:', err);
      }
    });
    es.addEventListener('fx', (e) => {
      try {
        handleServerFx(JSON.parse(e.data));
      } catch (_) {}
    });
  }

  init();
})();
