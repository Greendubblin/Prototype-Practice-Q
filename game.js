// ---------- Grumpy Cat Run: a small endless-runner mini game ----------
// Opened from the 😾 header button (#game). Jump over pill bottles and book stacks,
// duck under flying syringes. Best score is saved in this browser only (S.catBest).
const GAME_H = 200, GROUND = 172, CAT_X = 46;
let G = null; // running game state

function showGame() {
  app().innerHTML = `
    <div class="game-page">
      <div class="game-top">
        <a class="button small" href="#" id="game-back">← Back</a>
        <h2>Grumpy Cat Run</h2>
      </div>
      <div class="game-wrap"><canvas id="game-canvas" aria-label="Grumpy Cat Run game"></canvas></div>
      <div class="game-pad">
        <button type="button" id="g-jump" class="primary">⬆ Jump</button>
        <button type="button" id="g-duck">⬇ Duck</button>
      </div>
      <p class="muted small game-help"><span class="g-keys">Press <b>Space</b> or <b>↑</b> to jump (hold to jump higher), <b>↓</b> to duck.</span><span class="g-touch">Tap the game to jump, hold <b>Duck</b> to slide under syringes.</span> Your best score is saved on this device.</p>
    </div>`;
  const c = $("#game-canvas");
  G = {
    c, ctx: c.getContext("2d"), state: "ready", t: 0, last: 0, raf: 0,
    best: S.catBest || 0, colors: null, catImg: new Image(),
  };
  G.catImg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(GRUMPY_CAT.replace('class="cat" ', 'xmlns="http://www.w3.org/2000/svg" '));
  resetGame();
  sizeGame();

  const press = (e) => { e.preventDefault(); gameJumpDown(); };
  const release = (e) => { e.preventDefault(); gameJumpUp(); };
  c.addEventListener("pointerdown", press);
  c.addEventListener("pointerup", release);
  c.addEventListener("pointercancel", release);
  const jb = $("#g-jump"), db = $("#g-duck");
  jb.addEventListener("pointerdown", press); jb.addEventListener("pointerup", release); jb.addEventListener("pointercancel", release);
  db.addEventListener("pointerdown", (e) => { e.preventDefault(); G.duckHeld = true; if (G.state !== "play") gameJumpDown(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => db.addEventListener(ev, () => { if (G) G.duckHeld = false; }));
  [jb, db].forEach((b) => b.addEventListener("contextmenu", (e) => e.preventDefault()));
  G.raf = requestAnimationFrame(gameFrame);
}

function stopGame() {
  if (!G) return;
  cancelAnimationFrame(G.raf);
  G = null;
}

function resetGame() {
  Object.assign(G, {
    y: 0, vy: 0, onGround: true, jumpHeld: false, duckKey: false, duckHeld: false,
    speed: 300, dist: 0, score: 0, obs: [], nextGap: 380, flashUntil: 0, deco: G.deco || [], groundOff: 0,
  });
  if (!G.deco.length) for (let i = 0; i < 5; i++) G.deco.push({ x: Math.random() * 700, y: 20 + Math.random() * 70, k: Math.random() < 0.5 ? "plus" : "cloud", s: 0.6 + Math.random() * 0.6 });
}

function sizeGame() {
  if (!G) return;
  const c = G.c, w = c.parentElement.clientWidth;
  const cssH = Math.round(Math.min(300, Math.max(190, w * 0.42)));
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  c.style.height = cssH + "px";
  c.width = Math.round(w * dpr); c.height = Math.round(cssH * dpr);
  G.scale = (cssH / GAME_H) * dpr;
  G.W = w / (cssH / GAME_H); // world width in game units
  readGameColors();
}

function readGameColors() {
  const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
  const dark = document.documentElement.dataset.theme === "dark";
  G.colors = { bg: v("--card"), text: v("--text"), muted: v("--muted"), accent: v("--accent"), soft: v("--accent-soft"), border: v("--border"), dark };
}

// ----- input -----
function gameJumpDown() {
  if (!G) return;
  if (G.state === "ready" || G.state === "paused") { G.state = "play"; G.last = 0; }
  else if (G.state === "over") { if (performance.now() - G.overAt < 450) return; resetGame(); G.state = "play"; G.last = 0; return; }
  G.jumpHeld = true;
  if (G.onGround && !gameDucking()) { G.vy = -640; G.onGround = false; gameBlip(); }
}
function gameJumpUp() { if (G) { G.jumpHeld = false; if (G.vy < -380) G.vy = -380; } }
const gameDucking = () => G && (G.duckKey || G.duckHeld);

function onGameKey(e) {
  if (!G || e.target.matches("input, select, textarea") || $("#modal")) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const down = e.type === "keydown";
  if (e.key === " " || e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
    e.preventDefault();
    if (down) { if (!e.repeat) gameJumpDown(); } else gameJumpUp();
  } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
    e.preventDefault();
    G.duckKey = down;
  } else if (e.key === "Escape" && down) location.hash = "";
}
document.addEventListener("keydown", onGameKey);
document.addEventListener("keyup", onGameKey);
window.addEventListener("resize", () => { if (G) { sizeGame(); if (G.state !== "play") drawGame(); } });
document.addEventListener("visibilitychange", () => { if (G && document.hidden && G.state === "play") G.state = "paused"; });
new MutationObserver(() => { if (G) readGameColors(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

// ----- sounds (follow the header sound toggle) -----
function gameTone(f, len, type = "square", vol = 0.05) {
  if (S.sound === false) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(f * 1.6, t0 + len);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    o.connect(g); g.connect(audioCtx.destination); o.start(t0); o.stop(t0 + len + 0.02);
  } catch (e) {}
}
const gameBlip = () => gameTone(520, 0.09, "triangle", 0.09);

// ----- game loop -----
function gameFrame(now) {
  if (!G || !G.c.isConnected) { G = null; return; }
  const dt = G.last ? Math.min(0.034, (now - G.last) / 1000) : 0;
  G.last = now;
  if (G.state === "play") updateGame(dt, now);
  drawGame(now);
  G.raf = requestAnimationFrame(gameFrame);
}

function catBox() {
  const duck = gameDucking() && G.onGround;
  return duck ? { x: CAT_X + 2, y: GROUND - 24, w: 52, h: 24 } : { x: CAT_X + 4, y: GROUND - 44 + G.y, w: 42, h: 42 };
}

function updateGame(dt, now) {
  G.t += dt;
  G.speed = Math.min(760, 300 + G.dist / 42);
  const dx = G.speed * dt;
  G.dist += dx;
  const sc = Math.floor(G.dist / 40);
  if (Math.floor(sc / 100) > Math.floor(G.score / 100)) { G.flashUntil = now + 900; gameTone(880, 0.12, "triangle", 0.07); }
  G.score = sc;

  // cat physics: holding jump floats a little, ducking in the air drops fast
  if (!G.onGround) {
    let grav = G.jumpHeld && G.vy < 0 ? 1500 : 2400;
    if (gameDucking()) grav = 5200;
    G.vy += grav * dt; G.y += G.vy * dt;
    if (G.y >= 0) { G.y = 0; G.vy = 0; G.onGround = true; }
  }

  // obstacles
  G.obs.forEach((o) => (o.x -= dx * (o.fly ? 1.12 : 1)));
  G.obs = G.obs.filter((o) => o.x + o.w > -20);
  G.nextGap -= dx;
  if (G.nextGap <= 0) {
    G.obs.push(makeObstacle());
    const minGap = 260 + G.speed * 0.42;
    G.nextGap = minGap + Math.random() * (minGap * 0.9);
  }
  G.deco.forEach((d) => { d.x -= dx * 0.18 * d.s; if (d.x < -40) { d.x = G.W + 20 + Math.random() * 200; d.y = 20 + Math.random() * 70; } });
  G.groundOff = (G.groundOff + dx) % 24;

  // collision with a little forgiveness
  const b = catBox(), pad = 5;
  for (const o of G.obs) {
    if (b.x + pad < o.x + o.w - pad && b.x + b.w - pad > o.x + pad && b.y + pad < o.y + o.h - 2 && b.y + b.h - pad > o.y + 2) {
      G.state = "over"; G.overAt = now; G.jumpHeld = false;
      G.newBest = G.best > 0 && G.score > G.best;
      if (G.score > G.best) { G.best = G.score; G.newBest = true; S.catBest = G.best; save(); }
      playWrong();
      return;
    }
  }
}

function makeObstacle() {
  const x = G.W + 20, r = Math.random();
  if (G.score > 220 && r < 0.28) {
    // flying syringe at one of three heights: low (jump), middle (duck), high (run under)
    const lane = [GROUND - 20, GROUND - 38, GROUND - 74][Math.floor(Math.random() * 3)];
    return { kind: "syringe", fly: true, x, y: lane - 8, w: 46, h: 14 };
  }
  if (r < 0.55) {
    const big = G.score > 120 && Math.random() < 0.4;
    return { kind: "pill", x, y: GROUND - (big ? 40 : 30), w: big ? 22 : 18, h: big ? 40 : 30 };
  }
  if (r < 0.8) {
    const n = 1 + Math.floor(Math.random() * Math.min(3, 1 + G.score / 150));
    return { kind: "books", x, y: GROUND - n * 11, w: 34, h: n * 11, n, hues: Array.from({ length: n }, () => Math.floor(Math.random() * 4)) };
  }
  const n = G.score > 300 && Math.random() < 0.5 ? 3 : 2;
  return { kind: "pills", x, y: GROUND - 22, w: 16 * n + 2, h: 22, n };
}

// ----- drawing -----
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

function drawGame(now = performance.now()) {
  const { ctx, colors: C } = G;
  ctx.setTransform(G.scale, 0, 0, G.scale, 0, 0);
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, G.W, GAME_H);

  // background: soft clouds and little medical crosses
  G.deco.forEach((d) => {
    ctx.globalAlpha = C.dark ? 0.35 : 0.55;
    if (d.k === "cloud") {
      ctx.fillStyle = C.soft;
      ctx.beginPath(); ctx.ellipse(d.x, d.y, 22 * d.s, 8 * d.s, 0, 0, 7); ctx.ellipse(d.x + 10 * d.s, d.y - 5 * d.s, 12 * d.s, 8 * d.s, 0, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = C.accent; const s = 6 * d.s;
      ctx.fillRect(d.x - s / 2, d.y - s * 1.5, s, s * 3); ctx.fillRect(d.x - s * 1.5, d.y - s / 2, s * 3, s);
    }
  });
  ctx.globalAlpha = 1;

  // ground
  ctx.strokeStyle = C.muted; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, GROUND + 0.5); ctx.lineTo(G.W, GROUND + 0.5); ctx.stroke();
  ctx.strokeStyle = C.border; ctx.lineWidth = 2;
  for (let x = -G.groundOff; x < G.W; x += 24) { ctx.beginPath(); ctx.moveTo(x, GROUND + 9); ctx.lineTo(x + 8, GROUND + 9); ctx.stroke(); }
  for (let x = -G.groundOff * 1.0 + 13; x < G.W; x += 48) { ctx.beginPath(); ctx.moveTo(x, GROUND + 18); ctx.lineTo(x + 4, GROUND + 18); ctx.stroke(); }

  G.obs.forEach((o) => drawObstacle(ctx, o, C));
  drawCat(ctx, C, now);

  // HUD
  ctx.textBaseline = "top"; ctx.textAlign = "right";
  const flash = now < G.flashUntil && Math.floor(now / 150) % 2 === 0;
  ctx.font = '700 15px "Inter", system-ui, sans-serif';
  ctx.fillStyle = flash ? C.accent : C.text;
  ctx.fillText(String(G.score).padStart(5, "0"), G.W - 12, 12);
  ctx.font = '600 11px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.muted;
  ctx.fillText("BEST " + String(G.best).padStart(5, "0"), G.W - 12, 32);

  if (G.state !== "play") {
    ctx.textAlign = "center"; ctx.fillStyle = C.text;
    const mid = G.W / 2;
    if (G.state === "over") {
      ctx.font = '800 22px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.accent;
      ctx.fillText(G.newBest ? "New best score!" : "Hmph. Game over", mid, 44);
      ctx.font = '500 13px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.text;
      ctx.fillText("Score " + G.score + "  ·  tap or press Space to try again", mid, 76);
    } else {
      ctx.font = '800 22px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.accent;
      ctx.fillText(G.state === "paused" ? "Paused" : "Grumpy Cat Run", mid, 44);
      ctx.font = '500 13px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.text;
      ctx.fillText(G.state === "paused" ? "Tap or press Space to keep going" : "Tap or press Space to start", mid, 76);
    }
  }
}

function drawCat(ctx, C, now) {
  const duck = gameDucking() && G.onGround, run = G.state === "play";
  const fur = "#55515c", line = "#2b2733";
  const baseY = GROUND + G.y;
  const step = run && G.onGround ? Math.floor(G.dist / 22) % 2 : 0;
  const bob = run && G.onGround && !duck ? (step ? -1 : 0) : 0;
  ctx.lineJoin = "round"; ctx.lineCap = "round";

  const bodyCx = CAT_X + (duck ? 22 : 20), bodyCy = baseY - (duck ? 9 : 15) + bob, rx = duck ? 22 : 18, ry = duck ? 8 : 10;
  // tail
  ctx.strokeStyle = line; ctx.lineWidth = 6;
  const tail = () => { ctx.beginPath(); ctx.moveTo(bodyCx - rx + 3, bodyCy - 2); ctx.quadraticCurveTo(bodyCx - rx - 10, bodyCy - (duck ? 4 : 10) - (step ? 3 : 0), bodyCx - rx - 6, bodyCy - (duck ? 12 : 22)); ctx.stroke(); };
  tail(); ctx.strokeStyle = fur; ctx.lineWidth = 3.5; tail();
  // legs
  const legs = duck ? [6, 32] : [4, 14, 26, 34];
  legs.forEach((lx, i) => {
    let off = 0;
    if (run && G.onGround) off = ((i + step) % 2 ? 4 : -3);
    if (!G.onGround) off = i < 2 ? -5 : 5;
    const x0 = CAT_X + lx + 2, y0 = bodyCy + ry - 3, y1 = baseY - 1;
    ctx.strokeStyle = line; ctx.lineWidth = 5.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + off, G.onGround ? y1 : y1 - 4); ctx.stroke();
    ctx.strokeStyle = fur; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + off, G.onGround ? y1 : y1 - 4); ctx.stroke();
  });
  // body
  ctx.fillStyle = fur; ctx.strokeStyle = line; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(bodyCx, bodyCy, rx, ry, 0, 0, 7); ctx.fill(); ctx.stroke();
  // head: the same grumpy cat face as the update notice
  const hs = duck ? 28 : 32;
  const hx = duck ? CAT_X + 30 : CAT_X + 22, hy = duck ? baseY - 30 : baseY - 46 + bob;
  if (G.catImg.complete && G.catImg.naturalWidth) ctx.drawImage(G.catImg, hx, hy, hs, hs);
  else { ctx.fillStyle = fur; ctx.beginPath(); ctx.arc(hx + hs / 2, hy + hs / 2, hs / 2.3, 0, 7); ctx.fill(); }
  // dizzy marks when caught
  if (G.state === "over") {
    ctx.strokeStyle = C.accent; ctx.lineWidth = 1.8;
    [[hx + hs - 2, hy + 2], [hx + hs + 5, hy + 9]].forEach(([x, y]) => { ctx.beginPath(); ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); ctx.stroke(); });
  }
}

