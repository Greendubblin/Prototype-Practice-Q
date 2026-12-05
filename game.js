// ---------- Grumpy Cat Run: a small endless-runner mini game ----------
// Opened from the 😾 header button (#game). Pixel-art orange tabby jumps over pill bottles and book stacks,
// duck under flying syringes. Best score is saved in this browser only (S.catBest).
const GAME_H = 200, GROUND = 172, CAT_X = 46;
let G = null; // running game state

function showGame() {
  app().innerHTML = `
    <div class="game-page">
      <div class="game-top">
        <a class="button small" href="#game" id="game-back">← Games</a>
        <h2>Grumpy Cat Run</h2>
      </div>
      <div class="game-layout">
        <div class="game-main">
          <div class="game-wrap"><canvas id="game-canvas" aria-label="Grumpy Cat Run game"></canvas></div>
          <div class="game-pad">
            <button type="button" id="g-jump" class="primary">⬆ Jump</button>
            <button type="button" id="g-duck">⬇ Duck</button>
          </div>
        </div>
        ${gameGuide([["👆 Tap", "Tap the game or the Jump button to jump"], ["⬇ Duck", "Hold Duck to slide under flying syringes"], ["Space ↑", "Jump on a keyboard (hold to jump higher)"], ["↓", "Duck on a keyboard"], ["💊 📚", "Jump over pill bottles and books"]])}
      </div>
    </div>`;
  const c = $("#game-canvas");
  G = {
    c, ctx: c.getContext("2d"), state: "ready", t: 0, last: 0, raf: 0,
    best: S.catBest || 0, colors: null,
  };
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
  } else if (e.key === "Escape" && down) location.hash = "game";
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
      if (G.score > G.best) { G.best = G.score; S.catBest = G.best; save(); }
      playWrong();
      return;
    }
  }
}

// ----- pixel art -----
// Everything is drawn on a small low-resolution canvas (1 pixel = PX game units) and scaled up
// with smoothing off, so the whole scene is crisp pixel art. Sprites are built from colour codes;
// a dark outline is added around every sprite automatically.
const PX = 2;
const PAL = {
  o: "#f29a45", d: "#cf6a2c", c: "#fde6c4", p: "#f4a3a0", k: "#2a2233", w: "#ffffff",
  r: "#ff5a5f", y: "#f6a740", b: "#d9f0fb", B: "#5aa9e6", g: "#9b97a6", G: "#7bc47f", Y: "#f4c542", P: "#b28be0",
};
function makeSprite(w, h, paint, outline = true) {
  const g = Array.from({ length: h }, () => Array(w).fill("."));
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) g[y][x] = c; };
  const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c); };
  paint(set, rect);
  if (outline) {
    const filled = (x, y) => x >= 0 && y >= 0 && x < w && y < h && g[y][x] !== "." && g[y][x] !== "_";
    const add = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (g[y][x] === "." && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) add.push([x, y]);
    add.forEach(([x, y]) => (g[y][x] = "k"));
  }
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const cx = cv.getContext("2d");
  g.forEach((row, y) => row.forEach((c, x) => { if (PAL[c]) { cx.fillStyle = PAL[c]; cx.fillRect(x, y, 1, 1); } }));
  return cv;
}

