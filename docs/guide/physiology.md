# The Physiology Lab

**82 interactive labs across the twelve system buckets** (the integumentary
cutaneous-barrier labs ride their own bucket) — every one with a live
parameter bench, real LaTeX equations with working calculators,
predict-observe-explain scenarios, graphs, auto voice-over narration, an
exportable lab notebook and a printable worksheet generator. Five newer
study layers ride the same benches: the multi-organ integration lab, the
drug–drug interaction simulator, the local biometric import, the student
lab clones ("My labs") and the random-scenario dealer.

## 📊 The 82 labs by system bucket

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
| **Overview (cross-system)** | 4 | membrane-transport · tonicity-osmosis · metabolic-rate · multi-system-integration |

(510 narrated steps ride the 82 labs in all — every number here is
script-counted; see {doc}`the census </reference/numbers>`.)

```{figure} /_static/labs-by-bucket.png
:alt: A bar chart of the 82 physiology labs by system bucket — nervous 17, cardiovascular 11, urinary 7, and the rest at six or fewer.
:width: 100%
The 82 labs by their twelve system buckets, counted from the labs index's
own `bySystem` map.
```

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
  card. 607 explained formulas ship, 358 of them live calculators.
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

## 🧊 The lab 3D overlays

Nine labs carry a dedicated 3D overlay that mounts on the live model
alongside the particle flows — resolved from the topic, rebuilt on every
scene swap, and driven by the same bench sliders (every slider move lands
on the overlay through one shared parameter state):

| the overlay | the labs it rides | what it shows on the model |
| --- | --- | --- |
| **Renal clearance dial** | renal-clearance | bead trains riding the macro nephron's filtrate path with its peritubular vascular companion — the plasma that does not filter, plus the reabsorbed return |
| **Sarcomere diorama** | sarcomere-length-tension · force-velocity-power · muscle-contraction | the sliding filament: Z-discs, actin, myosin heads and titin springs breathing with the bench |
| **GI motility** | digestion-transit | a peristaltic sweep walking chyme down the gut curve, hour markers since the meal |
| **Endocrine circadian dial** | endocrine-feedback · sleep-circadian | a 24-hour dial with gland markers — the hand rides the wall-clock hour or the bench's simulated time |
| **Pulmonary surfactant** | surfactant-compliance | alveolar spheres whose radius, tension and swing follow the bench — compliance you can see |
| **Cardiac electrophysiology map** | cardiac-cycle · hemodynamics-lab | the conduction arrow and the loop tracing over the heart — the Einthoven projection riding the live beat |
| **Synaptic transmission** | synaptic-transmission | vesicles docking, receptors pinging, beads crossing the cleft — gated by the stimulus frequency |
| **Thermoregulation heat-map** | thermoregulation | the shell's heat-map and extremity markers over the body, driven by core temperature and skin flow |
| **Pharmacokinetics heat-map** | ans-pharmacology | dose beads circulating the organ markers with a kidney exit — the compartment story as a clock |

Two studio-side panels complete the set: the **acid–base Davenport
nomogram** (a draggable operating point over the iso-PCO₂ family in the
acid-base-balance lab — the drag writes the lab's own HCO₃⁻ and PCO₂
sliders back, so the panel and the bench can never disagree) and the
**species comparison** card (a mammalian fast-spiking interneuron at
37 °C against the classic squid giant axon at 6.3 °C, one shared stimulus
pulse, one trace pair — the spike metrics carry the lesson).

## 🗂️ The lab hub

System chips with counts, a type filter, full-text search across titles,
summaries and step names, four persisted sort orders, live result count,
one-click reset, and honest Watch/Experiment/completed badges on every card.

| type filter | labs | what it marks |
| --- | --- | --- |
| **narrated** | 82 of 82 | the guided step-through with narration |
| **lab bench** | 81 | the parameter bench with live graphs |
| **diagram** | 79 | the lab's textbook diagram in the studio |
| **3D flow** | 5 | particle flows inside the real vessels — systemic-circulation, baroreflex-bp-control, fetal-circulation, nephron-transport, digestion-transit |

The hub also lists **My labs** — the student's own saved clones of the
shipped labs (below), runnable from their own cards.

## 🫀 The multi-organ integration lab (`multi-system-integration`)

The Overview bucket's whole-body bench chains the respiratory, blood and
cardiovascular models into **one steady-state machine** — the classical
cardiopulmonary sequence every course walks, driven by one shared slider
bench: breathe faster and CO₂ washes out while pH climbs; open the
vascular bed and pressure falls behind demand. Every step names the pure
function that owns it (the same curves the single-system labs teach), so
the chain is honest algebra — no invented couplings, and the neglected
A–a gradient is stated where it is made.

| the bench's sliders | range | what it drives in the chain |
| --- | --- | --- |
| **resp-rate** | 4–30 breaths/min | alveolar ventilation → PCO₂ → pH |
| **tidal-volume** | 200–1200 mL | the same ventilation term (150 mL dead space) |
| **fio₂** | 15–100 % | PAO₂ → saturation → the O₂ content |
| **svr** | 0.4–3 × | the Ohm's-law perfusion term |
| **co** | 0.5–3 × (of 5 L/min) | perfusion + the HR readout at a held 70 mL stroke volume |
| **map-target** | 50–120 mmHg | the perfusion readout the challenge card grades against |

