// ---------- Take a Break: game menu + five small pixel break games ----------
// Menu at #game, Cat Run at #game/run (game.js), the rest at #game/<id> here.
// Every game draws on a 120x150 low-res canvas scaled up crisp, like Cat Run.
// Best scores live in S.games (this browser only). Sounds follow the bell toggle.
const MW = 120, MH = 150;
let MG = null;

const GAMES = [
  { id: "run", name: "Grumpy Cat Run", desc: "Jump over pill bottles and duck under syringes." },
  { id: "catch", name: "Cat Catch", desc: "Catch falling fish and dodge the pills." },
  { id: "memory", name: "Memory Match", desc: "Peek at all the cards, then find the 8 pairs. Calm, about a minute." },
  { id: "cells", name: "Cell Pop", desc: "Pop the viruses before they float away. Spare the red blood cells." },
  { id: "whack", name: "Whack-a-Germ", desc: "Tap germs before they hide. 40-second rounds." },
  { id: "breathe", name: "Breathing break", desc: "A 1-minute guided breathing circle with a napping cat." },
];
const gstore = () => (S.games = S.games || {});
function gameBestText(id) {
  const b = id === "run" ? S.catBest : gstore()[id];
  if (!b) return "Not played yet";
  if (id === "memory") return "Best: " + b + " moves";
  if (id === "breathe") return "Done " + b + (b === 1 ? " time" : " times");
  return "Best: " + b;
}

// Guide panel shown beside the game (wide screens) or as a small "How to play" above it (phones).
function gameGuide(rows) {
  const open = window.innerWidth > 760 ? " open" : "";
  return `<details class="game-guide"${open}><summary>How to play</summary><ul>${rows.map(([k, t]) => `<li><span class="gk">${k}</span><span>${t}</span></li>`).join("")}</ul><p class="gg-note">Best scores are saved on this device.</p></details>`;
}

function showGameMenu() {
  const sp = mgSprites();
  const icons = { run: catSprite("run", 0), catch: sp.fish, memory: sp.icons[0], cells: sp.virus, whack: sp.germ, breathe: sp.sleep };
  app().innerHTML = `<div class="game-page">
    <div class="game-top"><a class="button small" href="#">← Back</a><h2>Take a Break</h2></div>
    <p class="muted small gm-sub">Short games for a quick rest between questions.</p>
    <div class="gm-grid">${GAMES.map((g) => `<a class="gm-card" href="#game/${g.id}"><span class="gm-ico"><img alt="" src="${icons[g.id].toDataURL()}"></span><span class="gm-txt"><b>${g.name}</b><span>${g.desc}</span><em>${gameBestText(g.id)}</em></span></a>`).join("")}</div></div>`;
}

// ----- shared harness -----
function showMini(id) {
  const g = MINI[id];
  if (!g) { location.replace("#game"); return; }
  const meta = GAMES.find((x) => x.id === id);
  app().innerHTML = `<div class="game-page">
    <div class="game-top"><a class="button small" href="#game">← Games</a><h2>${meta.name}</h2></div>
    <div class="game-layout">
      <div class="game-main"><div class="game-wrap mini-wrap"><canvas id="mini-canvas" aria-label="${meta.name}"></canvas></div></div>
      ${gameGuide(g.guide)}
    </div></div>`;
  const c = $("#mini-canvas");
  MG = { id, g, meta, c, ctx: c.getContext("2d"), lo: document.createElement("canvas"), state: "ready", last: 0, raf: 0, keys: {}, best: gstore()[id] || 0, px: null };
  MG.lo.width = MW; MG.lo.height = MH;
  g.reset(MG);
  sizeMini();
  const pt = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * MW, ((e.clientY - r.top) / r.height) * MH]; };
  c.addEventListener("pointerdown", (e) => {
    e.preventDefault(); if (!MG) return;
    try { c.setPointerCapture(e.pointerId); } catch (err) {}
    MG.down = true; const [x, y] = pt(e); MG.px = x; miniTap(x, y);
  });
  c.addEventListener("pointermove", (e) => { if (MG && (MG.down || e.pointerType === "mouse")) MG.px = pt(e)[0]; });
  ["pointerup", "pointercancel"].forEach((ev) => c.addEventListener(ev, () => { if (MG) MG.down = false; }));
  c.addEventListener("contextmenu", (e) => e.preventDefault());
  MG.raf = requestAnimationFrame(miniFrame);
}
function stopMini() { if (MG) { cancelAnimationFrame(MG.raf); MG = null; } }

