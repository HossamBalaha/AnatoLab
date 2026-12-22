# Appearance, accessibility, languages & voice

AnatoLab is built to be readable *for hours*: 26 themes, three font
pairings, the accessibility console, fourteen languages and a reading
voice — every option applies instantly, app-wide, persists on the device,
and rides along in the Settings → Data export.

::::{tab-set}

:::{tab-item} 🧑‍🎓 Cramming an exam
Switch to **Night** (the dark lab) for late sessions, bump the font size
two steps from the accessibility popover in the top bar, and turn on a
narrator profile so cards and questions read themselves while you
re-read. Everything persists on that device across sessions.
:::

:::{tab-item} 🧑‍🏫 Teaching a class
**High contrast** + **large focus rings** read from the back row on a
projector, the **Clinical** default keeps the room in crisp medical-
software mode, and **Reduce motion** kills the camera flights while you
talk over the model (your OS reduce-motion setting is respected too).
:::

:::{tab-item} 🔭 Exploring
Hit **Randomize** in the palette popover — a random palette, font pairing
and accent, applied immediately. The quick light/dark toggle remembers
your last theme on each side, so wandering never loses your home base.
:::

:::{tab-item} 🛠️ Building on it
Every preference lives in one persisted store (`al-prefs` in localStorage)
and is applied to `<html>` as `data-theme` / `data-font` attributes plus
utility classes, so Tailwind, the inlined diagram SVGs (CSS variables) and
the custom accent all follow along — see
{doc}`the contributing guide </developer/contributing>`.
:::

::::

## 🎨 Themes & fonts

The **palette popover** in the top bar carries the full appearance surface:
the 26-theme catalog — including **Clinical**, the crisp blue-white medical
software palette that is the app's default — the custom-accent builder, the
three font pairings (modern / elegant / mono), the light/dark base and
Randomize. Dark mode ("night lab") and light mode ("paper lab") are both
first-class — and so are twenty-four other moods.

The full curated catalog, in picker order:

| theme | base | the mood |
| --- | --- | --- |
| **Minimal** | light | crisp neutral greys, teal accent, zero ornament — pure focus on the content |
| **Paperwhite** | light | modern minimal — a bright paper white with teal ink |
| **Clinical** ⭐ | light | medical-software crisp — cool blue-white surfaces, a clinical blue primary (**the default**) |
| **Night** | dark | the dark lab — easy on evening eyes, teal glow on near-black |
| **Sepia** | light | warm aged-paper tones for long textbook sessions |
| **Forest** | dark | a calm deep-green night palette for focused reading |
| **Sunset** | dark | warm dusk tones — peach primary, violet accent |
| **Ocean** | dark | deep-sea blue with a coral accent |
| **Arctic** | light | cool frost blues for a crisp daylight study room |
| **Mono** | light | ink-on-paper monochrome with a single rust-red stamp accent |
| **Coffee** | light | espresso and crema tones — a warm study café |
| **News** | light | editorial navy and red ink on newsprint white |
| **Contrast** | light | maximum-contrast black on white, WCAG-friendly — the accessibility override |
| **Paper (e-ink)** | light | pure black on white, no gradients, no shadows — built for e-ink tablets and dedicated readers |
| **Solarized Light** | light | Ethan Schoonover's warm cream classic — gentle daylight study |
| **Solarized Dark** | dark | the deep-teal Solarized night — low-glare reading after dark |
| **GitHub Dark** | dark | the editor favourite — cool slate surfaces, soft blue accents |
| **Monokai** | dark | the classic code editor palette — olive darks, lime highlights |
| **Matrix** | dark | phosphor-green terminal — for rainy revision nights |
| **Cyberpunk** | dark | neon magenta and cyan on midnight violet — high-voltage studying |
| **Retro Arcade** | dark | amber-phosphor CRT — arcade-cabinet nostalgia |
| **Aurora** | dark | deep-space navy washed by teal-and-violet aurora light |
| **Dracula** | dark | the classic purple-and-pink editor palette — calm and high-contrast |
| **Nord** | dark | arctic blue-grey tones — cool, quiet, easy on the eyes |
| **Sakura** | light | soft blossom pink on warm white — relaxed reading |
| **Dune** | light | warm sand and clay tones — long-session reading comfort |
| **Custom** | either | the custom-accent builder — your hex builds the palette on a light **or** dark base (eight suggested accent swatches) |

| font pairing | the character |
| --- | --- |
| **Modern** | clean system sans — the default UI pairing |
| **Elegant** | classic serif (Georgia / Palatino) — the textbook look |
| **Mono** | everything in code monospace |

The font-size ladder (`A−` / `A+` / `1×` reset):
**87.5 % → 100 % → 112.5 % → 125 % → 140 %** in five steps — the whole UI
scales, not just the text column.

```{tip}
Coming from an older build? Retired palettes migrate automatically
(`paper` → Paperwhite, the novelty `arcade` → Night), and the retired font
pairings `retro` / `playful` map onto **Mono** / **Modern** — nothing to
fix by hand.
```

## ♿ Accessibility

All options apply instantly, app-wide, and persist on the device (exportable
from Settings).

