# Accessibility

AnatoLab's accessibility layer is a first-class surface, not a footnote:
the display switches apply instantly app-wide and persist on the device,
three interaction profiles open the app to switch users and gaze
tracking, an audio-haptic explorer puts the 3D body on a keyboard grid
for screen-reader users, and a dedicated e-ink theme drops every
gradient for readers that cannot show them.

```{admonition} TL;DR
This page covers the full accessibility set: the **display switches**
(Settings → Accessibility and the top-bar accessibility popover), the
per-script **dyslexia-friendly font**, the **cognitive-load focus mode**,
the **sign-language video overlay**, the **switch-control scanning**,
**gaze control** and the **audio-haptic 3D structure explorer** (with
its mobile **vibration feedback**) interaction profiles, the **e-ink
Paper theme**, the **WebGPU renderer (beta)**, the **screen-reader
landmarks + the focus announcer** — and the **WCAG conformance
pipeline** (the author self-audit, the axe-core CI regression net and
the documented pre-publication external review step). The keyboard map
lives on {doc}`the shortcuts reference </reference/shortcuts>`.
```

## 🎚️ The display switches

Both surfaces — the top-bar accessibility popover (the quick one) and
Settings → Accessibility — carry the same switches, applied app-wide
instantly and persisted on the device (they ride the Settings → Data
export). The reading voice lives exclusively in Settings → Voice, so
the two surfaces never duplicate each other.

| switch | control shape | what it does |
| --- | --- | --- |
| **Text size** | a stepper (`A−` / `A+` / `1×` reset) | the whole UI scales 87.5 % → 140 % in five steps (100 % is the default) |
| **High contrast** | a toggle | swaps in the pure black-on-white High Contrast palette — and switching it off returns you to your remembered light/dark theme; it never captures the slots |
| **Readable font** | a toggle | a dyslexia-friendlier system font stack with extra letter/word spacing, **tuned per writing script** (the table below) — overrides any font pairing while on |
| **Colour-blind-safe palette** | a toggle | deuteranopia-friendly tissue colours in the 3D meshes **and** every diagram |
| **Large focus rings** | a toggle | 3 px, higher-offset keyboard focus indicators |
| **Reduce motion** | a toggle | kills CSS animations/transitions and 3D pulse effects; your OS reduce-motion setting engages it too |
| **Focus mode** | a toggle (the *Cognitive load* section) | hides non-essential overlays and presents information in smaller, sequential chunks — decorative 3D overlays go quiet, dense surfaces (the quiz cards) get larger sequential spacing |

The accessibility popover in the top bar is the quick surface (font
size, contrast, readable font, colour-blind palette, reduce motion,
focus rings); the interaction profiles, the focus mode, the sign-language
overlay and the reading voice live exclusively in the Settings dialog.

### 🔤 The readable font, per script

One switch, six recipes: the `lang` attribute on `<html>` (kept in sync
with the interface language) picks the writing system's own tuning —
the Latin letter-spacing aid would actively harm some scripts, so it
is never applied to them. System stacks only; the app downloads no
fonts.

| script | the stack & tuning |
| --- | --- |
| **Latin** (and the rest) | Verdana / Tahoma / Trebuchet MS — extra letter-spacing (0.015 em) and word spacing (0.06 em) |
| **العربية / اردو** (Arabic, Urdu) | Geeza Pro / Noto Naskh — ligatures kept **intact** (letter-spacing off), a slightly larger word spacing (0.08 em) and a taller line-height (1.75) |
| **中文 / 日本語 / 한국어** (CJK) | Yu Gothic UI / Hiragino / Microsoft YaHei / Noto Sans CJK — no letter or word spacing at all, the tallest line-height (1.8) |
| **हिन्दी** (Devanagari) | Nirmala UI / Noto Sans Devanagari — conjuncts kept intact, word-spacing only (0.08 em) |

## 🧠 Focus mode — the cognitive-load profile

Settings → Accessibility → **Cognitive load → Focus mode**: one switch
that reduces the on-screen load everywhere — non-essential overlays
hide (the decorative 3D surfaces and floating flourishes) and dense
surfaces re-present as smaller, sequential chunks, the quiz cards
spreading out with larger sequential spacing. It composes with every
other switch (it is its own persisted key, not a reduce-motion alias)
and rides the Settings → Data export like all preferences.

## 🤟 The sign-language video overlay