// Orange tabby cat, facing right. pose: run (frames 0-2), jump, duck.
function catSprite(pose, step = 0) {
  return makeSprite(32, 24, (set, rect) => {
    const duck = pose === "duck";
    const [bx0, by0, bx1, by1] = duck ? [6, 15, 23, 20] : [8, 9, 22, 16];
    const hx = duck ? 21 : 20, hy = duck ? 11 : 4;
    // tail (behind the body)
    const tail = duck ? [[5, 16], [4, 15], [3, 15], [2, 14], [1, 14]]
      : [[7, 10], [6, 9], [5, 8], [5, 7], [4, 6], [4, 5], [4 + (step === 1 ? 1 : 0), 4], [5 + (step === 1 ? 1 : 0), 3]];
    tail.forEach(([x, y], i) => { const c = i >= tail.length - 2 ? "d" : "o"; set(x, y, c); set(x + 1, y, c); });
    if (duck) { set(1, 15, "o"); }
    // legs: far legs darker, drawn first
    const legTop = by1 + 1, foot = 22;
    const leg = (x, dx, c, top = legTop, bot = foot) => {
      for (let y = top; y <= bot; y++) { const s = y >= bot - 2 ? dx : 0; set(x + s, y, c); set(x + s + 1, y, c); }
    };
    if (duck) { leg(7, -1, "d", 21, 22); leg(19, 1, "d", 21, 22); leg(10, -1, "o", 21, 22); leg(22, 1, "o", 21, 22); }
    else if (pose === "jump") { leg(11, -2, "d", legTop, 20); leg(18, 2, "d", legTop, 20); leg(8, -2, "o", legTop, 21); leg(20, 2, "o", legTop, 21); }
    else {
      const F = [
        [[12, 0], [18, 1], [8, -1], [21, 1]],   // stride
        [[10, 0], [20, 0], [9, 0], [19, 0]],    // passing
        [[8, -1], [21, 1], [12, 0], [18, 0]],   // other stride
      ][step % 3];
      leg(F[0][0], F[0][1], "d"); leg(F[1][0], F[1][1], "d"); leg(F[2][0], F[2][1], "o"); leg(F[3][0], F[3][1], "o");
    }
    // body with tabby stripes and a cream chest
    rect(bx0, by0, bx1, by1, "o"); set(bx0, by0, "."); set(bx0, by1, ".");
    [bx0 + 3, bx0 + 6, bx0 + 9].forEach((s) => { set(s, by0, "d"); set(s, by0 + 1, "d"); set(s + 1, by0 + 2, "d"); set(s + 1, by0 + 3, "d"); });
    rect(bx1 - 1, by1 - 3, bx1 + 1, by1, "c");
    // head
    rect(hx, hy, hx + 9, hy + 8, "o"); set(hx, hy, "."); set(hx + 9, hy, "."); set(hx + 9, hy + 8, ".");
    set(hx + 1, hy - 3, "o"); set(hx + 1, hy - 2, "o"); set(hx + 2, hy - 2, "p"); rect(hx + 1, hy - 1, hx + 3, hy - 1, "o"); set(hx + 2, hy - 1, "p");
    set(hx + 8, hy - 3, "o"); set(hx + 8, hy - 2, "o"); set(hx + 7, hy - 2, "p"); rect(hx + 6, hy - 1, hx + 8, hy - 1, "o"); set(hx + 7, hy - 1, "p");
    set(hx + 3, hy, "d"); set(hx + 5, hy, "d"); set(hx + 5, hy + 1, "d"); set(hx + 7, hy, "d"); set(hx + 1, hy + 4, "d"); set(hx + 1, hy + 5, "d");
    rect(hx + 3, hy + 5, hx + 8, hy + 7, "c"); set(hx + 2, hy + 6, "c"); set(hx + 2, hy + 7, "c");
    // eyes, nose and a grumpy little mouth
    rect(hx + 3, hy + 3, hx + 4, hy + 4, "k"); set(hx + 3, hy + 3, "w");
    rect(hx + 7, hy + 3, hx + 8, hy + 4, "k"); set(hx + 7, hy + 3, "w");
    set(hx + 5, hy + 5, "p"); set(hx + 6, hy + 5, "p");
    set(hx + 4, hy + 7, "k"); set(hx + 5, hy + 6, "k"); set(hx + 6, hy + 6, "k"); set(hx + 7, hy + 7, "k");
  });
}

