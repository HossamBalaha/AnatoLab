# Lessons, study plans, curriculum & progress

## 📖 Lessons & lectures (`/lessons`)

The theory layer that runs alongside the labs: a searchable left rail groups
every one of the 81 lab topics by system (the rail is sticky — the lesson
list and search stay fixed while the reading pane scrolls), and the reading
pane presents each as a classroom lesson — learning objectives, the lecture
text, the lab's formulas typeset with KaTeX, the self-check questions (click
to reveal the keyed answer + explanation) and the takeaways. Every lesson
ends with the "now go test it" bridge — one click into the topic's lab, the
system's MCQ deck or the 3D atlas. A **Mark as read** toggle persists
locally and feeds the reading progress badge.

| lesson section | what you get |
| --- | --- |
| **Learning objectives** | what the lesson should leave you able to do |
| **The lecture** | the classroom-style reading text |
| **The key relations** | the lab's formulas, typeset with KaTeX |
| **The lecture walk** | the lab's steps as a numbered station walk — each station narrated, with an **Open in lab** jump to the live lab at exactly that step |
| **Clinical scenarios** | predict, then reveal — the keyed answer with the explanation |
| **Self-check** | try first, then click to reveal the keyed answer + explanation |
| **Word roots** | the Latin/Greek roots behind the structures the lesson names |
| **Takeaways** | the closing summary |

The pane also carries per-lesson **audio narration** ("Listen to this
lesson"), a **Lesson handout PDF** (with the keyed answers, a generated
stamp and the personal-study footer), the browser's own print path, and a
prev/next stepper through the authored sequence.

```{dropdown} What does "Mark as read" actually feed?
The reading-progress badge — "X / 81 lessons read" — and nothing else: the
toggle persists on the device only, never leaves it, and un-marking is
always one click. It does not touch mastery or the quiz store.
```

## 🗓️ The study plan (`/study`)

Generates a personal schedule from options: the goal (exam-prep by a target
date, whole-course mastery, or a weak-systems catch-up), the study days of
the week, the session length (15–60 min), the systems to cover,
**weakest-first ordering** (it reads the live per-structure mastery map and
front-loads the weakest systems, never-studied first), and quiz rounds
riding along. Each dated session lays out one-click blocks — a lesson + its
lab per study unit, an atlas dive the first time a system appears, and a
quiz round when quiz rounds are on — every block opens its page in one
click; sessions check off, the progress bar reads done/total, and the plan
persists on the device (regenerate or clear any time).

| generator option | choices | default |
| --- | --- | --- |
| **The goal** | Exam prep · Course mastery · Weak-systems catch-up | Exam prep |
| **Target date** | any future date | two weeks out |
| **Study days** | Mon–Sun, any mix | Mon–Fri |
| **Session length** | 15 / 30 / 45 / 60 min | 30 min |
| **Systems to cover** | any mix of the eleven systems | all eleven |
| **Weakest systems first** | on / off | on |
| **Quiz rounds in the plan** | on / off | on |

The length sets the workload: **15 min ≈ one study unit, 30 ≈ two, 45+ ≈
three** — one unit being a lesson + its lab (the atlas dive and the quiz
round ride on top).

| block kind | where the one click opens |
| --- | --- |
| 📖 **Lesson** | `/lessons?topic=…` — the reading pane at that lesson |
| 🧪 **Lab** | `/physiology/<topic>` — the topic's live lab |
| 🦴 **Atlas dive** | `/atlas/<system>` — the first session a system appears in |
| 🎓 **Quiz round** | `/quiz/mcq/<system>` — the day's system deck, when quiz rounds are on |

```{dropdown} Does the plan reschedule itself if I skip a day?
No — a generated plan is a fixed dated schedule; sessions check off
manually, and nothing is silently rewritten. **Regenerate** re-opens the
options and rebuilds from your *live* mastery, and every generated plan is
kept in the **plan history**: reopen any past plan with its sessions and
marks intact, or delete the ones you no longer need.
```

## 🧩 Curriculum import & gap analysis (`/curriculum`)

- **AAMC-style curriculum import** — imports a competency mapping (CSV/JSON:
  code, competency, system, items) and reports per-competency coverage from
  the student's own mastery and lab history, with an overall medallion and
  a CSV coverage report.
- **The gap analyzer** — lists every competency the student's history does
  not yet cover, with recommended labs and structures matched by vocabulary
  overlap and deep links straight into them. The bridge between the
  program's syllabus and the app's content.

| the mapping's columns | format |
| --- | --- |
| **code** / **competency** | the competency's identifier and title |
| **system** | which system bucket the competency maps to |
| **items** | structure ids and lab topics, **semicolon-separated** — a single `*` maps the whole system |