Settings → Accessibility → **Sign language** is a bring-your-own
accessibility aid: the toggle arms a picture-in-picture overlay that
plays **your own imported sign-language interpretation clips** for the
focused structure — nothing ships in the app (sign-language content is
licensed material, and the panel says none ship). The manager imports
MP4 or WebM clips named after a structure id (`heart.mp4`), up to
60 MB each and 80 clips, stored in the browser's Origin Private File
System on the device; the stored count rides the manager, and browsers
without the private file system get the honest "import stays disabled"
note. The overlay listens to the same focus-announcement channel the
screen-reader announcer uses, so the clip follows whatever structure
the atlas focuses on — tree row, canvas pick or explorer probe.

| the overlay's facts | the detail |
| --- | --- |
| the source | user-imported clips only — none ship with the app |
| the naming | the clip's file name is the structure id (`heart.mp4`) |
| the limits | MP4 / WebM, ≤ 60 MB each, 80 clips, stored in the private file system |
| the trigger | the focused structure — the same channel the polite focus announcer rides |
| the honesty | the wrong type, too-large files and a full pack are skipped with the count named |

## 🕹️ Switch control — single-switch scanning

The profile for motor-impaired users: a highlight ring walks the page's
interactive elements on a timer, and ONE switch action activates the
highlighted control — `Space`/`Enter`, a click on the floating on-screen
switch button, or a gaze dwell on the highlight itself. `Esc` exits the
profile.

| control | options | default |
| --- | --- | --- |
| **Switch control** | on / off (Settings → Accessibility → Interaction) | off |
| **Scan interval** | Fast (800 ms) · Normal (1,200 ms) · Slow (1,800 ms) | Normal |

| key / action | what it does |
| --- | --- |
| `Space` / `Enter` | activate the highlighted control |
| the on-screen switch button | the same activation by click |
| a gaze dwell on the highlight | the same activation through gaze control |
| `Esc` | exit the profile |
| the sweep itself | pauses briefly after each activation (so the result stays readable), then resumes |

## 👁️ Eye tracking — gaze control

Three gaze modes, driven by the pointer as the gaze source by default:
any head tracker or eye tracker that moves the cursor works out of the
box, and a hardware bridge for Tobii Stream Engine companions is
detected automatically when present — the page never fabricates a
source that is not delivering frames.

| mode | what it does |
| --- | --- |
| **Off** | no gaze handling (the default) |
| **Dwell** | dwell-to-select over the on-screen switch pad and the switch-control highlight — hold the gaze ~900 ms and the progress ring fills into an activation |
| **Dwell + orbit** | the same dwell selection plus a gentle orbit nudge on the 3D canvas while your gaze rests on the anatomy |

```{note}
Gaze control uses the pointer as the gaze source — eye-tracker hardware
works when it moves the cursor; the vendor bridge is detected
automatically when present. Without hardware, the pointer-gaze mode is
still a real accessibility surface (trackpads, head wands, joysticks).
```

## 👂 The audio-haptic 3D structure explorer

The screen-reader 3D surface — the body without raycasting: a 7×7
"virtual tactile grid" over the live model (rows = height bands, columns
= left-right, depth = front-back), walked with the arrow keys. Every
move pings a WebAudio sonar — pan = body side, pitch = height band,
volume = proximity — announces the structure under the probe through an
aria-live region, and `Enter` focuses and pulses the structure on the
canvas with a gamepad rumble for the handheld feel. It opens from
Settings → Accessibility (needs a live 3D view; the launcher says so
honestly when none is open rather than silently doing nothing).

| key | what it does |
| --- | --- |
| `← →` | walk the grid's columns (body left/right — the sonar pans with you) |
| `↑ ↓` | walk the grid's rows (height bands — the pitch rises and falls) |
| `Enter` | focus + pulse the structure under the probe on the canvas (with haptic pulse where a gamepad is attached) |
| the announcement | every move names the structure under the probe through an aria-live region |

On phones the explorer carries its own **vibration feedback** channel —
the Vibration API pulses at each probe move and focus, as its own switch
under the explorer row (never tied to the motion preferences, and on
until the app session ends).

## 🗣️ The polite focus announcer

Every structure focus — a tree row, a canvas pick, an explorer probe —
lands on a **dedicated polite aria-live region** that announces *which
structure was focused*, by name. The announcements are debounced (a
burst of re-selections collapses into one clean line, ~120 ms) and
re-selecting the same structure never re-chatters the line. The channel
is the app's own window event, so any surface can ride it — the live
region the screen reader hears, and the sign-language overlay that
follows the same focus (above).

## 📄 The e-ink Paper theme

The **Paper (e-ink)** palette in the theme catalog: pure black on
white, no gradients, no shadows — built for e-ink tablets and dedicated
readers. It is a regular catalog entry (26 themes in all — see
{doc}`appearance & languages </guide/appearance>`), so the light/dark
toggle, the custom-accent builder and the font pairings all keep
working around it.

