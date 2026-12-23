/* ==========================================================================
   Visual FX Engine: Ambient Snowfall, Festive Confetti, Floating Deltas,
   Countdown Formatter, Gift Box Asset Mapper & HiDPI Canvas Roulette Wheel
   Exposes window.FX
   ========================================================================== */
(() => {
  'use strict';

  const TWO_PI = Math.PI * 2;
  const GIFT_STYLES = ['red', 'pine', 'gold', 'navy', 'striped'];
  const WHEEL_PALETTE = ['#C82333', '#1F6F54', '#D49B35', '#2B5B84', '#8B2635', '#2E5E4E'];
  const CONFETTI_COLORS = ['#C82333', '#E5A93B', '#F6C860', '#FFF8EC', '#1F6F54', '#2B7A9B', '#F26B7A'];

  // ---------- Snowfall + Confetti Unified Canvas Loop ----------
  let fxCanvas = null;
  let fxCtx = null;
  let fxW = 0;
  let fxH = 0;
  let fxDpr = 1;
  let fxRaf = 0;
  let fxLastTs = 0;
  let fxInited = false;
  let snowflakes = [];
  let confettiPieces = [];

  function resizeFxCanvas() {
    if (!fxCanvas) return;
    fxDpr = Math.min(window.devicePixelRatio || 1, 2);
    fxW = window.innerWidth;
    fxH = window.innerHeight;
    fxCanvas.width = Math.max(1, Math.floor(fxW * fxDpr));
    fxCanvas.height = Math.max(1, Math.floor(fxH * fxDpr));
    fxCanvas.style.width = fxW + 'px';
    fxCanvas.style.height = fxH + 'px';
    if (fxCtx) fxCtx.setTransform(fxDpr, 0, 0, fxDpr, 0, 0);
  }

  function seedSnowflakes() {
    const target = fxW < 640 ? 34 : 56;
    snowflakes = [];
    for (let i = 0; i < target; i++) {
      snowflakes.push({
        x: Math.random() * Math.max(320, fxW),
        y: Math.random() * Math.max(480, fxH),
        r: 1.3 + Math.random() * 2.8,
        vy: 16 + Math.random() * 26,
        vx: (Math.random() - 0.5) * 10,
        phase: Math.random() * TWO_PI,
        sway: 10 + Math.random() * 18,
        alpha: 0.25 + Math.random() * 0.5
      });
    }
  }

  function stepFx(ts) {
    fxRaf = 0;
    if (document.hidden || !fxCtx) return;
    const dt = fxLastTs ? Math.min(0.05, (ts - fxLastTs) / 1000) : 0.016;
    fxLastTs = ts;

    fxCtx.clearRect(0, 0, fxW, fxH);

    // Draw subtle drifting snowflakes
    for (let i = 0; i < snowflakes.length; i++) {
      const f = snowflakes[i];
      f.phase += dt * 0.9;
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(f.phase) * f.sway) * dt;
      if (f.y > fxH + 10) {
        f.y = -8;
        f.x = Math.random() * fxW;
      }
      if (f.x < -12) f.x = fxW + 10;
      else if (f.x > fxW + 12) f.x = -10;

      fxCtx.beginPath();
      fxCtx.arc(f.x, f.y, f.r, 0, TWO_PI);
      fxCtx.fillStyle = `rgba(255, 248, 236, ${f.alpha.toFixed(2)})`;
      fxCtx.fill();
    }

    // Draw celebratory festive confetti
    for (let i = confettiPieces.length - 1; i >= 0; i--) {
      const p = confettiPieces[i];
      p.life -= dt;
      if (p.life <= 0 || p.y > fxH + 40) {
        confettiPieces.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= 0.992;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;
      p.tilt += p.vTilt * dt;

      const fade = p.life < 0.7 ? Math.max(0, p.life / 0.7) : 1;
      fxCtx.save();
      fxCtx.globalAlpha = fade;
      fxCtx.translate(p.x, p.y);
      fxCtx.rotate(p.rot);
      fxCtx.scale(1, Math.cos(p.tilt));
      fxCtx.fillStyle = p.color;
      if (p.shape === 'circle') {
        fxCtx.beginPath();
        fxCtx.arc(0, 0, p.w * 0.45, 0, TWO_PI);
        fxCtx.fill();
      } else {
        fxCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      fxCtx.restore();
    }

    fxRaf = requestAnimationFrame(stepFx);
  }

  function startFxLoop() {
    if (!fxRaf && fxCtx && !document.hidden) {
      fxLastTs = 0;
      fxRaf = requestAnimationFrame(stepFx);
    }
  }

  function initSnow(canvasId) {
    const target = typeof canvasId === 'string'
      ? document.getElementById(canvasId)
      : (canvasId || document.getElementById('fxCanvas'));
    if (!target) return false;

    if (fxCanvas === target && fxInited) {
      startFxLoop();
      return true;
    }

    fxCanvas = target;
    fxCtx = fxCanvas.getContext('2d');
    if (!fxCtx) return false;

    resizeFxCanvas();
    seedSnowflakes();

    if (!fxInited) {
      fxInited = true;
      window.addEventListener('resize', resizeFxCanvas, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          if (fxRaf) {
            cancelAnimationFrame(fxRaf);
            fxRaf = 0;
          }
        } else {
          startFxLoop();
        }
      });
    }

    startFxLoop();
    return true;
  }

  function confetti(count) {
    const n = Math.max(12, Math.min(240, Number(count) || 90));
    if (!fxCanvas) {
      const autoEl = document.getElementById('fxCanvas');
      if (autoEl) initSnow(autoEl);
    }
    if (!fxCtx) return;

    const origins = [
      { x: fxW * 0.22, y: fxH * 0.28, angMin: -1.25, angMax: -0.2 },
      { x: fxW * 0.5, y: fxH * 0.2, angMin: -2.5, angMax: -0.65 },
      { x: fxW * 0.78, y: fxH * 0.28, angMin: -2.95, angMax: -1.9 }
    ];

    for (let i = 0; i < n; i++) {
      const o = origins[i % origins.length];
      const ang = o.angMin + Math.random() * (o.angMax - o.angMin);
      const speed = 260 + Math.random() * 440;
      confettiPieces.push({
        x: o.x + (Math.random() - 0.5) * 80,
        y: o.y + (Math.random() - 0.5) * 40,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 60,
        gravity: 460 + Math.random() * 220,
        w: 7 + Math.random() * 7,
        h: 4 + Math.random() * 5,
        rot: Math.random() * TWO_PI,
        vRot: (Math.random() - 0.5) * 9,
        tilt: Math.random() * TWO_PI,
        vTilt: 5 + Math.random() * 7,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        shape: Math.random() < 0.25 ? 'circle' : 'rect',
        life: 2.3 + Math.random() * 1.4
      });
    }
    startFxLoop();
  }

  // ---------- Floating Score Delta Burst (+150 / -30) ----------
  function spawnDelta(targetEl, text, isNeg) {
    const el = typeof targetEl === 'string' ? document.querySelector(targetEl) : targetEl;
    const str = String(text == null ? '' : text).trim();
    if (!str) return;
    const neg = typeof isNeg === 'boolean' ? isNeg : str.startsWith('-');

    let x = window.innerWidth / 2;
    let y = window.innerHeight * 0.24;
    if (el && typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        x = rect.left + rect.width / 2;
        y = rect.top + Math.min(18, rect.height * 0.3);
      }
    }
    x = Math.max(70, Math.min(window.innerWidth - 70, x));
    y = Math.max(76, Math.min(window.innerHeight - 60, y));

    const node = document.createElement('div');
    node.className = 'float-delta' + (neg ? ' is-neg' : '');
    node.textContent = str;
    node.style.left = Math.round(x) + 'px';
    node.style.top = Math.round(y) + 'px';
    document.body.appendChild(node);

    setTimeout(() => {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 1360);
  }

  // ---------- Gift Box Asset Path Helper ----------
  function giftBoxImg(num) {
    const idx = (Math.max(1, Number(num) || 1) - 1) % 5;
    return `/assets/gift-box-${GIFT_STYLES[idx]}.png`;
  }

  // ---------- Synchronized Countdown Helper ----------
  function formatCountdown(timerEndsAt, serverOffsetMs, totalMs) {
    if (!timerEndsAt) {
      return { secsLeft: 0, pct: 0, urgent: false, active: false, remainMs: 0 };
    }
    const offset = Number(serverOffsetMs) || 0;
    const now = Date.now() + offset;
    const remainMs = Math.max(0, Number(timerEndsAt) - now);
    const secsLeft = Math.ceil(remainMs / 1000);
    const denom = Math.max(1000, Number(totalMs) || 20000);
    const pct = Math.max(0, Math.min(100, (remainMs / denom) * 100));
    const active = remainMs > 0;
    const urgent = active && secsLeft <= 5;
    return { secsLeft, pct, urgent, active, remainMs };
  }

  // ---------- HiDPI Canvas Roulette Wheel ----------
  function parseSlice(raw, idx) {
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      const firstSpace = trimmed.indexOf(' ');
      if (firstSpace > 0 && firstSpace <= 4 && /[^\w\u4e00-\u9fff]/.test(trimmed.slice(0, firstSpace))) {
        return {
          icon: trimmed.slice(0, firstSpace),
          label: trimmed.slice(firstSpace + 1).trim(),
          color: WHEEL_PALETTE[idx % WHEEL_PALETTE.length]
        };
      }
      return { icon: '', label: trimmed, color: WHEEL_PALETTE[idx % WHEEL_PALETTE.length] };
    }
    const obj = raw || {};
    const text = String(obj.label || obj.title || obj.name || `#${idx + 1}`).trim();
    const icon = obj.icon || obj.emoji || '';
    // If no separate icon, try splitting leading emoji from label
    if (!icon) {
      const m = text.match(/^(\S{1,4})\s+(.+)$/);
      if (m && /[^\w\u4e00-\u9fff]/.test(m[1])) {
        return { icon: m[1], label: m[2], color: WHEEL_PALETTE[idx % WHEEL_PALETTE.length] };
      }
    }
    return {
      icon,
      label: text,
      color: WHEEL_PALETTE[idx % WHEEL_PALETTE.length]
    };
  }

  function isLightHex(hex) {
    return hex.toUpperCase() === '#D49B35' || hex.toUpperCase() === '#E5A93B';
  }

  function wrapLabel(text, maxCharsPerLine) {
    const clean = String(text || '').trim();
    if (clean.length <= maxCharsPerLine) return [clean];
    const line1 = clean.slice(0, maxCharsPerLine);
    const rest = clean.slice(maxCharsPerLine);
    return rest.length > maxCharsPerLine
      ? [line1, rest.slice(0, maxCharsPerLine - 1) + '…']
      : [line1, rest];
  }

  function drawWheel(canvas, slices, angleRad, pointerKick) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const list = Array.isArray(slices) && slices.length ? slices : ['聖誕驚喜'];
    const n = list.length;
    const ang = Number(angleRad) || 0;
    const kick = Number(pointerKick) || 0;

    // HiDPI crisp sizing
    const rect = canvas.getBoundingClientRect();
    const cssSize = Math.max(220, Math.round(Math.min(rect.width || 420, rect.height || rect.width || 420)));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetPx = Math.round(cssSize * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssSize, cssSize);

    const cx = cssSize / 2;
    const cy = cssSize / 2 + 6; // slight downward shift for 12 o'clock pointer room
    const outerR = cssSize * 0.455;
    const rimWidth = Math.max(16, cssSize * 0.055);
    const wheelR = outerR - rimWidth;
    const sliceArc = TWO_PI / n;

    // Soft drop shadow beneath wheel
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + 5, outerR + 2, 0, TWO_PI);
    ctx.fillStyle = 'rgba(4, 14, 10, 0.45)';
    ctx.fill();
    ctx.restore();

    // Wooden carved outer rim
    const rimGrad = ctx.createRadialGradient(cx, cy, wheelR, cx, cy, outerR);
    rimGrad.addColorStop(0, '#4E2C1B');
    rimGrad.addColorStop(0.55, '#3A1F12');
    rimGrad.addColorStop(0.88, '#6B3E26');
    rimGrad.addColorStop(1, '#26130A');
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, TWO_PI);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Outer & inner brass trim rings
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - 1.5, 0, TWO_PI);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#E5A93B';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, wheelR + 1.5, 0, TWO_PI);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#F6C860';
    ctx.stroke();

    // Chasing warm fairy bulbs around wooden rim
    const bulbCount = Math.max(16, n * 3);
    const bulbOrbitR = wheelR + rimWidth * 0.5;
    const chasePhase = Math.floor(Math.abs(ang) * 5 + Date.now() / 360);
    for (let b = 0; b < bulbCount; b++) {
      const ba = (b / bulbCount) * TWO_PI - Math.PI / 2;
      const bx = cx + Math.cos(ba) * bulbOrbitR;
      const by = cy + Math.sin(ba) * bulbOrbitR;
      const lit = (b + chasePhase) % 2 === 0;
      ctx.beginPath();
      ctx.arc(bx, by, lit ? 4.3 : 3.2, 0, TWO_PI);
      ctx.fillStyle = lit ? '#FFF4C4' : '#A67A34';
      ctx.fill();
      if (lit) {
        ctx.beginPath();
        ctx.arc(bx, by, 7.5, 0, TWO_PI);
        ctx.fillStyle = 'rgba(246, 200, 96, 0.35)';
        ctx.fill();
      }
    }

    // Draw slices (slice 0 starts at ang - PI/2, going clockwise)
    for (let i = 0; i < n; i++) {
      const s = parseSlice(list[i], i);
      const a0 = ang + i * sliceArc - Math.PI / 2;
      const a1 = a0 + sliceArc;
      const mid = (a0 + a1) / 2;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, wheelR, a0, a1);
      ctx.closePath();

      const wGrad = ctx.createRadialGradient(cx, cy, wheelR * 0.14, cx, cy, wheelR);
      wGrad.addColorStop(0, s.color);
      wGrad.addColorStop(1, s.color);
      ctx.fillStyle = wGrad;
      ctx.fill();

      // Subtle inner satin vignette on wedge
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, wheelR, a0, a1);
      ctx.closePath();
      const shade = ctx.createRadialGradient(cx, cy, wheelR * 0.55, cx, cy, wheelR);
      shade.addColorStop(0, 'rgba(255,255,255,0.06)');
      shade.addColorStop(1, 'rgba(0,0,0,0.18)');
      ctx.fillStyle = shade;
      ctx.fill();

      // Golden divider spoke
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a0) * wheelR, cy + Math.sin(a0) * wheelR);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#F6C860';
      ctx.stroke();

      // Radial text + emoji/icon drawn cleanly onto slice
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(mid);

      const lightBg = isLightHex(s.color);
      const inkColor = lightBg ? '#241712' : '#FFF8EC';
      const fontSize = Math.max(11, Math.min(17, Math.round(wheelR * (n <= 6 ? 0.105 : 0.088))));

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (s.icon) {
        ctx.font = `${Math.round(fontSize * 1.4)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
        ctx.fillText(s.icon, wheelR * 0.78, 0);
      }

      const maxChars = n <= 6 ? 6 : 5;
      const lines = wrapLabel(s.label, maxChars);
      ctx.font = `900 ${fontSize}px "PingFang TC", "Microsoft JhengHei", "Noto Sans TC", sans-serif`;
      ctx.fillStyle = inkColor;
      if (!lightBg) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 3;
      }
      const textR = s.icon ? wheelR * 0.50 : wheelR * 0.62;
      const lineStep = fontSize * 1.18;
      lines.forEach((line, li) => {
        const yOff = (li - (lines.length - 1) / 2) * lineStep;
        ctx.fillText(line, textR, yOff, wheelR * 0.46);
      });

      ctx.restore();
    }

    // Brass pegs at slice boundaries
    for (let i = 0; i < n; i++) {
      const a0 = ang + i * sliceArc - Math.PI / 2;
      const px = cx + Math.cos(a0) * (wheelR - 5);
      const py = cy + Math.sin(a0) * (wheelR - 5);
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, TWO_PI);
      ctx.fillStyle = '#FFF3C4';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#8F5B10';
      ctx.stroke();
    }

    // Ornate Brass Center Hub Cap
    const hubR = Math.max(24, wheelR * 0.21);
    const hubGrad = ctx.createRadialGradient(cx - hubR * 0.3, cy - hubR * 0.3, 3, cx, cy, hubR);
    hubGrad.addColorStop(0, '#FFF5CC');
    hubGrad.addColorStop(0.55, '#E5A93B');
    hubGrad.addColorStop(1, '#8E5B12');
    ctx.beginPath();
    ctx.arc(cx, cy, hubR, 0, TWO_PI);
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#3A1F12';
    ctx.stroke();

    // Inner crimson seal + golden star
    ctx.beginPath();
    ctx.arc(cx, cy, hubR * 0.68, 0, TWO_PI);
    ctx.fillStyle = '#C82333';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#FCE196';
    ctx.stroke();

    ctx.fillStyle = '#FFF4C4';
    ctx.font = `900 ${Math.round(hubR * 0.85)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', cx, cy + 1);

    // Animated Top Pointer (12 o'clock)
    const ptrPivotY = cy - outerR - 4;
    const ptrLen = Math.max(28, cssSize * 0.088);
    const ptrHalfW = Math.max(13, cssSize * 0.036);

    ctx.save();
    ctx.translate(cx, ptrPivotY);
    ctx.rotate(kick);

    ctx.beginPath();
    ctx.moveTo(0, ptrLen);
    ctx.lineTo(-ptrHalfW, 0);
    ctx.lineTo(ptrHalfW, 0);
    ctx.closePath();
    const ptrGrad = ctx.createLinearGradient(0, 0, 0, ptrLen);
    ptrGrad.addColorStop(0, '#E83A4B');
    ptrGrad.addColorStop(1, '#9E1320');
    ctx.fillStyle = ptrGrad;
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 6;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#F6C860';
    ctx.stroke();

    // Brass pivot rivet
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, 2, 7.5, 0, TWO_PI);
    ctx.fillStyle = '#F6C860';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#5E380B';
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  function spinWheel(canvas, slices, targetIdx, onDone) {
    if (!canvas) {
      if (typeof onDone === 'function') onDone(targetIdx);
      return { cancel() {}, isSpinning() { return false; }, getAngle() { return 0; } };
    }

    // Cancel any existing spin running on this canvas
    if (canvas._fxSpinCtrl && typeof canvas._fxSpinCtrl.cancel === 'function') {
      canvas._fxSpinCtrl.cancel();
    }

    const list = Array.isArray(slices) && slices.length ? slices : ['聖誕驚喜'];
    const n = list.length;
    const safeIdx = ((Math.floor(Number(targetIdx) || 0) % n) + n) % n;
    const sliceArc = TWO_PI / n;

    const startAngle = Number(canvas._fxWheelAngle) || 0;
    // Slight organic landing offset within +-22% of slice center
    const jitter = (Math.random() - 0.5) * sliceArc * 0.42;
    const desiredMod = (TWO_PI - (((safeIdx + 0.5) * sliceArc + jitter) % TWO_PI) + TWO_PI) % TWO_PI;
    const currentMod = ((startAngle % TWO_PI) + TWO_PI) % TWO_PI;
    const forwardDelta = (desiredMod - currentMod + TWO_PI) % TWO_PI;
    const extraSpins = 6;
    const endAngle = startAngle + extraSpins * TWO_PI + forwardDelta;

    const durationMs = 3800;
    let startTs = 0;
    let rafId = 0;
    let cancelled = false;
    let spinning = true;
    let pointerKick = 0;

    function sliceIndexAt(a) {
      const local = (((-a) % TWO_PI) + TWO_PI) % TWO_PI;
      return Math.floor(local / sliceArc) % n;
    }

    let lastSlice = sliceIndexAt(startAngle);

    function frame(ts) {
      if (cancelled) return;
      if (!startTs) startTs = ts;
      const elapsed = ts - startTs;
      const t = Math.min(1, elapsed / durationMs);
      // Smooth cubic-out deceleration
      const eased = 1 - Math.pow(1 - t, 3);
      const curAngle = startAngle + (endAngle - startAngle) * eased;
      canvas._fxWheelAngle = curAngle;

      const curSlice = sliceIndexAt(curAngle);
      if (curSlice !== lastSlice) {
        lastSlice = curSlice;
        pointerKick = -0.44;
        if (window.SFX && typeof window.SFX.play === 'function') {
          window.SFX.play('peg');
        }
      } else {
        pointerKick *= 0.8;
        if (Math.abs(pointerKick) < 0.01) pointerKick = 0;
      }

      drawWheel(canvas, list, curAngle, pointerKick);

      if (t < 1) {
        rafId = requestAnimationFrame(frame);
      } else {
        spinning = false;
        canvas._fxWheelAngle = endAngle;
        drawWheel(canvas, list, endAngle, 0);
        if (typeof onDone === 'function') {
          try { onDone(safeIdx, list[safeIdx]); } catch (_) {}
        }
      }
    }

    rafId = requestAnimationFrame(frame);

    const ctrl = {
      cancel() {
        cancelled = true;
        spinning = false;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      isSpinning() { return spinning; },
      getAngle() { return Number(canvas._fxWheelAngle) || 0; }
    };

    canvas._fxSpinCtrl = ctrl;
    return ctrl;
  }

  window.FX = {
    initSnow,
    confetti,
    spawnDelta,
    giftBoxImg,
    formatCountdown,
    drawWheel,
    spinWheel
  };
})();
