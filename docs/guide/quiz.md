# The Quiz Center

Five study modes, a compose-anything studio, paper bridges, and Anki both
ways — all graded into one mastery store that every other surface reads.

| mode | what it is |
| --- | --- |
| **3D-ID** (`/quiz/id3d/:system`) | "Find the structure" on the live 3D model — or flip it around with **Name the structure** mode (the model pulses a structure, you pick its name from four choices); 5–20 prompts per run, optional Latin hint and per-run timer, pronunciation after. Skip resolves the item once (counted as a miss, answer revealed); accidental background clicks never stack penalties |
| **MCQ** (`/quiz/mcq/:system`) | Drawn run from the 5,341-question paraphrased bank — 4,097 across the eleven systems plus a 1,244-question General & Applied Science deck at `/quiz/mcq/general`: single-best-answer, true/false, clinical vignettes and physiology calculations, all with teaching explanations (readable aloud). Runs are fully configurable — see the Quiz Studio below |
| **Flashcards** (`/quiz/flashcards/:system`) | SM-2 spaced repetition across all structures of a system; due-first ordering, name/Latin on the front, summary + reference + pearl on the back — all speakable. Study direction (prompt-first, answer-first, mixed), due-cards-only filter and deck choice all persist |
| **Microanatomy** (`/quiz/microanatomy/:system`) | Identify-the-tissue rounds over the histology slide library — one real plate per round (the same hot-linked Commons slides the deepRef microanatomy cards view, credit + license + source under the image), four tissue titles, the stain/power/landmarks verdict; each round grades the slide's own SM-2 card and its structure's mastery |
| **Exams** (`/quiz/exam/:blueprint`) | Timed mock finals with mixed MCQ + 3D-ID items and per-system scoring — plus a **Custom Mock** composed in the Quiz Studio; any exam can run untimed with `?untimed=1` |

Every mode card, per-system mode pill and exam blueprint is led by its own
glyph (the mode's icon + a hover arrow, or the exam icon + minutes pill) —
no numbered ordinals anywhere. The Home page shows an "**N flashcards due
today**" banner (or a deck starter) plus your study streak, and the Atlas
tree sorts by mastery.

## The Quiz Studio (`/quiz/studio`)

Compose any run before launching it — the mode-aware settings panel (MCQ /
3D-ID / Flashcards / Exam tabs) persists every choice locally: multi-system
mixed runs, question count (5–40/All), six difficulty bands, question-format
filters, per-run timer, instant vs end-of-run feedback, option shuffling
(with answer-key remapping), explanation toggle, 3D-ID reverse mode,
flashcard direction/due-only filters and custom exam blueprints. The old
builder bar (single system + difficulty + count) is fully superseded.

The MCQ run itself carries a HUD with a per-question **progress stepper**
(emerald correct / rose wrong / primary cursor), a **streak counter** and
instant feedback states with the anatomical rationale; 3D-ID questions keep
the viewport labels force-hidden until submission.

## Paper: worksheets & printed exams

| paper path | what you get |
| --- | --- |
| **Worksheets** (every quiz mode — the Print button or Ctrl+P) | a worksheet built from the mode's own data instead of cloning the live screen: numbered stems, bounded credited plates, lettered options in the circle-the-letter paper idiom, a fill-in line for the 3D-ID locate hunt, a fresh-page answer key — all under the branded letterhead, in the active interface language |
| **Flashcard cut-out sheets** (the Scissors button) | the printable paper-card path |
| **Printed exams** (the studio's exam panel — Print beside Launch) | the custom blueprint as a PDF solved on paper — see below |
- **Printed exams — paper in, history out**: the studio's exam panel carries
  a **Print** button next to Launch — it builds the same custom blueprint as
  a **PDF** solved on paper (A4 or US Letter, course/date/name fill-in
  lines, numbered stems with lettered options to circle, page frames, and
  up to 10 uniquely-shuffled copies with anti-peeking rows). Before the
  download it asks *store this Q/A sheet for later answer check?* — and when
  yes, the sheet (questions + keyed answers, in the exact printed order so
  the letters match the paper) lands in the **Printed exams** panel. Grading
  is the pen-and-paper loop: tap the letter the student circled for each
  question, watch the live verdict preview, then **Complete grading** — the
  score is recorded into the exam history like any digital exam, and the
  sheet locks non-editable with the marks frozen.

## Anki, both ways

| direction | what happens |
| --- | --- |
| **Export** | one click builds a genuine **Anki `.apkg` package** in the browser: a SQLite collection carrying the live SM-2 schedule of every structure/fact/lab card, organized into `AnatoLab::<system>::<kind>` decks. (A CDN hiccup falls back to the CSV export — `#separator`/`#html`/`#tags column` directives included, each row carrying its live SM-2 state.) |
| **Import** | drop an `.apkg` (a real ZIP + SQLite parse in-house) or a front/back TSV onto the flashcards page and the cards join the SM-2 store with their schedules preserved (zstd "newest format" packages are refused with the compatible-export hint) |

## The daily challenge

The Quiz Center's daily challenge page (`#/quiz/daily`) serves one
**10-minute mixed drill of ~12 items per day**, composed from your own
progress: one MCQ for each of your four weakest structures, your four
most-overdue SM-2 cards served as flashcard reveal-and-grade (writing
straight through the SM-2 review), and four random MCQs from a random
system — shuffled together under a live countdown whose expiry finishes the
run where it stands. Finishing records the day into the daily-challenge
streak (a same-day rerun never inflates it), and `?mode=weak` swaps the
composition to a pure weakest-systems adaptive drill.
