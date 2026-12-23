'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const STATE_FILE = path.join(ROOT, '.room_state.json');
const PORT = parseInt(process.env.PORT || '3000', 10);
const SCHEMA_VERSION = 2;

// Load shared quiz bank, roster config, and game data
global.window = {};
require(path.join(ROOT, 'quiz_bank.js'));
const QUIZ_BANK = global.window.DEVILS_QUIZ_BANK || [];
const decodeQuizAnswer = global.window.decodeQuizAnswer;
const {
  DEFAULT_OFFSITE_ROSTER,
  DEMO_ONSITE_NAMES,
  DEMO_BOT_DOSSIERS,
  GIFT_WEIGHT_OPTIONS,
  GIFT_SCENE_OPTIONS,
  GIFT_CLUE_PRESETS,
  GIFT_HINT_PRESETS
} = require(path.join(ROOT, 'roster_config.js'));
const {
  MINORITY_QUESTIONS,
  APPRAISER_ITEMS,
  DRAWING_PROMPTS,
  FATE_CARD_POOL,
  CHAOS_WHEEL_SLICES
} = require(path.join(ROOT, 'game_data.js'));

const BOT_AVATARS = ['🦌', '🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🦄', '🐨', '🐧', '🐻', '🐰', '🐱', '🎅'];

