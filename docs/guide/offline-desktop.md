# Offline, the desktop apps & your data

## Offline & the PWA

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

## The desktop apps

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
  [GitHub releases page](https://github.com/HossamBalaha/AnatoLab/releases):

  Every artifact name carries the release version —
  `AnatoLab-<version>-<platform>-<arch>-Setup` / `AnatoLab-<version>-<platform>-<arch>-Portable`
  (the first public release is **v0.1.0**):

  | platform | installer | portable |
  | --- | --- | --- |
  | Windows | `AnatoLab-0.1.0-win-x64-Setup.exe` | `AnatoLab-0.1.0-win-x64-Portable.exe` |
  | Linux | `AnatoLab-0.1.0-linux-x64-Setup.deb` | `AnatoLab-0.1.0-linux-x64-Portable.AppImage` |
  | macOS | `AnatoLab-0.1.0-mac-<arch>-Setup.dmg` | `AnatoLab-0.1.0-mac-<arch>-Portable.zip` (both Apple Silicon and Intel) |

  A newer installer upgrades in place (your progress, settings and
  content live under your user profile, not the install directory, and are
  preserved); a newer portable just replaces the old single file.

- **Build them yourself** — `npm run desktop:build` packages the production
  build with **Electron & electron-builder** into `dist-desktop/` for your
  platform; `npm run desktop:dev` runs the native window on the dev server
  (hot reloads); `npm run desktop:serve` is the no-native-toolchain path
  (build + serve + open the browser).

- **Verify your download** — every release ships
  `checksums-<platform>.txt` with the SHA-256 hash of each artifact
  exactly as CI produced it:

  ```text
  Get-FileHash .\AnatoLab-0.1.0-win-x64-Setup.exe     # Windows (PowerShell)
  shasum -a 256 AnatoLab-0.1.0-mac-arm64-Setup.dmg     # macOS
  sha256sum AnatoLab-0.1.0-linux-x64-Portable.AppImage # Linux
  ```

  Compare the output to the matching line in the checksums file — a match
  proves your copy is bit-identical to the CI build.

  ```{admonition} The "unknown source" prompt is expected
  The desktop binaries are built by GitHub Actions but are **not
  code-signed** (no purchased signing certificate), so Windows SmartScreen
  and macOS Gatekeeper show their standard caution prompt on first launch
  — it does *not* mean the download is corrupted. (macOS builds are ad-hoc
  signed, so Apple Silicon Macs get the normal "unidentified developer"
  prompt instead of a misleading "app is damaged" error.) Open past it —
  Windows: *More info → Run anyway*; macOS: right-click the app → *Open*
  → *Open*.
  ```

## Where your data lives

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

(numbers:Disclaimer)=
## Disclaimer

AnatoLab is an educational study aid, **not a medical device or clinical
reference**. Anatomy is simplified (real BodyParts3D geometry plus
procedural supplements), and much of the authored content was drafted with
AI assistance and curated by humans — errors can remain. Read the full
terms in the repository's `DISCLAIMER.md` before relying on it.
