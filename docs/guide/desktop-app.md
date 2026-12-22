# The desktop app

The native window's own behaviours — what differs from a browser tab
once the app is installed and running: the remembered window, the
multi-monitor detach, the single-instance lock, the local origin and
its port walk, the splash, and how classroom answers survive a dropped
link. The install and download story is canonical on
{doc}`the downloads hub </reference/downloads>`; the offline/PWA/data
story on {doc}`offline, desktop & your data </guide/offline-desktop>`.

```{admonition} TL;DR
This page covers the desktop runtime: **window state persistence**
(bounds restored, first launch maximized), **multi-monitor detach**, the
**single-instance lock**, the **local origin + port walk** (default
4317, a busy port increments by one, up to 64 attempts), the **icon
chain** (one generator, the teal tile everywhere — dev windows included),
the **splash**, the **`anatolab://` deep links** and the **background
sync** of classroom answers. Everything else about the desktop app is
the same static site as the browser.
```

## 🪟 The remembered window

The window's geometry is persisted to a JSON file under the user-data
folder (the same folder as the debug log, so support questions have one
place to look) and restored on every launch — with every degenerate case
guarded:

| case | what happens |
| --- | --- |
| a normal relaunch | the last window's bounds (size + position) and its maximize state are restored exactly |
| the **first launch** (no state file yet) | the window opens **maximized** — a fresh install should meet a full screen, not a stamp |
| a degenerate saved state (zero/NaN size, a display that no longer exists) | the defaults apply — the window never opens as a sliver on a detached monitor |
| the maximize state | a boolean in the same file — unmaximized bounds are kept separately so restoring maximizes back to the same shape |

The state is written on `resize`, `move`, `maximize` and `unmaximize`,
and on a clean close — killing the process from the OS loses at most
the last gesture.

## 🖥️ Multi-monitor detach

The top bar's **Open in new window** button (the external-link icon,
visible only inside the desktop shell) detaches the current view to its
own OS window — the second monitor gets the atlas while the first keeps
the lesson, for example. A detached window is a full app window on its
own route; if the desktop shell cannot open it, the button says so with
a toast instead of failing silently. (In a browser tab the button is
absent entirely — no dead affordances.)

## 🔒 One window at a time

A second launch of the app does not spawn a second instance: the OS
single-instance lock routes the second launch to the first window
(focus + restore), which is why a desktop deep link navigates the
existing window instead of stacking another one. If you need a second
view, use the detach button — that is the supported path.

## 🌐 The local origin and the port walk

The packaged app serves the same static build from its own embedded
local origin — a plain-Node server on a localhost port with the
zero-config classroom relay riding the same origin:

| fact | the behavior |
| --- | --- |
| the preferred port | **4317** (overridable with the `ANATOLAB_PORT` environment variable) |
| a busy port | the launcher tries the next one up — a busy port auto-increments by one until a free one is found (up to 64 attempts, and the debug log says so) |
| the origin | `http://127.0.0.1:<port>/` — the app loads from it, everything stays on your machine |
| offline | the origin serves the packaged build — the app, the atlas, the labs all run with no network |
| no runtime dependencies | the main process and its relay core are vendored source — no `node_modules` ships inside the package |
| the LTI 1.3 tool | off by default; `ANATOLAB_LTI=1` mounts it at `/lti` on the same origin (see {doc}`interoperability </guide/interoperability>`) |

## 🪟 The icon chain — one generator, the teal tile everywhere

The desktop window, the taskbar, the installer, the browser tab and the
docs sidebar all wear **the same teal tile**, and they do so by
construction: one generator — `python3 scripts/gen-favicons.py` — renders
every icon derivative in the repository from the single brand mark
(`public/assets/brand/favicon.svg`, the "AnatoSlice A" glyph). No icon
is ever hand-edited, so no two surfaces can ship divergent tile styles
(the dark-tile Windows icon defect came from exactly that split, which
is why the generator is now the only one).

