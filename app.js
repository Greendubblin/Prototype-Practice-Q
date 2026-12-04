// Practice quiz app. Plain JavaScript, no build step, works on GitHub Pages
// and when index.html is opened straight from disk.
//
// Question fields (only q, options, answer are required):
//   id          stable id (recommended; progress is saved by id)
//   q           question text (new lines are kept)
//   options     list of choices (up to 5: A-E)
//   answer      position of the correct choice, counting from 0
//   explanation shown after answering
//   topic       groups questions into "Study by topic" decks
//   exam        groups questions into "Past exams" decks (e.g. "2019")
//   caveat      a note for questionable items (wording issue, contested key)
//   image       path or URL of a figure

const SUBJECTS = [];
function addSubject(s) {
  if (s.questions) prepQuestions(s);
  SUBJECTS.push(s);
}
function prepQuestions(s) {
  s.questions.forEach((q, i) => { if (q.id == null) q.id = s.id + "-" + (i + 1); q.id = String(q.id); });
}

// ---------- password lock ----------
// A locked subject carries `locked: { salt, iv, data }` instead of `questions`.
// The questions are AES-GCM encrypted with a key made from the site password
// (PBKDF2, SHA-256), so they can't be read from the repo without the password.
// tools/lock.js produces these files.
const LOCK_KEY = "practice-quizzes-key";
const ITER = 250000;
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const unb64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
const lockedSubjects = () => SUBJECTS.filter((s) => s.locked && !s.questions);

async function deriveRaw(password, salt) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", salt: b64(salt), iterations: ITER, hash: "SHA-256" }, base, 256);
}
async function unlockWith(raw) {
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  for (const s of lockedSubjects()) {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(s.locked.iv) }, key, b64(s.locked.data));
    s.questions = JSON.parse(new TextDecoder().decode(plain));
    prepQuestions(s);
  }
}
async function tryRemembered() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LOCK_KEY) || sessionStorage.getItem(LOCK_KEY)); } catch (e) {}
  if (!saved) return false;
  try { await unlockWith(b64(saved.key)); return true; }
  catch (e) { forgetKey(); return false; }
}
function forgetKey() {
  try { localStorage.removeItem(LOCK_KEY); sessionStorage.removeItem(LOCK_KEY); } catch (e) {}
}
function showLock(onDone) {
  $("#lock").hidden = true;
  app().innerHTML = `
    <form class="card lockcard" id="lockform">
      <div class="lockicon">🔒</div>
      <h2>This site is locked</h2>
      <p class="muted">Enter the password to open the practice quizzes.</p>
      <input type="password" id="pw" placeholder="Password" autocomplete="current-password" autofocus>
      <label class="small"><input type="checkbox" id="remember" checked> Keep me unlocked on this device</label>
      <button class="primary" id="unlock">Unlock</button>
      <div id="pwmsg" class="small"></div>
    </form>`;
  $("#pw").focus();
  $("#lockform").onsubmit = async (e) => {
    e.preventDefault();
    const pw = $("#pw").value;
    if (!pw) return;
    $("#unlock").disabled = true; $("#pwmsg").textContent = "Checking…"; $("#pwmsg").className = "small muted";
    try {
      const raw = await deriveRaw(pw, lockedSubjects()[0].locked.salt);
      await unlockWith(raw);
      const store = $("#remember").checked ? localStorage : sessionStorage;
      try { store.setItem(LOCK_KEY, JSON.stringify({ key: unb64(raw) })); } catch (e) {}
      onDone();
    } catch (err) {
      $("#unlock").disabled = false;
      $("#pwmsg").textContent = "Wrong password. Try again."; $("#pwmsg").className = "small error";
      $("#pw").select();
    }
  };
}
function lockNow() {
  forgetKey();
  location.hash = "";
  location.reload();
}