function sizeMini() {
  if (!MG) return;
  const c = MG.c, main = c.closest(".game-main");
  const avail = main.clientWidth - 2;
  const w = Math.floor(Math.max(220, Math.min(avail, 460, (window.innerHeight - 150) / 1.25)));
  const h = Math.round(w * 1.25), dpr = Math.min(3, window.devicePixelRatio || 1);
  c.style.width = w + "px"; c.style.height = h + "px";
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  MG.C = null;
}

function miniTap(x, y) {
  const m = MG;
  if (m.state === "over") { if (performance.now() - m.overAt < 500) return; m.g.reset(m); m.state = "play"; m.last = 0; return; }
  if (m.state !== "play") { m.state = "play"; m.last = 0; return; }
  if (m.g.tap) m.g.tap(m, x, y);
}

function miniOver(m, score) {
  if (m.state === "over") return;
  m.state = "over"; m.overAt = performance.now(); m.score = score;
  const st = gstore(), old = st[m.id] || 0;
  if (m.g.count) { st[m.id] = old + 1; m.newBest = false; }
  else {
    const better = score > 0 && (!old || (m.g.low ? score < old : score > old));
    m.newBest = old > 0 && better;
    if (better) st[m.id] = score;
  }
  m.best = st[m.id] || 0; save();
  if (m.g.win || m.newBest) playCorrect(); else playWrong();
}

function miniFrame(now) {
  if (!MG || !MG.c.isConnected) { MG = null; return; }
  const dt = MG.last ? Math.min(0.05, (now - MG.last) / 1000) : 0;
  MG.last = now;
  if (MG.state === "play") MG.g.update(MG, dt, now);
  drawMini(now);
  if (MG) MG.raf = requestAnimationFrame(miniFrame);
}

function mgColors() {
  const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
  return { bg: v("--card"), text: v("--text"), muted: v("--muted"), accent: v("--accent"), soft: v("--accent-soft"), border: v("--border"), dark: document.documentElement.dataset.theme === "dark" };
}

function drawMini(now) {
  const m = MG, C = m.C || (m.C = mgColors()), cx = m.lo.getContext("2d");
  cx.imageSmoothingEnabled = false; cx.globalAlpha = 1; cx.fillStyle = C.bg; cx.fillRect(0, 0, MW, MH);
  m.g.draw(m, cx, C, now);
  const ctx = m.ctx;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
  ctx.drawImage(m.lo, 0, 0, m.c.width, m.c.height);
  const k = m.c.width / 300; // text layer works in a 300 x 375 space
  ctx.setTransform(k, 0, 0, k, 0, 0); ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (m.state === "play" && m.g.label) {
    ctx.font = '700 17px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.text; ctx.fillText(m.g.label(m), 150, 330);
  }
  if (m.state === "play") return;
  const lines = m.state === "paused" ? ["Paused", "", "Tap to keep going"]
    : m.state === "over" ? (m.g.overMsg ? m.g.overMsg(m) : [m.newBest ? "New best score!" : "Game over", "Score " + m.score, "Tap to play again"])
    : [m.meta.name, m.g.how, "Tap or press Space to start"];
  ctx.globalAlpha = 0.93; ctx.fillStyle = C.bg;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(24, 128, 252, 120, 16) : ctx.rect(24, 128, 252, 120); ctx.fill();
  ctx.globalAlpha = 1; ctx.strokeStyle = C.accent; ctx.lineWidth = 2; ctx.stroke();
  ctx.font = '800 21px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.accent; ctx.fillText(lines[0], 150, 158);
  ctx.font = '500 13px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.text; ctx.fillText(lines[1], 150, 190);
  ctx.font = '600 13px "Inter", system-ui, sans-serif'; ctx.fillStyle = C.muted; ctx.fillText(lines[2], 150, 218);
}

