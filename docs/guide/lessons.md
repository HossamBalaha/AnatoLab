# Lessons, study plans, curriculum & progress

## Lessons & lectures (`/lessons`)

The theory layer that runs alongside the labs: a searchable left rail groups
every one of the 81 lab topics by system (the rail is sticky — the lesson
list and search stay fixed while the reading pane scrolls), and the reading
pane presents each as a classroom lesson — learning objectives, the lecture
text, the lab's formulas typeset with KaTeX, the self-check questions (click
to reveal the keyed answer + explanation) and the takeaways. Every lesson
ends with the "now go test it" bridge — one click into the topic's lab, the
system's MCQ deck or the 3D atlas. A **Mark as read** toggle persists
locally and feeds the reading progress badge.

## The study plan (`/study`)

Generates a personal schedule from options: the goal (exam-prep by a target
date, whole-course mastery, or a weak-systems catch-up), the study days of
the week, the session length (15–60 min), the systems to cover,
**weakest-first ordering** (it reads the live per-structure mastery map and
front-loads the weakest systems, never-studied first), and quiz rounds
riding along. Each dated session carries 2–4 blocks — lesson, lab, atlas
dive, quiz — every block opens its page in one click; sessions check off,
the progress bar reads done/total, and the plan persists on the device
(regenerate or clear any time).

## Curriculum import & gap analysis (`/curriculum`)

- **AAMC-style curriculum import** — imports a competency mapping (CSV/JSON:
  code, competency, system, items) and reports per-competency coverage from
  the student's own mastery and lab history, with an overall medallion and
  a CSV coverage report.
- **The gap analyzer** — lists every competency the student's history does
  not yet cover, with recommended labs and structures matched by vocabulary
  overlap and deep links straight into them. The bridge between the
  program's syllabus and the app's content.

## Progress (`/progress`)

Per-system mastery (SM-2 + quiz accuracy blend), streaks, completed labs,
bookmarks, recent activity, and the global search palette (Ctrl/⌘+K) with
quick actions across all 707 structures.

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

## Bookmarks

Every structure's Details pane carries a bookmark toggle; the **Bookmarks
button in the global top bar** opens the full manager (filter, per-row
"Open in the 3D atlas", per-row remove, "Remove all") from ANY view. The
list persists in localStorage — nothing is uploaded. Bookmarks and
per-structure study history feed the Progress page.