// ---------- saved state (browser localStorage) ----------
const KEY = "practice-quizzes-v1";
let S = { dark: null, progress: {}, bookmarks: {}, session: null, prefs: {} };
function load() { try { Object.assign(S, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {} }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
const prog = (sid) => (S.progress[sid] = S.progress[sid] || {});
const marks = (sid) => (S.bookmarks[sid] = S.bookmarks[sid] || []);
const isMarked = (sid, id) => marks(sid).includes(id);
function toggleMark(sid, id) {
  const m = marks(sid), i = m.indexOf(id);
  i >= 0 ? m.splice(i, 1) : m.push(id);
  save();
}

// ---------- cute "correct" sound, made in code (no audio files) ----------
let audioCtx = null;
function playCorrect() {
  if (S.sound === false) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;
    // three quick rising bell notes: C6, E6, G6
    [1046.5, 1318.5, 1568].forEach((f, i) => {
      const t0 = now + i * 0.085;
      const o = audioCtx.createOscillator(), o2 = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = "sine"; o.frequency.value = f;
      o2.type = "triangle"; o2.frequency.value = f * 2; // soft sparkle overtone
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
      o.connect(g); o2.connect(g); g.connect(audioCtx.destination);
      o.start(t0); o2.start(t0); o.stop(t0 + 0.4); o2.stop(t0 + 0.4);
    });
  } catch (e) {}
}
function applySound() { const b = $("#sound"); if (b) { b.innerHTML = S.sound === false ? '🔇<span class="lbl"> Sound off</span>' : '🔔<span class="lbl"> Sound on</span>'; b.title = "Correct-answer sound"; } }

// ---------- helpers ----------
const $ = (sel) => document.querySelector(sel);
const app = () => $("#app");
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const L = (k) => String.fromCharCode(65 + k);
const fmt = (s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");
const subj = (id) => SUBJECTS.find((s) => s.id === id);
const byId = (s, id) => s.questions.find((q) => q.id === id);
const uniq = (arr) => [...new Set(arr.filter(Boolean))];

function applyTheme() {
  const dark = S.dark ?? matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const b = $("#theme"); if (b) b.innerHTML = dark ? '☀<span class="lbl"> Light</span>' : '☾<span class="lbl"> Dark</span>';
}

// ---------- routing ----------
let timerHandle = null;
async function start() {
  // Always open on the subject picker when there is more than one subject.
  if (SUBJECTS.length > 1 && location.hash) history.replaceState(null, "", location.pathname + location.search);
  load(); applyTheme();
  $("#lock").onclick = lockNow;
  $("#theme").onclick = () => { S.dark = document.documentElement.dataset.theme !== "dark"; save(); applyTheme();  };
  $("#data").onclick = showDataModal;
  applySound();
  $("#sound").onclick = () => { S.sound = S.sound === false; save(); applySound(); if (S.sound) playCorrect(); };
  window.addEventListener("hashchange", route);
  document.addEventListener("keydown", onKey);
  // A link to the page we're already on (e.g. "Back to dashboard") doesn't fire hashchange.
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (a && a.getAttribute("href") === (location.hash || "#")) { e.preventDefault(); route(); }
  });
  const hasLock = SUBJECTS.some((s) => s.locked);
  if (lockedSubjects().length && !(await tryRemembered())) {
    showLock(() => { $("#lock").hidden = false; route(); });
    return;
  }
  $("#lock").hidden = !hasLock;
  route();
}
function route() {
  clearInterval(timerHandle);
  if (lockedSubjects().length) return;
  const s = subj(location.hash.slice(1));
  if (s) showDashboard(s);
  else if (SUBJECTS.length === 1 && !location.hash) location.replace("#" + SUBJECTS[0].id);
  else showHome();
}

