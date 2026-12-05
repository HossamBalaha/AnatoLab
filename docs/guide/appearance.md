# Appearance, accessibility, languages & voice

## Themes & fonts

The **palette popover** in the top bar carries the full appearance surface:
the 25-theme catalog — including **Clinical**, the crisp blue-white medical
software palette that is the app's default — the custom-accent builder, the
three font pairings (modern / elegant / mono), the light/dark base and
Randomize. Dark mode ("night lab") and light mode ("paper lab") are both
first-class — and so are twenty-three other moods.

## Accessibility

All options apply instantly, app-wide, and persist on the device (exportable
from Settings).

| option | effect |
| --- | --- |
| Font size | 87.5 % → 140 % in five steps, with a Reset button; the whole UI scales |
| High contrast | one switch onto the black-on-white High Contrast palette (and back) |
| Readable font | dyslexia-friendlier system font stack with extra letter/word spacing (overrides any font pairing while on) |
| Colour-blind-safe palette | deuteranopia-safe tissue colours in the 3D meshes **and** every diagram |
| Reduce motion | kills CSS animations/transitions and 3D pulse effects; also respects your OS reduce-motion setting |
| Large focus rings | 3 px, higher-offset keyboard focus indicators |
| Reading voice | pick the voice person (any / female / male); "Browser default" resets |
| Voice speed | read-aloud playback rate (Slow / Normal / Fast) |
| Screen readers | labelled controls, `aria-pressed`/`aria-current` states, live regions on results, math `role="math"` with plain-text labels, skip-to-content link, keyboard-operable 3D viewer |

The accessibility popover in the top bar is the quick surface (font size,
contrast, readable font, colour-blind palette, reduce motion, focus rings);
the reading voice and local-data management live exclusively in the Settings
dialog, so the two surfaces never duplicate each other. The full
self-audit lives in the repository's `A11Y_AUDIT.md` (every shipped palette
parsed and WCAG-contrast-checked — zero failures at the 4.5:1 normal-text
threshold).

## Fourteen languages, full deep coverage

Every locale ships the COMPLETE key set — all 3,287 interface strings in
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

## Voice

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

**Voice navigation** — the opt-in floating mic (Shift+V) drives
locale-aware voice navigation ("go to quiz", "next", "read this", "stop",
"help") through a three-tier command parser in all 14 languages with an
always-on English fallback; Chromium-only, honestly disabled elsewhere.
Quiz rounds can speak their full script.

## Settings

The gear in the top bar opens the vertical-tab console — a fixed section
sidebar and the active section's content (only the content area scrolls):

| surface | what lives there |
| --- | --- |
| **General** | behaviour, **export density** (the DPI ladder 96 → 720 that every PNG export renders at, also stamped into the PNG's pHYs chunk), **age confirmation**, a live content-library snapshot, the keyboard map |
| **Accessibility** | the accessibility console: the font-size stepper, high contrast, the dyslexia-friendly font, the colour-blind-safe palette, larger focus rings and reduced motion — all applied app-wide instantly |
| **Voice** | reading speed, the narrator voice person (any / female / male), the voice list |
| **SEO** | how the app presents itself to search engines and social previews — indexing can be turned off for private deployments, and the shipped `robots.txt` / `sitemap.xml` plus the live meta tags are surfaced so the state is inspectable |
| **3D Model** | Both / Female / Male full body model, app-wide; the render-quality ladder; camera speed; organ opacity; X-ray-by-default; the openly-licensed model library |
| **Animations** | the full motion console: flashcard flip, reduce motion, page transitions, the transition vocabulary (duration, easing, stagger, effect style, motion-intensity multiplier) with a live effect preview, the cinematic focus flights, and the simulation speed ladder |
| **Data** | the storage indicator with quota and backup status, export / import / **reset all** (two-step confirm), install-as-app |
| **Shortcuts** | the keyboard map + the full cheatsheet |

The Data indicator reads like "Stored locally: ~12 KB of ~5 MB · no backup
yet — export one above" and remembers your last backup date.
