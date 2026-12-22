# The clinical corner

The Clinical tab carries the bedside reading surfaces — the pearls, the viva
console, the walk-the-patient case desk — plus the instructor's authoring
desk. The case walk itself runs beside the Study Hub tab's live 3D body (the
mesh pick for the localization step happens right there on the same page),
and `?case=…` deep links from the Clinical tab land straight in it. For the
procedural side of the bedside, the atlas carries the seven **surgical
procedure step-through guides** (landmark walk-throughs with fascial-plane
and instrument links) on its Real Figures tab — see
{doc}`the atlas guide </guide/atlas>`.

## 💎 Bedside pearls

The pearl reader — clinical mini-cases drawn from every structure's
authored pearls, with the bioengineering angle (imaging, devices, signals,
biomaterials, biomechanics) kept in view. Every pearl is read-aloud-able and
links to its structure's card.

Each pearl reads as a three-beat mini-case — **Presentation → Cause →
Link-to-structure** — and the page opens on six bedside-classic starters
(you can search straight to any of the 707 structures instead):

| starter | the bedside teaser |
| --- | --- |
| **Left ventricle** — the heart's pump | myocardial infarctions strike its wall |
| **Lungs** | pneumonia, clots and collapse land here |
| **Liver** | hepatitis and cirrhosis rewrite its architecture |
| **Kidney** | stones and failure start in its units |
| **Cerebrum** | strokes and seizures map onto its lobes |
| **Stomach** | ulcers and reflux are its classic troubles |

## 🎤 The viva console

Examiner-style self-testing: rapid-fire identification rounds the way a
viva actually runs — a prompt, your spoken-or-typed answer, the keyed
verdict with the mechanism. Missed items grade the same mastery store every
other surface reads.

```{tip}
**Viva mode is the OSCE rehearsal.** Toggle it and each pearl's *cause* and
*its link to the structure* hide — recall them aloud, then reveal to check
yourself. Reveal-all / hide-all switches sweep the whole list when you want
a second pass, and the filter box narrows long case lists to the ones you
keep missing.
```

## 🚶 Walk the patient (the case desk)

Eight authored presentations, each chaining **Presentation → Localize the
lesion (click the live 3D body on the Study Hub tab's own canvas) → Trace
the circuit → the graded diagnosis**, with the mechanism and a
bioengineering lens. Misses grade the review queue; first-try scoring is
honest.

::::{grid} 1 2 2 4
:gutter: 2

:::{grid-item-card} 📋 Presentation
The vignette and the exam findings — vitals, the story, the numbers.
:::

:::{grid-item-card} 🎯 Localize
Click the lesion's structure on the live 3D body; one attempt, graded, with
the why revealed after the pick.
:::

:::{grid-item-card} 🧭 Trace
The vessel path the pathology travels — the case's own circuit, walked
structure by structure.
:::

:::{grid-item-card} 🩺 Diagnose
The MCQ verdict with the mechanism and the bioengineering lens.
:::

::::

| case | the presentation |
| --- | --- |
| **The DVT-turned-embolism** | a calf clot that travels to the lungs |
| **The LAD infarct** | the widowmaker's territory on the ECG |
| **The MCA stroke** | the acute neuro deficit and its vessel |
| **The axillary metastasis** | the breast lump's lymphatic spread |
| **The renal stenosis** | the hypertension with a bruit |
| **The variceal bleed** | the portal hypertension emergency |
| **The Leriche occlusion** | the aortoiliac occlusive disease |
| **The tamponade** | the Beck's triad in the pericardium |

```{note}
The bank leans cardiovascular on purpose — four of the eight (the DVT, the
LAD, the Leriche, the tamponade) ride the heart and vessels; the MCA
stroke, the axillary metastasis, the renal stenosis and the variceal bleed
cover the nervous, lymphatic, urinary and digestive systems.
```

```{dropdown} Do case misses count against me?
Honestly, yes — that is the point. Every verdict grades the same mastery
store the quiz center reads: a missed localization writes the structure into
the unified daily-rounds review queue, and the diagnosis MCQ grades like any
other MCQ. First-try scoring is honest — the ledger records your first
pick, and the reveal teaches.
```

```{dropdown} Where does a case actually run?
Every case card's **Walk this case** deep-links into the Study Hub tab with
that case already running (`?study=case&case=…`) — the localization pick
happens right on that page's live 3D canvas, with the case panel at your
side. The same authored cases also stage the classroom's live walkthroughs
(see {doc}`/guide/classroom`).
```

## ✍️ Author a case (instructors)

The authoring desk writes patient bundles on the exact case-engine schema —
validated field-by-field, stored locally (nothing leaves the browser),
merged into the running deck, shareable as JSON (export + import with
id-collision-safe merges). Authored cases appear everywhere the authored
eight do: the case desk, the classroom's staged walkthroughs, and the
deep-linkable `?case=…` walks.

| field | what it carries |
| --- | --- |
| `title` / `system` | the case's name and its home system (one of the eleven) |
| `presentation` / `findings` | the vignette and the physical-exam / vitals line |
| `localizationSid` / `localizationWhy` | the structure the lesion localizes to (picked in 3D) and why it lives there |
| `circuitId` / `traceNote` | the circuit the pathology travels and its teaching line |
| `question` / `options` / `answer` | the diagnosis MCQ (two or more options, keyed) |
| `explanation` / `lens` | the mechanism and the one-line bioengineering lens |

```{dropdown} How do I share an authored case with a colleague?
**Export** writes the whole authored deck as JSON; **import** on the other
machine validates every field and merges id-collision-safe (an incoming id
that already exists gets a fresh one — an import never silently overwrites
your own bundle). Rejected rows are reported, never half-imported.
```

## 🧭 Pick your bedside drill — reader paths

::::{tab-set}

:::{tab-item} 🎓 Preparing for vivas / OSCEs
Read one starter structure's pearls in **viva mode** — recall each cause
aloud before revealing — then run the matching **Walk the patient** case
end-to-end; the misses land in the daily-rounds queue for tomorrow.
:::

:::{tab-item} 🧑‍🏫 Teaching a cohort
Author the week's case on the authoring desk, share it as JSON (or let
students import it), and stage it in the classroom's live walkthrough — the
same bundle runs in every surface.
:::

:::{tab-item} 🔍 Just curious
Pick any structure (the search reaches all 707) and read its pearls as
plain bedside stories — every pearl links to the structure's atlas card, so
one click takes you from the syndrome to the anatomy.
:::

::::