| the render | where it lands |
| --- | --- |
| the rounded scrub-green tile (radius 22 %, the iOS squircle ratio) | the Windows exe/installer ICOs (16→256 px high-DPI ladder, plus the NSIS installer's own icon), the macOS ICNS, the Linux PNG set, the Android launcher icons, the apple-touch icon, the docs logo |
| the full-bleed teal tile | the Android **maskable** icon — Android rounds it itself, so the source stays square |
| the floating teal mark (transparent background) | the small web favicons (16/32/96 + favicon.ico), the PWA "any" icon, the transparent desktop splash logo, the docs tab icon |

The dev window carries the icon too: the Electron main process sets the
window's icon from the generated `build/icons/256x256.png` in **dev as
well as packaged builds** (packaged builds embed it into the executable
via electron-builder's per-OS icon fields), so the teal tile sits in the
taskbar from `npm run desktop:dev` onward. While the file is still
downloading, a browser shows its own generic placeholder — the three
icon phases of a download are tabulated on
{doc}`the downloads hub </reference/downloads>`.

## 🚀 The splash

Launching opens a frameless full-screen splash first — the rounded brand
tile and wordmark on the app's clinical paper — while the local origin
and the page itself get ready. The splash covers the whole startup
(server boot and page load); the logo animates in over a quarter second
(off entirely under your OS reduce-motion setting), and when the app
window is ready to show, the splash crossfades out over it — one
continuous reveal, never a hard cut. The splash never blocks startup: if
the brand asset is unavailable, the app simply opens without it. The
full launch sequence (splash → boot → shell) is tabulated on
{doc}`offline, desktop & your data </guide/offline-desktop>`.

## 🔗 Deep links in the desktop shell

`anatolab://` links open (or focus) the app on their route — while the
app runs, the link focuses the existing window and navigates it; while
it is closed, the link cold-launches straight to the route. The mapping
and OS registration are tabulated on
{doc}`the downloads hub </reference/downloads>`.

## 📶 Background sync of classroom answers

Classroom answers survive a dropped link even mid-case: while the
room's transport is disconnected, outbound classroom messages (picks,
ledger rows, laser/pin broadcasts) hold in an IndexedDB outbox, and the
moment the link returns — the transport reconnects, the browser fires
its `online` event, or the Background Sync tag fires — the queue
flushes through the live transport in order. The room's header shows a
"`{{count}}` queued" chip while anything is waiting, and delivery is
honest and bounded: a failed attempt schedules the next try on the
exponential ladder (**15 s → 1 min → 5 min → 30 min → 2 h**), a row that
fails more than five tries moves to a **dead-letter list** instead of
retrying forever, and once a row has hit three attempts the warning
becomes visible — **Settings → Data** shows the queued count, the last
error, a **Retry now** button and the clear for the dead letters. See
{doc}`the classroom tools page </guide/classroom-tools>` for the full
queue contract.

## 🧾 The debug log

Startup diagnostics land in `AnatoLabDebugLog.log` under your OS
user-data folder (`%APPDATA%/AnatoLab` on Windows,
`~/Library/Application Support/AnatoLab` on macOS, `~/.config/AnatoLab`
on Linux) — timestamped, append-only, and local to that folder. Nothing
is ever uploaded; it exists because a packaged app's stdout goes
nowhere, so startup problems need somewhere visible to land. On Linux,
an elevated (`sudo`) launch applies its no-sandbox switches
automatically and explains the trade-off in a plain-language dialog.

## ❓ Desktop questions

```{dropdown} Can I run two copies side by side?
Not as two instances — the single-instance lock routes a second launch
to the first window. Use the **Open in new window** detach button
instead: that is the supported second view.
```

```{dropdown} Which port will the app actually use?
4317 when it is free. When it is not, the launcher walks upward one port
at a time until it finds a free one (and writes each step to the debug
log). The relay always rides the same port as the site — there is never
a second port to open on a firewall.
```

```{dropdown} Why did my window open maximized?
That is the first-launch contract — a fresh install opens maximized.
From the second launch on, the window restores the exact size, position
and maximize state you left it in.
```