// Cute randomized cream-sketchbook SVG doodles for bot simulation
function makeBotDoodleSvg(seedText = '靈魂畫作', variant = 0) {
  const safe = String(seedText || '聖誕快樂').replace(/[<>&"']/g, '').slice(0, 10);
  const palettes = [
    ['#C82333', '#1F6F54', '#D49B35'],
    ['#2B5B84', '#C82333', '#E5A93B'],
    ['#1F6F54', '#8B2635', '#D49B35'],
    ['#6B3A2A', '#C82333', '#1F6F54'],
    ['#241712', '#C82333', '#2B7A9B']
  ];
  const [c1, c2, c3] = palettes[variant % palettes.length];
  const drawings = [
    // Santa hat & smiling snowman
    `<circle cx="160" cy="142" r="40" fill="none" stroke="${c1}" stroke-width="5"/>` +
    `<circle cx="160" cy="84" r="24" fill="none" stroke="${c1}" stroke-width="5"/>` +
    `<polygon points="136,68 184,68 164,28" fill="${c1}" opacity="0.85"/>` +
    `<circle cx="151" cy="80" r="3" fill="#241712"/><circle cx="169" cy="80" r="3" fill="#241712"/>` +
    `<path d="M150 93 Q160 101 170 93" fill="none" stroke="#241712" stroke-width="3"/>` +
    `<line x1="120" y1="138" x2="88" y2="118" stroke="${c2}" stroke-width="4"/><line x1="200" y1="138" x2="232" y2="118" stroke="${c2}" stroke-width="4"/>`,
    // Christmas tree & gift box
    `<polygon points="160,30 108,112 212,112" fill="none" stroke="${c2}" stroke-width="5"/>` +
    `<polygon points="160,72 96,158 224,158" fill="none" stroke="${c2}" stroke-width="5"/>` +
    `<rect x="148" y="158" width="24" height="28" fill="${c3}"/>` +
    `<circle cx="160" cy="26" r="9" fill="${c3}"/>` +
    `<circle cx="142" cy="100" r="6" fill="${c1}"/><circle cx="178" cy="128" r="6" fill="${c1}"/>` +
    `<rect x="218" y="148" width="38" height="36" fill="none" stroke="${c1}" stroke-width="4"/>` +
    `<line x1="237" y1="148" x2="237" y2="184" stroke="${c3}" stroke-width="4"/>`,
    // Office worker with coffee mug & laptop
    `<circle cx="122" cy="76" r="24" fill="none" stroke="#241712" stroke-width="4"/>` +
    `<path d="M98 154 C98 112 146 112 146 154" fill="none" stroke="${c1}" stroke-width="5"/>` +
    `<rect x="166" y="106" width="66" height="44" rx="5" fill="none" stroke="${c2}" stroke-width="4"/>` +
    `<line x1="154" y1="156" x2="244" y2="156" stroke="#241712" stroke-width="5"/>` +
    `<rect x="64" y="122" width="24" height="30" rx="4" fill="none" stroke="${c3}" stroke-width="4"/>` +
    `<path d="M70 112 Q74 102 70 94 M80 112 Q84 102 80 94" fill="none" stroke="${c1}" stroke-width="2.5"/>`,
    // Reindeer face with big red nose
    `<ellipse cx="160" cy="126" rx="46" ry="38" fill="none" stroke="${c2}" stroke-width="5"/>` +
    `<path d="M132 92 L114 48 M122 66 L100 62 M188 92 L206 48 M198 66 L220 62" stroke="#6B3A2A" stroke-width="5" stroke-linecap="round"/>` +
    `<circle cx="160" cy="134" r="14" fill="${c1}"/>` +
    `<circle cx="142" cy="112" r="4" fill="#241712"/><circle cx="178" cy="112" r="4" fill="#241712"/>`,
    // Giant mystery gift box with sparkles
    `<rect x="104" y="88" width="112" height="92" rx="8" fill="none" stroke="${c1}" stroke-width="5"/>` +
    `<rect x="96" y="70" width="128" height="24" rx="5" fill="none" stroke="${c2}" stroke-width="5"/>` +
    `<line x1="160" y1="70" x2="160" y2="180" stroke="${c3}" stroke-width="8"/>` +
    `<line x1="104" y1="134" x2="216" y2="134" stroke="${c3}" stroke-width="8"/>` +
    `<path d="M160 70 C138 38 122 52 146 70 M160 70 C182 38 198 52 174 70" fill="none" stroke="${c1}" stroke-width="4"/>`
  ];
  const body = drawings[variant % drawings.length];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">` +
    `<rect width="320" height="240" fill="#FFFDF7"/>` +
    `<rect x="8" y="8" width="304" height="224" rx="12" fill="none" stroke="#E7D8BE" stroke-width="2" stroke-dasharray="6 4"/>` +
    body +
    `<text x="160" y="216" fill="#6E5849" font-size="15" font-family="sans-serif" text-anchor="middle">${safe}</text>` +
    `</svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

function makeBlankSketchSvg(label = '未交卷的抽象留白') {
  const safe = String(label).replace(/[<>&"']/g, '').slice(0, 14);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">` +
    `<rect width="320" height="240" fill="#FFFDF7"/>` +
    `<rect x="12" y="12" width="296" height="216" rx="14" fill="none" stroke="#D7C3A3" stroke-width="2.5" stroke-dasharray="8 6"/>` +
    `<circle cx="160" cy="96" r="28" fill="none" stroke="#C82333" stroke-width="4" stroke-dasharray="4 4"/>` +
    `<text x="160" y="106" fill="#C82333" font-size="28" font-family="sans-serif" text-anchor="middle">?</text>` +
    `<text x="160" y="162" fill="#5A4638" font-size="17" font-weight="bold" font-family="sans-serif" text-anchor="middle">${safe}</text>` +
    `<text x="160" y="188" fill="#8C7564" font-size="13" font-family="sans-serif" text-anchor="middle">（極簡主義大師出品）</text>` +
    `</svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

function genRoomCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function uid(prefix) { return prefix + '_' + Math.random().toString(36).slice(2, 9); }
function pad2(n) { return String(n).padStart(2, '0'); }

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const VIRTUAL_IFACE_RE = /vEthernet|VMware|VirtualBox|WSL|Docker|Loopback|Bluetooth|VPN|Tailscale|ZeroTier|Hyper-V|TAP|TUN/i;
const WIFI_IFACE_RE = /wi-?fi|wlan|wireless|無線/i;
const RFC1918_172_RE = /^172\.(1[6-9]|2\d|3[0-1])\./;

function scoreLanIface({ name = '', address = '' }) {
  const isLinkLocal = address.startsWith('169.254.');
  const isVirtualSubnet = address.startsWith('192.168.56.') || address.startsWith('192.168.137.');
  const isVirtualName = VIRTUAL_IFACE_RE.test(name);
  const subnetScore = address.startsWith('192.168.')
    ? 0
    : address.startsWith('10.')
      ? 10
      : RFC1918_172_RE.test(address)
        ? 20
        : 30;
  const wifiBonus = !isVirtualName && WIFI_IFACE_RE.test(name) ? 0 : 2;
  const penalty = (isLinkLocal ? 200 : 0) + (isVirtualName || isVirtualSubnet ? 100 : 0);
  return penalty + subnetScore + wifiBonus;
}

function getLanIps() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(ifaces)) {
    for (const info of ifaces[name] || []) {
      const isV4 = info.family === 'IPv4' || info.family === 4;
      if (isV4 && !info.internal) ips.push({ name, address: info.address });
    }
  }
  ips.sort((a, b) => scoreLanIface(a) - scoreLanIface(b));
  return ips;
}

function makePlayerObj({ id, name, avatarType = 'emoji', avatarData = '🎅', isBot = false, isOffsite = false, joinedMidGame = false, giftWeight = '', giftScene = '', giftHint = '', rank = 0 }) {
  return {
    id: id || uid(isOffsite ? 'off' : isBot ? 'bot' : 'on'),
    name: String(name || '神秘嘉賓').trim().slice(0, 14),
    avatarType: avatarType === 'photo' ? 'photo' : 'emoji',
    avatarData: String(avatarData || (isOffsite ? '🛰️' : '🎅')),
    isBot: Boolean(isBot),
    isOffsite: Boolean(isOffsite),
    joinedMidGame: Boolean(joinedMidGame),
    giftWeight: String(giftWeight || '').trim().slice(0, 16),
    giftScene: String(giftScene || '').trim().slice(0, 16),
    giftHint: String(giftHint || '').trim().slice(0, 18),
    score: 0,
    rank,
    hasShield: false,
    cursedCount: 0,
    quizTotalMs: 0,
    quizCorrectCount: 0,
    fateCardTitle: ''
  };
}

function validateAvatar(avatarType, avatarData) {
  if (avatarType === 'photo') {
    const data = String(avatarData || '');
    if (!data.startsWith('data:image/')) {
      return { ok: false, error: '圖片格式無效，請重新選擇相簿照片！' };
    }
    if (Buffer.byteLength(data, 'utf8') > 180 * 1024) {
      return { ok: false, error: '頭像圖片超過 180KB 上限，請縮小後再上傳！' };
    }
    return { ok: true, avatarType: 'photo', avatarData: data };
  }
  const emoji = String(avatarData || '🎅').trim().slice(0, 12) || '🎅';
  return { ok: true, avatarType: 'emoji', avatarData: emoji };
}

const OFFSITE_ROSTER_FILE = path.join(ROOT, '.offsite_roster.json');

function loadDefaultOffsiteRoster() {
  try {
    if (fs.existsSync(OFFSITE_ROSTER_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(OFFSITE_ROSTER_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        return parsed
          .filter((x) => x && String(x.name || '').trim())
          .map((x) => ({
            name: String(x.name).trim().slice(0, 14),
            weight: String(x.weight || '').trim().slice(0, 16),
            scene: String(x.scene || '').trim().slice(0, 16),
            hint: String(x.hint || '').trim().slice(0, 18)
          }));
      }
    }
  } catch (err) {
    console.warn('⚠️ 讀取 .offsite_roster.json 失敗，改用 roster_config.js 預設：', err.message);
  }
  return DEFAULT_OFFSITE_ROSTER;
}

function saveCurrentOffsiteAsDefault() {
  try {
    const list = getOffsite().map((p) => ({
      name: p.name,
      weight: p.giftWeight || '',
      scene: p.giftScene || '',
      hint: p.giftHint || ''
    }));
    fs.writeFileSync(OFFSITE_ROSTER_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.warn('⚠️ 寫入 .offsite_roster.json 失敗：', err.message);
  }
}

function createDefaultOffsitePlayers() {
  return loadDefaultOffsiteRoster().map((item) =>
    makePlayerObj({
      id: uid('off'),
      name: item.name,
      avatarType: 'emoji',
      avatarData: '🛰️',
      isBot: false,
      isOffsite: true,
      giftWeight: item.weight || '',
      giftScene: item.scene || '',
      giftHint: item.hint || ''
    })
  );
}

function syncGiftsFor(st) {
  if (!Array.isArray(st.lobbyNumPool)) {
    st.lobbyNumPool = shuffle(Array.from({ length: 19 }, (_, i) => i + 1));
  }
  const validIds = new Set(st.players.map((p) => p.id));

  // Remove gifts whose donor left the room and return their secret code to the pool
  const kept = [];
  (st.gifts || []).forEach((g) => {
    if (g.donorId && validIds.has(g.donorId)) {
      kept.push(g);
    } else if (g.num) {
      if (!st.lobbyNumPool.includes(g.num)) st.lobbyNumPool.push(g.num);
    }
  });
  st.gifts = kept;

  const usedNums = new Set(st.gifts.map((g) => g.num));
  st.lobbyNumPool = st.lobbyNumPool.filter((n) => !usedNums.has(n));

  // Ensure every player has a unique random secret gift code tied to their name & hint
  st.players.forEach((p) => {
    let g = st.gifts.find((x) => x.donorId === p.id);
    if (!g) {
      let num;
      if (st.lobbyNumPool.length > 0) {
        num = st.lobbyNumPool.pop();
      } else {
        const maxNum = usedNums.size > 0 ? Math.max(...usedNums) : 0;
        num = maxNum + 1;
      }
      usedNums.add(num);
      g = {
        id: uid('gift'),
        num,
        donorId: p.id,
        donorName: p.name,
        donor: p.name,
        weight: p.giftWeight || '',
        scene: p.giftScene || '',
        hint: p.giftHint || '',
        boxStyle: (num - 1) % 5,
        name: '',
        opened: false,
        ownerId: null
      };
      st.gifts.push(g);
    } else {
      g.donorName = p.name;
      g.donor = p.name;
      g.weight = p.giftWeight || '';
      g.scene = p.giftScene || '';
      g.hint = p.giftHint || '';
      g.boxStyle = (g.num - 1) % 5;
    }
  });

  st.gifts.sort((a, b) => a.num - b.num);
  st.gifts.forEach((g) => {
    if (g.ownerId && !validIds.has(g.ownerId)) g.ownerId = null;
  });
}

function createFreshState(roomCode = genRoomCode()) {
  const st = {
    schemaVersion: SCHEMA_VERSION,
    roomCode,
    title: '昕恩科技 115年度 聖誕交換禮物派對',
    durationPreset: '45min', // '30min' | '45min'
    autoBotEnabled: false,
    fastTimerMode: false,
    topPickCount: 5, // 3 | 5
    gameStartedAt: 0,
    timerEndsAt: 0,
    timerDurationMs: 0,
    lastScoreDeltas: {}, // { [playerId]: { delta, reason, ts } }
    giftsRevealed: false,
    hideOffsiteGiftNum: false,
    lobbyNumPool: shuffle(Array.from({ length: 19 }, (_, i) => i + 1)),
    stage: 'lobby', // lobby | curse | trial_minority | intermission | appraiser | drawing | fate | top5_pick | unbox | report
    players: createDefaultOffsitePlayers(),
    gifts: [], // { id, num, donorId, donorName, donor, hint, boxStyle, name, opened, ownerId }
    usedQuizIds: [],
    usedAppraiserIds: [],
    usedDrawingPrompts: [],
    // Phase 01: Secret Curse Contract
    curse: {
      contracts: {}, // { [fromPlayerId]: targetPlayerId }
      unveiled: false,
      publicEnemyId: null
    },
    // Phase 02: Consensus Majority Rule (internal key kept as trial_minority)
    minority: {
      questionIds: [],
      currentIdx: 0,
      votes: {}, // { [playerId]: 'A' | 'B' }
      revealed: false,
      winningSide: null
    },
    // Intermission
    intermission: {
      enteredAt: 0
    },
    // Phase 03: Gold Appraiser + Office/Xmas Quiz
    appraiser: {
      rounds: [], // { mode: 'price'|'quiz', itemId }
      currentIdx: 0,
      revealed: false,
      startedAt: 0,
      priceGuesses: {},
      quizAnswers: {}, // { [playerId]: { choice, ms } }
      manualCorrectIds: [],
      priceTop3: [],
      fastestId: null
    },
    // Phase 04: Multi-Round Soul Painter
    drawing: {
      round: 1,
      totalRounds: 4,
      subPhase: 'draw', // 'draw' -> 'vote' -> 'result'
      prompt: '',
      submissions: {}, // { [playerId]: { image, ts } }
      galleryOrder: [], // shuffled [playerId, ...] for blind voting
      votes: {}, // { [playerId]: { bestArtId, funniestId } }
      results: null, // { entries: [...], bestWinners: [...], funnyWinners: [...], round, prompt }
      roundHistory: [] // archive of past rounds
    },
    // Phase 05: Fate Cards × Point-Chaos Wheel × Curse Settle & Tie-Breaker
    fate: {
      subPhase: 'cards', // 'cards' | 'wheel' | 'settle'
      flips: {}, // { [playerId]: { cardIdx, card, ts } }
      wheelRound: 0,
      wheelTotalRounds: 3,
      usedWheelKeys: [],
      wheelState: null, // { phase: 'ready'|'spinning'|'done', sliceIdx, slice, applied, resultText, affected }
      wheelHistory: [],
      cursesSettled: false,
      tieBreaker: null // { tiedIds, tiedNames, reason, resolved, winnerOrder, winnerNames }
    },
    // Phase 06: Top-K Sequential 5-Pick-1 + Zero-Self-Gift Remaining Assignment
    top5Pick: {
      topK: 5,
      queueIds: [],
      currentIndex: 0,
      currentPickerId: null,
      candidateIds: [],
      rerollUsed: false,
      history: [],
      lastPickEvent: null,
      remainingAssigned: false,
      remainingResults: []
    },
    logs: []
  };
  syncGiftsFor(st);
  return st;
}

let state = createFreshState();
let historyStack = [];
const sseClients = new Set();

function syncGifts() {
  syncGiftsFor(state);
}

// Debounced persistence (500ms) so parallel drawing uploads never stall the event loop
let persistTimer = null;
function persistState() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try { fs.writeFileSync(STATE_FILE, JSON.stringify(state), 'utf8'); } catch (_) {}
  }, 500);
}

function flushPersistSync() {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  try { fs.writeFileSync(STATE_FILE, JSON.stringify(state), 'utf8'); } catch (_) {}
}

function loadPersistedState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      if (parsed && parsed.roomCode && parsed.schemaVersion === SCHEMA_VERSION) {
        const base = createFreshState(parsed.roomCode);
        state = Object.assign(base, parsed);
        // Ensure nested structures exist cleanly and migrate legacy stages
        delete state.numberTrial;
        if (state.stage === 'trial_number') state.stage = 'intermission';
        if (!state.top5Pick) state.top5Pick = base.top5Pick;
        if (
          !state.drawing ||
          typeof state.drawing.round !== 'number' ||
          !['draw', 'vote', 'result'].includes(state.drawing.subPhase) ||
          !state.drawing.submissions
        ) {
          state.drawing = base.drawing;
        }
        if (!state.fate) state.fate = base.fate;
        if (!state.intermission) state.intermission = base.intermission;
        if (!state.lastScoreDeltas) state.lastScoreDeltas = {};
        if (Array.isArray(state.players)) {
          state.players.forEach((p) => {
            p.giftWeight = String(p.giftWeight || '').trim().slice(0, 16);
            p.giftScene = String(p.giftScene || '').trim().slice(0, 16);
            p.giftHint = String(p.giftHint || '').trim().slice(0, 18);
          });
        }
        syncGifts();
        return;
      }
    }
  } catch (_) {}
  state = createFreshState();
}

function pushHistory() {
  historyStack.push(JSON.parse(JSON.stringify(state)));
  if (historyStack.length > 20) historyStack.shift();
}

function addLog(text, type = 'info') {
  const now = new Date();
  state.logs.unshift({ time: `${pad2(now.getHours())}:${pad2(now.getMinutes())}`, text, type });
  if (state.logs.length > 80) state.logs.pop();
}

function setTimer(ms) {
  if (!ms || ms <= 0) {
    state.timerDurationMs = 0;
    state.timerEndsAt = 0;
    return 0;
  }
  const dur = state.fastTimerMode ? 6000 : ms;
  state.timerDurationMs = dur;
  state.timerEndsAt = Date.now() + dur;
  return state.timerEndsAt;
}

function clearTimer() {
  state.timerDurationMs = 0;
  state.timerEndsAt = 0;
}

function getGiftOf(pid) { return state.gifts.find((g) => g.ownerId === pid) || null; }
function getOwnGiftOf(pid) { return state.gifts.find((g) => g.donorId === pid) || null; }
function getPlayer(pid) { return state.players.find((p) => p.id === pid) || null; }
function getOnsite() { return state.players.filter((p) => !p.isOffsite); }
function getOffsite() { return state.players.filter((p) => p.isOffsite); }

function isLateJoinAllowed() {
  if (state.stage === 'unbox' || state.stage === 'report') return false;
  if (state.stage === 'top5_pick' && state.top5Pick && state.top5Pick.remainingAssigned === true) return false;
  return true;
}

function getQuizAvgMs(p) {
  if (!p || !p.quizCorrectCount) return 999999;
  return Math.round((p.quizTotalMs || 0) / p.quizCorrectCount);
}

function resetScoreDeltas() {
  state.lastScoreDeltas = {};
}

function addScore(playerId, delta, reason = '') {
  const p = getPlayer(playerId);
  if (!p || p.isOffsite || !delta) return;
  p.score = (p.score || 0) + delta;
  const prev = state.lastScoreDeltas[playerId];
  state.lastScoreDeltas[playerId] = {
    delta: (prev ? prev.delta : 0) + delta,
    reason: reason || (prev ? prev.reason : ''),
    ts: Date.now()
  };
}

function compareOnsiteRank(a, b) {
  if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
  if ((a.cursedCount || 0) !== (b.cursedCount || 0)) return (a.cursedCount || 0) - (b.cursedCount || 0);
  const avgA = getQuizAvgMs(a);
  const avgB = getQuizAvgMs(b);
  if (avgA !== avgB) return avgA - avgB;
  return (a.rank || 999) - (b.rank || 999);
}

function recomputeRanks() {
  const onsite = [...getOnsite()].sort(compareOnsiteRank);
  onsite.forEach((p, i) => { p.rank = i + 1; });
  const offsite = getOffsite();
  offsite.forEach((p, i) => { p.rank = onsite.length + i + 1; });
}

function getEffectiveTopK() {
  const total = state.players.length;
  const onsiteLen = getOnsite().length;
  const desired = Number(state.topPickCount) === 3 ? 3 : 5;
  // Mathematically guarantees R = total - topK >= 2 whenever total >= 2 so 0-self-gift derangement ALWAYS exists!
  return Math.min(desired, Math.max(0, total - 2), onsiteLen);
}

function getTierPlan(topK) {
  if (topK >= 5) return [5, 4, 4, 3, 3];
  if (topK === 4) return [5, 4, 3, 3];
  if (topK === 3) return [5, 4, 3];
  if (topK === 2) return [4, 3];
  return [3];
}

function getCandidateLimitForRank(topK, rankIndex) {
  const plan = getTierPlan(topK);
  return plan[rankIndex] || 3;
}

function getSelfGiftCollisions() {
  const out = [];
  state.players.forEach((p) => {
    const g = getGiftOf(p.id);
    if (g && g.donorId === p.id) {
      out.push({ playerId: p.id, playerName: p.name, isOffsite: Boolean(p.isOffsite), giftNum: g.num });
    }
  });
  return out;
}

// Uniform rejection-sampled shuffle + O(R) deterministic swap repair (100% 0 self-gifts for R >= 2)
function assignZeroSelfGiftDerangement(players, gifts) {
  const n = players.length;
  if (n === 0 || gifts.length !== n) return [];
  if (n === 1) return gifts; // Protected by getEffectiveTopK() so n >= 2 in real runs

  // 1. Rejection sampling for pure uniform distribution
  for (let attempt = 0; attempt < 50; attempt++) {
    const perm = shuffle(gifts);
    let collision = false;
    for (let i = 0; i < n; i++) {
      if (perm[i].donorId === players[i].id) {
        collision = true;
        break;
      }
    }
    if (!collision) return perm;
  }

  // 2. O(R) deterministic swap repair (mathematically guaranteed for distinct donorIds and R >= 2)
  const perm = shuffle(gifts);
  for (let i = 0; i < n; i++) {
    if (perm[i].donorId === players[i].id) {
      const j = (i + 1) % n;
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
  }
  return perm;
}

// ---------- Sanitized Client State (Spoiler-Proof!) ----------
function buildClientState(role, playerId) {
  const now = Date.now();
  const revealed = Boolean(state.giftsRevealed);

  const playersSafe = state.players.map((p) => {
    const ownG = getOwnGiftOf(p.id);
    const wonG = getGiftOf(p.id);
    // Strict zero-spoiler rule: a player's brought gift number & 3-part dossier
    // are ONLY visible to that player's own phone, until Phase 07 revealGiftDonors!
    const canSeeOwnSecret = revealed || (playerId && p.id === playerId);
    return {
      id: p.id,
      name: p.name,
      avatarType: p.avatarType,
      avatarData: p.avatarData,
      isBot: Boolean(p.isBot),
      isOffsite: Boolean(p.isOffsite),
      joinedMidGame: Boolean(p.joinedMidGame),
      hasGiftHint: Boolean(p.giftWeight || p.giftScene || p.giftHint),
      giftHint: canSeeOwnSecret ? (p.giftHint || '') : '',
      score: p.score || 0,
      rank: p.rank || 0,
      hasShield: Boolean(p.hasShield),
      cursedCount: p.cursedCount || 0,
      quizTotalMs: p.quizTotalMs || 0,
      quizCorrectCount: p.quizCorrectCount || 0,
      quizAvgMs: p.quizCorrectCount ? getQuizAvgMs(p) : null,
      fateCardTitle: p.fateCardTitle || '',
      ownGiftNum: canSeeOwnSecret && ownG ? ownG.num : null,
      ownGiftWeight: canSeeOwnSecret ? (p.giftWeight || '') : '',
      ownGiftScene: canSeeOwnSecret ? (p.giftScene || '') : '',
      ownGiftHint: canSeeOwnSecret ? (p.giftHint || '') : '',
      ownGiftWinnerName: revealed && ownG && ownG.ownerId ? (getPlayer(ownG.ownerId)?.name || '') : '',
      wonGift: wonG
        ? {
            id: wonG.id,
            num: wonG.num,
            weight: wonG.weight || '',
            scene: wonG.scene || '',
            hint: wonG.hint || '',
            boxStyle: (wonG.num - 1) % 5,
            donorName: revealed ? wonG.donorName : null,
            name: wonG.name || '',
            opened: Boolean(wonG.opened)
          }
        : null
    };
  });

  // Curse public (secret until unveiled)
  const cursePublic = {
    signedIds: Object.keys(state.curse.contracts || {}),
    myTargetId: playerId ? state.curse.contracts[playerId] || null : null,
    unveiled: Boolean(state.curse.unveiled),
    publicEnemyId: state.curse.unveiled ? state.curse.publicEnemyId : null,
    publicEnemyName: state.curse.unveiled ? getPlayer(state.curse.publicEnemyId)?.name || '' : '',
    timerEndsAt: state.stage === 'curse' ? state.timerEndsAt : 0,
    timerDurationMs: state.stage === 'curse' ? state.timerDurationMs : 0,
    revealList: state.curse.unveiled
      ? Object.entries(state.curse.contracts || {}).map(([fromId, toId]) => ({
          fromId,
          toId,
          fromName: getPlayer(fromId)?.name || '',
          toName: getPlayer(toId)?.name || ''
        }))
      : []
  };

  // Minority public
  const minQ = state.minority.questionIds[state.minority.currentIdx]
    ? MINORITY_QUESTIONS.find((x) => x.id === state.minority.questionIds[state.minority.currentIdx])
    : null;
  const minVotesEntries = Object.entries(state.minority.votes || {});
  const countA = minVotesEntries.filter(([, v]) => v === 'A').length;
  const countB = minVotesEntries.filter(([, v]) => v === 'B').length;
  const pickersA = [];
  const pickersB = [];
  if (state.minority.revealed) {
    minVotesEntries.forEach(([pid, side]) => {
      const p = getPlayer(pid);
      if (!p) return;
      const badge = { id: p.id, name: p.name, avatarType: p.avatarType, avatarData: p.avatarData };
      if (side === 'A') pickersA.push(badge);
      else if (side === 'B') pickersB.push(badge);
    });
  }
  const minorityPublic = {
    currentIdx: state.minority.currentIdx,
    total: state.minority.questionIds.length,
    question: minQ,
    votedIds: Object.keys(state.minority.votes || {}),
    revealed: Boolean(state.minority.revealed),
    countA: state.minority.revealed ? countA : 0,
    countB: state.minority.revealed ? countB : 0,
    pickersA,
    pickersB,
    winningSide: state.minority.revealed ? state.minority.winningSide : null,
    myVote: playerId ? state.minority.votes[playerId] || null : null,
    timerEndsAt: state.stage === 'trial_minority' ? state.timerEndsAt : 0,
    timerDurationMs: state.stage === 'trial_minority' ? state.timerDurationMs : 0
  };

  // Intermission public
  const rankedOnsite = [...getOnsite()]
    .sort(compareOnsiteRank)
    .map((p, idx) => ({
      id: p.id,
      name: p.name,
      avatarType: p.avatarType,
      avatarData: p.avatarData,
      score: p.score || 0,
      rank: idx + 1
    }));
  const intermissionPublic = {
    topK: getEffectiveTopK(),
    rankedOnsite,
    enteredAt: state.intermission?.enteredAt || 0
  };

  // Appraiser + Quiz public (with public option picker breakdowns on reveal!)
  const appRound = state.appraiser.rounds[state.appraiser.currentIdx] || null;
  let appItem = null;
  let quizOptionPickers = [[], [], [], []];
  let wrongPickers = [];
  let unansweredPlayers = [];
  let priceAllGuesses = [];
  let priceWildest = null;

  if (appRound) {
    if (appRound.mode === 'price') {
      const it = APPRAISER_ITEMS.find((x) => x.id === appRound.itemId);
      if (it) {
        appItem = {
          mode: 'price',
          cat: it.cat,
          name: it.name,
          emoji: it.emoji,
          img: it.img || '',
          hint: it.hint,
          officialPrice: state.appraiser.revealed ? it.price : null,
          note: state.appraiser.revealed ? it.note : ''
        };
        if (state.appraiser.revealed) {
          priceAllGuesses = Object.entries(state.appraiser.priceGuesses || {})
            .map(([pid, rawGuess]) => {
              const p = getPlayer(pid);
              const guess = Number(rawGuess);
              return {
                pid,
                name: p ? p.name : '',
                avatarType: p ? p.avatarType : 'emoji',
                avatarData: p ? p.avatarData : '🎅',
                guess,
                diff: Math.abs(guess - it.price)
              };
            })
            .filter((g) => Boolean(g.name) && !Number.isNaN(g.guess))
            .sort((a, b) => a.diff - b.diff || a.guess - b.guess);

          if (priceAllGuesses.length > 0) {
            const byHigh = [...priceAllGuesses].sort((a, b) => b.guess - a.guess || b.diff - a.diff);
            const byLow = [...priceAllGuesses].sort((a, b) => a.guess - b.guess || b.diff - a.diff);
            const hi = byHigh[0];
            const lo = byLow[0];
            priceWildest = {
              highest: { pid: hi.pid, name: hi.name, guess: hi.guess, diff: hi.diff },
              lowest: { pid: lo.pid, name: lo.name, guess: lo.guess, diff: lo.diff }
            };
          }
        }
      }
    } else {
      const q = QUIZ_BANK.find((x) => x.id === appRound.itemId);
      if (q) {
        const correctIdx = decodeQuizAnswer(q.code);
        appItem = {
          mode: 'quiz',
          catLabel: q.catLabel,
          q: q.q,
          opts: q.opts,
          correctIdx: state.appraiser.revealed ? correctIdx : -1,
          explain: state.appraiser.revealed ? q.explain : ''
        };
        if (state.appraiser.revealed) {
          const answers = state.appraiser.quizAnswers || {};
          Object.entries(answers).forEach(([pid, rec]) => {
            const p = getPlayer(pid);
            if (!p || !rec) return;
            const cIdx = Number(rec.choice);
            if (cIdx >= 0 && cIdx <= 3) {
              quizOptionPickers[cIdx].push({
                id: p.id,
                name: p.name,
                avatarType: p.avatarType,
                avatarData: p.avatarData,
                ms: Number(rec.ms) || 0
              });
              if (cIdx !== correctIdx) {
                wrongPickers.push({
                  id: p.id,
                  name: p.name,
                  avatarType: p.avatarType,
                  avatarData: p.avatarData,
                  choiceIdx: cIdx
                });
              }
            }
          });
          quizOptionPickers.forEach((arr) => arr.sort((a, b) => a.ms - b.ms));
          unansweredPlayers = getOnsite()
            .filter((p) => !answers[p.id])
            .map((p) => ({ id: p.id, name: p.name }));
        }
      }
    }
  }
  const appraiserPublic = {
    currentIdx: state.appraiser.currentIdx,
    total: state.appraiser.rounds.length,
    item: appItem,
    revealed: Boolean(state.appraiser.revealed),
    timerEndsAt: state.stage === 'appraiser' ? state.timerEndsAt : 0,
    timerDurationMs: state.stage === 'appraiser' ? state.timerDurationMs : 0,
    submittedIds: appRound?.mode === 'price'
      ? Object.keys(state.appraiser.priceGuesses || {})
      : Object.keys(state.appraiser.quizAnswers || {}),
    manualCorrectIds: state.appraiser.manualCorrectIds || [],
    priceTop3: state.appraiser.revealed ? state.appraiser.priceTop3 : [],
    priceAllGuesses,
    priceWildest,
    quizOptionPickers,
    wrongPickers,
    unansweredPlayers,
    fastestId: state.appraiser.revealed ? state.appraiser.fastestId : null,
    fastestName: state.appraiser.revealed && state.appraiser.fastestId ? getPlayer(state.appraiser.fastestId)?.name || '' : '',
    myPriceGuess: playerId && state.appraiser.priceGuesses[playerId] !== undefined ? state.appraiser.priceGuesses[playerId] : null,
    myQuizChoice: playerId && state.appraiser.quizAnswers[playerId] ? state.appraiser.quizAnswers[playerId].choice : -1
  };

  // Drawing public (Soul Painter: no heavy images during draw; blind gallery during vote)
  const dr = state.drawing || {};
  const isDrawingStage = state.stage === 'drawing';
  const drawingGallery = isDrawingStage && dr.subPhase === 'vote'
    ? (dr.galleryOrder || []).map((pid, idx) => ({
        id: pid,
        galleryNum: idx + 1,
        image: dr.submissions?.[pid]?.image || ''
      }))
    : [];

  const drawingPublic = {
    round: dr.round || 1,
    totalRounds: dr.totalRounds || 4,
    subPhase: dr.subPhase || 'draw',
    prompt: dr.prompt || '',
    submittedIds: Object.keys(dr.submissions || {}),
    totalOnsite: getOnsite().length,
    mySubmitted: Boolean(playerId && dr.submissions && dr.submissions[playerId]),
    gallery: drawingGallery,
    votedIds: Object.keys(dr.votes || {}),
    myVote: playerId && dr.votes ? dr.votes[playerId] || null : null,
    results: isDrawingStage && dr.subPhase === 'result' ? dr.results : null,
    roundHistory: dr.roundHistory || [],
    timerEndsAt: isDrawingStage ? state.timerEndsAt : 0,
    timerDurationMs: isDrawingStage ? state.timerDurationMs : 0
  };

  // Fate public
  const recentFlips = Object.entries(state.fate.flips || {})
    .map(([pid, rec]) => ({
      playerId: pid,
      playerName: getPlayer(pid)?.name || '',
      title: rec.card?.title || '',
      delta: rec.card?.delta || 0,
      ts: rec.ts || 0
    }))
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 6);

  const fatePublic = {
    subPhase: state.fate.subPhase || 'cards',
    timerEndsAt: state.stage === 'fate' ? state.timerEndsAt : 0,
    timerDurationMs: state.stage === 'fate' ? state.timerDurationMs : 0,
    flippedIds: Object.keys(state.fate.flips || {}),
    myFlip: playerId ? state.fate.flips[playerId] || null : null,
    recentFlips,
    wheelSlices: CHAOS_WHEEL_SLICES,
    wheelRound: state.fate.wheelRound || 0,
    wheelTotalRounds: state.fate.wheelTotalRounds || 3,
    wheelState: state.fate.wheelState || null,
    wheelHistory: state.fate.wheelHistory || [],
    cursesSettled: Boolean(state.fate.cursesSettled),
    tieBreaker: state.fate.tieBreaker || null
  };

  // Top-K Tiered Pick public (NEVER expose donorId or donorName on candidates!)
  const t5 = state.top5Pick;
  const effectiveTopK = t5.topK || getEffectiveTopK();
  const tierPlan = getTierPlan(effectiveTopK);
  const currentIdx = t5.currentIndex || 0;
  const candidatesSafe = (t5.candidateIds || [])
    .map((gid) => state.gifts.find((g) => g.id === gid))
    .filter((g) => g && g.ownerId === null)
    .map((g) => ({
      id: g.id,
      num: g.num,
      weight: g.weight || '',
      scene: g.scene || '',
      hint: g.hint || '',
      boxStyle: (g.num - 1) % 5
    }));
  const queuePublic = (t5.queueIds || []).map((pid, idx) => {
    const p = getPlayer(pid);
    const won = getGiftOf(pid);
    return {
      rank: idx + 1,
      playerId: pid,
      playerName: p ? p.name : '',
      avatarType: p ? p.avatarType : 'emoji',
      avatarData: p ? p.avatarData : '🎅',
      score: p ? p.score : 0,
      candidateLimit: tierPlan[idx] || 3,
      pickedGiftNum: won ? won.num : null
    };
  });
  const top5PickPublic = {
    topK: effectiveTopK,
    tierPlan,
    currentCandidateLimit: tierPlan[currentIdx] || 3,
    queue: queuePublic,
    currentIndex: currentIdx,
    currentPickerId: t5.currentPickerId || null,
    currentPickerName: t5.currentPickerId ? getPlayer(t5.currentPickerId)?.name || '' : '',
    candidates: candidatesSafe,
    rerollUsed: Boolean(t5.rerollUsed),
    canReroll: currentIdx === 0 && !t5.rerollUsed && Boolean(t5.currentPickerId),
    history: t5.history || [],
    lastPickEvent: t5.lastPickEvent || null,
    allTopKPicked: currentIdx >= (t5.queueIds || []).length,
    remainingCount: state.players.filter((p) => !getGiftOf(p.id)).length,
    remainingAssigned: Boolean(t5.remainingAssigned),
    remainingResults: t5.remainingResults || []
  };

  const myPlayer = playerId ? getPlayer(playerId) : null;
  const myOwnGift = playerId ? getOwnGiftOf(playerId) : null;
  const myWonGiftRaw = playerId ? getGiftOf(playerId) : null;
  const myWonGift = myWonGiftRaw
    ? {
        id: myWonGiftRaw.id,
        num: myWonGiftRaw.num,
        weight: myWonGiftRaw.weight || '',
        scene: myWonGiftRaw.scene || '',
        hint: myWonGiftRaw.hint || '',
        boxStyle: (myWonGiftRaw.num - 1) % 5,
        donorName: revealed ? myWonGiftRaw.donorName : null,
        name: myWonGiftRaw.name || '',
        opened: Boolean(myWonGiftRaw.opened)
      }
    : null;

  const giftsSafe = state.gifts.map((g) => ({
    id: g.id,
    num: g.num,
    weight: g.weight || '',
    scene: g.scene || '',
    hint: g.hint || '',
    boxStyle: (g.num - 1) % 5,
    name: g.name || '',
    opened: Boolean(g.opened),
    ownerId: g.ownerId,
    donorId: revealed ? g.donorId : null,
    donorName: revealed ? g.donorName : '',
    donor: revealed ? g.donorName : ''
  }));

  return {
    schemaVersion: SCHEMA_VERSION,
    serverNow: now,
    roomCode: state.roomCode,
    title: state.title,
    durationPreset: state.durationPreset,
    autoBotEnabled: Boolean(state.autoBotEnabled),
    fastTimerMode: Boolean(state.fastTimerMode),
    topPickCount: state.topPickCount || 5,
    gameStartedAt: state.gameStartedAt || 0,
    timerEndsAt: state.timerEndsAt || 0,
    timerDurationMs: state.timerDurationMs || 0,
    lastScoreDeltas: state.lastScoreDeltas || {},
    giftsRevealed: revealed,
    hideOffsiteGiftNum: Boolean(state.hideOffsiteGiftNum),
    lateJoinAllowed: isLateJoinAllowed(),
    stage: state.stage,
    undoCount: historyStack.length,
    giftWeightOptions: GIFT_WEIGHT_OPTIONS,
    giftSceneOptions: GIFT_SCENE_OPTIONS,
    giftHintPresets: GIFT_CLUE_PRESETS,
    mySecretGiftNum: myOwnGift ? myOwnGift.num : null,
    myOwnGiftNum: myOwnGift ? myOwnGift.num : null,
    myOwnGiftWeight: myPlayer ? (myPlayer.giftWeight || '') : '',
    myOwnGiftScene: myPlayer ? (myPlayer.giftScene || '') : '',
    myOwnGiftHint: myPlayer ? (myPlayer.giftHint || '') : '',
    myWonGift,
    players: playersSafe,
    gifts: giftsSafe,
    selfCollisions: (state.stage === 'unbox' || state.stage === 'report') ? getSelfGiftCollisions() : [],
    curse: cursePublic,
    minority: minorityPublic,
    intermission: intermissionPublic,
    appraiser: appraiserPublic,
    drawing: drawingPublic,
    fate: fatePublic,
    top5Pick: top5PickPublic,
    logs: state.logs.slice(0, 40)
  };
}

function broadcast(fx = null) {
  persistState();
  for (const c of sseClients) {
    try {
      c.res.write(`event: state\ndata: ${JSON.stringify(buildClientState(c.role, c.playerId))}\n\n`);
      if (fx) c.res.write(`event: fx\ndata: ${JSON.stringify(fx)}\n\n`);
    } catch (_) {
      sseClients.delete(c);
    }
  }
}

// ---------- Phase Starters ----------
function ensureGameStarted() {
  if (!state.gameStartedAt) state.gameStartedAt = Date.now();
}

function startCursePhase() {
  ensureGameStarted();
  resetScoreDeltas();
  state.players.forEach((p) => {
    p.score = 0;
    p.hasShield = false;
    p.cursedCount = 0;
    p.quizTotalMs = 0;
    p.quizCorrectCount = 0;
    p.fateCardTitle = '';
  });
  recomputeRanks();
  state.curse = { contracts: {}, unveiled: false, publicEnemyId: null };
  state.fate = {
    subPhase: 'cards',
    flips: {},
    wheelRound: 0,
    wheelTotalRounds: 3,
    usedWheelKeys: [],
    wheelState: null,
    wheelHistory: [],
    cursesSettled: false,
    tieBreaker: null
  };
  state.stage = 'curse';
  setTimer(30000);
  addLog('🕯️ PHASE 01：秘密詛咒契約啟動（限時 30 秒）！', 'rebound');
  broadcast({ type: 'phase_change', stage: 'curse' });
  scheduleAutoBots();
}

function startMinorityPhase() {
  ensureGameStarted();
  resetScoreDeltas();
  const count = state.durationPreset === '30min' ? 6 : 10;
  const qs = shuffle(MINORITY_QUESTIONS).slice(0, count);
  state.minority = {
    questionIds: qs.map((q) => q.id),
    currentIdx: 0,
    votes: {},
    revealed: false,
    winningSide: null
  };
  state.stage = 'trial_minority';
  setTimer(20000);
  addLog(`⚖️ PHASE 02：《全場默契多數決》（共 ${count} 題）開戰！`, 'info');
  broadcast({ type: 'phase_change', stage: 'trial_minority' });
  scheduleAutoBots();
}

function startIntermissionPhase() {
  ensureGameStarted();
  clearTimer();
  recomputeRanks();
  state.intermission = { enteredAt: Date.now() };
  state.stage = 'intermission';
  addLog(`📊 中場積分排行榜公開！前 ${getEffectiveTopK()} 名選禮區競爭白熱化！`, 'info');
  broadcast({ type: 'phase_change', stage: 'intermission' });
}

function startAppraiserPhase() {
  ensureGameStarted();
  resetScoreDeltas();
  const is45 = state.durationPreset === '45min';
  const priceCnt = is45 ? 8 : 5;
  const quizCnt = is45 ? 6 : 5;

  const availPrice = shuffle(APPRAISER_ITEMS.filter((x) => !state.usedAppraiserIds.includes(x.id)));
  const usedPriceFallback = shuffle(APPRAISER_ITEMS.filter((x) => state.usedAppraiserIds.includes(x.id)));
  const pricePicked = (availPrice.length >= priceCnt ? availPrice : [...availPrice, ...usedPriceFallback]).slice(0, priceCnt);
  state.usedAppraiserIds = [...new Set([...state.usedAppraiserIds, ...pricePicked.map((x) => x.id)])];

  const pickQuizByCat = (pred, need) => {
    if (need <= 0) return [];
    const allCat = QUIZ_BANK.filter(pred);
    const unused = shuffle(allCat.filter((q) => !state.usedQuizIds.includes(q.id)));
    if (unused.length >= need) return unused.slice(0, need);
    const usedFallback = shuffle(allCat.filter((q) => state.usedQuizIds.includes(q.id)));
    return [...unused, ...usedFallback].slice(0, need);
  };
  const officeNeed = Math.ceil(quizCnt * 0.55);
  const xmasNeed = Math.max(0, quizCnt - officeNeed);
  const quizPicked = shuffle([
    ...pickQuizByCat((q) => q.cat === 'office', officeNeed),
    ...pickQuizByCat((q) => q.cat === 'xmas', xmasNeed)
  ]);
  state.usedQuizIds = [...new Set([...state.usedQuizIds, ...quizPicked.map((x) => x.id)])];

  // Interleave price & quiz rounds evenly
  const rounds = [];
  let pi = 0, qi = 0;
  const totalR = pricePicked.length + quizPicked.length;
  for (let step = 0; step < totalR; step++) {
    const pRem = pricePicked.length - pi;
    const qRem = quizPicked.length - qi;
    if (pRem === 0) {
      rounds.push({ mode: 'quiz', itemId: quizPicked[qi++].id });
    } else if (qRem === 0) {
      rounds.push({ mode: 'price', itemId: pricePicked[pi++].id });
    } else if (rounds.length === 0) {
      rounds.push({ mode: 'price', itemId: pricePicked[pi++].id });
    } else {
      const pRatio = pRem / pricePicked.length;
      const qRatio = qRem / quizPicked.length;
      const lastMode = rounds[rounds.length - 1].mode;
      if (pRatio > qRatio + 0.05) {
        rounds.push({ mode: 'price', itemId: pricePicked[pi++].id });
      } else if (qRatio > pRatio + 0.05) {
        rounds.push({ mode: 'quiz', itemId: quizPicked[qi++].id });
      } else if (lastMode === 'price') {
        rounds.push({ mode: 'quiz', itemId: quizPicked[qi++].id });
      } else {
        rounds.push({ mode: 'price', itemId: pricePicked[pi++].id });
      }
    }
  }

  state.appraiser = {
    rounds,
    currentIdx: 0,
    revealed: false,
    startedAt: Date.now(),
    priceGuesses: {},
    quizAnswers: {},
    manualCorrectIds: [],
    priceTop3: [],
    fastestId: null
  };
  state.stage = 'appraiser';
  setTimer(18000);
  addLog(`💰 PHASE 03：《黃金估價師 × 聖誕快問快答》（共 ${rounds.length} 題：${pricePicked.length} 估價 ＋ ${quizPicked.length} 搶答）開戰！`, 'info');
  broadcast({ type: 'phase_change', stage: 'appraiser' });
  scheduleAutoBots();
}

function pickUnusedDrawingPrompts(count) {
  let avail = shuffle(DRAWING_PROMPTS.filter((pr) => !state.usedDrawingPrompts.includes(pr)));
  if (avail.length < count) {
    state.usedDrawingPrompts = [];
    avail = shuffle(DRAWING_PROMPTS);
  }
  const picked = avail.slice(0, count);
  state.usedDrawingPrompts.push(...picked);
  return picked;
}

function startDrawingPhase() {
  ensureGameStarted();
  resetScoreDeltas();
  const onsite = getOnsite();
  if (onsite.length === 0) {
    startFatePhase();
    return;
  }
  const [prompt] = pickUnusedDrawingPrompts(1);
  const defaultRounds = state.durationPreset === '30min' ? 2 : 4;
  state.drawing = {
    round: 1,
    totalRounds: defaultRounds,
    subPhase: 'draw',
    prompt: prompt || '聖誕老人滑倒禮物飛滿天',
    submissions: {},
    galleryOrder: [],
    votes: {},
    results: null,
    roundHistory: []
  };
  state.stage = 'drawing';
  setTimer(80000);
  addLog(`🎨 PHASE 04：《靈魂畫師大賽》第 1 / ${defaultRounds} 回合開畫！題目：「${state.drawing.prompt}」（限時 80 秒）！`, 'info');
  broadcast({ type: 'phase_change', stage: 'drawing' });
  scheduleAutoBots();
}

function startDrawingVotePhase() {
  const dr = state.drawing;
  if (state.stage !== 'drawing' || dr.subPhase !== 'draw') return;
  const onsite = getOnsite();
  let submittedPids = Object.keys(dr.submissions || {}).filter(
    (pid) => Boolean(getPlayer(pid)) && Boolean(dr.submissions[pid]?.image)
  );

  // If fewer than 2 artworks were submitted, fill missing bots with doodles and missing humans with abstract placeholders
  if (submittedPids.length < 2) {
    onsite.forEach((p, idx) => {
      if (!dr.submissions[p.id]) {
        dr.submissions[p.id] = {
          image: p.isBot
            ? makeBotDoodleSvg(dr.prompt.slice(0, 6), idx + (dr.round || 1))
            : makeBlankSketchSvg('未交卷的抽象留白'),
          ts: Date.now()
        };
      }
    });
    submittedPids = Object.keys(dr.submissions || {}).filter(
      (pid) => Boolean(getPlayer(pid)) && Boolean(dr.submissions[pid]?.image)
    );
  }

  dr.galleryOrder = shuffle(submittedPids);
  dr.votes = {};
  dr.results = null;
  dr.subPhase = 'vote';
  const voteMs = (dr.round || 1) >= 2 ? 50000 : 45000;
  setTimer(voteMs);
  addLog(`🖼️ 靈魂畫師第 ${dr.round}/${dr.totalRounds} 回合匿名畫廊展出 ${dr.galleryOrder.length} 幅作品！手機盲投「🏆 最佳畫作」與「😂 最爆笑歪樓」（限時 ${Math.round(voteMs / 1000)} 秒）！`, 'info');
  broadcast({ type: 'drawing_step', subPhase: 'vote', round: dr.round });
  scheduleAutoBots();
}

function finalizeDrawingVotesInternal() {
  const dr = state.drawing;
  if (state.stage !== 'drawing' || dr.subPhase === 'result') return;
  pushHistory();
  resetScoreDeltas();
  clearTimer();

  const order = dr.galleryOrder || [];
  const bestMap = {};
  const funnyMap = {};
  order.forEach((pid) => {
    bestMap[pid] = 0;
    funnyMap[pid] = 0;
  });

  Object.entries(dr.votes || {}).forEach(([voterId, v]) => {
    if (!v) return;
    if (v.bestArtId && v.bestArtId !== voterId && bestMap[v.bestArtId] !== undefined) {
      bestMap[v.bestArtId] += 1;
    }
    if (v.funniestId && v.funniestId !== voterId && funnyMap[v.funniestId] !== undefined) {
      funnyMap[v.funniestId] += 1;
    }
  });

  const maxBest = order.length ? Math.max(0, ...order.map((pid) => bestMap[pid] || 0)) : 0;
  const maxFunny = order.length ? Math.max(0, ...order.map((pid) => funnyMap[pid] || 0)) : 0;

  const entries = order.map((pid, idx) => {
    const p = getPlayer(pid);
    const bVotes = bestMap[pid] || 0;
    const fVotes = funnyMap[pid] || 0;
    const isBestChamp = maxBest > 0 && bVotes === maxBest;
    const isFunnyChamp = maxFunny > 0 && fVotes === maxFunny;
    const pointsEarned = bVotes * 30 + (isBestChamp ? 100 : 0) + fVotes * 20 + (isFunnyChamp ? 80 : 0);

    if (pointsEarned > 0) {
      const tags = [];
      if (isBestChamp) tags.push('🏆最佳畫作冠軍');
      if (isFunnyChamp) tags.push('😂最爆笑歪樓冠軍');
      if (!tags.length) tags.push('靈魂畫師票選');
      addScore(pid, pointsEarned, tags.join('＋'));
    }

    return {
      playerId: pid,
      playerName: p ? p.name : '神秘畫師',
      avatarType: p ? p.avatarType : 'emoji',
      avatarData: p ? p.avatarData : '🎨',
      galleryNum: idx + 1,
      image: dr.submissions?.[pid]?.image || '',
      bestVotes: bVotes,
      funnyVotes: fVotes,
      pointsEarned,
      isBestChamp,
      isFunnyChamp
    };
  });

  entries.sort((a, b) => b.pointsEarned - a.pointsEarned || b.bestVotes - a.bestVotes || b.funnyVotes - a.funnyVotes || a.galleryNum - b.galleryNum);

  const bestWinners = entries.filter((e) => e.isBestChamp);
  const funnyWinners = entries.filter((e) => e.isFunnyChamp);

  recomputeRanks();
  dr.results = {
    round: dr.round || 1,
    prompt: dr.prompt || '',
    entries,
    bestWinners,
    funnyWinners
  };
  dr.roundHistory = dr.roundHistory || [];
  dr.roundHistory.push({
    round: dr.round || 1,
    prompt: dr.prompt || '',
    bestWinnerNames: bestWinners.map((w) => w.playerName),
    funnyWinnerNames: funnyWinners.map((w) => w.playerName),
    totalEntries: entries.length,
    totalVoters: Object.keys(dr.votes || {}).length
  });
  dr.subPhase = 'result';

  const bestLabel = bestWinners.length ? bestWinners.map((w) => `【${w.playerName}】`).join('、') : '無';
  const funnyLabel = funnyWinners.length ? funnyWinners.map((w) => `【${w.playerName}】`).join('、') : '無';
  addLog(`🎨 靈魂畫師第 ${dr.round}/${dr.totalRounds} 回合揭曉！🏆最佳畫作：${bestLabel}｜😂最爆笑歪樓：${funnyLabel}！`, 'lock');
  broadcast({ type: 'quiz_reveal' });
}

function nextDrawingRoundInternal() {
  const dr = state.drawing;
  if (state.stage !== 'drawing') return;
  const cur = dr.round || 1;
  const tot = dr.totalRounds || 4;
  if (cur < tot) {
    pushHistory();
    resetScoreDeltas();
    const [prompt] = pickUnusedDrawingPrompts(1);
    dr.round = cur + 1;
    dr.prompt = prompt || '雪人吃麻辣火鍋狂流汗';
    dr.subPhase = 'draw';
    dr.submissions = {};
    dr.galleryOrder = [];
    dr.votes = {};
    dr.results = null;
    const drawMs = dr.round >= 2 ? 90000 : 80000;
    setTimer(drawMs);
    addLog(`🎨 PHASE 04：《靈魂畫師大賽》第 ${dr.round} / ${tot} 回合開畫！題目：「${dr.prompt}」（限時 ${Math.round(drawMs / 1000)} 秒）！`, 'info');
    broadcast({ type: 'drawing_step', subPhase: 'draw', round: dr.round });
    scheduleAutoBots();
  } else {
    pushHistory();
    startFatePhase();
  }
}

function startFatePhase() {
  ensureGameStarted();
  resetScoreDeltas();
  state.fate = {
    subPhase: 'cards',
    flips: {},
    wheelRound: 0,
    wheelTotalRounds: 3,
    usedWheelKeys: [],
    wheelState: null,
    wheelHistory: [],
    cursesSettled: false,
    tieBreaker: null
  };
  state.stage = 'fate';
  setTimer(25000);
  addLog('🃏 PHASE 05：《命運翻牌 × 積分逆轉轉盤 × 秘密詛咒大清算》啟動！', 'rebound');
  broadcast({ type: 'phase_change', stage: 'fate' });
  scheduleAutoBots();
}

function applyFateWheelEffect() {
  const ws = state.fate.wheelState;
  if (!ws || ws.applied || !ws.slice) return;
  pushHistory();
  resetScoreDeltas();

  const onsite = [...getOnsite()].sort(compareOnsiteRank);
  const slice = ws.slice;
  const affected = [];
  let resultText = '';

  if (onsite.length === 0) {
    resultText = '目前無現場玩家可結算。';
  } else if (slice.key === 'robin_hood') {
    const leader = onsite[0];
    const bottom = onsite.slice(Math.max(1, onsite.length - 3));
    addScore(leader.id, -120, slice.short);
    affected.push({ playerId: leader.id, name: leader.name, delta: -120 });
    const share = bottom.length > 0 ? Math.round(120 / bottom.length) : 0;
    bottom.forEach((p) => {
      addScore(p.id, share, slice.short);
      affected.push({ playerId: p.id, name: p.name, delta: share });
    });
    resultText = `🏹 劫富濟貧！第 1 名【${leader.name}】-120 分，分送給 ${bottom.map((p) => p.name).join('、')} 各 +${share} 分！`;
  } else if (slice.key === 'dark_horse') {
    const midPool = onsite.slice(5, 10);
    const pool = midPool.length ? midPool : onsite.slice(Math.floor(onsite.length / 2));
    const chosen = pool[Math.floor(Math.random() * pool.length)] || onsite[onsite.length - 1];
    addScore(chosen.id, 200, slice.short);
    affected.push({ playerId: chosen.id, name: chosen.name, delta: 200 });
    resultText = `🐎 黑馬逆襲！天選黑馬【${chosen.name}】直接狂飆 +200 分！`;
  } else if (slice.key === 'xmas_red_packet') {
    const lucky = shuffle(onsite).slice(0, Math.min(3, onsite.length));
    lucky.forEach((p) => {
      addScore(p.id, 120, slice.short);
      affected.push({ playerId: p.id, name: p.name, delta: 120 });
    });
    resultText = `🧧 聖誕紅包！幸運兒 ${lucky.map((p) => `【${p.name}】`).join('、')} 每人獲得 +120 分！`;
  } else if (slice.key === 'curse_backlash') {
    const counts = {};
    Object.values(state.curse.contracts || {}).forEach((tid) => {
      counts[tid] = (counts[tid] || 0) + 1;
    });
    let target = null;
    let maxC = 0;
    onsite.forEach((p) => {
      const c = counts[p.id] || 0;
      if (c > maxC) { maxC = c; target = p; }
    });
    if (!target) target = onsite[Math.floor(Math.random() * onsite.length)];
    addScore(target.id, 150, slice.short);
    affected.push({ playerId: target.id, name: target.name, delta: 150 });
    resultText = maxC > 0
      ? `🕯️ 詛咒反噬！最多人盯上的【${target.name}】逆天翻身 +150 分！`
      : `🕯️ 詛咒反噬！無人被詛咒，天選幸運兒【${target.name}】直接 +150 分！`;
  } else if (slice.key === 'score_swap') {
    if (onsite.length >= 2) {
      const split = Math.max(1, Math.ceil(onsite.length / 2));
      const topHalf = onsite.slice(0, split);
      const botHalf = onsite.slice(split);
      const a = topHalf[Math.floor(Math.random() * topHalf.length)];
      const b = botHalf[Math.floor(Math.random() * botHalf.length)];
      const diffA = (b.score || 0) - (a.score || 0);
      const diffB = (a.score || 0) - (b.score || 0);
      const tmp = a.score || 0;
      a.score = b.score || 0;
      b.score = tmp;
      if (diffA !== 0) state.lastScoreDeltas[a.id] = { delta: diffA, reason: slice.short, ts: Date.now() };
      if (diffB !== 0) state.lastScoreDeltas[b.id] = { delta: diffB, reason: slice.short, ts: Date.now() };
      affected.push({ playerId: a.id, name: a.name, delta: diffA }, { playerId: b.id, name: b.name, delta: diffB });
      resultText = `🔀 積分對調！【${a.name}】與【${b.name}】總積分互換，戰局大洗牌！`;
    } else {
      resultText = '人數不足 2 人，安全過關！';
    }
  } else if (slice.key === 'all_blessing') {
    const gifts = [50, 80, 100, 120, 150];
    onsite.forEach((p) => {
      const bonus = gifts[Math.floor(Math.random() * gifts.length)];
      addScore(p.id, bonus, slice.short);
      affected.push({ playerId: p.id, name: p.name, delta: bonus });
    });
    resultText = `✨ 全員洗禮！全體 ${onsite.length} 位現場同仁各自獲得 +50～+150 聖誕祝福積分！`;
  }

  recomputeRanks();
  state.fate.wheelRound = (state.fate.wheelRound || 0) + 1;
  ws.phase = 'done';
  ws.applied = true;
  ws.resultText = resultText;
  ws.affected = affected;
  state.fate.wheelHistory.push({
    round: state.fate.wheelRound,
    sliceKey: slice.key,
    label: slice.label,
    resultText,
    affected
  });
  addLog(`🎡 積分逆轉轉盤第 ${state.fate.wheelRound}/${state.fate.wheelTotalRounds} 局：${resultText}`, 'swap');
  broadcast({ type: 'fate_wheel_done', resultText });
}

function detectTieBreaker(sortedOnsite) {
  const topK = getEffectiveTopK();
  if (sortedOnsite.length < 2 || topK < 1) return null;

  const tupleKey = (p) => `${p.score || 0}|${p.cursedCount || 0}|${getQuizAvgMs(p)}`;

  // 1. Check boundary tie across Top-K cutoff (rank K vs rank K+1)
  if (topK < sortedOnsite.length) {
    const cutKey = tupleKey(sortedOnsite[topK - 1]);
    if (tupleKey(sortedOnsite[topK]) === cutKey) {
      const tied = sortedOnsite.filter((p) => tupleKey(p) === cutKey);
      return {
        tiedIds: tied.map((p) => p.id),
        tiedNames: tied.map((p) => p.name),
        reason: `第 ${topK} 名選禮資格線同分！`,
        resolved: false,
        winnerOrder: [],
        winnerNames: []
      };
    }
  }

  // 2. Check internal tie inside Top-K (matters because picking order is sequential #1..#K!)
  const topSlice = sortedOnsite.slice(0, topK);
  for (let i = 0; i < topSlice.length - 1; i++) {
    const k = tupleKey(topSlice[i]);
    if (tupleKey(topSlice[i + 1]) === k) {
      const tied = sortedOnsite.filter((p) => tupleKey(p) === k);
      return {
        tiedIds: tied.map((p) => p.id),
        tiedNames: tied.map((p) => p.name),
        reason: `前 ${topK} 名選禮順位同分（第 ${i + 1} 名並列）！`,
        resolved: false,
        winnerOrder: [],
        winnerNames: []
      };
    }
  }
  return null;
}

function prepareTop5Turn() {
  const t5 = state.top5Pick;
  if (t5.currentIndex >= t5.queueIds.length) {
    t5.currentPickerId = null;
    t5.candidateIds = [];
    return;
  }
  const pickerId = t5.queueIds[t5.currentIndex];
  t5.currentPickerId = pickerId;
  const topK = t5.topK || t5.queueIds.length || getEffectiveTopK();
  const limit = getCandidateLimitForRank(topK, t5.currentIndex);
  const eligible = state.gifts.filter((g) => g.ownerId === null && g.donorId !== pickerId);
  t5.candidateIds = shuffle(eligible).slice(0, Math.min(limit, eligible.length)).map((g) => g.id);
}

function startTop5PickPhase() {
  ensureGameStarted();
  clearTimer();
  syncGifts();

  // Auto-resolve any unresolved tie-breaker cleanly before starting picks
  if (state.fate.tieBreaker && !state.fate.tieBreaker.resolved) {
    resolveTieBreakerInternal();
  }

  // Clear previous gift ownership for a fresh Top-K pick round
  state.gifts.forEach((g) => { g.ownerId = null; });
  state.giftsRevealed = false;

  const onsite = [...getOnsite()].sort((a, b) => (a.rank || 999) - (b.rank || 999) || compareOnsiteRank(a, b));
  onsite.forEach((p, idx) => { p.rank = idx + 1; });
  const offsite = getOffsite();
  offsite.forEach((p, idx) => { p.rank = onsite.length + idx + 1; });
  state.players = [...onsite, ...offsite];

  const topK = getEffectiveTopK();
  const queueIds = onsite.slice(0, topK).map((p) => p.id);
  const tierPlan = getTierPlan(topK);

  state.top5Pick = {
    topK,
    queueIds,
    currentIndex: 0,
    currentPickerId: null,
    candidateIds: [],
    rerollUsed: false,
    history: [],
    lastPickEvent: null,
    remainingAssigned: false,
    remainingResults: []
  };
  prepareTop5Turn();
  state.stage = 'top5_pick';
  addLog(`🎁 PHASE 06：《前 ${topK} 名階梯式選禮（${tierPlan.join('→')} 選 1）》開選！（第 1 名擁有 1 次換批特權）`, 'lock');
  broadcast({ type: 'phase_change', stage: 'top5_pick' });
  scheduleAutoBots();
}

function performTop5Pick(pickerId, giftId) {
  const t5 = state.top5Pick;
  if (state.stage !== 'top5_pick' || !t5.currentPickerId || t5.currentPickerId !== pickerId) {
    return { ok: false, error: '目前尚未輪到你選禮' };
  }
  if (!t5.candidateIds.includes(giftId)) {
    return { ok: false, error: '該盲盒不在本輪候選清單中' };
  }
  const g = state.gifts.find((x) => x.id === giftId);
  const p = getPlayer(pickerId);
  if (!g || !p || g.ownerId !== null || g.donorId === pickerId) {
    return { ok: false, error: '此禮物無法選擇' };
  }

  pushHistory();
  g.ownerId = pickerId;
  const entry = {
    rank: t5.currentIndex + 1,
    playerId: pickerId,
    playerName: p.name,
    giftId: g.id,
    giftNum: g.num,
    giftWeight: g.weight || '',
    giftScene: g.scene || '',
    giftHint: g.hint || '',
    hint: g.hint || '',
    boxStyle: (g.num - 1) % 5,
    ts: Date.now()
  };
  t5.history.push(entry);
  t5.lastPickEvent = entry;
  t5.currentIndex += 1;
  prepareTop5Turn();

  const dossierSummary = [g.weight, g.scene, g.hint].filter(Boolean).join(' · ');
  addLog(`👑 第 ${entry.rank} 名【${p.name}】搶先鎖定神秘盲盒 #${pad2(g.num)}${dossierSummary ? `（${dossierSummary}）` : ''}！`, 'lock');
  broadcast({ type: 'top5_picked', event: entry });
  scheduleAutoBots();
  return { ok: true, event: entry };
}

function performTop5Reroll(requesterId = null) {
  const t5 = state.top5Pick;
  if (state.stage !== 'top5_pick' || t5.currentIndex !== 0 || t5.rerollUsed || !t5.currentPickerId) {
    return { ok: false, error: '無法使用換批特權' };
  }
  if (requesterId && requesterId !== t5.currentPickerId) {
    return { ok: false, error: '僅限第 1 名本人可換批' };
  }
  pushHistory();
  const pickerId = t5.currentPickerId;
  const topK = t5.topK || t5.queueIds.length || getEffectiveTopK();
  const limit = getCandidateLimitForRank(topK, t5.currentIndex);
  const prevSet = new Set(t5.candidateIds);
  const eligible = state.gifts.filter((g) => g.ownerId === null && g.donorId !== pickerId);
  const freshPool = shuffle(eligible.filter((g) => !prevSet.has(g.id)));
  const fallbackPool = shuffle(eligible.filter((g) => prevSet.has(g.id)));
  t5.candidateIds = [...freshPool, ...fallbackPool].slice(0, Math.min(limit, eligible.length)).map((g) => g.id);
  t5.rerollUsed = true;
  const pickerName = getPlayer(pickerId)?.name || '第 1 名';
  addLog(`🎲 第 1 名【${pickerName}】發動冠軍特權，換了一批全新 ${t5.candidateIds.length} 個神秘盲盒！`, 'swap');
  broadcast({ type: 'top5_reroll' });
  return { ok: true };
}

function assignRemainingRandomGifts() {
  pushHistory();
  syncGifts();
  const remainingPlayers = state.players.filter((p) => !getGiftOf(p.id));
  const remainingGifts = state.gifts.filter((g) => g.ownerId === null);
  const assigned = assignZeroSelfGiftDerangement(remainingPlayers, remainingGifts);

  const results = [];
  remainingPlayers.forEach((p, idx) => {
    const g = assigned[idx];
    if (g) {
      g.ownerId = p.id;
      results.push({
        playerId: p.id,
        playerName: p.name,
        isOffsite: Boolean(p.isOffsite),
        rank: p.rank || 0,
        giftId: g.id,
        giftNum: g.num,
        giftWeight: g.weight || '',
        giftScene: g.scene || '',
        giftHint: g.hint || '',
        weight: g.weight || '',
        scene: g.scene || '',
        hint: g.hint || '',
        boxStyle: (g.num - 1) % 5
      });
    }
  });

  state.top5Pick.remainingAssigned = true;
  state.top5Pick.remainingResults = results;
  const offsiteCnt = results.filter((r) => r.isOffsite).length;
  const offsiteLabel = offsiteCnt > 0 ? `（含 ${offsiteCnt} 位駐點／外點）` : '';
  addLog(`🎰 其餘 ${results.length} 位同仁${offsiteLabel}零自抽隨機配對完成！數學保證 0 人抽到自己！`, 'lock');
  broadcast({ type: 'remaining_assigned' });
}

function resolveTieBreakerInternal() {
  const tb = state.fate.tieBreaker;
  if (!tb || tb.resolved) return;
  const winnerOrder = shuffle(tb.tiedIds);
  tb.winnerOrder = winnerOrder;
  tb.winnerNames = winnerOrder.map((id) => getPlayer(id)?.name || '');
  tb.resolved = true;

  const onsite = getOnsite();
  const offsite = getOffsite();
  const orderIndex = new Map(winnerOrder.map((id, i) => [id, i]));
  const sorted = [...onsite].sort((a, b) => {
    const c = compareOnsiteRank(a, b);
    if (c !== 0) return c;
    const ia = orderIndex.has(a.id) ? orderIndex.get(a.id) : 999;
    const ib = orderIndex.has(b.id) ? orderIndex.get(b.id) : 999;
    return ia - ib;
  });
  sorted.forEach((p, i) => { p.rank = i + 1; });
  offsite.forEach((p, i) => { p.rank = sorted.length + i + 1; });
  state.players = [...sorted, ...offsite];
  addLog(`⚡ 同分生死抽籤結果出爐！勝出順位：${tb.winnerNames.join(' ➔ ')}！`, 'lock');
}

function startUnboxPhase() {
  ensureGameStarted();
  clearTimer();
  state.giftsRevealed = false;
  state.stage = 'unbox';
  addLog('🎁 PHASE 07：《大開箱與神秘送禮人總揭曉》準備登場！', 'lock');
  broadcast({ type: 'phase_change', stage: 'unbox' });
}

function startReportPhase() {
  ensureGameStarted();
  clearTimer();
  state.giftsRevealed = true;
  state.stage = 'report';
  addLog('🏆 完整交換禮物總結報告與外點明細已生成！', 'lock');
  broadcast({ type: 'phase_change', stage: 'report' });
}

// ---------- Demo & Bot Helpers ----------
function seedDemoPlayers({ includeHostPlaceholder = false } = {}) {
  const code = state.roomCode;
  const preset = state.durationPreset;
  const topPick = state.topPickCount;
  const fast = state.fastTimerMode;
  state = createFreshState(code); // auto-seeds 4 DEFAULT_OFFSITE_ROSTER!
  state.durationPreset = preset;
  state.topPickCount = topPick;
  state.fastTimerMode = fast;

  const onsiteList = [];
  if (includeHostPlaceholder) {
    onsiteList.push(makePlayerObj({
      id: uid('on'),
      name: '主持人(我)',
      avatarType: 'emoji',
      avatarData: '🎅',
      isBot: true,
      isOffsite: false,
      giftWeight: GIFT_WEIGHT_OPTIONS[1].label,
      giftScene: GIFT_SCENE_OPTIONS[0].label,
      giftHint: GIFT_CLUE_PRESETS[0],
      rank: 1
    }));
  }
  DEMO_ONSITE_NAMES.forEach((name, i) => {
    const dossier = DEMO_BOT_DOSSIERS[i % DEMO_BOT_DOSSIERS.length] || {};
    onsiteList.push(makePlayerObj({
      id: uid('bot'),
      name,
      avatarType: 'emoji',
      avatarData: BOT_AVATARS[i % BOT_AVATARS.length],
      isBot: true,
      isOffsite: false,
      giftWeight: dossier.weight || GIFT_WEIGHT_OPTIONS[i % GIFT_WEIGHT_OPTIONS.length].label,
      giftScene: dossier.scene || GIFT_SCENE_OPTIONS[i % GIFT_SCENE_OPTIONS.length].label,
      giftHint: dossier.hint || GIFT_CLUE_PRESETS[i % GIFT_CLUE_PRESETS.length],
      rank: onsiteList.length + 1
    }));
  });

  // Put onsite first, followed by the 4 auto-seeded offsite members
  state.players = [...onsiteList, ...state.players];
  syncGifts();
  recomputeRanks();
}

function ensureMockScoresForJump() {
  const onsite = getOnsite();
  if (onsite.length === 0) return;
  const maxS = Math.max(...onsite.map((p) => p.score || 0));
  if (maxS === 0) {
    onsite.forEach((p, idx) => {
      if (!p.isBot) {
        p.score = 920; // Make human tester comfortably in Top-5 for easy QA!
      } else {
        p.score = 320 + ((idx * 97) % 640);
      }
      p.quizCorrectCount = 4 + (idx % 4);
      p.quizTotalMs = p.quizCorrectCount * (2200 + (idx * 310) % 2500);
    });
    recomputeRanks();
  }
}

function ensureMockCursesForJump() {
  const onsite = getOnsite();
  if (Object.keys(state.curse.contracts || {}).length === 0 && onsite.length >= 2) {
    onsite.forEach((p, i) => {
      const target = onsite[(i + 1 + (i % 2)) % onsite.length];
      if (target && target.id !== p.id) state.curse.contracts[p.id] = target.id;
    });
  }
}

function ensureAllGiftsAssignedForJump() {
  syncGifts();
  const unassigned = state.players.filter((p) => !getGiftOf(p.id));
  if (unassigned.length > 0) {
    const freeGifts = state.gifts.filter((g) => g.ownerId === null);
    const assigned = assignZeroSelfGiftDerangement(unassigned, freeGifts);
    unassigned.forEach((p, idx) => {
      if (assigned[idx]) assigned[idx].ownerId = p.id;
    });
  }
}

function runBotSimulation(forceAll = false) {
  const onsite = getOnsite();
  const actors = forceAll ? onsite : onsite.filter((p) => p.isBot);
  let changed = false;

  if (state.stage === 'curse') {
    actors.forEach((p) => {
      if (!state.curse.contracts[p.id]) {
        const others = onsite.filter((x) => x.id !== p.id);
        if (others.length) {
          state.curse.contracts[p.id] = others[Math.floor(Math.random() * others.length)].id;
          changed = true;
        }
      }
    });
  } else if (state.stage === 'trial_minority' && !state.minority.revealed) {
    actors.forEach((p) => {
      if (!state.minority.votes[p.id]) {
        state.minority.votes[p.id] = Math.random() < 0.57 ? 'A' : 'B';
        changed = true;
      }
    });
  } else if (state.stage === 'appraiser' && !state.appraiser.revealed) {
    const rd = state.appraiser.rounds[state.appraiser.currentIdx];
    if (rd?.mode === 'price') {
      const item = APPRAISER_ITEMS.find((x) => x.id === rd.itemId);
      actors.forEach((p) => {
        if (state.appraiser.priceGuesses[p.id] === undefined && item) {
          const factor = 0.7 + Math.random() * 0.6;
          state.appraiser.priceGuesses[p.id] = Math.max(10, Math.round((item.price * factor) / 10) * 10);
          changed = true;
        }
      });
    } else if (rd?.mode === 'quiz') {
      const q = QUIZ_BANK.find((x) => x.id === rd.itemId);
      const ans = q ? decodeQuizAnswer(q.code) : 0;
      actors.forEach((p) => {
        if (!state.appraiser.quizAnswers[p.id]) {
          // 55% chance bots pick the right answer for realistic score spread
          const choice = Math.random() < 0.55 ? ans : Math.floor(Math.random() * 4);
          state.appraiser.quizAnswers[p.id] = { choice, ms: Math.floor(Math.random() * 7500) + 700 };
          changed = true;
        }
      });
    }
  } else if (state.stage === 'drawing') {
    const dr = state.drawing;
    if (dr.subPhase === 'draw') {
      actors.forEach((p, idx) => {
        if (!dr.submissions[p.id]) {
          dr.submissions[p.id] = {
            image: makeBotDoodleSvg((dr.prompt || '聖誕派對').slice(0, 8), idx + (dr.round || 1) * 3),
            ts: Date.now()
          };
          changed = true;
        }
      });
    } else if (dr.subPhase === 'vote' && (dr.galleryOrder || []).length >= 2) {
      actors.forEach((p) => {
        if (!dr.votes[p.id]) {
          const others = dr.galleryOrder.filter((id) => id !== p.id);
          if (others.length > 0) {
            const bestArtId = others[Math.floor(Math.random() * others.length)];
            const funnyPool = others.length > 1 ? others.filter((id) => id !== bestArtId) : others;
            const funniestId = funnyPool[Math.floor(Math.random() * funnyPool.length)];
            dr.votes[p.id] = { bestArtId, funniestId };
            changed = true;
          }
        }
      });
    }
  } else if (state.stage === 'fate' && state.fate.subPhase === 'cards') {
    actors.forEach((p) => {
      if (!state.fate.flips[p.id]) {
        const card = FATE_CARD_POOL[Math.floor(Math.random() * FATE_CARD_POOL.length)];
        state.fate.flips[p.id] = { cardIdx: Math.floor(Math.random() * 3), card, ts: Date.now() };
        addScore(p.id, card.delta, card.title);
        if (card.shield) p.hasShield = true;
        p.fateCardTitle = card.title;
        changed = true;
      }
    });
    if (changed) recomputeRanks();
  } else if (state.stage === 'top5_pick') {
    const t5 = state.top5Pick;
    if (t5.currentPickerId && t5.candidateIds.length > 0) {
      const picker = getPlayer(t5.currentPickerId);
      // Pause gracefully when it's a human player's turn unless forceAll=true!
      if (picker && (forceAll || picker.isBot)) {
        const chosenId = t5.candidateIds[Math.floor(Math.random() * t5.candidateIds.length)];
        performTop5Pick(picker.id, chosenId);
        return; // performTop5Pick already broadcasts & schedules next bot
      }
    }
  }

  if (changed) broadcast();
}

let autoBotTimer = null;
function scheduleAutoBots() {
  if (!state.autoBotEnabled) return;
  if (autoBotTimer) clearTimeout(autoBotTimer);
  autoBotTimer = setTimeout(() => {
    autoBotTimer = null;
    if (state.autoBotEnabled) runBotSimulation(false);
  }, 900);
}

// ---------- Host Actions ----------
function handleHostAction(body) {
  const { action } = body || {};
  switch (action) {
    case 'newRoom': {
      pushHistory();
      state = createFreshState(genRoomCode());
      addLog(`🎄 已建立全新派對房間，${getOffsite().length} 位駐點／外點同仁已自動就位！`, 'info');
      broadcast({ type: 'room_reset' });
      return { ok: true, roomCode: state.roomCode };
    }
    case 'setPreset': {
      state.durationPreset = body.preset === '30min' ? '30min' : '45min';
      broadcast();
      return { ok: true };
    }
    case 'setTopPickCount': {
      state.topPickCount = Number(body.count) === 3 ? 3 : 5;
      const plan = getTierPlan(state.topPickCount);
      addLog(`👑 選禮名額已切換為：前 ${state.topPickCount} 名階梯式選禮（${plan.join('→')} 選 1）！`, 'info');
      broadcast();
      return { ok: true, topPickCount: state.topPickCount, tierPlan: plan };
    }
    case 'toggleFastTimer': {
      state.fastTimerMode = body.enabled !== undefined ? Boolean(body.enabled) : !state.fastTimerMode;
      if (state.fastTimerMode && state.timerEndsAt > Date.now() + 6000) {
        state.timerDurationMs = 6000;
        state.timerEndsAt = Date.now() + 6000;
      }
      broadcast();
      return { ok: true, fastTimerMode: state.fastTimerMode };
    }
    case 'toggleAutoBot': {
      state.autoBotEnabled = body.enabled !== undefined ? Boolean(body.enabled) : !state.autoBotEnabled;
      broadcast();
      if (state.autoBotEnabled) scheduleAutoBots();
      return { ok: true, autoBotEnabled: state.autoBotEnabled };
    }
    case 'toggleHideOffsite': {
      state.hideOffsiteGiftNum = Boolean(body.hide);
      broadcast();
      return { ok: true };
    }
    case 'setStage': {
      pushHistory();
      const st = body.stage;
      if (st === 'curse') startCursePhase();
      else if (st === 'trial_minority') startMinorityPhase();
      else if (st === 'trial_number' || st === 'intermission') startIntermissionPhase();
      else if (st === 'appraiser') startAppraiserPhase();
      else if (st === 'drawing') startDrawingPhase();
      else if (st === 'fate') startFatePhase();
      else if (st === 'top5_pick') startTop5PickPhase();
      else if (st === 'unbox') startUnboxPhase();
      else if (st === 'report') startReportPhase();
      else {
        clearTimer();
        state.stage = st || 'lobby';
        broadcast({ type: 'phase_change', stage: state.stage });
      }
      return { ok: true };
    }
    // Convenience direct stage triggers
    case 'startCurse': pushHistory(); startCursePhase(); return { ok: true };
    case 'startMinority': pushHistory(); startMinorityPhase(); return { ok: true };
    case 'startNumber': pushHistory(); startIntermissionPhase(); return { ok: true };
    case 'startIntermission': pushHistory(); startIntermissionPhase(); return { ok: true };
    case 'startAppraiser': pushHistory(); startAppraiserPhase(); return { ok: true };
    case 'startDrawing': pushHistory(); startDrawingPhase(); return { ok: true };
    case 'startFate': pushHistory(); startFatePhase(); return { ok: true };
    case 'startTop5Pick': pushHistory(); startTop5PickPhase(); return { ok: true };
    case 'startUnbox': pushHistory(); startUnboxPhase(); return { ok: true };
    case 'startReport': pushHistory(); startReportPhase(); return { ok: true };

    // Roster & Offsite management
    case 'kickPlayer':
    case 'removeOffsite': {
      if (['top5_pick', 'unbox', 'report'].includes(state.stage)) {
        return { ok: false, error: '已進入選禮／開箱階段，無法移除成員！' };
      }
      pushHistory();
      const target = getPlayer(body.playerId);
      const wasOffsite = Boolean(target && target.isOffsite);
      state.players = state.players.filter((p) => p.id !== body.playerId);
      syncGifts();
      recomputeRanks();
      if (wasOffsite && body.saveDefault !== false) saveCurrentOffsiteAsDefault();
      if (target) addLog(`👋 已移除【${target.name}】並同步禮物編號池。`, 'info');
      broadcast();
      return { ok: true };
    }
    case 'addOffsite': {
      if (['top5_pick', 'unbox', 'report'].includes(state.stage)) {
        return { ok: false, error: '已進入選禮／開箱階段，無法新增外點同仁！' };
      }
      pushHistory();
      const cnt = getOffsite().length + 1;
      const p = makePlayerObj({
        id: uid('off'),
        name: (body.name || `駐點同仁${cnt}`).trim().slice(0, 14),
        avatarType: 'emoji',
        avatarData: '🛰️',
        isOffsite: true,
        giftWeight: String(body.weight || '').trim().slice(0, 16),
        giftScene: String(body.scene || '').trim().slice(0, 16),
        giftHint: String(body.hint || '').trim().slice(0, 18)
      });
      state.players.push(p);
      syncGifts();
      recomputeRanks();
      if (body.saveDefault !== false) saveCurrentOffsiteAsDefault();
      addLog(`🛰️ 新增駐點／外點同仁【${p.name}】！`, 'info');
      broadcast();
      return { ok: true, playerId: p.id };
    }
    case 'togglePlayerOffsite': {
      if (['top5_pick', 'unbox', 'report'].includes(state.stage)) {
        return { ok: false, error: '已進入選禮／開箱階段，無法切換現場／外點身分！' };
      }
      const p = getPlayer(body.playerId);
      if (!p) return { ok: false, error: '找不到指定的同仁' };
      pushHistory();
      p.isOffsite = !p.isOffsite;
      if (!p.isOffsite) {
        if (p.avatarType === 'emoji' && p.avatarData === '🛰️') p.avatarData = '🎅';
        // Move to end of onsite group (before offsite players)
        state.players = state.players.filter((x) => x.id !== p.id);
        const firstOffIdx = state.players.findIndex((x) => x.isOffsite);
        if (firstOffIdx >= 0) state.players.splice(firstOffIdx, 0, p);
        else state.players.push(p);
      } else {
        // Move to offsite group at the end
        state.players = state.players.filter((x) => x.id !== p.id);
        state.players.push(p);
      }
      syncGifts();
      recomputeRanks();
      addLog(
        p.isOffsite
          ? `🛰️ 已將【${p.name}】切換為駐點／外點（保留專屬禮物密號，仍參與最終零自抽配禮）！`
          : `🙋 已將【${p.name}】切換為現場同仁（保留專屬禮物密號與檔案）！`,
        'info'
      );
      broadcast();
      return { ok: true, playerId: p.id, isOffsite: p.isOffsite };
    }
    case 'updateOffsite': {
      const p = getPlayer(body.playerId);
      if (p && p.isOffsite) {
        pushHistory();
        if (body.name !== undefined && String(body.name).trim()) {
          p.name = String(body.name).trim().slice(0, 14);
        }
        if (body.weight !== undefined) {
          p.giftWeight = String(body.weight || '').trim().slice(0, 16);
        }
        if (body.scene !== undefined) {
          p.giftScene = String(body.scene || '').trim().slice(0, 16);
        }
        if (body.hint !== undefined) {
          p.giftHint = String(body.hint || '').trim().slice(0, 18);
        }
        syncGifts();
        if (body.saveDefault !== false) saveCurrentOffsiteAsDefault();
        broadcast();
      }
      return { ok: true };
    }
    case 'startSoloDemo': {
      pushHistory();
      seedDemoPlayers({ includeHostPlaceholder: false });
      state.autoBotEnabled = true;
      addLog(`🧪 已啟動「一人雙螢幕實測局」（${getOnsite().length} 模擬現場＋${getOffsite().length} 預載駐點外點，等待你的測試手機加入）！`, 'info');
      broadcast({ type: 'room_reset' });
      return { ok: true, roomCode: state.roomCode };
    }
    case 'loadDemo19': {
      pushHistory();
      seedDemoPlayers({ includeHostPlaceholder: true });
      const offNames = getOffsite().map((p) => p.name).join('、');
      addLog(`✨ 已載入 ${state.players.length} 人完整模擬（${getOnsite().length} 位現場＋${getOffsite().length} 位駐點外點${offNames ? `：${offNames}` : ''}）！`, 'info');
      broadcast({ type: 'room_reset' });
      return { ok: true, roomCode: state.roomCode };
    }
    case 'undo': {
      if (historyStack.length > 0) {
        state = historyStack.pop();
        broadcast();
      }
      return { ok: true };
    }
    case 'simulateBots': {
      runBotSimulation(false);
      return { ok: true };
    }
    case 'demoCompleteRound': {
      runBotSimulation(body.forceAll !== undefined ? Boolean(body.forceAll) : true);
      return { ok: true };
    }
    case 'demoMakeMeRank1': {
      const target = (body.playerId && getPlayer(body.playerId))
        || getOnsite().find((p) => !p.isBot)
        || getOnsite()[0];
      if (!target) return { ok: false, error: '找不到現場玩家' };
      pushHistory();
      resetScoreDeltas();
      const maxS = Math.max(0, ...getOnsite().map((p) => p.score || 0));
      const delta = Math.max(300, maxS - (target.score || 0) + 300);
      addScore(target.id, delta, 'QA 冠軍加速');
      recomputeRanks();
      addLog(`👑 QA 快捷：已將【${target.name}】衝上第 1 名（${target.score} 分）！`, 'lock');
      broadcast({ type: 'score_boost' });
      return { ok: true, playerId: target.id, score: target.score };
    }
    case 'demoJumpStage': {
      const targetStage = body.stage || 'lobby';
      pushHistory();
      if (state.players.length < 5) {
        seedDemoPlayers({ includeHostPlaceholder: false });
        state.autoBotEnabled = true;
      }
      if (['intermission', 'appraiser', 'drawing', 'fate', 'top5_pick', 'unbox', 'report'].includes(targetStage)) {
        ensureMockScoresForJump();
      }
      if (['fate', 'top5_pick', 'unbox', 'report'].includes(targetStage)) {
        ensureMockCursesForJump();
      }
      if (targetStage === 'lobby') {
        clearTimer();
        state.stage = 'lobby';
        broadcast({ type: 'phase_change', stage: 'lobby' });
      } else if (targetStage === 'curse') startCursePhase();
      else if (targetStage === 'trial_minority') startMinorityPhase();
      else if (targetStage === 'intermission' || targetStage === 'trial_number') startIntermissionPhase();
      else if (targetStage === 'appraiser') startAppraiserPhase();
      else if (targetStage === 'drawing') startDrawingPhase();
      else if (targetStage === 'fate') startFatePhase();
      else if (targetStage === 'top5_pick') startTop5PickPhase();
      else if (targetStage === 'unbox') {
        ensureAllGiftsAssignedForJump();
        startUnboxPhase();
      } else if (targetStage === 'report') {
        ensureAllGiftsAssignedForJump();
        startReportPhase();
      }
      return { ok: true, stage: state.stage };
    }

    // ---------- Phase 02: Consensus Majority Rule ----------
    case 'revealMinority': {
      if (state.minority.revealed) return { ok: true };
      pushHistory();
      resetScoreDeltas();
      const votes = state.minority.votes || {};
      const aIds = Object.entries(votes).filter(([, v]) => v === 'A').map(([id]) => id);
      const bIds = Object.entries(votes).filter(([, v]) => v === 'B').map(([id]) => id);
      const countA = aIds.length;
      const countB = bIds.length;
      let win = 'TIE';
      if (countA > countB) win = 'A';
      else if (countB > countA) win = 'B';

      state.minority.revealed = true;
      state.minority.winningSide = win;
      clearTimer();

      if (win === 'A') aIds.forEach((id) => addScore(id, 150, '多數派獲勝'));
      else if (win === 'B') bIds.forEach((id) => addScore(id, 150, '多數派獲勝'));
      else [...aIds, ...bIds].forEach((id) => addScore(id, 50, '默契多數決平手保底'));

      recomputeRanks();
      addLog(`⚖️ 默契多數決揭曉：A(${countA}票) vs B(${countB}票) ➔ ${win === 'TIE' ? '平手各得 +50' : `${win} 陣營多數派獲勝 +150 分！`}`, 'swap');
      broadcast({ type: 'quiz_reveal' });
      return { ok: true };
    }
    case 'addExtraMinority': {
      if (state.stage === 'trial_minority') {
        const used = new Set(state.minority.questionIds || []);
        const pool = shuffle(MINORITY_QUESTIONS.filter((x) => !used.has(x.id)));
        const nextQ = pool[0];
        if (!nextQ) return { ok: false, error: '已達 30 題全題庫上限！' };
        pushHistory();
        state.minority.questionIds.push(nextQ.id);
        addLog(`➕ 默契多數決加碼 +1 題（目前共 ${state.minority.questionIds.length} 題）！`, 'info');
        broadcast();
      }
      return { ok: true, total: (state.minority.questionIds || []).length };
    }
    case 'removeExtraMinority': {
      if (state.stage === 'trial_minority') {
        const ids = state.minority.questionIds || [];
        if (ids.length > state.minority.currentIdx + 1) {
          pushHistory();
          ids.pop();
          addLog(`➖ 默契多數決縮減 -1 題（目前共 ${ids.length} 題）！`, 'info');
          broadcast();
        }
      }
      return { ok: true, total: (state.minority.questionIds || []).length };
    }
    case 'nextMinority': {
      pushHistory();
      if (state.minority.currentIdx + 1 < state.minority.questionIds.length) {
        state.minority.currentIdx += 1;
        state.minority.votes = {};
        state.minority.revealed = false;
        state.minority.winningSide = null;
        setTimer(20000);
        broadcast();
        scheduleAutoBots();
      } else {
        startIntermissionPhase();
      }
      return { ok: true };
    }

    // ---------- Phase 03: Gold Appraiser + Office/Xmas Quiz ----------
    case 'addExtraAppraiser': {
      pushHistory();
      const mode = body.mode === 'price' ? 'price' : 'quiz';
      if (mode === 'price') {
        let pool = shuffle(APPRAISER_ITEMS.filter((x) => !state.usedAppraiserIds.includes(x.id)));
        if (!pool.length) pool = shuffle(APPRAISER_ITEMS);
        const item = pool[0];
        if (item) {
          state.usedAppraiserIds.push(item.id);
          state.appraiser.rounds.push({ mode: 'price', itemId: item.id });
        }
      } else {
        const eligibleQuiz = QUIZ_BANK.filter((q) => q.cat === 'office' || q.cat === 'xmas');
        let pool = shuffle(eligibleQuiz.filter((x) => !state.usedQuizIds.includes(x.id)));
        if (!pool.length) pool = shuffle(eligibleQuiz);
        const q = pool[0];
        if (q) {
          state.usedQuizIds.push(q.id);
          state.appraiser.rounds.push({ mode: 'quiz', itemId: q.id });
        }
      }
      addLog(`➕ 主持人加碼一題「${mode === 'price' ? '黃金估價師' : '聖誕上班族快問快答'}」（目前共 ${state.appraiser.rounds.length} 題）！`, 'info');
      broadcast();
      return { ok: true, total: state.appraiser.rounds.length };
    }
    case 'removeExtraAppraiser': {
      if (state.stage === 'appraiser' && state.appraiser.rounds.length > state.appraiser.currentIdx + 1) {
        pushHistory();
        state.appraiser.rounds.pop();
        addLog(`➖ 主持人調整節奏：黃金估價師／快問快答調整為共 ${state.appraiser.rounds.length} 題！`, 'info');
        broadcast();
      }
      return { ok: true, total: state.appraiser.rounds.length };
    }
    case 'revealAppraiser': {
      const app = state.appraiser;
      if (app.revealed) return { ok: true };
      pushHistory();
      resetScoreDeltas();
      const rd = app.rounds[app.currentIdx];
      app.revealed = true;
      clearTimer();

      if (rd?.mode === 'price') {
        const item = APPRAISER_ITEMS.find((x) => x.id === rd.itemId);
        if (item) {
          const ranked = Object.entries(app.priceGuesses || {})
            .map(([pid, guess]) => {
              const p = getPlayer(pid);
              return {
                pid,
                name: p ? p.name : '',
                avatarType: p ? p.avatarType : 'emoji',
                avatarData: p ? p.avatarData : '🎅',
                guess: Number(guess),
                diff: Math.abs(Number(guess) - item.price)
              };
            })
            .sort((a, b) => a.diff - b.diff || a.guess - b.guess);
          const bonuses = [200, 150, 100];
          app.priceTop3 = ranked.slice(0, 3).map((r, i) => {
            const pts = r.diff === 0 ? 300 : bonuses[i];
            addScore(r.pid, pts, r.diff === 0 ? '精準命中原價！' : `估價第 ${i + 1} 準`);
            return { ...r, bonus: pts };
          });
          recomputeRanks();
          addLog(`💰 黃金估價師「${item.name}」官方價 NT$${item.price}！最準：${app.priceTop3[0]?.name || '無'}`, 'lock');
        }
      } else if (rd?.mode === 'quiz') {
        const q = QUIZ_BANK.find((x) => x.id === rd.itemId);
        const ans = q ? decodeQuizAnswer(q.code) : -1;
        const okIds = [];
        let fastId = null;
        let fastMs = Infinity;
        Object.entries(app.quizAnswers || {}).forEach(([pid, rec]) => {
          if (rec.choice === ans) {
            okIds.push(pid);
            const p = getPlayer(pid);
            if (p && !p.isOffsite) {
              p.quizTotalMs = (p.quizTotalMs || 0) + (rec.ms || 0);
              p.quizCorrectCount = (p.quizCorrectCount || 0) + 1;
            }
            addScore(pid, 100, '答對快問快答');
            if (rec.ms < fastMs) {
              fastMs = rec.ms;
              fastId = pid;
            }
          }
        });
        app.manualCorrectIds = okIds;
        app.fastestId = fastId;
        if (fastId) {
          addScore(fastId, 20, '全場最快答對');
        }
        recomputeRanks();
        addLog(`⚡ 快問快答揭曉！共 ${okIds.length} 人答對 +100${fastId ? `，最快神手【${getPlayer(fastId)?.name}】再 +20！` : '！'}`, 'lock');
      }
      broadcast({ type: 'quiz_reveal' });
      return { ok: true };
    }
    case 'toggleAppraiserCorrect': {
      const id = body.playerId;
      const app = state.appraiser;
      const rd = app.rounds[app.currentIdx];
      if (!id || rd?.mode !== 'quiz') return { ok: true };
      pushHistory();
      resetScoreDeltas();
      const p = getPlayer(id);
      if (app.manualCorrectIds.includes(id)) {
        app.manualCorrectIds = app.manualCorrectIds.filter((x) => x !== id);
        if (p) {
          addScore(id, -100, '手動取消答對');
          p.quizCorrectCount = Math.max(0, (p.quizCorrectCount || 0) - 1);
        }
      } else {
        app.manualCorrectIds.push(id);
        if (p) {
          addScore(id, 100, '手動判對');
          p.quizCorrectCount = (p.quizCorrectCount || 0) + 1;
        }
      }
      recomputeRanks();
      broadcast();
      return { ok: true };
    }
    case 'nextAppraiser': {
      pushHistory();
      if (state.appraiser.currentIdx + 1 < state.appraiser.rounds.length) {
        state.appraiser.currentIdx += 1;
        state.appraiser.revealed = false;
        state.appraiser.startedAt = Date.now();
        state.appraiser.priceGuesses = {};
        state.appraiser.quizAnswers = {};
        state.appraiser.manualCorrectIds = [];
        state.appraiser.priceTop3 = [];
        state.appraiser.fastestId = null;
        setTimer(18000);
        broadcast();
        scheduleAutoBots();
      } else {
        if (getOnsite().length >= 2) startDrawingPhase();
        else startFatePhase();
      }
      return { ok: true };
    }

    // ---------- Phase 04: Soul Painter ----------
    case 'rerollDrawingPrompt': {
      if (state.stage === 'drawing' && state.drawing.subPhase === 'draw') {
        pushHistory();
        const dr = state.drawing;
        const [nextPrompt] = pickUnusedDrawingPrompts(1);
        dr.prompt = nextPrompt || dr.prompt || '聖誕老人滑倒禮物飛滿天';
        dr.submissions = {};
        dr.galleryOrder = [];
        dr.votes = {};
        dr.results = null;
        const drawMs = (dr.round || 1) >= 2 ? 90000 : 80000;
        setTimer(drawMs);
        addLog(`🎲 主持人更換畫題！第 ${dr.round}/${dr.totalRounds || 4} 回合新題目：「${dr.prompt}」（重新計時 ${Math.round(drawMs / 1000)} 秒）！`, 'swap');
        broadcast({ type: 'drawing_step', subPhase: 'draw', round: dr.round, rerolled: true });
        scheduleAutoBots();
      }
      return { ok: true, prompt: state.drawing.prompt };
    }
    case 'startDrawingVote':
    case 'startSpeedVote': {
      pushHistory();
      startDrawingVotePhase();
      return { ok: true };
    }
    case 'finalizeDrawingVotes':
    case 'finalizeSpeedVotes': {
      finalizeDrawingVotesInternal();
      return { ok: true };
    }
    case 'nextDrawingRound': {
      nextDrawingRoundInternal();
      return { ok: true };
    }
    case 'addExtraDrawingRound': {
      if (state.stage === 'drawing') {
        pushHistory();
        state.drawing.totalRounds = (state.drawing.totalRounds || 4) + 1;
        addLog(`➕ 主持人加碼！《靈魂畫師大賽》延長至共 ${state.drawing.totalRounds} 回合！`, 'info');
        broadcast();
      }
      return { ok: true, totalRounds: state.drawing.totalRounds };
    }
    case 'removeExtraDrawingRound': {
      if (state.stage === 'drawing') {
        const cur = state.drawing.round || 1;
        const tot = state.drawing.totalRounds || 4;
        if (tot > cur) {
          pushHistory();
          state.drawing.totalRounds = tot - 1;
          addLog(`➖ 主持人調整節奏：《靈魂畫師大賽》調整為共 ${state.drawing.totalRounds} 回合！`, 'info');
          broadcast();
        }
      }
      return { ok: true, totalRounds: state.drawing.totalRounds };
    }

    // ---------- Phase 05: Fate Cards × Point-Chaos Wheel × Curse Settle ----------
    case 'startFateWheel': {
      pushHistory();
      clearTimer();
      state.fate.subPhase = 'wheel';
      if (!state.fate.wheelState) {
        state.fate.wheelState = { phase: 'ready', sliceIdx: -1, slice: null, applied: false, resultText: '', affected: [] };
      }
      const totW = state.fate.wheelTotalRounds || 3;
      addLog(`🎡 進入《積分逆轉命運轉盤》（共 ${totW} 局，最後翻盤機會）！`, 'swap');
      broadcast({ type: 'fate_subphase', subPhase: 'wheel' });
      return { ok: true };
    }
    case 'addExtraFateWheel': {
      const curTot = state.fate.wheelTotalRounds || 3;
      if (curTot < CHAOS_WHEEL_SLICES.length) {
        pushHistory();
        state.fate.wheelTotalRounds = curTot + 1;
        addLog(`➕ 主持人加碼！《積分逆轉命運轉盤》延長至共 ${state.fate.wheelTotalRounds} 局！`, 'swap');
        broadcast();
      }
      return { ok: true, wheelTotalRounds: state.fate.wheelTotalRounds };
    }
    case 'spinFateWheel': {
      state.fate.subPhase = 'wheel';
      const used = state.fate.usedWheelKeys || [];
      let indices = CHAOS_WHEEL_SLICES.map((_, i) => i).filter((i) => !used.includes(CHAOS_WHEEL_SLICES[i].key));
      if (!indices.length) indices = CHAOS_WHEEL_SLICES.map((_, i) => i);
      const sliceIdx = indices[Math.floor(Math.random() * indices.length)];
      const slice = CHAOS_WHEEL_SLICES[sliceIdx];
      state.fate.usedWheelKeys = [...used, slice.key];
      state.fate.wheelState = {
        phase: 'spinning',
        sliceIdx,
        slice,
        applied: false,
        resultText: '',
        affected: []
      };
      broadcast({ type: 'fate_wheel_spin', sliceIdx });
      if (body.instant) {
        applyFateWheelEffect();
      }
      return { ok: true, sliceIdx, slice };
    }
    case 'applyFateWheel': {
      applyFateWheelEffect();
      return { ok: true };
    }
    case 'settleCursesAndRank': {
      if (state.fate.cursesSettled) {
        state.fate.subPhase = 'settle';
        broadcast();
        return { ok: true };
      }
      pushHistory();
      resetScoreDeltas();
      clearTimer();

      const counts = {};
      Object.values(state.curse.contracts || {}).forEach((tid) => {
        counts[tid] = (counts[tid] || 0) + 1;
      });
      let maxC = 0;
      let enemyId = null;
      Object.entries(counts).forEach(([tid, c]) => {
        const p = getPlayer(tid);
        if (p && !p.isOffsite) {
          p.cursedCount = c;
          const penalty = p.hasShield ? Math.round((c * 30) / 2) : c * 30;
          addScore(tid, -penalty, p.hasShield ? `詛咒結算（護身符減半 x${c}）` : `被秘密詛咒 x${c}`);
        }
        if (c > maxC) {
          maxC = c;
          enemyId = tid;
        }
      });

      state.curse.unveiled = true;
      state.curse.publicEnemyId = enemyId;
      state.fate.cursesSettled = true;
      state.fate.subPhase = 'settle';

      const onsite = [...getOnsite()].sort(compareOnsiteRank);
      onsite.forEach((p, idx) => { p.rank = idx + 1; });
      const offsite = getOffsite();
      offsite.forEach((p, idx) => { p.rank = onsite.length + idx + 1; });
      state.players = [...onsite, ...offsite];

      state.fate.tieBreaker = detectTieBreaker(onsite);

      const enemyName = getPlayer(enemyId)?.name || '無';
      addLog(`🕯️ 秘密詛咒總清算！全場公敵：【${enemyName}】（被密告 ${maxC} 次）！${state.fate.tieBreaker ? '⚠️ 偵測到同分，請啟動生死抽籤！' : `前 ${getEffectiveTopK()} 名選禮順位鎖定！`}`, 'rebound');
      broadcast({ type: 'curse_settled' });
      return { ok: true };
    }
    case 'resolveTieBreaker': {
      if (state.fate.tieBreaker && !state.fate.tieBreaker.resolved) {
        pushHistory();
        resolveTieBreakerInternal();
        broadcast({ type: 'tie_resolved' });
      }
      return { ok: true };
    }

    // ---------- Phase 06: Top-K Pick + Remaining Zero-Self-Gift ----------
    case 'top5PickGift': {
      return performTop5Pick(state.top5Pick.currentPickerId, body.giftId);
    }
    case 'top5Reroll': {
      return performTop5Reroll(null);
    }
    case 'assignRemainingRandom': {
      assignRemainingRandomGifts();
      return { ok: true };
    }

    // ---------- Phase 07: Unbox & Report ----------
    case 'revealGiftDonors': {
      pushHistory();
      state.giftsRevealed = true;
      addLog('✨ 神秘送禮人全體揭曉！大家快去抱回貼著對應名字的禮物吧！', 'lock');
      broadcast({ type: 'donors_revealed' });
      return { ok: true };
    }
    case 'logGiftName':
    case 'unboxGift': {
      const g = body.giftId
        ? state.gifts.find((x) => x.id === body.giftId)
        : getGiftOf(body.playerId);
      if (!g) return { ok: false, error: '找不到禮物' };
      pushHistory();
      g.name = String(body.name || '').trim().slice(0, 40);
      g.opened = true;
      const owner = g.ownerId ? getPlayer(g.ownerId) : null;
      addLog(`🎁 【${owner ? owner.name : '#' + pad2(g.num)}】開箱 #${pad2(g.num)}，獲得「${g.name || '神秘好禮'}」！`, 'info');
      broadcast({ type: 'unbox' });
      return { ok: true };
    }
    default:
      return { ok: false, error: `Unknown host action: ${action}` };
  }
}

// ---------- Player Action Handler ----------
function handlePlayerAction(b) {
  const action = b.action;
  const playerId = b.playerId;
  const pl = playerId ? getPlayer(playerId) : null;
  if (!pl) return { ok: false, error: '找不到玩家，請重新加入' };

  switch (action) {
    case 'update_avatar': {
      const av = validateAvatar(b.avatarType, b.avatarData);
      if (!av.ok) return av;
      pl.avatarType = av.avatarType;
      pl.avatarData = av.avatarData;
      broadcast();
      return { ok: true, avatarType: pl.avatarType, avatarData: pl.avatarData };
    }
    case 'set_gift_hint': {
      if (b.weight !== undefined) pl.giftWeight = String(b.weight || '').trim().slice(0, 16);
      if (b.scene !== undefined) pl.giftScene = String(b.scene || '').trim().slice(0, 16);
      if (b.hint !== undefined) pl.giftHint = String(b.hint || '').trim().slice(0, 18);
      syncGifts();
      broadcast();
      return { ok: true, weight: pl.giftWeight, scene: pl.giftScene, hint: pl.giftHint };
    }
    case 'curse': {
      if (state.stage === 'curse' && !pl.isOffsite && b.targetId && b.targetId !== playerId) {
        state.curse.contracts[playerId] = b.targetId;
        broadcast();
        scheduleAutoBots();
      }
      return { ok: true };
    }
    case 'minority': {
      if (state.stage === 'trial_minority' && !pl.isOffsite && !state.minority.revealed && (b.side === 'A' || b.side === 'B')) {
        state.minority.votes[playerId] = b.side;
        broadcast();
        scheduleAutoBots();
      }
      return { ok: true };
    }
    case 'appraise': {
      const val = Number(b.price);
      if (state.stage === 'appraiser' && !pl.isOffsite && !state.appraiser.revealed && !Number.isNaN(val) && val >= 0) {
        state.appraiser.priceGuesses[playerId] = Math.round(val);
        broadcast();
        scheduleAutoBots();
      }
      return { ok: true };
    }
    case 'answer': {
      const ch = Number(b.choice);
      if (![0, 1, 2, 3].includes(ch)) return { ok: false, error: '選項無效' };
      if (state.stage === 'appraiser' && !pl.isOffsite && !state.appraiser.revealed) {
        const prev = state.appraiser.quizAnswers[playerId];
        if (!prev || prev.choice !== ch) {
          state.appraiser.quizAnswers[playerId] = {
            choice: ch,
            ms: Math.max(0, Date.now() - (state.appraiser.startedAt || Date.now()))
          };
          broadcast();
          scheduleAutoBots();
        }
      }
      return { ok: true };
    }
    case 'draw_submit': {
      const img = String(b.image || b.imageData || '');
      if (!img || img.length > 180000) return { ok: false, error: '畫作資料異常或過大' };
      const dr = state.drawing;
      if (state.stage !== 'drawing' || pl.isOffsite || dr.subPhase !== 'draw') return { ok: true };
      dr.submissions[playerId] = { image: img, ts: Date.now() };
      broadcast();
      scheduleAutoBots();
      return { ok: true };
    }
    case 'vote_drawing':
    case 'vote_speed_draw': {
      const dr = state.drawing;
      if (state.stage !== 'drawing' || pl.isOffsite || dr.subPhase !== 'vote') return { ok: true };
      const rawBest = b.bestArtId ? String(b.bestArtId) : null;
      const rawFunny = b.funniestId ? String(b.funniestId) : null;
      if (rawBest === playerId || rawFunny === playerId) {
        return { ok: false, error: '不能投給自己的作品喔！' };
      }
      const order = dr.galleryOrder || [];
      const bestArtId = rawBest && order.includes(rawBest) ? rawBest : null;
      const funniestId = rawFunny && order.includes(rawFunny) ? rawFunny : null;
      if (!bestArtId && !funniestId) {
        return { ok: false, error: '請選擇其他人的作品投票！' };
      }
      dr.votes[playerId] = { bestArtId, funniestId };
      broadcast();
      scheduleAutoBots();
      return { ok: true };
    }
    case 'flip_fate_card': {
      if (state.stage === 'fate' && !pl.isOffsite && state.fate.subPhase === 'cards' && !state.fate.flips[playerId]) {
        resetScoreDeltas();
        const card = FATE_CARD_POOL[Math.floor(Math.random() * FATE_CARD_POOL.length)];
        state.fate.flips[playerId] = { cardIdx: Number(b.cardIdx) || 0, card, ts: Date.now() };
        addScore(playerId, card.delta, card.title);
        if (card.shield) pl.hasShield = true;
        pl.fateCardTitle = card.title;
        recomputeRanks();
        broadcast({ type: 'fate_flipped', playerId, card });
        scheduleAutoBots();
      }
      return { ok: true, flip: state.fate.flips[playerId] || null };
    }
    case 'pick_top5_gift': {
      return performTop5Pick(playerId, b.giftId);
    }
    case 'reroll_top5_candidates': {
      return performTop5Reroll(playerId);
    }
    default:
      return { ok: false, error: `Unknown player action: ${action}` };
  }
}

// ---------- HTTP Server & Static File Serving ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function sendFile(res, filePath, cacheControl = 'no-cache') {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl
    });
    res.end(data);
  });
}

