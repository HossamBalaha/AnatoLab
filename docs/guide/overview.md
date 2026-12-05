# The Study Hub tab & the study tools

The Study Hub tab (`/overview`) is the whole-body study hub — and the home of
the study tools, each running beside the page's own **small live 3D body**
(the same real-mesh hero the home page carries: drag to orbit, scroll to
zoom, click any organ).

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
| **Embryology timeline** | the week-by-week body plan (1→41) with focus and pulse narrated on the body |
| **Kinesiology lab** | twelve movement presets over the whole-body muscle pool, with live origin/insertion readouts |
| **Author a case** | the instructor's patient-bundle desk on the case schema (stored locally, shareable as JSON) |
| **Structure card** | the full reading card of whatever the body (or a tool) has in focus; an atlas or bookmark deep link (`?read=…`) opens it straight onto a structure |
| **Dermatome & myotome map** | the interactive segmental territory chart (V1–V3, C2–S5 with the landmark levels — T4 the nipple line, T10 the umbilicus — plus each level's myotome and reflex and the sensory-loss localization line), as a modal (it needs no canvas) |

Legacy `/atlas/body?study=…` deep links (and the older `?tour=1` / `?path=1`)
redirect here, so every link ever shared keeps opening its tool.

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