const BOOK_COLORS = ["#ff5a5f", "#5aa9e6", "#f4b942", "#7bc47f"];
function drawObstacle(ctx, o, C) {
  const line = C.dark ? "#1b1a19" : "#4a3b3b";
  ctx.lineWidth = 1.4; ctx.strokeStyle = line; ctx.lineJoin = "round";
  if (o.kind === "pill") {
    // orange pharmacy bottle with a white cap and label
    rr(ctx, o.x, o.y + 7, o.w, o.h - 7, 3); ctx.fillStyle = "#f59e3b"; ctx.globalAlpha = 0.95; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
    rr(ctx, o.x - 1.5, o.y, o.w + 3, 8, 2); ctx.fillStyle = "#fffaf5"; ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fffaf5"; ctx.fillRect(o.x + 2, o.y + o.h * 0.45, o.w - 4, o.h * 0.3);
    ctx.fillStyle = C.accent; ctx.fillRect(o.x + o.w / 2 - 1, o.y + o.h * 0.48, 2, o.h * 0.24); ctx.fillRect(o.x + o.w / 2 - 4, o.y + o.h * 0.6 - 1, 8, 2);
  } else if (o.kind === "books") {
    for (let i = 0; i < o.n; i++) {
      const y = o.y + o.h - (i + 1) * 11, shift = i % 2 ? 3 : 0;
      rr(ctx, o.x + shift, y, o.w - 3, 10.5, 2); ctx.fillStyle = BOOK_COLORS[o.hues[i]]; ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fffaf5"; ctx.fillRect(o.x + shift + o.w - 9, y + 2, 4, 6.5);
      ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.fillRect(o.x + shift + 5, y + 4.5, 12, 1.5);
    }
  } else if (o.kind === "pills") {
    for (let i = 0; i < o.n; i++) {
      const x = o.x + 1 + i * 16, cx = x + 7;
      ctx.save(); ctx.translate(cx, o.y + 11); ctx.rotate(i % 2 ? 0.25 : -0.25);
      rr(ctx, -6, -11, 12, 22, 6); ctx.fillStyle = "#fffaf5"; ctx.fill();
      ctx.save(); ctx.clip(); ctx.fillStyle = i % 2 ? "#5aa9e6" : C.accent; ctx.fillRect(-6, -11, 12, 11); ctx.restore();
      rr(ctx, -6, -11, 12, 22, 6); ctx.stroke(); ctx.restore();
    }
  } else if (o.kind === "syringe") {
    const y = o.y + o.h / 2;
    ctx.strokeStyle = line; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(o.x, y); ctx.lineTo(o.x + 9, y); ctx.stroke(); // needle
    rr(ctx, o.x + 9, y - 5, 24, 10, 2); ctx.fillStyle = C.dark ? "#cfe8f7" : "#e6f4fd"; ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#5aa9e6"; ctx.fillRect(o.x + 10, y - 4, 11, 8);
    ctx.strokeStyle = line; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(o.x + 14 + k * 5, y - 5); ctx.lineTo(o.x + 14 + k * 5, y - 1); ctx.stroke(); }
    ctx.fillStyle = C.accent; ctx.fillRect(o.x + 33, y - 7, 3, 14); // flange
    ctx.fillStyle = line; ctx.fillRect(o.x + 36, y - 1.2, 7, 2.4); rr(ctx, o.x + 43, y - 4, 3, 8, 1); ctx.fill();
  }
}
