# The settings reference — every row of every tab

The Settings dialog (the gear in the top bar) is a vertical-tab console:
a fixed section sidebar on the left, the active section's content on the
right. Every row below is verified against the app's own settings
surfaces — the label verbatim from the interface dictionary, the control
shape, the options, and the default the app ships.

```{admonition} TL;DR
This page catalogs all **seven tabs** of the Settings dialog — General,
Accessibility, 3D Model, Animations, Reading Voice, SEO and Data — every
row with its label, control shape, options and default. The top-bar
popovers (appearance, accessibility) carry the same switches as their
tab counterparts; the quick surfaces are noted where they exist.
```

## 🧭 General

| row | control shape | options | default |
| --- | --- | --- | --- |
| **Language** | a 3–4-column chip grid (14 languages) | English · العربية · Español · Français · Deutsch · Português · Italiano · Русский · 中文 · 日本語 · 한국어 · Türkçe · हिन्दी · اردو — each chip badged `100%` or `core` | English |
| **Mouse hints over the 3D canvas** | a button — *Show hints again* | restores the dismissible overlay that teaches drag-to-rotate, right-drag-to-pan and scroll-to-zoom | the hints show once per browser |
| **Image export DPI** | a 7-step button ladder | 96 · 150 · 192 · 288 · 384 · 600 · 720 (also stamped into the PNG's pHYs chunk) | **192** |
| **Age confirmation** | a button — *Change (N)* or *Set age* | re-opens the entry interview; some organ systems are age-sensitive | asked once at entry |
| **Appearance** (a read-only snapshot) | three tiles — Theme · Font pairing · Text scale — plus a *Change theme* button | the button opens the toolbar palette popover | theme **Clinical**, font **Modern**, scale 100 % |
| **Content library** | four stat tiles | anatomy structures · physiology labs · quiz questions · flashcards — the live `stats.json` counts | — |
| **Keyboard shortcuts** | a six-row map + the *All shortcuts (?)* button | the atlas/lab keys; the button opens the full cheatsheet overlay, which carries the **keyboard profile** picker (Default · One right hand · Vim) and per-profile **Customize** remapping | — |

## ♿ Accessibility

The display switches ride both this tab and the top-bar accessibility
popover; the interaction profiles live only here.

| row | control shape | options | default |
| --- | --- | --- | --- |
| **Font size** (Text size) | a stepper — `A−` / `A+` / `1×` reset | 87.5 % → 140 % in five steps, the whole UI scaling | 100 % |
| **High contrast** | a toggle | swaps the pure black-on-white palette in/out | off |
| **Readable font** | a toggle | dyslexia-friendly letter shapes, tuned per script — Latin spacing, Arabic/Urdu ligatures kept intact, taller CJK line heights, Devanagari word spacing | off |
| **Colour-blind-safe palette** | a toggle | deuteranopia-friendly tissue colours in 3D and diagrams | off |
| **Large focus rings** | a toggle | stronger keyboard focus indicators | off |
| **Reduce motion** | a toggle | minimizes animations and transitions (your OS reduce-motion engages it too) | off |
| **Focus mode** (under *Cognitive load*) | a toggle | hides non-essential overlays and presents information in smaller, sequential chunks — the decorative 3D overlays go quiet and the quiz cards get larger sequential spacing | off |
| **Sign language overlay** (under *Sign language*) | a toggle | plays your own imported sign-language interpretation clips picture-in-picture for the focused structure — none ship with the app | off |
| the video manager (under *Sign language*) | **Import videos** / **Remove all videos** + the stored count | MP4 or WebM clips named after a structure id (`heart.mp4`), up to 60 MB each, 80 clips, stored in the device's private file system | — |
| **Switch control** | a toggle | single-switch scanning — a highlight ring walks the interactive elements on a timer; `Space`/`Enter`/click/gaze-dwell activates; `Esc` exits | off |
| **Scan interval** | a 3-button row (disabled until Switch control is on) | Fast (800 ms) · Normal (1,200 ms) · Slow (1,800 ms) | Normal |
| **Eye tracking** | a 3-button row | Off · Dwell (dwell-to-select over gaze targets) · Dwell + orbit (plus the gentle gaze-rest orbit nudge on the 3D canvas) | Off |
| **3D structure explorer** | a button — *Open the explorer* | the audio-haptic 7×7 tactile grid over the live model; the button disables with an honest "open a 3D view first" note when no viewer is live | — |
| **Vibration feedback** (under the explorer row) | a toggle | phone vibration pulses while exploring — the Vibration API channel, its own switch, on until the app session ends | off |

## 🧍 3D Model

| row | control shape | options | default |
| --- | --- | --- | --- |
| **Body model** | a radio group (Both / Female / Male locked below the content-age threshold) | Both (two complete figures side by side) · Female · Male | **Male** |
| **Whole-body 3D source** | a radio group | the NIH/HRA reference bodies (runtime download) · the AnatoLab Core Atlas (offline, instant) | Core Atlas |
| **Render quality** | an 8-button grid | Auto · Low · Medium · High · Ultra · Extreme (3× supersampling) · Cinematic (3.5× + 8K shadow maps) · Hyper (4×) | **Auto** |
| **WebGPU renderer** | a toggle + the adapter probe line | the WebGPU backend with the environment-map pipeline and the GTAO ambient-occlusion pass (armed at the same high/ultra-plus tiers the WebGL composer gates its own post at); the probe reports the adapter's verdict and vendor; WebGL stays the default | off |
| the compute line | a read-only note | multi-threaded simulation pools (SharedArrayBuffer) or the single-threaded fallback — whatever this platform allows | reported live |
| **Camera speed** | a 3-button grid | Slow · Normal · Fast — the cinematic focus-flight duration | **Normal** |
| **Organ transparency** | a slider | 10–100 % in 5 % steps (the global organ opacity) | **100 %** |
| **X-ray by default** | a toggle | open the atlas viewer in see-through mode | off |
| **Selection-highlight colour** | a swatch row + a free-form colour picker | the six curated swatches (study yellow, coral, teal, orange, green, violet) + custom | study yellow |
| **Model library** | an info card + six deep links | the bundled BodyParts3D source, the in-app public-domain NIH specimens, and six curated NIH 3D entries (heart, normalized heart, kidney, stroke, lumbar, femur) opening in the NIH viewer | — |

## ✨ Animations

| row | control shape | options | default |
| --- | --- | --- | --- |
| **Flashcard flip** | a toggle | the animated 3D flip (off = a flat crossfade) | on |
| **Reduce motion** | a toggle | the same switch as the Accessibility tab | off |
| **Interface transitions** | a toggle | animated page/section exchanges (off = instant swaps) | on |
| **Duration** | a slider (disabled while transitions are off or reduce-motion is on) | 150–600 ms in 10 ms steps | **300 ms** |
| **Stagger** | a slider | 0–150 ms in 5 ms steps — the per-child delay of staggered entrances | **50 ms** |
| **Easing** | a 2-column button grid | Standard · Entrance · Snappy · Smooth | **Standard** |
| **Effect style** | a 4-column button grid | Slide · Fade · Zoom · Flip · Blur · Rise · Fold · Glow | **Slide** |
| **Motion intensity** | a 3-button ladder + a slider (0.5–1.5 × in 0.1 steps) | Subtle (×0.5) · Standard (×1) · Dramatic (×1.5) | **Standard (×1)** |
| **Live effect preview** | a two-panel stage + a Play button | replays the composed effect continuously — the preview shows what the settings do | — |
| **Focus flights** | a toggle (disabled under reduce-motion) | the cinematic 3D focus flights (off = instant cuts) | on |
| **Skeleton shimmer** | a toggle | the loading skeleton's sweep atoms | on |
| **Lab ambient sweeps** | a toggle | the lab deck sweep, rail live-dots and glow pulses | on |
| **Brand micro-beats** | a toggle | the brand heartbeat and other micro flourishes | on |
| **Simulation speed** | a 4-button row | 0.5× · 1× · 1.5× · 2× — the physiology labs' default playback speed | **1×** |

## 🗣️ Reading Voice

| row | control shape | options | default |
| --- | --- | --- | --- |
| **Reading style** | a button grid | Natural · Warm · Bright · Calm · Narrator · Lively · Gentle · Scholarly · Crisp · **Custom** (hands control to the raw sliders) | **Natural** |
| **Reading speed** | a slider + a reset-to-1.00 button | the rate; dragging it switches the style to Custom | 1.00 |
| **Voice pitch** | a slider + a reset-to-1.00 button | 0.5–1.5, 1.00 the natural voice | 1.00 |
| **Volume** | a slider | read-aloud loudness, 100 % the engine's full level | 100 % |
| **Natural pauses** | a toggle | a short pause after `. ! ?`, longer after colons and paragraph breaks | on |
| **Narrator profiles** | a profile card list (14 + none) | Professor Hale · Dr. Reyes · Maya · Sam · Grandpa Elias · Dr. Elena Ivory · June Palmer · Theo Marsh · Iris Vale · Noor Haddad · Nova · Atlas · Sage · Wren — each pairing a preferred engine voice with its own pace and pitch, with a per-profile preview | no profile |
| **Reading voice** (the person) | a grouped list + a gender filter | Browser default, or Any / Female / Male with HD · Google · Microsoft engine badges and a per-voice preview | Browser default |
| **Voice engines** | the grouped list itself | whatever this browser's speech synthesis ships (empty until first use — see {doc}`troubleshooting </reference/troubleshooting>`) | — |

## 🔎 SEO

| row | control shape | options | default |
| --- | --- | --- | --- |
| **Search engine indexing** | a toggle | on = `index, follow`; off = `noindex, nofollow` (the live meta tag; a static host's robots.txt/sitemap must be updated at hosting time to fully block crawlers) | on |
| **SEO assets** | two links | the shipped `robots.txt` and `sitemap.xml`, opened as served | — |
| the meta readout | a read-only line | the live `meta robots` value + the canonical origin | — |

## 🗄️ Data

| row | control shape | what it does |
| --- | --- | --- |
| the storage indicator | a read-only line | "Stored locally: ~N KB of ~5 MB · last backup date (or none yet)" |
| **Export** | a button | everything (progress, preferences, decks, notes) as one backup file |
| **Import** | a button + a file picker | the same file back in on another machine |
| **Reset all** | a two-step button (armed label → click again, 3 s window) | erases all local study data — deliberately |
| **Offline plates** | a *Download* button with a live progress label + a *Clear* button | pre-caches every hot-linked plate (figures, diagrams, slides) into the Cache API; the counter names cached/total |
| **Offline system packs** | an 11-row per-system grid (each with a cached badge and its own Download) + **Download all** + *Clear* | pre-caches each system's GLB + anatomy bundle + quiz bank (33 files for all eleven); failures list per file and a partial pack still works |
| **Local error diagnostics** | a counter + *Download* / *Clear* | the privacy-clean error breadcrumb as a local file; nothing is ever uploaded |
| **Progress snapshots** | a restore-button row | the automatic progress snapshots, restorable by date |
| **Spaced-repetition decks** | two buttons | the whole library (every system, all three deck kinds) as one Anki-importable **CSV** or a real **.apkg** package (review history included — one `revlog` row per reviewed card) |
| **Interoperability exports** | three buttons | **Export all lab data as FHIR** · **Obsidian vault export** · a link to the **BIDS export** (in the DICOM viewer) — see {doc}`interoperability </guide/interoperability>` |
| **Push to your FHIR server** | the FHIR server URL + an optional access token + **Push to server** / **Save target** | pushes the same FHIR R4 bundle to a FHIR server you trust with one POST (the token rides as the Bearer header); the target and the token are stored on the device only; nothing is sent until the button is pressed |
| **Sync (end-to-end encrypted)** | the WebDAV folder URL + username + password + an encryption passphrase, then **Push** / **Pull** (pull is two-step) | moves the whole local study state to your own WebDAV endpoint as one PBKDF2 + AES-GCM encrypted snapshot — the server never sees plaintext; nothing is automatic, and the last-sync stamp rides below the buttons |
| the background-sync warning | an alert row (appears once the classroom queue has failed rows or dead letters) | the stopped-after-five-retries message count with **Retry now** (re-attempts delivery) and **Clear failed messages** (empties the dead-letter list) |
| the DICOM worker line | a read-only note | whether DICOM parsing runs in background workers or on the main thread |
| **Install app** | a button | the PWA install prompt (hidden once installed) |

```{note}
Everything above persists on the device in one store (`al-prefs` for the
preferences, the local storage family for the data) and rides the
Settings → Data export — see
{doc}`the offline & desktop guide </guide/offline-desktop>` for where
each kind of data lives.
```
