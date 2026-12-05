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
    const bytes = s.locked.z === "gzip"
      ? await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
      : plain;
    s.questions = JSON.parse(new TextDecoder().decode(bytes));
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
      <p class="muted">Enter the password to open Wuizzme.</p>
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
    if (!window.crypto?.subtle || !window.DecompressionStream) {
      $("#pwmsg").textContent = "This browser is too old to open the quizzes. Open the link in Chrome or Safari instead."; $("#pwmsg").className = "small error";
      return;
    }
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
// soft low two-note "wrong" sound: gentle falling tones, not a harsh buzz
function playWrong() {
  if (S.sound === false) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;
    [311.1, 233.1].forEach((f, i) => { // E-flat4 then B-flat3
      const t0 = now + i * 0.16;
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), lp = audioCtx.createBiquadFilter();
      o.type = "triangle"; o.frequency.value = f;
      lp.type = "lowpass"; lp.frequency.value = 900;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
      o.connect(lp); lp.connect(g); g.connect(audioCtx.destination);
      o.start(t0); o.stop(t0 + 0.32);
    });
  } catch (e) {}
}
function applySound() { const b = $("#sound"); if (b) { b.innerHTML = S.sound === false ? '🔇<span class="lbl"> Sound off</span>' : '🔔<span class="lbl"> Sound on</span>'; b.title = "Answer sounds"; } }

