# Getting started

## Use it right now — nothing to install

The whole app runs live in the browser at:

> **<https://hossambalaha.github.io/AnatoLab/>**

No server, no account, no install — every feature except multi-device
classroom rooms works straight from that URL. If you don't want to run
anything locally, this is the whole product: bookmark it, sign in never, and
study. (The classroom's real multi-device rooms need the relay that ships
inside the desktop app or a local dev server — see {doc}`/guide/classroom`.)

Everything you do on the site — progress, preferences, mastery, notes — is
stored **only in your own browser** (export and import from Settings → Data
whenever you change machines).

```{warning} Private / incognito windows
Incognito windows may wipe storage on exit — streaks, decks and preferences
can look reset on the next visit, and the age interview re-appears when its
stored answer is gone. Study in a normal window, or export from **Settings
→ Data** before closing the private one and import it back afterwards.
```

## Three ways to run it

::::{tab-set}

:::{tab-item} 🌐 In the browser
**Nothing to install.** Open the live site, study, done — every feature
except real multi-device classroom rooms works straight from the URL. Your
progress lives in that browser's storage; export it from Settings → Data
when you move machines.
:::

:::{tab-item} 📲 Installed as an app
**The PWA.** Settings → Install app (or the browser's own install action)
puts AnatoLab in its own window with offline support and home-screen
shortcuts — still account-free, ~3 MB of storage.
:::

:::{tab-item} 🖥️ The desktop app
**A native window for Windows, Linux and macOS** — and the easiest way to
run the zero-config multi-device classroom rooms. Single-file **portable**
builds and system **installers** ship on the releases page. See
{doc}`/guide/offline-desktop`.
:::

::::

```{tip} Not sure which you need?
The browser tab is the whole product for most people. Move to the PWA when
you want offline study; move to the desktop app when you run classroom
rooms or prefer a native window.
```

## The first five minutes

The whole first visit as one table:

| # | do this | where |
| --- | --- | --- |
| 1 | Answer the one-time age interview | the full-screen gate before the app opens |
| 2 | Meet the live 3D body | the **Study Hub** tab — drag to orbit, scroll to zoom, click any organ |
| 3 | Open a system in real 3D | the **3D Atlas** tab — region cards + the system pill bar |
| 4 | Test yourself | **Quiz Center** (five modes) or **Physiology Lab** (live parameters) |
| 5 | Search everything | `Ctrl/⌘ + K` from any page — `?` for the keyboard cheatsheet |

The same five stops, with the details:

1. **The age gate.** AnatoLab asks for your age once before entering. Two
   thresholds are enforced: **access (13+)** — the minimum age to use the app
   at all — and **content (18+)** — below it the age-sensitive regions (the
   reproductive system, the breast/mammary region and their labs) are hidden
   from every 3D and 2D view automatically. The age can be re-asked any time
   from Settings → General → Age confirmation.
2. **The Study Hub tab** is the whole-body study hub: the live 3D body
   (drag to orbit, scroll to zoom, click any organ — with floating view
   controls for labels, X-ray, auto-rotate and the living atlas), the study
   tools beside it, the clickable depth ladder, the content census and
   quick jumps into every system. See {doc}`/guide/overview`.
3. **Pick a system** — the 3D Atlas tab opens the whole body beside a row of
   region cards; every system's real meshes stream per system over the stage.
   See {doc}`/guide/atlas`.
4. **Test yourself** — the Quiz Center's five modes, or a physiology lab with
   live parameters and graphs. See {doc}`/guide/quiz` and
   {doc}`/guide/physiology`.
5. **Press `Ctrl/⌘ + K`** from anywhere to search every structure and jump
   anywhere; `?` shows the keyboard cheatsheet.

```{tip}
New to anatomy study tools generally? The Study Hub tab's **Guided tour**
(five structures, narrated) is the gentlest entry point — and the in-app
**Docs tab** carries a complete searchable guide inside the app itself,
including three concrete study-workflow recipes (a daily 20-minute loop,
exam prep, and running a classroom session).
```

## What to open for which goal

| your goal | open |
| --- | --- |
| See the whole body and explore freely | **3D Atlas** — the whole-body stage, region cards, the tree |
| A guided first contact | **Study Hub** → the Guided tour (five structures, narrated) |
| Daily spaced-repetition study | **Study Hub** → the Study path, or Quiz Center → Flashcards |
| Practice for an exam | Quiz Center → **Exams** (timed mock finals) or the Quiz Studio |
| Understand a mechanism | **Physiology Lab** — pick the system, move the sliders |
| Test against clinical cases | **Clinical** → Walk the patient (and the pearls + viva) |
| Follow a schedule | **Study Plan** — generate dated sessions, weakest-first |
| Check your standing | **Progress** — mastery by system, the radar, the forecast |

## The main navigation

The top bar's primary tabs are, in order: **Overview · 3D Atlas · Explorer ·
Quiz Center · Physiology Lab · Clinical · Lessons · Study Plan · Classroom ·
Progress · Docs**. **About AnatoLab** is pinned inside the More dropdown at
every width. Search (Ctrl/⌘+K), bookmarks, theme, accessibility and settings
live on the right; the full route map (including `/plates`, `/dicom`,
`/curriculum`, `/physiology/editor`) lives in the in-app Docs tab, and the
search palette's **Go to** group lists every route by name, so no feature
hides.

Two shell-wide contracts: **notifications ride the bottom-right corner**
(never the top-center title band), and **every cross-feature jump opens in a
new browser tab** (the shared `LinkNewTab` idiom) — the page you were holding
stays exactly where it was; in-page wayfinding (breadcrumbs, hub back-links)
still replaces, as it should.

**About AnatoLab** (pinned inside the More dropdown, route `/about`) carries the
sources & methodology story on three deep-linkable tabs — **About**
(`/about?tab=about`), **Sources & attribution** (`/about?tab=sources`) and
**Disclaimer** (`/about?tab=disclaimer`): the attribution cards for every
openly licensed asset (BodyParts3D, the NIH 3D / Human Reference Atlas
bodies, Gray 1918, Blausen, OpenStax, NIH/NCI, Servier, CRUK — each with its
license badge and source link), the author's page, the repository link, the
support (Buy Me A Coffee) line and the full numbered disclaimer.

## Run it locally

For development, contributing, or serving on your own machine:

```bash
git clone https://github.com/HossamBalaha/AnatoLab.git
cd AnatoLab
npm install     # or bun install
npm run dev     # serves on http://localhost:3000
```

Production build + local serve (run the site exactly as it is published):

```bash
npm install && npm run build && npm start
# → builds dist/, then serves it at http://localhost:3000/
```

Three local run shapes, pick yours:

::::{tab-set}

:::{tab-item} 🧑‍💻 Hot-reload development
`npm run dev` — the Vite dev server on **http://localhost:3000**, hot
reloading every edit as you save it, with the classroom relay already
mounted at `/classroom-relay` on the same origin.
:::

:::{tab-item} 📦 Serve exactly what ships
`npm run build && npm start` — builds `dist/`, then serves that exact
production bundle on port 3000. The closest you can get to the published
site on your own machine (the relay rides the preview server too).
:::

:::{tab-item} 📡 Just the classroom relay
`node tools/classroom-relay.mjs` — the zero-dependency WebSocket relay
alone (`--port`, `--token`), for real multi-device classroom rooms when
you serve the static site some other way.
:::

::::

| script | what it does |
| --- | --- |
| `npm run dev` | dev server on port 3000 (carries the classroom relay) |
| `npm run build` | production build → `dist/` |
| `npm start` / `npm run preview` | serve the built `dist/` on port 3000 — run `build` first |
| `npm test` | vitest unit + content-contract tests |
| `npm run lint` / `npm run typecheck` | eslint / tsc |
| `npm run validate:content` | validate all content JSON against the contracts |
| `npm run desktop:dev` | the desktop window on the dev server (hot reloads) |
| `npm run desktop:build` | package the native desktop apps → `dist-desktop/` |
| `npm run desktop:serve` | build + serve + open the browser (any platform) |
| `node tools/classroom-relay.mjs` | the zero-dependency WebSocket relay for real multi-device classroom rooms (`--port`, `--token`) |

## Install as an app

- **Phone / tablet / any browser (PWA).** Open the site in Chrome/Edge/Safari
  and use **Settings → Install app** (or the browser's own install /
  "Add to Home Screen" action). It then runs in its own window, works offline,
  and behaves like a native app — no store, no account, ~3 MB of storage.
  The installed app's long-press menu carries shortcuts (3D Atlas ·
  Physiology Lab · Quiz Center · Flashcards due).
