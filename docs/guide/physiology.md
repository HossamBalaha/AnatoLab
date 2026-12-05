# The Physiology Lab

**81 interactive labs across the twelve systems** (the integumentary
cutaneous-barrier labs ride their own bucket) — every one with a live
parameter bench, real LaTeX equations with working calculators,
predict-observe-explain scenarios, graphs, auto voice-over narration, an
exportable lab notebook and a printable worksheet generator.

## 📊 The 81 labs by system bucket

| bucket | labs | examples of what rides there |
| --- | --- | --- |
| **Cardiovascular** | 11 | cardiac-cycle · hemodynamics-lab · hemostasis · fetal-circulation · baroreflex-bp-control |
| **Nervous** | 17 | action-potential · hearing-cochlea · sleep-circadian · vestibular-balance |
| **Urinary** | 7 | gfr-control · nephron-transport · acid-base-balance |
| **Digestive** | 6 | gastric-acid · bile-liver-transport · pancreatic-enzymes |
| **Endocrine** | 6 | glucose-insulin · thyroid-axis · growth-hormone-axis |
| **Lymphatic** | 6 | immune-response · wound-healing · lymph-flow-drainage |
| **Respiratory** | 6 | respiratory-mechanics · altitude-acclimatisation · spirometry-lung-volumes |
| **Skeletal** | 6 | calcium-homeostasis · lever-biomechanics · fracture-healing-phases |
| **Muscular** | 5 | muscle-contraction · sarcomere-length-tension · force-velocity-power |
| **Integumentary** | 4 | thermoregulation · cutaneous-barrier-function · sweat-thermolysis |
| **Reproductive** | 4 | ovarian-cycle · spermatogenesis-axis · pregnancy-hcg |
| **Overview (cross-system)** | 3 | membrane-transport · tonicity-osmosis · metabolic-rate |

(503 narrated steps ride the 81 labs in all.)

## 🎬 The lab chrome

Two icon-led workflow stages — **① Watch / ② Lab studio** — and a floating
glassmorphic **playback HUD** docked over the 3D stage's bottom edge: the
master play head wrapped in a live progress ring, skip / frame-step buttons
(`,` `.` hints), a hover-growing timeline with chapter ticks and monospaced
time codes, the Narrate toggle, the speed ladder (0.5–2×) and a fold toggle
for the chapter filmstrip. The live 3D model carries the SAME control bar
the atlas uses — one control language across both studios — with the model
fully interactive under the atlas' full selection contract.

## 👁️ Watch view

The 3D model with per-step highlighting, **particle flows** inside the real
vessels (blood, filtrate, air, chyme, impulses) — cardiovascular labs ride a
**cardiac-cycle modulation**: particles surge with every systolic ejection
and coast through diastole, the beat rate coupled to the HR slider and the
ejection strength to stroke volume. Arterial flow is crimson, venous deep
cobalt, pulmonary particles flip hue through the lung bed, and the beads
glow THROUGH the anatomy so the circulation reads on the opaque body at any
framing. **Pause freezes the flow mid-beat.** The step rail is a chapter
index, beside a reading-friendly narration card and camera-focus chips for
every highlighted structure. Finishing the last step reveals the key
takeaways, a "Lab complete" credit and a jump to the self-check.

## 🧪 Lab studio view

The merged Experiment + Reference workbench under one name: a sticky
**vertical section rail** that collapses into a scrollable chip row on
mobile — six sections:

| rail section | what it carries |
| --- | --- |
| **Lab bench** | the parameter sliders + the live Measurements and Graphs together |
| **Scenarios** | the predict-observe-explain walkthroughs |
| **Formulas & equations** | the lab's LaTeX equations with their where-legends |
| **Calculators** | typed inputs that drive the SAME bench sliders — one shared parameter state, so every calculator exists exactly once |
| **Notebook** | the logged readings (instrument logs, caliper distances) and the exportable lab notebook |
| **Self-check** | the graded comprehension check |

- **The bench** — sliders ride a sticky left column while the readout strip
  and the live charts stack beside them, so cause → readout → curve reads as
  one gesture. Every slider carries a derived **annotation line** (the
  parameter's meaning, the live in-range / above / below verdict chip, and
  the readouts it drives). The calculators exist exactly once — their typed
  inputs drive the SAME bench sliders (one shared parameter state).
- **Measurements as instruments** — compact instrument cards (name · unit
  chip · verdict chip, big tabular value, pinned-baseline delta, the
  KaTeX working, a reference-range bar) with "Log this reading" on the
  panel's header.
- **Real LaTeX everywhere a formula appears** — formulas, the live
  Measurements and the calculators are typeset with **KaTeX**, and the
  substitution working is live math: the value-substituted expression is
  converted to real TeX by **mathjs** (chained divisions flatten into one
  readable line, result names gain true subscripts, and a parse failure
  degrades gracefully instead of blanking a card).
- **Every equation is a collapsible study card** — the header carries the
  equation's name (its famous name when it has one — "Fick equation",
  "Goldman equation"), principal symbol and unit; the expanded body carries
  the typeset equation, the elaborated description, the **"where" table
  (Symbol / Meaning / Unit)** and a **worked case study** computed live from
  the default bench. Both study shelves ride a **Muuri dynamic grid** that
  keeps neighbours at their own height while they glide around an opened
  card. 598 explained formulas ship, 349 of them live calculators.
