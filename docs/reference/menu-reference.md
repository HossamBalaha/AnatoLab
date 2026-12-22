# The menu reference — every navigation surface, verbatim

Every label below is read from the app's own interface dictionary
(`src/locales/en/ui.json`) — the exact strings the running app renders,
in the exact order its surfaces lay them out. Use it to follow support
steps, write course handouts, or find a feature whose name you half
remember.

```{admonition} TL;DR
This page lists every navigation surface — the **top bar** (12 primary
tabs + quick controls), the **Study Hub's** nine study tools, the
**atlas workspace**, the **Quiz Center hub** cards, the **classroom**
surfaces, the **Settings** tabs, the **PWA** shortcuts and the **search
palette** (Search and **Ask** modes) — one table per surface, item
verbatim, where it lives, and what it opens.
```

## 🔝 The top bar — the primary nav

The row under the brand lockup (labels render from 1280 px up; below that
the icons carry tooltips, and whatever no longer fits collapses into
the **More** dropdown instead of wrapping or scrolling — **About
AnatoLab** rides that dropdown at every width).

| item | where | what it opens |
| --- | --- | --- |
| **Study Hub** | the primary nav | `/overview` — the live 3D body with depth and view controls, and every study tool beside it |
| **3D Atlas** | the primary nav | `/atlas/body` — the real-body stage, region cards, the structure tree |
| **Explorer** | the primary nav | `/explorer` — the fullscreen immersive 3D body: search, filter, hide, isolate |
| **Quiz Center** | the primary nav | `/quiz` — every quiz mode, the studio, the daily challenge |
| **Physiology Lab** | the primary nav | `/physiology` — the 81 labs hub |
| **Clinical** | the primary nav | `/clinical` — bedside pearls, the viva console, the walk-the-patient cases |
| **Lessons** | the primary nav | `/lessons` — guided lessons & lectures: read the theory, then test it |
| **Study Plan** | the primary nav | `/study` — the plan generator, the concept map and the AI study desk |
| **Classroom** | the primary nav | `/classroom` — the live case rooms |
| **Progress** | the primary nav | `/progress` — mastery, streaks, study history |
| **Docs** | the primary nav | `/docs` — the full in-app guide |
| **About** | the **More** dropdown (every width) | `/about` — the story, the sources, the methodology |

## 🎛️ The top-bar quick controls

The right end of the top bar (every one reachable on every page):

| item | where | what it opens |
| --- | --- | --- |
| **Search structures, topics…** | the magnifier (or `Ctrl/⌘ + K`, `/`) | the search palette — structures, topics, pages, the Go-to list |
| **Bookmarks** | the bookmark icon | the saved-structures collection (its own dialog) |
| **Appearance** | the three-swatch palette icon | the theme catalog, fonts, light/dark, Randomize |
| **Accessibility** | the accessibility icon | the quick accessibility popover (font size, contrast, motion…) |
| **Settings** | the gear | the Settings dialog (the seven tabs below) |
| **Open in new window** | the external-link icon (the desktop shell only) | detaches the current view to its own OS window on the other monitor |

## 🧭 The Study Hub — the study tools

The **Study tools** rail beside the Study Hub's live 3D body (`/overview`);
the atlas's **Study tools** button opens the same rail in a new tab. Each
tool focuses the structure picked on the live body:

| item | what it runs |
| --- | --- |
| **Guided tour** | a five-structure narrated walk with camera focus |
| **Study path** | the graded spaced-repetition walk through the view's tree |
| **Trace the circuit** | a vessel circuit stop by stop — first-try scored |
| **Dermatome & myotome map** | the interactive segmental territory chart, front and back |
| **Walk the patient** | presentation, localize in 3D, trace, then a graded diagnosis |
| **Embryology timeline** | grow the body plan on the continuous 4D scrub (weeks 1→41, crown–rump readout) |
| **Kinesiology lab** | movement presets walking the prime movers with O/I readouts, documented ROM arcs and lever arms |
| **Author a case** | the instructor's patient-bundle desk on the case schema |
| **Structure card** | the full reading card of the selected structure |

## 🫀 The atlas workspace

Under the breadcrumb on `/atlas/body` and `/atlas/:system`:

| item | where | what it opens |
| --- | --- | --- |
| **Whole Body** + the 11 system pills | the pill bar under the breadcrumb | the whole-body stage / a system's own view (`?tab=`, deep-linkable) |
| **3D Model** | the workspace tab list | the real-mesh stage with the viewer control bar (`?tab=model`) |
| **2D Diagram** | the workspace tab list | the system's interactive medical illustration (`?tab=diagram`) |
| **Real Figures** | the workspace tab list | the system's openly licensed plates, hot-linked and credited (`?tab=figures`) |
| **Study tools** | beside the tab list | the Study Hub tab in a new tab (the same nine tools) |
| **Show sidebar** | beside the tab list (when collapsed) | the structure tree back |

The viewer control bar beneath the 3D canvas carries its own surface —
X-ray, cross-sections (with pinned notes and calipers), the living
atlas, pathology overlays with the stage slider, custom labels, the
radiodensity view, proportions (adult / child / infant), the advanced
overlays (fascial planes with the corridor check, fetal shunts with the
flow calibration, the thirteen-variant variations picker, the lymphatic
map, the micro-lymphatic capillaries, the palpable landmarks, natural
asymmetry, the trauma overlay with the healing-arc slider, the cranial-
nerve tracer with branching and anastomoses, the historical true-scale
toggle) and the errata reporter — cataloged on
{doc}`the atlas guide </guide/atlas>` and
{doc}`the advanced overlays page </guide/advanced-atlas>`.

