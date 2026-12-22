# Downloads & installs

The desktop apps wrap the exact same static site in a native window —
Windows, Linux and macOS, as single-file portables or system installers,
published on the [GitHub releases
page](https://github.com/HossamBalaha/AnatoLab/releases) and built by
GitHub Actions from each release tag. This page is the install hub: the
per-OS steps, the checksum verification, the upgrade story and the
`anatolab://` deep links. The PWA install path and the offline caches
live on {doc}`offline, desktop & your data </guide/offline-desktop>`;
the window/launch specifics live on
{doc}`the desktop app page </guide/desktop-app>`.

```{admonition} TL;DR
No installation is needed at all — the app runs live in the browser, and
every desktop feature except multi-device classroom rooms works there
too. When you want the native window: Windows ships an NSIS **Setup**
plus a single-file **Portable**; Linux ships a **.deb** plus an
**AppImage**; macOS ships a **.dmg** plus a **.zip**, in both Apple
Silicon and Intel builds. Verify each download against
`checksums-<platform>.txt`, open past the "unknown source" prompt
(the builds are not code-signed), and upgrade by replacing — your data
lives under your user profile, never in the install directory.
```

## 📦 The artifacts

Every artifact name carries the release version (from `package.json` —
the docs render it from the same source) and no timestamp: the same
release always produces the same names. The current release is
**v{{ version }}**.

| platform | installer | portable |
| --- | --- | --- |
| **Windows** (x64) | `AnatoLab-{{ version }}-win-x64-Setup.exe` — the NSIS installer | `AnatoLab-{{ version }}-win-x64-Portable.exe` — one file, nothing installed |
| **Linux** (x64) | `AnatoLab-{{ version }}-linux-x64-Setup.deb` | `AnatoLab-{{ version }}-linux-x64-Portable.AppImage` |
| **macOS** (arm64 + x64) | `AnatoLab-{{ version }}-mac-<arch>-Setup.dmg` | `AnatoLab-{{ version }}-mac-<arch>-Portable.zip` |

In code form (substitute `<version>` with the release's own version):

```text
AnatoLab-<version>-win-x64-Setup.exe        AnatoLab-<version>-win-x64-Portable.exe
AnatoLab-<version>-linux-x64-Setup.deb      AnatoLab-<version>-linux-x64-Portable.AppImage
AnatoLab-<version>-mac-<arch>-Setup.dmg     AnatoLab-<version>-mac-<arch>-Portable.zip
```

Every release also ships `checksums-<platform>.txt` — the SHA-256 hash
of each artifact exactly as CI produced it (`checksums-win.txt`,
`checksums-linux.txt`, `checksums-mac.txt`).

## 🪟 Windows — install steps

| build | the steps |
| --- | --- |
| **Setup (NSIS)** | 1. Download `AnatoLab-<version>-win-x64-Setup.exe` and `checksums-win.txt` from the release. 2. Verify the hash (below). 3. Double-click the Setup — it asks where to install (per-user, no admin needed), creates the desktop + Start-menu shortcuts, and runs at the end. 4. The SmartScreen prompt on first launch is expected (see below). |
| **Portable** | 1. Download `AnatoLab-<version>-win-x64-Portable.exe` (and verify it). 2. Put it anywhere you like — it is one self-contained file. 3. Double-click to run; nothing is installed, so removing it is deleting it. |

The installer supports in-place upgrades: installing a new version
**replaces** the previous one automatically, at the same location, with
an explicit notice when an existing installation is detected — and an
uninstall never deletes your data (see the upgrade story below).

## 🐧 Linux — install steps

| build | the steps |
| --- | --- |
| **.deb** | 1. Download `AnatoLab-<version>-linux-x64-Setup.deb` (and `checksums-linux.txt`). 2. Verify the hash. 3. Install it: `sudo apt install ./AnatoLab-<version>-linux-x64-Setup.deb` — this registers the app menu entry and the `anatolab://` protocol for every user session, and a newer `.deb` upgrades the installed package in place. |
| **AppImage** | 1. Download `AnatoLab-<version>-linux-x64-Portable.AppImage`. 2. Verify it, then make it executable: `chmod +x AnatoLab-<version>-linux-x64-Portable.AppImage`. 3. Run it — no installation, no root; the desktop integration is your file manager's business. |

## 🍎 macOS — install steps

| build | the steps |
| --- | --- |
| **DMG** (arm64 for Apple Silicon, x64 for Intel) | 1. Download `AnatoLab-<version>-mac-<arch>-Setup.dmg` (and `checksums-mac.txt`). 2. Verify the hash. 3. Open the DMG, drag AnatoLab onto `/Applications`, and **Replace** when Finder asks — that is the whole upgrade. 4. The "unidentified developer" prompt on first launch is expected (below). |
| **Portable zip** | 1. Download `AnatoLab-<version>-mac-<arch>-Portable.zip`. 2. Unzip it wherever you want and run the app from there — no install, no /Applications entry. |

## 🖼️ Why the download shows a generic icon at first

While a browser (Firefox, for example) is still downloading the file,
it shows its own generic placeholder icon — the browser cannot read the
executable's embedded icon until the file is complete and scanned. The
real AnatoLab icon appears the moment the download finishes:

| phase | what you see | why |
| --- | --- | --- |
| **Downloading** | the browser's generic file icon | the file is incomplete — browsers do not read embedded icons mid-transfer |
| **Just finished** | the AnatoLab icon (a folder refresh may be needed) | the embedded icon is now readable |
| **Double-clicked / installed** | the AnatoLab icon everywhere (taskbar, desktop, Start menu) | the installer carries the full icon suite |

## 🔐 The "unknown source" prompt is expected

The desktop binaries are built by GitHub Actions but are **not
code-signed** (no purchased signing certificate), so Windows SmartScreen
and macOS Gatekeeper show their standard caution prompt on first launch —
it does *not* mean the download is corrupted. (macOS builds are ad-hoc
signed, so Apple Silicon Macs get the normal "unidentified developer"
prompt instead of a misleading "app is damaged" error.) The checksums
below are the proof your copy is bit-identical to what CI built.

| OS | the prompt | how to open past it |
| --- | --- | --- |
| **Windows** | SmartScreen — "Windows protected your PC / Unknown publisher" | *More info* → **Run anyway** (portable) or **Yes** (installer) |
| **macOS** | Gatekeeper — "…from an unidentified developer" | right-click the app → **Open** → **Open**, or *System Settings → Privacy & Security → Open Anyway* |
| **Linux** | no OS prompt, but the AppImage/`.deb` are unsigned | the checksum is the verification path |

## ✅ Verify your download (recommended)

Every release ships `checksums-<platform>.txt` with SHA-256 hashes of
the artifacts exactly as CI produced them. Run the matching command in
your download folder and compare the output to the matching line in the
checksums file — a match proves your download is bit-identical to the CI
build; a mismatch means re-download before running it:

```text
Get-FileHash .\AnatoLab-<version>-win-x64-Setup.exe        # Windows (PowerShell)
shasum -a 256 AnatoLab-<version>-mac-arm64-Setup.dmg       # macOS
sha256sum AnatoLab-<version>-linux-x64-Portable.AppImage   # Linux
```

````{dropdown} A full verification, end to end (Windows example)
1. From the same release page, download
   `AnatoLab-<version>-win-x64-Setup.exe` **and** `checksums-win.txt`.
2. In PowerShell, in the download folder, run:
   `Get-FileHash .\AnatoLab-<version>-win-x64-Setup.exe` — PowerShell
   prints the `SHA256` hash and the file path.
3. Open `checksums-win.txt` and find the line that ends with
   `AnatoLab-<version>-win-x64-Setup.exe` — the long hex string on that
   line is the hash CI computed at build time.
4. Compare the two hashes (letter case doesn't matter). A match proves
   your download is bit-identical to the CI build.
````

## 🔄 The upgrade story

Data is preserved across upgrades — progress, settings and content live
under your user profile, never in the install directory:

| what you had | what a newer release does |
| --- | --- |
| the **Windows Setup** | the new Setup **replaces** the previous version automatically, at the same location, with a notice that an existing installation was detected |
| the **Windows / Linux portable** | it is a single file — replace the old one with the new one, nothing was installed |
| the **macOS DMG** | drag onto `/Applications` and **Replace** when Finder asks |
| the **Linux `.deb`** | `sudo apt install ./AnatoLab-<version>-linux-x64-Setup.deb` upgrades the package in place |
| your **data** | untouched — the deck, progress, notebooks, the grade ledger and preferences live under the user profile (`%APPDATA%/AnatoLab` on Windows, `~/Library/Application Support/AnatoLab` on macOS, `~/.config/AnatoLab` on Linux); an uninstall never deletes them |

```{note}
There is no auto-update prompt, by design: the binaries are unsigned, so
a silent auto-updater would train exactly the wrong reflex. Updates are
a new download from the releases page — the checksums prove each one.
Export a backup first anyway (**Settings → Data → Export**).
```

## 🔗 The `anatolab://` deep-link protocol

The desktop app registers itself as the handler for the `anatolab://`
scheme (the `.deb` registers it for every user session; Windows and
macOS register it at app level). An OS-level link opens (or focuses) the
app on that route — `anatolab://atlas/body` opens the atlas,
`anatolab://quiz` the quiz hub, and so on: every app route is linkable.

| fact | the behavior |
| --- | --- |
| the route mapping | `anatolab://<route>` → the app's `#/<route>` (query strings are dropped) |
| while the app runs | the link focuses the existing window and navigates it to the route |
| while the app is closed | the link cold-launches the app straight to the route (the splash covers the boot) |
| one window at a time | a deep link never spawns a second instance — it routes the existing window |
| in documents | any `anatolab://…` link in a PDF, a slide or a chat message opens the app on that page |

## 🧭 Pick your build — reader paths

::::{tab-set}

:::{tab-item} 🧑‍🎓 Just want to study
You may not need a desktop build at all: the [live
site](https://hossambalaha.github.io/AnatoLab/) is the whole product,
and **Settings → Install app** makes it an offline-capable PWA in one
click. Take the portable build only when you want a native window with
zero browser chrome.
:::

:::{tab-item} 🧑‍🏫 Running classroom rooms
Take the **installer** — the desktop app carries the zero-config
classroom relay on its own local origin, and the installers register
the deep-link protocol so your slide's `anatolab://classroom` links
just work. See {doc}`the classroom guide </guide/classroom>`.
:::

:::{tab-item} 🛠️ Locked-down lab machines
The **portable** build is the answer: one file, no install, no admin —
verify it against the checksums, run it from a USB stick if you must.
:::

::::
