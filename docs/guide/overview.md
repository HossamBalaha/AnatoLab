# The Study Hub tab & the study tools

The Study Hub tab (`/overview`) is the whole-body study hub — and the home of
the study tools, each running beside the page's own **small live 3D body**
(the same real-mesh hero the home page carries: drag to orbit, scroll to
zoom, click any organ).

Three kinds of reader land here — same tab, different first moves:

::::{grid} 1 2 3 3
:gutter: 2

:::{grid-item-card} 🎓 Cramming an exam
Start the **Study path** — the graded spaced-repetition walk through the
whole-body tree — then let the misses feed your review queue. Flip the
depth ladder's eye toggles to hide the skin and drill the muscles
underneath.
:::

:::{grid-item-card} 🩺 Teaching or presenting
**Author a case** writes patient bundles on the case schema; **Walk the
patient** and the **embryology timeline** present well on a projector; the
**Kinesiology lab** demonstrates origin/insertion live. Deep-link any tool
straight into your slides.
:::

:::{grid-item-card} 🔭 Wandering out of curiosity
Run the **Guided tour** (five narrated structures) or just click any
organ on the live body — the **Structure card** opens with everything the
app knows about it. The **dermatome & myotome map** is the party trick.
:::

::::

## The live 3D body & its view controls

The body is a real study surface, not a decoration — beside it sits the
**study-tools column**, and floating on its top-right corner is a compact
**view-control rail** driving the same shared state as the atlas toolbar:

| control | what it does |
| --- | --- |
| **Labels** | floating names on hover and selection |
| **X-ray** | organ walls turn translucent, revealing inner structures |
| **Auto-rotate** | a slow spin for orientation |
| **Living atlas** | the heartbeat, the valve motion and the arterial pulse wave |

Flipping one here peels the body the same moment, and the atlas toolbar's
switches always agree (one shared store, both surfaces).

```{tip}
The body answers the keyboard too — orbit, pan and zoom the canvas, walk
any tree with ↑ / ↓ / Enter. The full table lives in
{doc}`Keyboard shortcuts </reference/shortcuts>`.
```

## The study tools

One card per tool; picking one opens it in the companion panel beside the
live body with the whole pool loaded (every system, all 707 structures),
deep-linkable through `?study=…`:

| tool | what it does |
| --- | --- |
| **Guided tour** | the five-structure narrated walk (brain, heart, lungs, kidney, femur) with camera focus on the live body and a mute button |
| **Study path** | the graded spaced-repetition walk through the whole-body tree — the current stop lights up on the body, the camera flies onto it, and a hidden depth class (the skin, by default off on the whole body) comes back for the stop |
| **Trace the circuit** | eleven curated vessel circuits with first-try scoring; the stop's vessel pulses as the flow arrives. Every stop asks "where does the flow arrive next?" with curated distractors, and every answer — right or wrong — grades the mastery store, so a missed stop lands in the unified review queue |
| **Walk the patient** | the clinical case mode: presentation → localize by clicking the live 3D body → trace the circuit → graded diagnosis (`?case=…` deep links from the Clinical tab) |
| **Embryology timeline** | the continuous **4D** body plan — a scrub through weeks 1→41 in fractional-week steps (the growth model tweens between them), the live **crown–rump length** readout (the honest scale, with the silhouette-compression note), the stage label (germinal / embryonic / early–mid–late fetal / term) and the structures fading in as they form, narrated on the body |
| **Kinesiology lab** | twelve movement presets over the whole-body muscle pool, with live origin/insertion readouts and the **ROM biomechanics card** — each preset's documented healthy-adult range (the slider clamps to the arc), the representative lever arm and the joint + pull-vector diagram |
| **Author a case** | the instructor's patient-bundle desk on the case schema (stored locally, shareable as JSON) |
| **Structure card** | the full reading card of whatever the body (or a tool) has in focus; an atlas or bookmark deep link (`?read=…`) opens it straight onto a structure |
| **Dermatome & myotome map** | the interactive segmental territory chart (V1–V3, C2–S5 with the landmark levels — T4 the nipple line, T10 the umbilicus — plus each level's myotome and reflex and the sensory-loss localization line), as a modal (it needs no canvas) |

Legacy `/atlas/body?study=…` deep links (and the older `?tour=1` / `?path=1`)
redirect here, so every link ever shared keeps opening its tool.

Every tool opens by its id — handy for bookmarks, slides and LMS
pages:

| tool | deep link on `/overview` |
| --- | --- |
| Guided tour | `?study=tour` |
| Study path | `?study=path` |
| Trace the circuit | `?study=circuit` |
| Walk the patient | `?study=case` (a specific case: `?case=…`) |
| Embryology timeline | `?study=embryo` |
| Kinesiology lab | `?study=kinesio` |
| Author a case | `?study=author` |
| Structure card | `?study=read` (straight onto a structure: `?read=…`) |
| Dermatome & myotome map | `?study=dermatome` |

## The rest of the tab

- **The five-layer depth ladder** — the same Skin / Surface / Muscles /
  Deep / Organs ladder the 3D model peels — and every card is **live**: its
  eye toggle hides or restores that whole depth class on the body beside
  it, the same shared layer set the atlas toolbar chips drive (hide the
  skin to study the muscles, hide the organs to see the skeleton — from
  either surface, they always agree). A **Show all** button appears
  whenever any class is hidden.
- **Live stat tiles** — the content census (structures, systems, figures,
  diagrams, flashcards, questions) read from the shipped `stats.json` — the
  same numbers as the {doc}`census page </reference/numbers>` — each tile
  deep-linking into the surface that owns the number (the atlas, the
  figures tab, the physiology hub, the Quiz Center).
- **Quick jumps** — one click into any system's atlas.

## The home page

The landing page carries the same real-mesh body as its hero, the
**Start here** card (deep-linking into the whole-body guided tour), the
**N flashcards due today** banner (or a deck starter), your study streak, and
the quick-action tiles into every study surface. The site is fully crawlable
— 707 zero-JS per-structure SEO pages (`public/seo/…`, canonical, Open
Graph/Twitter cards, JSON-LD structured data) link into the app, the sitemap
lists 822 URLs, and deep links accept a camera preset
(`?view=front|back|left|right|superior|inferior`).

## ❓ Study Hub questions

```{dropdown} How is this body different from the 3D Atlas body?
It isn't a different body — it is the same real-mesh hero, driven by the
same shared store. Flip a layer or a view switch on either surface and
the other agrees immediately. The atlas is the full reading workspace
(tree, panes, region cards); the Study Hub pairs the body with the nine
study tools.
```

```{dropdown} Can I share what I'm studying?
Yes — every tool opens by id (`/overview?study=…`, table above), the patient
cases deep-link through `?case=…`, and a structure card lands straight on
its structure through `?read=…`. Legacy `/atlas/body?study=…` links (and
the older `?tour=1` / `?path=1`) still redirect, so nothing ever shared
breaks.
```

```{dropdown} Which tool should I start with?
The **Guided tour** — five canonical structures (the cerebrum, the left
ventricle, the lungs, the kidney, the femur), each with camera focus on
the live body and narration you can mute. After that, the **Study path**
is the daily driver: it walks the whole-body tree in graded order and
schedules what you miss.
```

```{dropdown} Where do my wrong answers go?
Into one unified review queue — Progress → **Daily rounds**: the SM-2
cards due today (bucketed per system), the structures you keep missing in
MCQ runs, and every wrong "where does the flow arrive next?" stop from the
circuit tracer. Nothing is lost; it all comes back.
```