## 🎓 The Quiz Center hub (`/quiz`)

The mode cards, in the hub's order:

| item | what it opens |
| --- | --- |
| **Daily challenge** | `/quiz/daily` — the 10-minute mixed quest (the streak badge rides the card) |
| **Target my weaknesses** | `/quiz/daily?mode=weak` — the adaptive drill over your three lowest-mastery systems |
| **3D Identification** | `/quiz/id3d/:system` — click the structure on the live model |
| **MCQ Bank** | `/quiz/mcq/:system` — the 5,341-question bank with teaching explanations |
| **Flashcards** | `/quiz/flashcards/:system` — SM-2 spaced repetition |
| **Microanatomy** | `/quiz/microanatomy/:system` — identify-the-tissue rounds over real slides |
| **Mock Exams** | `/quiz/exam/:blueprint` — the timed blueprints |
| **Cross-Section Quiz** | `/quiz/crosssection` — match 2D MRI/CT slices to their 3D plane |
| **Teach-Back Voice Mode** | `/quiz/teachback` — explain aloud; the key terms are checked |
| **3D Model Recall** | `/quiz/recall3d/:system` — name the structure at a random angle |
| **Image Occlusion** | `/quiz/occlusion/:system` — hide regions of the 2D diagrams for active recall |
| **Quiz studio & printed exams** | `/quiz/studio` — compose any run; print, store and grade paper exams |
| **Practice by system** | the systems grid below the cards | any mode for any system |
| **General & Applied Science** | its own highlighted card | `/quiz/mcq/general` — the cross-cutting science deck |
| **Timed mock exams** | the exams section | the four authored blueprints + the Custom Mock |

## 📡 The classroom surfaces (`/classroom`)

| item | where | what it opens |
| --- | --- | --- |
| **Host a room** | the entry card | the presenter's lobby — **Open a room** generates the six-letter code |
| **Join a room** | the entry card | the class-code form (or the join link / QR plate fills it — a guest link can carry another institution's relay + token) |
| **Stage a case** | the presenter's panel | the case picker — the room walks the one you pick |
| **Next phase** | the presenter's panel | advances every follower through the case phases |
| **Live tools** | the tools card (the wrench) | the shared 3D stage + the laser, pins, race, breakouts, replay, tutoring, peer review, discussion and concept-map panels — see {doc}`the classroom tools page </guide/classroom-tools>` |
| **Ghost mode** | the presenter's panel | invisible observation — instructor-account gated, roster-hidden |
| **Class dashboard** | the presenter's panel | the per-system accuracy heatmap, lab completion and the at-risk list, exportable as CSV |
| **Class roster** | the lobby | the CSV import / typed roster |
| **Grade ledger** | the room panel | every graded pick, on every tab — export as CSV |

## ⚙️ The Settings dialog (the gear)

The vertical-tab console — seven tabs:

| tab | what lives there |
| --- | --- |
| **General** | behaviour (language, mouse hints), export density, age confirmation, the appearance summary, the content snapshot, the keyboard map |
| **Accessibility** | the display switches, the cognitive-load focus mode, the sign-language overlay and video pack, and the interaction profiles (switch control, eye tracking, the 3D structure explorer with its vibration channel) |
| **3D Model** | the body model, the whole-body source, render quality, the WebGPU switch, camera speed, organ transparency, X-ray-by-default, the highlight colour, the model library |
| **Animations** | the motion console — the masters, the transition vocabulary, the decorative families, the simulation speed |
| **Reading Voice** | narrator profiles, speed, the voice list |
| **SEO** | indexing controls, the shipped robots.txt / sitemap.xml, the live meta tags |
| **Data** | export/import/reset, the offline plate cache and system packs, diagnostics, snapshots, the deck exports, the interoperability exports (FHIR export + push, the vault), the end-to-end encrypted WebDAV sync, the background-sync queue warning, install-as-app |

Every row of every tab — control shape, options, default — is cataloged
on {doc}`the settings reference </reference/settings-reference>`.

## 📲 The installed app's shortcuts

The PWA / installed app's long-press (or right-click) menu:

| item | opens |
| --- | --- |
| **3D Atlas** | `./index.html#/atlas/body` — the whole-body atlas |
| **Physiology Lab** | `./index.html#/physiology` — the labs hub |
| **Quiz Center** | `./index.html#/quiz` — the quiz hub |
| **Flashcards due** | `./index.html#/quiz/daily` — today's mixed drill, overdue cards first |

## 🔍 The search palette (`Ctrl/⌘ + K`)

Two modes: **Search** (the default) and **Ask** — type a leading `?` or
flip the mode chip and the palette ranks its own structure index against
plain-word questions ("what pumps blood"), labelling each match with its
score; with a configured local AI endpoint the top matches also ride an
**AI suggestion** row (nothing is contacted without one, and the footer
says so). The Search-mode groups, top to bottom:

| group | what it lists |
| --- | --- |
| **Quick actions** | the one-tap commands — open the whole-body atlas, start an ID-in-3D quiz, start a flashcard deck, toggle the 3D labels, flip the light / dark theme, test the reading voice, stop the voice |
| **Structures** | every card in the atlas, by name or Latin |
| **Systems** | the eleven system entries |
| **Physiology labs** | the 82 labs by title |
| **Study tools** | the nine special surfaces — the cross-section quiz, teach-back, 3D recall, image occlusion, the historical-instruments museum, the block-face viewer, the concept map, the AI study desk and the learning-analytics desk |
| **Go to** | every route by its name — the ten primary tabs plus the curriculum coverage, the DICOM viewer, the docs and the about page |

No feature hides behind a hidden gesture — if it has a route, the palette
lists it.