- **Interactive process graphs** — the clotting cascade, the baroreflex
  loop, the cardiac-cycle phases, the nephron's tubule journey, the
  endocrine axes, fetal shunts, the pain gate, hearing and chemoreception
  paths and more are real interactive node graphs (React Flow + dagre):
  drag nodes, pan and zoom, fit or re-layout, lock positions, watch the
  animated edges trace the flow direction, follow the whole graph in the
  minimap, expand fullscreen. The guided walkthrough lights the live step's
  node; node kinds carry a colour legend that follows every theme.
- **Every live graph is an enlarged interactive diagram** — **Live** opens
  the real uPlot chart in a modal viewer (drag-to-zoom, crosshair values,
  zoom buttons); Export PNG composites the chart at 2× for download.
- **Scenario case board** — the section reads as a clinical case board: a
  sticky case ledger (one row per authored scenario with a status LED) beside
  the armed case's prediction question; after committing, the explanation,
  the SM-2 note and the observe hint. Every authored scenario names the
  structure whose SM-2 card its verdict grades.
- **Notebook & self-check** — snapshots from any reading, Markdown / PDF
  exports, a two-step erase, and the self-check questions with model
  answers.

```{tip}
**Study-session scheduler per lab**: the physiology hub plans today's
workload over the lab decks — the due-now list (heaviest first, one click
walks one lab's due session), the 7-day workload forecast, and a fresh-lab
suggestion when the queue is clear.
```

```{dropdown} How does a scenario verdict reach my review queue?
Every authored scenario names the structure whose SM-2 card its verdict
grades — commit a prediction and the verdict writes BOTH that structure's
mastery AND the lab's own SM-2 card (front: the patient question, back: the
correct option + the explanation). That card rides the same scheduler as
every other card, so a scenario you called wrong resurfaces in the
flashcards' **Lab decks** and in the daily-rounds queue on the Progress
page.
```

```{dropdown} What happens when the notebook fills up?
Each lab's notebook holds up to **400 entries**. Near the cap, auto-logging
pauses — the oldest entries are kept, never trimmed away — and the panel
says so. Export the notebook as Markdown (or print it to PDF for the lab
report) and use the two-step erase to keep recording.
```

## 🗂️ The lab hub

System chips with counts, a type filter, full-text search across titles,
summaries and step names, four persisted sort orders, live result count,
one-click reset, and honest Watch/Experiment/completed badges on every card.

| type filter | labs | what it marks |
| --- | --- | --- |
| **narrated** | 81 of 81 | the guided step-through with narration |
| **lab bench** | 80 | the parameter bench with live graphs |
| **diagram** | 78 | the lab's textbook diagram in the studio |
| **3D flow** | 5 | particle flows inside the real vessels — systemic-circulation, baroreflex-bp-control, fetal-circulation, nephron-transport, digestion-transit |

## 🧑‍🏫 For instructors

- **The lab-authoring editor** (`/physiology/editor`, `/physiology/editor/:labId`)
  authors custom physiology labs on the shipped-lab schema — objectives,
  parameterized steps, questions with model answers — validated
  field-by-field, stored locally, listed and runnable from the hub.
- **The print-ready worksheet generator** — the worksheet dialog turns any
  authored lab into a print-ready PDF: procedure steps with seeded
  PARAMETERIZED blanks (every variant draws its own values via a
  deterministic PRNG), response lines, graded questions, and the instructor
  answer-key variant; 1–30 uniquely-seeded copies per file.

```{dropdown} Can every student get a worksheet with different numbers?
Yes — that is what the seeded PRNG is for. Each printed variant draws its own
parameter values and its own question order from a deterministic seed, and
re-printing the same variant number reproduces the same sheet. Up to
**30 uniquely-seeded student copies** ride one PDF, plus the instructor
answer-key variant with the full answers and point values.
```

```{dropdown} Watch view or Lab studio — where should I start?
**Watch first, then bench.** Watch is the narrated walk (per-step
highlighting, particle flows, the chapter rail) — the story of the
mechanism. The Lab studio is where you break it on purpose: move the
sliders, watch the measurement cards flip their in-range / above / below
verdicts, then arm a scenario and predict before you observe. The
self-check that closes each lab is three parameter-linked questions — about
two minutes.
```

## 🧭 Pick your lab session — reader paths

::::{tab-set}

:::{tab-item} 🎓 Before an exam
Open the system's lab, skip straight to **Scenarios** — predict, commit, read
the explanation — then run the **Self-check** (three parameter-linked
questions). Missed scenario verdicts ride the SM-2 deck, so close the loop
with the hub's due-now list.
:::

:::{tab-item} 🧑‍🏫 Preparing a class
Author the session's lab in the **lab editor**, print it as a worksheet (1–30
uniquely-seeded copies + the instructor answer key), and export the system's
**instructor syllabus PDF** from the lab hub — the week plan, depth-class
coverage and the assessment plan in one branded file.
:::

:::{tab-item} 🔍 Just curious
Press play in **Watch** with the Narrate toggle on and let the walkthrough
tell the story; then switch to the bench and drag one slider at a time — the
annotation line under each slider explains what the parameter means and
which readouts it drives.
:::

::::