// obstacles
function bottleSprite(big) {
  const w = big ? 11 : 9, h = big ? 20 : 15;
  return makeSprite(w + 2, h + 2, (set, rect) => {
    rect(1, 1, w, 3, "w"); rect(2, 4, w - 1, h, "y");
    const ly = Math.round(h * 0.45);
    rect(3, ly, w - 2, ly + 5, "w");
    const mx = Math.floor((w + 1) / 2);
    rect(mx, ly + 1, mx, ly + 4, "r"); rect(mx - 1, ly + 2, mx + 1, ly + 3, "r"); set(mx + 1, ly + 1, "w");
    set(w - 2, 5, "c"); set(w - 2, 6, "c");
  });
}
function booksSprite(n, hues) {
  const cols = ["r", "B", "Y", "G", "P"];
  return makeSprite(19, n * 6 + 1, (set, rect) => {
    for (let i = 0; i < n; i++) {
      const y = n * 6 - (i + 1) * 6 + 1, sh = i % 2;
      rect(1 + sh, y, 16 + sh, y + 4, cols[hues[i]]);
      rect(13 + sh, y + 1, 15 + sh, y + 3, "w");
      rect(3 + sh, y + 2, 7 + sh, y + 2, "w");
      if (i) rect(1 + sh, y + 5, 16 + sh, y + 5, "k"); // line between books
    }
  });
}
function capsulesSprite(n) {
  return makeSprite(n * 7 + 1, 13, (set, rect) => {
    for (let i = 0; i < n; i++) {
      const x = 1 + i * 7, c = i % 2 ? "B" : "r";
      rect(x, 2, x + 4, 10, "w"); rect(x, 2, x + 4, 6, c); set(x, 2, "."); set(x + 4, 2, "."); set(x, 10, "."); set(x + 4, 10, ".");
      rect(x + 1, 1, x + 3, 1, c); rect(x + 1, 11, x + 3, 11, "w"); set(x + 1, 3, "w");
    }
  });
}
const syringeSprite = () => makeSprite(26, 9, (set, rect) => {
  rect(1, 4, 5, 4, "g"); rect(6, 2, 16, 6, "b"); rect(7, 3, 11, 5, "B");
  [12, 14].forEach((x) => set(x, 2, "k"));
  rect(17, 1, 17, 7, "r"); rect(18, 4, 21, 4, "g"); rect(22, 2, 23, 6, "g");
});
const cloudSprite = () => makeSprite(18, 7, (set, rect) => { rect(4, 1, 9, 2, "_"); rect(2, 3, 15, 4, "_"); rect(0, 5, 17, 6, "_"); }, false);

function gameSprites() {
  if (gameSprites.s) return gameSprites.s;
  const s = {
    run: [0, 1, 2].map((i) => catSprite("run", i)), jump: catSprite("jump"), duck: catSprite("duck"),
    bottle: bottleSprite(false), bigBottle: bottleSprite(true), syringe: syringeSprite(),
    caps2: capsulesSprite(2), caps3: capsulesSprite(3), books: {},
  };
  return (gameSprites.s = s);
}

function catBox() {
  const duck = gameDucking() && G.onGround;
  return duck ? { x: CAT_X + 12, y: GROUND - 24, w: 50, h: 24 } : { x: CAT_X + 16, y: GROUND - 40 + G.y, w: 42, h: 40 };
}

function makeObstacle() {
  const x = G.W + 20, r = Math.random(), sp = gameSprites();
  const ob = (kind, img, extra = {}) => ({ kind, img, x, w: img.width * PX, h: img.height * PX, y: GROUND - img.height * PX + PX, ...extra });
  if (G.score > 220 && r < 0.28) {
    // flying syringe at one of three heights: low (jump), middle (duck), high (run under)
    const lane = [GROUND - 20, GROUND - 38, GROUND - 74][Math.floor(Math.random() * 3)];
    const o = ob("syringe", sp.syringe, { fly: true }); o.y = lane - o.h / 2; return o;
  }
  if (r < 0.55) return ob("pill", G.score > 120 && Math.random() < 0.4 ? sp.bigBottle : sp.bottle);
  if (r < 0.8) {
    const n = 1 + Math.floor(Math.random() * Math.min(3, 1 + G.score / 150));
    const hues = Array.from({ length: n }, () => Math.floor(Math.random() * 5));
    return ob("books", booksSprite(n, hues));
  }
  return ob("pills", G.score > 300 && Math.random() < 0.5 ? sp.caps3 : sp.caps2);
}

