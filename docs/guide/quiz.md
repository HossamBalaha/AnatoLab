# The Quiz Center

Nine study modes, a compose-anything studio, paper bridges, and Anki both
ways — all graded into one mastery store that every other surface reads.

::::{grid} 1 2 3 3
:gutter: 2

:::{grid-item-card} 🎯 3D Identification
**"Find the structure" on the live model** — or flip it around with **Name
the structure**. 5–20 prompts, optional Latin hint and timer. Route:
`/quiz/id3d/:system`. See {ref}`the mode table <quiz:modes>` below.
:::

:::{grid-item-card} 🧠 MCQ Bank
A 5,341-question paraphrased bank — single best answer, true/false, clinical
vignettes and calculations, every one with a teaching explanation. Route:
`/quiz/mcq/:system`.
:::

:::{grid-item-card} 🃏 Flashcards
SM-2 spaced repetition over every structure, the 4,401 high-yield fact cards
and the lab decks — due-first, speakable, honest next-review intervals.
Route: `/quiz/flashcards/:system`.
:::

:::{grid-item-card} 🔬 Microanatomy
Identify-the-tissue rounds over the real histology slide library — one real
plate per round, four titles, the stain/power/landmarks verdict. Route:
`/quiz/microanatomy/:system`.
:::

:::{grid-item-card} ⏱️ Mock exams
Four timed blueprints plus a **Custom Mock** composed in the studio; any exam
can run untimed. Route: `/quiz/exam/:blueprint`.
:::

:::{grid-item-card} 🩻 Cross-Section Quiz
Match 2D MRI/CT slices to their 3D plane and identify the sectioned
structure — the rounds are photographed live from the clipped model. Route:
`/quiz/crosssection`.
:::

:::{grid-item-card} 🎙️ Teach-Back Voice Mode
Explain a structure aloud; local speech recognition checks the key
anatomical terms against the card's own checklist. Route: `/quiz/teachback`.
:::

:::{grid-item-card} 🧊 3D Model Recall
The 3D model rests at a random angle — name the pulsed structure from
memory, due-first like the flashcard deck. Route: `/quiz/recall3d/:system`.
:::

:::{grid-item-card} 🕶️ Image Occlusion
Draw occluder rectangles over the 2D diagrams and historical plates for
active recall — exports as a real Anki deck. Route: `/quiz/occlusion/:system`.
:::

::::

(quiz:modes)=

| mode | what it is |
| --- | --- |
| **3D-ID** (`/quiz/id3d/:system`) | "Find the structure" on the live 3D model — or flip it around with **Name the structure** mode (the model pulses a structure, you pick its name from four choices); 5–20 prompts per run, optional Latin hint and per-run timer, pronunciation after. Skip resolves the item once (counted as a miss, answer revealed); accidental background clicks never stack penalties |
| **MCQ** (`/quiz/mcq/:system`) | Drawn run from the 5,341-question paraphrased bank — 4,097 across the eleven systems plus a 1,244-question General & Applied Science deck at `/quiz/mcq/general`: single-best-answer, true/false, clinical vignettes and physiology calculations, all with teaching explanations (readable aloud). Runs are fully configurable — see the Quiz Studio below |
| **Flashcards** (`/quiz/flashcards/:system`) | SM-2 spaced repetition across all structures of a system; due-first ordering, name/Latin on the front, summary + reference + pearl on the back — all speakable. Study direction (prompt-first, answer-first, mixed), due-cards-only filter and deck choice all persist |
| **Microanatomy** (`/quiz/microanatomy/:system`) | Identify-the-tissue rounds over the histology slide library — one real plate per round (the same hot-linked Commons slides the deepRef microanatomy cards view, credit + license + source under the image), four tissue titles, the stain/power/landmarks verdict; each round grades the slide's own SM-2 card and its structure's mastery |
| **Exams** (`/quiz/exam/:blueprint`) | Timed mock finals with mixed MCQ + 3D-ID items and per-system scoring — plus a **Custom Mock** composed in the Quiz Studio; any exam can run untimed with `?untimed=1` |
| **Cross-Section** (`/quiz/crosssection`) | Ten rounds over live-photographed 2D slices of the clipped 3D model — half "which plane is this?" (axial / coronal / sagittal / none) and half "which structure lies at the cut?", the answer read from the real geometry. Grades `xsec-<sid>` / `xsec-plane-<system>` |
| **Teach-Back** (`/quiz/teachback`) | Record yourself explaining a structure; the local speech recognition transcript is checked against the card's own key-term checklist (name, Latin, its six summary terms), with the same scoring as a self-check where speech is unavailable. Grades `teachback-<sid>` |
| **3D Recall** (`/quiz/recall3d/:system`) | The 3D model rests at a random angle, briefly pulses the target, and asks you to name it from four options — due-first over its own SM-2 deck, with a reverse mode (`?reverse=1`) that shows the name and asks you to click the structure. Grades `recall3d-<sid>` |
| **Occlusion** (`/quiz/occlusion/:system`) | Flashcard image occlusion over the real 2D diagrams: draw occluder rectangles over labelled regions, then self-grade each reveal (Again / Good / Mastered) — the whole set exports as a real `.apkg`. Grades `occl-<sid>` |

