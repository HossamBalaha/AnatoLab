# AnatoLab

```{admonition} TL;DR
AnatoLab is a browser-and-desktop study environment for **anatomy & physiology**: a real-body 3D atlas (BodyParts3D), 81 interactive physiology labs, five quiz modes with spaced repetition, classroom live mode, and a 14-language interface — every run happening on your own machine, nothing uploaded anywhere. Start with {doc}`Getting Started </getting-started>`, skim the {doc}`Feature Guide </guide/overview>` page by page, and read the {doc}`content census </reference/numbers>` when you need the exact counts.
```

```{raw} html
<p style="display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0.75rem 0 1.25rem;">
  <a href="https://hossambalaha.github.io/AnatoLab/"><img alt="Live site" src="https://img.shields.io/badge/live_site-hossambalaha.github.io%2FAnatoLab-0f6cbd?logo=github"></a>
  <a href="https://github.com/HossamBalaha/AnatoLab"><img alt="GitHub repo" src="https://img.shields.io/badge/GitHub-HossamBalaha%2FAnatoLab-181717?logo=github"></a>
  <a href="https://anatolab.readthedocs.io/"><img alt="Docs on ReadTheDocs" src="https://img.shields.io/badge/docs-ReadTheDocs-8ca1af?logo=readthedocs"></a>
  <a href="https://github.com/HossamBalaha/AnatoLab/blob/main/LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/code-MIT-3178c6"></a>
  <a href="https://github.com/HossamBalaha/AnatoLab/blob/main/ATTRIBUTION.md"><img alt="Content: CC BY-SA" src="https://img.shields.io/badge/content-CC_BY--SA_4.0-orange"></a>
  <a href="https://github.com/HossamBalaha/AnatoLab/releases"><img alt="Desktop apps" src="https://img.shields.io/badge/desktop-Windows%20%C2%B7%20Linux%20%C2%B7%20macOS-9FEAF9?logo=electron&logoColor=white"></a>
  <a href="https://hossambalaha.github.io/AnatoLab/"><img alt="PWA installable" src="https://img.shields.io/badge/PWA-installable-4671ea?logo=pwa"></a>
  <a href="https://github.com/HossamBalaha/AnatoLab/blob/main/CONTRIBUTING.md"><img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-brightgreen?logo=github"></a>
  <a href="https://www.buymeacoffee.com/hossammbalaha"><img alt="Buy Me A Coffee" src="https://img.shields.io/badge/Buy_Me_A_Coffee-hossammbalaha-FFDD00?logo=buy-me-a-coffee&logoColor=black"></a>
</p>
```

> A **real-body 3D anatomy & physiology lab** — 707 structures with
> textbook-depth cards, 230 real-mesh anatomical parts (BodyParts3D, CC BY-SA),
> 46 openly licensed medical illustrations, and everything stored on your own
> device.