// 3x5 pixel font for the score
const FONT = {
  0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001",
  5: "111100111001111", 6: "111100111101111", 7: "111001010010010", 8: "111101111101111", 9: "111101111001111",
  B: "110101110101110", E: "111100110100111", S: "111100111001111", T: "111010010010010", " ": "000000000000000",
};
function pixelText(cx, str, x, y, color) {
  cx.fillStyle = color;
  [...str].forEach((ch, i) => { const f = FONT[ch] || FONT[" "]; for (let k = 0; k < 15; k++) if (f[k] === "1") cx.fillRect(x + i * 4 + (k % 3), y + Math.floor(k / 3), 1, 1); });
}

function drawGame(now = performance.now()) {
  const { ctx, colors: C } = G, sp = gameSprites();
  const lw = Math.ceil(G.W / PX), lh = GAME_H / PX;
  if (!G.lo || G.lo.width !== lw) { G.lo = document.createElement("canvas"); G.lo.width = lw; G.lo.height = lh; }
  const cx = G.lo.getContext("2d"), P = (v) => Math.round(v / PX);
  cx.fillStyle = C.bg; cx.fillRect(0, 0, lw, lh);

  // background: pixel clouds and little medical crosses
  G.deco.forEach((d) => {
    const x = P(d.x), y = P(d.y);
    if (d.k === "cloud") {
      cx.fillStyle = C.soft;
      cx.fillRect(x + 4, y, 6, 2); cx.fillRect(x + 2, y + 2, 14, 2); cx.fillRect(x, y + 4, 18, 2);
    } else {
      cx.fillStyle = C.accent; cx.globalAlpha = C.dark ? 0.45 : 0.55;
      cx.fillRect(x + 1, y, 1, 3); cx.fillRect(x, y + 1, 3, 1); cx.globalAlpha = 1;
    }
  });

  // ground: a solid line with scrolling pebbles
  const gy = P(GROUND);
  cx.fillStyle = C.muted; cx.fillRect(0, gy, lw, 1);
  const off = P(G.groundOff);
  cx.fillStyle = C.border;
  for (let x = -off; x < lw; x += 12) { cx.fillRect(x, gy + 4, 3, 1); cx.fillRect(x + 7, gy + 8, 1, 1); }

  G.obs.forEach((o) => cx.drawImage(o.img, P(o.x), P(o.y)));

  // the cat
  const duck = gameDucking() && G.onGround;
  const img = G.state === "over" ? sp.jump : !G.onGround ? sp.jump : duck ? sp.duck : G.state === "play" ? sp.run[Math.floor(G.dist / 26) % 3] : sp.run[1];
  const catY = gy - 23 + P(G.y);
  cx.drawImage(img, P(CAT_X), catY);
  if (G.state === "over") { // dizzy stars
    cx.fillStyle = C.accent; const sx = P(CAT_X) + 30, sy = catY + (duck ? 6 : 0);
    [[0, 0], [4, 3]].forEach(([a, b]) => { cx.fillRect(sx + a, sy + b, 1, 3); cx.fillRect(sx + a - 1, sy + b + 1, 3, 1); });
  }

  // score in the pixel font
  const flash = now < G.flashUntil && Math.floor(now / 150) % 2 === 0;
  const sc = String(G.score).padStart(5, "0"), bs = "BEST " + String(G.best).padStart(5, "0");
  pixelText(cx, sc, lw - 6 - sc.length * 4, 5, flash ? C.accent : C.text);
  pixelText(cx, bs, lw - 6 - bs.length * 4, 12, C.muted);

  // scale up crisp
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(G.lo, 0, 0, lw * G.scale * PX, lh * G.scale * PX);

  if (G.state !== "play") {
    ctx.setTransform(G.scale, 0, 0, G.scale, 0, 0);
    ctx.textBaseline = "top"; ctx.textAlign = "center";
    const mid = G.W / 2;
    const title = G.state === "over" ? (G.newBest ? "New best score!" : "Hmph. Game over") : G.state === "paused" ? "Paused" : "Grumpy Cat Run";
    const sub = G.state === "over" ? "Score " + G.score + "  ·  tap or press Space to try again" : G.state === "paused" ? "Tap or press Space to keep going" : "Tap or press Space to start";
    ctx.font = '800 22px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.accent; ctx.fillText(title, mid, 44);
    ctx.font = '500 13px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.text; ctx.fillText(sub, mid, 76);
  }
}
