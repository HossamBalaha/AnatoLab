# Offline, the desktop apps & your data

AnatoLab runs on your machine: as a **local-first static site** in any
browser, as an **installable app** (PWA) on phones and desktops, and as a
**native desktop app** (Windows · Linux · macOS) that wraps the exact same
build — progress, preferences and mastery all staying on the device.

::::{tab-set}

:::{tab-item} 🧑‍🎓 Cramming an exam
Install the PWA once (**Settings → Install app**) and the whole library
keeps working on the bus, in the library basement, on a plane — the
**offline system packs** (below) pre-download each system's meshes,
anatomy and quiz bank.
:::

:::{tab-item} 🧑‍🏫 Teaching a class
Real multi-device classroom rooms need the relay, and the easiest relay is
inside the **desktop app** — zero config, one class code, every student
device joins through the same origin. See {doc}`/guide/classroom`.
:::

:::{tab-item} 🔭 Exploring
Everything except the hot-linked reference figures and multi-device rooms
runs with the network off. Download the desktop portable if you want the
anatomy one double-click away, no browser at all.
:::

:::{tab-item} 🛠️ Building on it
The desktop apps are just `vite build` + electron-builder — the
build-your-own table below covers every command, and
{doc}`the contributing guide </developer/contributing>` the rest of the
repo.
:::

::::

## 📡 Offline & the PWA

AnatoLab is a full **installable web app** (PWA): open it in
Chrome/Edge/Safari and use **Settings → Install app** (or the browser's own
install / "Add to Home Screen" action). It then runs in its own window,
works offline, and behaves like a native app — no store, no account, ~3 MB
of storage. The installed app's long-press menu carries shortcuts (3D
Atlas · Physiology Lab · Quiz Center · Flashcards due).

The service worker caches the app shell and the visited content
(off-line system packs load lazily per system), so everything you have
opened keeps working with no network — the production build and the
published site register it; a dev server does not need it.

What gets cached, and how:

| what it caches | the strategy |
| --- | --- |
| hashed bundles (`assets/*`) | **cache-first** — filenames change with content, so a hit is always fresh |
| content files (data, diagrams, figures, models) | **stale-while-revalidate** — served instantly from cache, refreshed in the background, so deploys reach returning visitors on their next visit |
| navigations & runtime fetches | **network-first**, falling back to the cached page — never a stale shell |

The caches themselves are **version-stamped** — `anatolab-static-v<release>`
and `anatolab-pages-v<release>`, with the release read from the shipped
build — so a worker from a new release never serves the previous release's
cached shell: the activate pass sweeps every cache the new release does not
own, on day one of the update.

```{note}
**Updates never surprise-reload you.** The first install activates
immediately (nothing is running under it yet); every later update holds
in "waiting" until the page accepts the update prompt — you can't be
reloaded mid-quiz. The service worker also guards the opt-in plate cache
and the NIH 3D model cache from ever being swept by a version cleanup.
```

The worker also carries one background job: the **classroom outbox
flush**. Answers queued while a room's link was down (picks, ledger
rows, laser/pin broadcasts) replay to the relay the moment
connectivity returns — the browser's Background Sync fires the tag even
if the app was closed when the network came back. Delivery is honest
and bounded: a failed attempt retries on the 15 s → 1 min → 5 min →
30 min → 2 h ladder, rows that keep failing land on a dead-letter list
(nothing is silently dropped), and once a row has failed three times
the Settings → Data tab raises the visible warning with the **Retry
now** button. The queue's full contract is tabulated on
{doc}`the classroom tools page </guide/classroom-tools>`.

The installed app's long-press / right-click shortcuts:

| shortcut | opens |
| --- | --- |
| **3D Atlas** | the whole-body atlas |
| **Physiology Lab** | the labs hub |
| **Quiz Center** | the quiz hub |
| **Flashcards due** | the Quiz Center, straight to the spaced-repetition deck |

### 📦 Offline system packs

The per-system offline extension: an explicit opt-in sweep that pre-caches
a system's own heavy content — the real-mesh GLB, the anatomy bundle and
the quiz bank — so a downloaded system's study pages keep working with no
network at all.

