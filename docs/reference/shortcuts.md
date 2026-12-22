# Keyboard shortcuts

Press <kbd>?</kbd> anywhere for the in-app cheatsheet overlay — it also
carries the keyboard-profile picker and the per-profile remapping rows
(below).

The whole keyboard map in one view — the same four groups the in-app
cheatsheet carries (plus where each group lives):

| group | where it works | the keys |
| --- | --- | --- |
| **Everywhere** | any page | `Ctrl/⌘ + K` · `/` · `?` · `Shift + V` · `Tab` |
| **3D viewer** | the 3D canvas (once focused) | arrows · `Shift` + arrows · `+ / −` · `0` |
| **Atlas** | the structure tree | `↑ ↓` · `Enter` |
| **Physiology labs** | a lab page | `Space` · `← →` · `, / .` · `n` / `N` |

::::{tab-set}

:::{tab-item} 🧑‍🎓 Cramming an exam
Five keys cover ninety percent of studying: `/` to jump anywhere,
`Shift + V` to drive by voice while your hands are full of notes, `Space`
to run a lab hands-free, `← →` to step it, `?` when you forget the rest.
:::

:::{tab-item} 🧑‍🏫 Teaching a class
On a projector: `Tab` onto the canvas (it takes focus, then the arrows
orbit), `0` re-frames the scene whenever a demo goes wandering, and
`Shift` + arrows pans across the body while you talk.
:::

:::{tab-item} ⌨️ Keyboard-first users
Every control is reachable, the canvas is focusable and announces itself
to assistive tech as an interactive viewport, focus rings are large by
default (3 px — see {doc}`/guide/appearance`), and shortcuts never fire
while you are typing in an input.
:::

::::

## 🌐 Everywhere

| keys | action |
| --- | --- |
| `Ctrl/⌘ + K` | open the search palette |
| `/` | open the search palette with its filter focused (any page) |
| `?` | shortcuts cheatsheet (any page) |
| `Shift + V` | the floating voice-navigation mic |
| `Tab` | every control is reachable; the canvas is focusable |

## 🧊 The 3D canvas

The canvas is keyboard-operable the moment it takes focus (click it, or
`Tab` to it):

| keys | action |
| --- | --- |
| `← → ↑ ↓` | orbit the model |
| `Shift + ← → ↑ ↓` | pan |
| `+ / −` | zoom (`=` / `_` work too) |
| `0` | re-frame the scene |

## 🌳 The atlas tree & the labs

| keys | action |
| --- | --- |
| `↑ ↓` (atlas tree) | walk the structure list; `Enter` opens |
| `Space` (in a lab) | play / pause |
| `← →` (in a lab) | previous / next step |
| `, / .` (in a lab) | frame-step backward / forward (nudges the timeline ±0.5 s) |
| `n` / `N` (in a lab) | toggle narration — either key toggles the same step narration |

```{note}
The lab keys are scoped to the lab page and politely stand down while you
type in an input — nothing fires mid-sentence. The full map also lives in
**Settings → General → Keyboard shortcuts**, beside the `?` cheatsheet
opener.
```

Every control is keyboard-operable, focus rings are large by default
(3 px, higher-offset — see {doc}`/guide/appearance`), and the 3D viewer
announces itself to assistive tech as an interactive viewport with its
arrow-key controls.

## ❓ Shortcut questions

```{dropdown} The arrow keys do nothing on the 3D canvas — why?
The canvas owns its own key handling, so it needs focus first: click the
anatomy once, or `Tab` until the viewer announces itself, then the arrows
orbit, `Shift` + arrows pan, and `0` re-frames.
```

```{dropdown} Where is the full list, again?
Two places: press `?` anywhere for the overlay, or open
**Settings → General → Keyboard shortcuts** for the map + the "All
shortcuts" button. This page stays in sync with both.
```

```{dropdown} Can I rebind or disable shortcuts?
Yes — the `?` cheatsheet overlay carries a **Keyboard profile** picker
with three built-in profiles and a **Customize** row per action:

| profile | what it changes |
| --- | --- |
| **Default** | the app's own bindings — `Ctrl/⌘+K`, `/`, `?`, the arrows, `Escape` |
| **One right hand** | the palette moves to `Ctrl+;` and search focus to `'` — every global action reachable by one hand |
| **Vim** | `:` opens the palette (`Ctrl/⌘+K` kept as an alternate), `h` / `l` walk the quiz cards beside the arrows |

**Customize** listens for the next key press and remaps that one action
(overrides persist on the device, stacked per profile, with a per-row and
per-profile reset). The bindings resolve through one central registry, so
the palette, the search, the cheatsheet and the quiz pages all follow the
active profile together.
```

```{dropdown} Do the voice-navigation commands have keys too?
The mic itself does — `Shift + V` toggles it (and first enables the
opt-in feature). The spoken commands ("go to quiz", "next", "read this",
"stop", "help") are voice-only; see {doc}`/guide/appearance`.
```