// ---------- home: list of subjects ----------
// ECG monitor background, shown only on the subject picker.
// Drawn on a canvas in code: nothing extra is downloaded.
let ecg = null;
function setPickerBg(on) {
  document.body.classList.toggle("picker", on);
  if (!on) { if (ecg) { cancelAnimationFrame(ecg.raf); ecg.raf = 0; } return; }
  if (!ecg) {
    const c = document.createElement("canvas");
    c.id = "bg"; c.setAttribute("aria-hidden", "true");
    document.body.prepend(c);
    ecg = { c, ctx: c.getContext("2d"), raf: 0, last: 0 };
    window.addEventListener("resize", sizeEcg);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && document.body.classList.contains("picker")) startEcg(); });
    sizeEcg();
  }
  startEcg();
}
// One heartbeat, t from 0 to 1: P wave, QRS spike, T wave.
function beatShape(t) {
  const g = (c, w, h) => h * Math.exp(-((t - c) ** 2) / (2 * w * w));
  return g(0.14, 0.025, 0.12) - g(0.29, 0.008, 0.12) + g(0.31, 0.01, 1) - g(0.335, 0.01, 0.25) + g(0.52, 0.045, 0.22);
}
function sizeEcg() {
  const { c, ctx } = ecg, dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  c.style.width = innerWidth + "px"; c.style.height = innerHeight + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = Math.ceil(innerWidth);
  // Three leads at different heights, colors and heart rates.
  ecg.leads = [
    { y: 0.3, bpm: 72, color: "--accent" },
    { y: 0.62, bpm: 60, color: "--t2b" },
    { y: 0.88, bpm: 84, color: "--t4b" },
  ].map((l) => ({ ...l, vals: new Float32Array(w).fill(NaN), phase: Math.random() }));
  ecg.x = 0;
}
function startEcg() {
  if (ecg.raf || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  ecg.last = performance.now();
  const SPEED = 140; // pixels per second, like paper speed on a monitor
  const GAP = 40;    // blank space in front of the pen
  const step = (now) => {
    if (!document.body.classList.contains("picker") || document.hidden) { ecg.raf = 0; return; }
    ecg.raf = requestAnimationFrame(step);
    const dt = Math.min((now - ecg.last) / 1000, 0.1);
    if (dt < 0.033) return; // about 30 frames a second
    ecg.last = now;
    const { ctx, leads } = ecg, W = leads[0].vals.length, H = innerHeight;
    const cs = getComputedStyle(document.documentElement);
    const dark = document.documentElement.dataset.theme === "dark";
    const amp = Math.min(90, H * 0.12);
    // advance the pen
    const steps = Math.max(1, Math.round(SPEED * dt));
    for (let s = 0; s < steps; s++) {
      ecg.x = (ecg.x + 1) % W;
      for (const l of leads) {
        l.phase += l.bpm / 60 / SPEED;
        if (l.phase >= 1) l.phase -= 1;
        l.vals[ecg.x] = beatShape(l.phase);
        for (let g = 1; g <= GAP; g++) l.vals[(ecg.x + g) % W] = NaN;
      }
    }
    ctx.clearRect(0, 0, innerWidth, H);
    // faint monitor grid
    ctx.strokeStyle = cs.getPropertyValue("--t1b"); ctx.lineWidth = 1;
    for (let gx = 0; gx < innerWidth; gx += 25) { ctx.globalAlpha = gx % 125 ? 0.04 : 0.09; ctx.beginPath(); ctx.moveTo(gx + 0.5, 0); ctx.lineTo(gx + 0.5, H); ctx.stroke(); }
    for (let gy = 0; gy < H; gy += 25) { ctx.globalAlpha = gy % 125 ? 0.04 : 0.09; ctx.beginPath(); ctx.moveTo(0, gy + 0.5); ctx.lineTo(innerWidth, gy + 0.5); ctx.stroke(); }
    // traces
    ctx.lineWidth = 2.2; ctx.lineJoin = "round";
    for (const l of leads) {
      const base = l.y * H, col = cs.getPropertyValue(l.color);
      ctx.strokeStyle = col; ctx.globalAlpha = dark ? 0.75 : 0.6;
      ctx.shadowColor = col; ctx.shadowBlur = dark ? 8 : 4;
      ctx.beginPath();
      let pen = false;
      for (let x = 0; x < W; x++) {
        const v = l.vals[x];
        if (Number.isNaN(v)) { pen = false; continue; }
        const y = base - v * amp;
        pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        pen = true;
      }
      ctx.stroke();
      // glowing dot at the pen
      const v = l.vals[ecg.x];
      ctx.globalAlpha = 1; ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(ecg.x, base - v * amp, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  };
  ecg.raf = requestAnimationFrame(step);
}

function showHome() {
  setPickerBg(true);
  app().innerHTML = `
    <div class="hero">
      <h2 class="big">Pick a subject</h2>
      <div class="hero-sub">Choose what you want to study. Your progress is saved separately for each subject.</div>
    </div>
    <div class="subjects">` + SUBJECTS.map((s, i) => {
      const p = prog(s.id), n = s.questions.length;
      const done = s.questions.filter((q) => p[q.id]).length;
      return `
      <a class="card subject tone${i % 4}" href="#${esc(s.id)}">
        <div class="subj-icon">${esc(s.icon || "📘")}</div>
        <div class="subj-body">
          <h2>${esc(s.title)}</h2>
          <div class="muted">${esc(s.description || "")}</div>
          <div class="subj-meta"><span>${n} questions</span><span>${done ? pct(done, n) + " done" : "Not started"}</span></div>
          <div class="progress"><div style="width:${n ? (done / n) * 100 : 0}%"></div></div>
        </div>
      </a>`;
    }).join("") + `</div>`;
}

// ---------- subject dashboard ----------
function showDashboard(s) {
  setPickerBg(false);
  const p = prog(s.id), qs = s.questions;
  const answered = qs.filter((q) => p[q.id]).length;
  const correct = qs.filter((q) => p[q.id]?.ok).length;
  const caveats = qs.filter((q) => q.caveat);
  const weak = qs.filter((q) => p[q.id] && !p[q.id].ok);
  const saved = qs.filter((q) => isMarked(s.id, q.id));
  const exams = uniq(qs.map((q) => q.exam)).sort().reverse();
  const topics = uniq(qs.map((q) => q.topic)).sort();
  const pr = Object.assign({ mode: "practice", shufQ: true, shufC: false, limit: "all", timer: 60 }, S.prefs);
  const ses = S.session && S.session.subject === s.id && !S.session.done ? S.session : null;

  const deck = (key, title, sub, n) => `
    <button class="card deck" data-deck="${esc(key)}" ${n ? "" : "disabled"}>
      <strong>${esc(title)}</strong><span class="muted">${esc(sub)}</span><span class="badge">${n}</span>
    </button>`;

  app().innerHTML = `
    <div class="hero">
      <div class="title-row">
        <div><h2 class="big">${esc(s.icon || "")} ${esc(s.title)}</h2><div class="hero-sub">${esc(s.description || "")} · ${qs.length} questions</div></div>
        <a href="#" class="small switch" id="all-subj" ${SUBJECTS.length > 1 ? "" : "hidden"}>⇄ Switch subject</a>
      </div>
      <div class="stats">
        <div class="stat"><span>Answered</span><b>${answered} / ${qs.length}</b></div>
        <div class="stat"><span>Accuracy</span><b>${pct(correct, answered)}</b></div>
        <div class="stat"><span>Questionable</span><b>${caveats.length}</b></div>
        <div class="stat"><span>Bookmarked</span><b>${saved.length}</b></div>
      </div>
    </div>
    ${ses ? `<div class="card banner"><div><strong>Session in progress</strong><div class="muted">${esc(ses.label)} · question ${ses.index + 1} of ${ses.order.length}</div></div>
      <div class="row"><button class="primary" id="resume">Resume</button><button id="dismiss">Dismiss</button></div></div>` : ""}
    <div class="card">
      <h3>Session settings</h3>
      <div class="seg" id="mode">
        <button data-v="practice" class="${pr.mode === "practice" ? "on" : ""}">Practice mode<small>Answer shown right away</small></button>
        <button data-v="quiz" class="${pr.mode === "quiz" ? "on" : ""}">Quiz mode<small>Timed, graded at the end</small></button>
      </div>
      <div class="row">
        <label><input type="checkbox" id="shufQ" ${pr.shufQ ? "checked" : ""}> Shuffle questions</label>
        <label><input type="checkbox" id="shufC" ${pr.shufC ? "checked" : ""}> Shuffle choices</label>
        <label>Items <select id="limit">${["all", 10, 25, 50, 100].map((v) => `<option value="${v}" ${String(pr.limit) === String(v) ? "selected" : ""}>${v === "all" ? "All" : v}</option>`).join("")}</select></label>
        <label>Timer per item <select id="timer">${[45, 60, 90, 0].map((v) => `<option value="${v}" ${+pr.timer === v ? "selected" : ""}>${v ? v + "s" : "Untimed"}</option>`).join("")}</select></label>
      </div>
      <p class="muted small">The timer applies in quiz mode only.</p>
    </div>
    <div class="card search">
      <input id="q" type="search" placeholder="Search questions, e.g. 'troponin'">
      <div id="results"></div>
    </div>
    <h3>Quick study decks</h3>
    <div class="decks">
      ${deck("all", "All questions", "Every item in the bank", qs.length)}
      ${deck("weak", "Weak spots", "Items you got wrong last time", weak.length)}
      ${deck("saved", "Bookmarked", "Items you starred", saved.length)}
      ${deck("caveat", "Questionable", "Wording issues or contested keys", caveats.length)}
    </div>
    ${exams.length ? `<h3>Past exams</h3><div class="decks">${exams.map((e) => deck("exam:" + e, e, "Past exam", qs.filter((q) => q.exam === e).length)).join("")}</div>` : ""}
    ${topics.length ? `<h3>Study by topic</h3><div class="decks">${topics.map((t) => deck("topic:" + t, t, "Topic drill", qs.filter((q) => q.topic === t).length)).join("")}</div>` : ""}
  `;

  const readPrefs = () => {
    S.prefs = {
      mode: $("#mode .on").dataset.v, shufQ: $("#shufQ").checked, shufC: $("#shufC").checked,
      limit: $("#limit").value, timer: +$("#timer").value,
    };
    save();
    return S.prefs;
  };
  app().querySelectorAll("#mode button").forEach((b) => b.onclick = () => {
    app().querySelectorAll("#mode button").forEach((x) => x.classList.toggle("on", x === b)); readPrefs();
  });
  ["#shufQ", "#shufC", "#limit", "#timer"].forEach((id) => $(id).onchange = readPrefs);
  if ($("#all-subj")) $("#all-subj").onclick = (e) => { e.preventDefault(); location.hash = ""; showHome(); };
  if (ses) {
    $("#resume").onclick = () => runSession(s);
    $("#dismiss").onclick = () => { S.session = null; save(); showDashboard(s); };
  }

  const pick = (key) => {
    if (key === "all") return [qs, "All questions"];
    if (key === "weak") return [weak, "Weak spots"];
    if (key === "saved") return [saved, "Bookmarked"];
    if (key === "caveat") return [caveats, "Questionable"];
    const [kind, val] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
    return [qs.filter((q) => q[kind] === val), (kind === "exam" ? "Exam " : "") + val];
  };
  app().querySelectorAll(".deck").forEach((b) => b.onclick = () => {
    const [list, label] = pick(b.dataset.deck);
    newSession(s, list, label, readPrefs());
  });

  $("#q").oninput = () => {
    const term = $("#q").value.trim().toLowerCase();
    if (term.length < 2) { $("#results").innerHTML = ""; return; }
    const hits = qs.filter((q) => (q.q + " " + q.options.join(" ") + " " + (q.topic || "")).toLowerCase().includes(term));
    $("#results").innerHTML = `<div class="row"><span class="muted">${hits.length} match${hits.length === 1 ? "" : "es"}</span>
      ${hits.length ? `<button id="drill">Drill these</button>` : ""}</div>` +
      hits.slice(0, 20).map((q) => `<div class="hit">${esc(q.q.slice(0, 160))}${q.q.length > 160 ? "…" : ""}</div>`).join("");
    if (hits.length) $("#drill").onclick = () => newSession(s, hits, `Search: ${term}`, readPrefs());
  };
}

// ---------- sessions ----------
function newSession(s, list, label, pr) {
  let order = list.map((q) => q.id);
  if (pr.shufQ) order = shuffle(order);
  if (pr.limit !== "all") order = order.slice(0, +pr.limit);
  const choices = {};
  order.forEach((id) => {
    const n = byId(s, id).options.length, idx = [...Array(n).keys()];
    choices[id] = pr.shufC ? shuffle(idx) : idx;
  });
  S.session = {
    subject: s.id, label, mode: pr.mode, timer: pr.mode === "quiz" ? pr.timer : 0,
    order, choices, answers: {}, locked: {}, timeLeft: {}, index: 0, elapsed: 0, done: false,
    settings: pr,
  };
  save();
  runSession(s);
}

let current = null; // { s, ses, grid }
function runSession(s) {
  setPickerBg(false);
  current = { s, ses: S.session, grid: false };
  renderQuestion();
}

function renderQuestion() {
  clearInterval(timerHandle);
  const { s, ses } = current;
  const id = ses.order[ses.index], q = byId(s, id), perm = ses.choices[id];
  const practice = ses.mode === "practice";
  const chosen = ses.answers[id];
  const reveal = practice && chosen != null;
  const lockedOut = ses.locked[id];
  const answeredCount = Object.keys(ses.answers).length;
  if (ses.timer && ses.timeLeft[id] == null) ses.timeLeft[id] = ses.timer;

  app().innerHTML = `
    <div class="quizbar">
      <a href="#${esc(s.id)}" class="muted">← Home</a>
      <span class="muted">${esc(ses.label)}</span>
      <span class="spacer"></span>
      <span id="clock" class="clock">${ses.timer ? fmt(ses.timeLeft[id]) : fmt(ses.elapsed)}</span>
      <span class="muted">${answeredCount} / ${ses.order.length}</span>
      <button id="gridbtn" class="small">Grid</button>
      <button id="submit" class="small primary">${practice ? "Finish" : "Submit quiz"}</button>
    </div>
    <div class="progress"><div style="width:${(answeredCount / ses.order.length) * 100}%"></div></div>
    <div id="grid" class="card" ${current.grid ? "" : "hidden"}>
      <div class="gridcells">${ses.order.map((qid, i) => {
        const a = ses.answers[qid], qq = byId(s, qid);
        let cls = a == null ? "" : (practice ? (a === qq.answer ? "ok" : "bad") : "done");
        if (i === ses.index) cls += " cur";
        return `<button class="cell ${cls} ${qq.caveat ? "cav" : ""} ${isMarked(s.id, qid) ? "star" : ""}" data-i="${i}">${i + 1}</button>`;
      }).join("")}</div>
      <div class="legend muted small"><span class="cell ok"></span>Correct <span class="cell bad"></span>Wrong <span class="cell done"></span>Answered <span class="cell star"></span>Bookmarked <span class="cell cav"></span>Questionable</div>
    </div>
    <div class="card">
      <div class="qhead">
        <span class="muted">Question ${ses.index + 1} of ${ses.order.length}${q.exam ? " · " + esc(q.exam) : ""}${q.topic ? " · " + esc(q.topic) : ""}</span>
        <button id="mark" class="star-btn" title="Bookmark (S)">${isMarked(s.id, id) ? "★" : "☆"}</button>
      </div>
      <p class="qtext">${esc(q.q)}</p>
      ${q.image ? `<img class="fig" src="${esc(q.image)}" alt="Exam figure" title="Click to enlarge">` : ""}
      <div class="options">${perm.map((orig, k) => {
        let cls = "";
        if (reveal) { if (orig === q.answer) cls = "correct"; else if (orig === chosen) cls = "wrong"; }
        else if (orig === chosen) cls = "picked";
        return `<button class="opt ${cls}" data-o="${orig}" ${reveal || lockedOut ? "disabled" : ""}><b>${L(k)}</b><span>${esc(q.options[orig])}</span></button>`;
      }).join("")}</div>
      ${lockedOut && chosen == null ? `<p class="muted">Time ran out on this item.</p>` : ""}
      ${reveal ? feedback(q, chosen) : ""}
      <div class="row nav">
        <button id="prev" ${ses.index ? "" : "disabled"}>← Previous</button>
        <span class="spacer"></span>
        <button id="next" class="${reveal || (!practice && chosen != null) ? "primary" : ""}">${ses.index + 1 < ses.order.length ? "Next →" : (practice ? "Finish" : "Review & submit")}</button>
      </div>
      <p class="muted small keys">Keys: A–E or 1–5 select · ← / → navigate · S bookmark</p>
    </div>`;

  app().querySelectorAll(".opt").forEach((b) => b.onclick = () => choose(+b.dataset.o));
  $("#prev").onclick = () => go(ses.index - 1);
  $("#next").onclick = () => ses.index + 1 < ses.order.length ? go(ses.index + 1) : finish();
  $("#submit").onclick = finish;
  $("#mark").onclick = () => { toggleMark(s.id, id); renderQuestion(); };
  $("#gridbtn").onclick = () => { current.grid = !current.grid; $("#grid").hidden = !current.grid; };
  app().querySelectorAll(".cell[data-i]").forEach((c) => c.onclick = () => go(+c.dataset.i));
  const fig = app().querySelector(".fig");
  if (fig) fig.onclick = () => openLightbox(q.image);

  timerHandle = setInterval(() => {
    if (ses.timer) {
      if (ses.locked[id] || ses.answers[id] != null) return;
      ses.timeLeft[id] = Math.max(0, ses.timeLeft[id] - 1);
      $("#clock").textContent = fmt(ses.timeLeft[id]);
      $("#clock").classList.toggle("low", ses.timeLeft[id] <= 10);
      if (ses.timeLeft[id] === 0) {
        ses.locked[id] = true; save();
        ses.index + 1 < ses.order.length ? go(ses.index + 1) : finish();
      }
    } else {
      ses.elapsed++; $("#clock").textContent = fmt(ses.elapsed);
    }
    if (ses.elapsed % 5 === 0) save();
  }, 1000);
}

function feedback(q, chosen) {
  const ok = chosen === q.answer;
  return `<div class="feedback ${ok ? "ok" : "bad"}"><strong>${ok ? "Correct" : "Incorrect"}</strong>
      ${ok ? "" : ` · answer: ${esc(q.options[q.answer])}`}</div>
    ${q.explanation ? `<div class="explanation"><strong>💡 Rationale</strong><p>${esc(q.explanation)}</p></div>` : ""}
    ${q.caveat ? `<div class="caveat"><strong>⚠ Questionable item</strong><p>${esc(q.caveat)}</p></div>` : ""}`;
}

function choose(orig) {
  const { s, ses } = current;
  const id = ses.order[ses.index];
  if (ses.locked[id]) return;
  if (ses.mode === "practice" && ses.answers[id] != null) return;
  ses.answers[id] = orig;
  if (ses.mode === "practice") {
    const ok = orig === byId(s, id).answer;
    prog(s.id)[id] = { ok, t: Date.now() };
    ses.locked[id] = true;
    if (ok) playCorrect();
  }
  save();
  renderQuestion();
}

function go(i) {
  const ses = current.ses;
  if (i < 0 || i >= ses.order.length) return;
  ses.index = i; save(); renderQuestion();
}

function finish() {
  clearInterval(timerHandle);
  const { s, ses } = current;
  const unanswered = ses.order.filter((id) => ses.answers[id] == null).length;
  if (unanswered && !finish.confirming) {
    finish.confirming = true;
    const bar = document.createElement("div");
    bar.className = "card banner";
    bar.innerHTML = `<div><strong>${unanswered} unanswered.</strong> <span class="muted">They will count as wrong.</span></div>
      <div class="row"><button class="primary" id="yes">Submit anyway</button><button id="no">Keep going</button></div>`;
    app().prepend(bar);
    $("#yes").onclick = () => { finish.confirming = false; reallyFinish(); };
    $("#no").onclick = () => { finish.confirming = false; renderQuestion(); };
    window.scrollTo(0, 0);
    return;
  }
  reallyFinish();
}
function reallyFinish() {
  const { s, ses } = current;
  if (ses.mode === "quiz") {
    ses.order.forEach((id) => {
      if (ses.answers[id] != null) prog(s.id)[id] = { ok: ses.answers[id] === byId(s, id).answer, t: Date.now() };
    });
  }
  ses.done = true; save();
  showResults(s, ses, "all");
}

// ---------- results and review ----------
function showResults(s, ses, filter) {
  clearInterval(timerHandle);
  const rows = ses.order.map((id) => {
    const q = byId(s, id), a = ses.answers[id];
    return { q, a, ok: a === q.answer };
  });
  const correct = rows.filter((r) => r.ok).length;
  const wrong = rows.filter((r) => r.a != null && !r.ok).length;
  const skipped = rows.filter((r) => r.a == null).length;
  const flagged = rows.filter((r) => r.q.caveat).length;
  const shown = rows.filter((r) => filter === "all" || (filter === "missed" && !r.ok) || (filter === "correct" && r.ok) || (filter === "flagged" && r.q.caveat));
  const missedIds = rows.filter((r) => !r.ok).map((r) => r.q.id);

  app().innerHTML = `
    <div class="card result">
      <div class="muted">Session complete · ${esc(ses.label)}</div>
      <div class="score">${pct(correct, rows.length)}</div>
      <div class="stats">
        <div class="stat"><span class="muted">Correct</span><b>${correct}</b></div>
        <div class="stat"><span class="muted">Wrong</span><b>${wrong}</b></div>
        <div class="stat"><span class="muted">Unanswered</span><b>${skipped}</b></div>
        <div class="stat"><span class="muted">Questionable</span><b>${flagged}</b></div>
      </div>
      <div class="row">
        ${missedIds.length ? `<button class="primary" id="retry">Retry missed (${missedIds.length})</button>` : ""}
        <button id="retake">Retake same set</button>
        <a class="button" href="#${esc(s.id)}">Back to dashboard</a>
      </div>
    </div>
    <h3>Review</h3>
    <div class="seg tabs">${["all", "missed", "correct", "flagged"].map((f) => `<button data-f="${f}" class="${f === filter ? "on" : ""}">${f[0].toUpperCase() + f.slice(1)}</button>`).join("")}</div>
    ${shown.length ? "" : `<p class="muted">Nothing here.</p>`}
    ${shown.map((r) => `
      <div class="card review ${r.ok ? "ok" : "bad"}">
        <div class="qhead"><span class="muted">Question ${ses.order.indexOf(r.q.id) + 1}${r.q.topic ? " · " + esc(r.q.topic) : ""}</span>
          <button class="star-btn" data-id="${esc(r.q.id)}">${isMarked(s.id, r.q.id) ? "★" : "☆"}</button></div>
        <p class="qtext">${esc(r.q.q)}</p>
        ${r.q.image ? `<img class="fig" src="${esc(r.q.image)}" alt="Exam figure">` : ""}
        <p>Your answer: ${r.a == null ? "<em>none</em>" : esc(r.q.options[r.a])}<br>Correct answer: <strong>${esc(r.q.options[r.q.answer])}</strong></p>
        ${r.q.explanation ? `<div class="explanation"><strong>💡 Rationale</strong><p>${esc(r.q.explanation)}</p></div>` : ""}
        ${r.q.caveat ? `<div class="caveat"><strong>⚠ Questionable item</strong><p>${esc(r.q.caveat)}</p></div>` : ""}
      </div>`).join("")}`;

  app().querySelectorAll(".tabs button").forEach((b) => b.onclick = () => showResults(s, ses, b.dataset.f));
  app().querySelectorAll(".review .star-btn").forEach((b) => b.onclick = () => { toggleMark(s.id, b.dataset.id); b.textContent = isMarked(s.id, b.dataset.id) ? "★" : "☆"; });
  app().querySelectorAll(".fig").forEach((f) => f.onclick = () => openLightbox(f.getAttribute("src")));
  const pr = Object.assign({}, ses.settings, { shufQ: true, limit: "all" });
  if ($("#retry")) $("#retry").onclick = () => newSession(s, missedIds.map((id) => byId(s, id)), "Retry missed", pr);
  $("#retake").onclick = () => newSession(s, ses.order.map((id) => byId(s, id)), ses.label, Object.assign({}, ses.settings, { limit: "all" }));
}

// ---------- keyboard ----------
function onKey(e) {
  if (!current || !S.session || S.session.done || e.target.matches("input, select, textarea")) return;
  if (!app().querySelector(".opt")) return;
  if ($("#lightbox")) { if (e.key === "Escape") $("#lightbox").remove(); return; }
  const k = e.key.toUpperCase();
  const opts = [...app().querySelectorAll(".opt")];
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === "S") { $("#mark").click(); return; }
  if (/^[A-E]$/.test(k) || /^[1-5]$/.test(k)) {
    const i = /\d/.test(k) ? +k - 1 : k.charCodeAt(0) - 65;
    if (opts[i] && !opts[i].disabled) opts[i].click();
  } else if (e.key === "ArrowRight" || e.key === "Enter") $("#next").click();
  else if (e.key === "ArrowLeft") $("#prev").click();
}

// ---------- figure lightbox ----------
function openLightbox(src) {
  const d = document.createElement("div");
  d.id = "lightbox";
  d.innerHTML = `<img src="${esc(src)}" alt="Enlarged figure"><span class="muted">Click or press Esc to close</span>`;
  d.onclick = () => d.remove();
  document.body.append(d);
}

// ---------- saved data: export / import / reset ----------
function showDataModal() {
  const d = document.createElement("div");
  d.id = "modal";
  d.innerHTML = `<div class="card">
    <h3>Your saved data</h3>
    <p class="muted">Your answers, bookmarks, settings, dark mode, sound setting and any session in progress are saved automatically in this browser only. Export a backup to move them to another device.</p>
    <div class="row">
      <button id="exp">Export backup</button>
      <label class="button">Import backup<input type="file" id="imp" accept=".json,application/json" hidden></label>
      <button id="reset" class="danger">Reset all progress</button>
      <span class="spacer"></span><button id="close">Close</button>
    </div>
    <div id="msg" class="muted small"></div>
  </div>`;
  document.body.append(d);
  const close = () => d.remove();
  d.onclick = (e) => { if (e.target === d) close(); };
  $("#close").onclick = close;
  $("#exp").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: "application/json" }));
    a.download = "practice-quizzes-backup.json"; a.click();
  };
  $("#imp").onchange = async (e) => {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      if (!data || typeof data.progress !== "object") throw 0;
      S = Object.assign({ dark: null, progress: {}, bookmarks: {}, session: null, prefs: {} }, data);
      save(); applyTheme(); $("#msg").textContent = "Backup imported."; route();
    } catch (err) { $("#msg").textContent = "That file isn't a valid backup."; }
  };
  $("#reset").onclick = () => {
    $("#msg").innerHTML = `Delete all answers, bookmarks and sessions? <button id="yes" class="danger small">Yes, reset all</button> <button id="no" class="small">Cancel</button>`;
    $("#yes").onclick = () => { S = { dark: S.dark, sound: S.sound, progress: {}, bookmarks: {}, session: null, prefs: {} }; save(); close(); route(); };
    $("#no").onclick = () => { $("#msg").textContent = ""; };
  };
}