- **Native desktop app.** Single-file portable executables and system
  installers for **Windows, Linux and macOS** are published on the
  [GitHub releases page](https://github.com/HossamBalaha/AnatoLab/releases)
  — `AnatoLab-<version>-win-x64-Setup.exe` / `AnatoLab-<version>-win-x64-Portable.exe`
  on Windows, `AnatoLab-<version>-linux-x64-Setup.deb` /
  `AnatoLab-<version>-linux-x64-Portable.AppImage` on Linux,
  `AnatoLab-<version>-mac-<arch>-Setup.dmg` / `AnatoLab-<version>-mac-<arch>-Portable.zip`
  on macOS (the current release is **v{{ version }}**). Every release ships
  SHA-256 checksums; a newer installer upgrades in place, and a newer
  portable just replaces the old file. See {doc}`the downloads hub
  </reference/downloads>` for the per-OS install steps and the
  verification walkthrough, and {doc}`/guide/offline-desktop`
  for the offline story.

## ❓ First-visit FAQ

```{dropdown} Where is my progress stored?
In your browser's own storage — mastery, SM-2 deck state, streaks,
bookmarks, the notebook, authored labs and cases, rosters, preferences:
all device-local. There are no accounts and no server-side copy. When you
change machines, **Settings → Data** exports (and re-imports) everything
as files you control.
```

```{dropdown} Why does it ask for my age?
Two thresholds are enforced once, on the device: **access (13+)** — the
minimum age to use the app at all — and **content (18+)** — below it the
age-sensitive regions (the reproductive system, the breast/mammary region
and their labs) are hidden from every 3D and 2D view automatically. You can
re-ask it any time from **Settings → General → Age confirmation**.
```

```{dropdown} Can I study without internet?
Yes — install the PWA (**Settings → Install app**, ~3 MB) and the whole
app runs offline on your machine. Two things still want a connection: the
hot-linked reference figures (they live on their original hosts) and the
optional NIH 3D reference bodies, which download once per browser and then
cache.
```

```{dropdown} What if the 3D view doesn't work?
Browsers **without WebGL** are still supported — the 3D atlas and the 3D-ID
quiz degrade to the 2D diagrams / MCQ modes automatically. Browsers too
old for the platform itself get a friendly "please update" screen instead
of a blank page, before the app boots. See
{doc}`/reference/troubleshooting` for the WebGL recovery path.
```

## Browser support

AnatoLab targets **all modern browsers** (Chrome/Edge 80+, Firefox 74+,
Safari 13.1+ — anything from ~2020). On this stack you get 3D, voice,
installability and offline mode. Browsers that are too old to provide the
required platform features are detected **before the app boots** and shown a
friendly "browser not supported — please update" screen instead of a blank
page. JavaScript disabled shows a noscript explanation. Browsers **without
WebGL** are still supported: the 3D atlas and 3D-ID quiz degrade to the 2D
diagrams / MCQ modes automatically. See {doc}`/reference/troubleshooting` for
the WebGL recovery path.
