# Troubleshooting & browser support

Nearly everything that can break has a fallback built in — the table below
is the fast path; the sections after it unpack the common ones.

::::{tab-set}

:::{tab-item} 🧑‍🎓 For the student
Before an exam: know your escape hatch — if 3D dies, **every page degrades
to the 2D diagrams** and quizzes, flashcards and exams keep working, so
nothing stops you. Export your data (**Settings → Data → Export**) before
any browser update or reinstall, just in case.
:::

:::{tab-item} 🧑‍🏫 For the instructor
Hall PCs are the risk: machines without WebGL or with blocked GPUs still
get the full 2D fallback, but the classroom projector wants hardware
acceleration on — walk the WebGL section before the session. The
multi-device rooms need the relay inside the desktop app or a dev server
(see {doc}`/guide/classroom`).
:::

:::{tab-item} 🛠️ For the contributor
Reproducible reports are gold: browser + version, the route (`#/atlas/…`),
what you clicked, and the exportable breadcrumb from the error screen —
file it on the [issue tracker](https://github.com/HossamBalaha/AnatoLab/issues).
A red local gate (`lint` / `test` / `validate:content`) is never "just CI".
:::

::::

## 🩺 Quick fixes

| symptom | the fix |
| --- | --- |
| "3D view unavailable" | enable hardware acceleration, update GPU drivers — see below; the app keeps working in 2D meanwhile |
| "Browser not supported" screen | update to a current Chrome / Edge / Firefox / Safari |
| Read-aloud buttons missing | the browser lacks the Web Speech API — everything else keeps working |
| The voice list is empty in Settings | trigger any read-aloud once, then reopen — engines populate voices late |
| Offline mode isn't caching | offline registers only in the production build / published site / desktop app — a dev server never needs it |
| "Unknown source" prompt on the desktop app | expected for unsigned builds — the checksums verify the download; see {doc}`/guide/offline-desktop` |
| The desktop app won't start under `sudo` | it runs (the sandbox switches are applied automatically) — but prefer a normal user account for full sandboxing |
| Something else broke | the error boundary shows a friendly screen with a reload button — reports welcome on the [issue tracker](https://github.com/HossamBalaha/AnatoLab/issues) |

## 🌐 Browser support

AnatoLab targets **all modern browsers** (Chrome/Edge 80+, Firefox 74+,
Safari 13.1+ — anything from ~2020). On this stack you get 3D, voice,
installability and offline mode. Browsers that are too old to provide the
required platform features are detected **before the app boots** and shown a
friendly "browser not supported — please update" screen with links to
current browsers, instead of a blank page. JavaScript disabled shows a
noscript explanation. Browsers **without WebGL** are still supported: the
3D atlas and 3D-ID quiz degrade to the 2D diagrams / MCQ modes
automatically.

| browser | minimum | what you get |
| --- | --- | --- |
| Chrome / Edge | 80+ | the full stack — 3D, voice, installable, offline |
| Firefox | 74+ | the full stack |
| Safari | 13.1+ | the full stack |
| older browsers | — | the friendly "please update" gate, never a blank page |
| no WebGL at all | — | the 2D diagrams + every non-3D study feature |

```{note}
Detection is capability-based, not version-sniffing: the boot gate probes
for the ES2020 syntax and the platform features the app actually needs
(`fetch`, `Promise.allSettled`, `ResizeObserver`, CSS custom properties…).
A browser that passes really can run the app — the version table above is
just what "~2020" means in practice.
```

## 🧊 "3D view unavailable" / `Failed to create WebGL context`

The interactive 3D viewport needs WebGL. When the browser or GPU driver
can't provide it, AnatoLab automatically falls back to the 2D diagrams —
reference cards, MCQ quizzes, flashcards, exams and the physiology labs
keep working. To get the 3D view back:

- Enable hardware acceleration, then restart the browser (Firefox:
  Settings → General → Performance; Chrome/Edge: Settings → System).
- Firefox only: open `about:config` and set `webgl.disabled` → `false`
  (and `webgl.force-enabled` → `true` to override driver blocklists).
- Update your GPU drivers (Windows Device Manager or the vendor's tool).
- Remote Desktop and VMs often expose no usable GPU — try a physical
  machine, or Chrome/Edge, which fall back to software rendering.
- Check what your browser supports at <https://webglreport.com>.

If the WebGL context is lost mid-session (driver reset), the canvas
surfaces a "3D view interrupted" card with a reload affordance — your
progress is unaffected.

```{tip}
Low-end GPU or a laggy projector machine? **Settings → 3D Model → render
quality** steps the pixel ratio down (Low / Medium) before you touch any
driver — most "slow 3D" reports end here.
```

## 🚫 "Browser not supported" screen

Your browser is older than the app's platform requirements. Install a
current Chrome, Edge, Firefox or Safari and reopen — your progress lives on
your device and survives the upgrade.

## 🔇 Read-aloud buttons are missing

Your browser does not implement the Web Speech API; everything else keeps
working.

## 🗣️ The voice list is empty in settings

Most engines populate voices a moment after first use — trigger any
read-aloud once, reopen the popover, or toggle the gender filter to "Any".

## 📴 Offline mode isn't caching

The service worker only registers in the production build (`npm run build
&& npm start`, or the published site / the desktop app) — the dev server
never needs it.

## 🔐 The "unknown source" prompt on the desktop app

Expected for unsigned builds — see the verification walkthrough in
{doc}`/guide/offline-desktop`.

## 🧯 Something else broke

The app installs a top-level error boundary: any unexpected runtime error
shows a friendly screen with a reload button (and a privacy-clean,
exportable breadcrumb — never transmitted) instead of a blank page. Issues
and reproducible reports are welcome on the
[issue tracker](https://github.com/HossamBalaha/AnatoLab/issues).

## ❓ Troubleshooting questions

```{dropdown} My progress disappeared — where did it go?
Progress lives in the browser's storage on that device (localStorage /
the Origin Private File System) — a different browser, a different
profile, a cleared "site data" sweep, or a private window all start clean.
If you exported a backup: **Settings → Data → Import** brings everything
back — otherwise the deck starts fresh.
```

```{dropdown} The 3D works but stutters — is that the same bug?
No. An "unavailable" message means no WebGL context at all; stuttering is
usually render quality vs GPU muscle — step **Settings → 3D Model → render
quality** down, close other heavy tabs, and see
{doc}`the performance notes </reference/project>` for how the app keeps
an idle viewer cheap.
```

```{dropdown} Why does the voice sound different on my friend's machine?
The reading voices are the OS/browser speech engines — every platform
ships different ones (and the narrator profiles prefer the most humanized
they can find, degrading to whatever exists). The pace/pitch presets stay
the same; the engine timbre is whatever your machine carries.
```

```{dropdown} Should I reinstall the desktop app to fix something?
Almost never — a newer installer upgrades in place and your data lives
under your user profile, not the install directory. Do export a backup
first anyway (Settings → Data), then run the newer Setup; the portable
build is a single file you simply replace.
```