The four modes that joined the classics — cross-section, teach-back, 3D
recall and occlusion — each get a full section (what they train, session
shapes, grading keys) on {doc}`the study tools page </guide/study-tools>`,
together with the concept map, the AI study desk and the learning-analytics
desk that share the same mastery store.

The 5,341-question bank by its four kinds (counted from the quiz banks'
own `kind` fields — see {doc}`the census </reference/numbers>`):

```{figure} /_static/quiz-kinds.png
:alt: A pie chart of the 5,341 quiz questions by kind: single best answer 4,294, calculation 547, clinical vignette 313, true/false 187.
:width: 100%
The MCQ bank's four kinds — the studio's format filters mirror exactly
these slices.
```

Every mode card, per-system mode pill and exam blueprint is led by its own
glyph (the mode's icon + a hover arrow, or the exam icon + minutes pill) —
no numbered ordinals anywhere. The Home page shows an "**N flashcards due
today**" banner (or a deck starter) plus your study streak, and the Atlas
tree sorts by mastery.

## 📋 The four timed blueprints

The authored exam blueprints (the Custom Mock joins them once composed):

| blueprint | clock | composition |
| --- | --- | --- |
| **Anatomy Midterm** | 25 min | 30 questions — 20 MCQ (10 skeletal + 10 muscular) + 10 3D-ID (6 skeletal, 4 muscular) |
| **Physiology Final** | 30 min | 28 MCQ — 10 cardiovascular + 6 respiratory + 6 urinary + 6 nervous |
| **Full A&P Mock** | 45 min | 55 questions — 45 MCQ across all eleven systems + 10 3D-ID (skeletal, cardiovascular, muscular) |
| **Science Foundations** | 20 min | 30 MCQ — 20 General & Applied Science + 4 cardiovascular + 3 urinary + 3 respiratory |

```{tip}
**Exam-prep order:** run the **Full A&P Mock** first (untimed with
`?untimed=1` if you want a diagnostic read) — its per-system breakdown tells
you exactly which decks to drill in the studio before the timed re-run.
```

## 🃏 How the SM-2 intervals actually work

Every card starts at ease 2.5 with a 0-day interval, and each rating both
reschedules the card and nudges the ease (ease is clamped to 1.3–3.2, the
interval to 180 days). The engine's full grade scale — with what each one
does:

| rating | ease moves | next interval |
| --- | --- | --- |
| **Again** (grade 1) | −0.20 | back to 0 days — the card returns in today's queue and a lapse is counted |
| **Hard** (grade 3) | −0.12 | 1st review 1 day · 2nd 3 days · then interval × ease × 0.7 |
| **Good** (grade 4) | unchanged | 1st review 1 day · 2nd 4 days · then interval × ease |
| **Easy** (grade 5) | +0.10 | 1st review 2 days · 2nd 6 days · then interval × ease × 1.3 |

The flashcard back surfaces three of these — **Again (hard) · Good ·
Mastered (easy)** — each with its honest "next: N days" chip, so the
interval you see is the interval that will happen.

## 🧩 The Quiz Studio (`/quiz/studio`)

Compose any run before launching it — the mode-aware settings panel (MCQ /
3D-ID / Flashcards / Exam tabs) persists every choice locally: multi-system
mixed runs, question count (5–40/All), six difficulty bands, question-format
filters, per-run timer, instant vs end-of-run feedback, option shuffling
(with answer-key remapping), explanation toggle, 3D-ID reverse mode,
flashcard direction/due-only filters and custom exam blueprints. The old
builder bar (single system + difficulty + count) is fully superseded.

| studio setting | choices | default |
| --- | --- | --- |
| **Systems** (MCQ/Exam) | any mix of the eleven systems + the General & Applied Science deck | Skeletal |
| **Questions** (MCQ) | 5 / 10 / 20 / 40 / All | 10 |
| **Difficulty** (MCQ) | Any / Foundational / Clinical / Easy / Medium / Hard | Any |
| **Formats** (MCQ) | All / Single best answer / True or false / Clinical vignette / Calculation | All |
| **Timer** (MCQ) | Off / 5 / 10 / 20 min | Off |
| **Feedback** (MCQ) | After each question / End of run | After each question |
| **Options** (MCQ) | Shuffle choices · Explanations · **Mastery loop** (re-asks every wrong question once at the end) | on · on · off |
| **Adaptive difficulty** (MCQ) | on / off | deals each next question from the 1–3 difficulty band your recent answers earn — a moving success-rate estimator steers toward ~70 % (above +15 points **and** a fast answer climbs a band, below −15 drops one, fewer than three answers holds); the run's band never persists | off |
| **Pass bar** (MCQ) | Off / 60% / 75% / 90% | Off |
| **3D-ID** | Questions 5 / 10 / 15 / 20 · Find or Name the structure · Latin hint · timer Off / 5 / 10 min | 10 · Find · on · Off |
| **Flashcards** | Direction (prompt / answer / mixed) · Deck (Structures + facts / Structures / High-yield facts) · Due cards only · Session size (Full deck / 10 / 20 / 50) | prompt · Structures + facts · off · Full deck |
| **Exam** | MCQs per system · 3D-ID section size · Length in minutes · Timed / Untimed | 5 · 5 · 25 · Timed |

The MCQ run itself carries a HUD with a per-question **progress stepper**
(emerald correct / rose wrong / primary cursor), a **streak counter** and
instant feedback states with the anatomical rationale; 3D-ID questions keep
the viewport labels force-hidden until submission.

## 🪜 The Socratic hint ladder

Every MCQ that resolves onto a structure card carries a **Hint** button:
three progressive rungs, each phrased as a question and grounded in the
structure's own card — the ladder steers, it never tells. Rung 1 orients
(the deep-reference anatomy), rung 2 points at the relationships (the
related structures, the part-of family), rung 3 addresses the mechanism
(the function, clinical fallback) — and the structure's own name and Latin
never appear in a hint. Opening a hint marks the question in the event
log (`hintUsed`), and the ladder resets with every question.

| rung | grounded in | what it asks |
| --- | --- | --- |
| **Hint 1 of 3** | the card's deep reference | orientation — where the structure lives and what its neighbourhood looks like |
| **Hint 2 of 3** | `relatedIds` / `partOf` | relationships — which option sits beside the named neighbours |
| **Hint 3 of 3** | the function (clinical fallback) | the mechanism — reason from what it does to the option that does it |

With a configured local AI endpoint the same rungs can arrive as a
model's grounded reply (sanitized, 1–3 strings); without one the offline
ladder is the whole feature — nothing contacts anything.

## 🏅 Achievements & streaks

The Progress page carries the local **achievements desk** — thirteen
medals computed entirely from your own on-device study record (the panel
says so: milestones computed only from your local study record, nothing
leaves the browser). The daily challenge's completion toast announces
newly unlocked medals, and the study streak strip rides the same record.

| the medal | what earns it |
| --- | --- |
| **First Steps** | your first recorded quiz answer |
| **Century** | 100 correct answers across every mode |
| **Systems Tour** | answers in six different body systems |
| **Seven-Day Rhythm** | studying on seven consecutive days |
| **Thirty-Day Challenge** | a daily-challenge streak held for 30 days |
| **Lab Practitioner** · **Lab Master** | 10 · 25 physiology labs finished to the end |
| **Deck Keeper** | 200 cards scheduled into the spaced-repetition decks |
| **Inbox Zero** | clearing every due card with a deck of 50+ |
| **Sharpshooter** | 90 % accuracy across 25+ correct answers |
| **Exam Veteran** | five full mock exams completed |
| **Teaching Assistant** | 10 structures taught back in the teach-back studio |
| **Atlas Explorer** | 15 structures bookmarked in the atlas |

```{tip}
The **Mastery loop** is the study-session squeeze: a session can only close
with a clean sheet, because every question you missed is asked once more at
the end — turn it on when a deck matters.
```

## 🖨️ Paper: worksheets & printed exams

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

```{dropdown} Do the cut-out sheets print double-sided?
Yes — that is the design. The dialog builds **front + back grids aligned for
duplex printing**: 55 mm cards, two per row, dashed cut lines, and a sheet
holds 24 cards. Print double-sided and **flip on the long edge** so each
back lands exactly behind its front; a front-only variant (prompts, no
backs) is there for single-sided printers.
```

```{dropdown} Can I solve an exam on paper and grade it later?
Yes — leave *store this Q/A sheet for later answer check?* on when you
print. The stored sheet keeps the questions **and the keyed answers in the
exact printed order** (so the letters you circled match), then the
**Printed exams** panel runs the loop: tap the letter you circled per
question, read the live verdict preview, then **Complete grading** — the
score joins the exam history and the sheet locks non-editable. Re-download
the exact paper any time.
```

## 🔄 Anki, both ways

| direction | what happens |
| --- | --- |
| **Export** | one click builds a genuine **Anki `.apkg` package** in the browser: a SQLite collection carrying the live SM-2 schedule of every structure/fact/lab card, organized into `AnatoLab::<system>::<kind>` decks — and the **review history rides along**: every reviewed card writes one `revlog` row (ease, interval, last interval, factor, timestamp), so Anki's stats graphs fill with your real review past on day one. (A CDN hiccup falls back to the CSV export — `#separator`/`#html`/`#tags column` directives included, each row carrying its live SM-2 state.) |
| **Import** | drop an `.apkg` (a real ZIP + SQLite parse in-house) or a front/back TSV onto the flashcards page and the cards join the SM-2 store with their schedules preserved (zstd "newest format" packages are refused with the compatible-export hint) |

```{dropdown} My .apkg import is refused — what does "zstd" mean?
Anki's newest exports compress the collection with zstd; AnatoLab's in-house
parser reads the classic SQLite format. Re-export from Anki with
**"Support older Anki versions"** checked and import that file — the
schedules (due, interval, ease, reps, lapses) still come across. Front/back
`.tsv`/`.csv` lists import too, as new cards entering today's rotation.
```

## ⚡ The daily challenge

The Quiz Center's daily challenge page (`#/quiz/daily`) serves one
**10-minute mixed drill of ~12 items per day**, composed from your own
progress: one MCQ for each of your four weakest structures, your four
most-overdue SM-2 cards served as flashcard reveal-and-grade (writing
straight through the SM-2 review), and four random MCQs from a random
system — shuffled together under a live countdown whose expiry finishes the
run where it stands. Finishing records the day into the daily-challenge
streak (a same-day rerun never inflates it), and `?mode=weak` swaps the
composition to a pure weakest-systems adaptive drill.

```{dropdown} What is in the ~12 items, exactly?
| slice | count | where it comes from |
| --- | --- | --- |
| weakest-structure MCQs | 4 | one per structure, drawn from a 2–3 question sample of its system's bank |
| due SM-2 cards | 4 | your most-overdue cards, served as reveal-and-grade flashcards |
| random MCQs | 4 | one random system's deck |

Short runs are padded back toward 12 when you have fewer weak structures or
due cards. The `?mode=weak` variant instead serves **three
lowest-mastery systems × four MCQs each**, every verdict written through the
normal mastery path.
```

## 🧭 Pick your drill — reader paths

::::{tab-set}

:::{tab-item} 🎓 Cramming for an exam
1. Run the **Full A&P Mock** (untimed first with `?untimed=1`) to find the
   leaks — the per-system breakdown is your shopping list.
2. Drill those systems in the studio: MCQ tab, the weak systems selected,
   difficulty band on, **Mastery loop** on.
3. Finish every day with the **daily challenge** — its weakest-structures
   slice retargets itself from your live mastery.
:::

:::{tab-item} 🧑‍🏫 Preparing a class
1. Compose the run in the **Quiz Studio** (systems, difficulty band,
   formats) — every choice persists between visits.
2. Print it as a **printed exam**: 1 / 2 / 5 / 10 uniquely-shuffled copies,
   A4 or US Letter, header lines for course · date · name.
3. Store the Q/A sheet, then grade the circled letters in the **Printed
   exams** panel after class — the score lands in the exam history.
:::

:::{tab-item} 🔍 Learning for yourself
1. Walk the atlas first — the tree sorts by mastery, so your weakest
   structures float to the top.
2. Run **3D-ID in Name mode** (the model pulses, you pick the name) to test
   recognition the other way around.
3. Ride the SM-2 flashcards with due-only filtering, and let the daily
   challenge keep the streak alive.
:::

::::
