# Practice Quizzes

Static quiz site for GitHub Pages. Plain HTML/CSS/JS, no build step. Also works by opening index.html directly.

## Features
- Practice mode (answer and rationale shown right away) and quiz mode (per-item timer of 45/60/90s or untimed, graded on submit, answers can be changed until then).
- Shuffle questions, shuffle choices, item limit (All/10/25/50/100).
- Decks: all questions, weak spots (missed last time), bookmarked, questionable items, past exams by year, topics. Search with "drill these".
- Question grid navigator, previous/next, bookmarks, figure zoom, keyboard (A–E or 1–5 select, arrows navigate, S bookmark).
- Results with score, retry missed, retake same set, review filtered by All/Missed/Correct/Flagged.
- A cute three-note chime on correct answers in practice mode, with a sound on/off button.
- Progress, bookmarks, dark mode, sound setting and the session in progress save in the browser, with resume, backup export/import and reset.

## Password lock
The question files in `subjects/` are encrypted (AES-GCM, key from the password with PBKDF2), so the
questions can't be read from this public repo. Visitors enter the password once; "Keep me unlocked"
remembers it on that device, and the 🔒 button locks it again. The password is not stored in this repo.

The readable question files are kept outside the repo. After editing them, re-lock:
```
QUIZ_PASSWORD='the password' node tools/lock.js <folder-with-plain-subject-files>
```
To change the password, run the same command with the new one.

## Add a subject
1. In the plain (unencrypted) folder, copy `cardiovascular.js` to `<subject>.js` and change `id`, `title`, `description`, `icon` (an emoji), `questions`. It shows up on the "Pick a subject" page automatically.
2. Run `tools/lock.js` (above), then add `<script src="subjects/<subject>.js"></script>` in `index.html` next to the cardiovascular line.

## Question format
```js
{
  id: "2019-14",            // optional but recommended: saved progress is tied to it
  q: "Question text",       // new lines are kept
  options: ["A", "B", "C", "D", "E"],
  answer: 2,                // position of the correct option, counting from 0
  explanation: "optional rationale",
  topic: "optional topic",  // makes a "Study by topic" deck
  exam: "2019",             // makes a "Past exams" deck
  caveat: "optional note",  // marks the item as questionable
  image: "images/fig1.png"  // optional figure
}
```

## Installable app / offline
- `manifest.webmanifest` + `sw.js` make the site installable (Add to Home Screen) and usable offline.
- On every deploy, bump the `?v=` numbers in index.html **and** `VERSION` in sw.js to the same number. The new sw.js makes open copies show "New questions available, tap to refresh".
- sw.js saves every `?v=` file listed in index.html, so new subject files are picked up automatically. It never touches localStorage (progress).