## 💊 The drug–drug interaction simulator (the `ans-pharmacology` bench)

The pharmacokinetics bench's one-compartment (+ optional tissue
compartment) ADME model grew the two classic hepatic-enzyme mechanisms:

| mechanism | the controls | what it does to the model |
| --- | --- | --- |
| **Competitive inhibition** | the inhibitor's **Ki** (µM) + its concentration **[I]** (µM) | the elimination constant slows by the Michaelis–Menten term 1 / (1 + [I]/Ki) — at [I] = Ki the elimination rate halves and exposure roughly doubles |
| **Enzyme induction** | the **inducer factor** (×) | the enzyme's expression scales the elimination rate linearly — clearance speeds up and exposure falls |

With a drug staged, the bench draws **two curves live** — the
uninhibited baseline and the current interaction state — and the readout
chips carry **Cmax** (mg/L), **Tmax** (h) and **AUC** (mg·h/L) of the
concentration-time course. The **Exposure verdict** chip grades the
interaction honestly:

| the verdict chip | the rule |
| --- | --- |
| **No material interaction** | exposure within a quarter of baseline |
| **Exposure raised** | inhibition is slowing clearance |
| **Concentration about doubled** | a clinically relevant inhibition ([I] ≈ Ki) |
| **Exposure lowered** | induction is speeding clearance |

Both mechanisms act only on the elimination constant — absorption and
the compartment exchanges stay untouched (the honest first-order teaching
model), and the mass balance stays exact through the same RK4 scheme the
base PK model runs.

## 📔 The local biometric import (the cardio benches)

The **cardiac-cycle** and **hemodynamics-lab** benches accept your own
exported biometric data — an Apple Health XML export, a Google Fit
takeout, or a generic CSV with heart rate / saturation columns. The file
is parsed **locally** (nothing uploads; the panel says so) into a chips
row — the date window, the parsed reading count, the mean SpO₂ and the
**resting heart rate** — and the resting rate then drives the bench's own
HR slider through the *Use resting HR* switch, so your measured baseline
replaces the textbook default.

| the chip | what it reads |
| --- | --- |
| the window | the first → last reading dates in the file |
| the readings count | how many heart-rate samples parsed |
| **Mean SpO₂** | the saturation average, when the file carries it |
| **Resting HR** | the per-day lowest-decile mean, median across days — the offered bench baseline |

A file with no usable heart rate (or saturation) columns is refused with
a plain message — no invented numbers.

## 🧬 Student lab clones — "My labs"

Any shipped lab can be **cloned**: pick a source lab, give the clone a
title, and it opens as an exact copy you can retune — **parameter
overrides** (any slider's min / max / step / default, validated: min
below max, positive step, default inside the range) and **scenario
wording** (the predict–observe–explain text of any scenario, with the
numeric values kept exactly as the source lab authored them). Clones are
stored on the device, listed under the hub's **My labs** row, runnable in
the full lab bench, and editable or deletable there (only your own). No
account needed; everything stays on this device.

| the clone editor's cards | what they carry |
| --- | --- |
| **Clone a shipped lab** | the source picker — the clone starts as an exact copy |
| the label override | the clone's title |
| **Parameter overrides** | per-slider min / max / step / default with live validation |
| **Scenario wording** | per-scenario question + explanation rewording (the values untouched) |
| save / open in bench / delete | the clone's own actions, on the hub card and the editor |

## 🎲 The random-scenario dealer

The **Random scenario** card rides the benches whose sliders the deck
reaches — the multi-organ bench, hemodynamics-lab and cardiac-cycle. One
press **deals a hidden deranged state onto the bench**: the sliders move,
the name stays hidden, and the goal is stated plainly — stabilize the
patient, bring every banded parameter back inside its normal range using
the sliders. **Check stability** grades the attempt (the still-out-of-band
parameters are named), **Reveal diagnosis** names the state and teaches
the mechanism, and **Deal another** deals a fresh challenge number (the
same number always replays the same case — the deal is seeded).

| the dealt stress states (the deck's eight) | the teaching point |
| --- | --- |
| **Acute hemorrhage** | filling collapses, vessels clamp, pressure holds until it sags |
| **Dehydration** | less plasma volume — a faster clock, tighter vessels |
| **Hyperthermia** | the clock climbs ~10 bpm/°C, skin flow opens |
| **Hypoventilation** | CO₂ retained — pH slides, saturation falls off the shoulder |
| **Anemia** | carriage per litre falls while the saturation monitor reads normal |
| **Thyrotoxicosis** | the fast idle — high output, wide pulse pressure |
| **Sepsis-like vasodilation** | warm shock — pressure falls despite the racing pump |
| **Exercise demand** | the healthy derangement — every dial up on purpose |

```mermaid
flowchart LR
    A["Deal<br/>(a seeded shuffle of the eight-state deck)"] --> B["The hidden state lands<br/>(the sliders move, the name stays hidden)"]
    B --> C["Stabilize on the bench<br/>(every banded parameter back in range)"]
    C --> D["Check stability"]
    D -->|"still out of band"| C
    D -->|"stabilized"| E["Reveal diagnosis<br/>(the name + the mechanism + the findings)"]
    E --> F["Deal another"]
    F --> A
```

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