AnatoLab is built by and for bioengineering students. It runs as a **static
site** — live on GitHub Pages, offline-capable, no accounts, no tracking —
and can be **installed as an app** (PWA) or run as a **native desktop app**
(Windows, Linux, macOS). The 3D atlas uses **real human anatomy** (BodyParts3D,
CC BY-SA; the NIH 3D Human Reference Atlas bodies download on demand), while
the 2D diagrams are real medical illustrations (Blausen, Gray 1918, OpenStax,
NIH/NCI, Servier, CRUK — see the repository's `ATTRIBUTION.md`); every icon,
quiz and lab script is generated or authored from scratch in the repository.

> ⚠ **Disclaimer — study use only.** AnatoLab is a teaching aid, not a medical
> device; read the {ref}`disclaimer <numbers:Disclaimer>` and the repository's
> `DISCLAIMER.md` before relying on it.

## The study surfaces at a glance

::::{grid} 1 2 3 3
:gutter: 2

:::{grid-item-card} 🫀 The 3D Atlas
The real-body stage: region cards, the structure tree, whole-entity
highlighting, X-ray and cross-sections, pathology overlays, the living
beating heart — real meshes (BodyParts3D), all eleven systems in one body.
See {doc}`/guide/atlas`.
:::

:::{grid-item-card} 🧭 The Study Hub
The whole-body study home: the live 3D body beside nine study tools —
guided tours, the spaced-repetition study path, circuit tracing, case walks,
the embryology timeline, the kinesiology lab and the structure reading card.
See {doc}`/guide/overview`.
:::

:::{grid-item-card} 🧪 The Physiology Lab
81 interactive labs with live parameter benches, real equations with
working calculators, particle flows, predict-observe-explain scenarios,
narration and printable worksheets. See {doc}`/guide/physiology`.
:::

:::{grid-item-card} 🎓 The Quiz Center
Five modes — 3D identification, a 5,341-question MCQ bank, SM-2
flashcards, histology rounds over real slides, timed mock exams — plus the
paper bridges and a genuine Anki `.apkg` export. See {doc}`/guide/quiz`.
:::

:::{grid-item-card} 🧬 The lessons & plans
📚 Lessons, plans & progress: all 81 lab topics as classroom lessons
(objectives, lecture text, KaTeX formulas, self-check Q&A, takeaways — with
narration and a PDF export), the weakest-first study-plan generator, the
AAMC-style curriculum import with its gap analyzer, and the Progress desk
(mastery by system, the weak-systems radar, the 30-day review forecast and
the PDF mastery report). See {doc}`/guide/lessons`.
:::

:::{grid-item-card} 🩺 The clinical corner
Bedside pearls, the viva console, the walk-the-patient case desk and the
instructor's authoring desk — every miss feeds the same mastery store.
See {doc}`/guide/clinical`.
:::

:::{grid-item-card} 📡 Classroom live
Zero-config multi-device rooms: one class code, a join link or QR, staged
case walkthroughs on a shared clock, the roster and the shared grade
ledger. See {doc}`/guide/classroom`.
:::

::::

## The library in numbers

Everything below is counted from the shipped build (`public/data/stats.json`)
— the same numbers the Study Hub's live stat tiles read:

| what ships | count |
| --- | --- |
| interactive structures (textbook-depth reference cards) | 707 |
| real-mesh anatomical parts (BodyParts3D) | 230 |
| body systems in one whole-body stage | 11 |
| physiology labs | 81 |
| MCQ questions in the bank | 5,341 |
| SM-2 flashcards | 4,401 |
| openly licensed reference figures | 46 |
| interactive medical diagrams | 63 |
| physiology formulas / working calculators | 598 / 349 |
| interface languages | 14 |

```{tip}
The {doc}`content census </reference/numbers>` unpacks every number above
— what is real geometry, what is procedural, and what exists only as a
reference card.
```

## Start by what you want

| you want to… | start at |
| --- | --- |
| study right now, nothing to install | the [live site](https://hossambalaha.github.io/AnatoLab/) — then {doc}`/getting-started` |
| learn the app quickly | {doc}`/getting-started` → the first-five-minutes walk |
| go feature by feature | the {doc}`Feature Guide </guide/overview>`, one page per surface |
| install it (phone, desktop, offline) | {doc}`/guide/offline-desktop` |
| learn the theory, follow a schedule | {doc}`Lessons & the Study Plan </guide/lessons>` — read, then test |
| sculpt the body layer by layer | the fullscreen {doc}`Explorer </guide/explorer>` |
| teach a class with it | {doc}`/guide/classroom` + the instructor desks on {doc}`/guide/clinical` |
| check what's real vs modelled | the {doc}`content census </reference/numbers>` |
| fix something that broke | {doc}`/reference/troubleshooting` |
| contribute | {doc}`/developer/contributing` |

### 🧑‍🔬 Same map, four seats

::::{tab-set}

:::{tab-item} 🧑‍🎓 Cramming an exam
Open {doc}`/getting-started` for the first-five-minutes table, then go
straight to work: Quiz Center → **Flashcards** (SM-2, due-first) or a
timed **mock exam**, Progress → **Next best move** for the single
highest-yield action, and the **Study Plan** generator to lay your weakest
systems over the days you have left.
:::

:::{tab-item} 🧑‍🏫 Teaching a class
{doc}`Classroom live mode </guide/classroom>` runs the room with one class
code (join link or QR plate); the instructor's authoring desk on
{doc}`/guide/clinical` writes your own patient bundles; the curriculum
import maps your syllabus onto the content; the paper bridges print
worksheets, exams and plate packs.
:::

:::{tab-item} 🔭 Exploring out of curiosity
Open the [live site](https://hossambalaha.github.io/AnatoLab/), run the
five-structure **Guided tour** on the Study Hub, then wander — region cards
in the 3D Atlas, the living beating heart, cross-sections, the caliper,
the fullscreen Explorer.
:::

:::{tab-item} 🛠️ Building on it
MIT code, CC BY-SA content: {doc}`/developer/contributing`, the
{doc}`project layout </reference/project>`, and the local run recipes
(dev server, production serve, desktop packaging) in
{doc}`/getting-started`.
:::

::::

## The documentation map

- **Getting Started** — the live site, the local run, the desktop apps, the
  install paths, and the first five minutes inside the app.
- **Feature Guide** — one page per study workflow: the Study Hub tab and its
  study tools, the 3D atlas, the explorer / DICOM / plate packs, the Quiz
  Center, the physiology labs, lessons & study plans & progress, the
  classroom, the clinical corner, appearance & accessibility & languages, and
  the offline / desktop / data story.
- **Reference** — the keyboard shortcuts, the honest content census (what is
  real, what is procedural, what is reference-only), troubleshooting, and the
  project layout for contributors.
- **Developer Guide** — how to contribute content and code.

Everything in the Reference set is honest by design — the census page counts
what actually ships, and the coverage page says plainly which geometry is
real, which is modelled, and which exists only as a reference card.

## Where things run

AnatoLab is a **local-first static site**: open the live GitHub Pages URL in
any modern browser and the whole app is already there — the atlas, quizzes,
labs and lessons all execute in the browser, progress stays in the browser's
own storage, and nothing is ever uploaded. The optional extras:

- **The desktop apps** (Windows, Linux, macOS) wrap the same static site in a
  native window — including the zero-config multi-device classroom rooms the
  static site cannot open by itself. See {doc}`/guide/offline-desktop`.
- **The classroom relay** — the one server-side piece, and it ships *inside*
  the desktop app and the dev server, not as a hosted service. See
  {doc}`/guide/classroom`.

## ❓ Quick questions

```{dropdown} Is anything about me uploaded?
No — no accounts, no analytics, no network telemetry. The only network
traffic is the app's own static assets, the hot-linked openly licensed
figures on their hosts, the optional runtime downloads (the NIH 3D
reference models, the `sql.js` engine behind the Anki export) and — if you
run one — your own classroom relay. Progress, preferences and mastery stay
in your browser's storage; the export / import buttons in **Settings →
Data** are the only way data ever leaves the device, and only as the file
you choose.
```

```{dropdown} Is the 3D anatomy real or modelled?
Both, honestly labelled. 230 real-mesh anatomical parts segmented from
BodyParts3D stream across all eleven systems; the NIH 3D · Human Reference
Atlas bodies download on demand; a few completions (the macro nephron, the
male tract, the female assembly) are procedural, fitted against the real
anchors and flagged as such. The {doc}`content census </reference/numbers>`
lists, structure by structure, what is real, what is modelled and what is
reference-only.
```

```{dropdown} Does it work offline?
The site is a static bundle, and **Settings → Install app** gives the PWA
full offline support on phones and desktops alike. Two things need a
connection: the hot-linked reference figures (they live on their original
hosts) and real multi-device classroom rooms — those need the relay that
ships inside the desktop app or a dev server (see
{doc}`/guide/classroom`).
```

## License & attribution

The app code is **MIT**; the authored content (text, diagrams, generated
assets) is **CC BY-SA 4.0**; the 3D anatomy geometry is derived from
**BodyParts3D 4.0** (© The Database Center for Life Science, CC BY-SA 2.1 JP)
plus NIH 3D / Human Reference Atlas specimens (CC BY 4.0). Full notices,
per-figure credits and library attributions live in the repository's
`ATTRIBUTION.md`, and the citation record in `CITATION.cff`.

```{toctree}
:caption: Start Here
:maxdepth: 2

getting-started.md
guide/overview.md
guide/atlas.md
guide/explorer.md
guide/quiz.md
guide/physiology.md
guide/lessons.md
guide/classroom.md
guide/clinical.md
guide/appearance.md
guide/intellectual-property.md
guide/offline-desktop.md
```

```{toctree}
:caption: Reference
:maxdepth: 2

reference/shortcuts.md
reference/numbers.md
reference/troubleshooting.md
reference/license.md
reference/project.md
```

```{toctree}
:caption: Developer Guide
:maxdepth: 2

developer/contributing.md
```