A CSV with those columns (or a JSON array of the same rows) imports on the
device — nothing is uploaded; the coverage table, the medallion and the CSV
export all read from the student's own history.

```{tip}
**Instructor recipe:** export your program's competency list as that CSV,
hand it to the students, and read the gap analyzer together — every gap row
carries the recommended labs and structures with deep links, so the catch-up
list writes itself.
```

## 📈 Progress (`/progress`)

Per-system mastery (SM-2 + quiz accuracy blend), streaks, completed labs,
bookmarks, recent activity, and the global search palette (Ctrl/⌘+K) with
quick actions across all 707 structures.

| the page's surfaces | what they answer |
| --- | --- |
| **Mastery by system** | which system to study next — weakest-first from the live activity, untouched systems at the end, rank chips on the three weakest |
| **The mastery ladder** | where every tracked structure sits across the four levels — Learning / Developing / Strong / Mastered |
| **Next best move** | the single highest-yield action right now (due flashcards first, otherwise the weakest system) |
| **Daily rounds + the weak-systems radar** | the unified review queue — due SM-2 cards per system, missed-MCQ structures, the 11-axis mastery polygon |
| **Achievements & the study streak** | the local medal desk — thirteen achievements computed on-device only, with the progress percentage on each card — and the streak strip that rides the same record (the full table lives on {doc}`the Quiz Center page </guide/quiz>`) |
| **Study calendar + consistency score** | active days over the 8-week window |
| **The review forecast** | the SM-2 workload card-by-card for the next 30 days |
| **The lab-activity ledger** | the most-revisited labs |
| **Executive PDF mastery report** | the publication-grade report |

- **Mastery by system** — sorted **weakest-first from the live quiz/study
  activity** (touched systems by ascending mastery, untouched at the end,
  rank chips on the three weakest), and the mastery heat map renders its
  full frame even on a fresh profile — every system at 0% with a one-click
  "Quiz this" entry — so the view is complete from the first visit.
- **The mastery ladder** — where every tracked structure sits across the
  four levels (Learning / Developing / Strong / Mastered).
- **Next best move** — the single highest-yield action right now (due
  flashcards first, otherwise a deep link into the weakest system) with a
  one-click CTA.
- **Daily rounds + the weak-systems radar** — the unified review queue: SM-2
  cards due today (bucketed per system), the missed-MCQ structures linking
  straight into the atlas cards, and the 11-axis mastery polygon whose
  sagging corners are the weak areas.
- **The review forecast** — the SM-2 workload card-by-card for the next 30
  days; the **consistency score** (active days over the 8-week window)
  rides the GitHub-style study calendar; the **lab-activity ledger** ranks
  the most-revisited labs.
- **Executive PDF mastery report** — a publication-grade *Anatomy &
  Physiology Mastery Report*: a branded banner, a four-card KPI grid
  (overall mastery, questions answered, quiz accuracy, weakest focus
  system), color-coded mastery bars with status badges, a personalized
  study-recommendations callout and stamped *Page X of Y* footers — real
  PDF generated on-device with jsPDF, alongside print-anywhere HTML, JSON,
  CSV and charts-as-PNG formats (every live figure rasterized at the
  configured export DPI).

## 🔖 Bookmarks

Every structure's Details pane carries a bookmark toggle; the **Bookmarks
button in the global top bar** opens the full manager (filter, per-row
"Open in the 3D atlas", per-row remove, "Remove all") from ANY view. The
list persists in localStorage — nothing is uploaded. Bookmarks and
per-structure study history feed the Progress page.

```{tip}
Bookmarks are the fastest "save this for the exam review" gesture — and
because the manager opens from any view, a bookmarked structure is always
two clicks from the live 3D atlas, whichever page you are on.
```

## 🧭 Pick your pace — reader paths

::::{tab-set}

:::{tab-item} 🎓 A student with a deadline
Set the goal to **Exam prep** with the real target date, keep
**weakest-first** on, and let the dated sessions do the deciding — check
them off as you go, and finish with the **PDF mastery report** to see the
curve. Miss a day? Regenerate; the rebuild reads your live mastery.
:::

:::{tab-item} 🧑‍🏫 An instructor with a syllabus
Import the competency mapping as CSV, read the gap analyzer, and hand the
students the recommended labs and structures it names — then use the
coverage CSV export to see how each student's own history fills the ledger.
:::

:::{tab-item} 🔍 A curious self-learner
Pick the 15-minute session length, read a lesson a day and **Mark as read**
for the honest badge, and take the "now go test it" bridge — the lab first,
then the system's MCQ deck, then the atlas dive, in whatever order pleases
you.
:::

::::