document.addEventListener("keydown", (e) => miniKey(e, true));
document.addEventListener("keyup", (e) => miniKey(e, false));
function miniKey(e, down) {
  if (!MG || e.target.matches("input, select, textarea") || $("#modal") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
  MG.keys[e.key] = down;
  if (!down) return;
  if (e.key === "Escape") location.hash = "game";
  else if ((e.key === " " || e.key === "Enter") && MG.state !== "play" && !e.repeat) miniTap(-99, -99);
}
window.addEventListener("resize", sizeMini);
document.addEventListener("visibilitychange", () => { if (MG && document.hidden && MG.state === "play") MG.state = "paused"; });
new MutationObserver(() => { if (MG) MG.C = null; }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

// soft sine tone with no pitch glide (breathing cues)
function softTone(f, len = 0.6, vol = 0.05) {
  if (S.sound === false) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    o.connect(g); g.connect(audioCtx.destination); o.start(t0); o.stop(t0 + len + 0.05);
  } catch (e) {}
}

// ----- pixel helpers and sprites -----
Object.assign(FONT, { L: "100100100100111", K: "101101110101101", M: "101111111101101", O: "111101101101111", V: "101101101101010", I: "111010010010111", Z: "111001010100111" });
function fromArt(rows, map = {}) {
  const h = rows.length, w = rows[0].length;
  return makeSprite(w + 2, h + 2, (set) => rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== ".") set(x + 1, y + 1, map[ch] || ch); })));
}
function disc(cx, x0, y0, r, col) {
  cx.fillStyle = col;
  for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(Math.max(0, r * r - (Math.abs(y) + 0.4) ** 2)) + 0.5); cx.fillRect(Math.round(x0 - w), Math.round(y0 + y), w * 2 + 1, 1); }
}
function ell(cx, x0, y0, rx, ry, col) {
  cx.fillStyle = col;
  for (let y = -ry; y <= ry; y++) { const w = Math.floor(rx * Math.sqrt(Math.max(0, 1 - ((Math.abs(y) + 0.5) / (ry + 0.5)) ** 2)) + 0.5); cx.fillRect(x0 - w, y0 + y, w * 2 + 1, 1); }
}
const FISH = ["....BBBB....", "..BBBBBBB..B", ".BBkBBBBBBBB", "BBBBBBBBBBB.", ".BbbbbbbBBBB", "..bbbbbbB..B", "....BBBB...."];
function mgSprites() {
  if (mgSprites.s) return mgSprites.s;
  const roundSprite = (size, paint) => makeSprite(size, size, paint);
  const rbc = roundSprite(13, (set) => { for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) { const d = Math.hypot(x - 6, y - 6); if (d <= 5.2) set(x, y, d <= 2.3 ? "p" : "r"); } set(4, 3, "w"); });
  const virus = roundSprite(15, (set) => {
    for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) if (Math.hypot(x - 7, y - 7) <= 4.3) set(x, y, "G");
    for (let a = 0; a < 8; a++) { const ang = (a * Math.PI) / 4; set(Math.round(7 + Math.cos(ang) * 5), Math.round(7 + Math.sin(ang) * 5), "G"); set(Math.round(7 + Math.cos(ang) * 6), Math.round(7 + Math.sin(ang) * 6), "Y"); }
    set(6, 6, "k"); set(8, 6, "k"); set(6, 9, "k"); set(7, 8, "k"); set(8, 9, "k");
  });
  const germ = makeSprite(20, 18, (set, rect) => {
    for (let y = 0; y < 18; y++) for (let x = 0; x < 20; x++) if (Math.hypot(x - 10, (y - 9.5) * 1.1) <= 6.6) set(x, y, "P");
    [[10, 2], [3, 9], [17, 9], [5, 4], [15, 4], [6, 15], [14, 15]].forEach(([x, y]) => set(x, y, "P"));
    rect(6, 7, 8, 9, "w"); rect(12, 7, 14, 9, "w"); set(7, 8, "k"); set(13, 8, "k");
    set(6, 5, "k"); set(7, 6, "k"); set(14, 5, "k"); set(13, 6, "k");
    set(9, 11, "k"); set(10, 11, "k"); set(8, 12, "k"); set(11, 12, "k");
  });
  // napping cat: the ducking tabby with its eyes closed
  const sleep = catSprite("duck"), sx = sleep.getContext("2d");
  sx.fillStyle = PAL.o; sx.fillRect(24, 14, 2, 2); sx.fillRect(28, 14, 2, 2);
  sx.fillStyle = PAL.k; sx.fillRect(24, 15, 2, 1); sx.fillRect(28, 15, 2, 1);
  const icons = [
    fromArt([".rr.rr.", "rwrrrrr", "rrrrrrr", ".rrrrr.", "..rrr..", "...r..."]),
    fromArt(["..r..", "..r..", ".rrr.", "rrrrr", "rwrrr", "rrrrr", ".rrr."]),
    fromArt([".BBBwww.", "BwBBwwww", "BBBBwwww", ".BBBwww."]),
    fromArt(FISH, { B: "o", b: "c" }),
    fromArt(["..GGG..", "..GGG..", "GGGGGGG", "GGGGGGG", "GGGGGGG", "..GGG..", "..GGG.."]),
    fromArt(["....Y....", "...YYY...", "YYYYYYYYY", ".YYYYYYY.", "..YYYYY..", ".YYY.YYY.", "YY.....YY"]),
    rbc, virus,
  ];
  return (mgSprites.s = {
    rbc, virus, germ, sleep, icons,
    fish: fromArt(FISH), gold: fromArt(FISH, { B: "Y", b: "w" }), pill: capsulesSprite(1),
    heart: fromArt([".rr.rr.", "rrrrrrr", ".rrrrr.", "..rrr..", "...r..."]),
    run: [0, 1, 2].map((i) => catSprite("run", i)),
  });
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shuffleArr = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function hudLives(cx, m) { const h = mgSprites().heart; for (let i = 0; i < m.lives; i++) cx.drawImage(h, MW - 12 - i * 10, 3); }
function loseLife(m) { m.lives--; m.hurt = 0.5; gameTone(150, 0.2, "square", 0.06); if (m.lives <= 0) miniOver(m, m.score); }
function burst(m, x, y, col) { for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; m.fx.push({ x, y, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40, life: 0.4, col }); } }
function stepFx(m, dt) { m.fx = m.fx.filter((p) => ((p.x += p.vx * dt), (p.y += p.vy * dt), (p.life -= dt) > 0)); }
function drawFx(cx, m) { m.fx.forEach((p) => { cx.fillStyle = PAL[p.col] || p.col; cx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2); }); }
const ease = (x) => (1 - Math.cos(Math.PI * clamp(x, 0, 1))) / 2;