function safePublicPath(relPath) {
  const clean = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const full = path.join(PUBLIC_DIR, clean);
  if (!full.startsWith(PUBLIC_DIR)) return null;
  return full;
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(JSON.stringify(obj));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', (c) => {
      b += c;
      if (b.length > 2_500_000) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

loadPersistedState();
syncGifts();

process.on('SIGINT', () => { flushPersistSync(); process.exit(0); });
process.on('SIGTERM', () => { flushPersistSync(); process.exit(0); });

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = u.pathname;

  if (req.method === 'GET' && p === '/api/events') {
    const role = u.searchParams.get('role') || 'player';
    const playerId = u.searchParams.get('playerId') || '';

    // Close any stale SSE socket for the same playerId so reloads never exhaust Chrome's 6-connection HTTP/1.1 limit
    if (playerId) {
      for (const old of [...sseClients]) {
        if (old.playerId === playerId) {
          sseClients.delete(old);
          try { old.res.end(); } catch (_) {}
        }
      }
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });
    const client = { res, role, playerId };
    sseClients.add(client);
    try {
      res.write('retry: 2000\n\n');
      res.write(`event: state\ndata: ${JSON.stringify(buildClientState(role, playerId))}\n\n`);
    } catch (_) {
      sseClients.delete(client);
      return;
    }
    const hb = setInterval(() => {
      try {
        if (res.writableEnded || res.destroyed) {
          clearInterval(hb);
          sseClients.delete(client);
          return;
        }
        res.write(': hb\n\n');
      } catch (_) {
        clearInterval(hb);
        sseClients.delete(client);
      }
    }, 20000);
    req.on('close', () => { clearInterval(hb); sseClients.delete(client); });
    return;
  }

  if (req.method === 'GET' && p === '/api/info') {
    const ips = getLanIps();
    return sendJson(res, 200, {
      port: PORT,
      roomCode: state.roomCode,
      ips,
      defaultIp: ips[0]?.address || 'localhost',
      title: state.title
    });
  }

  if (req.method === 'GET' && p === '/api/state') {
    return sendJson(res, 200, buildClientState(u.searchParams.get('role') || 'host', u.searchParams.get('playerId') || ''));
  }

  if (req.method === 'POST') {
    try {
      const b = await readJson(req);

      if (p === '/api/player/join') {
        // Impersonation mode for /demo (does not create duplicate players!)
        if (b.impersonateId) {
          const target = getPlayer(b.impersonateId);
          if (!target) return sendJson(res, 404, { ok: false, error: '找不到指定的玩家視角' });
          return sendJson(res, 200, { ok: true, playerId: target.id, roomCode: state.roomCode, impersonated: true });
        }

        const code = String(b.code || '').trim().toUpperCase();
        if (code !== state.roomCode) {
          return sendJson(res, 400, { ok: false, error: `房間碼錯誤（目前為 ${state.roomCode}）` });
        }
        const name = String(b.name || '').trim().slice(0, 14);
        if (!name) return sendJson(res, 400, { ok: false, error: '請輸入暱稱' });

        // Validate uploaded avatar if provided
        let parsedAvatar = null;
        if (b.avatarType !== undefined || b.avatarData !== undefined) {
          const av = validateAvatar(b.avatarType, b.avatarData);
          if (!av.ok) return sendJson(res, 400, av);
          parsedAvatar = av;
        }

        const lowerName = name.toLowerCase();
        let pl = b.playerId ? getPlayer(b.playerId) : null;
        if (!pl) {
          pl = state.players.find((x) => !x.isOffsite && String(x.name || '').trim().toLowerCase() === lowerName) || null;
        }

        // 1. Existing player reconnect (onsite works in ALL stages; if existing by playerId happened to be offsite, auto-convert if allowed)
        if (pl) {
          let convertedFromOffsite = false;
          if (pl.isOffsite) {
            if (!isLateJoinAllowed()) {
              return sendJson(res, 400, { ok: false, error: '禮物分配已鎖定，請洽主持人現場協助安排！' });
            }
            pl.isOffsite = false;
            convertedFromOffsite = true;
            if (state.stage !== 'lobby') pl.joinedMidGame = true;
            state.players = state.players.filter((x) => x.id !== pl.id);
            const firstOffIdx = state.players.findIndex((x) => x.isOffsite);
            if (firstOffIdx >= 0) state.players.splice(firstOffIdx, 0, pl);
            else state.players.push(pl);
          }
          pl.name = name;
          if (parsedAvatar) {
            pl.avatarType = parsedAvatar.avatarType;
            pl.avatarData = parsedAvatar.avatarData;
          } else if (convertedFromOffsite && pl.avatarType === 'emoji' && pl.avatarData === '🛰️') {
            pl.avatarData = '🎅';
          }
          const w = b.weight !== undefined ? String(b.weight || '').trim().slice(0, 16) : '';
          const sc = b.scene !== undefined ? String(b.scene || '').trim().slice(0, 16) : '';
          const hi = b.hint !== undefined ? String(b.hint || '').trim().slice(0, 18) : '';
          if (w) pl.giftWeight = w;
          if (sc) pl.giftScene = sc;
          if (hi) pl.giftHint = hi;
          syncGifts();
          if (convertedFromOffsite) {
            if (state.stage !== 'top5_pick') recomputeRanks();
            addLog(`🙋 原駐點同仁【${pl.name}】親自到場連線！已自動轉為現場玩家並保留專屬密號！`, 'info');
            broadcast({ type: 'player_join', playerId: pl.id, name: pl.name, lateJoin: state.stage !== 'lobby', convertedFromOffsite: true });
            return sendJson(res, 200, { ok: true, playerId: pl.id, roomCode: state.roomCode, convertedFromOffsite: true });
          }
          broadcast({ type: 'player_join', playerId: pl.id, name: pl.name });
          return sendJson(res, 200, { ok: true, playerId: pl.id, roomCode: state.roomCode, reconnected: true });
        }

        // 2. Smart Offsite -> Onsite Auto-Convert (case-insensitive trimmed name match)
        const matchingOffsite = state.players.find(
          (x) => x.isOffsite && String(x.name || '').trim().toLowerCase() === lowerName
        );
        if (matchingOffsite) {
          if (!isLateJoinAllowed()) {
            return sendJson(res, 400, { ok: false, error: '禮物分配已鎖定，請洽主持人現場協助安排！' });
          }
          matchingOffsite.isOffsite = false;
          if (state.stage !== 'lobby') matchingOffsite.joinedMidGame = true;
          if (parsedAvatar) {
            matchingOffsite.avatarType = parsedAvatar.avatarType;
            matchingOffsite.avatarData = parsedAvatar.avatarData;
          } else if (matchingOffsite.avatarType === 'emoji' && matchingOffsite.avatarData === '🛰️') {
            matchingOffsite.avatarData = '🎅';
          }
          const w = b.weight !== undefined ? String(b.weight || '').trim().slice(0, 16) : '';
          const sc = b.scene !== undefined ? String(b.scene || '').trim().slice(0, 16) : '';
          const hi = b.hint !== undefined ? String(b.hint || '').trim().slice(0, 18) : '';
          if (w) matchingOffsite.giftWeight = w;
          if (sc) matchingOffsite.giftScene = sc;
          if (hi) matchingOffsite.giftHint = hi;

          // Move converted player into onsite group
          state.players = state.players.filter((x) => x.id !== matchingOffsite.id);
          const firstOffIdx = state.players.findIndex((x) => x.isOffsite);
          if (firstOffIdx >= 0) state.players.splice(firstOffIdx, 0, matchingOffsite);
          else state.players.push(matchingOffsite);

          syncGifts();
          if (state.stage !== 'top5_pick') recomputeRanks();
          else {
            matchingOffsite.rank = getOnsite().length;
            getOffsite().forEach((o, i) => { o.rank = getOnsite().length + i + 1; });
          }
          addLog(`🙋 原駐點同仁【${matchingOffsite.name}】親自到場連線！已自動轉為現場玩家並保留專屬密號！`, 'info');
          broadcast({ type: 'player_join', playerId: matchingOffsite.id, name: matchingOffsite.name, lateJoin: state.stage !== 'lobby', convertedFromOffsite: true });
          return sendJson(res, 200, { ok: true, playerId: matchingOffsite.id, roomCode: state.roomCode, convertedFromOffsite: true });
        }

        // 3. Brand-new player (Lobby or Mid-Game Latecomer)
        if (!isLateJoinAllowed()) {
          return sendJson(res, 400, { ok: false, error: '禮物分配已鎖定，請洽主持人現場協助安排！' });
        }

        const isMidGame = state.stage !== 'lobby';
        pl = makePlayerObj({
          id: b.playerId || uid('on'),
          name,
          avatarType: parsedAvatar ? parsedAvatar.avatarType : 'emoji',
          avatarData: parsedAvatar ? parsedAvatar.avatarData : '🎅',
          isBot: false,
          isOffsite: false,
          joinedMidGame: isMidGame,
          giftWeight: String(b.weight || '').trim().slice(0, 16),
          giftScene: String(b.scene || '').trim().slice(0, 16),
          giftHint: String(b.hint || '').trim().slice(0, 18),
          rank: getOnsite().length + 1
        });
        pl.score = 0;

        // Insert onsite before offsite players for tidy ordering
        const firstOffIdx = state.players.findIndex((x) => x.isOffsite);
        if (firstOffIdx >= 0) state.players.splice(firstOffIdx, 0, pl);
        else state.players.push(pl);

        syncGifts();
        if (state.stage !== 'top5_pick') {
          recomputeRanks();
        } else {
          pl.rank = getOnsite().length;
          getOffsite().forEach((o, i) => { o.rank = getOnsite().length + i + 1; });
        }

        if (isMidGame) {
          addLog(`🛡️ 新成員【${name}】中途連線加入！已自動配發專屬禮物密號，積分從 0 起算！`, 'info');
        } else {
          addLog(`📱 【${name}】加入聖誕派對大廳！`, 'info');
        }
        broadcast({ type: 'player_join', playerId: pl.id, name: pl.name, lateJoin: isMidGame });
        return sendJson(res, 200, { ok: true, playerId: pl.id, roomCode: state.roomCode, lateJoin: isMidGame });
      }

      if (p === '/api/player/action') {
        const r = handlePlayerAction(b);
        return sendJson(res, r.ok ? 200 : 400, r);
      }

      // Legacy / individual player endpoints mapped cleanly to handlePlayerAction
      if (p === '/api/player/hint') return sendJson(res, 200, handlePlayerAction({ ...b, action: 'set_gift_hint' }));
      if (p === '/api/player/curse') return sendJson(res, 200, handlePlayerAction({ ...b, action: 'curse' }));
      if (p === '/api/player/minority') return sendJson(res, 200, handlePlayerAction({ ...b, action: 'minority' }));
      if (p === '/api/player/appraise') return sendJson(res, 200, handlePlayerAction({ ...b, action: 'appraise' }));
      if (p === '/api/player/answer') return sendJson(res, 200, handlePlayerAction({ ...b, action: 'answer' }));
      if (p === '/api/player/draw') return sendJson(res, 200, handlePlayerAction({ ...b, action: 'draw_submit' }));
      if (p === '/api/player/voteDrawing' || p === '/api/player/voteSpeed') {
        const r = handlePlayerAction({ ...b, action: 'vote_drawing' });
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (p === '/api/player/fate') return sendJson(res, 200, handlePlayerAction({ ...b, action: 'flip_fate_card' }));
      if (p === '/api/player/pickTop5') return sendJson(res, 200, handlePlayerAction({ ...b, action: 'pick_top5_gift' }));
      if (p === '/api/player/rerollTop5') return sendJson(res, 200, handlePlayerAction({ ...b, action: 'reroll_top5_candidates' }));

      if (p === '/api/host/action') {
        const r = handleHostAction(b);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message });
    }
  }

  if (req.method === 'GET') {
    if (p === '/' || p === '/index') return sendFile(res, path.join(PUBLIC_DIR, 'landing.html'));
    if (p === '/host') return sendFile(res, path.join(PUBLIC_DIR, 'host.html'));
    if (p === '/demo') return sendFile(res, path.join(PUBLIC_DIR, 'demo.html'));
    if (p === '/play' || p.startsWith('/play/')) return sendFile(res, path.join(PUBLIC_DIR, 'play.html'));
    if (p === '/offline') return sendFile(res, path.join(ROOT, 'index.html'));
    if (p === '/styles.css') return sendFile(res, path.join(ROOT, 'styles.css'));
    if (p === '/app.js') return sendFile(res, path.join(ROOT, 'app.js'));
    if (p === '/quiz_bank.js') return sendFile(res, path.join(ROOT, 'quiz_bank.js'));

    // Serve /assets/* with 1h cache
    if (p.startsWith('/assets/')) {
      const full = safePublicPath(p.slice(1));
      if (full) return sendFile(res, full, 'public, max-age=3600');
    }
    // Serve /public/* (with 1h cache for /public/assets/*)
    if (p.startsWith('/public/')) {
      const rel = p.replace(/^\/public\//, '');
      const full = safePublicPath(rel);
      if (full) {
        const cc = rel.startsWith('assets/') ? 'public, max-age=3600' : 'no-cache';
        return sendFile(res, full, cc);
      }
    }
    // Serve root-level static assets from PUBLIC_DIR (/theme.css, /sfx.js, /fx.js, /qrcode.js, /host.js, /play.js)
    const ROOT_PUBLIC_FILES = new Set(['/theme.css', '/sfx.js', '/fx.js', '/qrcode.js', '/host.js', '/play.js']);
    if (ROOT_PUBLIC_FILES.has(p)) {
      return sendFile(res, path.join(PUBLIC_DIR, p.slice(1)), 'no-cache');
    }
  }

  res.writeHead(404);
  res.end('Not Found');
});

server.listen(PORT, '0.0.0.0', () => {
  const bestIp = getLanIps()[0]?.address || 'localhost';
  console.log(`🎄 昕恩科技 115年度 聖誕交換禮物派對 啟動完成：http://localhost:${PORT}/host | 手機加入：http://${bestIp}:${PORT}/play/${state.roomCode}`);
});
