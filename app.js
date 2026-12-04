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
      <div class="lockicon">${ic("lock")}</div>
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
function applySound() { const b = $("#sound"); if (b) { b.innerHTML = S.sound === false ? ic("bellOff") + '<span class="lbl"> Sound off</span>' : ic("bell") + '<span class="lbl"> Sound on</span>'; b.title = "Correct-answer sound"; } }

// ---------- icons: simple line icons drawn in code (in the style of Lucide, ISC license) ----------
const ICONS = {
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  bellOff: '<path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5"/><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="m2 2 20 20"/>',
  save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>',
  droplet: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
  swap: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
  timer: '<path d="M10 2h4"/><path d="m12 14 3-3"/><circle cx="12" cy="14" r="8"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>',
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
};
const ic = (name, cls = "") => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
const star = (on) => ic("star", on ? "filled" : "");
const SUBJECT_ICONS = { cardiovascular: "heart", hematology: "droplet" };
// Fills any <span data-ic="name"> in the page with its icon.
function fillIcons() { document.querySelectorAll("[data-ic]").forEach((el) => { el.outerHTML = ic(el.dataset.ic); }); }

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
  const b = $("#theme"); if (b) b.innerHTML = dark ? ic("sun") + '<span class="lbl"> Light</span>' : ic("moon") + '<span class="lbl"> Dark</span>';
}

