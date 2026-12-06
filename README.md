<div align="center">

<img src="./public/android-chrome-192x192.png" alt="AnatoLab logo" width="112" height="112" />

# AnatoLab — 3D Anatomy & Physiology Lab

### The browser & desktop study environment for anatomy & physiology — real-body 3D, 81 live labs, five quiz modes, and a classroom — everything on your own machine.

<p align="center">
  <a href="https://hossambalaha.github.io/AnatoLab/"><img alt="Live site" src="https://img.shields.io/badge/live_site-hossambalaha.github.io%2FAnatoLab-0f6cbd?logo=github"></a>
  <a href="https://github.com/HossamBalaha/AnatoLab/releases"><img alt="Desktop apps" src="https://img.shields.io/badge/desktop-Windows%20%C2%B7%20Linux%20%C2%B7%20macOS-9FEAF9?logo=electron&logoColor=white"></a>
  <a href="https://anatolab.readthedocs.io/"><img alt="Docs on ReadTheDocs" src="https://img.shields.io/badge/docs-ReadTheDocs-8ca1af?logo=readthedocs"></a>
  <a href="https://github.com/HossamBalaha/AnatoLab/blob/main/LICENSE"><img alt="Code: MIT" src="https://img.shields.io/badge/code-MIT-3178c6"></a>
  <a href="https://github.com/HossamBalaha/AnatoLab/blob/main/ATTRIBUTION.md"><img alt="Content: CC BY-SA" src="https://img.shields.io/badge/content-CC_BY--SA_4.0-orange"></a>
  <a href="https://hossambalaha.github.io/AnatoLab/"><img alt="PWA installable" src="https://img.shields.io/badge/PWA-installable-4671ea?logo=pwa"></a>
  <a href="#-whats-inside"><img alt="Structures" src="https://img.shields.io/badge/structures-707-8b5cf6"></a>
  <a href="#-whats-inside"><img alt="Labs" src="https://img.shields.io/badge/physiology_labs-81-2eab33"></a>
  <a href="#-whats-inside"><img alt="Quiz questions" src="https://img.shields.io/badge/quiz_questions-5%2C341-f59e0b"></a>
  <a href="#-whats-inside"><img alt="Languages" src="https://img.shields.io/badge/languages-14-14b8a6"></a>
  <a href="https://www.buymeacoffee.com/hossammbalaha"><img alt="Buy Me A Coffee" src="https://img.shields.io/badge/Buy_Me_A_Coffee-hossammbalaha-FFDD00?logo=buy-me-a-coffee&logoColor=black"></a>
</p>

</div>

---

## 🫀 Use it right now — nothing to install

> **Open <https://hossambalaha.github.io/AnatoLab/> and study.** The whole app
> runs in the browser — the 3D atlas, the quizzes, the labs, the lessons — no
> server to run, no account to create, no tracking. Everything you do stays in
> your own browser's storage.