// ---------- helpers ----------
const $ = (sel) => document.querySelector(sel);
const app = () => $("#app");
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const L = (k) => String.fromCharCode(65 + k);
const fmt = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${String(m).padStart(2, "0")}:${x}`; };
const fmtLong = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return [h && h + " h", m && m + " min", (x || !(h || m)) && x + " s"].filter(Boolean).join(" "); };
const EXAM_TIMES = [0, 10, 15, 20, 30, 45, 60, 90, 120, 180];
const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");
const subj = (id) => SUBJECTS.find((s) => s.id === id);
const byId = (s, id) => s.questions.find((q) => q.id === id);
const uniq = (arr) => [...new Set(arr.filter(Boolean))];

function applyTheme() {
  const dark = S.dark ?? matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.content = dark ? "#262624" : "#fff8f3";
  const b = $("#theme"); if (b) b.innerHTML = dark ? '☀<span class="lbl"> Light</span>' : '☾<span class="lbl"> Dark</span>';
}

// ---------- routing ----------
let timerHandle = null;
async function start() {
  // Always open on the subject picker when there is more than one subject.
  if (SUBJECTS.length > 1 && location.hash && !location.hash.startsWith("#game")) history.replaceState(null, "", location.pathname + location.search);
  load(); applyTheme();
  setupApp();
  $("#lock").onclick = lockNow;
  $("#theme").onclick = () => { S.dark = document.documentElement.dataset.theme !== "dark"; save(); applyTheme(); };
  $("#data").onclick = showDataModal;
  applySound();
  $("#game").onclick = () => { location.hash = "game"; };
  $("#sound").onclick = () => { S.sound = S.sound === false; save(); applySound(); if (S.sound) playCorrect(); };
  window.addEventListener("hashchange", route);
  document.addEventListener("keydown", onKey);
  document.addEventListener("keydown", onFlashKey);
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
  flash = null;
  stopGame(); stopMini();
  if (lockedSubjects().length) return;
  SUBJECTS.forEach(applyEdits);
  if (location.hash === "#game") { showGameMenu(); return; }
  if (location.hash === "#game/run") { showGame(); return; }
  if (location.hash.startsWith("#game/")) { showMini(location.hash.slice(6)); return; }
  const s = subj(location.hash.slice(1));
  const bm = /^#block(\d)$/.exec(location.hash);
  if (s) showDashboard(s);
  else if (bm) showBlock(+bm[1]);
  else if (SUBJECTS.length === 1 && !location.hash) location.replace("#" + SUBJECTS[0].id);
  else showHome();
}

// ---------- home: pick a block (Lloyd, Dec 5) ----------
// Blocks 1-6. Subjects belong to a block (s.block, default 4); subjects with a
// `category` (e.g. "Block exams") are shown in a collapsible group on the block page.
const BLOCKS = [1, 2, 3, 4, 5, 6];
const blockOf = (s) => +(s.block || 4);
const blockSubjects = (n) => SUBJECTS.filter((s) => blockOf(s) === n);
function subjectCard(s, i) {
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
}
function showHome() {
  app().innerHTML = `
    <div class="hero home-page">
      <h2 class="big">Pick a Block</h2>
      <div class="hero-sub">Choose a block, then a subject. Your progress is saved separately for each subject.</div>
    </div>
    <div class="subjects blocks">` + BLOCKS.map((b, i) => {
      const list = blockSubjects(b);
      if (!list.length) return `
      <a class="card subject block-card tone${i % 4} soon" href="#block${b}">
        <div class="subj-icon block-num">${b}</div>
        <div class="subj-body">
          <h2>Block ${b}</h2>
          <div class="muted">Ongoing development</div>
          <div class="subj-meta"><span>Coming soon</span><span>🛠</span></div>
        </div>
      </a>`;
      const qs = list.flatMap((s) => s.questions.map((q) => [s.id, q.id]));
      const done = qs.filter(([sid, id]) => prog(sid)[id]).length, n = qs.length;
      return `
      <a class="card subject block-card tone${i % 4}" href="#block${b}">
        <div class="subj-icon block-num">${b}</div>
        <div class="subj-body">
          <h2>Block ${b}</h2>
          <div class="muted">${list.map((s) => esc(s.title)).join(" · ")}</div>
          <div class="subj-meta"><span>${n} questions</span><span>${done ? pct(done, n) + " done" : "Not started"}</span></div>
          <div class="progress"><div style="width:${n ? (done / n) * 100 : 0}%"></div></div>
        </div>
      </a>`;
    }).join("") + `</div>`;
}
function showBlock(b) {
  const list = blockSubjects(b);
  const back = `<a href="#" class="small switch" id="all-blocks">⇄ All blocks</a>`;
  if (!list.length) {
    app().innerHTML = `
    <div class="hero home-page"><div class="title-row"><div><h2 class="big">Block ${b}</h2><div class="hero-sub">Ongoing development</div></div><div class="hero-actions">${back}</div></div></div>
    <div class="card ongoing"><img src="ongoing-dev.png?v=59" alt="Sorry, still ongoing development" width="860" height="826"></div>`;
  } else {
    const main = list.filter((s) => !s.category), cats = uniq(list.filter((s) => s.category).map((s) => s.category));
    app().innerHTML = `
    <div class="hero home-page"><div class="title-row"><div><h2 class="big">Block ${b}</h2><div class="hero-sub">Pick a subject. Your progress is saved separately for each one.</div></div><div class="hero-actions">${back}</div></div></div>
    ${main.length ? `<div class="subjects">${main.map(subjectCard).join("")}</div>` : ""}
    ${cats.map((c) => { const ss = list.filter((s) => s.category === c); return `
    <details class="examgroup blockcat" open><summary><span>${esc(c)}</span><span class="muted small">${ss.length} set${ss.length === 1 ? "" : "s"} · ${ss.reduce((n, s) => n + s.questions.length, 0)} questions</span></summary>
      <div class="subjects">${ss.map((s, i) => subjectCard(s, i + main.length)).join("")}</div></details>`; }).join("")}`;
  }
  $("#all-blocks").onclick = (e) => { e.preventDefault(); location.hash = ""; showHome(); };
}

// ---------- subject dashboard ----------
// Groups past exams by quiz number ("Quiz 2 – February 5, 2025" shows as "2025" under "Quiz 2"),
// dates newest first, undated sets last. Exams without a quiz number go in an
// unnamed group (shown as a plain list) or, when other groups exist, in "Other".
const isGen = (e) => /predicted set/i.test(e || "");
function examGroups(exams) {
  const groups = new Map();
  for (const e of exams) {
    const m = /^(Quiz\s*\d+|Block Exam)\s*[–—-]\s*(.+)$/i.exec(e);
    const name = m ? m[1].replace(/\s+/, " ") : "";
    if (!groups.has(name)) groups.set(name, []);
    const rest = m ? m[2] : e, t = Date.parse(rest);
    // Lloyd asked for the academic year (June start), e.g. Nov 2016 or Feb 2017 -> "A.Y. - 2016–2017".
    const d = new Date(t), y = d.getFullYear() - (d.getMonth() < 5 ? 1 : 0);
    const span = /(\d{4})\s*[–—-]\s*(\d{4})/.exec(rest); // e.g. "2023–2024 school year (no exact date)"
    groups.get(name).push({ exam: e, label: !isNaN(t) ? `A.Y. - ${y}–${y + 1}` : span ? `A.Y. - ${span[1]}–${span[2]}` : rest, t });
  }
  // Two exams of the same quiz in one year get "2025 (1)", "2025 (2)", oldest first.
  for (const items of groups.values()) {
    const same = {};
    items.forEach((it) => (same[it.label] = same[it.label] || []).push(it));
    Object.values(same).filter((a) => a.length > 1).forEach((a) => a.sort((x, y) => x.t - y.t).forEach((it, i) => it.label += ` (${i + 1})`));
  }
  const byDate = (a, b) => isNaN(a.t) || isNaN(b.t) ? isNaN(a.t) - isNaN(b.t) : b.t - a.t;
  const named = [...groups.keys()].filter(Boolean).sort((a, b) => (parseInt(a.replace(/\D/g, "")) || 0) - (parseInt(b.replace(/\D/g, "")) || 0));
  // Generated "High-yield predicted set" cards (Lloyd asked for them, Dec 5) go first in their group.
  const order = (a, b) => isGen(b.exam) - isGen(a.exam) || byDate(a, b);
  const out = named.map((name) => ({ name, items: groups.get(name).sort(order) }));
  if (groups.has("")) out.push({ name: named.length ? "Other" : "", items: groups.get("").sort(order) });
  return out;
}

function showDashboard(s) {
  const p = prog(s.id), qs = s.questions;
  const answered = qs.filter((q) => p[q.id]).length;
  const correct = qs.filter((q) => p[q.id]?.ok).length;
  const caveats = qs.filter((q) => q.caveat);
  const weak = qs.filter((q) => p[q.id] && !p[q.id].ok);
  const saved = qs.filter((q) => isMarked(s.id, q.id));
  const exams = uniq(qs.map((q) => q.exam)); // keep the order of the question file (newest first)
  const topics = uniq(qs.map((q) => q.topic)).sort();
  const pr = Object.assign({ mode: "practice", shufQ: true, shufC: false, limit: "all", timer: 60, examTime: 0 }, S.prefs);
  const customExam = !EXAM_TIMES.includes(+pr.examTime);
  const ses = S.session && S.session.subject === s.id && !S.session.done ? S.session : null;

  const deck = (key, title, sub, n) => `
    <button class="card deck" data-deck="${esc(key)}" ${n ? "" : "disabled"}>
      <strong>${esc(title)}</strong>${sub ? `<span class="muted">${esc(sub)}</span>` : ""}<span class="badge">${n}</span>
    </button>`;
  // Past exam and topic cards: small label, big title, "N items" pill, practiced/flagged line, percent and a thin bar.
  const pcard = (key, label, title, list) => {
    const n = list.length, done = list.filter((q) => p[q.id]).length, flagged = list.filter((q) => q.caveat).length;
    const f = n ? Math.round(done / n * 100) : 0;
    return `<div class="deckwrap pwrap">
      <button class="card deck pcard" data-deck="${esc(key)}" ${n ? "" : "disabled"}>
        <span class="plabel">${esc(label)}</span>
        <strong class="ptitle">${esc(title)}</strong>
        <span class="pmeta"><span>${done}/${n} practiced${flagged ? ` • ⚠ ${flagged} flagged` : ""}</span><span>${f}%</span></span>
        <span class="pbar"><i style="width:${f}%"></i></span>
      </button>
      <span class="pill">${n} items</span>
      <button class="more" data-more="${esc(key)}" title="More options" aria-label="More options for ${esc(title)}">${KEBAB}</button>
    </div>`;
  };
  const examQs = (e) => qs.filter((q) => q.exam === e), topicQs = (t) => qs.filter((q) => q.topic === t);

  app().innerHTML = `
    <div class="hero">
      <div class="title-row">
        <div><h2 class="big">${esc(s.icon || "")} ${esc(s.title)}</h2><div class="hero-sub">${esc(s.description || "")} · ${qs.length} questions</div></div>
        <div class="hero-actions"><button class="more" id="subj-more" title="More options" aria-label="More options for this subject">${KEBAB}</button><a href="#block${blockOf(s)}" class="small switch" id="all-subj" ${SUBJECTS.length > 1 ? "" : "hidden"}>⇄ Block ${blockOf(s)}</a></div>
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
    ${goalCard()}
    ${mockCard(s)}
    ${toolsCard(s)}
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
      <p class="muted small">The timer per item applies in quiz mode only.</p>
      <div class="row examtime">
        <label>⏱ Whole-exam timer <select id="examTime">${EXAM_TIMES.map((v) => `<option value="${v}" ${!customExam && +pr.examTime === v ? "selected" : ""}>${v ? (v >= 60 && v % 60 === 0 ? v / 60 + (v === 60 ? " hour" : " hours") : v + " min") : "Off"}</option>`).join("")}<option value="custom" ${customExam ? "selected" : ""}>Custom…</option></select></label>
        <label id="customWrap" ${customExam ? "" : "hidden"}><input type="number" id="examCustom" min="1" max="600" value="${customExam ? +pr.examTime : 60}"> minutes</label>
      </div>
      <p class="muted small">Counts down while you answer and review, in both modes. When time runs out, the session is submitted automatically.</p>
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
    ${exams.length ? `<h3>Past exams</h3>${examGroups(exams).map((g) => g.name
      ? `<details class="examgroup"><summary><span>${esc(g.name)}</span><span class="muted small">${g.items.length} exam${g.items.length === 1 ? "" : "s"} · ${g.items.reduce((n, it) => n + qs.filter((q) => q.exam === it.exam).length, 0)} questions</span></summary>
          <div class="decks">${g.items.map((it) => pcard("exam:" + it.exam, (g.name === "Other" ? "Past exam" : g.name) + (isGen(it.exam) ? " · AI-generated" : ""), it.label, examQs(it.exam))).join("")}</div></details>`
      : `<div class="decks">${g.items.map((it) => pcard("exam:" + it.exam, isGen(it.exam) ? "AI-generated" : "Past exam", it.label, examQs(it.exam))).join("")}</div>`).join("")}` : ""}
    ${topics.length ? `<h3>Study by topic</h3><details class="examgroup"><summary><span>Topics</span><span class="muted small">${topics.length} topic${topics.length === 1 ? "" : "s"} · ${qs.filter((q) => q.topic).length} questions</span></summary>
      <div class="decks">${topics.map((t) => pcard("topic:" + t, "Topic", t, topicQs(t))).join("")}</div></details>` : ""}
  `;

  const readPrefs = () => {
    S.prefs = {
      mode: $("#mode .on").dataset.v, shufQ: $("#shufQ").checked, shufC: $("#shufC").checked,
      limit: $("#limit").value, timer: +$("#timer").value,
      examTime: $("#examTime").value === "custom" ? Math.min(600, Math.max(1, Math.round(+$("#examCustom").value) || 60)) : +$("#examTime").value,
    };
    save();
    return S.prefs;
  };
  app().querySelectorAll("#mode button").forEach((b) => b.onclick = () => {
    app().querySelectorAll("#mode button").forEach((x) => x.classList.toggle("on", x === b)); readPrefs();
  });
  ["#shufQ", "#shufC", "#limit", "#timer", "#examCustom"].forEach((id) => $(id).onchange = readPrefs);
  $("#examTime").onchange = () => { $("#customWrap").hidden = $("#examTime").value !== "custom"; readPrefs(); };
  if ($("#all-subj")) $("#all-subj").onclick = (e) => { e.preventDefault(); location.hash = "block" + blockOf(s); };
  wireMock(s);
  wireTools(s, readPrefs);
  $("#goalSel").onchange = () => { S.goal = +$("#goalSel").value; save(); showDashboard(s); };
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
  // Exam and topic names for the reset confirmation, e.g. "Quiz 2 · 2025".
  const names = {};
  examGroups(exams).forEach((g) => g.items.forEach((it) => names["exam:" + it.exam] = g.name ? `${g.name} · ${it.label}` : it.label));
  app().querySelectorAll(".deckwrap .more").forEach((b) => b.onclick = () => {
    const key = b.dataset.more, [list] = pick(key), kind = key.startsWith("exam:") ? "past exam" : "topic";
    const done = list.filter((q) => p[q.id]).length;
    openMenu(b, [{ label: "📖 Review answers", disabled: !list.length, run: () => showReview(s, list, names[key] || key.slice(key.indexOf(":") + 1), kind) },
      { label: done ? `↺ Reset progress (${done} answered)` : "↺ Reset progress (nothing answered yet)", danger: true, disabled: !done,
      run: () => confirmReset(s, `${names[key] || key.slice(key.indexOf(":") + 1)}`, kind, list, false) }]);
  });
  $("#subj-more").onclick = () => {
    const nEdits = Object.keys(edits(s.id)).length, mocks = S.mockHistory ? (S.mockHistory[s.id] || []).length : 0;
    openMenu($("#subj-more"), [
      { label: "⬇ Export my question edits" + (nEdits ? ` (${nEdits})` : ""), disabled: !nEdits, run: () => exportEdits(s) },
      { label: "✎ Undo all my question edits", disabled: !nEdits, run: () => confirmUndoEdits(s) },
      { label: "↺ Reset progress for this subject", danger: true, disabled: !answered && !mocks, run: () => confirmReset(s, s.title, "subject", qs, true) },
    ]);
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
    examLimit: (+pr.examTime || 0) * 60,
    settings: pr,
    mock: !!pr.mock,
  };
  save();
  runSession(s);
}

let current = null; // { s, ses, grid }
function runSession(s) {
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
      ${ses.examLimit ? `<span id="examclock" class="clock exam ${ses.examLimit - ses.elapsed <= 300 ? "low" : ""}" title="Time left for the whole exam">⏱ ${fmt(ses.examLimit - ses.elapsed)}</span>` : ""}
      ${ses.timer ? `<span id="clock" class="clock" title="Time left for this item">${fmt(ses.timeLeft[id])}</span>` : ""}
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
        <span class="muted">Question ${ses.index + 1} of ${ses.order.length}${q.exam ? " · " + esc(q.exam) : ""}${q.topic ? " · " + esc(q.topic) : ""}${q.generated ? " · ✨ AI-generated item, not from a past paper" : ""}</span>
        <span class="qtools">${edits(s.id)[id] ? `<span class="edited" title="You edited this question in this browser">✎ edited</span>` : ""}<button id="mark" class="star-btn" title="Bookmark (S)">${isMarked(s.id, id) ? "★" : "☆"}</button><button id="qmore" class="more" title="More options" aria-label="More options for this question">${KEBAB}</button></span>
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
  $("#qmore").onclick = () => questionMenu($("#qmore"), s, id, renderQuestion);
  $("#gridbtn").onclick = () => { current.grid = !current.grid; $("#grid").hidden = !current.grid; };
  app().querySelectorAll(".cell[data-i]").forEach((c) => c.onclick = () => go(+c.dataset.i));
  const fig = app().querySelector(".fig");
  if (fig) fig.onclick = () => openLightbox(q.image);

  timerHandle = setInterval(() => {
    ses.elapsed++;
    if (ses.examLimit) {
      const left = ses.examLimit - ses.elapsed;
      $("#examclock").textContent = "⏱ " + fmt(left);
      $("#examclock").classList.toggle("low", left <= 300);
      if (left <= 0) { clearInterval(timerHandle); ses.timeUp = true; reallyFinish(); return; }
    }
    if (ses.timer) {
      if (ses.locked[id] || ses.answers[id] != null) return;
      ses.timeLeft[id] = Math.max(0, ses.timeLeft[id] - 1);
      $("#clock").textContent = fmt(ses.timeLeft[id]);
      $("#clock").classList.toggle("low", ses.timeLeft[id] <= 10);
      if (ses.timeLeft[id] === 0) {
        ses.locked[id] = true; save();
        ses.index + 1 < ses.order.length ? go(ses.index + 1) : finish();
      }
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
    recordAnswer(s.id, id, ok);
    ses.locked[id] = true;
    if (ok) playCorrect(); else playWrong();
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
      if (ses.answers[id] != null) recordAnswer(s.id, id, ses.answers[id] === byId(s, id).answer);
    });
  }
  if (ses.mock && !ses.recorded) {
    const ok = ses.order.filter((id) => ses.answers[id] === byId(s, id).answer).length;
    const h = (S.mockHistory = S.mockHistory || {})[s.id] = S.mockHistory[s.id] || [];
    h.unshift({ t: Date.now(), ok, n: ses.order.length, secs: Math.min(ses.elapsed, ses.examLimit || Infinity), limit: ses.examLimit });
    h.length = Math.min(h.length, 10);
    ses.recorded = true;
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
      ${ses.timeUp ? `<div class="card banner timeup"><strong>⏱ Time's up!</strong> <span class="muted">Your answers were submitted automatically.</span></div>` : ""}
      <div class="score">${pct(correct, rows.length)}</div>
      <div class="timetaken">Time taken: <b>${fmtLong(Math.min(ses.elapsed, ses.examLimit || Infinity))}</b>${ses.examLimit ? ` <span class="muted">of ${fmtLong(ses.examLimit)}</span>` : ""}${Object.keys(ses.answers).length ? ` <span class="muted">· about ${fmtLong(ses.elapsed / Math.max(1, Object.keys(ses.answers).length))} per answered item</span>` : ""}</div>
      <div class="stats">
        <div class="stat"><span class="muted">Correct</span><b>${correct}</b></div>
        <div class="stat"><span class="muted">Wrong</span><b>${wrong}</b></div>
        <div class="stat"><span class="muted">Unanswered</span><b>${skipped}</b></div>
        <div class="stat"><span class="muted">Questionable</span><b>${flagged}</b></div>
      </div>
      <div class="row">
        ${missedIds.length ? `<button class="primary" id="retry">Retry missed (${missedIds.length})</button>` : ""}
        <button id="retake">Retake same set</button>
        ${ses.mock ? `<button id="newmock">New mock exam</button>` : ""}
        <a class="button" href="#${esc(s.id)}">Back to dashboard</a>
      </div>
    </div>
    ${topicBreakdown(rows)}
    <h3>Review</h3>
    <div class="seg tabs">${["all", "missed", "correct", "flagged"].map((f) => `<button data-f="${f}" class="${f === filter ? "on" : ""}">${f[0].toUpperCase() + f.slice(1)}</button>`).join("")}</div>
    ${shown.length ? "" : `<p class="muted">Nothing here.</p>`}
    ${shown.map((r) => `
      <div class="card review ${r.ok ? "ok" : "bad"}">
        <div class="qhead"><span class="muted">Question ${ses.order.indexOf(r.q.id) + 1}${r.q.topic ? " · " + esc(r.q.topic) : ""}</span>
          <span class="qtools">${edits(s.id)[r.q.id] ? `<span class="edited">✎ edited</span>` : ""}<button class="star-btn" data-id="${esc(r.q.id)}">${isMarked(s.id, r.q.id) ? "★" : "☆"}</button><button class="more" data-q="${esc(r.q.id)}" title="More options" aria-label="More options for this question">${KEBAB}</button></span></div>
        <p class="qtext">${esc(r.q.q)}</p>
        ${r.q.image ? `<img class="fig" src="${esc(r.q.image)}" alt="Exam figure">` : ""}
        <p>Your answer: ${r.a == null ? "<em>none</em>" : esc(r.q.options[r.a])}<br>Correct answer: <strong>${esc(r.q.options[r.q.answer])}</strong></p>
        ${r.q.explanation ? `<div class="explanation"><strong>💡 Rationale</strong><p>${esc(r.q.explanation)}</p></div>` : ""}
        ${r.q.caveat ? `<div class="caveat"><strong>⚠ Questionable item</strong><p>${esc(r.q.caveat)}</p></div>` : ""}
      </div>`).join("")}`;

  app().querySelectorAll(".tabs button").forEach((b) => b.onclick = () => showResults(s, ses, b.dataset.f));
  app().querySelectorAll(".review .more").forEach((b) => b.onclick = () => questionMenu(b, s, b.dataset.q, () => showResults(s, ses, filter)));
  app().querySelectorAll(".review .star-btn").forEach((b) => b.onclick = () => { toggleMark(s.id, b.dataset.id); b.textContent = isMarked(s.id, b.dataset.id) ? "★" : "☆"; });
  app().querySelectorAll(".fig").forEach((f) => f.onclick = () => openLightbox(f.getAttribute("src")));
  const pr = Object.assign({}, ses.settings, { shufQ: true, limit: "all" });
  if ($("#retry")) $("#retry").onclick = () => newSession(s, missedIds.map((id) => byId(s, id)), "Retry missed", pr);
  $("#retake").onclick = () => newSession(s, ses.order.map((id) => byId(s, id)), ses.label, Object.assign({}, ses.settings, { limit: "all" }));
  if ($("#newmock")) $("#newmock").onclick = () => startMock(s);
}

// ---------- review answers (read-only, from a past exam or topic menu) ----------
// Every question of the set as one scrollable list of cards: correct choice
// highlighted, rationale and any Questionable note shown. Nothing is recorded.
function showReview(s, list, name, kind) {
  clearInterval(timerHandle);
  const back = () => { showDashboard(s); window.scrollTo(0, 0); };
  const draw = () => {
    app().innerHTML = `
    <div class="card review-head">
      <div class="row"><button id="rv-back">← Back</button><span class="spacer"></span><span class="muted small">${list.length} question${list.length === 1 ? "" : "s"}</span></div>
      <h2>Review answers · ${esc(name)}</h2>
      <div class="muted small">${esc(kind === "topic" ? "Topic" : "Past exam")} · Correct answers are highlighted. Just scroll; nothing here is graded or saved.</div>
    </div>
    ${list.map((q, i) => `
      <div class="card review answers">
        <div class="qhead"><span class="muted">Question ${i + 1}${q.topic && kind !== "topic" ? " · " + esc(q.topic) : ""}</span>
          <span class="qtools">${edits(s.id)[q.id] ? `<span class="edited">✎ edited</span>` : ""}<button class="star-btn" data-id="${esc(q.id)}" title="Bookmark">${isMarked(s.id, q.id) ? "★" : "☆"}</button><button class="more" data-q="${esc(q.id)}" title="More options" aria-label="More options for this question">${KEBAB}</button></span></div>
        <p class="qtext">${esc(q.q)}</p>
        ${q.image ? `<img class="fig" src="${esc(q.image)}" alt="Exam figure" title="Click to enlarge">` : ""}
        <div class="options">${q.options.map((o, k) => `<div class="opt ${k === q.answer ? "correct" : ""}"><b>${L(k)}</b><span>${esc(o)}</span>${k === q.answer ? `<em class="tick">✓</em>` : ""}</div>`).join("")}</div>
        ${q.explanation ? `<div class="explanation"><strong>💡 Rationale</strong><p>${esc(q.explanation)}</p></div>` : ""}
        ${q.caveat ? `<div class="caveat"><strong>⚠ Questionable item</strong><p>${esc(q.caveat)}</p></div>` : ""}
      </div>`).join("")}
    <div class="row review-foot"><button id="rv-back2">← Back to dashboard</button><span class="spacer"></span><button id="rv-top">↑ Top</button></div>`;
    $("#rv-back").onclick = back; $("#rv-back2").onclick = back;
    $("#rv-top").onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
    app().querySelectorAll(".review .more").forEach((b) => b.onclick = () => questionMenu(b, s, b.dataset.q, () => { const y = window.scrollY; draw(); window.scrollTo(0, y); }));
    app().querySelectorAll(".review .star-btn").forEach((b) => b.onclick = () => { toggleMark(s.id, b.dataset.id); b.textContent = isMarked(s.id, b.dataset.id) ? "★" : "☆"; });
    app().querySelectorAll(".fig").forEach((f) => f.onclick = () => openLightbox(f.getAttribute("src")));
  };
  draw();
  window.scrollTo(0, 0);
}

// ---------- mock exam ----------
// A random mix of questions under exam conditions: quiz mode (graded at the
// end), one countdown for the whole exam, and a per-topic breakdown after.
// Scores are kept only in this browser (S.mockHistory), like all other progress.
const mockPrefs = (s) => {
  const m = Object.assign({ count: 100, minutes: 60, even: true }, S.mockPrefs);
  return Object.assign({}, m, { count: Math.min(m.count, s.questions.length) });
};
function mockCard(s) {
  const m = mockPrefs(s), n = s.questions.length;
  const hist = (S.mockHistory && S.mockHistory[s.id]) || [];
  const counts = [25, 50, 100, 150, 200].filter((v) => v < n);
  const times = [15, 30, 45, 60, 90, 120, 180];
  return `
    <div class="card mock">
      <div class="mock-head">
        <div><h3>📝 Mock exam</h3>
          <div class="muted small">A random mix of questions under exam conditions. One timer for the whole exam, answers graded at the end.</div></div>
        <button class="primary" id="mockgo">Start mock exam</button>
      </div>
      <div class="row">
        <label>Questions <select id="mockCount">${counts.map((v) => `<option value="${v}" ${m.count === v ? "selected" : ""}>${v}</option>`).join("")}<option value="${n}" ${m.count === n ? "selected" : ""}>All ${n}</option>${counts.includes(m.count) || m.count === n ? "" : `<option value="${m.count}" selected>${m.count}</option>`}</select></label>
        <label>Time <select id="mockTime">${times.map((v) => `<option value="${v}" ${m.minutes === v ? "selected" : ""}>${v >= 60 && v % 60 === 0 ? v / 60 + (v === 60 ? " hour" : " hours") : v >= 60 ? Math.floor(v / 60) + " h " + (v % 60) + " min" : v + " min"}</option>`).join("")}${times.includes(m.minutes) ? "" : `<option value="${m.minutes}" selected>${m.minutes} min</option>`}</select></label>
        <label><input type="checkbox" id="mockEven" ${m.even ? "checked" : ""}> Mix evenly across topics</label>
      </div>
      <p class="muted small" id="mockPace">About ${Math.round((m.minutes * 60) / m.count)} seconds per question.</p>
      ${hist.length ? `<details class="mockhist"><summary>Your past mock exams (${hist.length})</summary>
        <table>${hist.map((h) => `<tr><td>${new Date(h.t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</td><td><b>${pct(h.ok, h.n)}</b></td><td class="muted">${h.ok} / ${h.n}</td><td class="muted">${fmtLong(h.secs)}</td></tr>`).join("")}</table>
        <div class="muted small">Saved only in this browser. Nobody else can see them.</div></details>` : ""}
    </div>`;
}
function wireMock(s) {
  const read = () => {
    S.mockPrefs = { count: +$("#mockCount").value, minutes: +$("#mockTime").value, even: $("#mockEven").checked };
    save();
    $("#mockPace").textContent = `About ${Math.round((S.mockPrefs.minutes * 60) / S.mockPrefs.count)} seconds per question.`;
  };
  ["#mockCount", "#mockTime", "#mockEven"].forEach((id) => $(id).onchange = read);
  $("#mockgo").onclick = () => { read(); startMock(s); };
}
function startMock(s) {
  const m = mockPrefs(s);
  let picked;
  const topics = uniq(s.questions.map((q) => q.topic));
  if (m.even && topics.length > 1) {
    // Take turns across topics (each topic's questions shuffled), so every
    // topic gets a fair share; small topics just run out sooner.
    const pools = shuffle(topics).map((t) => shuffle(s.questions.filter((q) => q.topic === t)));
    const untagged = shuffle(s.questions.filter((q) => !q.topic));
    if (untagged.length) pools.push(untagged);
    picked = [];
    while (picked.length < m.count && pools.some((p) => p.length)) {
      for (const p of pools) if (p.length && picked.length < m.count) picked.push(p.pop());
    }
  } else {
    picked = shuffle(s.questions).slice(0, m.count);
  }
  newSession(s, picked, "Mock exam", {
    mode: "quiz", shufQ: true, shufC: false, limit: "all", timer: 0, examTime: m.minutes, mock: true,
  });
}
function topicBreakdown(rows) {
  const by = {};
  rows.forEach((r) => { const t = r.q.topic || "Other"; (by[t] = by[t] || { ok: 0, n: 0 }).n++; if (r.ok) by[t].ok++; });
  const list = Object.entries(by);
  if (list.length < 2) return "";
  list.sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n || b[1].n - a[1].n);
  return `<h3>By topic</h3><div class="card topics">
    <p class="muted small">Weakest topics first.</p>
    ${list.map(([t, v]) => {
      const p = Math.round((v.ok / v.n) * 100);
      return `<div class="trow"><span class="tname">${esc(t)}</span><span class="tbar"><i class="${p >= 75 ? "hi" : p >= 50 ? "mid" : "lo"}" style="width:${p}%"></i></span><span class="tpct"><b>${p}%</b> <span class="muted">${v.ok}/${v.n}</span></span></div>`;
    }).join("")}
  </div>`;
}

// ---------- daily goal and streak ----------
// S.daily["YYYY-MM-DD"] = questions answered that day (any subject, any mode,
// flashcards included). A day counts toward the streak when it meets the goal.
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const goalOf = () => S.goal || 30;
function countToday() { const k = dayKey(); (S.daily = S.daily || {})[k] = (S.daily[k] || 0) + 1; }
function streakInfo() {
  const daily = S.daily || {}, goal = goalOf(), d = new Date();
  const met = (x) => (daily[dayKey(x)] || 0) >= goal;
  let n = 0;
  if (!met(d)) d.setDate(d.getDate() - 1); // today still in progress: count from yesterday
  while (met(d)) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function goalCard() {
  const daily = S.daily || {}, goal = goalOf(), today = daily[dayKey()] || 0, streak = streakInfo();
  const left = Math.max(0, goal - today);
  const mon = new Date(); mon.setHours(12, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const todayK = dayKey();
  const week = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name, i) => {
    const x = new Date(mon); x.setDate(mon.getDate() + i);
    const k = dayKey(x), c = daily[k] || 0;
    return `<span class="wday ${c >= goal ? "met" : c ? "part" : ""} ${k === todayK ? "today" : ""}" title="${c} answered"><i>${c >= goal ? "✓" : ""}</i>${name}</span>`;
  }).join("");
  const msg = left ? (streak ? `${left} more to keep your ${streak}-day streak` : `${left} more to start a streak`) : "Goal met today. Nice work!";
  return `
    <div class="card goal">
      <div class="goal-top">
        <div><span class="plabel">Today's goal</span>
          <div class="goal-num"><b>${today}</b> / ${goal} questions</div></div>
        <div class="streak ${streak ? "" : "zero"}">🔥 ${streak}-day streak</div>
      </div>
      <span class="pbar"><i style="width:${Math.min(100, (today / goal) * 100)}%"></i></span>
      <div class="goal-msg"><span class="muted small">${msg}</span>
        <label class="small muted">Daily goal <select id="goalSel">${[10, 20, 30, 50, 75, 100, 150].concat([10, 20, 30, 50, 75, 100, 150].includes(goal) ? [] : [goal]).map((v) => `<option value="${v}" ${v === goal ? "selected" : ""}>${v}</option>`).join("")}</select></label></div>
      <div class="week">${week}</div>
    </div>`;
}

// ---------- answers, smart review (spaced repetition) ----------
// Every graded answer goes through recordAnswer. A wrong answer (or "Didn't
// know" on a flashcard) puts the question in smart review, due again in 1 day.
// Each correct answer there pushes it further out (3, 7, 14 days); one more
// correct answer after that and it graduates (leaves smart review).
// S.srs[subjectId][questionId] = { box, due } — saved in this browser only.
const DAY = 86400000;
const SRS_DAYS = [1, 3, 7, 14];
const srs = (sid) => ((S.srs = S.srs || {})[sid] = S.srs[sid] || {});
function recordAnswer(sid, id, ok) {
  prog(sid)[id] = { ok, t: Date.now() };
  countToday();
  srsResult(sid, id, ok);
}
function srsResult(sid, id, ok) {
  const r = srs(sid), e = r[id];
  if (!ok) { r[id] = { box: 0, due: Date.now() + SRS_DAYS[0] * DAY }; return; }
  if (!e) return;
  if (e.box + 1 >= SRS_DAYS.length) { delete r[id]; return; }
  e.box++; e.due = Date.now() + SRS_DAYS[e.box] * DAY;
}
// Questions already answered wrong before smart review existed join it, due now.
function srsSeed(s) {
  const p = prog(s.id), r = srs(s.id);
  s.questions.forEach((q) => { if (p[q.id] && p[q.id].ok === false && !r[q.id]) r[q.id] = { box: 0, due: p[q.id].t || 0 }; });
}
function srsStatus(s) {
  srsSeed(s);
  const r = srs(s.id), now = Date.now(), ids = new Set(s.questions.map((q) => q.id));
  const all = Object.entries(r).filter(([id]) => ids.has(id));
  const due = all.filter(([, e]) => e.due <= now).map(([id]) => byId(s, id));
  const next = all.filter(([, e]) => e.due > now).reduce((m, [, e]) => Math.min(m, e.due), Infinity);
  return { due, total: all.length, next };
}
const whenText = (t) => {
  const d = Math.ceil((t - Date.now()) / DAY);
  return d <= 1 ? "tomorrow" : `in ${d} days`;
};

// ---------- study tools card: accuracy by topic, smart review, flashcards ----------
function toolsCard(s) {
  const st = srsStatus(s), p = prog(s.id);
  const answered = s.questions.filter((q) => p[q.id]).length;
  return `
    <div class="tools">
      <button class="card tool" id="t-acc">
        <span class="plabel">📊 Accuracy by topic</span>
        <strong>See your weak topics</strong>
        <span class="muted small">${answered ? `Score in each topic, weakest first` : "Answer a few questions first"}</span>
      </button>
      <button class="card tool" id="t-srs">
        <span class="plabel">🔁 Smart review</span>
        <strong>${st.due.length ? `${st.due.length} due now` : "Nothing due"}</strong>
        <span class="muted small">${st.due.length ? "Questions you missed, back for another try" : st.total ? `${st.total} waiting · next ${whenText(st.next)}` : "Missed questions come back here"}</span>
      </button>
      <button class="card tool" id="t-fc">
        <span class="plabel">🃏 Flashcards</span>
        <strong>Quick recall</strong>
        <span class="muted small">Tap to reveal, then mark if you knew it</span>
      </button>
    </div>`;
}
function wireTools(s, readPrefs) {
  $("#t-acc").onclick = () => showAccuracy(s, readPrefs);
  $("#t-srs").onclick = () => {
    const st = srsStatus(s);
    if (!st.due.length) { toast(st.total ? `Nothing due yet. Next review ${whenText(st.next)}.` : "No missed questions yet. Questions you get wrong will come back here."); return; }
    newSession(s, st.due, "Smart review", Object.assign({}, readPrefs(), { mode: "practice", shufQ: true, limit: "all", timer: 0, examTime: 0, mock: false }));
  };
  $("#t-fc").onclick = () => pickFlashDeck(s);
}
// ---------- installable app + offline ----------
// sw.js keeps a saved copy for offline use. When a newer version is downloaded,
// show a tap-to-refresh notice. Progress lives in localStorage and is never touched.
function setupApp() {
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    // Reload only when the student tapped "refresh" (not on the very first install).
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (window.__swRefresh && !reloading) { reloading = true; location.reload(); } });
    navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" }).then((reg) => {
      const offer = (w) => { if (w && navigator.serviceWorker.controller) showUpdate(w); };
      offer(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w && w.addEventListener("statechange", () => { if (w.state === "installed") offer(w); });
      });
      // Check again when the app comes back to the foreground (phones keep it open for days).
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    }).catch(() => {});
  }
  let deferred = null;
  const btn = $("#install");
  // Always offer Install unless we're already running as the installed app. When the browser
  // can't show its own install prompt (iPhone/iPad, Messenger, Samsung etc.) we show the steps.
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (btn) btn.hidden = installed;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });
  window.addEventListener("appinstalled", () => { deferred = null; if (btn) btn.hidden = true; });
  if (btn) btn.onclick = async () => {
    if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; return; }
    showInstallSteps();
  };
}
function showInstallSteps() {
  const ua = navigator.userAgent;
  const inApp = /FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Line\/|MicroMessenger/i.test(ua);
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const steps = inApp
    ? `<p>You're inside Messenger (or another app's browser), which can't install apps.</p>
       <ol><li>Tap the <b>⋯</b> or <b>⋮</b> menu at the top right.</li>
       <li>Choose <b>Open in ${ios ? "Safari" : "Chrome"}</b> (or "Open in browser").</li>
       <li>Then tap <b>⬇ Install app</b> again there.</li></ol>`
    : ios
    ? `<ol><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (square with an arrow ↑).</li>
       <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>`
    : `<ol><li>Tap the <b>⋮</b> menu at the top right of Chrome.</li>
       <li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Tap <b>Install</b>.</li></ol>`;
  const d = document.createElement("div");
  d.id = "modal";
  d.innerHTML = `<div class="card"><h3>Install the app</h3>${steps}
    <p class="muted small">Once installed it opens from your home screen and works without signal.</p>
    <div class="row"><span class="spacer"></span><button id="close">OK</button></div></div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  d.querySelector("#close").onclick = close;
  d.onclick = (e) => { if (e.target === d) close(); };
}
const GRUMPY_CAT = '<svg class="cat" viewBox="0 0 48 48" width="36" height="36" aria-hidden="true">' +
  '<path d="M9 21 L8 6 Q8 4 10 5 L19 12 Q24 11 29 12 L38 5 Q40 4 40 6 L39 21 Q43 28 40 35 Q35 43 24 43 Q13 43 8 35 Q5 28 9 21 Z" fill="#55515c" stroke="#2b2733" stroke-width="2" stroke-linejoin="round"/>' +
  '<path d="M11 9 L17 13 L12 16 Z M37 9 L31 13 L36 16 Z" fill="#3a3640"/>' +
  '<ellipse cx="16.5" cy="26" rx="5" ry="3.6" fill="#fff" stroke="#2b2733" stroke-width="1.4"/>' +
  '<ellipse cx="31.5" cy="26" rx="5" ry="3.6" fill="#fff" stroke="#2b2733" stroke-width="1.4"/>' +
  '<circle cx="17.8" cy="27.2" r="1.9" fill="#1d1a22"/><circle cx="30.2" cy="27.2" r="1.9" fill="#1d1a22"/>' +
  '<path d="M10.5 25.2 Q16 21 22 24.2 M37.5 25.2 Q32 21 26 24.2" fill="#55515c" stroke="#2b2733" stroke-width="2" stroke-linecap="round"/>' +
  '<path d="M21 18.5 V21 M24 18 V20.8 M27 18.5 V21" stroke="#2b2733" stroke-width="1.3" stroke-linecap="round"/>' +
  '<path d="M22.6 31.2 L25.4 31.2 L24 32.6 Z" fill="#2b2733"/>' +
  '<path d="M20.5 36.2 Q24 33.2 27.5 36.2" fill="none" stroke="#2b2733" stroke-width="1.6" stroke-linecap="round"/>' +
  '<ellipse cx="12" cy="32" rx="2.4" ry="1.5" fill="#f9a8b4" opacity=".9"/><ellipse cx="36" cy="32" rx="2.4" ry="1.5" fill="#f9a8b4" opacity=".9"/>' +
  '<path d="M6 30 L1 29 M6 33 L1 34 M42 30 L47 29 M42 33 L47 34" stroke="#2b2733" stroke-width="1" stroke-linecap="round"/>' +
  '</svg>';