// ----- the games -----
const MINI = {
  catch: {
    how: "Catch the fish, dodge the pills!",
    guide: [["👆 Drag", "Slide your finger (or move the mouse) to move the cat"], ["← →", "Arrow keys work on a keyboard"], ["🐟 +1", "Blue fish"], ["✨ +5", "Golden fish"], ["💊 −♥", "Pills cost a life. 3 lives"]],
    reset(m) { Object.assign(m, { catX: MW / 2, items: [], t: 0, spawn: 0.5, score: 0, lives: 3, face: 1, step: 0, hurt: 0, moving: false, px: null }); },
    update(m, dt) {
      m.t += dt;
      const k = m.keys, lvl = Math.min(1, m.t / 90);
      let tx = null;
      if (k.ArrowLeft || k.a) { tx = m.catX - 40; m.px = null; } else if (k.ArrowRight || k.d) { tx = m.catX + 40; m.px = null; } else if (m.px != null) tx = m.px;
      m.moving = false;
      if (tx != null) {
        const d = clamp(tx - m.catX, -110 * dt, 110 * dt);
        if (Math.abs(d) > 0.2) { m.face = d < 0 ? -1 : 1; m.step += Math.abs(d); m.moving = true; }
        m.catX = clamp(m.catX + d, 14, MW - 14);
      }
      if ((m.spawn -= dt) <= 0) {
        const r = Math.random();
        m.items.push({ x: 8 + Math.random() * (MW - 16), y: -8, k: r < 0.28 + lvl * 0.17 ? "pill" : r > 0.94 ? "gold" : "fish", v: 36 + lvl * 50 + Math.random() * 10 });
        m.spawn = 0.85 - lvl * 0.45;
      }
      const top = MH - 30;
      m.items = m.items.filter((it) => {
        it.y += it.v * dt;
        if (m.state === "play" && it.y > top && it.y < top + 12 && Math.abs(it.x - m.catX) < 14) {
          if (it.k === "pill") loseLife(m);
          else { m.score += it.k === "gold" ? 5 : 1; gameTone(it.k === "gold" ? 990 : 660, 0.08, "triangle", 0.07); }
          return false;
        }
        return it.y < MH + 10;
      });
      m.hurt = Math.max(0, m.hurt - dt);
    },
    draw(m, cx, C, now) {
      const sp = mgSprites();
      cx.fillStyle = C.muted; cx.fillRect(0, MH - 7, MW, 1);
      m.items.forEach((it) => { const img = sp[it.k]; cx.drawImage(img, Math.round(it.x - img.width / 2), Math.round(it.y - img.height / 2)); });
      if (!(m.hurt > 0 && Math.floor(now / 90) % 2)) {
        const img = m.moving ? sp.run[Math.floor(m.step / 5) % 3] : sp.run[1], x = Math.round(m.catX), y = MH - 31;
        cx.save(); cx.translate(x, y); if (m.face < 0) cx.scale(-1, 1); cx.drawImage(img, -16, 0); cx.restore();
      }
      pixelText(cx, String(m.score), 4, 4, C.text); hudLives(cx, m);
    },
  },

  memory: {
    how: "Find all 8 matching pairs.", low: true, win: true,
    guide: [["👀 Look", "All cards show for 4 seconds at the start. Memorize them"], ["👆 Tap", "Then tap a card to flip it"], ["🃏 Pair", "Flip two cards. Same picture? They stay up"], ["🔁", "Different? They flip back, so remember them"], ["🏆", "Fewest moves wins"]],
    reset(m) { m.cards = shuffleArr([0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 4, 5, 6, 7]).map((v) => ({ v, open: false, done: false })); Object.assign(m, { pick: [], moves: 0, t: 0, wait: 0, score: 0, peek: 4 }); },
    update(m, dt) { if (m.peek > 0) { if ((m.peek -= dt) <= 0) { m.peek = 0; gameTone(440, 0.1, "triangle", 0.06); } return; } m.t += dt; if (m.wait > 0 && (m.wait -= dt) <= 0) { m.pick.forEach((c) => (c.open = false)); m.pick = []; } },
    tap(m, x, y) {
      if (m.wait > 0 || m.peek > 0) return;
      const col = Math.floor((x - 4) / 29), row = Math.floor((y - 16) / 33);
      if (col < 0 || col > 3 || row < 0 || row > 3 || (x - 4) % 29 > 26 || (y - 16) % 33 > 30) return;
      const c = m.cards[row * 4 + col];
      if (c.open || c.done) return;
      c.open = true; m.pick.push(c); gameTone(520, 0.06, "triangle", 0.06);
      if (m.pick.length < 2) return;
      m.moves++;
      const [a, b] = m.pick;
      if (a.v === b.v) {
        a.done = b.done = true; m.pick = []; gameTone(880, 0.12, "triangle", 0.07);
        if (m.cards.every((q) => q.done)) miniOver(m, m.moves);
      } else m.wait = 0.8;
    },
    overMsg: (m) => [m.newBest ? "New best!" : "All pairs found!", m.moves + " moves in " + Math.round(m.t) + " seconds", "Tap to play again"],
    draw(m, cx, C) {
      const sp = mgSprites();
      m.cards.forEach((c, i) => {
        const x = 4 + (i % 4) * 29, y = 16 + Math.floor(i / 4) * 33, up = c.open || c.done || m.peek > 0;
        cx.fillStyle = up ? (c.done ? C.soft : C.bg) : C.accent; cx.fillRect(x, y, 26, 30);
        cx.fillStyle = up ? C.accent : C.bg; // 1px frame or back pattern
        if (up) { cx.fillRect(x, y, 26, 1); cx.fillRect(x, y + 29, 26, 1); cx.fillRect(x, y, 1, 30); cx.fillRect(x + 25, y, 1, 30); }
        else { cx.globalAlpha = 0.85; cx.fillRect(x + 12, y + 11, 2, 8); cx.fillRect(x + 9, y + 14, 8, 2); cx.globalAlpha = 1; }
        cx.fillStyle = C.bg; [[x, y], [x + 25, y], [x, y + 29], [x + 25, y + 29]].forEach(([a, b]) => cx.fillRect(a, b, 1, 1));
        if (up) { const img = sp.icons[c.v], s = img.width > 12 ? 1.5 : 2, w = Math.round(img.width * s), h = Math.round(img.height * s); cx.drawImage(img, x + Math.round((26 - w) / 2), y + Math.round((30 - h) / 2), w, h); }
      });
      pixelText(cx, m.peek > 0 ? "LOOK " + Math.ceil(m.peek) : "MOVES " + m.moves, 4, 5, m.peek > 0 ? C.accent : C.text);
      const t = String(Math.floor(m.t)); pixelText(cx, t, MW - 4 - t.length * 4, 5, C.muted);
    },
  },

  cells: {
    how: "Pop the viruses, spare the red cells!",
    guide: [["👆 Tap", "Tap the green viruses to pop them (+1)"], ["🔴 No!", "Tapping a red blood cell costs a life"], ["⬆ Miss", "A virus floating off the top costs a life"], ["❤ ×3", "3 lives. It speeds up over time"]],
    reset(m) { Object.assign(m, { cells: [], fx: [], t: 0, spawn: 0.3, score: 0, lives: 3, hurt: 0 }); },
    update(m, dt) {
      m.t += dt; const lvl = Math.min(1, m.t / 80);
      if ((m.spawn -= dt) <= 0) {
        m.cells.push({ x: 12 + Math.random() * (MW - 24), y: MH + 8, v: 16 + lvl * 32 + Math.random() * 8, ph: Math.random() * 6, bad: Math.random() < 0.72 - lvl * 0.12 });
        m.spawn = 1.1 - lvl * 0.6;
      }
      m.cells = m.cells.filter((c) => { c.y -= c.v * dt; c.ph += dt * 2; if (c.y < -8) { if (c.bad && m.state === "play") loseLife(m); return false; } return true; });
      stepFx(m, dt); m.hurt = Math.max(0, m.hurt - dt);
    },
    tap(m, x, y) {
      let best = null, bd = 11;
      m.cells.forEach((c) => { const d = Math.hypot(c.x + Math.sin(c.ph) * 4 - x, c.y - y); if (d < bd) { bd = d; best = c; } });
      if (!best) return;
      m.cells = m.cells.filter((c) => c !== best);
      const bx = best.x + Math.sin(best.ph) * 4;
      if (!best.bad) { burst(m, bx, best.y, "r"); loseLife(m); }
      else { m.score++; burst(m, bx, best.y, "G"); gameTone(700 + Math.random() * 200, 0.07, "triangle", 0.07); }
    },
    draw(m, cx, C, now) {
      const sp = mgSprites();
      if (m.hurt > 0) { cx.globalAlpha = 0.25; cx.fillStyle = C.accent; cx.fillRect(0, 0, MW, MH); cx.globalAlpha = 1; }
      m.cells.forEach((c) => { const img = c.bad ? sp.virus : sp.rbc; cx.drawImage(img, Math.round(c.x + Math.sin(c.ph) * 4 - img.width / 2), Math.round(c.y - img.height / 2)); });
      drawFx(cx, m);
      pixelText(cx, String(m.score), 4, 4, C.text); hudLives(cx, m);
    },
  },

  whack: {
    how: "Whack the germs, spare the red cells!",
    overMsg: (m) => [m.newBest ? "New best score!" : "Time's up!", "You whacked " + m.score + " germs", "Tap to play again"],
    guide: [["👆 Tap", "Tap a purple germ before it hides (+1)"], ["🔴 Spare", "Don't tap the red blood cells (−2)"], ["⏱ 40s", "Get as many as you can in 40 seconds"]],
    reset(m) {
      const H = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) H.push({ x: 22 + c * 38, y: 54 + r * 39, k: null, life: 0, pop: 0, hit: 0 });
      Object.assign(m, { holes: H, t: 40, spawn: 0.5, score: 0, fx: [] });
    },
    update(m, dt) {
      m.t -= dt; const lvl = clamp(1 - m.t / 40, 0, 1);
      if (m.t <= 0) { m.t = 0; miniOver(m, m.score); return; }
      if ((m.spawn -= dt) <= 0) {
        const free = m.holes.filter((h) => !h.k);
        if (free.length) { const h = free[Math.floor(Math.random() * free.length)]; Object.assign(h, { k: Math.random() < 0.18 ? "cell" : "germ", life: 1.25 - lvl * 0.55, pop: 0, hit: 0, dead: false }); }
        m.spawn = 0.75 - lvl * 0.4;
      }
      m.holes.forEach((h) => {
        if (!h.k) return;
        h.life -= dt; h.hit = Math.max(0, h.hit - dt);
        h.pop = clamp(h.pop + (h.life > 0 ? 7 : -6) * dt, 0, 1);
        if (h.life <= 0 && h.pop <= 0) h.k = null;
      });
      stepFx(m, dt);
    },
    tap(m, x, y) {
      const h = m.holes.find((q) => q.k && !q.dead && q.pop > 0.35 && Math.abs(x - q.x) < 15 && y > q.y - 24 && y < q.y + 7);
      if (!h) return;
      h.dead = true; h.life = Math.min(h.life, 0.2); h.hit = 0.35;
      if (h.k === "germ") { m.score++; burst(m, h.x, h.y - 10, "Y"); gameTone(620, 0.08, "square", 0.06); }
      else { m.score = Math.max(0, m.score - 2); gameTone(150, 0.2, "square", 0.06); }
    },
    draw(m, cx, C) {
      const sp = mgSprites();
      m.holes.forEach((h) => {
        ell(cx, h.x, h.y + 1, 16, 6, C.soft); ell(cx, h.x, h.y, 13, 4, "#3b2f3a");
        if (h.k && h.pop > 0) {
          const img = h.k === "germ" ? sp.germ : sp.rbc;
          cx.save(); cx.beginPath(); cx.rect(h.x - 15, h.y - 30, 30, 31); cx.clip();
          cx.drawImage(img, Math.round(h.x - img.width / 2), Math.round(h.y + 2 - (img.height - 1) * h.pop));
          cx.restore();
          if (h.hit > 0) { cx.fillStyle = h.k === "germ" ? C.accent : C.muted; const sy = h.y - 22; [[-4, 0], [4, -2]].forEach(([a, b]) => { cx.fillRect(h.x + a, sy + b, 1, 3); cx.fillRect(h.x + a - 1, sy + b + 1, 3, 1); }); }
        }
      });
      drawFx(cx, m);
      pixelText(cx, String(m.score), 4, 4, C.text);
      const t = "TIME " + Math.ceil(m.t); pixelText(cx, t, MW - 4 - t.length * 4, 4, m.t < 6 ? C.accent : C.muted);
    },
  },

  breathe: {
    how: "Breathe in 4 · hold 2 · out 6", count: true, win: true,
    guide: [["🌬 In", "Breathe in while the circle grows (4 s)"], ["⏸ Hold", "Hold gently (2 s)"], ["😮‍💨 Out", "Breathe out slowly as it shrinks (6 s)"], ["🔁 ×5", "5 rounds, about 1 minute. A soft tone marks each step"]],
    overMsg: (m) => ["Nice break!", "Breathing breaks done: " + m.best, "Tap to breathe again"],
    reset(m) { Object.assign(m, { t: 0, phase: -1, zs: [], zt: 0 }); },
    phase(m) { const T = m.t % 12; return T < 4 ? [0, T / 4, 4 - T] : T < 6 ? [1, 1, 6 - T] : [2, (T - 6) / 6, 12 - T]; },
    update(m, dt) {
      m.t += dt;
      const [ph] = this.phase(m);
      if (ph !== m.phase) { m.phase = ph; softTone([392, 523, 330][ph], ph === 2 ? 1.2 : 0.7); }
      if ((m.zt -= dt) <= 0) { m.zs.push({ x: 72, y: 60, life: 2.4 }); m.zt = 1.6; }
      m.zs = m.zs.filter((z) => ((z.y -= 7 * dt), (z.x += 3 * dt), (z.life -= dt) > 0));
      if (m.t >= 60) miniOver(m, 1);
    },
    label(m) { const [ph, , left] = this.phase(m); return ["Breathe in", "Hold", "Breathe out"][ph] + "  ·  " + Math.ceil(left); },
    draw(m, cx, C) {
      const [ph, f] = m.state === "play" ? this.phase(m) : [1, 0.4];
      const r = Math.round(18 + 26 * (ph === 0 ? ease(f) : ph === 1 ? 1 : 1 - ease(f)) * (m.state === "play" ? 1 : 0.5));
      disc(cx, 60, 66, r + 2, C.accent); disc(cx, 60, 66, r, C.soft);
      cx.drawImage(mgSprites().sleep, 44, 56);
      m.zs.forEach((z) => { cx.globalAlpha = Math.min(1, z.life); pixelText(cx, "Z", Math.round(z.x), Math.round(z.y), C.muted); });
      cx.globalAlpha = 1;
      const done = m.state === "play" ? Math.floor(m.t / 12) : 0;
      for (let i = 0; i < 5; i++) { cx.fillStyle = i < done ? C.accent : C.border; cx.fillRect(41 + i * 8, 120, 5, 5); }
    },
  },
};