That URL is the whole product for most people. The only things it cannot do
alone are the **real multi-device classroom rooms** (they need the relay that
ships inside the desktop app or a local dev server) and, of course, working
offline before your first visit caches the content. For those, install the
PWA, run the desktop app, or clone the repo — see
[Install as a desktop or phone app](#-install-as-a-desktop-or-phone-app).

## 📦 What's inside

- **A real-body 3D atlas** — 230 real-mesh anatomical parts (BodyParts3D,
  CC BY-SA) streamed per system over the whole-body stage — plus the NIH 3D
  Human Reference Atlas bodies downloaded on demand — with region cards, a
  collapsible structure tree, whole-entity highlighting with part-of
  families, X-ray and cut views, pathology overlays, a beating-heart pulse
  wave, and male / female / both full-body models.
- **707 textbook-depth structure cards** — every structure has a summary, a
  function paragraph, a key-facts tier, a deep dive grouped into named
  sections (Anatomy / Blood supply / Innervation / Histology / Development),
  clinical pearls formatted as mini-cases, and etymology for every Latin
  name.
- **The study tools** — guided tours, a spaced-repetition study path, a
  vessel-circuit tracer, an embryology timeline, a kinesiology lab, clinical
  case walks and the structure reading card, all running beside the live 3D
  body on the Study Hub tab.
- **Five quiz modes** — 3D identification on the live model, a 5,341-question
  MCQ bank (4,097 across the eleven systems + 1,244 General & Applied
  Science) with teaching explanations, SM-2 spaced-repetition flashcards,
  microanatomy rounds over a real histology slide library, and timed mock
  exams — plus printable worksheets, a quiz studio, and a real Anki
  `.apkg` export/import.
- **81 interactive physiology labs** — live parameter benches, graphs with
  pin-a-baseline ghosts, KaTeX equations with working calculators (598
  explained formulas, 349 live), predict-observe-explain scenarios, auto
  voice-over narration, an exportable lab notebook and per-lab worksheet
  generators.
- **Classroom live mode** — zero-config multi-device rooms (a class code, a
  same-origin relay, join links and QR), staged case walkthroughs, a typed
  class roster and a grade ledger.
- **Lessons, study plans & progress** — narrated lessons with word-roots, the
  options-driven plan generator, curriculum gap analysis, streaks and a
  GitHub-style activity calendar, all stored locally on your device.
- **The explorer, DICOM viewer & plate packs** — a fullscreen 3D studio with
  per-node visibility scopes, a DICOM slice viewer with window/level
  presets on a bundled phantom scan (MPR, pins, multi-frame), and printable
  per-system figure packs.
- **A 14-language interface** — English, العربية, Español, Français, Deutsch,
  Português, Italiano, Русский, 中文, 日本語, 한국어, Türkçe, हिन्दी and اردو —
  fully translated UI and content dictionaries (3,287 strings each), with
  read-aloud in every language and full RTL mirroring for the two
  right-to-left scripts.
- **Clinical corner** — bedside pearls, a viva console and the
  walk-the-patient case desk, plus the instructor case-authoring desk.
- **Everywhere-friendly** — installable PWA, offline system packs, WebXR on
  capable headsets, native desktop apps (Windows / Linux / macOS), and
  per-structure crawlable SEO pages for the web.
- **Accessibility built in** — font-size scaling, dyslexia-friendly font,
  reduce-motion, colour-blind-safe (deuteranopia) 3D + diagram palette,
  large focus rings, selectable reading voice + speed, keyboard-operable 3D
  viewer.
- **Fast on any machine** — routes are code-split, the 3D viewer renders on
  demand (an idle page costs no GPU), content is lazy-loaded per system,
  and the whole entry bundle is a few hundred KB gzipped.
- **Browser-safe & honest on small screens** — a legacy-browser gate shows a
  friendly "please upgrade" screen, WebGL-less browsers get automatic 2D
  fallbacks, and phones/tablets are fully supported with a polite one-time
  note that the 3D atlas and lab benches are at their best on a desktop.

> Dark mode ("night lab") and light mode ("paper lab") are both first-class —
> and so are twenty-three other moods (the house default is **Clinical**).

**Author:** Hossam Magdy Balaha — <https://hossambalaha.github.io/>

> ⚠ **Disclaimer — study use only.** AnatoLab is a teaching aid, not a
> medical device; read [DISCLAIMER.md](DISCLAIMER.md) before relying on it.

---

## 📚 The documentation

The complete documentation is published on ReadTheDocs — built with Sphinx
and the Furo theme, **light mode styled as the app's own Clinical palette**
([`docs/`](./docs/) in this repo; build locally with
`pip install -r docs/requirements.txt && sphinx-build docs docs/_build/html`):

| Doc | Scope |
| --- | --- |
| [Getting started](https://anatolab.readthedocs.io/en/latest/getting-started/) | The live site, the local run, the desktop apps, the first five minutes |
| [Feature guide](https://anatolab.readthedocs.io/en/latest/guide/overview/) | One page per workflow: the Study Hub tab & study tools, the 3D atlas, explorer · DICOM · plates, quizzes, physiology labs, lessons & plans & progress, classroom, clinical, appearance & accessibility & languages, ideas & licenses & IP, offline & desktop & data |
| [Keyboard shortcuts](https://anatolab.readthedocs.io/en/latest/reference/shortcuts/) | Every key binding |
| [The honest census](https://anatolab.readthedocs.io/en/latest/reference/numbers/) | Every count, checked against the shipped data — what is real, what is modelled, what is reference-only |
| [Troubleshooting](https://anatolab.readthedocs.io/en/latest/reference/troubleshooting/) | WebGL, browsers, voice, offline |
| [License, ideas & authorship](https://anatolab.readthedocs.io/en/latest/reference/license/) | What the licenses grant, what authorship keeps, how to cite |
| [Project & contributing](https://anatolab.readthedocs.io/en/latest/reference/project/) | The repository layout, the content contracts, performance notes, how to contribute |

The root of the repo holds `README.md` (this orientation), `CHANGELOG.md`
(the release log), `CONTRIBUTING.md`, `DISCLAIMER.md`, `LICENSE`,
`ATTRIBUTION.md` (every figure, mesh and library credit) and `CITATION.cff`.

## 🚀 Run it locally

```bash
git clone https://github.com/HossamBalaha/AnatoLab.git
cd AnatoLab
npm install        # or bun install
npm run dev        # → http://localhost:3000
```

Production build + local serve (exactly what the published site runs):

```bash
npm install && npm run build && npm start
```

The dev/preview servers (and the desktop app) carry the classroom relay at
`/classroom-relay` automatically, so real multi-device rooms work out of the
box. The site deploys to GitHub Pages automatically on every push to `main`
(the quality-gated workflow in `.github/workflows/deploy.yml` — typecheck,
lint, content contracts, i18n audit and the full test suite run before
anything reaches the public URL).

## 🖥️ Install as a desktop or phone app

- **Phone / tablet / any browser (PWA)** — open the site, then
  **Settings → Install app** (or the browser's own install action). Own
  window, works offline, no store, no account, ~3 MB.
- **Native desktop app (Electron)** — portable executables and system
  installers on the [releases page](https://github.com/HossamBalaha/AnatoLab/releases),
  each named `AnatoLab-<version>-<platform>-<arch>-Setup/Portable` (the
  first public release is `v0.1.0`): **Windows**
  `AnatoLab-0.1.0-win-x64-Setup.exe` / `AnatoLab-0.1.0-win-x64-Portable.exe` ·
  **Linux** `AnatoLab-0.1.0-linux-x64-Setup.deb` /
  `AnatoLab-0.1.0-linux-x64-Portable.AppImage` · **macOS**
  `AnatoLab-0.1.0-mac-<arch>-Setup.dmg` / `AnatoLab-0.1.0-mac-<arch>-Portable.zip`.
  A newer installer upgrades in place (your progress, settings and content
  live under your user profile and are preserved); a newer portable just
  replaces the old file. Every release ships `checksums-<platform>.txt`
  (SHA-256), and the binaries are not code-signed, so first launch shows
  the OS's standard "unknown source" prompt — expected, and
  [covered in the docs](https://anatolab.readthedocs.io/en/latest/guide/offline-desktop/)
  with the verification and bypass walkthrough.
- **Build them yourself** — `npm run desktop:build` (Electron +
  electron-builder, config in `electron-builder.yml`) or
  `npm run desktop:dev` (native window on the dev server, hot reloads) or
  `npm run desktop:serve` (build + serve + browser — any platform).

## ☕ Support the project

AnatoLab is free, open source, and built on openly licensed anatomy. If it
helps you study or teach, you can support its author with a coffee — scan
the QR code or open the link:

<p align="center">
  <a href="https://www.buymeacoffee.com/hossammbalaha">
    <img src="./public/assets/brand/coffee-qr.png" alt="Buy Me a Coffee QR code — buymeacoffee.com/hossammbalaha" width="180" height="180" />
  </a>
</p>

- <https://www.buymeacoffee.com/hossammbalaha>

The repository's **Sponsor** button (GitHub reads `.github/FUNDING.yml`)
points to the same page. Contributions — code, content, translations and
issue reports — are just as welcome; see
[CONTRIBUTING.md](CONTRIBUTING.md) and the
[developer guide](https://anatolab.readthedocs.io/en/latest/developer/contributing/).

## 📄 License & attribution

- **Code**: MIT — see `LICENSE` (© Hossam Magdy Balaha)
- **Authored content** (text, diagrams, generated assets): **CC BY-SA 4.0**
- **3D anatomy geometry**: derived from BodyParts3D 4.0 (© The Database Center
  for Life Science — CC BY-SA 2.1 JP) with NIH 3D / Human Reference Atlas
  specimens (CC BY 4.0) — keep the credit when you remix; the full notice,
  per-figure credits (46 openly licensed illustrations) and library
  attributions live in `ATTRIBUTION.md`, and the citation record in
  `CITATION.cff`.

**Citing AnatoLab in academic work?** Use `CITATION.cff` (GitHub renders it
as a "Cite this repository" button) or the BibTeX entry it carries.

## 🛡️ The ideas & the authorship

To be precise and honest about authorship: the author of AnatoLab did
**not** write the teaching content — the 3D anatomy is BodyParts3D and
NIH 3D geometry, the illustrations are openly licensed medical art, the
reference knowledge is paraphrased with full credits in
`ATTRIBUTION.md`. What the author made is **the idea of the thing**: the
concept of this integrated study environment, the architecture, and the
merge design — the judgment of how each piece works together and what
belongs where, from the depth ladder to the curriculum interlocking the
atlas, quizzes, labs, lessons and classroom into one whole. That design
is authored intellectual work, and authorship travels with it.

The code is open (MIT) and the content is open (CC BY-SA) — but the
**ideas are authored work**. The full statement — what the author made
versus what was openly licensed, what the licenses grant, what
authorship keeps, how to cite — lives in the
[Ideas & intellectual property notice](IP_NOTICE.md) (`IP_NOTICE.md`),
the [Ideas & authorship notice](LICENSE#ideas--authorship-notice) in
`LICENSE`, and the
[ideas & licenses page](https://anatolab.readthedocs.io/en/latest/guide/intellectual-property/)
in the docs. In short: everything here is disclosed as prior art so it
can never be patented out from under the project; build on the ideas
with credit; the name **AnatoLab**, the easel-and-heart mark and the
visual identity stay with this project, and forks ship under their own
name.

In one line: **take the code freely, take the content openly — and carry
the ideas forward with the author's name on them.**