// Update popup. The "What's new" list comes from changelog.json (edit that file on each deploy).
// "Later" hides it for this browser session. It waits while a quiz/exam is in progress.
function showUpdate(worker, force) {
  if (window.__updShown || (!force && sessionStorage.getItem("updLater"))) { if (!window.__updShown) updButton(worker); return; }
  if (document.querySelector(".quizbar")) { clearTimeout(window.__updWait); window.__updWait = setTimeout(() => showUpdate(worker), 3000); return; }
  window.__updShown = true;
  const d = document.createElement("div");
  d.id = "modal"; d.className = "upd-modal";
  d.innerHTML = `<div class="card upd-card">
    <div class="upd-head">${GRUMPY_CAT}<div><h3>New update available</h3>
    <p class="muted small">Your progress, bookmarks and scores stay saved.</p></div></div>
    <details class="upd-news"><summary>What's new</summary><div class="upd-list muted small">Loading…</div></details>
    <div class="row upd-btns"><button id="upd-later">Later</button><button id="upd-now" class="primary">Update now</button></div></div>`;
  document.body.appendChild(d);
  fetch("changelog.json", { cache: "no-store" }).then((r) => r.json()).then((c) => {
    const v = (c.versions || [])[0];
    d.querySelector(".upd-list").outerHTML = v ? `<p class="upd-ver">Version ${esc(v.version)}${v.date ? " · " + esc(v.date) : ""}</p><ul class="upd-list">${
      v.changes.map((x) => `<li><span class="upd-tag">${esc(x.tag)}</span><span>${esc(x.text)}</span></li>`).join("")}</ul>`
      : `<p class="upd-list muted small">Small fixes and improvements.</p>`;
  }).catch(() => { const l = d.querySelector(".upd-list"); if (l) l.textContent = "Small fixes and improvements."; });
  d.querySelector("#upd-later").onclick = () => { sessionStorage.setItem("updLater", "1"); d.remove(); window.__updShown = false; updButton(worker); };
  d.querySelector("#upd-now").onclick = (e) => { e.target.disabled = true; e.target.textContent = "Updating…"; window.__swRefresh = true; worker.postMessage("skipWaiting"); };
}
// After "Later": a small "Update" button in the header reopens the popup.
function updButton(worker) {
  if ($("#upd-btn")) return;
  const b = document.createElement("button");
  b.id = "upd-btn"; b.className = "small"; b.title = "Update available";
  b.innerHTML = '⟳<span class="lbl"> Update</span>';
  b.onclick = () => { b.remove(); showUpdate(worker, true); };
  const i = $("#install"); i ? i.before(b) : document.body.append(b);
}
function toast(msg) {
  const old = $("#toast"); if (old) old.remove();
  const t = document.createElement("div");
  t.id = "toast"; t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

// ---------- accuracy by topic ----------
// Uses each question's latest answer, like the Accuracy stat on the dashboard.
function showAccuracy(s, readPrefs) {
  clearInterval(timerHandle);
  const p = prog(s.id);
  const topics = uniq(s.questions.map((q) => q.topic));
  const rows = topics.map((t) => {
    const list = s.questions.filter((q) => q.topic === t);
    const ans = list.filter((q) => p[q.id]), ok = ans.filter((q) => p[q.id].ok).length;
    return { t, list, n: list.length, a: ans.length, ok, pc: ans.length ? Math.round((ok / ans.length) * 100) : null };
  });
  rows.sort((x, y) => (x.pc == null) - (y.pc == null) || (x.pc ?? 0) - (y.pc ?? 0) || y.a - x.a || x.t.localeCompare(y.t));
  const tone = (pc) => (pc < 60 ? "lo" : pc < 75 ? "mid" : "hi");
  const tot = rows.reduce((m, r) => ({ a: m.a + r.a, ok: m.ok + r.ok }), { a: 0, ok: 0 });
  app().innerHTML = `
    <div class="card review-head">
      <div class="row"><button id="ac-back">← Back</button></div>
      <h2>📊 Accuracy by topic</h2>
      <div class="muted small">${esc(s.title)} · Overall ${pct(tot.ok, tot.a)} on ${tot.a} answered. Weakest topics first. Tap a topic to practice it.</div>
      <div class="legend muted small"><span class="dot lo"></span>Below 60% <span class="dot mid"></span>60–74% <span class="dot hi"></span>75% and up</div>
    </div>
    ${rows.length ? `<div class="decks">${rows.map((r, i) => `
      <button class="card deck acard ${r.pc == null ? "none" : tone(r.pc)}" data-i="${i}">
        <span class="plabel">Topic</span>
        <strong class="ptitle">${esc(r.t)}</strong>
        <span class="apct">${r.pc == null ? "—" : r.pc + "%"}</span>
        <span class="pmeta"><span>${r.a ? `${r.ok}/${r.a} correct` : "Not started"}</span><span>${r.a}/${r.n} answered</span></span>
        <span class="pbar"><i style="width:${r.pc ?? 0}%"></i></span>
      </button>`).join("")}</div>` : `<p class="muted">This subject has no topics yet.</p>`}
    <div class="row review-foot"><button id="ac-back2">← Back to dashboard</button></div>`;
  const back = () => { showDashboard(s); window.scrollTo(0, 0); };
  $("#ac-back").onclick = back; $("#ac-back2").onclick = back;
  app().querySelectorAll(".acard").forEach((b) => b.onclick = () => {
    const r = rows[+b.dataset.i];
    newSession(s, r.list, r.t, Object.assign({ mode: "practice", shufQ: true, shufC: false, limit: "all", timer: 60, examTime: 0 }, S.prefs));
  });
  window.scrollTo(0, 0);
}

// ---------- flashcards ----------
// See the question, tap to reveal the answer and rationale, then mark
// "Knew it" or "Didn't know". "Didn't know" puts the card in smart review.
let flash = null; // { s, cards, i, shown, knew: [], missed: [] }
function pickFlashDeck(s) {
  const qs = s.questions, p = prog(s.id);
  const groups = [["Quick decks", [["all", "All questions", qs], ["weak", "Weak spots", qs.filter((q) => p[q.id] && !p[q.id].ok)], ["saved", "Bookmarked", qs.filter((q) => isMarked(s.id, q.id))], ["srs", "Smart review (all waiting)", qs.filter((q) => srs(s.id)[q.id])]]]];
  const ex = []; examGroups(uniq(qs.map((q) => q.exam))).forEach((g) => g.items.forEach((it) => ex.push(["exam:" + it.exam, (g.name ? g.name + " · " : "") + it.label, qs.filter((q) => q.exam === it.exam)])));
  if (ex.length) groups.push(["Past exams", ex]);
  const tp = uniq(qs.map((q) => q.topic)).sort().map((t) => ["topic:" + t, t, qs.filter((q) => q.topic === t)]);
  if (tp.length) groups.push(["Topics", tp]);
  const all = groups.flatMap((g) => g[1]);
  const last = S.flashPrefs || { deck: "all", count: "25" };
  const d = document.createElement("div");
  d.id = "modal";
  d.innerHTML = `<div class="card">
    <h3>🃏 Flashcards</h3>
    <p class="muted small">See the question, tap to reveal the answer, then mark whether you knew it. Cards you didn't know go to smart review.</p>
    <label class="block">Deck <select id="fcdeck">${groups.map(([g, items]) => `<optgroup label="${esc(g)}">${items.map(([k, label, list]) => `<option value="${esc(k)}" ${k === last.deck ? "selected" : ""} ${list.length ? "" : "disabled"}>${esc(label)} (${list.length})</option>`).join("")}</optgroup>`).join("")}</select></label>
    <div class="row">
      <label>Cards <select id="fccount">${["10", "25", "50", "all"].map((v) => `<option value="${v}" ${String(last.count) === v ? "selected" : ""}>${v === "all" ? "All" : v}</option>`).join("")}</select></label>
      <label><input type="checkbox" id="fcshuf" ${last.shuffle === false ? "" : "checked"}> Shuffle</label>
    </div>
    <div class="row"><button id="fcgo" class="primary">Start flashcards</button><button id="fcno">Cancel</button></div>
  </div>`;
  document.body.append(d);
  const close = () => d.remove();
  d.onclick = (e) => { if (e.target === d) close(); };
  $("#fcno").onclick = close;
  $("#fcgo").onclick = () => {
    const key = $("#fcdeck").value, found = all.find((x) => x[0] === key);
    if (!found || !found[2].length) return;
    S.flashPrefs = { deck: key, count: $("#fccount").value, shuffle: $("#fcshuf").checked }; save();
    let cards = S.flashPrefs.shuffle ? shuffle(found[2]) : found[2].slice();
    if (S.flashPrefs.count !== "all") cards = cards.slice(0, +S.flashPrefs.count);
    close();
    startFlash(s, cards, found[1]);
  };
}
function startFlash(s, cards, label) {
  clearInterval(timerHandle);
  current = null;
  flash = { s, cards, label, i: 0, shown: false, knew: [], missed: [] };
  drawFlash();
}
function drawFlash() {
  const f = flash, q = f.cards[f.i], n = f.cards.length;
  app().innerHTML = `
    <div class="quizbar">
      <a href="#${esc(f.s.id)}" class="muted" id="fc-home">← Home</a>
      <span class="muted">🃏 ${esc(f.label)}</span>
      <span class="spacer"></span>
      <span class="muted">${f.i + 1} / ${n}</span>
      <button id="fc-end" class="small primary">Finish</button>
    </div>
    <div class="progress"><div style="width:${(f.i / n) * 100}%"></div></div>
    <div class="card flashcard ${f.shown ? "shown" : ""}">
      <div class="qhead"><span class="muted">Card ${f.i + 1} of ${n}${q.topic ? " · " + esc(q.topic) : ""}</span>
        <span class="qtools"><button id="mark" class="star-btn" title="Bookmark (S)">${isMarked(f.s.id, q.id) ? "★" : "☆"}</button></span></div>
      <p class="qtext">${esc(q.q)}</p>
      ${q.image ? `<img class="fig" src="${esc(q.image)}" alt="Exam figure" title="Click to enlarge">` : ""}
      <div class="options">${q.options.map((o, k) => `<div class="opt ${f.shown && k === q.answer ? "correct" : ""}"><b>${L(k)}</b><span>${esc(o)}</span>${f.shown && k === q.answer ? `<em class="tick">✓</em>` : ""}</div>`).join("")}</div>
      ${f.shown ? `
        ${q.explanation ? `<div class="explanation"><strong>💡 Rationale</strong><p>${esc(q.explanation)}</p></div>` : ""}
        ${q.caveat ? `<div class="caveat"><strong>⚠ Questionable item</strong><p>${esc(q.caveat)}</p></div>` : ""}
        <div class="row fcmark"><button id="fc-no" class="fc-no">✗ Didn't know</button><button id="fc-yes" class="fc-yes">✓ Knew it</button></div>`
      : `<div class="row fcmark"><button id="fc-show" class="primary">Show answer</button></div>`}
      <p class="muted small keys">Keys: Space shows the answer · K knew it · D didn't know · S bookmark</p>
    </div>`;
  if ($("#fc-show")) $("#fc-show").onclick = () => { f.shown = true; drawFlash(); };
  if ($("#fc-yes")) $("#fc-yes").onclick = () => flashMark(true);
  if ($("#fc-no")) $("#fc-no").onclick = () => flashMark(false);
  $("#fc-end").onclick = flashDone;
  $("#fc-home").onclick = () => { flash = null; };
  $("#mark").onclick = () => { toggleMark(f.s.id, q.id); drawFlash(); };
  const fig = app().querySelector(".fig");
  if (fig) fig.onclick = () => openLightbox(q.image);
}
function flashMark(knew) {
  const f = flash, q = f.cards[f.i];
  (knew ? f.knew : f.missed).push(q);
  srsResult(f.s.id, q.id, knew);
  countToday();
  save();
  if (knew) playCorrect();
  if (f.i + 1 < f.cards.length) { f.i++; f.shown = false; drawFlash(); window.scrollTo(0, 0); }
  else flashDone();
}
function flashDone() {
  const f = flash, seen = f.knew.length + f.missed.length;
  flash = null;
  app().innerHTML = `
    <div class="card result">
      <div class="muted">Flashcards done · ${esc(f.label)}</div>
      <div class="score">${pct(f.knew.length, seen)}</div>
      <div class="stats">
        <div class="stat"><span class="muted">Knew it</span><b>${f.knew.length}</b></div>
        <div class="stat"><span class="muted">Didn't know</span><b>${f.missed.length}</b></div>
        <div class="stat"><span class="muted">Skipped</span><b>${f.cards.length - seen}</b></div>
      </div>
      ${f.missed.length ? `<p class="muted small">The ${f.missed.length} you didn't know are in smart review, due again tomorrow.</p>` : ""}
      <div class="row">
        ${f.missed.length ? `<button class="primary" id="fc-again">Go again with the ones I didn't know (${f.missed.length})</button>` : ""}
        <button id="fc-new">New flashcards</button>
        <a class="button" href="#${esc(f.s.id)}">Back to dashboard</a>
      </div>
    </div>`;
  if ($("#fc-again")) $("#fc-again").onclick = () => startFlash(f.s, shuffle(f.missed), f.label + " · again");
  $("#fc-new").onclick = () => pickFlashDeck(f.s);
  window.scrollTo(0, 0);
}
function onFlashKey(e) {
  if (!flash || !app().querySelector(".flashcard") || e.target.matches("input, select, textarea") || $("#modal")) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if ($("#lightbox")) { if (e.key === "Escape") $("#lightbox").remove(); return; }
  const k = e.key.toUpperCase();
  if ((e.key === " " || e.key === "Enter") && $("#fc-show")) { e.preventDefault(); $("#fc-show").click(); }
  else if (k === "K" && $("#fc-yes")) $("#fc-yes").click();
  else if (k === "D" && $("#fc-no")) $("#fc-no").click();
  else if (k === "S") $("#mark").click();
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

// ---------- small "⋮" pop-up menu ----------
// Kebab icon: three round dots drawn in SVG so it looks the same on every device.
const KEBAB = `<svg class="kebab" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor"><circle cx="12" cy="5.5" r="2.6"/><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="18.5" r="2.6"/></svg>`;
// items: [{ label, run, danger?, disabled? }]
function openMenu(btn, items) {
  const old = $("#popmenu"); if (old) { old.remove(); old.owner.setAttribute("aria-expanded", "false"); if (old.owner === btn) return; }
  const m = document.createElement("div");
  m.id = "popmenu"; m.owner = btn; m.setAttribute("role", "menu");
  m.innerHTML = items.map((it, i) => `<button role="menuitem" data-i="${i}" class="${it.danger ? "danger" : ""}" ${it.disabled ? "disabled" : ""}>${esc(it.label)}</button>`).join("");
  document.body.append(m);
  const r = btn.getBoundingClientRect(), w = m.offsetWidth;
  m.style.top = (r.bottom + window.scrollY + 4) + "px";
  m.style.left = Math.max(8, Math.min(r.right + window.scrollX - w, document.documentElement.clientWidth - w - 8)) + "px";
  btn.setAttribute("aria-expanded", "true");
  const close = () => { m.remove(); btn.setAttribute("aria-expanded", "false"); document.removeEventListener("click", away, true); };
  const away = (e) => { if (!m.contains(e.target) && e.target !== btn) close(); };
  setTimeout(() => document.addEventListener("click", away, true));
  m.querySelectorAll("button").forEach((b) => b.onclick = () => { close(); items[+b.dataset.i].run(); });
}

// ---------- question edits (saved in this browser only) ----------
// S.edits[subjectId][questionId] = { q?, options?, answer?, explanation? }.
// They override the original question here until undone. "Export my question
// edits" makes a file the site owner can publish for every student.
const edits = (sid) => ((S.edits = S.edits || {})[sid] = S.edits[sid] || {});
const EDIT_FIELDS = ["q", "options", "answer", "explanation"];
function applyEdits(s) {
  if (!s.questions) return;
  s._orig = s._orig || {};
  for (const [id, o] of Object.entries(s._orig)) Object.assign(byId(s, id) || {}, JSON.parse(JSON.stringify(o)));
  for (const [id, e] of Object.entries((S.edits || {})[s.id] || {})) {
    const q = byId(s, id); if (!q) continue;
    if (!s._orig[id]) s._orig[id] = JSON.parse(JSON.stringify(Object.fromEntries(EDIT_FIELDS.map((f) => [f, q[f] ?? ""]))));
    // Keep the number of choices the same, so sessions in progress still line up.
    if (e.options && e.options.length !== q.options.length) continue;
    Object.assign(q, e);
  }
}
const original = (s, id) => (s._orig && s._orig[id]) || byId(s, id);
function questionMenu(btn, s, id, redraw) {
  const edited = !!edits(s.id)[id];
  openMenu(btn, [
    { label: "✎ Edit question", run: () => editQuestion(s, id, redraw) },
    { label: "↩ Restore original", disabled: !edited, run: () => { delete edits(s.id)[id]; save(); applyEdits(s); redraw(); } },
  ]);
}
function editQuestion(s, id, redraw) {
  const q = byId(s, id);
  const d = document.createElement("div");
  d.id = "modal";
  d.innerHTML = `<div class="card editq">
    <h3>Edit question</h3>
    <label>Question<textarea id="eq" rows="4">${esc(q.q)}</textarea></label>
    <div class="muted small">Choices (tick the correct answer)</div>
    ${q.options.map((o, i) => `<label class="echoice"><input type="radio" name="eans" value="${i}" ${i === q.answer ? "checked" : ""} aria-label="Correct answer ${L(i)}"><b>${L(i)}</b><input type="text" class="eopt" value="${esc(o)}"></label>`).join("")}
    <label>Rationale<textarea id="eexp" rows="5">${esc(q.explanation || "")}</textarea></label>
    <p class="muted small">Saved only in this browser. To share your edits with everyone, use ⋮ → "Export my question edits" on the subject page and send the file to the site owner.</p>
    <div class="row"><button id="esave" class="primary">Save</button><button id="ecancel">Cancel</button></div>
  </div>`;
  document.body.append(d);
  const close = () => d.remove();
  $("#ecancel").onclick = close;
  $("#esave").onclick = () => {
    const next = { q: $("#eq").value.trim(), options: [...d.querySelectorAll(".eopt")].map((x) => x.value.trim()),
      answer: +d.querySelector('input[name="eans"]:checked').value, explanation: $("#eexp").value.trim() };
    const o = original(s, id), diff = {};
    for (const f of EDIT_FIELDS) if (JSON.stringify(next[f]) !== JSON.stringify(f === "explanation" ? (o[f] || "").trim() : o[f])) diff[f] = next[f];
    if (Object.keys(diff).length) edits(s.id)[id] = diff; else delete edits(s.id)[id];
    save(); applyEdits(s); close(); redraw();
  };
  $("#eq").focus();
}
function exportEdits(s) {
  const out = {};
  for (const [id, e] of Object.entries(edits(s.id))) out[id] = { exam: byId(s, id)?.exam, original: original(s, id), edited: e };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: "question-edits", subject: s.id, exported: new Date().toISOString(), edits: out }, null, 1)], { type: "application/json" }));
  a.download = `${s.id}-question-edits.json`; a.click();
}
function confirmUndoEdits(s) {
  const n = Object.keys(edits(s.id)).length;
  const d = document.createElement("div");
  d.id = "modal";
  d.innerHTML = `<div class="card"><h3>Undo all your question edits?</h3>
    <p>This puts all ${n} question${n === 1 ? "" : "s"} you edited in ${esc(s.title)} back to the original. It can't be undone, so export your edits first if you want to keep them.</p>
    <div class="row"><button id="yes" class="danger">Yes, undo all</button><button id="no">Cancel</button></div></div>`;
  document.body.append(d);
  d.onclick = (e) => { if (e.target === d) d.remove(); };
  $("#no").onclick = () => d.remove();
  $("#yes").onclick = () => { S.edits[s.id] = {}; save(); applyEdits(s); d.remove(); showDashboard(s); };
  $("#no").focus();
}