## ⚡ The WebGPU renderer (beta)

Settings → **3D Model → WebGPU renderer** is an opt-in switch: when on,
the 3D views try the WebGPU pipeline with its PMREM environment maps
instead of WebGL — plus its own **GTAO ambient-occlusion post pass**,
armed at the same high / ultra-and-above tiers the WebGL composer gates
its own post-processing at, so the two backends read alike. A capability
probe under the switch reports the adapter's own verdict (with vendor),
and when WebGPU is unavailable the app simply stays on WebGL — no dead
toggle, no broken viewport. The same section reports the
compute-parallelism mode: SharedArrayBuffer multi-threading for the
simulation pools when the platform allows it, single-threaded otherwise
(see {doc}`troubleshooting </reference/troubleshooting>`).

| row | what it says |
| --- | --- |
| the switch | WebGPU renderer — off by default (the WebGL default) |
| the probe line | the adapter's verdict, vendor included, once resolved |
| the compute line | multi-threaded simulation pools (SharedArrayBuffer) or the single-threaded fallback |

## 🗺️ Screen-reader landmarks

Always on, by construction:

| landmark | what a screen reader gets |
| --- | --- |
| the skip link | a **Skip to content** link at the top of the page |
| labelled controls | every button and input carries an accessible name, `aria-pressed` / `aria-current` states where they apply |
| the focus announcer | a dedicated polite live region naming **which structure was focused** on every tree row, canvas pick and explorer probe |
| live regions | results and busy states announce themselves politely (never interrupting) |
| math | every equation renders with `role="math"` and a plain-text label |
| the 3D viewer | keyboard-operable and announced as an interactive viewport (see {doc}`the shortcuts reference </reference/shortcuts>`) |
| the full audit | every shipped palette parsed and WCAG-contrast-checked — zero failures at the 4.5:1 normal-text threshold, in the repository's `A11Y_AUDIT.md` |

## 🧪 The WCAG conformance pipeline

Accessibility claims need a process behind them, so the conformance
story is written as one — three layers, each with its own evidence:

| the layer | what it is | where the evidence lives |
| --- | --- | --- |
| **1 · The author self-audit** | a code-level inventory of every affordance plus a programmatic WCAG contrast computation over all 26 shipped palettes (zero failures at the 4.5:1 threshold; the high-contrast theme exceeds 7:1) — author-conducted, stated as such | `A11Y_AUDIT.md` in the repository (with the defects found and fixed in the same pass) |
| **2 · The CI regression net** | an **axe-core sweep over the key routes after every push** — the home, the whole-body atlas, the quiz hub and the progress page, analysed against the WCAG 2.0/2.1 A and AA tags; **serious and critical violations fail the build**, moderate best-practice findings are triaged by hand | `tests/e2e/accessibility-axe.spec.ts` |
| **3 · The external review (pre-publication)** | before any institutional WCAG 2.1 AA claim, a documented **external review by an accessibility professional** — the recommended follow-up step the self-audit itself names, and the gate an author-conducted audit cannot replace | the review's own report, attached to the release it covers |

The order matters: the audit finds what the code review can, the sweep
keeps regressions from landing between reviews, and the external
review is the step that turns a self-audit into a defensible conformance
statement. The residual gaps are documented with the same honesty — the
ones that remain (with their mitigations) are listed in the audit's
*known residual gaps* section.

## 🎙️ Voice and the reading features

The reading voice (narrator profiles, speed, styles) and the
locale-aware voice navigation mic (`Shift + V`) live on
{doc}`appearance, accessibility, languages & voice </guide/appearance>`;
the read-aloud buttons sit beside element names, summaries, quiz
questions, flashcard faces and lab narrations on every surface — and
hide themselves honestly on browsers without the Web Speech API.

## 🧭 Pick your setup — reader paths

::::{tab-set}

:::{tab-item} ⌨️ Keyboard-first users
Everything is reachable: `Tab` walks the app, the canvas is focusable
with arrow-key orbit, `/` and `Ctrl/⌘+K` open search, and focus rings
are large by default. See {doc}`the shortcuts reference
</reference/shortcuts>`.
:::

:::{tab-item} 🕹️ Switch users
Turn on **Switch control**, set the sweep to Slow if the beat feels
quick, and use dwell selection if gaze control is also on — one input
drives the whole app.
:::

:::{tab-item} 🔊 Screen-reader users
Open a 3D view, then launch the **3D structure explorer** from
Settings → Accessibility: the tactile grid, the sonar, the live
announcements and the polite focus announcer are the body, spoken and
panned. Turn on the **sign-language overlay** with your own imported
clips for the signed reading beside it.
:::

::::