// ---------- routing ----------
let timerHandle = null;
async function start() {
  fillIcons();
  // Always open on the subject picker when there is more than one subject.
  if (SUBJECTS.length > 1 && location.hash) history.replaceState(null, "", location.pathname + location.search);
  load(); applyTheme();
  $("#lock").onclick = lockNow;
  $("#theme").onclick = () => { S.dark = document.documentElement.dataset.theme !== "dark"; save(); applyTheme(); };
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
function showHome() {
  app().innerHTML = `
    <div class="hero home-page">
      <h2 class="big">Pick a subject</h2>
      <div class="hero-sub">Choose what you want to study. Your progress is saved separately for each subject.</div>
    </div>
    <div class="subjects">` + SUBJECTS.map((s, i) => {
      const p = prog(s.id), n = s.questions.length;
      const done = s.questions.filter((q) => p[q.id]).length;
      return `
      <a class="card subject tone${i % 4}" href="#${esc(s.id)}">
        <div class="subj-icon">${ic(SUBJECT_ICONS[s.id] || "book")}</div>
        <div class="subj-body">
          <h2>${esc(s.title)}</h2>
          <div class="muted">${esc(s.description || "")}</div>
          <div class="subj-meta"><span>${n} questions</span><span>${done ? pct(done, n) + " done" : "Not started"}</span></div>
          <div class="progress"><div style="width:${n ? (done / n) * 100 : 0}%"></div></div>
        </div>
      </a>`;
    }).join("") + `</div>
    <section class="about" aria-labelledby="about-h">
      <h2 id="about-h">About</h2>
      <p>Tailored and made to supplement learning. The practice quiz and exam uploaded are based on previous test papers and may have lapses. Use at your own risk.</p>
    </section>`;
}

// ---------- subject dashboard ----------
// Groups past exams by quiz number ("Quiz 2 – February 5, 2025" shows as "2025" under "Quiz 2"),
// dates newest first, undated sets last. Exams without a quiz number go in an
// unnamed group (shown as a plain list) or, when other groups exist, in "Other".
function examGroups(exams) {
  const groups = new Map();
  for (const e of exams) {
    const m = /^(Quiz\s*\d+)\s*[–—-]\s*(.+)$/i.exec(e);
    const name = m ? m[1].replace(/\s+/, " ") : "";
    if (!groups.has(name)) groups.set(name, []);
    const rest = m ? m[2] : e, t = Date.parse(rest);
    // Lloyd asked for the year only, e.g. "2025" instead of "February 5, 2025".
    groups.get(name).push({ exam: e, label: isNaN(t) ? rest : String(new Date(t).getFullYear()), t });
  }
  // Two exams of the same quiz in one year get "2025 (1)", "2025 (2)", oldest first.
  for (const items of groups.values()) {
    const same = {};
    items.forEach((it) => (same[it.label] = same[it.label] || []).push(it));
    Object.values(same).filter((a) => a.length > 1).forEach((a) => a.sort((x, y) => x.t - y.t).forEach((it, i) => it.label += ` (${i + 1})`));
  }
  const byDate = (a, b) => isNaN(a.t) || isNaN(b.t) ? isNaN(a.t) - isNaN(b.t) : b.t - a.t;
  const named = [...groups.keys()].filter(Boolean).sort((a, b) => parseInt(a.replace(/\D/g, "")) - parseInt(b.replace(/\D/g, "")));
  const out = named.map((name) => ({ name, items: groups.get(name).sort(byDate) }));
  if (groups.has("")) out.push({ name: named.length ? "Other" : "", items: groups.get("").sort(byDate) });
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
      <strong>${esc(title)}</strong><span class="muted">${esc(sub)}</span><span class="badge">${n}</span>
    </button>`;

  app().innerHTML = `
    <div class="hero">
      <div class="title-row">
        <div><h2 class="big">${esc(s.icon || "")} ${esc(s.title)}</h2><div class="hero-sub">${esc(s.description || "")} · ${qs.length} questions</div></div>
        <a href="#" class="small switch" id="all-subj" ${SUBJECTS.length > 1 ? "" : "hidden"}>${ic("swap")} Switch subject</a>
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
    ${mockCard(s)}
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
        <label>${ic("timer")} Whole-exam timer <select id="examTime">${EXAM_TIMES.map((v) => `<option value="${v}" ${!customExam && +pr.examTime === v ? "selected" : ""}>${v ? (v >= 60 && v % 60 === 0 ? v / 60 + (v === 60 ? " hour" : " hours") : v + " min") : "Off"}</option>`).join("")}<option value="custom" ${customExam ? "selected" : ""}>Custom…</option></select></label>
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
          <div class="decks">${g.items.map((it) => deck("exam:" + it.exam, it.label, g.name, qs.filter((q) => q.exam === it.exam).length)).join("")}</div></details>`
      : `<div class="decks">${g.items.map((it) => deck("exam:" + it.exam, it.label, "Past exam", qs.filter((q) => q.exam === it.exam).length)).join("")}</div>`).join("")}` : ""}
    ${topics.length ? `<h3>Study by topic</h3><details class="examgroup"><summary><span>Topics</span><span class="muted small">${topics.length} topic${topics.length === 1 ? "" : "s"} · ${qs.filter((q) => q.topic).length} questions</span></summary>
      <div class="decks">${topics.map((t) => deck("topic:" + t, t, "Topic drill", qs.filter((q) => q.topic === t).length)).join("")}</div></details>` : ""}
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
  if ($("#all-subj")) $("#all-subj").onclick = (e) => { e.preventDefault(); location.hash = ""; showHome(); };
  wireMock(s);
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
      <a href="#${esc(s.id)}" class="muted back">${ic("left")} Home</a>
      <span class="muted">${esc(ses.label)}</span>
      <span class="spacer"></span>
      ${ses.examLimit ? `<span id="examclock" class="clock exam ${ses.examLimit - ses.elapsed <= 300 ? "low" : ""}" title="Time left for the whole exam">${ic("timer")} <span>${fmt(ses.examLimit - ses.elapsed)}</span></span>` : ""}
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
        <span class="muted">Question ${ses.index + 1} of ${ses.order.length}${q.exam ? " · " + esc(q.exam) : ""}${q.topic ? " · " + esc(q.topic) : ""}</span>
        <button id="mark" class="star-btn" title="Bookmark (S)">${star(isMarked(s.id, id))}</button>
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
        <button id="prev" ${ses.index ? "" : "disabled"}>${ic("left")} Previous</button>
        <span class="spacer"></span>
        <button id="next" class="${reveal || (!practice && chosen != null) ? "primary" : ""}">${ses.index + 1 < ses.order.length ? `Next ${ic("right")}` : (practice ? "Finish" : "Review & submit")}</button>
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
    ses.elapsed++;
    if (ses.examLimit) {
      const left = ses.examLimit - ses.elapsed;
      $("#examclock span").textContent = fmt(left);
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
    ${q.explanation ? `<div class="explanation"><strong>${ic("bulb")} Rationale</strong><p>${esc(q.explanation)}</p></div>` : ""}
    ${q.caveat ? `<div class="caveat"><strong>${ic("alert")} Questionable item</strong><p>${esc(q.caveat)}</p></div>` : ""}`;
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
      ${ses.timeUp ? `<div class="card banner timeup"><strong>${ic("timer")} Time's up!</strong> <span class="muted">Your answers were submitted automatically.</span></div>` : ""}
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
          <button class="star-btn" data-id="${esc(r.q.id)}">${star(isMarked(s.id, r.q.id))}</button></div>
        <p class="qtext">${esc(r.q.q)}</p>
        ${r.q.image ? `<img class="fig" src="${esc(r.q.image)}" alt="Exam figure">` : ""}
        <p>Your answer: ${r.a == null ? "<em>none</em>" : esc(r.q.options[r.a])}<br>Correct answer: <strong>${esc(r.q.options[r.q.answer])}</strong></p>
        ${r.q.explanation ? `<div class="explanation"><strong>${ic("bulb")} Rationale</strong><p>${esc(r.q.explanation)}</p></div>` : ""}
        ${r.q.caveat ? `<div class="caveat"><strong>${ic("alert")} Questionable item</strong><p>${esc(r.q.caveat)}</p></div>` : ""}
      </div>`).join("")}`;

  app().querySelectorAll(".tabs button").forEach((b) => b.onclick = () => showResults(s, ses, b.dataset.f));
  app().querySelectorAll(".review .star-btn").forEach((b) => b.onclick = () => { toggleMark(s.id, b.dataset.id); b.innerHTML = star(isMarked(s.id, b.dataset.id)); });
  app().querySelectorAll(".fig").forEach((f) => f.onclick = () => openLightbox(f.getAttribute("src")));
  const pr = Object.assign({}, ses.settings, { shufQ: true, limit: "all" });
  if ($("#retry")) $("#retry").onclick = () => newSession(s, missedIds.map((id) => byId(s, id)), "Retry missed", pr);
  $("#retake").onclick = () => newSession(s, ses.order.map((id) => byId(s, id)), ses.label, Object.assign({}, ses.settings, { limit: "all" }));
  if ($("#newmock")) $("#newmock").onclick = () => startMock(s);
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
        <div><h3>${ic("clipboard")} Mock exam</h3>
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
    <p class="muted">Your answers, bookmarks, mock exam scores, settings, dark mode, sound setting and any session in progress are saved automatically in this browser only. Export a backup to move them to another device.</p>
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