// ---------- reset progress for a subject, a past exam or a topic ----------
// Clears the saved answers (and so the stats and weak spots) for just those
// questions. Bookmarks are always kept. A whole-subject reset also clears that
// subject's mock exam scores and any unfinished session in it.
function confirmReset(s, name, kind, list, whole) {
  const p = prog(s.id), answered = list.filter((q) => p[q.id]).length;
  const mocks = whole && S.mockHistory ? (S.mockHistory[s.id] || []).length : 0;
  const d = document.createElement("div");
  d.id = "modal";
  d.innerHTML = `<div class="card">
    <h3>Reset progress?</h3>
    <p>This clears your answers for the <b>${esc(kind)} "${esc(name)}"</b>${whole ? "" : ` in ${esc(s.title)}`}: ${answered} answered question${answered === 1 ? "" : "s"} out of ${list.length}${mocks ? `, plus ${mocks} past mock exam score${mocks === 1 ? "" : "s"}` : ""}. Accuracy and weak spots update to match.</p>
    <p class="muted small">Your bookmarks are kept.${whole ? " Any unfinished session in this subject is closed." : ""} This can't be undone, unless you exported a backup first.</p>
    <div class="row"><button id="yes" class="danger">Yes, reset</button><button id="no">Cancel</button></div>
  </div>`;
  document.body.append(d);
  const close = () => d.remove();
  d.onclick = (e) => { if (e.target === d) close(); };
  $("#no").onclick = close;
  $("#yes").onclick = () => {
    list.forEach((q) => { delete p[q.id]; delete srs(s.id)[q.id]; });
    if (whole) {
      if (S.mockHistory) delete S.mockHistory[s.id];
      if (S.session && S.session.subject === s.id) S.session = null;
    }
    save(); close(); showDashboard(s);
  };
  $("#no").focus();
}