| option | where | effect |
| --- | --- | --- |
| Font size | popover + Settings | 87.5 % → 140 % in five steps, with a Reset button; the whole UI scales |
| High contrast | popover + Settings | one switch onto the black-on-white High Contrast palette (and back) |
| Readable font | popover + Settings | dyslexia-friendlier system font stack, tuned per writing script (Arabic/Urdu ligatures intact, taller CJK line heights, Devanagari word spacing) — overrides any font pairing while on |
| Colour-blind-safe palette | popover + Settings | deuteranopia-safe tissue colours in the 3D meshes **and** every diagram |
| Reduce motion | popover + Settings | kills CSS animations/transitions and 3D pulse effects; also respects your OS reduce-motion setting |
| Large focus rings | popover + Settings | 3 px, higher-offset keyboard focus indicators |
| Focus mode | Settings only | the cognitive-load profile — hides non-essential overlays, larger sequential spacing on dense surfaces |
| Sign language overlay | Settings only | plays your own imported interpretation clips for the focused structure (none ship in-app) |
| Reading voice | Settings only | pick the voice person (any / female / male); "Browser default" resets |
| Voice speed | Settings only | read-aloud playback rate (Slow / Normal / Fast) |
| Screen readers | always on | labelled controls, `aria-pressed`/`aria-current` states, the polite focus announcer, live regions on results, math `role="math"` with plain-text labels, skip-to-content link, keyboard-operable 3D viewer |

```{note}
Under the hood every switch is one persisted key in the `al-prefs` store
(`fontScale`, `readableFont`, `colorblind`, `reduceMotion`, `focusRings`…;
the high-contrast switch swaps the `contrast` theme in and out — and it
never captures your remembered light/dark slots, so switching it back off
returns you to where you were). The whole store rides the
Settings → Data export.
```

The accessibility popover in the top bar is the quick surface (font size,
contrast, readable font, colour-blind palette, reduce motion, focus rings);
the focus mode, the sign-language overlay, the interaction profiles and
local-data management live exclusively in the Settings dialog, so the two
surfaces never duplicate each other. The full self-audit and the WCAG
conformance pipeline (the axe-core CI sweep and the documented
pre-publication external review step) live on
{doc}`the accessibility page </guide/accessibility>`; the palette
contrast audit lives in the repository's `A11Y_AUDIT.md`.

## Fourteen languages, full deep coverage

Every locale ships the COMPLETE key set — all 4,524 interface strings in
English and formal Modern Standard العربية (Arabic with full RTL —
`<html dir="rtl">` mirrors the layout while the 3D canvas and its toolbar
deliberately stay LTR, and Latin terms ride the Unicode bidi algorithm) AND
in the twelve majors: Español, Français, Deutsch, Português, Italiano,
Русский, 中文, 日本語, 한국어, Türkçe, हिन्दी and اردو (Urdu is right-to-left
too). On top of the interface, per-language content dictionaries translate
the atlas structure names (and the histology slide titles), fully reversible
on language switch, with the search index rebuilding over the translated
names. The Settings → General picker badges each language's coverage
honestly. Deeper authored content — the lesson lecture bodies, the MCQ stems
and the physiology scenario texts — ships in English; the merge layer
accepts parallel dictionaries for them with zero code change when they land.
The quiz paper worksheets print in the active language.

| language | code | script direction |
| --- | --- | --- |
| English | `en` | LTR — the default and the per-key fallback |
| العربية (Arabic) | `ar` | **RTL** — full right-to-left, formal Modern Standard |
| Español | `es` | LTR |
| Français | `fr` | LTR |
| Deutsch | `de` | LTR |
| Português | `pt` | LTR |
| Italiano | `it` | LTR |
| Русский | `ru` | LTR |
| 中文 | `zh` | LTR |
| 日本語 | `ja` | LTR |
| 한국어 | `ko` | LTR |
| Türkçe | `tr` | LTR |
| हिन्दी | `hi` | LTR |
| اردو (Urdu) | `ur` | **RTL** — right-to-left |

```{tip}
Only English rides the main bundle — the other thirteen locales load as
their own ~40 KB chunks the moment they're needed, so the first paint
never pays for fourteen dictionaries. The per-language **content**
dictionaries (atlas structure names, histology slide titles) load lazily
too, only while that language is active.
```

## 🔊 Voice

The Web Speech API (built into every modern browser) powers the speaker
buttons next to: element names with Latin, summaries, functions, key facts,
deep sections, clinical pearls, quiz questions and explanations, flashcard
faces, lab narrations, equations and self-check questions. **Settings →
Voice** selects the reading speed and the **fourteen curated narrator
profiles** — each pairing a preferred OS voice with its own pace and pitch,
plus nine reading styles and a per-profile preview. Browsers without speech
support simply hide the buttons.

| narrator | the voice person |
| --- | --- |
| **Professor Hale** | the measured lecture voice |
| **Dr. Reyes** | the clinical rounds voice |
| **Maya** · **Sam** | the friendly study companions |
| **Grandpa Elias** | the warm storyteller |
| **Dr. Elena Ivory** | the precise examiner |
| **June Palmer** · **Theo Marsh** · **Iris Vale** | the calm readers |
| **Noor Haddad** | the bilingual clinical voice |
| **Nova** · **Atlas** · **Sage** · **Wren** | the modern clear voices |

