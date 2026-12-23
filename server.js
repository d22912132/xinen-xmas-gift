'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const STATE_FILE = path.join(ROOT, '.room_state.json');
const PORT = parseInt(process.env.PORT || '3000', 10);
const MAX_SEALED = 4;

// Load shared quiz bank + DEVIL'S EVE game data
global.window = {};
require(path.join(ROOT, 'quiz_bank.js'));
const QUIZ_BANK = global.window.DEVILS_QUIZ_BANK || [];
const decodeQuizAnswer = global.window.decodeQuizAnswer;
const { MINORITY_QUESTIONS, APPRAISER_ITEMS, DRAWING_PROMPTS, FATE_CARD_POOL } = require(path.join(ROOT, 'game_data.js'));

const WHEEL_SLICES = [
  { key: 'all_right', label: '🌪️ 全體順時針右移', color: '#e11d48' },
  { key: 'odd_even', label: '🔀 單雙數大對調', color: '#2563eb' },
  { key: 'triple', label: '🎯 天選三人順時針轉', color: '#d97706' },
  { key: 'duo', label: '⚡ 天意雙人互換', color: '#7c3aed' },
  { key: 'offsite_raid', label: '🛰️ 外點幽靈亂入', color: '#0284c7' },
  { key: 'seal', label: '🔒 天選永久封印', color: '#059669' }
];

const REBOUND_SLICES = [
  { key: 'scapegoat', label: '💥 天意替死鬼', color: '#e11d48' },
  { key: 'blackhole', label: '🌪️ 三人命運黑洞', color: '#7c3aed' },
  { key: 'rps', label: '✊ 現場猜拳抓交替', color: '#d97706' }
];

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

function sattoloDerange(arr) {
  const a = [...arr];
  if (a.length < 2) return a;
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function getLanIps() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(ifaces)) {
    for (const info of ifaces[name] || []) {
      if (info.family === 'IPv4' && !info.internal) ips.push({ name, address: info.address });
    }
  }
  ips.sort((a, b) => {
    const sc = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3);
    return sc(a.address) - sc(b.address);
  });
  return ips;
}

function createFreshState(roomCode = genRoomCode()) {
  return {
    roomCode,
    title: '昕恩科技 115年度 聖誕交換禮物活動',
    durationPreset: '45min', // '30min' | '45min' (45min includes 2-round Soul Drawing!)
    autoBotEnabled: false,
    giftsRevealed: false,
    lobbyNumPool: shuffle(Array.from({ length: 19 }, (_, i) => i + 1)),
    stage: 'lobby', // lobby | curse | trial_minority | trial_number | appraiser | drawing | fate | assign | swap | unbox | report
    hideOffsiteGiftNum: true,
    players: [],
    gifts: [], // { id, num, donorId, donorName, name, donor, opened, ownerId }
    usedQuizIds: [],
    usedAppraiserIds: [],
    usedDrawingPrompts: [],
    // Phase 1: Secret Curse Contract
    curse: {
      contracts: {}, // { [fromPlayerId]: targetPlayerId }
      unveiled: false,
      publicEnemyId: null
    },
    // Phase 2A: Devil Trial 1 - Minority Rule
    minority: {
      questionIds: [],
      currentIdx: 0,
      votes: {}, // { [playerId]: 'A' | 'B' }
      revealed: false,
      winningSide: null,
      timerEndsAt: 0
    },
    // Phase 2B: Devil Trial 2 - Unique Number Gamble 1..10
    numberTrial: {
      currentRound: 1,
      totalRounds: 2,
      picks: {}, // { [playerId]: 1..10 }
      revealed: false,
      results: null, // { buckets: { [num]: playerNames[] }, winners: [...] }
      timerEndsAt: 0
    },
    // Phase 3: Gold Appraiser + Office ABCD Quiz
    appraiser: {
      rounds: [], // { mode: 'price'|'quiz', itemId }
      currentIdx: 0,
      revealed: false,
      startedAt: 0,
      timerEndsAt: 0,
      priceGuesses: {}, // { [playerId]: number }
      quizAnswers: {}, // { [playerId]: { choice, ms } }
      manualCorrectIds: [],
      priceTop3: []
    },
    // Phase 4: Soul Drawing Relay
    drawing: {
      active: false,
      roundNum: 1,
      targetRounds: 2,
      phase: 'play', // 'play' | 'showcase'
      chains: [], // { prompt, playerIds, currentStep, drawings: [{ playerId, imageData }], finalGuess, guesserId, awarded }
      showcaseIdx: 0
    },
    // Phase 5: Final Fate Flip + Curse Unveil
    fate: {
      flips: {}, // { [playerId]: { cardIdx, card } }
      cursesSettled: false
    },
    // Phase 6: Swap / Unbox
    swap: {
      roundDone: 0,
      activeModal: null, // null | 'wheel' | 'miniquiz' | 'rebound'
      wheelState: null,
      miniQuizState: null,
      reboundState: null,
      lastSwappedIds: [],
      lastSwapSummary: [],
      totalRebounds: 0
    },
    logs: []
  };
}

let state = createFreshState();
let historyStack = [];
const sseClients = new Set();

function loadPersistedState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      if (parsed && parsed.roomCode) state = Object.assign(createFreshState(parsed.roomCode), parsed);
    }
  } catch (_) {}
}