// ---------- saved data: export / import / reset ----------
function showDataModal() {
  const d = document.createElement("div");
  d.id = "modal";
  d.innerHTML = `<div class="card">
    <h3>Your saved data</h3>
    <p class="muted">Your answers, bookmarks, mock exam scores, smart review schedule, daily goal and streak, settings, dark mode, sound setting and any session in progress are saved automatically in this browser only. Export a backup to move them to another device.</p>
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
    $("#yes").onclick = () => { S = { dark: S.dark, sound: S.sound, edits: S.edits, progress: {}, bookmarks: {}, session: null, prefs: {} }; save(); close(); route(); };
    $("#no").onclick = () => { $("#msg").textContent = ""; };
  };
}


// ---------- HOW TO USE · FAQ · PRIVACY · TERMS ----------
const INFO = {
  how: ["How to use", `<div class="howgrid">
    <section class="howsec" style="--sb: var(--t1); --sbb: var(--t1b)"><h4><span class="howico">🚀</span>Getting started</h4><ul><li><b>Pick a Block</b><span>Blocks 1–6; Block 4 is ready, others are in development</span></li><li><b>Pick a subject</b><span>Cardiovascular, Hematology, or Block exams; each keeps its own progress</span></li><li><b>Practice mode</b><span>answer + rationale right away</span></li><li><b>Timed mode</b><span>results at the end</span></li><li><b>Timers</b><span>per question or whole exam, in Session settings</span></li></ul></section>
    <section class="howsec" style="--sb: var(--t2); --sbb: var(--t2b)"><h4><span class="howico">📝</span>Ways to practice</h4><ul><li><b>Mock exam</b><span>random timed mix, per-topic results</span></li><li><b>Past exams</b><span>grouped by Quiz 1, 2, 3</span></li><li><b>Study by topic</b><span>questions grouped by concept</span></li><li><b>✨ AI-generated sets</b><span>extra high-yield practice</span></li></ul></section>
    <section class="howsec" style="--sb: var(--t4); --sbb: var(--t4b)"><h4><span class="howico">🧠</span>Study tools</h4><ul><li><b>Smart review</b><span>missed items return on 1, 3, 7, 14 days</span></li><li><b>Flashcards</b><span>quick recall drills</span></li><li><b>Bookmarks</b><span>save questions for later (key S)</span></li><li><b>⋮ menu</b><span>Review answers, Reset, Edit question</span></li></ul></section>
    <section class="howsec" style="--sb: var(--t3); --sbb: var(--t3b)"><h4><span class="howico">📈</span>Track progress</h4><ul><li><b>Accuracy by topic</b><span>weakest topics first</span></li><li><b>Daily goal</b><span>hit your target, keep the streak</span></li><li><b>Mock scores</b><span>your last 10 are saved</span></li></ul></section>
    <section class="howsec howwide" style="--sb: var(--info); --sbb: var(--info-b)"><h4><span class="howico">✨</span>Extras</h4><div class="howchips"><span>🔔 Sound</span><span>☾ Dark mode</span><span>💾 Backup &amp; import</span><span>⬇ Install app (offline)</span><span>⟳ Update button (after Later)</span></div></section>
    <section class="howsec howwide" style="--sb: var(--t2); --sbb: var(--t2b)"><h4><span class="howico">😾</span>Take a Break games</h4><div class="howchips"><span>🐱 Grumpy Cat Run</span><span>🐟 Cat Catch</span><span>🃏 Memory Match (peek first)</span><span>🦠 Cell Pop (pop the viruses)</span><span>🔨 Whack-a-Germ</span><span>🌬 Breathing break</span></div><p class="muted small" style="margin:8px 0 0">Tap 😾 Take a Break at the top. Each game has a How to play guide, and best scores stay on this device.</p></section>
  </div>`],
  faq: ["FAQ", `<p class="big">Why make this?</p><p>Made solely for my learning.</p><p class="big" style="margin-top:16px">How do updates work?</p><p><b>App on phone or tablet:</b> close and reopen the app, and an update notification should pop up.<br><b>Browser or PC:</b> just refresh the page.</p>`],
  privacy: ["Privacy", `<p>Rest assured, your data is saved on your device and I don't have access to your progress.</p>`],
  terms: ["Terms", `<p class="big">USE AT YOUR OWN RISK. DO NOT BLAME ME :))</p>`],
};
function showInfo(key) {
  const [title, body] = INFO[key];
  const d = document.createElement("div");
  d.id = "modal";
  d.innerHTML = `<div class="card info${key === "how" ? " howcard" : ""}"><h3>${title}</h3>${body}<div class="row"><span class="spacer"></span><button id="close">Close</button></div></div>`;
  document.body.append(d);
  d.onclick = (e) => { if (e.target === d) d.remove(); };
  $("#close").onclick = () => d.remove();
  $("#close").focus({ preventScroll: true });
  d.querySelector(".card").scrollTop = 0;
}
document.querySelectorAll(".infolinks button").forEach((b) => (b.onclick = () => showInfo(b.dataset.info)));