The nine reading-style presets (plus **Custom**, which hands control back
to the raw rate / pitch / volume sliders):

| style | pace / pitch | the character |
| --- | --- | --- |
| **Natural** | 1.00 / 1.00 | the plain default |
| **Warm** | 0.92 / 0.94 | softer and slower |
| **Bright** | 1.08 / 1.08 | lighter and quicker |
| **Calm** | 0.85 / 0.90 | slow and low |
| **Narrator** | 0.95 / 0.85 | the documentary register |
| **Lively** | 1.12 / 1.16 | the most energetic |
| **Gentle** | 0.82 / 0.92 | the quietest |
| **Scholarly** | 0.87 / 0.82 | measured and low |
| **Crisp** | 1.05 / 0.98 | brisk and clear |

**Voice navigation** — the opt-in floating mic (Shift+V) drives
locale-aware voice navigation ("go to quiz", "next", "read this", "stop",
"help") through a three-tier command parser in all 14 languages with an
always-on English fallback; Chromium-only, honestly disabled elsewhere.
Quiz rounds can speak their full script. Three study grammars extend the
same mic:

| the grammar | what it does | the spoken form |
| --- | --- | --- |
| **show me …** | focuses a structure on the atlas — any of the 707 cards | "show me the left ventricle" |
| **open lab …** | opens a physiology lab by name | "open lab cardiac cycle" |
| **set … to …** | drives the live lab bench's sliders (heart rate, stroke volume, the MAP target) | "set heart rate to 90" |

## ⚙️ Settings

The gear in the top bar opens the vertical-tab console — a fixed section
sidebar and the active section's content (only the content area scrolls):

| surface | what lives there |
| --- | --- |
| **General** | behaviour, **export density** (the DPI ladder that every PNG export renders at, also stamped into the PNG's pHYs chunk), **age confirmation**, a live content-library snapshot, **the keyboard map + the full shortcuts cheatsheet** (which carries the keyboard-profile picker and per-profile remapping) |
| **Accessibility** | the accessibility console: the font-size stepper, high contrast, the per-script dyslexia-friendly font, the colour-blind-safe palette, larger focus rings and reduced motion, the cognitive-load focus mode, the sign-language overlay + video pack, and the interaction profiles (switch control, eye tracking, the 3D structure explorer with its vibration channel) — all applied app-wide instantly |
| **3D Model** | Both / Female / Male full body model, app-wide; the render-quality ladder; camera speed; organ opacity; X-ray-by-default; the WebGPU switch; the openly-licensed model library |
| **Animations** | the full motion console: flashcard flip, reduce motion, page transitions, the transition vocabulary (duration, easing, stagger, effect style, motion-intensity multiplier) with a live effect preview, the cinematic focus flights, and the simulation speed ladder |
| **Voice** | reading speed, the narrator voice person (any / female / male), the voice list |
| **SEO** | how the app presents itself to search engines and social previews — indexing can be turned off for private deployments, and the shipped `robots.txt` / `sitemap.xml` plus the live meta tags are surfaced so the state is inspectable |
| **Data** | the storage indicator with quota and backup status, export / import / **reset all** (two-step confirm), the offline plate cache + system packs, the deck exports, the FHIR export + push, the encrypted WebDAV sync, the background-sync queue warning, install-as-app |

The export-density ladder (Settings → General → export density):

| DPI | what it's for |
| --- | --- |
| **96** | screen native |
| **150 / 288** | intermediate steps between the bands |
| **192** | crisp 2× — the default |
| **384** | print-grade 4× |
| **600 / 720** | professional print densities |

The Data indicator reads like "Stored locally: ~12 KB of ~5 MB · no backup
yet — export one above" and remembers your last backup date.

## ❓ Appearance questions

```{dropdown} Why did my theme switch back after turning High contrast off?
High contrast is an accessibility override, not a palette you "live in" —
it deliberately never captures the remembered light/dark slots. Switching
it off returns you to your last regular theme on whichever side of the
light/dark toggle you're on.
```

```{dropdown} Do dark mode or my fonts follow my OS setting?
Dark/light is an explicit, remembered choice — the toggle knows your last
theme on each side, and the app does not silently follow the OS colour
scheme. One OS setting *is* respected: **reduce motion** also engages when
your OS asks for it.
```

```{dropdown} Where do my appearance settings live, and how do I move them?
One store — `al-prefs` in the browser's localStorage (the desktop app keeps
it under your user profile). Settings → Data exports everything (themes,
fonts, accessibility, voice, 3D preferences) as one file, and imports it on
another machine. Clearing site data resets it — export first.
```

```{dropdown} Can I run the interface in Arabic but keep anatomy Latin terms readable?
Yes — that's exactly how it works. The whole layout mirrors under `<html
dir="rtl">`, Latin terms ride the Unicode bidi algorithm in isolation, and
the 3D canvas with its toolbar deliberately stays LTR so the anatomy itself
never flips.
```
