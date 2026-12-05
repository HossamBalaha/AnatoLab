# Troubleshooting & browser support

## Quick fixes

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

## Browser support

AnatoLab targets **all modern browsers** (Chrome/Edge 80+, Firefox 74+,
Safari 13.1+ — anything from ~2020). On this stack you get 3D, voice,
installability and offline mode. Browsers that are too old to provide the
required platform features are detected **before the app boots** and shown a
friendly "browser not supported — please update" screen with links to
current browsers, instead of a blank page. JavaScript disabled shows a
noscript explanation. Browsers **without WebGL** are still supported: the
3D atlas and 3D-ID quiz degrade to the 2D diagrams / MCQ modes
automatically.

## "3D view unavailable" / `Failed to create WebGL context`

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

## "Browser not supported" screen

Your browser is older than the app's platform requirements. Install a
current Chrome, Edge, Firefox or Safari and reopen — your progress lives on
your device and survives the upgrade.

## Read-aloud buttons are missing

Your browser does not implement the Web Speech API; everything else keeps
working.

## The voice list is empty in settings

Most engines populate voices a moment after first use — trigger any
read-aloud once, reopen the popover, or toggle the gender filter to "Any".

## Offline mode isn't caching

The service worker only registers in the production build (`npm run build
&& npm start`, or the published site / the desktop app) — the dev server
never needs it.

## The "unknown source" prompt on the desktop app

Expected for unsigned builds — see the verification walkthrough in
{doc}`/guide/offline-desktop`.

## Something else broke

The app installs a top-level error boundary: any unexpected runtime error
shows a friendly screen with a reload button (and a privacy-clean,
exportable breadcrumb — never transmitted) instead of a blank page. Issues
and reproducible reports are welcome on the
[issue tracker](https://github.com/HossamBalaha/AnatoLab/issues).
