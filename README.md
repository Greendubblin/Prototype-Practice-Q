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

## Add a subject
1. Copy `subjects/hematology.js` to `subjects/<subject>.js` and change `id`, `title`, `description`, `questions`.
2. Add `<script src="subjects/<subject>.js"></script>` in `index.html` next to the hematology line.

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