| what | the detail |
| --- | --- |
| one system pack | 3 files — `models/<system>.glb` + the anatomy bundle + the quiz bank |
| the full sweep | all 11 systems = 33 files, fetched four at a time |
| already-cached files | count as done without a request |
| failures | counted and listed per file — a partial pack still works, and re-running covers the rest |
| clearing it | **Settings → Data** drops the whole pack cache |

```{tip}
Studying one system at a time? Download just that system's pack — three
files is seconds, not the whole 33-file sweep.
```

## 🖥️ The desktop apps

The same static site, wrapped in a native window — including the
zero-config classroom relay, which ships *inside* the desktop app and is
the easiest way to run real multi-device classroom rooms (see
{doc}`/guide/classroom`).

```{admonition} The full-screen splash
:class: tip
Launching the desktop app opens a **frameless full-screen splash** — the
rounded brand tile and wordmark on the app's clinical paper — while the
local origin and the page itself get ready. The logo animates in over a
quarter second (off entirely under your OS *reduce motion* setting), and
when the app window is ready to show, the splash crossfades out over it:
the reveal reads as one continuous motion, never a hard cut. The splash
never blocks startup — if the brand asset is unavailable, the app simply
opens without it.
```

- **Downloads** — single-file portable executables and system installers
  for **Windows, Linux and macOS** on the
  [GitHub releases page](https://github.com/HossamBalaha/AnatoLab/releases).
  Every artifact name carries the release version —
  `AnatoLab-<version>-<platform>-<arch>-Setup` /
  `AnatoLab-<version>-<platform>-<arch>-Portable` — with the per-OS
  install steps, the checksum verification, the icon-phase explanation
  and the upgrade story canonical on {doc}`the downloads hub
  </reference/downloads>`:

  | platform | installer | portable |
  | --- | --- | --- |
  | Windows | `…-win-x64-Setup.exe` (NSIS) | `…-win-x64-Portable.exe` |
  | Linux | `…-linux-x64-Setup.deb` | `…-linux-x64-Portable.AppImage` |
  | macOS | `…-mac-<arch>-Setup.dmg` | `…-mac-<arch>-Portable.zip` (Apple Silicon and Intel) |

  A newer installer upgrades in place (your progress, settings and
  content live under your user profile, not the install directory, and
  are preserved); a newer portable just replaces the old single file.

### 🚀 The launch flow (splash → boot → shell)

What happens between the double-click and the app window — every step
covered by the splash, every failure guarded so startup never depends on
the decoration:

| stage | what happens |
| --- | --- |
| **1 · App ready** | the Electron process is ready; the splash window opens FIRST, so it covers the whole startup — server boot and page load |
| **2 · Splash** | a frameless full-screen window over the primary display: the clinical paper, the rounded brand tile + wordmark animating in (~280 ms fade + gentle scale; off entirely under your OS *reduce motion*) — the brand image resolves from the packaged build or the repo, and a missing asset aborts the splash silently |
| **3 · Local origin** | the plain-Node local origin boots on a free localhost port: the built static site from `dist/`, plus the zero-config classroom relay riding the same origin |
| **4 · Shell** | the main window (1360 × 900, the clinical-paper background so there is no white flash, menu bar auto-hidden) loads `http://127.0.0.1:<port>/` |
| **5 · Reveal** | the main window shows FIRST, then the splash crossfades out over ~300 ms and destroys itself — one continuous reveal, never a frame of bare desktop |

```{note}
**One window at a time** — a second launch of the app just focuses the
first window. External links (PDF handouts, sources) open in your real
browser, never a bare window inside the app. Startup hiccups land in the
`AnatoLabDebugLog.log` under your user-data folder, and on Linux an
elevated (`sudo`) launch applies its no-sandbox switches automatically and
explains the trade-off in a plain-language dialog. The remembered-window
contract, the multi-monitor detach, the port walk and the deep links are
tabulated on {doc}`the desktop app page </guide/desktop-app>`.
```

### 🔨 Build them yourself

| command | what it does |
| --- | --- |
| `npm run desktop:dev` | the Vite dev server + the native window on top of it — hot reloads inside the window |
| `npm run desktop:build` | `vite build` + **electron-builder** — portable + installer packages for your platform into `dist-desktop/` |
| `npm run desktop:serve` | the no-native-toolchain path: build + serve + open the browser |
| `npm run build && npm start` | the plain static build and its preview server — the site exactly as published, no native window |

- **Verify your download** — every release ships
  `checksums-<platform>.txt` with the SHA-256 hash of each artifact
  exactly as CI produced it:

  ```text
  Get-FileHash .\AnatoLab-<version>-win-x64-Setup.exe     # Windows (PowerShell)
  shasum -a 256 AnatoLab-<version>-mac-arm64-Setup.dmg     # macOS
  sha256sum AnatoLab-<version>-linux-x64-Portable.AppImage # Linux
  ```

  Compare the output to the matching line in the checksums file — a match
  proves your copy is bit-identical to the CI build. The full
  end-to-end walkthrough, the per-OS install steps and the icon-phase
  explanation live on {doc}`the downloads hub </reference/downloads>`.

## 🗄️ Where your data lives

**Local-first, everywhere.** Progress, mastery, flashcard schedules,
bookmarks, preferences, notes, authored labs and cases, the classroom grade
ledger — all stored in your own browser (localStorage / the Origin Private
File System). Nothing is uploaded, ever: there is no account, no analytics,
no telemetry. The classroom relay carries only live room traffic between
the devices you yourself connect.

| what | where it lives |
| --- | --- |
| Progress, mastery, SM-2 schedules | your browser's local storage (site) or your user profile (desktop app) |
| Preferences, themes, settings | the same local store — export / import from Settings → Data |
| Notes, authored labs & cases | the same local store, shareable as JSON |
| The classroom grade ledger | the Origin Private File System, cross-tab synced |
| The desktop debug log | `AnatoLabDebugLog.log` under your OS user-data folder (e.g. `%APPDATA%/AnatoLab` on Windows, `~/Library/Application Support/AnatoLab` on macOS, `~/.config/AnatoLab` on Linux) — startup diagnostics only |

- **Export / import** — Settings → Data exports everything as one file
  (progress, preferences, decks, notes) and imports it on another machine;
  the storage indicator shows the quota and your last backup date.
- **Erase everything** — Settings → Data → Reset all (a two-step confirm).
- **Print / PDF** — every study surface carries its own paper path
  (worksheets, plate packs, the mastery report, the exam papers — see the
  per-feature guide pages).

```{tip}
Before a big change of device, browser or OS: **Settings → Data → Export**
first. The export is one file — progress, preferences, decks, notes — and
the storage indicator remembers your last backup date so "did I export
before the reinstall?" never has to be a guess.
```

## ❓ Offline & desktop questions

```{dropdown} Does the desktop app need the internet?
No. The packaged app serves the same static build from its own embedded
local origin on your machine — the splash, the app, the atlas, the labs all
run offline. Only the hot-linked reference figures and real multi-device
classroom rooms (on other devices) involve the network at all.
```

```{dropdown} Can I run two copies of the desktop app side by side?
No — one window at a time is deliberate: a second launch focuses the
existing window instead of spawning a second instance. If you need a
second classroom room, run it in a browser tab as well.
```

```{dropdown} What is AnatoLabDebugLog.log, and is it uploaded anywhere?
It's the startup diagnostics file — timestamped, append-only, and local to
your user-data folder (e.g. `%APPDATA%/AnatoLab` on Windows). Nothing is
ever uploaded; it exists because a packaged app's stdout goes nowhere, so
startup problems need somewhere visible to land.
```

```{dropdown} Why is there no auto-update prompt?
The binaries are not code-signed, so a silent auto-updater would train
exactly the wrong reflex. Updates are a new download from the releases
page — the checksums prove each one, and an installer upgrades in place
while your data stays under your user profile.
```

(numbers:Disclaimer)=
## Disclaimer

AnatoLab is an educational study aid, **not a medical device or clinical
reference**. Anatomy is simplified (real BodyParts3D geometry plus
procedural supplements), and much of the authored content was drafted with
AI assistance and curated by humans — errors can remain. Read the full
terms in the repository's `DISCLAIMER.md` before relying on it.
