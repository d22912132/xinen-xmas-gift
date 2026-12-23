/* ==========================================================================
   Shared Web Audio Synthesizer Engine (TV + Phone) — Zero External Files
   Exposes window.SFX
   ========================================================================== */
(() => {
  'use strict';

  const STORAGE_KEY = 'xinen_xmas_sfx_enabled';
  const isPlayPage = typeof location !== 'undefined' && typeof location.pathname === 'string' && location.pathname.startsWith('/play');
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let enabled = !isPlayPage;
  const listeners = new Set();

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === '1' || saved === 'true') enabled = true;
    else if (saved === '0' || saved === 'false') enabled = false;
  } catch (_) {}

  function ensureContext() {
    if (ctx && ctx.state === 'closed') {
      ctx = null;
      master = null;
    }
    if (ctx) {
      if (ctx.state !== 'running') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.65;
      master.connect(ctx.destination);
      if (ctx.state !== 'running') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    } catch (_) {
      return null;
    }
  }

  function getNoiseBuffer(ac) {
    if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
    const len = Math.floor(ac.sampleRate * 1.0);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuf = buf;
    return buf;
  }

  function tone(ac, freq, delay, dur, wave, peakGain, endFreq) {
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = wave || 'triangle';
    osc.frequency.setValueAtTime(Math.max(40, freq), t0);
    if (endFreq && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + dur);
    }
    const atk = Math.min(0.012, dur * 0.25);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peakGain || 0.16, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function bell(ac, freq, delay, dur, peakGain) {
    const g = peakGain || 0.15;
    tone(ac, freq, delay, dur, 'sine', g);
    tone(ac, freq * 2, delay, dur * 0.62, 'triangle', g * 0.34);
    tone(ac, freq * 3.01, delay, dur * 0.32, 'sine', g * 0.14);
  }

  function noise(ac, delay, dur, filterType, freq, q, peakGain, endFreq) {
    const t0 = ac.currentTime + delay;
    const src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);
    const filter = ac.createBiquadFilter();
    filter.type = filterType || 'bandpass';
    filter.frequency.setValueAtTime(freq || 1400, t0);
    if (endFreq && endFreq > 0) {
      filter.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    }
    filter.Q.value = q || 1.2;

    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peakGain || 0.14, t0 + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  const SOUNDS = {
    // Crisp wooden board-game tap
    click(ac) {
      tone(ac, 640, 0, 0.042, 'triangle', 0.17, 290);
      noise(ac, 0, 0.022, 'bandpass', 1900, 2.2, 0.08);
    },

    // Soft wooden clock tick
    tick(ac) {
      tone(ac, 920, 0, 0.036, 'triangle', 0.11, 580);
    },

    // Sharper double-pitch tick for <= 5s urgency
    urgentTick(ac) {
      tone(ac, 1046.5, 0, 0.045, 'triangle', 0.16, 880);
      tone(ac, 1396.9, 0.065, 0.06, 'sine', 0.15, 1174.6);
    },

    // Warm harp / marimba chord
    reveal(ac) {
      const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
      notes.forEach((f, i) => {
        bell(ac, f, i * 0.055, 0.42, 0.12);
      });
    },

    // Bright ascending major arpeggio
    win(ac) {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => {
        tone(ac, f, i * 0.075, i === notes.length - 1 ? 0.5 : 0.2, 'triangle', 0.16);
        if (i >= 3) bell(ac, f, i * 0.075, 0.48, 0.11);
      });
    },

    // Gentle comedic descending trombone / low buzz
    wrong(ac) {
      const notes = [329.63, 311.13, 293.66, 246.94];
      notes.forEach((f, i) => {
        const dur = i === 3 ? 0.36 : 0.12;
        const t0 = ac.currentTime + i * 0.125;
        const osc = ac.createOscillator();
        const filt = ac.createBiquadFilter();
        const g = ac.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t0);
        if (i === 3) osc.frequency.exponentialRampToValueAtTime(215, t0 + dur);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(920, t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.11, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        osc.connect(filt);
        filt.connect(g);
        g.connect(master);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      });
    },

    // Short snare-like noise roll
    drumroll(ac) {
      const hits = 14;
      for (let i = 0; i < hits; i++) {
        const delay = i * 0.052;
        const gain = 0.05 + (i / hits) * 0.11;
        noise(ac, delay, 0.045, 'highpass', 1100 + i * 45, 0.9, gain);
        tone(ac, 185 + i * 3, delay, 0.04, 'triangle', gain * 0.65, 110);
      }
      // Crisp finish accent
      noise(ac, hits * 0.052 + 0.02, 0.14, 'bandpass', 2200, 0.8, 0.18);
      tone(ac, 260, hits * 0.052 + 0.02, 0.12, 'triangle', 0.16, 130);
    },

    // Crisp wheel-peg wooden click
    peg(ac) {
      tone(ac, 1280, 0, 0.024, 'triangle', 0.15, 420);
      noise(ac, 0, 0.016, 'bandpass', 2800, 2.8, 0.09);
    },

    // Card paper whoosh + chime
    flip(ac) {
      noise(ac, 0, 0.14, 'bandpass', 750, 1.4, 0.14, 2900);
      bell(ac, 783.99, 0.08, 0.28, 0.12);
      bell(ac, 1174.66, 0.15, 0.36, 0.13);
    },

    // Playful mystery box rattle
    giftShake(ac) {
      [0, 0.085, 0.175, 0.255].forEach((d, idx) => {
        noise(ac, d, 0.06, 'bandpass', 1800 + idx * 240, 2.0, 0.12);
        tone(ac, 360 + (idx % 2) * 90, d, 0.05, 'triangle', 0.11, 210);
      });
    },

    // Sparkling holiday bell cascade
    giftOpen(ac) {
      const cascade = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5, 1567.98];
      cascade.forEach((f, i) => {
        bell(ac, f, i * 0.052, 0.52, 0.13);
      });
    },

    // Grand Christmas brass + bell celebration chord
    fanfare(ac) {
      const brass = [
        { f: 392.0, d: 0.0, l: 0.18 },
        { f: 523.25, d: 0.14, l: 0.18 },
        { f: 659.25, d: 0.28, l: 0.2 },
        { f: 783.99, d: 0.42, l: 0.65 }
      ];
      brass.forEach((n) => {
        const t0 = ac.currentTime + n.d;
        const osc = ac.createOscillator();
        const filt = ac.createBiquadFilter();
        const g = ac.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(n.f, t0);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(1600, t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.11, t0 + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + n.l);
        osc.connect(filt);
        filt.connect(g);
        g.connect(master);
        osc.start(t0);
        osc.stop(t0 + n.l + 0.03);
      });
      // Sparkling bell harmony on the landing chord
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        bell(ac, f, 0.42 + i * 0.045, 0.85, 0.12);
      });
    },

    // Playful spooky low chime
    curse(ac) {
      const notes = [311.13, 293.66, 261.63, 220.0];
      notes.forEach((f, i) => {
        bell(ac, f, i * 0.12, 0.48, 0.13);
      });
      tone(ac, 110, 0.05, 0.62, 'sine', 0.15, 82.41);
    }
  };

  // Helpful aliases for backward compatibility with older event names
  const ALIASES = {
    player_join: 'click',
    quiz_reveal: 'reveal',
    unbox: 'giftOpen',
    slot_done: 'win',
    phase_change: 'reveal',
    wheel_spin: 'drumroll',
    swap_done: 'win',
    lock: 'giftOpen'
  };

  function notify() {
    listeners.forEach((fn) => {
      try { fn(enabled); } catch (_) {}
    });
  }

  function unlock() {
    const ac = ensureContext();
    if (ac && ac.state !== 'running') {
      ac.resume().catch(() => {});
    }
  }

  function setEnabled(b) {
    enabled = Boolean(b);
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
    } catch (_) {}
    if (enabled) unlock();
    notify();
    return enabled;
  }

  function toggle() {
    const next = setEnabled(!enabled);
    if (next) play('click');
    return next;
  }

  function play(type) {
    if (!enabled) return;
    const ac = ensureContext();
    if (!ac) return;
    const key = SOUNDS[type] ? type : ALIASES[type];
    const fn = SOUNDS[key];
    if (!fn) return;
    try {
      fn(ac);
    } catch (_) {}
  }

  // Persistent audio recovery (handles both 'suspended' and iOS Safari 'interrupted' after screen lock/app switch)
  const recoverAudio = () => {
    if (!enabled) return;
    if (!ctx || ctx.state === 'closed') {
      unlock();
    } else if (ctx.state !== 'running') {
      ctx.resume().catch(() => {});
    }
  };
  ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, recoverAudio, { capture: true, passive: true });
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && enabled && ctx && ctx.state !== 'running') {
        ctx.resume().catch(() => {});
      }
    });
  }

  window.SFX = {
    get enabled() { return enabled; },
    set enabled(v) { setEnabled(v); },
    toggle,
    setEnabled,
    unlock,
    play,
    onChange(fn) {
      if (typeof fn === 'function') listeners.add(fn);
      return () => listeners.delete(fn);
    }
  };
})();