function persistState() {
  try { fs.writeFileSync(STATE_FILE, JSON.stringify(state), 'utf8'); } catch (_) {}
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

function syncGifts() {
  if (!Array.isArray(state.lobbyNumPool)) {
    state.lobbyNumPool = shuffle(Array.from({ length: 19 }, (_, i) => i + 1));
  }
  const validIds = new Set(state.players.map((p) => p.id));

  // Remove gifts whose donor left the room and return number to pool
  const kept = [];
  state.gifts.forEach((g) => {
    if (g.donorId && validIds.has(g.donorId)) {
      kept.push(g);
    } else if (g.num) {
      if (!state.lobbyNumPool.includes(g.num)) state.lobbyNumPool.push(g.num);
    }
  });
  state.gifts = kept;

  const usedNums = new Set(state.gifts.map((g) => g.num));
  state.lobbyNumPool = state.lobbyNumPool.filter((n) => !usedNums.has(n));

  // Ensure every player has a unique random secret gift code tied to their own named gift!
  state.players.forEach((p) => {
    let g = state.gifts.find((x) => x.donorId === p.id);
    if (!g) {
      let num;
      if (state.lobbyNumPool.length > 0) {
        num = state.lobbyNumPool.pop();
      } else {
        num = state.gifts.length + 1;
        while (usedNums.has(num)) num++;
      }
      usedNums.add(num);
      g = { id: uid('gift'), num, donorId: p.id, donorName: p.name, name: '', donor: p.name, opened: false, ownerId: null };
      state.gifts.push(g);
    } else {
      g.donorName = p.name;
      g.donor = p.name;
    }
  });

  state.gifts.sort((a, b) => a.num - b.num);
  state.gifts.forEach((g) => {
    if (g.ownerId && !validIds.has(g.ownerId)) g.ownerId = null;
  });
}

function getGiftOf(pid) { return state.gifts.find((g) => g.ownerId === pid) || null; }
function getPlayer(pid) { return state.players.find((p) => p.id === pid) || null; }
function getOnsite() { return state.players.filter((p) => !p.isOffsite); }

function applyPermutation(playerIds, newGiftIds) {
  const changes = [];
  const oldGifts = playerIds.map((pid) => getGiftOf(pid));
  oldGifts.forEach((g) => { if (g) g.ownerId = null; });
  playerIds.forEach((pid, idx) => {
    const g = state.gifts.find((x) => x.id === newGiftIds[idx]);
    const p = getPlayer(pid);
    if (g) g.ownerId = pid;
    if (p) p.swapCount = (p.swapCount || 0) + 1;
    changes.push({ playerId: pid, playerName: p ? p.name : '', oldNum: oldGifts[idx] ? oldGifts[idx].num : 0, newNum: g ? g.num : 0 });
  });
  state.swap.lastSwappedIds = [...playerIds];
  state.swap.lastSwapSummary = changes;
  return changes;
}

function rotateClockwise(playerIds) {
  if (playerIds.length < 2) return [];
  const oldIds = playerIds.map((id) => getGiftOf(id)?.id).filter(Boolean);
  if (oldIds.length !== playerIds.length) return [];
  return applyPermutation(playerIds, [oldIds[oldIds.length - 1], ...oldIds.slice(0, -1)]);
}

function derangeSwap(playerIds) {
  if (playerIds.length < 2) return [];
  const oldIds = playerIds.map((id) => getGiftOf(id)?.id).filter(Boolean);
  if (oldIds.length !== playerIds.length) return [];
  return applyPermutation(playerIds, sattoloDerange(oldIds));
}

function swapTwo(aId, bId) {
  const gA = getGiftOf(aId);
  const gB = getGiftOf(bId);
  if (!gA || !gB || aId === bId) return [];
  return applyPermutation([aId, bId], [gB.id, gA.id]);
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

function recomputeRanks() {
  const onsite = getOnsite();
  const sorted = [...onsite].sort((a, b) => b.score - a.score || (a.rank || 99) - (b.rank || 99));
  sorted.forEach((p, i) => (p.rank = i + 1));
}

// ---------- Sanitized Client State (Spoiler-Proof!) ----------
function buildClientState(role, playerId) {
  const isHost = role === 'host';
  const playersSafe = state.players.map((p) => {
    const c = { ...p };
    if (!isHost) delete c.selfGiftNum;
    return c;
  });

  // Minority public
  const minQ = state.minority.questionIds[state.minority.currentIdx]
    ? MINORITY_QUESTIONS.find((x) => x.id === state.minority.questionIds[state.minority.currentIdx])
    : null;
  const countA = Object.values(state.minority.votes).filter((v) => v === 'A').length;
  const countB = Object.values(state.minority.votes).filter((v) => v === 'B').length;
  const minorityPublic = {
    currentIdx: state.minority.currentIdx,
    total: state.minority.questionIds.length,
    question: minQ,
    votedIds: Object.keys(state.minority.votes),
    revealed: state.minority.revealed,
    countA: state.minority.revealed ? countA : 0,
    countB: state.minority.revealed ? countB : 0,
    winningSide: state.minority.revealed ? state.minority.winningSide : null,
    myVote: playerId ? state.minority.votes[playerId] || null : null,
    timerEndsAt: state.minority.timerEndsAt
  };

  // Number trial public
  const numberPublic = {
    currentRound: state.numberTrial.currentRound || 1,
    totalRounds: state.numberTrial.totalRounds || 2,
    pickedIds: Object.keys(state.numberTrial.picks),
    revealed: state.numberTrial.revealed,
    results: state.numberTrial.revealed ? state.numberTrial.results : null,
    myPick: playerId ? state.numberTrial.picks[playerId] || null : null,
    timerEndsAt: state.numberTrial.timerEndsAt
  };

  // Appraiser + Quiz public
  const appRound = state.appraiser.rounds[state.appraiser.currentIdx] || null;
  let appItem = null;
  if (appRound) {
    if (appRound.mode === 'price') {
      const it = APPRAISER_ITEMS.find((x) => x.id === appRound.itemId);
      if (it) {
        appItem = {
          mode: 'price',
          cat: it.cat,
          name: it.name,
          emoji: it.emoji,
          hint: it.hint,
          officialPrice: state.appraiser.revealed ? it.price : null,
          note: state.appraiser.revealed ? it.note : ''
        };
      }
    } else {
      const q = QUIZ_BANK.find((x) => x.id === appRound.itemId);
      if (q) {
        appItem = {
          mode: 'quiz',
          catLabel: q.catLabel,
          q: q.q,
          opts: q.opts,
          correctIdx: state.appraiser.revealed ? decodeQuizAnswer(q.code) : -1,
          explain: state.appraiser.revealed ? q.explain : ''
        };
      }
    }
  }
  const appraiserPublic = {
    currentIdx: state.appraiser.currentIdx,
    total: state.appraiser.rounds.length,
    item: appItem,
    revealed: state.appraiser.revealed,
    timerEndsAt: state.appraiser.timerEndsAt,
    submittedIds: appRound?.mode === 'price' ? Object.keys(state.appraiser.priceGuesses) : Object.keys(state.appraiser.quizAnswers),
    manualCorrectIds: state.appraiser.manualCorrectIds,
    priceTop3: state.appraiser.revealed ? state.appraiser.priceTop3 : [],
    myPriceGuess: playerId && state.appraiser.priceGuesses[playerId] !== undefined ? state.appraiser.priceGuesses[playerId] : null,
    myQuizChoice: playerId && state.appraiser.quizAnswers[playerId] ? state.appraiser.quizAnswers[playerId].choice : -1
  };

  // Drawing public (only send the player's current task on phones; full gallery on host showcase!)
  let myDrawingTask = null;
  if (state.stage === 'drawing' && state.drawing.phase === 'play' && playerId) {
    state.drawing.chains.forEach((ch, cIdx) => {
      const activePid = ch.playerIds[ch.currentStep];
      if (activePid === playerId) {
        const isFirst = ch.currentStep === 0;
        const isLast = ch.currentStep === ch.playerIds.length - 1;
        const prevDraw = ch.drawings.length > 0 ? ch.drawings[ch.drawings.length - 1].imageData : null;
        myDrawingTask = {
          chainIdx: cIdx,
          stepIdx: ch.currentStep,
          totalSteps: ch.playerIds.length,
          role: isLast && ch.playerIds.length >= 2 ? 'guess' : 'draw',
          prompt: isFirst ? ch.prompt : null,
          prevImage: isFirst ? null : prevDraw
        };
      }
    });
  }
  const drawingPublic = {
    active: state.drawing.active,
    roundNum: state.drawing.roundNum || 1,
    targetRounds: state.drawing.targetRounds || 2,
    phase: state.drawing.phase,
    showcaseIdx: state.drawing.showcaseIdx,
    chainSummaries: state.drawing.chains.map((ch, idx) => ({
      idx,
      done: ch.currentStep >= ch.playerIds.length,
      step: ch.currentStep,
      total: ch.playerIds.length,
      activePlayerName: getPlayer(ch.playerIds[ch.currentStep])?.name || '已完成',
      awarded: ch.awarded
    })),
    showcaseChain:
      state.drawing.phase === 'showcase' && state.drawing.chains[state.drawing.showcaseIdx]
        ? {
            ...state.drawing.chains[state.drawing.showcaseIdx],
            playerNames: state.drawing.chains[state.drawing.showcaseIdx].playerIds.map((id) => getPlayer(id)?.name || '')
          }
        : null,
    myTask: myDrawingTask
  };

  // Curse public (secret until unveiled!)
  const cursePublic = {
    signedIds: Object.keys(state.curse.contracts),
    myTargetId: playerId ? state.curse.contracts[playerId] || null : null,
    unveiled: state.curse.unveiled,
    publicEnemyId: state.curse.unveiled ? state.curse.publicEnemyId : null,
    revealList: state.curse.unveiled
      ? Object.entries(state.curse.contracts).map(([fromId, toId]) => ({
          fromName: getPlayer(fromId)?.name || '',
          toName: getPlayer(toId)?.name || ''
        }))
      : []
  };

  // Fate public
  const fatePublic = {
    flippedIds: Object.keys(state.fate.flips),
    myFlip: playerId ? state.fate.flips[playerId] || null : null,
    cursesSettled: state.fate.cursesSettled
  };

  // MiniQuiz public
  let miniPublic = null;
  if (state.swap.miniQuizState) {
    const mq = state.swap.miniQuizState;
    const qObj = QUIZ_BANK.find((x) => x.id === mq.questionId);
    miniPublic = {
      revealed: mq.revealed,
      timerEndsAt: mq.timerEndsAt,
      answeredIds: Object.keys(mq.answers || {}),
      manualCorrectIds: mq.manualCorrectIds || [],
      includeOffsite: mq.includeOffsite,
      pendingShieldPrompt: mq.pendingShieldPrompt || null,
      resultChanges: mq.resultChanges || null,
      resultNote: mq.resultNote || '',
      question: qObj
        ? { catLabel: qObj.catLabel, q: qObj.q, opts: qObj.opts, correctIdx: mq.revealed ? decodeQuizAnswer(qObj.code) : -1, explain: mq.revealed ? qObj.explain : '' }
        : null,
      myAnswer: playerId && mq.answers && mq.answers[playerId] ? mq.answers[playerId].choice : -1
    };
  }

  const myOwnGift = playerId ? state.gifts.find((g) => g.donorId === playerId) : null;
  const giftsSafe = state.gifts.map((g) => ({
    id: g.id,
    num: g.num,
    name: g.name,
    opened: g.opened,
    ownerId: g.ownerId,
    donorId: state.giftsRevealed ? g.donorId : null,
    donorName: state.giftsRevealed ? g.donorName : '',
    donor: state.giftsRevealed ? g.donorName : ''
  }));
  const showCollisions = state.stage === 'unbox' || state.stage === 'report';

  return {
    roomCode: state.roomCode,
    title: state.title,
    durationPreset: state.durationPreset,
    giftsRevealed: Boolean(state.giftsRevealed),
    stage: state.stage,
    hideOffsiteGiftNum: state.hideOffsiteGiftNum,
    undoCount: historyStack.length,
    mySecretGiftNum: myOwnGift ? myOwnGift.num : null,
    players: playersSafe,
    gifts: giftsSafe,
    selfCollisions: showCollisions ? getSelfGiftCollisions() : [],
    offsiteCollisions: showCollisions ? getSelfGiftCollisions().filter((c) => c.isOffsite) : [],
    curse: cursePublic,
    minority: minorityPublic,
    numberTrial: numberPublic,
    appraiser: appraiserPublic,
    drawing: drawingPublic,
    fate: fatePublic,
    swap: {
      roundDone: state.swap.roundDone,
      activeModal: state.swap.activeModal,
      wheelState: state.swap.wheelState,
      miniQuizState: miniPublic,
      reboundState: state.swap.reboundState,
      lastSwappedIds: state.swap.lastSwappedIds,
      lastSwapSummary: state.swap.lastSwapSummary,
      totalRebounds: state.swap.totalRebounds
    },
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
function startCursePhase() {
  state.players.forEach((p) => { p.score = 0; p.hasShield = false; p.cursedCount = 0; p.fateCardTitle = ''; });
  state.curse = { contracts: {}, unveiled: false, publicEnemyId: null };
  state.fate = { flips: {}, cursesSettled: false };
  state.stage = 'curse';
  addLog('🕯️ PHASE 01：開局秘密詛咒契約啟動！', 'rebound');
  broadcast({ type: 'phase_change' });
}

function startMinorityPhase() {
  const count = state.durationPreset === '30min' ? 3 : 4;
  const qs = shuffle(MINORITY_QUESTIONS).slice(0, count);
  state.minority = { questionIds: qs.map((q) => q.id), currentIdx: 0, votes: {}, revealed: false, winningSide: null, timerEndsAt: Date.now() + 20000 };
  state.stage = 'trial_minority';
  addLog(`⚖️ PHASE 02：惡魔試煉 I《少數決生存戰》（共 ${count} 題）開戰！`, 'info');
  broadcast({ type: 'phase_change' });
}

function startNumberPhase() {
  state.numberTrial = { currentRound: 1, totalRounds: 2, picks: {}, revealed: false, results: null, timerEndsAt: Date.now() + 25000 };
  state.stage = 'trial_number';
  addLog('💎 PHASE 02：惡魔試煉 II《1～10 獨佔數字心理戰》（共 2 局）開戰！', 'info');
  broadcast({ type: 'phase_change' });
}

function startAppraiserPhase() {
  const is45 = state.durationPreset === '45min';
  const priceCnt = is45 ? 4 : 3;
  const quizCnt = is45 ? 6 : 5;

  const availPrice = shuffle(APPRAISER_ITEMS.filter((x) => !state.usedAppraiserIds.includes(x.id)));
  const pricePicked = (availPrice.length >= priceCnt ? availPrice : shuffle(APPRAISER_ITEMS)).slice(0, priceCnt);
  state.usedAppraiserIds = [...new Set([...state.usedAppraiserIds, ...pricePicked.map((x) => x.id)])];

  const availOffice = shuffle(QUIZ_BANK.filter((q) => q.cat === 'office' && !state.usedQuizIds.includes(q.id)));
  const availOther = shuffle(QUIZ_BANK.filter((q) => q.cat !== 'office' && !state.usedQuizIds.includes(q.id)));
  const officeNeed = Math.ceil(quizCnt * 0.65);
  const otherNeed = quizCnt - officeNeed;
  const quizPicked = shuffle([
    ...(availOffice.length >= officeNeed ? availOffice : shuffle(QUIZ_BANK.filter((q) => q.cat === 'office'))).slice(0, officeNeed),
    ...(availOther.length >= otherNeed ? availOther : shuffle(QUIZ_BANK.filter((q) => q.cat !== 'office'))).slice(0, otherNeed)
  ]);
  state.usedQuizIds = [...new Set([...state.usedQuizIds, ...quizPicked.map((x) => x.id)])];

  // Interleave price & quiz rounds smoothly
  const rounds = [];
  let pi = 0, qi = 0;
  while (pi < pricePicked.length || qi < quizPicked.length) {
    if (pi < pricePicked.length) rounds.push({ mode: 'price', itemId: pricePicked[pi++].id });
    if (qi < quizPicked.length) rounds.push({ mode: 'quiz', itemId: quizPicked[qi++].id });
    if (qi < quizPicked.length && pi < pricePicked.length && (quizPicked.length - qi) > (pricePicked.length - pi)) {
      rounds.push({ mode: 'quiz', itemId: quizPicked[qi++].id });
    }
  }

  state.appraiser = {
    rounds,
    currentIdx: 0,
    revealed: false,
    startedAt: Date.now(),
    timerEndsAt: Date.now() + 18000,
    priceGuesses: {},
    quizAnswers: {},
    manualCorrectIds: [],
    priceTop3: []
  };
  state.stage = 'appraiser';
  addLog(`💰 PHASE 03：《黃金估價師 × 上班族快問快答》（共 ${rounds.length} 題）開戰！`, 'info');
  broadcast({ type: 'phase_change' });
}

function startDrawingPhase(roundNum = 1) {
  const allOnsite = getOnsite();
  const humans = allOnsite.filter((p) => !p.isBot);
  const bots = shuffle(allOnsite.filter((p) => p.isBot));
  const ordered = [...humans, ...bots];

  const chains = [];
  let availPrompts = shuffle(DRAWING_PROMPTS.filter((pr) => !state.usedDrawingPrompts.includes(pr)));
  if (availPrompts.length < 4) {
    state.usedDrawingPrompts = [];
    availPrompts = shuffle(DRAWING_PROMPTS);
  }

  const numChains = ordered.length >= 6 ? Math.min(4, Math.floor(ordered.length / 3)) : 1;
  const buckets = Array.from({ length: numChains }, () => []);

  ordered.forEach((p, idx) => {
    if (idx === 0) buckets[0].push(p);
    else buckets[idx % numChains].push(p);
  });

  // On even rounds (Round 2, 4...), rotate Chain 0 so the human tester experiences Step 1 (relay drawing from previous sketch!)
  if (roundNum % 2 === 0 && buckets[0].length >= 3 && humans.length > 0) {
    const first = buckets[0][0];
    buckets[0][0] = buckets[0][1];
    buckets[0][1] = first;
  }

  buckets.forEach((slice, c) => {
    if (slice.length >= 2) {
      const prompt = availPrompts[c % availPrompts.length];
      state.usedDrawingPrompts.push(prompt);
      chains.push({
        prompt,
        playerIds: slice.map((p) => p.id),
        currentStep: 0,
        drawings: [],
        finalGuess: '',
        guesserId: slice[slice.length - 1].id,
        awarded: false
      });
    }
  });

  state.drawing = { active: true, roundNum, targetRounds: 2, phase: 'play', chains, showcaseIdx: 0 };
  state.stage = 'drawing';
  addLog(`🎨 PHASE 04：《靈魂傳畫接力賽》第 ${roundNum} 回合開畫（共 ${chains.length} 組全新題目）！`, 'info');
  broadcast({ type: 'phase_change' });
  // If human is at Step 1 in solo auto-bot mode, let bots draw Step 0 right away so human gets a sketch to redraw!
  if (roundNum % 2 === 0 && state.autoBotEnabled) {
    scheduleAutoBots();
  }
}

function startFatePhase() {
  state.fate = { flips: {}, cursesSettled: false };
  state.stage = 'fate';
  addLog('🃏 PHASE 05：《最後機會命運翻牌 ＋ 秘密詛咒大清算》！', 'rebound');
  broadcast({ type: 'phase_change' });
}

// ---------- Host Actions ----------
function handleHostAction(body) {
  const { action } = body || {};
  switch (action) {
    case 'newRoom': {
      pushHistory();
      state = createFreshState(genRoomCode());
      broadcast();
      return { ok: true, roomCode: state.roomCode };
    }
    case 'setPreset': {
      state.durationPreset = body.preset === '30min' ? '30min' : '45min';
      broadcast();
      return { ok: true };
    }
    case 'setStage': {
      const st = body.stage;
      if (st === 'curse') startCursePhase();
      else if (st === 'trial_minority') startMinorityPhase();
      else if (st === 'trial_number') startNumberPhase();
      else if (st === 'appraiser') startAppraiserPhase();
      else if (st === 'drawing') startDrawingPhase();
      else if (st === 'fate') startFatePhase();
      else {
        state.stage = st || 'lobby';
        if (st !== 'swap' && st !== 'unbox') state.swap.activeModal = null;
        broadcast();
      }
      return { ok: true };
    }
    case 'toggleHideOffsite': {
      state.hideOffsiteGiftNum = Boolean(body.hide);
      broadcast();
      return { ok: true };
    }
    case 'kickPlayer': {
      pushHistory();
      state.players = state.players.filter((p) => p.id !== body.playerId);
      syncGifts();
      broadcast();
      return { ok: true };
    }
    case 'addOffsite': {
      pushHistory();
      const cnt = state.players.filter((p) => p.isOffsite).length + 1;
      state.players.push({
        id: uid('off'),
        name: (body.name || `外點同仁${cnt}`).trim().slice(0, 14),
        avatarType: 'emoji',
        avatarData: '🛰️',
        isOffsite: true,
        selfGiftNum: Number(body.selfGiftNum) || 0,
        score: 0,
        rank: 0,
        hasShield: false,
        locked: false,
        swapCount: 0,
        reboundCount: 0,
        cursedCount: 0,
        fateCardTitle: ''
      });
      syncGifts();
      broadcast();
      return { ok: true };
    }
    case 'updateOffsite': {
      const p = getPlayer(body.playerId);
      if (p && p.isOffsite) {
        if (body.name !== undefined) p.name = String(body.name).trim().slice(0, 14);
        if (body.selfGiftNum !== undefined) p.selfGiftNum = Number(body.selfGiftNum) || 0;
        broadcast();
      }
      return { ok: true };
    }
    case 'startSoloDemo': {
      pushHistory();
      const code = state.roomCode;
      const preset = state.durationPreset;
      state = createFreshState(code);
      state.durationPreset = preset;
      state.autoBotEnabled = true;
      const emojis = ['🦌', '😈', '🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🦄', '🐨', '🐧', '🐻', '🐰', '🐱'];
      const names = ['陳雅婷', '張志明', '王大衛', '李小美', '黃阿哲', '吳欣怡', '劉冠宇', '蔡佳穎', '鄭凱文', '許佩珊', '謝明哲', '郭怡君', '曾建宏', '周小宇'];
      names.forEach((name, i) => {
        state.players.push({ id: uid('bot'), name, avatarType: 'emoji', avatarData: emojis[i % emojis.length], isBot: true, isOffsite: false, selfGiftNum: 0, score: 0, rank: i + 1, hasShield: false, locked: false, swapCount: 0, reboundCount: 0, cursedCount: 0, fateCardTitle: '' });
      });
      [{ name: '外點-小陳', s: 5 }, { name: '外點-阿華', s: 10 }, { name: '外點-佩佩', s: 15 }, { name: '外點-老周', s: 19 }].forEach((o) => {
        state.players.push({ id: uid('off'), name: o.name, avatarType: 'emoji', avatarData: '🛰️', isBot: true, isOffsite: true, selfGiftNum: o.s, score: 0, rank: 0, hasShield: false, locked: false, swapCount: 0, reboundCount: 0, cursedCount: 0, fateCardTitle: '' });
      });
      syncGifts();
      addLog('🧪 已啟動「一人雙螢幕實測局」（14 模擬現場＋4 外點，等待你的測試手機自動加入成 19 人）！', 'info');
      broadcast();
      return { ok: true, roomCode: state.roomCode };
    }
    case 'toggleAutoBot': {
      state.autoBotEnabled = Boolean(body.enabled);
      broadcast();
      return { ok: true };
    }
    case 'loadDemo19': {
      pushHistory();
      const code = state.roomCode;
      const preset = state.durationPreset;
      state = createFreshState(code);
      state.durationPreset = preset;
      const emojis = ['🎅', '🦌', '😈', '🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🦄', '🐨', '🐧', '🐻', '🐰', '🐱'];
      const names = ['主持人(我)', '陳雅婷', '張志明', '王大衛', '李小美', '黃阿哲', '吳欣怡', '劉冠宇', '蔡佳穎', '鄭凱文', '許佩珊', '謝明哲', '郭怡君', '曾建宏', '周小宇'];
      names.forEach((name, i) => {
        state.players.push({ id: uid('on'), name, avatarType: 'emoji', avatarData: emojis[i % emojis.length], isBot: true, isOffsite: false, selfGiftNum: 0, score: 0, rank: i + 1, hasShield: false, locked: false, swapCount: 0, reboundCount: 0, cursedCount: 0, fateCardTitle: '' });
      });
      [{ name: '外點-小陳', s: 5 }, { name: '外點-阿華', s: 10 }, { name: '外點-佩佩', s: 15 }, { name: '外點-老周', s: 19 }].forEach((o) => {
        state.players.push({ id: uid('off'), name: o.name, avatarType: 'emoji', avatarData: '🛰️', isBot: true, isOffsite: true, selfGiftNum: o.s, score: 0, rank: 0, hasShield: false, locked: false, swapCount: 0, reboundCount: 0, cursedCount: 0, fateCardTitle: '' });
      });
      syncGifts();
      addLog('✨ 已載入 19 人完整模擬（15 位現場＋4 位外點）！', 'info');
      broadcast();
      return { ok: true };
    }
    case 'undo': {
      if (historyStack.length > 0) { state = historyStack.pop(); broadcast(); }
      return { ok: true };
    }
    // ---------- Solo Rehearsal Bot Simulator ----------
    case 'simulateBots': {
      runBotSimulation(Boolean(body.forceAll));
      return { ok: true };
    }
    // ---------- Phase 2A: Minority Rule ----------
    case 'revealMinority': {
      if (state.minority.revealed) return { ok: true };
      pushHistory();
      const votes = state.minority.votes;
      const aIds = Object.entries(votes).filter(([, v]) => v === 'A').map(([id]) => id);
      const bIds = Object.entries(votes).filter(([, v]) => v === 'B').map(([id]) => id);
      let win = 'TIE';
      if (aIds.length > 0 && bIds.length > 0) {
        if (aIds.length < bIds.length) win = 'A';
        else if (bIds.length < aIds.length) win = 'B';
      } else if (aIds.length > 0) win = 'A';
      else if (bIds.length > 0) win = 'B';

      state.minority.revealed = true;
      state.minority.winningSide = win;
      state.minority.timerEndsAt = 0;

      if (win === 'A') aIds.forEach((id) => { const p = getPlayer(id); if (p) p.score += 150; });
      else if (win === 'B') bIds.forEach((id) => { const p = getPlayer(id); if (p) p.score += 150; });
      else [...aIds, ...bIds].forEach((id) => { const p = getPlayer(id); if (p) p.score += 50; });

      recomputeRanks();
      addLog(`⚖️ 少數決揭曉：A(${aIds.length}票) vs B(${bIds.length}票) ➔ ${win === 'TIE' ? '平手各得 +50' : `${win} 陣營少數派獲勝 +150 分！`}`, 'swap');
      broadcast({ type: 'quiz_reveal' });
      return { ok: true };
    }
    case 'nextMinority': {
      if (state.minority.currentIdx + 1 < state.minority.questionIds.length) {
        state.minority.currentIdx += 1;
        state.minority.votes = {};
        state.minority.revealed = false;
        state.minority.winningSide = null;
        state.minority.timerEndsAt = Date.now() + 20000;
        broadcast();
      } else {
        startNumberPhase();
      }
      return { ok: true };
    }
    // ---------- Phase 2B: Number Gamble 1..10 ----------
    case 'revealNumber': {
      if (state.numberTrial.revealed) return { ok: true };
      pushHistory();
      const buckets = {};
      for (let i = 1; i <= 10; i++) buckets[i] = [];
      Object.entries(state.numberTrial.picks).forEach(([pid, num]) => {
        const p = getPlayer(pid);
        if (p && buckets[num]) buckets[num].push({ id: pid, name: p.name });
      });
      const uniques = [];
      for (let n = 10; n >= 1; n--) {
        if (buckets[n].length === 1) uniques.push({ num: n, player: buckets[n][0] });
      }
      const prizes = [250, 150, 80];
      const winners = [];
      uniques.slice(0, 3).forEach((u, i) => {
        const p = getPlayer(u.player.id);
        if (p) p.score += prizes[i];
        winners.push({ num: u.num, name: u.player.name, bonus: prizes[i] });
      });
      recomputeRanks();
      state.numberTrial.revealed = true;
      state.numberTrial.timerEndsAt = 0;
      state.numberTrial.results = { buckets, winners };
      addLog(`💎 獨佔數字心理戰揭曉！${winners.length ? winners.map((w) => `${w.name}(獨佔${w.num}號 +${w.bonus})`).join('、') : '全場大撞號無人得分！'}`, 'lock');
      broadcast({ type: 'quiz_reveal' });
      return { ok: true };
    }
    case 'nextNumberRound': {
      if ((state.numberTrial.currentRound || 1) < (state.numberTrial.totalRounds || 2)) {
        state.numberTrial.currentRound = (state.numberTrial.currentRound || 1) + 1;
        state.numberTrial.picks = {};
        state.numberTrial.revealed = false;
        state.numberTrial.results = null;
        state.numberTrial.timerEndsAt = Date.now() + 25000;
        broadcast();
      } else {
        startAppraiserPhase();
      }
      return { ok: true };
    }
    case 'addExtraAppraiser': {
      const mode = body.mode === 'price' ? 'price' : 'quiz';
      if (mode === 'price') {
        let pool = shuffle(APPRAISER_ITEMS.filter((x) => !state.usedAppraiserIds.includes(x.id)));
        if (!pool.length) pool = shuffle(APPRAISER_ITEMS);
        const item = pool[0];
        state.usedAppraiserIds.push(item.id);
        state.appraiser.rounds.push({ mode: 'price', itemId: item.id });
      } else {
        let pool = shuffle(QUIZ_BANK.filter((x) => !state.usedQuizIds.includes(x.id)));
        if (!pool.length) pool = shuffle(QUIZ_BANK);
        const q = pool[0];
        state.usedQuizIds.push(q.id);
        state.appraiser.rounds.push({ mode: 'quiz', itemId: q.id });
      }
      addLog(`➕ 主持人加碼一題「${mode === 'price' ? '黃金估價師' : '上班族快問快答'}」（目前共 ${state.appraiser.rounds.length} 題）！`, 'info');
      broadcast();
      return { ok: true };
    }
    case 'startNextDrawingRound': {
      startDrawingPhase((state.drawing.roundNum || 1) + 1);
      return { ok: true };
    }
    // ---------- Phase 3: Gold Appraiser + Office Quiz ----------
    case 'revealAppraiser': {
      const app = state.appraiser;
      if (app.revealed) return { ok: true };
      pushHistory();
      const rd = app.rounds[app.currentIdx];
      app.revealed = true;
      app.timerEndsAt = 0;
      if (rd?.mode === 'price') {
        const item = APPRAISER_ITEMS.find((x) => x.id === rd.itemId);
        if (item) {
          const ranked = Object.entries(app.priceGuesses)
            .map(([pid, guess]) => ({ pid, name: getPlayer(pid)?.name || '', guess: Number(guess), diff: Math.abs(Number(guess) - item.price) }))
            .sort((a, b) => a.diff - b.diff);
          const bonuses = [200, 150, 100];
          app.priceTop3 = ranked.slice(0, 3).map((r, i) => {
            const pts = r.diff === 0 ? 300 : bonuses[i];
            const p = getPlayer(r.pid);
            if (p) p.score += pts;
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
        Object.entries(app.quizAnswers).forEach(([pid, rec]) => {
          if (rec.choice === ans) {
            okIds.push(pid);
            if (rec.ms < fastMs) { fastMs = rec.ms; fastId = pid; }
          }
        });
        app.manualCorrectIds = okIds;
        if (fastId) { const fp = getPlayer(fastId); if (fp) fp.score += 20; }
      }
      broadcast({ type: 'quiz_reveal' });
      return { ok: true };
    }
    case 'toggleAppraiserCorrect': {
      const id = body.playerId;
      if (state.appraiser.manualCorrectIds.includes(id)) state.appraiser.manualCorrectIds = state.appraiser.manualCorrectIds.filter((x) => x !== id);
      else state.appraiser.manualCorrectIds.push(id);
      broadcast();
      return { ok: true };
    }
    case 'nextAppraiser': {
      pushHistory();
      const rd = state.appraiser.rounds[state.appraiser.currentIdx];
      if (rd?.mode === 'quiz') {
        state.appraiser.manualCorrectIds.forEach((pid) => { const p = getPlayer(pid); if (p) p.score += 100; });
        recomputeRanks();
      }
      if (state.appraiser.currentIdx + 1 < state.appraiser.rounds.length) {
        state.appraiser.currentIdx += 1;
        state.appraiser.revealed = false;
        state.appraiser.startedAt = Date.now();
        state.appraiser.timerEndsAt = Date.now() + 18000;
        state.appraiser.priceGuesses = {};
        state.appraiser.quizAnswers = {};
        state.appraiser.manualCorrectIds = [];
        state.appraiser.priceTop3 = [];
        broadcast();
      } else {
        if (state.durationPreset === '45min' && getOnsite().length >= 3) startDrawingPhase();
        else startFatePhase();
      }
      return { ok: true };
    }
    // ---------- Phase 4: Soul Drawing ----------
    case 'drawingShowcase': {
      state.drawing.phase = 'showcase';
      state.drawing.showcaseIdx = 0;
      broadcast({ type: 'quiz_reveal' });
      return { ok: true };
    }
    case 'drawingNextChain': {
      if (state.drawing.showcaseIdx + 1 < state.drawing.chains.length) {
        state.drawing.showcaseIdx += 1;
        broadcast();
      } else {
        startFatePhase();
      }
      return { ok: true };
    }
    case 'drawingAwardChain': {
      const ch = state.drawing.chains[state.drawing.showcaseIdx];
      if (ch && !ch.awarded) {
        pushHistory();
        ch.awarded = true;
        ch.playerIds.forEach((pid) => { const p = getPlayer(pid); if (p) p.score += 150; });
        recomputeRanks();
        addLog(`🎨 靈魂傳畫神隊友！題目「${ch.prompt}」全組 +150 分！`, 'lock');
        broadcast({ type: 'lock' });
      }
      return { ok: true };
    }
    // ---------- Phase 5: Fate & Curse Settlement ----------
    case 'settleCursesAndRank': {
      if (state.fate.cursesSettled) return { ok: true };
      pushHistory();
      const counts = {};
      Object.values(state.curse.contracts).forEach((tid) => { counts[tid] = (counts[tid] || 0) + 1; });
      let maxC = 0;
      let enemyId = null;
      Object.entries(counts).forEach(([tid, c]) => {
        const p = getPlayer(tid);
        if (p) {
          p.cursedCount = c;
          p.score -= c * 30;
        }
        if (c > maxC) { maxC = c; enemyId = tid; }
      });
      state.curse.unveiled = true;
      state.curse.publicEnemyId = enemyId;
      state.fate.cursesSettled = true;

      // Final ranking + Top 3 Divine Shields!
      const onsite = getOnsite();
      const offsite = state.players.filter((p) => p.isOffsite);
      const sorted = onsite
        .map((p) => ({ p, tie: Math.random() }))
        .sort((a, b) => (b.p.score !== a.p.score ? b.p.score - a.p.score : b.tie - a.tie))
        .map((it, idx) => {
          it.p.rank = idx + 1;
          if (idx < 3) it.p.hasShield = true;
          return it.p;
        });
      state.players = [...sorted, ...offsite];

      const enemyName = getPlayer(enemyId)?.name || '無';
      addLog(`🕯️ 秘密詛咒大清算！全場公敵 PUBLIC ENEMY：【${enemyName}】（被詛咒 ${maxC} 次）！前 3 名獲得 🛡️ 神聖護盾！`, 'rebound');
      broadcast({ type: 'rebound_alarm' });
      return { ok: true };
    }
    // ---------- Phase 6: Assign / Swap / Unbox ----------
    case 'assignManual': {
      pushHistory();
      const prev = getGiftOf(body.playerId);
      if (prev) prev.ownerId = null;
      const g = state.gifts.find((x) => x.id === body.giftId);
      if (g && !g.ownerId) g.ownerId = body.playerId;
      broadcast();
      return { ok: true };
    }
    case 'runSlotMachine': {
      pushHistory();
      syncGifts();
      const unassigned = state.players.filter((p) => !getGiftOf(p.id));
      const freeGifts = shuffle(state.gifts.filter((g) => !g.ownerId));
      unassigned.forEach((p, idx) => { if (freeGifts[idx]) freeGifts[idx].ownerId = p.id; });
      addLog(`🎰 19 格惡魔拉霸配號完成！全體 ${state.players.length} 位同仁皆已鎖定初始編號！`, 'lock');
      broadcast({ type: 'slot_done' });
      return { ok: true };
    }
    case 'resetAssign': {
      pushHistory();
      state.gifts.forEach((g) => (g.ownerId = null));
      broadcast();
      return { ok: true };
    }
    case 'openWheel': {
      state.swap.activeModal = 'wheel';
      state.swap.wheelState = { phase: 'ready', sliceIdx: -1, slice: null, pendingShieldPrompt: null, resultChanges: null, note: '' };
      broadcast();
      return { ok: true };
    }
    case 'spinWheel': {
      const sealedCnt = state.players.filter((p) => p.locked).length;
      let sliceIdx = Math.floor(Math.random() * WHEEL_SLICES.length);
      if (WHEEL_SLICES[sliceIdx].key === 'seal' && sealedCnt >= MAX_SEALED) {
        sliceIdx = Math.floor(Math.random() * (WHEEL_SLICES.length - 1));
      }
      const slice = WHEEL_SLICES[sliceIdx];
      state.swap.wheelState = { phase: 'spinning', sliceIdx, slice, pendingShieldPrompt: null, resultChanges: null, note: '' };
      broadcast({ type: 'wheel_spin', sliceIdx });

      const resolveW = () => {
        if (!state.swap.wheelState || state.swap.wheelState.sliceIdx !== sliceIdx) return;
        const unlocked = state.players.filter((p) => !p.locked && getGiftOf(p.id));
        if (slice.key === 'seal') {
          if (!unlocked.length) { state.swap.wheelState.phase = 'done'; state.swap.wheelState.note = '全場皆已封印！'; broadcast(); return; }
          pushHistory();
          const lucky = unlocked[Math.floor(Math.random() * unlocked.length)];
          lucky.locked = true;
          state.swap.roundDone += 1;
          state.swap.wheelState.phase = 'done';
          state.swap.wheelState.note = `🔒 恭喜【${lucky.name}】手上的 #${pad2(getGiftOf(lucky.id).num)} 永久封印鎖死！`;
          addLog(state.swap.wheelState.note, 'lock');
          broadcast({ type: 'lock' });
          return;
        }
        let cands = [];
        if (slice.key === 'all_right') cands = unlocked.map((p) => p.id);
        else if (slice.key === 'odd_even') {
          const odds = shuffle(unlocked.filter((p) => getGiftOf(p.id).num % 2 === 1));
          const evens = shuffle(unlocked.filter((p) => getGiftOf(p.id).num % 2 === 0));
          for (let i = 0; i < Math.min(odds.length, evens.length); i++) cands.push(odds[i].id, evens[i].id);
        } else if (slice.key === 'triple') cands = shuffle(unlocked).slice(0, Math.min(3, unlocked.length)).map((p) => p.id);
        else if (slice.key === 'duo') cands = shuffle(unlocked).slice(0, Math.min(2, unlocked.length)).map((p) => p.id);
        else if (slice.key === 'offsite_raid') {
          const offUn = shuffle(unlocked.filter((p) => p.isOffsite));
          const onUn = shuffle(unlocked.filter((p) => !p.isOffsite));
          cands = offUn.length && onUn.length ? [offUn[0].id, onUn[0].id] : shuffle(unlocked).slice(0, Math.min(2, unlocked.length)).map((p) => p.id);
        }
        if (cands.length < 2) { state.swap.wheelState.phase = 'done'; state.swap.wheelState.note = '未封印人數不足 2 人，安全過關！'; broadcast(); return; }
        const shieldedIds = cands.filter((id) => getPlayer(id)?.hasShield);
        if (shieldedIds.length && !body.instant) {
          const decisions = {};
          shieldedIds.forEach((id) => (decisions[id] = true));
          state.swap.wheelState.phase = 'shield_prompt';
          state.swap.wheelState.pendingShieldPrompt = { candidateIds: cands, shieldedIds, decisions };
          broadcast({ type: 'shield_prompt' });
        } else executeWheelFinal(slice, cands, []);
      };
      if (body.instant) resolveW();
      else setTimeout(resolveW, 3450);
      return { ok: true, sliceIdx };
    }
    case 'resolveShieldPrompt': {
      const used = body.usedShieldIds || [];
      if (state.swap.activeModal === 'wheel' && state.swap.wheelState?.pendingShieldPrompt) {
        const rem = state.swap.wheelState.pendingShieldPrompt.candidateIds.filter((id) => !used.includes(id));
        executeWheelFinal(state.swap.wheelState.slice, rem, used);
      } else if (state.swap.activeModal === 'miniquiz' && state.swap.miniQuizState?.pendingShieldPrompt) {
        const rem = state.swap.miniQuizState.pendingShieldPrompt.candidateIds.filter((id) => !used.includes(id));
        executeMiniFinal(rem, used);
      }
      return { ok: true };
    }
    case 'openMiniQuiz': {
      let unused = QUIZ_BANK.filter((q) => !state.usedQuizIds.includes(q.id));
      if (!unused.length) unused = QUIZ_BANK;
      const q = unused[Math.floor(Math.random() * unused.length)];
      state.usedQuizIds = [...new Set([...state.usedQuizIds, q.id])];
      state.swap.activeModal = 'miniquiz';
      state.swap.miniQuizState = { questionId: q.id, revealed: false, timerEndsAt: Date.now() + 12000, answers: {}, manualCorrectIds: [], includeOffsite: true, pendingShieldPrompt: null, resultChanges: null, resultNote: '' };
      broadcast({ type: 'miniquiz_open' });
      return { ok: true };
    }
    case 'revealMiniQuiz': {
      const mq = state.swap.miniQuizState;
      if (!mq || mq.revealed) return { ok: true };
      const q = QUIZ_BANK.find((x) => x.id === mq.questionId);
      const ans = q ? decodeQuizAnswer(q.code) : -1;
      mq.revealed = true;
      mq.timerEndsAt = 0;
      mq.manualCorrectIds = Object.entries(mq.answers).filter(([, r]) => r.choice === ans).map(([id]) => id);
      broadcast({ type: 'quiz_reveal' });
      return { ok: true };
    }
    case 'toggleMiniCorrect': {
      const mq = state.swap.miniQuizState;
      if (!mq) return { ok: true };
      if (mq.manualCorrectIds.includes(body.playerId)) mq.manualCorrectIds = mq.manualCorrectIds.filter((x) => x !== body.playerId);
      else mq.manualCorrectIds.push(body.playerId);
      broadcast();
      return { ok: true };
    }
    case 'toggleMiniOffsite': {
      if (state.swap.miniQuizState) { state.swap.miniQuizState.includeOffsite = Boolean(body.includeOffsite); broadcast(); }
      return { ok: true };
    }
    case 'execMiniShuffle': {
      const mq = state.swap.miniQuizState;
      if (!mq) return { ok: true };
      let pool = state.players.filter((p) => !p.isOffsite && !mq.manualCorrectIds.includes(p.id) && !p.locked && getGiftOf(p.id)).map((p) => p.id);
      if (mq.includeOffsite) {
        const offUn = shuffle(state.players.filter((p) => p.isOffsite && !p.locked && getGiftOf(p.id)));
        if (offUn.length) pool.push(...offUn.slice(0, Math.max(1, Math.ceil(offUn.length / 2))).map((p) => p.id));
      }
      if (pool.length === 1) {
        const others = shuffle(state.players.filter((p) => !p.locked && p.id !== pool[0] && getGiftOf(p.id)));
        if (others.length) pool.push(others[0].id);
      }
      if (pool.length < 2) { pushHistory(); state.swap.roundDone += 1; mq.resultNote = '🎉 全員過關，本輪無人洗牌！'; mq.resultChanges = []; broadcast(); return { ok: true }; }
      const shieldedIds = pool.filter((id) => getPlayer(id)?.hasShield);
      if (shieldedIds.length && !body.instant) {
        const decisions = {};
        shieldedIds.forEach((id) => (decisions[id] = true));
        mq.pendingShieldPrompt = { candidateIds: pool, shieldedIds, decisions };
        broadcast({ type: 'shield_prompt' });
      } else executeMiniFinal(pool, []);
      return { ok: true };
    }
    case 'openRebound': {
      const v = getPlayer(body.playerId);
      const vg = getGiftOf(body.playerId);
      if (!v || !vg) return { ok: false };
      state.swap.activeModal = 'rebound';
      state.swap.reboundState = { victimId: v.id, victimName: v.name, victimGiftNum: vg.num, isDouble: state.swap.totalRebounds >= 1, phase: 'ready', sliceIdx: -1, rpsCandidates: [], resultTitle: '', resultChanges: null };
      broadcast({ type: 'rebound_alarm' });
      return { ok: true };
    }
    case 'spinRebound': {
      const rs = state.swap.reboundState;
      if (!rs) return { ok: true };
      const sliceIdx = Math.floor(Math.random() * REBOUND_SLICES.length);
      rs.phase = 'spinning';
      rs.sliceIdx = sliceIdx;
      broadcast({ type: 'rebound_spin', sliceIdx });
      const go = () => executeRebound(rs.victimId, REBOUND_SLICES[sliceIdx].key);
      if (body.instant) go();
      else setTimeout(go, 3450);
      return { ok: true, sliceIdx };
    }
    case 'execRebound': {
      if (state.swap.reboundState) executeRebound(state.swap.reboundState.victimId, body.mechKey || 'scapegoat');
      return { ok: true };
    }
    case 'pickRpsLoser': {
      const rs = state.swap.reboundState;
      if (!rs || !body.loserId) return { ok: true };
      pushHistory();
      const changes = swapTwo(rs.victimId, body.loserId);
      const v = getPlayer(rs.victimId);
      if (v) v.reboundCount += 1;
      state.swap.totalRebounds += 1;
      rs.phase = 'done';
      rs.resultTitle = '✊ 現場猜拳抓交替完成！';
      rs.resultChanges = changes;
      addLog(`🚨 宿命反彈【猜拳抓交替】：${changes.map((c) => `${c.playerName}(#${pad2(c.oldNum)}➔#${pad2(c.newNum)})`).join('、')}`, 'rebound');
      broadcast({ type: 'swap_done' });
      return { ok: true };
    }
    case 'closeModal': {
      state.swap.activeModal = null;
      state.swap.wheelState = null;
      state.swap.miniQuizState = null;
      state.swap.reboundState = null;
      broadcast();
      return { ok: true };
    }
    case 'revealGiftDonors': {
      pushHistory();
      state.giftsRevealed = true;
      addLog('✨ 揭曉所有秘密代號原主！大家直接去角落抱起貼著對應名字的禮物吧！', 'lock');
      broadcast({ type: 'quiz_reveal' });
      return { ok: true };
    }
    case 'unboxGift': {
      const g = getGiftOf(body.playerId);
      const p = getPlayer(body.playerId);
      if (!g || !p) return { ok: false };
      pushHistory();
      g.name = String(body.name || '').trim();
      g.donor = String(body.donor || '').trim();
      g.opened = true;
      addLog(`🎁 【${p.name}】開箱 #${pad2(g.num)}，獲得「${g.name}」！`, 'info');
      broadcast({ type: 'unbox' });
      return { ok: true };
    }
    case 'manualEditPlayer': {
      const p = getPlayer(body.playerId);
      if (!p) return { ok: false };
      pushHistory();
      if (body.hasShield !== undefined) p.hasShield = Boolean(body.hasShield);
      if (body.locked !== undefined) p.locked = Boolean(body.locked);
      if (body.swapWithId) swapTwo(p.id, body.swapWithId);
      broadcast();
      return { ok: true };
    }
    default:
      return { ok: false, error: 'Unknown action' };
  }
}

function executeWheelFinal(slice, finalIds, usedShieldIds) {
  pushHistory();
  usedShieldIds.forEach((id) => { const p = getPlayer(id); if (p) { p.hasShield = false; addLog(`🛡️ 【${p.name}】消耗護盾擋掉「${slice.label}」！`, 'lock'); } });
  state.swap.roundDone += 1;
  state.swap.wheelState.pendingShieldPrompt = null;
  state.swap.wheelState.phase = 'done';
  if (finalIds.length < 2) { state.swap.wheelState.resultChanges = []; state.swap.wheelState.note = '🛡️ 護盾瓦解了本次大風吹！'; broadcast({ type: 'lock' }); return; }
  let changes = [];
  if (slice.key === 'odd_even') { for (let i = 0; i + 1 < finalIds.length; i += 2) changes.push(...swapTwo(finalIds[i], finalIds[i + 1])); }
  else if (slice.key === 'duo' || slice.key === 'offsite_raid') changes = swapTwo(finalIds[0], finalIds[1]);
  else changes = rotateClockwise(finalIds);
  state.swap.wheelState.resultChanges = changes;
  state.swap.wheelState.note = `${slice.label} · 強制交換完成！`;
  addLog(`${slice.label}：${changes.map((c) => `${c.playerName}(#${pad2(c.oldNum)}➔#${pad2(c.newNum)})`).join('、')}`, 'swap');
  broadcast({ type: 'swap_done' });
}

function executeMiniFinal(finalIds, usedShieldIds) {
  const mq = state.swap.miniQuizState;
  if (!mq) return;
  pushHistory();
  usedShieldIds.forEach((id) => { const p = getPlayer(id); if (p) p.hasShield = false; });
  state.swap.roundDone += 1;
  mq.pendingShieldPrompt = null;
  if (finalIds.length < 2) { mq.resultChanges = []; mq.resultNote = '🛡️ 護盾抵擋後安全過關！'; broadcast(); return; }
  const changes = derangeSwap(finalIds);
  mq.resultChanges = changes;
  mq.resultNote = `🌪️ 答錯陣營共 ${changes.length} 人強制大洗牌完成！`;
  broadcast({ type: 'swap_done' });
}

function getEligibleReboundPartners(victimId, onsiteOnly = false) {
  const vg = getGiftOf(victimId);
  const others = state.players.filter((p) => p.id !== victimId && getGiftOf(p.id));
  const safe = (p) => {
    const pg = getGiftOf(p.id);
    if (vg && vg.donorId === p.id) return false;
    if (pg && pg.donorId === victimId) return false;
    return true;
  };
  let pool = others.filter((p) => !p.locked && safe(p) && (!onsiteOnly || !p.isOffsite));
  if (!pool.length) pool = others.filter((p) => safe(p) && (!onsiteOnly || !p.isOffsite));
  if (!pool.length) pool = others;
  return shuffle(pool);
}

function executeRebound(victimId, mechKey) {
  const rs = state.swap.reboundState;
  if (!rs) return;
  if (mechKey === 'rps') {
    const cands = getEligibleReboundPartners(victimId, true).slice(0, 2);
    if (!cands.length) return executeRebound(victimId, 'scapegoat');
    rs.phase = 'rps';
    rs.rpsCandidates = cands.map((c) => ({ id: c.id, name: c.name, giftNum: getGiftOf(c.id).num }));
    broadcast({ type: 'rebound_rps' });
    return;
  }
  if (mechKey === 'blackhole') {
    const partners = getEligibleReboundPartners(victimId, false).slice(0, 2);
    if (partners.length < 2) return executeRebound(victimId, 'scapegoat');
    pushHistory();
    const changes = derangeSwap([victimId, partners[0].id, partners[1].id]);
    const v = getPlayer(victimId);
    if (v) v.reboundCount += 1;
    state.swap.totalRebounds += 1;
    rs.phase = 'done';
    rs.resultTitle = '🌪️ 三人命運黑洞錯排完成！（數學保證全員換新號）';
    rs.resultChanges = changes;
    broadcast({ type: 'swap_done' });
    return;
  }
  const partners = getEligibleReboundPartners(victimId, false);
  if (!partners.length) return;
  pushHistory();
  const changes = swapTwo(victimId, partners[0].id);
  const v = getPlayer(victimId);
  if (v) v.reboundCount += 1;
  state.swap.totalRebounds += 1;
  rs.phase = 'done';
  rs.resultTitle = '💥 天意替死鬼強制互換完成！';
  rs.resultChanges = changes;
  broadcast({ type: 'swap_done' });
}

function runBotSimulation(forceAll = false) {
  const onsite = getOnsite();
  const actors = forceAll ? onsite : onsite.filter((p) => p.isBot);

  if (state.swap.activeModal === 'miniquiz' && state.swap.miniQuizState && !state.swap.miniQuizState.revealed) {
    actors.forEach((p) => {
      if (!state.swap.miniQuizState.answers[p.id]) {
        state.swap.miniQuizState.answers[p.id] = { choice: Math.floor(Math.random() * 4), ms: Math.floor(Math.random() * 6000) + 400 };
      }
    });
    broadcast();
    return;
  }

  if (state.stage === 'curse') {
    actors.forEach((p) => {
      if (!state.curse.contracts[p.id]) {
        const others = onsite.filter((x) => x.id !== p.id);
        if (others.length) state.curse.contracts[p.id] = others[Math.floor(Math.random() * others.length)].id;
      }
    });
  } else if (state.stage === 'trial_minority' && !state.minority.revealed) {
    actors.forEach((p) => {
      if (!state.minority.votes[p.id]) state.minority.votes[p.id] = Math.random() < 0.58 ? 'A' : 'B';
    });
  } else if (state.stage === 'trial_number' && !state.numberTrial.revealed) {
    actors.forEach((p) => {
      if (!state.numberTrial.picks[p.id]) state.numberTrial.picks[p.id] = Math.floor(Math.random() * 10) + 1;
    });
  } else if (state.stage === 'appraiser' && !state.appraiser.revealed) {
    const rd = state.appraiser.rounds[state.appraiser.currentIdx];
    if (rd?.mode === 'price') {
      const item = APPRAISER_ITEMS.find((x) => x.id === rd.itemId);
      actors.forEach((p) => {
        if (state.appraiser.priceGuesses[p.id] === undefined && item) {
          const factor = 0.65 + Math.random() * 0.7;
          state.appraiser.priceGuesses[p.id] = Math.max(10, Math.round((item.price * factor) / 10) * 10);
        }
      });
    } else if (rd?.mode === 'quiz') {
      actors.forEach((p) => {
        if (!state.appraiser.quizAnswers[p.id]) {
          state.appraiser.quizAnswers[p.id] = { choice: Math.floor(Math.random() * 4), ms: Math.floor(Math.random() * 8000) + 500 };
        }
      });
    }
  } else if (state.stage === 'drawing' && state.drawing.phase === 'play') {
    const sampleSvg = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#0d0e17"/><circle cx="160" cy="80" r="34" stroke="#f59e0b" stroke-width="5" fill="none"/><line x1="160" y1="114" x2="160" y2="185" stroke="#e11d48" stroke-width="6"/><line x1="115" y1="140" x2="205" y2="140" stroke="#e11d48" stroke-width="6"/><text x="160" y="222" fill="#fde68a" font-size="18" text-anchor="middle">模擬同事靈魂手繪</text></svg>');
    state.drawing.chains.forEach((ch) => {
      while (ch.currentStep < ch.playerIds.length) {
        const pid = ch.playerIds[ch.currentStep];
        const activeP = getPlayer(pid);
        if (!forceAll && activeP && !activeP.isBot) break;
        const isLast = ch.currentStep === ch.playerIds.length - 1;
        if (isLast && ch.playerIds.length >= 2) {
          ch.finalGuess = ch.prompt.slice(0, 4) + '…還是外星人？';
        } else {
          ch.drawings.push({ playerId: pid, imageData: sampleSvg });
        }
        ch.currentStep += 1;
      }
    });
    if (state.drawing.chains.every((c) => c.currentStep >= c.playerIds.length)) {
      state.drawing.phase = 'showcase';
    }
  } else if (state.stage === 'fate') {
    actors.forEach((p) => {
      if (!state.fate.flips[p.id]) {
        const card = FATE_CARD_POOL[Math.floor(Math.random() * FATE_CARD_POOL.length)];
        state.fate.flips[p.id] = { cardIdx: Math.floor(Math.random() * 3), card };
        p.score += card.delta;
        if (card.shield) p.hasShield = true;
        p.fateCardTitle = card.title;
      }
    });
    recomputeRanks();
  }
  broadcast();
}

function scheduleAutoBots() {
  if (!state.autoBotEnabled) return;
  setTimeout(() => {
    if (state.autoBotEnabled) runBotSimulation(false);
  }, 600);
}

// ---------- HTTP Server ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
function sendFile(res, p) {
  fs.readFile(p, (err, d) => {
    if (err) { res.writeHead(404); res.end('Not Found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(d);
  });
}
function sendJson(res, st, obj) { res.writeHead(st, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(JSON.stringify(obj)); }
function readJson(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 2_000_000) { req.destroy(); reject(new Error('Too large')); } });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

loadPersistedState();
syncGifts();

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = u.pathname;

  if (req.method === 'GET' && p === '/api/events') {
    const role = u.searchParams.get('role') || 'player';
    const playerId = u.searchParams.get('playerId') || '';
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    const client = { res, role, playerId };
    sseClients.add(client);
    res.write(`event: state\ndata: ${JSON.stringify(buildClientState(role, playerId))}\n\n`);
    const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch (_) {} }, 20000);
    req.on('close', () => { clearInterval(hb); sseClients.delete(client); });
    return;
  }

  if (req.method === 'GET' && p === '/api/info') {
    const ips = getLanIps();
    return sendJson(res, 200, { port: PORT, roomCode: state.roomCode, ips, defaultIp: ips[0]?.address || 'localhost', title: state.title });
  }

  if (req.method === 'GET' && p === '/api/state') {
    return sendJson(res, 200, buildClientState(u.searchParams.get('role') || 'host', u.searchParams.get('playerId') || ''));
  }

  if (req.method === 'POST') {
    try {
      const b = await readJson(req);
      if (p === '/api/player/join') {
        const code = String(b.code || '').trim().toUpperCase();
        if (code !== state.roomCode) return sendJson(res, 400, { ok: false, error: `房間碼錯誤（目前為 ${state.roomCode}）` });
        const name = String(b.name || '').trim().slice(0, 12);
        if (!name) return sendJson(res, 400, { ok: false, error: '請輸入暱稱' });
        let pl = b.playerId ? getPlayer(b.playerId) : null;
        if (pl) { pl.name = name; pl.avatarType = b.avatarType === 'photo' ? 'photo' : 'emoji'; pl.avatarData = String(b.avatarData || '🎅'); }
        else {
          pl = { id: b.playerId || uid('on'), name, avatarType: b.avatarType === 'photo' ? 'photo' : 'emoji', avatarData: String(b.avatarData || '🎅'), isOffsite: false, selfGiftNum: 0, score: 0, rank: getOnsite().length + 1, hasShield: false, locked: false, swapCount: 0, reboundCount: 0, cursedCount: 0, fateCardTitle: '' };
          state.players.push(pl);
          syncGifts();
          addLog(`📱 【${name}】加入派對大廳！`, 'info');
        }
        broadcast({ type: 'player_join' });
        return sendJson(res, 200, { ok: true, playerId: pl.id, roomCode: state.roomCode });
      }
      if (p === '/api/player/curse') {
        if (state.stage === 'curse' && b.playerId && b.targetId && b.playerId !== b.targetId) {
          state.curse.contracts[b.playerId] = b.targetId;
          broadcast();
          scheduleAutoBots();
        }
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/player/minority') {
        if (state.stage === 'trial_minority' && !state.minority.revealed && (b.side === 'A' || b.side === 'B')) {
          state.minority.votes[b.playerId] = b.side;
          broadcast();
          scheduleAutoBots();
        }
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/player/number') {
        const n = Number(b.num);
        if (state.stage === 'trial_number' && !state.numberTrial.revealed && n >= 1 && n <= 10) {
          state.numberTrial.picks[b.playerId] = n;
          broadcast();
          scheduleAutoBots();
        }
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/player/appraise') {
        const val = Number(b.price);
        if (state.stage === 'appraiser' && !state.appraiser.revealed && val >= 0) {
          state.appraiser.priceGuesses[b.playerId] = val;
          broadcast();
          scheduleAutoBots();
        }
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/player/answer') {
        const ch = Number(b.choice);
        if (![0, 1, 2, 3].includes(ch)) return sendJson(res, 400, { ok: false });
        if (b.mode === 'miniquiz' && state.swap.miniQuizState && !state.swap.miniQuizState.revealed) {
          state.swap.miniQuizState.answers[b.playerId] = { choice: ch, ms: Date.now() };
          broadcast();
          scheduleAutoBots();
        } else if (state.stage === 'appraiser' && !state.appraiser.revealed) {
          if (!state.appraiser.quizAnswers[b.playerId]) {
            state.appraiser.quizAnswers[b.playerId] = { choice: ch, ms: Math.max(0, Date.now() - state.appraiser.startedAt) };
            broadcast();
            scheduleAutoBots();
          }
        }
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/player/draw') {
        const ch = state.drawing.chains[b.chainIdx];
        if (ch && ch.playerIds[ch.currentStep] === b.playerId && String(b.imageData || '').length <= 60000) {
          ch.drawings.push({ playerId: b.playerId, imageData: b.imageData });
          ch.currentStep += 1;
          if (state.drawing.chains.every((c) => c.currentStep >= c.playerIds.length)) state.drawing.phase = 'showcase';
          broadcast();
          scheduleAutoBots();
        }
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/player/drawGuess') {
        const ch = state.drawing.chains[b.chainIdx];
        if (ch && ch.playerIds[ch.currentStep] === b.playerId) {
          ch.finalGuess = String(b.guess || '').trim().slice(0, 30);
          ch.currentStep += 1;
          if (state.drawing.chains.every((c) => c.currentStep >= c.playerIds.length)) state.drawing.phase = 'showcase';
          broadcast();
          scheduleAutoBots();
        }
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/player/fate') {
        if (state.stage === 'fate' && b.playerId && !state.fate.flips[b.playerId]) {
          const card = FATE_CARD_POOL[Math.floor(Math.random() * FATE_CARD_POOL.length)];
          state.fate.flips[b.playerId] = { cardIdx: Number(b.cardIdx) || 0, card };
          const pl = getPlayer(b.playerId);
          if (pl) {
            pl.score += card.delta;
            if (card.shield) pl.hasShield = true;
            pl.fateCardTitle = card.title;
          }
          recomputeRanks();
          broadcast({ type: 'quiz_reveal' });
          scheduleAutoBots();
        }
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/player/shield') {
        const pr = state.swap.activeModal === 'wheel' ? state.swap.wheelState?.pendingShieldPrompt : state.swap.miniQuizState?.pendingShieldPrompt;
        if (pr && pr.shieldedIds.includes(b.playerId)) { pr.decisions[b.playerId] = Boolean(b.useShield); broadcast(); }
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/player/rebound') {
        return sendJson(res, 200, handleHostAction({ action: 'openRebound', playerId: b.playerId }));
      }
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
    if (p.startsWith('/public/')) {
      const rel = path.normalize(p.replace(/^\/public\//, '')).replace(/^(\.\.(\/|\\|$))+/, '');
      return sendFile(res, path.join(PUBLIC_DIR, rel));
    }
  }
  res.writeHead(404);
  res.end('Not Found');
});

server.listen(PORT, '0.0.0.0', () => {
  const bestIp = getLanIps()[0]?.address || 'localhost';
  console.log(`🎄 DEVIL'S EVE × 昕恩科技 115年度 啟動完成：http://localhost:${PORT}/host | 手機加入：http://${bestIp}:${PORT}/play/${state.roomCode}`);
});
