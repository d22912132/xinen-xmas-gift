(() => {
  'use strict';

  const EMOJIS = ['🎅', '🦌', '⛄', '🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🦄', '🐨', '🐧', '🐻', '🐰', '🐱', '🎁', '⭐', '🎄'];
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
  const DEFAULT_HINT_PRESETS = [
    '每天起床都會用到', '寒流來你會感謝我', '放辦公桌被隔壁羨慕', '加班到九點最需要它',
    '實用派絕不積灰塵', '下班耍廢必備神隊友', '男女抽到都不踩雷', '打開直接幸福感爆棚',
    '出門旅遊帶著超方便', '讓生活質感瞬間升級'
  ];
  const DRAW_COLORS = [
    { hex: '#241712', name: '炭黑' },
    { hex: '#C82333', name: '聖誕紅' },
    { hex: '#1F6F54', name: '冬青綠' },
    { hex: '#D49B35', name: '古銅金' },
    { hex: '#2B7A9B', name: '冬日藍' },
    { hex: '#7C3AED', name: '葡萄紫' },
    { hex: '#E06D1F', name: '暖橘' },
    { hex: '#EC4899', name: '粉紅' }
  ];
  const STAGE_NAMES = {
    lobby: '派對大廳',
    curse: '秘密詛咒',
    trial_minority: '默契多數決',
    intermission: '中場積分榜',
    appraiser: '估價×快問',
    drawing: '靈魂畫師',
    fate: '命運轉盤',
    top5_pick: '前5名挑禮',
    unbox: '揭曉開箱',
    report: '終局戰報'
  };

  const PLAYER_ID_KEY = 'xinen_115_player_id';
  const params = new URLSearchParams(location.search);
  const isDemoPhone = params.get('demo') === '1';
  const impersonateId = (params.get('impersonate') || '').trim();
  const isImpersonating = Boolean(impersonateId);
  const storage = isDemoPhone ? sessionStorage : localStorage;

  let playerId = isImpersonating ? impersonateId : (storage.getItem(PLAYER_ID_KEY) || '');
  let roomCodeFromUrl = (location.pathname.split('/')[2] || '').toUpperCase();
  let state = null;
  let joined = false;
  let es = null;

  // Join & Lobby form local drafts (survive avatar changes & SSE ticks without losing edits)
  let pickAvatarType = 'emoji';
  let pickAvatarData = isDemoPhone ? '🎅' : EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
  let joinDraft = { code: roomCodeFromUrl, name: '', weight: '', scene: '', hint: '' };
  let userEditedCode = false;
  let lobbyDraft = { playerId: '', weight: '', scene: '', hint: '' };
  const bootTs = Date.now();
  let lastHiddenAt = 0;
  let reconnectNotified = false;
  let resyncInFlight = false;
  let priceEditRoundIdx = -1;

  // Rendering & FX tracking state
  let currentViewKey = '';
  let serverOffsetMs = 0;
  let lastUrgentTickSec = -1;
  let lastSeenDeltaTs = 0;
  let lastKnownWonGiftNum = null;
  let prevGiftsRevealed = false;
  let prevStage = '';
  let pendingTop5GiftId = null;
  let speedVoteDraft = { bestArtId: '', funniestId: '' };
  let speedVoteKey = '';
  let fateFlippedLocal = false;

  // ---------- Safe Helpers ----------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function stageLabel(st) {
    if (st === 'top5_pick') return `前${state?.topPickCount || 5}名挑禮`;
    return STAGE_NAMES[st] || st || '';
  }

  const LEADING_EMOJI_RE = /^\s*((?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:\uFE0F|\u200D(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}))*)\s*(.*)$/u;
  function splitLeadingEmoji(str) {
    const raw = String(str || '').trim();
    const m = raw.match(LEADING_EMOJI_RE);
    if (m) return { emoji: m[1], text: m[2] || '' };
    return { emoji: '', text: raw };
  }

  function playSfx(type) {
    if (window.SFX && typeof window.SFX.play === 'function') {
      window.SFX.play(type);
    }
  }

  function fireConfetti(count) {
    if (window.FX && typeof window.FX.confetti === 'function') {
      window.FX.confetti(count || 90);
    }
  }

  function giftImgUrl(num) {
    if (window.FX && typeof window.FX.giftBoxImg === 'function') {
      return window.FX.giftBoxImg(num);
    }
    const styles = ['red', 'pine', 'gold', 'navy', 'striped'];
    return `/assets/gift-box-${styles[(Math.max(1, Number(num) || 1) - 1) % 5]}.png`;
  }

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

  function getHintPresets() {
    return (state && Array.isArray(state.giftHintPresets) && state.giftHintPresets.length)
      ? state.giftHintPresets
      : DEFAULT_HINT_PRESETS;
  }

  function getMyOwnDossier(me) {
    return {
      weight: (me && me.ownGiftWeight) || (state && state.myOwnGiftWeight) || '',
      scene: (me && me.ownGiftScene) || (state && state.myOwnGiftScene) || '',
      hint: (me && (me.ownGiftHint || me.giftHint)) || (state && state.myOwnGiftHint) || ''
    };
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

  function renderPrivatePreviewHtml(ownNum, weight, scene, hint) {
    return `
      <div class="mystery-box-card is-preview" style="width:100%;padding:14px 12px;gap:8px;">
        <div class="flex-center" style="gap:12px;">
          <img src="${giftImgUrl(ownNum || 1)}" alt="我的神秘禮物" class="mystery-box-img" style="width:74px;height:74px;" />
          <div style="text-align:left;">
            <div class="xs muted" style="font-weight:800;">你的神祕代號</div>
            <div class="gift-ticket" style="margin-top:4px;">${ownNum ? `#${pad2(ownNum)}` : '--'}</div>
          </div>
        </div>
        ${weight || scene
          ? dossierTagsHtml({ weight, scene }, false)
          : `<div class="xs muted" style="font-weight:700;">👇 在下方點選「份量」與「使用情境」立即套用！</div>`}
        ${dossierQuoteHtml(hint, '神祕包裝，等有緣人揭曉！', false)}
      </div>`;
  }

  function avatarHtml(p, size = 34) {
    if (!p) return `<span class="avatar-circle" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.56)}px;">🎅</span>`;
    if (p.avatarType === 'photo' && p.avatarData) {
      return `<span class="avatar-circle" style="width:${size}px;height:${size}px;"><img src="${esc(p.avatarData)}" alt="${esc(p.name)}" /></span>`;
    }
    return `<span class="avatar-circle" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.56)}px;">${esc(p.avatarData || '🎅')}</span>`;
  }

  function toast(msg) {
    const stack = document.getElementById('toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.remove();
    }, 3000);
  }

  async function postJson(url, body) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return r.json();
  }

  function playerAction(action, extra = {}) {
    return postJson('/api/player/action', { action, playerId, ...extra });
  }

  function compressSelfie(file, cb) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 160;
        c.height = 160;
        const ctx = c.getContext('2d');
        const min = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, 160, 160);
        cb(c.toDataURL('image/jpeg', 0.72));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // ---------- Sound Button & FX Init ----------
  function initAudioAndFx() {
    if (window.FX && typeof window.FX.initSnow === 'function') {
      window.FX.initSnow('fxCanvas');
    }
    const btnSound = document.getElementById('btnPhoneSound');
    if (!btnSound) return;
    const syncBtn = (on) => {
      btnSound.textContent = on ? '🔊' : '🔇';
      btnSound.title = on ? '音效開啟中（點擊靜音）' : '已靜音（點擊開啟音效）';
      btnSound.setAttribute('aria-pressed', String(Boolean(on)));
    };
    if (window.SFX) {
      syncBtn(window.SFX.enabled);
      if (typeof window.SFX.onChange === 'function') {
        window.SFX.onChange(syncBtn);
      }
      btnSound.onclick = () => {
        const next = window.SFX.toggle();
        syncBtn(next);
        toast(next ? '🔊 已開啟派對音效' : '🔇 已靜音');
      };
    }
  }

  // ---------- Countdown Bar Markup & 100ms Ticker ----------
  function countdownMarkup() {
    return `
      <div class="countdown-wrap hidden" data-countdown-wrap>
        <div class="countdown-secs" data-countdown-secs>--</div>
        <div class="countdown-bar">
          <div class="countdown-fill" data-countdown-fill style="width:100%;"></div>
        </div>
      </div>`;
  }

  function getActiveTimerInfo() {
    if (!state) return { endsAt: 0, durMs: 0, waitingForMe: false };
    const me = state.players?.find((p) => p.id === playerId);
    if (!me || me.isOffsite) return { endsAt: 0, durMs: 0, waitingForMe: false };

    let endsAt = state.timerEndsAt || 0;
    let durMs = state.timerDurationMs || 20000;
    let waitingForMe = false;

    if (state.stage === 'curse') {
      endsAt = state.curse?.timerEndsAt || endsAt;
      durMs = state.curse?.timerDurationMs || durMs;
      waitingForMe = !state.curse?.myTargetId;
    } else if (state.stage === 'trial_minority') {
      endsAt = state.minority?.timerEndsAt || endsAt;
      durMs = state.minority?.timerDurationMs || durMs;
      waitingForMe = !state.minority?.revealed && !state.minority?.myVote;
    } else if (state.stage === 'appraiser') {
      endsAt = state.appraiser?.timerEndsAt || endsAt;
      durMs = state.appraiser?.timerDurationMs || durMs;
      const mode = state.appraiser?.item?.mode;
      waitingForMe = !state.appraiser?.revealed && (mode === 'price' ? state.appraiser?.myPriceGuess === null : state.appraiser?.myQuizChoice === -1);
    } else if (state.stage === 'drawing') {
      endsAt = state.drawing?.timerEndsAt || endsAt;
      durMs = state.drawing?.timerDurationMs || durMs;
      const dr = state.drawing;
      if (dr?.subPhase === 'draw') {
        waitingForMe = !dr.mySubmitted;
      } else if (dr?.subPhase === 'vote') {
        waitingForMe = !dr.myVote;
      }
    } else if (state.stage === 'fate' && state.fate?.subPhase === 'cards') {
      endsAt = state.fate?.timerEndsAt || endsAt;
      durMs = state.fate?.timerDurationMs || durMs;
      waitingForMe = !state.fate?.myFlip;
    } else {
      endsAt = 0;
    }

    return { endsAt, durMs, waitingForMe };
  }

  function tickCountdown() {
    const wrap = document.querySelector('[data-countdown-wrap]');
    if (!wrap) return;
    const { endsAt, durMs, waitingForMe } = getActiveTimerInfo();
    if (!endsAt) {
      wrap.classList.add('hidden');
      lastUrgentTickSec = -1;
      return;
    }
    const info = window.FX && typeof window.FX.formatCountdown === 'function'
      ? window.FX.formatCountdown(endsAt, serverOffsetMs, durMs)
      : { secsLeft: Math.ceil(Math.max(0, endsAt - Date.now()) / 1000), pct: 50, urgent: false, active: endsAt > Date.now() };

    wrap.classList.remove('hidden');
    wrap.classList.toggle('is-urgent', info.urgent);
    const fill = wrap.querySelector('[data-countdown-fill]');
    const secs = wrap.querySelector('[data-countdown-secs]');
    if (fill) {
      fill.style.width = `${info.pct.toFixed(1)}%`;
      fill.classList.toggle('is-urgent', info.urgent);
    }
    if (secs) {
      secs.textContent = info.active ? `${info.secsLeft}s` : '時間到';
    }
    if (info.urgent && info.secsLeft !== lastUrgentTickSec && waitingForMe) {
      lastUrgentTickSec = info.secsLeft;
      playSfx('urgentTick');
    }
    if (!info.active) {
      lastUrgentTickSec = -1;
    }
  }

  // ---------- SSE Connection & Mobile Auto-Reconnect ----------
  function setReconnectStatus(show) {
    let banner = document.getElementById('sseReconnectBanner');
    if (show) {
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'sseReconnectBanner';
        banner.setAttribute('role', 'status');
        banner.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:60;display:inline-flex;align-items:center;gap:6px;padding:5px 14px;border-radius:999px;background:rgba(15,41,34,0.94);border:1.5px solid #E5A93B;color:#FCE2A6;font-size:0.8rem;font-weight:800;box-shadow:0 6px 18px rgba(0,0,0,0.35);pointer-events:none;white-space:nowrap;';
        banner.textContent = '🔄 網路重連同步中…';
        document.body.appendChild(banner);
      }
      banner.style.display = 'inline-flex';
      if (!reconnectNotified) {
        reconnectNotified = true;
        toast('🔄 網路重連同步中…');
      }
    } else {
      reconnectNotified = false;
      if (banner) banner.style.display = 'none';
    }
  }

  function connectSse() {
    if (es) {
      try { es.close(); } catch (_) {}
    }
    es = new EventSource(`/api/events?role=player&playerId=${encodeURIComponent(playerId)}`);
    es.addEventListener('state', (e) => {
      try {
        const nextState = JSON.parse(e.data);
        setReconnectStatus(false);
        handleIncomingState(nextState);
      } catch (_) {}
    });
    es.addEventListener('fx', (e) => {
      try {
        const fx = JSON.parse(e.data);
        if (!fx || !joined) return;
        if (fx.type === 'donors_revealed') {
          playSfx('fanfare');
          fireConfetti(110);
        } else if (fx.type === 'remaining_assigned') {
          playSfx('giftOpen');
          fireConfetti(85);
        }
      } catch (_) {}
    });
    es.onerror = () => {
      if (document.visibilityState === 'hidden') return;
      setReconnectStatus(true);
    };
  }

  function closePlaySse() {
    if (es) {
      try { es.close(); } catch (_) {}
      es = null;
    }
  }
  window.addEventListener('beforeunload', closePlaySse);
  window.addEventListener('pagehide', closePlaySse);

  async function resyncNow() {
    if (resyncInFlight) return;
    resyncInFlight = true;
    try {
      const r = await fetch(`/api/state?role=player&playerId=${encodeURIComponent(playerId)}`, { cache: 'no-store' });
      if (r.ok) {
        const nextState = await r.json();
        if (nextState && nextState.stage) {
          setReconnectStatus(false);
          handleIncomingState(nextState);
        }
      }
    } catch (_) {
      setReconnectStatus(true);
    } finally {
      resyncInFlight = false;
    }
    if (!es || es.readyState !== 1) {
      connectSse();
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      lastHiddenAt = Date.now();
    } else if (document.visibilityState === 'visible') {
      if (lastHiddenAt > 0 && Date.now() - lastHiddenAt > 15000 && es) {
        try { es.close(); } catch (_) {}
        es = null;
      }
      resyncNow();
    }
  });
  window.addEventListener('pageshow', (e) => {
    if (!e?.persisted && Date.now() - bootTs < 2000) return;
    if (e?.persisted && es) {
      try { es.close(); } catch (_) {}
      es = null;
    }
    resyncNow();
  });
  window.addEventListener('online', () => {
    resyncNow();
  });

  function handleIncomingState(nextState) {
    const prevState = state;
    state = nextState;
    if (state.serverNow) {
      serverOffsetMs = state.serverNow - Date.now();
    }

    const me = (state.players || []).find((p) => p.id === playerId);
    joined = Boolean(me);

    if (me) {
      // Detect floating score delta for this player
      const deltaObj = state.lastScoreDeltas && state.lastScoreDeltas[me.id];
      if (deltaObj && deltaObj.ts && deltaObj.ts > lastSeenDeltaTs) {
        lastSeenDeltaTs = deltaObj.ts;
        const sign = deltaObj.delta >= 0 ? '+' : '';
        if (window.FX && typeof window.FX.spawnDelta === 'function') {
          window.FX.spawnDelta(document.getElementById('phoneTopUser'), `${sign}${deltaObj.delta} 分`, deltaObj.delta < 0);
        }
        playSfx(deltaObj.delta >= 0 ? 'win' : 'wrong');
      }

      // Detect newly assigned gift or donor reveal
      const wonNum = me.wonGift ? me.wonGift.num : null;
      if (wonNum !== null && lastKnownWonGiftNum !== null && wonNum !== lastKnownWonGiftNum) {
        if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
        toast(`🎁 你獲得了神秘禮物 #${pad2(wonNum)}！`);
      }
      if (wonNum !== null && lastKnownWonGiftNum === null && state.stage === 'top5_pick') {
        playSfx('giftOpen');
        fireConfetti(85);
      }
      lastKnownWonGiftNum = wonNum;

      if (state.giftsRevealed && !prevGiftsRevealed && (state.stage === 'unbox' || state.stage === 'report')) {
        playSfx('fanfare');
        fireConfetti(110);
      }
      prevGiftsRevealed = Boolean(state.giftsRevealed);

      if (prevStage && prevStage !== state.stage) {
        pendingTop5GiftId = null;
        fateFlippedLocal = false;
        if (state.stage === 'top5_pick' && state.top5Pick?.currentPickerId === me.id) {
          playSfx('fanfare');
          fireConfetti(70);
        } else if (state.stage === 'report') {
          playSfx('fanfare');
          fireConfetti(100);
        }
      }
      prevStage = state.stage;

      // Detect reveal transitions for tactile audio
      if (prevState && prevState.stage === state.stage) {
        if (state.stage === 'trial_minority' && state.minority?.revealed && !prevState.minority?.revealed) {
          const m = state.minority;
          const won = Boolean(m.myVote) && (m.winningSide === 'TIE' || m.myVote === m.winningSide);
          playSfx(won ? 'win' : 'wrong');
          if (won) fireConfetti(55);
        } else if (state.stage === 'appraiser' && state.appraiser?.revealed && !prevState.appraiser?.revealed) {
          const app = state.appraiser;
          if (app.item?.mode === 'quiz') {
            playSfx(app.myQuizChoice === app.item.correctIdx ? 'win' : 'wrong');
          } else {
            playSfx('reveal');
          }
        } else if (state.stage === 'drawing' && state.drawing?.subPhase === 'result' && prevState.drawing?.subPhase !== 'result') {
          playSfx('fanfare');
          fireConfetti(90);
        }
      }
    }

    render();
  }

  // ---------- View Key Computation (Zero-Wipe Protection) ----------
  function computeViewKey(me) {
    if (!joined || !state || !me) {
      return isImpersonating ? `impersonate_missing:${impersonateId}` : 'join_form';
    }

    // Offsite player dedicated perspective
    if (me.isOffsite) {
      if (state.stage === 'unbox') {
        const wg = me.wonGift;
        return `offsite:unbox:${state.giftsRevealed}:${me.ownGiftNum || ''}:${wg?.num || ''}:${wg?.opened || ''}:${wg?.name || ''}:${wg?.weight || ''}:${wg?.scene || ''}:${wg?.hint || ''}`;
      }
      if (state.stage === 'report') {
        const wg = me.wonGift;
        return `offsite:report:${me.id}:${state.giftsRevealed}:${me.ownGiftNum || ''}:${wg?.num || ''}:${wg?.donorName || ''}:${wg?.name || ''}:${wg?.weight || ''}:${wg?.scene || ''}:${wg?.hint || ''}`;
      }
      if (state.stage === 'top5_pick') {
        return `offsite:top5:${me.id}:${me.wonGift?.num || ''}:${state.top5Pick?.remainingAssigned ? 1 : 0}`;
      }
      return `offsite:card:${me.id}:${me.ownGiftNum || ''}:${me.ownGiftWeight || ''}:${me.ownGiftScene || ''}:${me.ownGiftHint || me.giftHint || ''}`;
    }

    const st = state.stage;
    if (st === 'lobby') {
      return `lobby:${me.id}:${me.ownGiftNum || ''}`;
    }
    if (st === 'curse') {
      const othersSig = state.players.filter((p) => !p.isOffsite && p.id !== me.id).map((p) => p.id).join(',');
      return `curse:${me.id}:${state.curse?.myTargetId || ''}:${state.curse?.unveiled ? 1 : 0}:${othersSig}`;
    }
    if (st === 'trial_minority') {
      const m = state.minority || {};
      return `minority:${m.currentIdx}:${m.myVote || ''}:${m.revealed ? 1 : 0}`;
    }
    if (st === 'intermission') {
      return `intermission:${me.id}:${state.intermission?.topK || 5}`;
    }
    if (st === 'appraiser') {
      const app = state.appraiser || {};
      const mode = app.item?.mode || '';
      const isEditingPrice = mode === 'price' && priceEditRoundIdx === app.currentIdx;
      const subState = mode === 'price'
        ? (app.myPriceGuess !== null && !isEditingPrice ? `P:${app.myPriceGuess}` : 'N')
        : String(app.myQuizChoice);
      return `appraiser:${app.currentIdx}:${mode}:${app.revealed ? 1 : 0}:${subState}`;
    }
    if (st === 'drawing') {
      const dr = state.drawing || {};
      if (dr.subPhase === 'draw') {
        return `draw:${dr.round}:draw:${dr.prompt || ''}:${dr.mySubmitted ? 1 : 0}`;
      }
      if (dr.subPhase === 'vote') {
        const gSig = (dr.gallery || []).map((g) => `${g.id}:${g.galleryNum}`).join(',');
        return `draw:${dr.round}:vote:${Boolean(dr.myVote)}:${gSig}`;
      }
      if (dr.subPhase === 'result') {
        const res = dr.results || {};
        return `draw:${dr.round}:result:${(res.entries || []).length}:${(res.bestWinners || []).length}:${(res.funnyWinners || []).length}`;
      }
      return `draw:${dr.round}:${dr.subPhase || ''}`;
    }
    if (st === 'fate') {
      const f = state.fate || {};
      if (f.subPhase === 'cards') {
        // Keep stable key for smooth CSS 3D rotateY flip animation!
        return `fate:cards:${me.id}`;
      }
      if (f.subPhase === 'wheel') {
        return `fate:wheel:${f.wheelRound}:${f.wheelState?.phase || ''}:${f.wheelState?.sliceIdx ?? -1}:${f.wheelState?.applied ? 1 : 0}`;
      }
      return `fate:settle:${f.cursesSettled ? 1 : 0}:${Boolean(f.tieBreaker)}:${Boolean(f.tieBreaker?.resolved)}:${me.rank}`;
    }
    if (st === 'top5_pick') {
      const tp = state.top5Pick || {};
      const candSig = (tp.candidates || []).map((c) => `${c.id}:${c.weight || ''}:${c.scene || ''}:${c.hint || ''}`).join(',');
      return `top5:${tp.currentIndex}:${tp.currentPickerId || ''}:${tp.currentCandidateLimit || ''}:${tp.canReroll ? 1 : 0}:${tp.remainingAssigned ? 1 : 0}:${me.wonGift?.num || ''}:${candSig}`;
    }
    if (st === 'unbox') {
      const wg = me.wonGift;
      return `unbox:${state.giftsRevealed ? 1 : 0}:${me.ownGiftNum || ''}:${wg?.num || ''}:${wg?.opened ? 1 : 0}:${wg?.name || ''}:${wg?.weight || ''}:${wg?.scene || ''}:${wg?.hint || ''}`;
    }
    if (st === 'report') {
      const wg = me.wonGift;
      return `report:${me.id}:${state.giftsRevealed ? 1 : 0}:${me.ownGiftNum || ''}:${wg?.num || ''}:${wg?.donorName || ''}:${wg?.name || ''}:${wg?.weight || ''}:${wg?.scene || ''}:${wg?.hint || ''}`;
    }
    return `unknown:${st}`;
  }

  // ---------- Main Render Dispatcher ----------
  function render() {
    const main = document.getElementById('phoneMain');
    const me = state?.players?.find((p) => p.id === playerId) || null;

    updateHudAndImpersonation(me);

    const nextKey = computeViewKey(me);
    if (nextKey !== currentViewKey) {
      currentViewKey = nextKey;
      if (!joined || !state || !me) {
        if (isImpersonating) {
          renderImpersonateWaiting(main);
        } else {
          renderJoinForm(main);
        }
      } else if (me.isOffsite) {
        if (state.stage === 'unbox') renderUnbox(main, me);
        else if (state.stage === 'report') renderBattleReport(main, me);
        else renderOffsiteCard(main, me);
      } else {
        const st = state.stage;
        if (st === 'lobby') renderLobby(main, me);
        else if (st === 'curse') renderCurse(main, me);
        else if (st === 'trial_minority') renderMinority(main);
        else if (st === 'intermission') renderIntermission(main, me);
        else if (st === 'appraiser') renderAppraiser(main, me);
        else if (st === 'drawing') renderDrawing(main, me);
        else if (st === 'fate') renderFate(main, me);
        else if (st === 'top5_pick') renderTop5Pick(main, me);
        else if (st === 'unbox') renderUnbox(main, me);
        else if (st === 'report') renderBattleReport(main, me);
        else renderLobby(main, me);
      }
    }

    updateLiveElements(me);
    tickCountdown();
  }

  function updateHudAndImpersonation(me) {
    const hud = document.getElementById('phoneTopUser');
    const impPill = document.getElementById('impersonatePill');

    if (!me || !state) {
      hud.innerHTML = `🎄 房號 <strong class="gold font-display">${esc(state?.roomCode || roomCodeFromUrl || '----')}</strong>`;
    } else if (me.isOffsite) {
      hud.innerHTML = `${avatarHtml(me, 26)} <span>${esc(me.name)}</span> <span class="badge-offsite" style="padding:2px 8px;font-size:0.72rem;">🛰️ 外點</span>`;
    } else {
      const rankStr = me.rank ? `#${me.rank}` : '';
      hud.innerHTML = `${avatarHtml(me, 26)} <span>${esc(me.name)}</span> · <span class="gold font-display">${me.score}分</span>${rankStr ? ` <span class="xs muted">${rankStr}</span>` : ''} · <span class="xs muted">${esc(stageLabel(state.stage))}</span>`;
    }

    if (isImpersonating && impPill) {
      document.body.classList.add('has-impersonate');
      impPill.classList.remove('hidden');
      const roleExtra = me ? (me.isOffsite ? '（🛰️ 駐點／外點）' : me.rank ? `（第 ${me.rank} 名）` : '') : '';
      impPill.textContent = `🎭 檢視視角：${me ? me.name : impersonateId}${roleExtra}`;
    } else if (impPill) {
      document.body.classList.remove('has-impersonate');
      impPill.classList.add('hidden');
    }
  }

  function updateLiveElements(me) {
    if (!state) return;

    // Auto-fill / sync live room code on join form (prefer state.roomCode over stale URL code unless user edited)
    const inCode = document.getElementById('inCode');
    if (inCode && state.roomCode && document.activeElement !== inCode) {
      if (!inCode.value || (!userEditedCode && inCode.value.toUpperCase() !== state.roomCode.toUpperCase())) {
        inCode.value = state.roomCode;
        joinDraft.code = state.roomCode;
      }
    }

    if (!me) return;

    const setLive = (name, text) => {
      document.querySelectorAll(`[data-live="${name}"]`).forEach((el) => {
        if (el.textContent !== text) el.textContent = text;
      });
    };

    const onsiteCnt = state.players.filter((p) => !p.isOffsite).length;
    const offsiteCnt = state.players.filter((p) => p.isOffsite).length;

    const ownDossier = getMyOwnDossier(me);
    const dossierDone = Boolean(ownDossier.weight || ownDossier.scene || ownDossier.hint);
    setLive('lobbyCount', `目前現場 ${onsiteCnt} 人 ＋ 遠端節點 (VPN) ${offsiteCnt} 人（共 ${state.players.length} 人）`);
    setLive('currentHint', dossierDone ? '✅ 你的神祕禮物檔案已建立（隨時可微調）' : '尚未建立檔案（3 秒點選讓盲盒更吸睛！）');
    setLive('offsiteStage', `目前現場進度：${stageLabel(state.stage)}`);

    const lobbyAvEl = document.getElementById('lobbyAvatarPreview');
    if (lobbyAvEl) {
      const avSig = `${me.avatarType || ''}:${(me.avatarData || '').length}:${(me.avatarData || '').slice(-12)}`;
      if (lobbyAvEl.dataset.avSig !== avSig) {
        lobbyAvEl.dataset.avSig = avSig;
        lobbyAvEl.innerHTML = avatarHtml(me, 56);
      }
    }

    if (state.stage === 'curse') {
      setLive('curseCount', `已完成密告：${(state.curse?.signedIds || []).length} / ${onsiteCnt} 人`);
    }
    if (state.stage === 'trial_minority') {
      setLive('minCount', `已有 ${(state.minority?.votedIds || []).length} / ${onsiteCnt} 人投票`);
    }
    if (state.stage === 'appraiser') {
      setLive('appCount', `已有 ${(state.appraiser?.submittedIds || []).length} / ${onsiteCnt} 人送出`);
    }
    if (state.stage === 'drawing') {
      const dr = state.drawing || {};
      const total = dr.totalOnsite || onsiteCnt;
      setLive('drawCount', `已交稿：${(dr.submittedIds || []).length} / ${total} 人`);
      setLive('drawVoteCount', `已投票：${(dr.votedIds || []).length} / ${total} 人`);
    }
    if (state.stage === 'fate' && state.fate?.subPhase === 'cards') {
      setLive('fateCount', `已翻牌：${(state.fate?.flippedIds || []).length} / ${onsiteCnt} 人`);
      if (state.fate?.myFlip) {
        applyFateFlipDom(state.fate.myFlip);
      }
    }
    if (state.stage === 'intermission') {
      updateIntermissionLive(me);
    }
    if (me.isOffsite && state.stage === 'top5_pick') {
      const tp = state.top5Pick || {};
      const topK = tp.topK || state.topPickCount || 5;
      const msg = tp.remainingAssigned
        ? '🎉 全員隨機配對已完成！'
        : tp.currentPickerName
          ? `👑 目前由第 ${tp.currentIndex + 1} 名【${tp.currentPickerName}】挑選盲盒中…`
          : `🎰 前 ${topK} 名選禮完成，即將啟動其餘全員（含外點）隨機配對！`;
      setLive('offsiteTop5Feed', msg);
    }
  }

  // ---------- Screen: Impersonation Missing Fallback ----------
  function renderImpersonateWaiting(main) {
    main.innerHTML = `
      <div class="card phone-center">
        <div class="phase-eyebrow">DEMO PERSPECTIVE</div>
        <h2 style="font-size:1.35rem;">🎭 正在連線玩家視角…</h2>
        <p class="muted small">若剛重開 19 人測試局，請從上方選單重新選擇一位角色視角。</p>
      </div>`;
  }

  // ---------- Screen: Join Form (3-Second Private Mystery Dossier Builder) ----------
  function renderJoinForm(main) {
    const codeVal = (userEditedCode && joinDraft.code)
      ? joinDraft.code
      : (state?.roomCode || joinDraft.code || roomCodeFromUrl || '');
    const weightOpts = getWeightOptions();
    const sceneOpts = getSceneOptions();
    const presets = getHintPresets();
    const prev = pickAvatarType === 'photo'
      ? `<img src="${esc(pickAvatarData)}" alt="頭像預覽" />`
      : esc(pickAvatarData);

    main.innerHTML = `
      <div class="card phone-center" style="gap:12px;">
        <img src="/assets/hero-party-stage.png" alt="聖誕派對" class="stage-art-hero" style="max-height:142px;" />
        <div class="phase-eyebrow">🛡️ ZERO-TRUST GIFT EXCHANGE · 昕恩資安 115</div>
        <h2 style="font-size:1.45rem;">加入聖誕交換禮物派對</h2>
        <div class="sec-chip-row" style="justify-content:center;">
          <span class="sec-chip">🔐 AES-256 零知識密號</span>
          <span class="sec-chip">🛡️ Zero-Trust 0 自抽驗證</span>
        </div>

        <div class="avatar-preview-lg">${prev}</div>
        <div class="flex-center flex-wrap gap-sm">
          <label class="btn btn-gold btn-sm" style="cursor:pointer;">🖼️ 從相簿選頭像 / 📷 拍照<input type="file" accept="image/*" id="inPhotoPicker" style="display:none;" /></label>
          <button type="button" class="btn btn-ghost btn-sm" id="btnRand">🎲 換聖誕表情</button>
        </div>
        <div class="xs muted" style="margin-top:-6px;">可從手機相簿挑選照片或直接拍照，自動裁切圓形頭像！</div>

        <form id="fJoin" style="width:100%;display:flex;flex-direction:column;gap:10px;margin-top:4px;">
          <input type="text" id="inCode" value="${esc(codeVal)}" maxlength="4" placeholder="4 碼房間碼" style="text-align:center;font-weight:900;letter-spacing:0.22em;text-transform:uppercase;" required />
          <input type="text" id="inName" value="${esc(joinDraft.name)}" maxlength="14" placeholder="輸入你的名字或暱稱（最多 14 字）" style="text-align:center;font-size:1.08rem;" required />

          <div class="dossier-builder-box">
            <div>
              <div class="small" style="font-weight:900;">📋 3 秒建立你的「神祕禮物檔案」（選填）</div>
              <div class="xs muted">前排挑盲盒時只會公開這些線索，絕不洩漏送禮人是誰！</div>
            </div>

            <div>
              <div class="dossier-step-label">1. ⚖️ 體感份量</div>
              <div class="clue-chip-group">
                ${weightOpts.map((w) => `
                  <button type="button" class="clue-chip ${joinDraft.weight === w.label ? 'is-active' : ''}" data-join-weight="${esc(w.label)}">
                    <span>${esc(w.label)}</span>
                    <span class="clue-chip-desc">${esc(w.desc)}</span>
                  </button>`).join('')}
              </div>
            </div>

            <div>
              <div class="dossier-step-label">2. 🎯 使用情境</div>
              <div class="clue-chip-group">
                ${sceneOpts.map((sc) => `
                  <button type="button" class="clue-chip is-scene ${joinDraft.scene === sc.label ? 'is-active' : ''}" data-join-scene="${esc(sc.label)}">
                    <span>${esc(sc.label)}</span>
                    <span class="clue-chip-desc">${esc(sc.desc)}</span>
                  </button>`).join('')}
              </div>
            </div>

            <div>
              <div class="dossier-step-label">3. 💬 一句神祕線索（選填 18 字 + 快速範本）</div>
              <div class="hint-chip-row" style="margin-bottom:8px;">
                ${presets.map((h) => `<button type="button" class="hint-chip ${joinDraft.hint === h ? 'active' : ''}" data-join-hint="${esc(h)}">${esc(h)}</button>`).join('')}
              </div>
              <input type="text" id="inJoinHint" value="${esc(joinDraft.hint)}" maxlength="18" placeholder="或自訂 18 字內神祕線索（可留空）" style="width:100%;text-align:center;font-size:0.92rem;padding:8px 10px;" />
            </div>
          </div>

          <button type="submit" class="btn btn-primary btn-lg btn-block" style="margin-top:4px;">🎄 加入派對大廳！</button>
        </form>
      </div>`;

    const inCode = document.getElementById('inCode');
    const inName = document.getElementById('inName');
    const inJoinHint = document.getElementById('inJoinHint');
    inCode.oninput = () => {
      userEditedCode = true;
      joinDraft.code = inCode.value.toUpperCase();
    };
    inName.oninput = () => { joinDraft.name = inName.value; };
    inJoinHint.oninput = () => {
      joinDraft.hint = inJoinHint.value;
      main.querySelectorAll('[data-join-hint]').forEach((b) => b.classList.toggle('active', b.dataset.joinHint === joinDraft.hint));
    };

    main.querySelectorAll('[data-join-weight]').forEach((b) => {
      b.onclick = () => {
        playSfx('click');
        joinDraft.weight = joinDraft.weight === b.dataset.joinWeight ? '' : b.dataset.joinWeight;
        main.querySelectorAll('[data-join-weight]').forEach((x) => x.classList.toggle('is-active', x.dataset.joinWeight === joinDraft.weight));
      };
    });

    main.querySelectorAll('[data-join-scene]').forEach((b) => {
      b.onclick = () => {
        playSfx('click');
        joinDraft.scene = joinDraft.scene === b.dataset.joinScene ? '' : b.dataset.joinScene;
        main.querySelectorAll('[data-join-scene]').forEach((x) => x.classList.toggle('is-active', x.dataset.joinScene === joinDraft.scene));
      };
    });

    main.querySelectorAll('[data-join-hint]').forEach((b) => {
      b.onclick = () => {
        playSfx('click');
        joinDraft.hint = joinDraft.hint === b.dataset.joinHint ? '' : b.dataset.joinHint;
        inJoinHint.value = joinDraft.hint;
        main.querySelectorAll('[data-join-hint]').forEach((x) => x.classList.toggle('active', x.dataset.joinHint === joinDraft.hint));
      };
    });

    const onFile = (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      compressSelfie(f, (d) => {
        pickAvatarType = 'photo';
        pickAvatarData = d;
        currentViewKey = '';
        render();
      });
      e.target.value = '';
    };
    const inPhotoPicker = document.getElementById('inPhotoPicker');
    if (inPhotoPicker) inPhotoPicker.onchange = onFile;
    document.getElementById('btnRand').onclick = () => {
      playSfx('click');
      pickAvatarType = 'emoji';
      pickAvatarData = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
      currentViewKey = '';
      render();
    };

    document.getElementById('fJoin').onsubmit = async (e) => {
      e.preventDefault();
      playSfx('click');
      const d = await postJson('/api/player/join', {
        code: inCode.value,
        playerId,
        name: inName.value,
        avatarType: pickAvatarType,
        avatarData: pickAvatarData,
        weight: joinDraft.weight,
        scene: joinDraft.scene,
        hint: inJoinHint.value.trim()
      });
      if (!d.ok) {
        playSfx('wrong');
        return toast('❌ ' + (d.error || '加入失敗'));
      }
      playerId = d.playerId;
      storage.setItem(PLAYER_ID_KEY, playerId);
      joined = true;
      lobbyDraft = { playerId: '', weight: '', scene: '', hint: '' };
      currentViewKey = '';
      playSfx('win');
      if (d.convertedFromOffsite) toast('🙋 歡迎抵達現場！已保留你原本的專屬禮物密號！');
      else if (d.lateJoin) toast('🛡️ 中途連線成功！已自動配發專屬禮物密號！');
      connectSse();
    };
  }

  // ---------- Screen: Offsite Member Dedicated Card ----------
  function renderOffsiteCard(main, me) {
    const ownNum = me.ownGiftNum || state.myOwnGiftNum;
    const own = getMyOwnDossier(me);
    const wg = me.wonGift;

    main.innerHTML = `
      <div class="offsite-summary-card phone-center" style="gap:14px;">
        <span class="badge-offsite" style="font-size:0.9rem;padding:6px 14px;">🛰️ 駐點／遠端節點 (VPN) 免作答專屬卡</span>
        <div class="avatar-preview-lg" style="border-color:var(--ice);">${avatarHtml(me, 88)}</div>
        <h2 style="font-size:1.55rem;color:var(--ice-dark);">${esc(me.name)}，聖誕快樂！</h2>
        <p class="small" style="color:var(--ice-dark);line-height:1.6;">
          你是本場活動的 <strong>駐點／外點貴賓</strong>，不需要操作中間的現場積分賽，
          系統會自動把你納入終局「零自抽聖誕交換禮物」大抽獎！
        </p>

        <div class="card" style="width:100%;padding:16px;display:flex;flex-direction:column;gap:10px;align-items:center;">
          <div class="xs muted" style="font-weight:800;">你帶來的禮物專屬神秘編號與檔案</div>
          <div class="flex-center" style="gap:12px;">
            <img src="${giftImgUrl(ownNum)}" alt="神秘禮盒" style="width:72px;height:72px;object-fit:contain;border-radius:12px;" />
            <div class="gift-ticket ticket-lg">${ownNum ? `#${pad2(ownNum)}` : '--'}</div>
          </div>
          ${dossierTagsHtml(own, true)}
          ${own.hint ? dossierQuoteHtml(own.hint, '', true) : ''}
          <div class="xs muted">請放心，你的禮物已加入現場神秘盲盒池！</div>
        </div>

        ${wg ? `
          <div class="phone-gift-hero" style="padding:18px;display:flex;flex-direction:column;align-items:center;gap:8px;">
            <div class="tag tag-gold">🎉 你已配對到聖誕禮物！</div>
            <img src="${giftImgUrl(wg.num)}" alt="抽中禮物" class="mystery-box-img" style="width:104px;height:104px;" />
            <div class="giant-num">#${pad2(wg.num)}</div>
            ${dossierTagsHtml(wg, true)}
            ${wg.hint ? dossierQuoteHtml(wg.hint, '', true) : ''}
            <div class="xs muted mt-sm">等待現場主持人一鍵揭曉神秘送禮人！</div>
          </div>` : `
          <div class="card-dark" style="width:100%;padding:14px;">
            <div class="small gold" style="font-weight:800;" data-live="offsiteStage">目前現場進度：${esc(stageLabel(state.stage))}</div>
            ${state.stage === 'top5_pick' ? `<div class="xs muted mt-sm" data-live="offsiteTop5Feed">前 ${state.topPickCount || 5} 名挑禮進行中…</div>` : `<div class="xs muted mt-sm">開箱與戰報卡將於活動壓軸自動出現 🎁</div>`}
          </div>`}
      </div>`;
  }

  // ---------- Stage 00: Lobby (Private Mystery Dossier Builder + Live Preview) ----------
  function renderLobby(main, me) {
    const ownNum = me.ownGiftNum || state.myOwnGiftNum;
    const weightOpts = getWeightOptions();
    const sceneOpts = getSceneOptions();
    const presets = getHintPresets();
    const serverOwn = getMyOwnDossier(me);

    if (lobbyDraft.playerId !== me.id) {
      lobbyDraft = {
        playerId: me.id,
        weight: serverOwn.weight,
        scene: serverOwn.scene,
        hint: serverOwn.hint
      };
    }

    const topK = state.topPickCount || 5;

    main.innerHTML = `
      <div class="phone-center" style="gap:14px;">
        <img src="/assets/hero-party-stage.png" alt="聖誕派對大廳" class="stage-art-hero" style="max-height:136px;" />

        <div class="card phone-center" style="width:100%;gap:12px;">
          <div class="sec-chip-row" style="justify-content:center;">
            <span class="tag tag-holly">✅ 已就位 · 等待主持人開場</span>
            <span class="sec-chip">🔐 AES-256 零知識密號</span>
          </div>
          <h2 style="font-size:1.45rem;">歡迎來到派對，${esc(me.name)}！</h2>

          <div class="lobby-avatar-bar">
            <div id="lobbyAvatarPreview">${avatarHtml(me, 56)}</div>
            <div style="display:flex;flex-direction:column;align-items:flex-start;gap:6px;">
              <div class="xs muted" style="font-weight:800;">🎨 隨時更新你的派對頭像（大螢幕同步顯示）</div>
              <div class="flex flex-wrap gap-sm">
                <label class="btn btn-gold btn-sm" style="cursor:pointer;padding:6px 12px;min-height:34px;">
                  🖼️ 更換相簿頭像
                  <input type="file" accept="image/*" id="inLobbyAvatar" style="display:none;" />
                </label>
                <button type="button" class="btn btn-ghost btn-sm" id="btnLobbyEmoji" style="padding:6px 12px;min-height:34px;">🎲 換表情</button>
              </div>
            </div>
          </div>

          <div style="width:100%;text-align:center;">
            <div class="xs crimson" style="font-weight:900;margin-bottom:8px;">
              👀 前 ${topK} 名挑禮時，大家會看到你的盲盒長這樣 👇
            </div>
            <div id="lobbyDossierPreview">
              ${renderPrivatePreviewHtml(ownNum, lobbyDraft.weight, lobbyDraft.scene, lobbyDraft.hint)}
            </div>
            <div class="xs muted" style="margin-top:6px;font-weight:800;">🤫 此預覽與密號僅你手機可見，大螢幕與同事絕對看不到！</div>
          </div>

          <div class="dossier-builder-box">
            <div class="xs holly" style="font-weight:900;" data-live="currentHint">
              ${(lobbyDraft.weight || lobbyDraft.scene || lobbyDraft.hint) ? '✅ 你的神祕禮物檔案已建立（隨時可微調）' : '點選下方 3 步驟，打造超誘人的神祕盲盒檔案！'}
            </div>

            <div>
              <div class="dossier-step-label">1. ⚖️ 體感份量</div>
              <div class="clue-chip-group">
                ${weightOpts.map((w) => `
                  <button type="button" class="clue-chip ${lobbyDraft.weight === w.label ? 'is-active' : ''}" data-lobby-weight="${esc(w.label)}">
                    <span>${esc(w.label)}</span>
                    <span class="clue-chip-desc">${esc(w.desc)}</span>
                  </button>`).join('')}
              </div>
            </div>

            <div>
              <div class="dossier-step-label">2. 🎯 使用情境</div>
              <div class="clue-chip-group">
                ${sceneOpts.map((sc) => `
                  <button type="button" class="clue-chip is-scene ${lobbyDraft.scene === sc.label ? 'is-active' : ''}" data-lobby-scene="${esc(sc.label)}">
                    <span>${esc(sc.label)}</span>
                    <span class="clue-chip-desc">${esc(sc.desc)}</span>
                  </button>`).join('')}
              </div>
            </div>

            <div>
              <div class="dossier-step-label">3. 💬 一句神祕線索（選填 18 字 + 快速範本）</div>
              <div class="hint-chip-row" style="margin-bottom:8px;">
                ${presets.map((h) => `<button type="button" class="hint-chip ${lobbyDraft.hint === h ? 'active' : ''}" data-lobby-hint="${esc(h)}">${esc(h)}</button>`).join('')}
              </div>
              <form id="fHint" class="code-join-box">
                <input type="text" id="inHint" value="${esc(lobbyDraft.hint)}" maxlength="18" placeholder="自訂 18 字內神祕線索" style="font-size:0.94rem;letter-spacing:0;text-transform:none;font-weight:700;" />
                <button type="submit" class="btn btn-gold btn-sm">💾 儲存</button>
              </form>
            </div>
          </div>

          <div class="small muted" data-live="lobbyCount">正在連線大廳…</div>
        </div>
      </div>`;

    const inHint = document.getElementById('inHint');
    const previewWrap = document.getElementById('lobbyDossierPreview');
    const lobbyAvEl = document.getElementById('lobbyAvatarPreview');
    if (lobbyAvEl) {
      lobbyAvEl.dataset.avSig = `${me.avatarType || ''}:${(me.avatarData || '').length}:${(me.avatarData || '').slice(-12)}`;
    }

    const inLobbyAvatar = document.getElementById('inLobbyAvatar');
    if (inLobbyAvatar) {
      inLobbyAvatar.onchange = (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        compressSelfie(f, async (dataUrl) => {
          const r = await playerAction('update_avatar', { avatarType: 'photo', avatarData: dataUrl });
          if (r && r.ok) {
            playSfx('win');
            if (lobbyAvEl) {
              lobbyAvEl.innerHTML = avatarHtml({ name: me.name, avatarType: 'photo', avatarData: dataUrl }, 56);
            }
            toast('🖼️ 相簿頭像已更新！大螢幕同步換裝中！');
          } else {
            playSfx('wrong');
            toast('❌ ' + (r?.error || '頭像更新失敗'));
          }
        });
        e.target.value = '';
      };
    }

    const btnLobbyEmoji = document.getElementById('btnLobbyEmoji');
    if (btnLobbyEmoji) {
      btnLobbyEmoji.onclick = async () => {
        playSfx('click');
        const pool = EMOJIS.filter((em) => em !== me.avatarData);
        const nextEmo = pool[Math.floor(Math.random() * pool.length)] || '🎅';
        const r = await playerAction('update_avatar', { avatarType: 'emoji', avatarData: nextEmo });
        if (r && r.ok) {
          if (lobbyAvEl) {
            lobbyAvEl.innerHTML = avatarHtml({ name: me.name, avatarType: 'emoji', avatarData: nextEmo }, 56);
          }
          toast(`${nextEmo} 頭像表情已更新！`);
        } else {
          toast('❌ ' + (r?.error || '頭像更新失敗'));
        }
      };
    }

    const refreshPreviewAndChips = () => {
      if (previewWrap) {
        previewWrap.innerHTML = renderPrivatePreviewHtml(ownNum, lobbyDraft.weight, lobbyDraft.scene, lobbyDraft.hint);
      }
      main.querySelectorAll('[data-lobby-weight]').forEach((b) => b.classList.toggle('is-active', b.dataset.lobbyWeight === lobbyDraft.weight));
      main.querySelectorAll('[data-lobby-scene]').forEach((b) => b.classList.toggle('is-active', b.dataset.lobbyScene === lobbyDraft.scene));
      main.querySelectorAll('[data-lobby-hint]').forEach((b) => b.classList.toggle('active', b.dataset.lobbyHint === lobbyDraft.hint));
    };

    const saveDossier = async (showSavedToast = true) => {
      const r = await playerAction('set_gift_hint', {
        weight: lobbyDraft.weight,
        scene: lobbyDraft.scene,
        hint: (lobbyDraft.hint || '').trim()
      });
      if (r && r.ok && showSavedToast) {
        toast('📋 神祕禮物檔案已更新！');
      } else if (r && !r.ok && r.error) {
        toast('❌ ' + r.error);
      }
    };

    main.querySelectorAll('[data-lobby-weight]').forEach((b) => {
      b.onclick = () => {
        playSfx('click');
        lobbyDraft.weight = lobbyDraft.weight === b.dataset.lobbyWeight ? '' : b.dataset.lobbyWeight;
        refreshPreviewAndChips();
        saveDossier(true);
      };
    });

    main.querySelectorAll('[data-lobby-scene]').forEach((b) => {
      b.onclick = () => {
        playSfx('click');
        lobbyDraft.scene = lobbyDraft.scene === b.dataset.lobbyScene ? '' : b.dataset.lobbyScene;
        refreshPreviewAndChips();
        saveDossier(true);
      };
    });

    main.querySelectorAll('[data-lobby-hint]').forEach((b) => {
      b.onclick = () => {
        playSfx('click');
        const val = lobbyDraft.hint === b.dataset.lobbyHint ? '' : b.dataset.lobbyHint;
        lobbyDraft.hint = val;
        inHint.value = val;
        refreshPreviewAndChips();
        saveDossier(true);
      };
    });

    inHint.oninput = () => {
      lobbyDraft.hint = inHint.value;
      refreshPreviewAndChips();
    };

    document.getElementById('fHint').onsubmit = (e) => {
      e.preventDefault();
      playSfx('click');
      lobbyDraft.hint = inHint.value.trim();
      inHint.value = lobbyDraft.hint;
      refreshPreviewAndChips();
      saveDossier(true);
    };
  }

  // ---------- Stage 01: Secret Curse ----------
  function renderCurse(main, me) {
    const cur = state.curse || {};
    const target = cur.myTargetId ? state.players.find((x) => x.id === cur.myTargetId) : null;
    const others = state.players.filter((p) => !p.isOffsite && p.id !== me.id);

    main.innerHTML = `
      <div class="card phone-center">
        ${countdownMarkup()}
        <img src="/assets/art-curse.png" alt="秘密詛咒" class="stage-art-badge art-sm" />
        <div class="phase-eyebrow">PHASE 01 · SOCIAL ENGINEERING · 秘密詛咒契約</div>
        <h2 style="font-size:1.35rem;">${target ? '🕯️ 已偷偷點名（鎖定前可改選）' : '🕯️ 偷偷詛咒一位同事'}</h2>
        ${target ? `
          <div class="flex-center" style="padding:9px 16px;border-radius:14px;background:var(--crimson-soft);border:1.5px solid var(--crimson);">
            ${avatarHtml(target, 32)}
            <strong class="crimson" style="font-size:1.05rem;">目前選擇：${esc(target.name)}</strong>
          </div>
          <p class="xs muted">點選下方其他人即可立即更換目標；時間到或主持人鎖定時自動生效 🤫</p>` : `
          <p class="muted small">終局結算時，被詛咒越多次會被扣分（每票 -30 分），最多票成為「全場公敵」！</p>`}
        <div class="avatar-cloud" style="justify-content:center;width:100%;">
          ${others.map((p) => {
            const isPicked = cur.myTargetId === p.id;
            return `
              <button type="button" class="avatar-chip ${isPicked ? 'is-done' : ''}" data-curse="${esc(p.id)}" style="${isPicked ? 'border-color:var(--crimson);background:var(--crimson-soft);' : ''}">
                ${avatarHtml(p, 34)}
                <span>${isPicked ? '✓ ' : ''}${esc(p.name)}</span>
              </button>`;
          }).join('')}
        </div>
        <div class="tag tag-gold mt-sm" data-live="curseCount"></div>
      </div>`;

    main.querySelectorAll('[data-curse]').forEach((btn) => {
      btn.onclick = () => {
        if (cur.myTargetId === btn.dataset.curse) return;
        playSfx('curse');
        playerAction('curse', { targetId: btn.dataset.curse });
      };
    });
  }

  // ---------- Stage 02: Consensus Majority Rule ----------
  function renderMinority(main) {
    const m = state.minority || {};
    const q = m.question;
    if (!q) {
      main.innerHTML = `<div class="card phone-center"><h2>⚖️ 默契多數決準備中…</h2></div>`;
      return;
    }

    if (m.revealed) {
      const hasVoted = Boolean(m.myVote);
      const won = hasVoted && (m.winningSide === 'TIE' || m.myVote === m.winningSide);
      const totalVotes = (m.countA || 0) + (m.countB || 0);
      const pctA = totalVotes ? Math.round(((m.countA || 0) / totalVotes) * 100) : 0;
      const pctB = totalVotes ? (100 - pctA) : 0;
      const barA = totalVotes ? pctA : 50;
      const barB = totalVotes ? pctB : 50;
      const resultHeading = !hasVoted
        ? '⏰ 本題未作答（下次記得投票！）'
        : m.winningSide === 'TIE'
          ? '🤝 勢均力敵平手！保底 +50 分！'
          : won
            ? '🎉 你押中多數派！+150 分！'
            : '😅 你落在少數派（下次跟緊大家！）';
      main.innerHTML = `
        <div class="card phone-center">
          <img src="/assets/art-minority.png" alt="默契多數決" class="stage-art-badge art-sm" />
          <div class="phase-eyebrow">PHASE 02 · CONSENSUS VOTE · 全場默契多數決</div>
          <span class="tag ${won ? 'tag-holly' : 'tag-crimson'}">第 ${m.currentIdx + 1} / ${m.total} 題結果</span>
          <h2 style="font-size:1.45rem;" class="${won ? 'holly' : 'crimson'}">
            ${resultHeading}
          </h2>
          <p class="small muted">你選了：<strong>${m.myVote ? (m.myVote === 'A' ? `A. ${esc(q.a)}` : `B. ${esc(q.b)}`) : '未作答'}</strong></p>
          <div class="tug-bar">
            <div class="tug-a" style="width:${barA}%;"></div>
            <div class="tug-b" style="width:${barB}%;"></div>
          </div>
          <div class="flex-between" style="width:100%;font-weight:800;font-size:0.9rem;">
            <span class="crimson">A：${m.countA} 票 (${pctA}%)</span>
            <span class="ice">B：${m.countB} 票 (${pctB}%)</span>
          </div>
          <p class="xs muted mt-sm">等待主持人進入下一題…</p>
        </div>`;
      return;
    }

    main.innerHTML = `
      <div class="card phone-center">
        ${countdownMarkup()}
        <div class="phase-eyebrow">PHASE 02 · CONSENSUS VOTE · 全場默契多數決</div>
        <div class="flex-center gap-sm">
          <img src="/assets/art-minority.png" alt="默契多數決" class="stage-art-badge art-sm" style="width:56px;height:56px;" />
          <div style="text-align:left;">
            <span class="tag tag-gold">⚖️ 多數派獲勝 +150 分</span>
            <div class="xs muted" style="margin-top:3px;font-weight:800;">第 ${m.currentIdx + 1} / ${m.total} 題</div>
          </div>
        </div>
        <h3 style="font-size:1.22rem;line-height:1.4;">${esc(q.q)}</h3>
        <button type="button" class="btn ${m.myVote === 'A' ? 'btn-primary' : 'btn-ghost'} btn-lg btn-block" data-mv="A">
          ${m.myVote === 'A' ? '✓ ' : ''}A. ${esc(q.a)}
        </button>
        <button type="button" class="btn ${m.myVote === 'B' ? 'btn-ice' : 'btn-ghost'} btn-lg btn-block" data-mv="B">
          ${m.myVote === 'B' ? '✓ ' : ''}B. ${esc(q.b)}
        </button>
        ${m.myVote
          ? `<div class="tag tag-holly">✅ 目前已選 ${esc(m.myVote)}（開票前點另一邊可隨時改選）</div>`
          : `<div class="xs muted">猜猜看大家都會選哪一邊！點選後開票前仍可隨時改選</div>`}
        <div class="xs muted" data-live="minCount"></div>
      </div>`;

    main.querySelectorAll('[data-mv]').forEach((b) => {
      b.onclick = () => {
        if (m.myVote === b.dataset.mv) return;
        playSfx('click');
        playerAction('minority', { side: b.dataset.mv });
      };
    });
  }

  // ---------- Mid-game: Intermission Leaderboard ----------
  function renderIntermission(main, me) {
    main.innerHTML = `
      <div class="card phone-center">
        <img src="/assets/art-podium.png" alt="中場積分榜" class="stage-art-hero" style="max-height:132px;" />
        <div class="phase-eyebrow">MID-GAME LEADERBOARD</div>
        <h2>🏆 中場戰況播報</h2>
        <div id="intermissionBox" style="width:100%;"></div>
        <p class="xs muted">下半場《估價×快問》、《靈魂畫師》與《命運轉盤》還有超大翻盤機會！</p>
      </div>`;
    updateIntermissionLive(me);
  }

  function updateIntermissionLive(me) {
    const box = document.getElementById('intermissionBox');
    if (!box || !state?.intermission) return;
    const ranked = state.intermission.rankedOnsite || [];
    const topK = state.intermission.topK || state.topPickCount || 5;
    const myEntry = ranked.find((r) => r.id === me.id) || { rank: me.rank || 0, score: me.score || 0 };
    const cutoff = ranked[Math.min(topK - 1, ranked.length - 1)];
    const inTop = myEntry.rank > 0 && myEntry.rank <= topK;
    const gap = cutoff ? Math.max(0, (cutoff.score || 0) - (myEntry.score || 0) + 1) : 0;

    box.innerHTML = `
      <div class="phone-gift-hero" style="padding:18px;margin-bottom:12px;">
        <div class="rank-crown ${myEntry.rank === 1 ? 'rank-1' : ''}">目前第 ${myEntry.rank || '-'} 名</div>
        <div class="giant-num" style="font-size:3rem;">${myEntry.score} <span style="font-size:1.1rem;">分</span></div>
        <div style="font-weight:900;font-size:1rem;" class="${inTop ? 'holly' : 'crimson'}">
          ${inTop ? `🔥 你目前穩居前 ${topK} 名選禮區！` : `⚡ 距離前 ${topK} 名只差 ${gap} 分！`}
        </div>
      </div>
      <div class="score-board-list">
        ${ranked.slice(0, topK).map((r) => `
          <div class="score-row is-top5" style="grid-template-columns:36px 1fr 68px;padding:8px 12px;">
            <strong class="font-display">#${r.rank}</strong>
            <span style="text-align:left;font-weight:800;">${esc(r.name)}${r.id === me.id ? ' (你)' : ''}</span>
            <strong class="font-display gold" style="text-align:right;">${r.score}分</strong>
          </div>`).join('')}
      </div>`;
  }

  function appraiserPhotoHtml(it) {
    const emoji = esc(it?.emoji || '🎁');
    const hasImg = Boolean(it && it.img);
    return `
      <div class="appraiser-photo-wrap">
        <div class="appraiser-photo-frame appraiser-photo-phone${hasImg ? '' : ' is-fallback'}">
          ${hasImg ? `<img src="${esc(it.img)}" alt="${esc(it.name || '商品照片')}" onerror="this.parentElement.classList.add('is-fallback')" />` : ''}
          <span class="appraiser-photo-fallback" aria-hidden="${hasImg ? 'true' : 'false'}">${emoji}</span>
        </div>
      </div>`;
  }

  // ---------- Stage 03: Gold Appraiser & Office Quiz ----------
  function renderAppraiser(main, me) {
    const app = state.appraiser || {};
    const it = app.item;
    if (!it) {
      main.innerHTML = `<div class="card phone-center"><h2>💰 黃金估價師準備中…</h2></div>`;
      return;
    }

    if (it.mode === 'price') {
      if (app.revealed) {
        const myTop = (app.priceTop3 || []).find((x) => x.pid === me.id || x.playerId === me.id);
        const hi = app.priceWildest?.highest;
        const lo = app.priceWildest?.lowest;
        const isMeHi = hi && (hi.pid === me.id || hi.playerId === me.id);
        const isMeLo = lo && (lo.pid === me.id || lo.playerId === me.id);
        main.innerHTML = `
          <div class="card phone-center">
            <img src="/assets/art-appraiser.png" alt="黃金估價師" class="stage-art-badge art-sm" />
            <span class="tag tag-gold">第 ${app.currentIdx + 1} / ${app.total} 題揭曉</span>
            ${appraiserPhotoHtml(it)}
            <h3>${esc(it.name)}</h3>
            <div class="gift-ticket ticket-lg">NT$ ${Number(it.officialPrice || 0).toLocaleString()}</div>
            <p class="small">
              你的估價：<strong>${app.myPriceGuess !== null ? 'NT$ ' + Number(app.myPriceGuess).toLocaleString() : '未出價'}</strong>
            </p>
            ${myTop ? `<div class="tag tag-holly" style="font-size:0.95rem;">🏆 恭喜進入最精準前 3 名！+${myTop.bonus} 分</div>` : ''}
            ${isMeHi ? `<div class="tag tag-crimson">🚀 榮獲本題「盤子最高估價王」！</div>` : ''}
            ${isMeLo && !isMeHi ? `<div class="tag tag-ice">🪙 榮獲本題「最狂低估價王」！</div>` : ''}
            ${it.note ? `<p class="xs muted">${esc(it.note)}</p>` : ''}
            <p class="xs muted mt-sm">等待主持人進入下一題…</p>
          </div>`;
        return;
      }

      if (app.myPriceGuess !== null && priceEditRoundIdx !== app.currentIdx) {
        main.innerHTML = `
          <div class="card phone-center">
            ${countdownMarkup()}
            <img src="/assets/art-appraiser.png" alt="黃金估價師" class="stage-art-badge art-sm" />
            <span class="tag tag-holly">✅ 目前已出價（揭曉前可修改）</span>
            ${appraiserPhotoHtml(it)}
            <h3>${esc(it.name)}</h3>
            <div class="gift-ticket ticket-lg">NT$ ${Number(app.myPriceGuess).toLocaleString()}</div>
            <button type="button" class="btn btn-ghost btn-sm" id="btnEditPrice">✏️ 修改估價金額</button>
            <p class="xs muted">若不修改，時間到或揭曉時自動以此金額計分！</p>
            <div class="xs muted" data-live="appCount"></div>
          </div>`;
        const editBtn = document.getElementById('btnEditPrice');
        if (editBtn) {
          editBtn.onclick = () => {
            playSfx('click');
            priceEditRoundIdx = app.currentIdx;
            render();
          };
        }
        return;
      }

      const prefillVal = app.myPriceGuess !== null ? String(app.myPriceGuess) : '';
      main.innerHTML = `
        <div class="card phone-center">
          ${countdownMarkup()}
          <div class="phase-eyebrow">PHASE 03 · THREAT INTEL · 黃金估價 × 聖誕快問快答</div>
          <div class="flex-center gap-sm">
            <img src="/assets/art-appraiser.png" alt="黃金估價師" class="stage-art-badge art-sm" style="width:56px;height:56px;" />
            <div style="text-align:left;">
              <span class="tag tag-gold">💰 黃金估價師 · 第 ${app.currentIdx + 1} / ${app.total} 題</span>
              <div class="xs muted" style="margin-top:3px;">最接近官方價格前 3 名拿高分！</div>
            </div>
          </div>
          ${appraiserPhotoHtml(it)}
          <h3 style="font-size:1.25rem;">${esc(it.name)}</h3>
          <p class="small muted">${esc(it.hint || '')}</p>
          <form id="fPrice" style="width:100%;display:flex;flex-direction:column;gap:10px;">
            <input type="number" id="inPrice" inputmode="numeric" min="1" step="1" value="${esc(prefillVal)}" placeholder="輸入台幣金額（例：399）" style="text-align:center;font-size:1.55rem;font-weight:900;" required />
            <div class="flex-center flex-wrap gap-sm">
              <button type="button" class="hint-chip" data-nudge="100">+100</button>
              <button type="button" class="hint-chip" data-nudge="500">+500</button>
              <button type="button" class="hint-chip" data-nudge="1000">+1000</button>
              <button type="button" class="hint-chip" data-nudge="-50">-50</button>
            </div>
            <button type="submit" class="btn btn-gold btn-lg btn-block">💰 ${app.myPriceGuess !== null ? '更新我的估價！' : '送出估價！'}</button>
          </form>
          <div class="xs muted" data-live="appCount"></div>
        </div>`;

      const inPrice = document.getElementById('inPrice');
      main.querySelectorAll('[data-nudge]').forEach((b) => {
        b.onclick = () => {
          playSfx('click');
          const cur = Number(inPrice.value) || 0;
          inPrice.value = String(Math.max(10, cur + Number(b.dataset.nudge)));
        };
      });
      document.getElementById('fPrice').onsubmit = (e) => {
        e.preventDefault();
        const v = Number(inPrice.value);
        if (Number.isNaN(v) || v < 0) return;
        playSfx('click');
        priceEditRoundIdx = -1;
        playerAction('appraise', { price: v });
      };
      return;
    }

    // Mode: ABCD Quiz
    const letters = ['A', 'B', 'C', 'D'];
    const colors = ['var(--crimson)', 'var(--ice)', 'var(--gold-dark)', 'var(--holly)'];
    const myC = app.myQuizChoice;

    main.innerHTML = `
      <div class="card phone-center">
        ${!app.revealed ? countdownMarkup() : ''}
        <div class="phase-eyebrow">PHASE 03 · THREAT INTEL · 黃金估價 × 聖誕快問快答</div>
        <span class="tag tag-crimson">${esc(it.catLabel || '快問快答')} · 第 ${app.currentIdx + 1} / ${app.total} 題</span>
        <h3 style="font-size:1.15rem;line-height:1.45;">${esc(it.q)}</h3>
        ${app.revealed ? `
          <div style="width:100%;padding:16px;border-radius:16px;background:var(--card-paper);border:2px solid ${myC === it.correctIdx ? 'var(--holly)' : 'var(--crimson)'};">
            <h2 class="${myC === it.correctIdx ? 'holly' : 'crimson'}" style="font-size:1.4rem;">
              ${myC === it.correctIdx ? '✅ 答對啦！+100 分' : myC === -1 ? '⏰ 本題未作答' : '❌ 差一點點！'}
            </h2>
            <p class="small" style="font-weight:800;margin-top:6px;">正解：${letters[it.correctIdx]} · ${esc(it.opts[it.correctIdx])}</p>
            ${it.explain ? `<p class="xs muted mt-sm">${esc(it.explain)}</p>` : ''}
          </div>` : `
          <div class="phone-abcd-grid">
            ${(it.opts || []).map((o, i) => `
              <button type="button" class="phone-opt-btn ${myC === i ? 'picked' : ''}" data-qa="${i}">
                <span class="opt-badge" style="background:${colors[i]};">${myC === i ? '✓' : letters[i]}</span>
                <span class="small" style="line-height:1.3;">${esc(o)}</span>
              </button>`).join('')}
          </div>
          ${myC !== -1
            ? `<div class="tag tag-holly">✅ 目前已選 ${letters[myC]}（揭曉前點別項可隨時改選）</div>`
            : `<div class="xs muted">點選即可作答，揭曉前不小心按錯可隨時改選！</div>`}
          <div class="xs muted" data-live="appCount"></div>`}
      </div>`;

    main.querySelectorAll('[data-qa]').forEach((b) => {
      b.onclick = () => {
        const nextChoice = Number(b.dataset.qa);
        if (myC === nextChoice) return;
        playSfx('click');
        playerAction('answer', { choice: nextChoice });
      };
    });
  }

  // ---------- Stage 04: Soul Painter ----------
  function renderDrawing(main, me) {
    const dr = state.drawing || {};
    const round = dr.round || 1;
    const totalRounds = dr.totalRounds || 4;

    // --- SubPhase 1: DRAW (40s) ---
    if (dr.subPhase === 'draw') {
      if (dr.mySubmitted) {
        main.innerHTML = `
          <div class="card phone-center">
            ${countdownMarkup()}
            <img src="/assets/art-drawing.png" alt="靈魂畫師" class="stage-art-badge art-sm" />
            <div class="phase-eyebrow">PHASE 04 · 靈魂畫師大賽（第 ${round}/${totalRounds} 回合）</div>
            <span class="tag tag-holly">✅ 靈魂畫作已送出畫廊！</span>
            <h2>題目：「${esc(dr.prompt || '聖誕派對')}」</h2>
            <p class="small muted">稍等其他同事收筆，馬上開啟匿名美術館投票！</p>
            <div class="tag tag-gold" data-live="drawCount"></div>
          </div>`;
        return;
      }
      renderCreamSketchbook(main, {
        badge: `🎨 第 ${round}/${totalRounds} 回合 · 靈魂畫師大賽`,
        prompt: dr.prompt || '聖誕派對',
        submitLabel: '🎨 掛上匿名靈魂美術館！'
      });
      return;
    }

    // --- SubPhase 2: VOTE (30s 2-Step Anonymous Gallery Voting) ---
    if (dr.subPhase === 'vote') {
      if (dr.myVote) {
        const gallery = dr.gallery || [];
        const bestArt = gallery.find((g) => g.id === dr.myVote.bestArtId);
        const funnyArt = gallery.find((g) => g.id === dr.myVote.funniestId);
        main.innerHTML = `
          <div class="card phone-center">
            ${countdownMarkup()}
            <img src="/assets/art-drawing.png" alt="投票完成" class="stage-art-badge art-sm" />
            <div class="phase-eyebrow">PHASE 04 · 第 ${round}/${totalRounds} 回合 · 匿名票選</div>
            <span class="tag tag-holly">✅ 你的靈魂投票已送出！</span>
            <h2>等待大螢幕揭曉作者與冠軍…</h2>
            <div class="flex-center flex-wrap gap-sm">
              ${bestArt ? `<span class="tag tag-gold">🏆 最佳畫作：#${bestArt.galleryNum}</span>` : ''}
              ${funnyArt ? `<span class="tag tag-crimson">😂 最爆笑歪樓：#${funnyArt.galleryNum}</span>` : ''}
            </div>
            <div class="tag tag-gold" data-live="drawVoteCount"></div>
          </div>`;
        return;
      }

      const gallery = dr.gallery || [];
      const curVoteKey = `${round}_${dr.prompt || ''}_${gallery.length}`;
      if (speedVoteKey !== curVoteKey) {
        speedVoteKey = curVoteKey;
        speedVoteDraft = { bestArtId: '', funniestId: '' };
      }

      const isMyArt = (g) => Boolean(g.isMine || g.id === me.id || g.playerId === me.id);
      const votableCount = gallery.filter((g) => !isMyArt(g)).length;

      main.innerHTML = `
        <div class="card phone-center">
          ${countdownMarkup()}
          <div class="phase-eyebrow">PHASE 04 · 第 ${round}/${totalRounds} 回合 · 匿名畫廊投票</div>
          <h3 style="font-size:1.15rem;">題目：「<span class="crimson">${esc(dr.prompt || '')}</span>」</h3>
          <p class="xs muted">步驟 1 必選 <strong>🏆 最佳靈魂畫作</strong>，步驟 2 推薦選 <strong>😂 最爆笑歪樓</strong>（自己的畫作已鎖定不可自投！）</p>

          <div class="phone-vote-steps">
            <div class="phone-vote-step-pill" id="stepBestPill">1️⃣ 🏆 最佳畫作<br/><span class="xs muted">尚未選擇（必選）</span></div>
            <div class="phone-vote-step-pill" id="stepFunnyPill">2️⃣ 😂 最爆笑歪樓<br/><span class="xs muted">尚未選擇（推薦）</span></div>
          </div>

          ${votableCount > 0 ? `
            <div class="speed-gallery" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;">
              ${gallery.map((g) => {
                const mine = isMyArt(g);
                if (mine) {
                  return `
                    <div class="speed-art-card soul-art-card is-mine-disabled" style="padding:8px;">
                      <div class="flex-between" style="font-size:0.8rem;font-weight:900;">
                        <span class="tag tag-gold">#${g.galleryNum}</span>
                        <span class="xs crimson">我的畫作</span>
                      </div>
                      <img src="${esc(g.image)}" alt="我的作品 #${g.galleryNum}" />
                      <div class="xs muted text-center" style="font-weight:800;padding:4px 0;">🔒 不可投自己</div>
                    </div>`;
                }
                return `
                  <div class="speed-art-card" data-art-card="${esc(g.id)}" data-art-num="${g.galleryNum}" style="padding:8px;">
                    <div class="flex-between" style="font-size:0.8rem;font-weight:900;">
                      <span class="tag tag-gold">#${g.galleryNum}</span>
                      <span class="xs muted">匿名展出</span>
                    </div>
                    <img src="${esc(g.image)}" alt="作品 #${g.galleryNum}" />
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                      <button type="button" class="btn btn-ghost btn-sm" style="padding:5px 4px;font-size:0.74rem;min-height:34px;" data-vbest="${esc(g.id)}">🏆 最佳</button>
                      <button type="button" class="btn btn-ghost btn-sm" style="padding:5px 4px;font-size:0.74rem;min-height:34px;" data-vfunny="${esc(g.id)}">😂 歪樓</button>
                    </div>
                  </div>`;
              }).join('')}
            </div>
            <button type="button" class="btn btn-gold btn-lg btn-block" id="btnSubDrawVote">✨ 送出匿名投票！</button>
          ` : `
            <div class="muted small" style="padding:20px 0;">目前畫廊裡還沒有其他同事的作品可以投票，請等待主持人揭曉！</div>
          `}
          <div class="xs muted" data-live="drawVoteCount"></div>
        </div>`;

      const numById = new Map(gallery.map((g) => [g.id, g.galleryNum]));
      const syncVoteButtons = () => {
        main.querySelectorAll('[data-vbest]').forEach((b) => {
          const on = b.dataset.vbest === speedVoteDraft.bestArtId;
          b.classList.toggle('btn-gold', on);
          b.classList.toggle('btn-ghost', !on);
        });
        main.querySelectorAll('[data-vfunny]').forEach((b) => {
          const on = b.dataset.vfunny === speedVoteDraft.funniestId;
          b.classList.toggle('btn-primary', on);
          b.classList.toggle('btn-ghost', !on);
        });
        main.querySelectorAll('[data-art-card]').forEach((c) => {
          const id = c.dataset.artCard;
          c.classList.toggle('is-voted', id === speedVoteDraft.bestArtId || id === speedVoteDraft.funniestId);
        });
        const bestPill = document.getElementById('stepBestPill');
        if (bestPill) {
          const bNum = numById.get(speedVoteDraft.bestArtId);
          bestPill.classList.toggle('is-set-best', Boolean(bNum));
          bestPill.innerHTML = bNum
            ? `1️⃣ 🏆 最佳畫作<br/><strong>已選 #${bNum} 號 ✓</strong>`
            : `1️⃣ 🏆 最佳畫作<br/><span class="xs muted">尚未選擇（必選）</span>`;
        }
        const funnyPill = document.getElementById('stepFunnyPill');
        if (funnyPill) {
          const fNum = numById.get(speedVoteDraft.funniestId);
          funnyPill.classList.toggle('is-set-funny', Boolean(fNum));
          funnyPill.innerHTML = fNum
            ? `2️⃣ 😂 最爆笑歪樓<br/><strong>已選 #${fNum} 號 ✓</strong>`
            : `2️⃣ 😂 最爆笑歪樓<br/><span class="xs muted">尚未選擇（推薦）</span>`;
        }
      };

      main.querySelectorAll('[data-vbest]').forEach((b) => {
        b.onclick = () => {
          playSfx('click');
          speedVoteDraft.bestArtId = speedVoteDraft.bestArtId === b.dataset.vbest ? '' : b.dataset.vbest;
          syncVoteButtons();
        };
      });
      main.querySelectorAll('[data-vfunny]').forEach((b) => {
        b.onclick = () => {
          playSfx('click');
          speedVoteDraft.funniestId = speedVoteDraft.funniestId === b.dataset.vfunny ? '' : b.dataset.vfunny;
          syncVoteButtons();
        };
      });
      syncVoteButtons();

      const btnSub = document.getElementById('btnSubDrawVote');
      if (btnSub) {
        btnSub.onclick = async () => {
          if (!speedVoteDraft.bestArtId) {
            playSfx('wrong');
            return toast('請先選出 1 幅 🏆 最佳靈魂畫作（必選）喔！');
          }
          btnSub.disabled = true;
          playSfx('win');
          const r = await playerAction('vote_drawing', {
            bestArtId: speedVoteDraft.bestArtId,
            funniestId: speedVoteDraft.funniestId || null
          });
          if (!r.ok) {
            btnSub.disabled = false;
            toast('❌ ' + (r.error || '投票失敗'));
          }
        };
      }
      return;
    }

    // --- SubPhase 3: RESULT (Personal Artwork Stats + Round Champions) ---
    if (dr.subPhase === 'result') {
      const res = dr.results || {};
      const entries = res.entries || [];
      const myEntry = entries.find((e) => e.playerId === me.id);
      const bestWinners = (res.bestWinners && res.bestWinners.length)
        ? res.bestWinners
        : entries.filter((e) => e.isBestChamp);
      const funnyWinners = (res.funnyWinners && res.funnyWinners.length)
        ? res.funnyWinners
        : entries.filter((e) => e.isFunnyChamp);
      const bw = bestWinners[0];
      const fw = funnyWinners[0];

      main.innerHTML = `
        <div class="card phone-center">
          <div class="phase-eyebrow">PHASE 04 · 第 ${round}/${totalRounds} 回合結果</div>
          <span class="tag tag-gold">🎉 靈魂畫師作者大公開</span>
          <h2 style="font-size:1.3rem;">題目：「${esc(dr.prompt || '')}」</h2>

          ${myEntry ? `
            <div class="speed-art-card ${myEntry.isBestChamp ? 'is-winner-best' : myEntry.isFunnyChamp ? 'is-winner-funny' : ''}" style="width:100%;padding:14px;">
              <div class="flex-between">
                <span class="tag tag-gold">我的作品 #${myEntry.galleryNum}</span>
                <span class="tag tag-holly" style="font-size:0.92rem;">+${myEntry.pointsEarned || 0} 分</span>
              </div>
              <img src="${esc(myEntry.image)}" alt="我的作品" />
              <div class="flex-center flex-wrap gap-sm">
                <span class="tag tag-gold">🏆 最佳票：${myEntry.bestVotes || 0} 票</span>
                <span class="tag tag-crimson">😂 爆笑票：${myEntry.funnyVotes || 0} 票</span>
              </div>
              ${(myEntry.isBestChamp || myEntry.isFunnyChamp) ? `
                <div class="rank-crown rank-1" style="margin:2px auto 0;">
                  ${myEntry.isBestChamp && myEntry.isFunnyChamp ? '👑 雙料大滿貫冠軍！' : myEntry.isBestChamp ? '🏆 恭喜奪得最佳畫作冠軍！' : '😂 恭喜奪得最爆笑歪樓冠軍！'}
                </div>` : ''}
            </div>` : `
            <div class="muted small" style="padding:8px 0;">本回合未送出畫作，下回合記得交稿拿高分喔！</div>`}

          <div class="grid-2" style="width:100%;gap:10px;">
            ${bw ? `
              <div class="speed-art-card is-winner-best" style="padding:10px;">
                <span class="tag tag-gold">🏆 最佳冠軍</span>
                <img src="${esc(bw.image)}" alt="最佳冠軍" />
                <strong class="small">${bestWinners.map((w) => esc(w.playerName)).join('、')}（${bw.bestVotes || 0}票）</strong>
              </div>` : ''}
            ${fw ? `
              <div class="speed-art-card is-winner-funny" style="padding:10px;">
                <span class="tag tag-crimson">😂 最爆笑冠軍</span>
                <img src="${esc(fw.image)}" alt="最爆笑冠軍" />
                <strong class="small">${funnyWinners.map((w) => esc(w.playerName)).join('、')}（${fw.funnyVotes || 0}票）</strong>
              </div>` : ''}
          </div>

          <div class="xs muted">🏆 每票 +30・冠軍 +100｜😂 每票 +20・冠軍 +80</div>
          <p class="xs muted">${round < totalRounds ? `準備進入第 ${round + 1} 回合（換新題目）！` : '下一站：命運翻牌與積分逆轉轉盤！'}</p>
        </div>`;
      return;
    }

    main.innerHTML = `<div class="card phone-center"><img src="/assets/art-drawing.png" alt="靈魂畫師" class="stage-art-badge art-sm" /><h2>🎨 靈魂畫師大賽準備中…</h2><p class="muted small">請稍候大螢幕切換下一個步驟！</p></div>`;
  }

  // ---------- Cream Sketchbook Component (#FFFDF7 + #241712) ----------
  function renderCreamSketchbook(main, { badge, prompt, submitLabel }) {
    main.innerHTML = `
      <div class="card phone-center" style="gap:10px;padding:16px;">
        ${countdownMarkup()}
        <div class="phase-eyebrow">PHASE 04 · SOUL PAINTER · 靈魂畫師大賽</div>
        <span class="tag tag-gold">${esc(badge)}</span>
        <div style="width:100%;padding:10px 14px;border-radius:14px;background:var(--card-paper);border:2px solid var(--border-gold);">
          <div class="xs muted">本輪題目</div>
          <div style="font-size:1.3rem;font-weight:900;color:var(--crimson);">「${esc(prompt)}」</div>
        </div>

        <canvas id="drawPad" width="360" height="270" class="draw-canvas-cream"></canvas>

        <div class="draw-tools">
          ${DRAW_COLORS.map((c, idx) => `
            <button type="button" class="swatch ${idx === 0 ? 'active' : ''}" style="background:${c.hex};" data-col="${c.hex}" title="${c.name}" aria-label="${c.name}"></button>`).join('')}
          <button type="button" class="btn btn-ghost btn-sm" data-col="#FFFDF7" title="橡皮擦">🧽 擦</button>
        </div>

        <div class="draw-tools">
          <button type="button" class="btn btn-ghost btn-sm" data-sz="3">細</button>
          <button type="button" class="btn btn-gold btn-sm" data-sz="6">中</button>
          <button type="button" class="btn btn-ghost btn-sm" data-sz="12">粗</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btnUndoStroke">↩ 復原</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btnClrPad">🗑️ 清除</button>
        </div>

        <button type="button" class="btn btn-primary btn-lg btn-block" id="btnSubDraw">${esc(submitLabel)}</button>
      </div>`;

    const c = document.getElementById('drawPad');
    const ctx = c.getContext('2d');
    const PAPER = '#FFFDF7';
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#241712';

    let drawing = false;
    let lastPt = null;
    const history = [];

    const saveSnap = () => {
      try {
        history.push(ctx.getImageData(0, 0, c.width, c.height));
        if (history.length > 20) history.shift();
      } catch (_) {}
    };

    const getPos = (ev) => {
      const r = c.getBoundingClientRect();
      return {
        x: ((ev.clientX - r.left) / r.width) * c.width,
        y: ((ev.clientY - r.top) / r.height) * c.height
      };
    };

    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      saveSnap();
      drawing = true;
      try { c.setPointerCapture(e.pointerId); } catch (_) {}
      const p = getPos(e);
      lastPt = p;
      // Draw a crisp dot immediately on tap
      ctx.beginPath();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.arc(p.x, p.y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    });

    c.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      e.preventDefault();
      const p = getPos(e);
      if (lastPt) {
        const midX = (lastPt.x + p.x) / 2;
        const midY = (lastPt.y + p.y) / 2;
        ctx.quadraticCurveTo(lastPt.x, lastPt.y, midX, midY);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(midX, midY);
      }
      lastPt = p;
    });

    c.style.overscrollBehavior = 'contain';
    c.addEventListener('touchmove', (e) => {
      if (drawing) e.preventDefault();
    }, { passive: false });

    const endDraw = () => {
      if (!drawing) return;
      drawing = false;
      lastPt = null;
    };
    c.addEventListener('pointerup', endDraw);
    c.addEventListener('pointercancel', endDraw);

    main.querySelectorAll('[data-col]').forEach((b) => {
      b.onclick = () => {
        playSfx('click');
        ctx.strokeStyle = b.dataset.col;
        main.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
        if (b.classList.contains('swatch')) b.classList.add('active');
      };
    });

    main.querySelectorAll('[data-sz]').forEach((b) => {
      b.onclick = () => {
        playSfx('click');
        ctx.lineWidth = Number(b.dataset.sz);
        main.querySelectorAll('[data-sz]').forEach((x) => {
          x.classList.remove('btn-gold');
          x.classList.add('btn-ghost');
        });
        b.classList.remove('btn-ghost');
        b.classList.add('btn-gold');
      };
    });

    document.getElementById('btnUndoStroke').onclick = () => {
      playSfx('click');
      if (history.length > 0) ctx.putImageData(history.pop(), 0, 0);
    };

    document.getElementById('btnClrPad').onclick = () => {
      playSfx('click');
      saveSnap();
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, c.width, c.height);
    };

    document.getElementById('btnSubDraw').onclick = async () => {
      const btn = document.getElementById('btnSubDraw');
      btn.disabled = true;
      btn.textContent = '⏳ 上傳畫作中…';
      playSfx('win');
      const imgData = c.toDataURL('image/jpeg', 0.65);
      const r = await playerAction('draw_submit', { image: imgData, imageData: imgData });
      if (!r.ok) {
        btn.disabled = false;
        btn.textContent = submitLabel;
        toast('❌ ' + (r.error || '上傳失敗'));
      }
    };
  }

  // ---------- Stage 05: Fate Cards (3D Flip) × Wheel × Settle ----------
  function renderFate(main, me) {
    const f = state.fate || {};

    if (f.subPhase === 'cards') {
      const my = f.myFlip;
      const romans = ['I', 'II', 'III'];
      main.innerHTML = `
        <div class="card phone-center">
          ${countdownMarkup()}
          <div class="phase-eyebrow">PHASE 05 · ZERO-DAY TWIST · 命運翻牌 × 積分逆轉</div>
          <h2 style="font-size:1.38rem;">🃏 命運塔羅：翻開一張聖誕牌！</h2>
          <p class="small muted">3 張牌藏著驚喜加分、護身符或戲劇反轉，點選一張翻開！</p>

          <div class="fate-cards-row">
            ${[0, 1, 2].map((idx) => {
              const isFlipped = Boolean(my && my.cardIdx === idx);
              return `
                <div class="fate-card-scene" data-fc="${idx}" role="button" tabindex="0" aria-label="命運牌 ${romans[idx]}">
                  <div class="fate-card-inner ${isFlipped ? 'is-flipped' : ''}" id="fateInner_${idx}">
                    <div class="fate-card-back">
                      <img src="/assets/art-fate-back.png" alt="命運牌背" />
                      <span style="position:absolute;bottom:8px;padding:2px 10px;border-radius:999px;background:rgba(15,41,34,0.88);border:1px solid var(--border-gold);font-family:var(--font-display);font-size:0.85rem;font-weight:900;">${romans[idx]}</span>
                    </div>
                    <div class="fate-card-front" id="fateFront_${idx}">
                      ${isFlipped ? fateFaceHtml(my.card) : '<span class="gold" style="font-size:1.5rem;">✨</span>'}
                    </div>
                  </div>
                </div>`;
            }).join('')}
          </div>

          <div id="fateResultBox" style="width:100%;"></div>
          <div class="xs muted" data-live="fateCount"></div>
        </div>`;

      if (my) {
        applyFateFlipDom(my);
      }

      main.querySelectorAll('[data-fc]').forEach((scene) => {
        const handleFlip = async () => {
          if (state.fate?.myFlip || fateFlippedLocal) return;
          fateFlippedLocal = true;
          const idx = Number(scene.dataset.fc);
          playSfx('flip');
          const inner = document.getElementById(`fateInner_${idx}`);
          if (inner) inner.classList.add('is-flipped');
          const res = await playerAction('flip_fate_card', { cardIdx: idx });
          if (res?.flip) {
            applyFateFlipDom(res.flip);
            if ((res.flip.card?.delta || 0) >= 150) fireConfetti(60);
          } else {
            fateFlippedLocal = false;
          }
        };
        scene.onclick = handleFlip;
        scene.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleFlip();
          }
        };
      });
      return;
    }

    if (f.subPhase === 'wheel') {
      const ws = f.wheelState;
      const topK = state.topPickCount || 5;
      const sliceLabelHtml = ws && ws.slice
        ? (() => {
            const parts = splitLeadingEmoji(ws.slice.label);
            return parts.emoji
              ? esc(ws.slice.label)
              : `${esc(ws.slice.icon || '🎡')} ${esc(ws.slice.label)}`;
          })()
        : '';
      main.innerHTML = `
        <div class="card phone-center">
          <div class="phase-eyebrow">PHASE 05 · ZERO-DAY TWIST · 積分逆轉轉盤</div>
          <span class="tag tag-gold">🎡 積分逆轉轉盤 · 第 ${Math.min(f.wheelTotalRounds || 2, (f.wheelRound || 0) + (ws?.applied ? 0 : 1))} / ${f.wheelTotalRounds || 2} 輪</span>
          <h2 style="font-size:1.4rem;">盯緊大螢幕轉盤！</h2>
          ${ws && ws.phase === 'spinning' ? `
            <div class="phone-gift-hero" style="padding:18px;">
              <div style="font-size:2.4rem;">🎡✨</div>
              <h3 class="crimson">命運轉盤高速旋轉中…</h3>
              <p class="small muted">全場積分隨時可能大翻盤！</p>
            </div>` : ws && ws.applied && ws.slice ? `
            <div class="phone-gift-hero" style="padding:18px;">
              <span class="tag tag-crimson">${sliceLabelHtml}</span>
              <p style="font-weight:800;margin-top:10px;line-height:1.5;">${esc(ws.resultText || ws.slice.desc)}</p>
            </div>` : `
            <p class="small muted">等待主持人轉動命運轉盤！所有積分變動都會在「前 ${topK} 名鎖定」前完成，選到的禮物絕不會被搶走！</p>`}
          <div class="pill" style="margin-top:4px;">你的目前積分：<strong class="gold font-display">${me.score} 分</strong>（暫居 #${me.rank || '-'}）</div>
        </div>`;
      return;
    }

    // Settle + Tie-Breaker
    const topK = state.topPickCount || 5;
    const inTop = me.rank > 0 && me.rank <= topK;
    const tb = f.tieBreaker;
    const isTiedMe = Boolean(tb && !tb.resolved && (tb.tiedIds || []).includes(me.id));

    main.innerHTML = `
      <div class="card phone-center">
        <img src="/assets/art-podium.png" alt="終局排名" class="stage-art-hero" style="max-height:130px;" />
        <div class="phase-eyebrow">FINAL RANKING LOCK</div>
        ${tb && !tb.resolved ? `
          <div class="alert-red" style="width:100%;justify-content:center;text-align:center;">
            <strong>⚡ 偵測到前 ${topK} 名門檻同分！${isTiedMe ? '你就在同分名單內，快看大螢幕抽籤！' : '大螢幕即將進行同分生死抽籤！'}</strong>
          </div>` : ''}

        <div class="phone-gift-hero" style="padding:20px;">
          <div class="rank-crown ${me.rank === 1 ? 'rank-1' : ''}">最終名次：第 ${me.rank || '-'} 名</div>
          <div class="giant-num" style="font-size:3rem;">${me.score} <span style="font-size:1.1rem;">分</span></div>
          <p style="font-weight:900;font-size:1.05rem;" class="${inTop ? 'holly' : 'muted'}">
            ${inTop ? `👑 恭喜挺進前 ${topK} 名！馬上享階梯式神祕禮物檔案優先挑選權！` : '🎰 準備參加零自抽隨機聖誕配對！'}
          </p>
        </div>

        ${state.curse?.publicEnemyName ? `
          <div class="tag tag-crimson" style="padding:6px 14px;font-size:0.86rem;">
            🕯️ 本屆全場公敵：【${esc(state.curse.publicEnemyName)}】${state.curse.publicEnemyId === me.id ? '（就是你 😂）' : ''}
          </div>` : ''}
      </div>`;
  }

  function fateFaceHtml(card) {
    if (!card) return '';
    const sign = (card.delta || 0) >= 0 ? '+' : '';
    const parts = splitLeadingEmoji(card.title);
    const icon = parts.emoji || card.icon || '🃏';
    const titleText = parts.emoji ? (parts.text || card.title) : card.title;
    return `
      <div style="font-size:1.6rem;">${esc(icon)}</div>
      <div style="font-weight:900;font-size:0.88rem;line-height:1.25;">${esc(titleText)}</div>
      <div class="font-display ${card.delta >= 0 ? 'holly' : 'crimson'}" style="font-size:1.15rem;font-weight:900;">${sign}${card.delta || 0}</div>`;
  }

  function applyFateFlipDom(myFlip) {
    if (!myFlip || !myFlip.card) return;
    const idx = myFlip.cardIdx;
    const inner = document.getElementById(`fateInner_${idx}`);
    const front = document.getElementById(`fateFront_${idx}`);
    if (front) front.innerHTML = fateFaceHtml(myFlip.card);
    if (inner && !inner.classList.contains('is-flipped')) {
      inner.classList.add('is-flipped');
    }
    const box = document.getElementById('fateResultBox');
    if (box) {
      const c = myFlip.card;
      const sign = (c.delta || 0) >= 0 ? '+' : '';
      const parts = splitLeadingEmoji(c.title);
      const heading = parts.emoji
        ? esc(c.title)
        : `${esc(c.icon || '✨')} ${esc(c.title)}`;
      box.innerHTML = `
        <div style="padding:12px 14px;border-radius:14px;background:var(--card-paper);border:2px solid var(--border-gold);text-align:center;">
          <div style="font-weight:900;font-size:1.05rem;">${heading}（${sign}${c.delta || 0} 分）</div>
          <div class="small muted" style="margin-top:4px;">${esc(c.desc || '')}</div>
          ${c.shield ? `<div class="tag tag-holly mt-sm">🛡️ 已獲得詛咒護身符（結算扣分減半！）</div>` : ''}
        </div>`;
    }
  }

  // ---------- Stage 06: Top-K Pick (Tiered Mystery Dossier Picker) ----------
  function renderTop5Pick(main, me) {
    const tp = state.top5Pick || {};
    const tierPlan = Array.isArray(tp.tierPlan) && tp.tierPlan.length
      ? tp.tierPlan
      : (tp.topK === 3 ? [5, 4, 3] : [5, 4, 4, 3, 3]);
    const isMyTurn = Boolean(tp.currentPickerId && tp.currentPickerId === me.id && !tp.remainingAssigned);
    const currentLimit = tp.currentCandidateLimit || tierPlan[tp.currentIndex || 0] || (tp.candidates || []).length || 3;

    if (isMyTurn) {
      const cands = tp.candidates || [];
      if (pendingTop5GiftId && !cands.some((c) => c.id === pendingTop5GiftId)) {
        pendingTop5GiftId = null;
      }

      main.innerHTML = `
        <div class="card phone-center" style="border:3px solid var(--gold);box-shadow:0 0 32px var(--gold-glow);">
          <div class="rank-crown rank-1" style="font-size:0.96rem;padding:6px 14px;">👑 輪到你了！第 ${me.rank} 名專屬：${currentLimit} 選 1 神秘盲盒</div>
          <h2 style="font-size:1.32rem;">細看神祕禮物檔案，帶走最心儀的那一盒！</h2>
          <p class="xs muted">系統已自動排除你自己帶來的禮物，保證 100% 不自抽！</p>

          <div class="mystery-grid phone-dossier-grid">
            ${cands.map((c) => {
              const sel = pendingTop5GiftId === c.id;
              return `
                <button type="button" class="mystery-box-card ${sel ? 'is-selected is-shaking' : ''}" data-pick-box="${esc(c.id)}" style="padding:14px 12px;gap:8px;">
                  <div class="flex-center" style="gap:12px;">
                    <img src="${giftImgUrl(c.num)}" alt="盲盒 #${pad2(c.num)}" class="mystery-box-img" style="width:74px;height:74px;" />
                    <div class="gift-ticket">#${pad2(c.num)}</div>
                  </div>
                  ${dossierTagsHtml(c, false)}
                  ${dossierQuoteHtml(c.hint, '神祕包裝，等有緣人揭曉！', false)}
                </button>`;
            }).join('')}
          </div>

          <div id="top5ConfirmWrap" style="width:100%;">
            ${pendingTop5GiftId ? renderTop5ConfirmHtml(cands.find((x) => x.id === pendingTop5GiftId)) : '<div class="small muted">👆 點選任一盲盒搖一搖再確認鎖定！</div>'}
          </div>

          ${tp.canReroll ? `
            <button type="button" class="btn btn-ice btn-block mt-sm" id="btnTop5Reroll">
              🎲 換一批盲盒（第 1 名特權・限 1 次）
            </button>` : ''}
        </div>`;

      const bindConfirm = () => {
        const btnOk = document.getElementById('btnConfirmTop5Pick');
        if (!btnOk) return;
        btnOk.onclick = async () => {
          const gid = btnOk.dataset.gid;
          btnOk.disabled = true;
          playSfx('giftOpen');
          fireConfetti(100);
          const r = await playerAction('pick_top5_gift', { giftId: gid });
          pendingTop5GiftId = null;
          if (!r.ok) {
            btnOk.disabled = false;
            toast('❌ ' + (r.error || '選禮失敗'));
          }
        };
      };

      main.querySelectorAll('[data-pick-box]').forEach((card) => {
        card.onclick = () => {
          playSfx('giftShake');
          pendingTop5GiftId = card.dataset.pickBox;
          const chosen = cands.find((x) => x.id === pendingTop5GiftId);
          main.querySelectorAll('[data-pick-box]').forEach((el) => {
            const on = el.dataset.pickBox === pendingTop5GiftId;
            el.classList.remove('is-shaking');
            el.classList.toggle('is-selected', on);
            if (on) {
              void el.offsetWidth; // restart shake animation cleanly
              el.classList.add('is-shaking');
            }
          });
          document.getElementById('top5ConfirmWrap').innerHTML = renderTop5ConfirmHtml(chosen);
          bindConfirm();
        };
      });
      bindConfirm();

      const btnReroll = document.getElementById('btnTop5Reroll');
      if (btnReroll) {
        btnReroll.onclick = async () => {
          btnReroll.disabled = true;
          playSfx('drumroll');
          pendingTop5GiftId = null;
          const r = await playerAction('reroll_top5_candidates');
          if (!r.ok) {
            btnReroll.disabled = false;
            toast('❌ ' + (r.error || '換批失敗'));
          } else {
            toast('🎲 已換一批全新神秘盲盒！');
          }
        };
      }
      return;
    }

    // Waiting or already picked view
    const wg = me.wonGift;
    const queue = tp.queue || [];
    main.innerHTML = `
      <div class="card phone-center">
        <div class="phase-eyebrow">PHASE 06 · PRIVILEGED ACCESS · 階梯式盲盒挑禮</div>

        ${wg ? `
          <div class="phone-gift-hero" style="display:flex;flex-direction:column;align-items:center;gap:8px;">
            <span class="tag tag-holly">🎀 你已鎖定這份神秘聖誕禮物！</span>
            <img src="${giftImgUrl(wg.num)}" alt="已鎖定禮物" class="mystery-box-img" style="width:108px;height:108px;" />
            <div class="giant-num">#${pad2(wg.num)}</div>
            ${dossierTagsHtml(wg, false)}
            ${wg.hint ? dossierQuoteHtml(wg.hint, '', true) : ''}
            <p class="xs muted mt-sm">送禮人將於全場開箱階段同步揭曉！</p>
          </div>` : `
          <div class="phone-gift-hero" style="padding:18px;">
            ${tp.currentPickerName ? `
              <div class="rank-crown">目前挑選中：第 ${(tp.currentIndex || 0) + 1} 名 · ${currentLimit} 選 1</div>
              <h2 style="margin:10px 0 4px;">👑 ${esc(tp.currentPickerName)} 正在 ${currentLimit} 選 1…</h2>
              <p class="small muted">看大螢幕一起研究禮物檔案起鬨，馬上輪到大家！</p>` : `
              <div style="font-size:2.4rem;">🎰</div>
              <h2>前 ${tp.topK || 5} 名已選完！</h2>
              <p class="small muted">大螢幕即將啟動「其餘全員零自抽隨機配對」！</p>`}
          </div>`}

        ${queue.length ? `
          <div style="width:100%;display:flex;flex-direction:column;gap:6px;margin-top:4px;">
            <div class="xs muted" style="text-align:left;font-weight:800;">🏆 前 ${tp.topK || 5} 名階梯選禮進度</div>
            ${queue.map((q, idx) => {
              const active = q.playerId === tp.currentPickerId;
              const qLimit = q.candidateLimit || tierPlan[idx] || 3;
              const tierTxt = q.rank === 1 ? `${qLimit}選1+換批` : `${qLimit}選1`;
              return `
                <div class="flex-between" style="padding:8px 10px;border-radius:12px;background:${active ? '#FFF3CE' : 'var(--card-paper)'};border:1.5px solid ${active ? 'var(--gold)' : '#E5D4B5'};font-size:0.86rem;font-weight:800;">
                  <span class="flex" style="gap:6px;min-width:0;">
                    <span class="tier-pill ${q.rank === 1 ? 'is-top1' : ''}">#${q.rank} · ${tierTxt}</span>
                    <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(q.playerName)}${q.playerId === me.id ? ' (你)' : ''}</span>
                  </span>
                  <span>${q.pickedGiftNum ? `<span class="tag tag-holly">🎀 #${pad2(q.pickedGiftNum)}</span>` : active ? '<span class="tag tag-crimson">挑選中…</span>' : '<span class="xs muted">排隊中</span>'}</span>
                </div>`;
            }).join('')}
          </div>` : ''}
      </div>`;
  }

  function renderTop5ConfirmHtml(c) {
    if (!c) return '';
    return `
      <div style="padding:12px;border-radius:16px;background:#FFF3CE;border:2px solid var(--gold);display:flex;flex-direction:column;gap:8px;align-items:center;">
        <div class="small" style="font-weight:900;">已選中 <strong>#${pad2(c.num)}</strong> 神秘盲盒</div>
        ${dossierTagsHtml(c, true)}
        ${c.hint ? `<div class="xs" style="color:var(--ink);font-weight:800;">「${esc(c.hint)}」</div>` : ''}
        <button type="button" class="btn btn-primary btn-lg btn-block" id="btnConfirmTop5Pick" data-gid="${esc(c.id)}">
          🎁 確定帶走 #${pad2(c.num)} 盲盒！
        </button>
      </div>`;
  }

  // ---------- Stage 07: Unbox & Donor Reveal ----------
  function renderUnbox(main, me) {
    const ownNum = me.ownGiftNum || state.myOwnGiftNum;
    const own = getMyOwnDossier(me);
    const wg = me.wonGift;

    main.innerHTML = `
      <div class="card phone-center">
        <div class="phase-eyebrow">PHASE 07 · MASTER KEY DECRYPT · 總揭曉與開箱</div>
        ${me.isOffsite ? `<span class="badge-offsite">🛰️ 駐點／外點貴賓</span>` : ''}

        <div style="width:100%;display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:16px;background:var(--card-paper);border:1.5px dashed var(--border-gold);">
          <div class="flex-between">
            <div style="text-align:left;">
              <div class="xs muted" style="font-weight:800;">📤 我帶來的禮物</div>
              <div class="small" style="font-weight:900;">${esc(own.hint || '我的聖誕禮物')}</div>
            </div>
            <div class="gift-ticket">${ownNum ? `#${pad2(ownNum)}` : '--'}</div>
          </div>
          ${dossierTagsHtml(own, true)}
          ${state.giftsRevealed && me.ownGiftWinnerName ? `
            <div style="padding:8px 10px;border-radius:10px;background:#FFF4D6;border:1.5px solid var(--gold);font-size:0.86rem;font-weight:900;color:var(--ink);">
              🎯 你的禮物被【${esc(me.ownGiftWinnerName)}】抽走啦！
            </div>` : ''}
        </div>

        <div class="phone-gift-hero" style="display:flex;flex-direction:column;align-items:center;gap:8px;">
          <div class="small muted" style="font-weight:800;">✨ 我抽到的聖誕禮物</div>
          ${wg ? `<img src="${giftImgUrl(wg.num)}" alt="抽中禮物" class="mystery-box-img" style="width:118px;height:118px;" />` : ''}
          <div class="giant-num">${wg ? `#${pad2(wg.num)}` : '--'}</div>
          ${wg ? dossierTagsHtml(wg, false) : ''}
          ${wg && wg.hint ? dossierQuoteHtml(wg.hint, '', true) : ''}

          ${state.giftsRevealed && wg && wg.donorName ? `
            <div style="width:100%;margin-top:6px;padding:14px;border-radius:16px;background:linear-gradient(135deg,#DCF5EA,#FFF8DC);border:2px solid var(--holly);">
              <div class="xs holly" style="font-weight:900;">🎉 神秘送禮人揭曉！</div>
              <div style="font-size:1.35rem;font-weight:900;color:var(--ink);margin-top:4px;">送禮人：【${esc(wg.donorName)}】</div>
              <div class="xs muted" style="margin-top:4px;">${me.isOffsite ? '禮物將由同事協助保留轉交給你喔！' : `快去禮物區抱回貼著「${esc(wg.donorName)}」名字的驚喜！`}</div>
            </div>` : `
            <p class="small muted" style="margin-top:6px;">🥁 緊張時刻！等待主持人按下「揭曉所有神秘送禮人」…</p>`}

          ${wg && wg.opened && wg.name ? `
            <div class="tag tag-gold mt-sm" style="font-size:0.95rem;padding:6px 14px;">🎁 開箱內容物：${esc(wg.name)}</div>` : ''}
        </div>
      </div>`;
  }

  // ---------- Stage 08: Festive Battle Report Card (Canvas PNG) ----------
  function renderBattleReport(main, me) {
    const ownNum = me.ownGiftNum || state.myOwnGiftNum;
    const wg = me.wonGift;
    const topK = state.topPickCount || 5;

    let badgeEn = 'HOLIDAY PARTY STAR';
    let badgeZh = '聖誕派對幸運星';
    if (me.isOffsite) {
      badgeEn = 'OFFSITE VIP GUEST';
      badgeZh = '🛰️ 駐點／外點連線貴賓';
    } else if (state.curse?.publicEnemyId === me.id) {
      badgeEn = 'PARTY SPOTLIGHT';
      badgeZh = '全場焦點公敵';
    } else if (me.rank === 1) {
      badgeEn = 'GRAND CHAMPION';
      badgeZh = '👑 聖誕派對總冠軍';
    } else if (me.rank > 0 && me.rank <= topK) {
      badgeEn = `TOP-${topK} GIFT PICKER`;
      badgeZh = `🏆 前 ${topK} 名特權選禮王`;
    } else if (me.hasShield) {
      badgeEn = 'LUCKY GUARDIAN';
      badgeZh = '🛡️ 聖誕護身符幸運兒';
    }

    main.innerHTML = `
      <div class="card phone-center" style="gap:12px;">
        <div class="phase-eyebrow">🛡️ SHA-256 VERIFIED · 2026 XMAS MEMORY CARD</div>
        <h2 style="font-size:1.35rem;">你的聖誕交換禮物紀念戰報卡</h2>

        <div class="grid-2" style="width:100%;gap:10px;">
          <div style="padding:10px;border-radius:14px;background:var(--card-paper);border:1.5px solid var(--border-gold);text-align:center;">
            <div class="xs muted">📤 我帶來的禮物</div>
            <div class="font-display crimson" style="font-size:1.45rem;font-weight:900;">${ownNum ? `#${pad2(ownNum)}` : '--'}</div>
            ${me.ownGiftWinnerName ? `<div class="xs" style="font-weight:800;margin-top:3px;">被【${esc(me.ownGiftWinnerName)}】抽走</div>` : ''}
          </div>
          <div style="padding:10px;border-radius:14px;background:#FFF4D6;border:1.5px solid var(--gold);text-align:center;display:flex;flex-direction:column;align-items:center;gap:4px;">
            <div class="xs muted">我抽到的禮物</div>
            <div class="font-display holly" style="font-size:1.45rem;font-weight:900;">${wg ? `#${pad2(wg.num)}` : '--'}</div>
            <div class="xs" style="font-weight:800;">${wg?.donorName ? `送禮人：${esc(wg.donorName)}` : ''}</div>
            ${wg ? dossierTagsHtml(wg, true) : ''}
            ${wg && wg.hint ? `<div class="xs muted" style="font-weight:800;">「${esc(wg.hint)}」</div>` : ''}
          </div>
        </div>

        <canvas id="repC" width="720" height="1080" class="report-canvas-preview" style="display:none;"></canvas>
        <img id="repImg" class="report-canvas-preview" alt="聖誕交換禮物紀念戰報卡" style="display:block;-webkit-touch-callout:default;" />
        <div class="xs muted" style="font-weight:800;line-height:1.45;">📱 iPhone / LINE 用戶可直接「長按上方圖片 ➔ 儲存影像」存進相簿！</div>
        <button type="button" class="btn btn-gold btn-lg btn-block" id="btnDlC">📥 儲存聖誕交換禮物紀念戰報卡</button>
      </div>`;

    const c = document.getElementById('repC');
    const ctx = c.getContext('2d');

    const drawPoster = (avatarImg, giftImg) => {
      // 1. Warm Evergreen Pine outer border + Cream Parchment inner poster
      const bg = ctx.createLinearGradient(0, 0, 0, 1080);
      bg.addColorStop(0, '#0F2922');
      bg.addColorStop(1, '#16382E');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 720, 1080);

      // Inner warm cream parchment card
      roundRect(ctx, 26, 26, 668, 1028, 28);
      const creamGrad = ctx.createLinearGradient(0, 26, 0, 1054);
      creamGrad.addColorStop(0, '#FFFDF7');
      creamGrad.addColorStop(1, '#F5E7CC');
      ctx.fillStyle = creamGrad;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#D49B35';
      ctx.stroke();

      // Inner delicate brass hairline border
      roundRect(ctx, 40, 40, 640, 1000, 20);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(212, 155, 53, 0.55)';
      ctx.stroke();

      // Top evergreen ribbon banner
      roundRect(ctx, 64, 60, 592, 108, 18);
      ctx.fillStyle = '#0F2922';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#E5A93B';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#F6C860';
      ctx.font = 'bold 21px "PingFang TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText('★  MERRY CHRISTMAS · 2026  ★', 360, 100);
      ctx.fillStyle = '#FFF8EC';
      ctx.font = '900 28px "PingFang TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText('昕恩科技 115年度 聖誕交換禮物', 360, 144);

      // Avatar portrait medallion
      ctx.save();
      ctx.beginPath();
      ctx.arc(360, 264, 78, 0, Math.PI * 2);
      ctx.fillStyle = me.isOffsite ? '#E8F5FA' : '#FFF4DC';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = me.isOffsite ? '#2B7A9B' : '#D49B35';
      ctx.stroke();
      ctx.clip();
      if (avatarImg) {
        ctx.drawImage(avatarImg, 282, 186, 156, 156);
      } else {
        ctx.font = '82px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText(me.avatarData || '🎅', 360, 268);
      }
      ctx.restore();
      ctx.textBaseline = 'alphabetic';

      // Player Name & Rank / Offsite Pill
      ctx.fillStyle = '#241712';
      ctx.font = '900 44px "PingFang TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText(me.name, 360, 396);

      // Pill for title
      roundRect(ctx, 160, 416, 400, 48, 24);
      ctx.fillStyle = me.isOffsite ? '#2B7A9B' : '#C82333';
      ctx.fill();
      ctx.fillStyle = '#FFFDF7';
      ctx.font = '900 24px "PingFang TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText(badgeZh, 360, 449);

      ctx.fillStyle = '#8E6216';
      ctx.font = 'bold 17px Georgia, serif';
      ctx.fillText(badgeEn, 360, 492);

      // Score & Rank Stats Box
      roundRect(ctx, 64, 514, 592, 118, 18);
      ctx.fillStyle = '#FFFDF7';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#DFC496';
      ctx.stroke();

      if (me.isOffsite) {
        ctx.fillStyle = '#1B546D';
        ctx.font = '900 26px "PingFang TC", "Microsoft JhengHei", sans-serif';
        ctx.fillText('🛰️ 駐點／外點專屬遠端同樂', 360, 566);
        ctx.fillStyle = '#6E5849';
        ctx.font = '700 20px "PingFang TC", "Microsoft JhengHei", sans-serif';
        ctx.fillText('雖在不同據點，聖誕心意與驚喜零距離！', 360, 604);
      } else {
        const cols = [
          { label: '最終名次', val: `第 ${me.rank || '-'} 名`, x: 164 },
          { label: '派對總分', val: `${me.score || 0} 分`, x: 360 },
          { label: '被密告次數', val: `${me.cursedCount || 0} 次`, x: 556 }
        ];
        cols.forEach((col) => {
          ctx.fillStyle = '#6E5849';
          ctx.font = '700 20px "PingFang TC", "Microsoft JhengHei", sans-serif';
          ctx.fillText(col.label, col.x, 554);
          ctx.fillStyle = '#241712';
          ctx.font = '900 34px Georgia, "PingFang TC", sans-serif';
          ctx.fillText(col.val, col.x, 606);
        });
      }

      // Gift Exchange Memory Panel (Own Gift + Won Gift + Illustrated Box)
      roundRect(ctx, 64, 654, 592, 316, 22);
      ctx.fillStyle = '#0F2922';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#E5A93B';
      ctx.stroke();

      // Top strip: Own brought gift
      roundRect(ctx, 88, 676, 544, 58, 12);
      ctx.fillStyle = 'rgba(255, 248, 236, 0.1)';
      ctx.fill();
      const ownD = getMyOwnDossier(me);
      ctx.fillStyle = '#F6C860';
      ctx.font = '800 22px "PingFang TC", "Microsoft JhengHei", sans-serif';
      const ownDesc = ownD.hint || [ownD.weight, ownD.scene].filter(Boolean).join(' · ');
      ctx.fillText(`🎁 我帶來的禮物：${ownNum ? '#' + pad2(ownNum) : '--'}${ownDesc ? '（' + ownDesc + '）' : ''}`, 360, 714);

      // Won Gift with Illustrated Gift Box on left + Details on right
      if (giftImg) {
        ctx.save();
        roundRect(ctx, 96, 756, 184, 184, 18);
        ctx.fillStyle = '#FFF8EC';
        ctx.fill();
        ctx.clip();
        ctx.drawImage(giftImg, 102, 762, 172, 172);
        ctx.restore();
        roundRect(ctx, 96, 756, 184, 184, 18);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#E5A93B';
        ctx.stroke();
      }

      const textX = giftImg ? 454 : 360;
      ctx.fillStyle = '#C9DED4';
      ctx.font = '800 22px "PingFang TC", "Microsoft JhengHei", sans-serif';
      ctx.fillText('✨ 我抽到的聖誕驚喜', textX, 796);

      ctx.fillStyle = '#F6C860';
      ctx.font = '900 58px Georgia, serif';
      ctx.fillText(wg ? `#${pad2(wg.num)}` : '--', textX, 862);

      ctx.fillStyle = '#FFFDF7';
      ctx.font = '900 26px "PingFang TC", "Microsoft JhengHei", sans-serif';
      const donorStr = wg && wg.donorName ? `送禮人：${wg.donorName}` : '神秘送禮人';
      ctx.fillText(donorStr, textX, 906);

      if (wg) {
        const traitStr = [wg.weight, wg.scene].filter(Boolean).join(' · ');
        const detailLine = wg.name
          ? `內容物：${wg.name}`
          : wg.hint
            ? `「${wg.hint}」`
            : traitStr;
        if (detailLine) {
          ctx.fillStyle = '#9BE2C6';
          ctx.font = '700 20px "PingFang TC", "Microsoft JhengHei", sans-serif';
          ctx.fillText(detailLine, textX, 942);
        }
      }

      // Footer
      ctx.fillStyle = '#6E5849';
      ctx.font = '700 18px Georgia, "PingFang TC", sans-serif';
      ctx.fillText('XINEN TECH 115 · WARM CHRISTMAS GIFT EXCHANGE', 360, 1016);
    };

    const loadImg = (src) => new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

    const avatarSrc = me.avatarType === 'photo' && me.avatarData ? me.avatarData : '';
    const boxSrc = wg ? giftImgUrl(wg.num) : giftImgUrl(ownNum || 1);

    const repImg = document.getElementById('repImg');
    let latestPngUrl = '';
    const syncReportImg = () => {
      try {
        latestPngUrl = c.toDataURL('image/png');
        if (repImg) repImg.src = latestPngUrl;
      } catch (_) {
        c.style.display = 'block';
        if (repImg) repImg.style.display = 'none';
      }
    };

    drawPoster(null, null);
    syncReportImg();
    Promise.all([loadImg(avatarSrc), loadImg(boxSrc)]).then(([avImg, bxImg]) => {
      if (!document.body.contains(c)) return;
      drawPoster(avImg, bxImg);
      syncReportImg();
    });

    document.getElementById('btnDlC').onclick = () => {
      playSfx('click');
      const a = document.createElement('a');
      a.download = `昕恩科技115_聖誕交換禮物戰報卡_${me.name}.png`;
      a.href = latestPngUrl || c.toDataURL('image/png');
      a.click();
      toast('📥 紀念戰報卡已開始下載！（iPhone / LINE 可長按上方圖片存進相簿）');
    };
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ---------- Boot ----------
  initAudioAndFx();
  setInterval(tickCountdown, 100);

  if (isImpersonating) {
    // Directly connect SSE as the impersonated player (never creates duplicates!)
    connectSse();
  } else if (isDemoPhone && roomCodeFromUrl) {
    postJson('/api/player/join', {
      code: roomCodeFromUrl,
      playerId,
      name: params.get('name') || '我(測試玩家)',
      avatarType: 'emoji',
      avatarData: '🎅',
      weight: '📦 中等紮實',
      scene: '💻 上班救星',
      hint: '放辦公桌被隔壁羨慕'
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
