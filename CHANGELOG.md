# Changelog

All notable changes to **AnatoLab** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com),
and this project adheres to [Semantic Versioning](https://semver.org).

## [0.2.0] - 2026-12-21

### Added

**The atlas & 3D engine**

- **Fascial-plane explorer**: The atlas toolbar gains a surgical toggle that renders translucent fascial sheets (investing cervical, pretracheal, carotid sheath, Scarpa's, rectus sheath, transversalis, iliotibial tract, fascia lata, thoracolumbar, Gerota's) with a corridor picker that highlights the structures each plane encloses.
- **Fetal-circulation shunt animator**: A cardio toolbar switch drives live particle streams through the fetal route (umbilical vein → ductus venosus → IVC → foramen ovale and ductus arteriosus → aorta → umbilical arteries), pulsing the three shunt structures on arm.
- **Lymphatic macro-view**: A dedicated overlay draws the node stations (cervical, axillary, mediastinal, celiac, para-aortic, mesenteric, pelvic, inguinal) as glowing chains and maps the drainage of each of the 11 systems to its nodal beds, dimming the beds that do not drain the active system.
- **Anatomical-variations toggle**: Seven staged variants — absent palmaris longus, superficial radial artery, accessory renal artery, situs inversus, persistent left SVC, retroaortic left renal vein, bile-duct variant — each swaps in variant geometry with its prevalence and clinical note.
- **Cranial-nerve pathway tracer**: All twelve nerves with origin, targets, modalities, lesion signs and a step-through course on the live nervous-system model, keyboard-navigable.
- **Historical medical instruments 3D archive**: Eight procedurally modeled instruments (Laennec's stethoscope, binaural stethoscope, Sims speculum, trephine, trocar with cannula, obstetric forceps, aural speculum, ophthalmoscope), each mapped to the anatomy it interacts with, at `/atlas/museum`.
- **Micro-CT / histology block-face viewer**: A reconstruction bridge between the macro atlas and the microscopy stage — real histology plates stacked as a block-face volume with a depth-sweep slider, at `/atlas/blockface`.
- **Audio-haptic 3D structure explorer**: A keyboard-driven tactile grid over the body (stereo pan by side, pitch by height, volume by depth, gamepad haptics) so screen-reader users can browse the model without raycasting — Settings → Accessibility.
- **WebGPU renderer (beta) with the environment-map pipeline**: The previously WebGL-only PMREM environment pass now ships for the WebGPU backend (`three/webgpu`), opt-in from Settings → 3D Models with an honest capability probe; WebGL remains the default.
- **Multi-monitor desktop support**: A detach button (desktop shell only) opens any view — the 3D atlas, the quiz desk — in its own OS window on the other monitor, with both windows sharing one local origin and one classroom relay.
- **SharedArrayBuffer compute pool**: Multi-threaded particle-integration compute when the host is cross-origin isolated, with the identical single-threaded implementation as the fallback.

**Accessibility & inclusivity**

- **Per-script dyslexia-friendly fonts**: the readable-font override is now script-aware — Arabic and Urdu keep their ligatures (word-spacing only, no letter-spacing), CJK gets tuned line-heights with its own system stacks, and Devanagari rides word-spacing — each stack re-asserted over every font pairing.
- **Dedicated focus announcer**: a polite live region now says WHICH structure the atlas focused (not just "loading…") — the same debounced feed drives the sign-language picture-in-picture.
- **Sign-language video overlays**: bring-your-own interpretation clips (MP4/WebM) import into on-device storage and surface as a draggable picture-in-picture for the focused structure's key terms; nothing ships in-repo and nothing uploads.
- **Cognitive load reduction mode**: a new Settings → Accessibility switch hides decorative overlays, flattens elevation effects and spaces quiz options into smaller sequential chunks — the forced-colors outlines survive.
- **Mobile haptic feedback**: the audio-haptic 3D structure explorer pulses the phone's Vibration API on probe activation and structure cycling, beside the existing gamepad rumble.
- **Automated accessibility CI**: an axe-core sweep of the key routes (WCAG 2.1 A/AA, serious-and-critical gate) runs in CI on every PR, alongside the author self-audit and the documented external-review pipeline.

**Anatomical accuracy & the 3D engine**

- **Public per-mesh position API**: `worldPositionOfSid` / `screenProjectionOfSid` resolve any structure's live anchor and screen position — the classroom's shared pins now carry true geometric projections and render as live markers on every stage.
- **WebGPU ambient-occlusion parity**: the WebGPU backend now runs its own GTAO-based post pass at the same ultra tiers as the WebGL SSAO — depth perception no longer separates the two renderers.
- **Custom persistent 3D labels**: user-authored labels pin to structures, save to the local profile, and toggle with the pin pool.
- **Staged pathology progression**: the atheroma and hypertrophy overlays grow with a 0–1 stage slider (deterministic plaque fields, interpolated ventricular remodeling).
- **Trauma overlay library**: femoral midshaft fracture and ACL tear models stage through the four healing phases (inflammation → soft callus → hard callus → remodeling) on a timeline slider.
- **Palpable-landmarks overlay**: fourteen clinical surface landmarks (McBurney's point, the sternal angle, the radial pulse point, …) project onto the skin envelope with their clinical notes.
- **Natural-asymmetry toggle**: population-level bilateral asymmetry (right hepatic lobe dominance, kidney height variance, dominant-side forearm volume) beyond perfect procedural symmetry.
- **Micro-lymphatic networks**: the lymphatic macro-view grows procedurally generated capillary sprays per station bed.
- **Expanded anatomical variations**: the Circle of Willis set (fetal configuration, posterior-communicating hypoplasia, persistent trigeminal artery) plus musculoskeletal variants (cervical rib, lumbar rib, os acromiale).
- **Cranial-nerve branching patterns**: probabilistic branch trees, anastomoses and per-nerve variants join the tracer's step-through course.
- **Radiodensity-aligned tissue shading**: a CT-like grayscale HU-informed view aligns the 3D atlas visually with the DICOM slice viewer.
- **Demographic proportional profiles**: Adult / Child / Infant toggle the body's proportional relationships (head-to-body ratio, limb scales) as illustrative pediatric proportions.
- **Kinesiology range-of-motion constraints**: documented joint ranges clamp the movement lab with lever arms and pull vectors.
- **Fascial-plane corridor checks**: each plane's documented tolerance range meets the live measured distance between its boundary structures.
- **Historically scaled instruments**: the museum archive renders at true museum dimensions with an era toggle.
- **Fetal-shunt flow calibration**: the shunt animator's particle speeds derive from vessel-caliber classes.
- **Community anatomy errata tool**: structure-tied reports with mesh coordinates draft locally and open a prefilled repository issue.
- **Embryology 4D timeline**: the staged timeline becomes a continuous scrub through interpolated growth (crown-rump readouts, structure fade-ins, milestone narration).
- **Radiology correlation viewer**: the DICOM page correlates its slice stack with the procedural 3D cross-section at the same anatomical level, sliders synced both ways.
- **Offline histology plate pack**: twelve original schematic plates ship in-repo; a failed remote micrograph substitutes its schematic with an honest badge — the block-face viewer and histology stage work fully offline.
- **Comparative anatomy module**: authored human-versus-canine/feline/porcine comparisons per covered system, as study tables on the atlas.
- **Surgical procedure guides**: seven step-through procedures (tracheostomy, cricothyrotomy, appendectomy, carotid exposure, chest tube, hernia repair, radial cannulation) with landmarks, risks, instrument links and read-aloud.

**Physiology labs**

- **3D body overlays for the labs**: A per-topic overlay layer animates the lab's own 3D stage — the renal-clearance dial simulator (filter/reabsorb/secrete bead kinetics through the nephron), the sarcomere sliding-filament model (ATP- and calcium-driven), GI migrating-motor-complex sweeps and peristalsis, the endocrine circadian clock with gland pings, the alveolar surfactant compliance model (Laplace law), Einthoven's triangle and the vector loop projected on the live torso, the synaptic vesicle-release particle sim, the thermoregulation heat-map shell, and the pharmacokinetics ADME body heat-map.
- **Mammalian neuron action-potential model**: The action-potential lab gains a species comparison card — a Wang–Buzsáki fast-spiking interneuron ODE (RK4, Q10-corrected gating) beside the classic squid Hodgkin–Huxley, with peak, duration and rise-rate metrics on one chart.
- **Interactive Davenport nomogram**: The acid-base lab gains a draggable pH–bicarbonate diagram with iso-PCO2 curves, the metabolic band and live disorder classification wired back into the lab's parameters.
- **Pharmacokinetic drug-interaction simulator**: The ADME body heat-map gains competitive enzyme inhibition ([I]/Ki), enzyme induction, baseline-versus-inhibited concentration curves with live Cmax/AUC readouts and an honest verdict chip.
- **Multi-organ integration lab**: A new lab couples the respiratory and cardiovascular chains (rate ↔ PCO2 ↔ pH ↔ MAP) so changing one system's parameters moves the other live.
- **Local biometric import**: Apple Health exports, Google Fit takeouts and generic CSVs parse on-device and drive the cardiac benches' parameters from the learner's own resting heart rate.
- **Student lab cloning**: any shipped lab clones into an editable student copy (title, parameter ranges, custom scenarios), saved under "My labs" alongside the instructor-authored ones.
- **Randomized stress scenarios**: eight authored physiological stressors (hemorrhage, dehydration, hyperthermia, hypoventilation, anemia, thyrotoxicosis, systemic vasodilation, exercise demand) apply deterministically and ask the student to stabilize — with a reveal and normal-band grading.

**Quizzes, study & AI**

- **Cross-sectional anatomy quiz**: Rounds match 2D slices (produced by the model's own clip plane) to their plane and identify the sectioned structure — `/quiz/crosssection`.
- **Teach-back voice mode**: Record an explanation of any structure; local speech recognition checks the key anatomical terms from its own card, with a full self-check fallback for browsers without speech APIs.
- **Spaced-repetition 3D model recall**: The model rests at a random angle and the card asks for the structure from memory (reverse mode flips it), scheduled by SM-2 — `/quiz/recall3d/:system`.
- **Flashcard image occlusion**: Draw occluders over the 2D diagrams for active recall, with per-structure SM-2 grading — `/quiz/occlusion/:system`.
- **Anki image-occlusion export**: 3D snapshots and occluded diagrams export as real `.apkg` decks with media, occluder overlays and cloze fields.
- **Concept map auto-generator**: A visual graph of the studied structures (size by activity, color by mastery, edges from part-of/related anatomy links) — `/study/conceptmap`.
- **AI study desk**: Locally generated clinical vignettes and natural-language queries over the 707 structure cards through the user's own model endpoint (Ollama-style), with a fully offline structured fallback and a plain privacy statement — `/study/ai`.
- **Predictive failure analytics**: An at-risk score over overdue SM-2 cards, weak structures, velocity and inactivity, each signal linked to the tool that fixes it — `/progress/analytics`.
- **Competency milestone tracking**: Activity mapped to ACGME / CanMEDS competencies with evidence levels.
- **Per-question history in the concept map**: every answered question logs a capped event (verdict, response time, difficulty, mode), and the concept map derives "missed" edges from it — specific question weaknesses appear on the graph with their own toggle.
- **Dynamic difficulty adjustment**: an adaptive band moves each MCQ run's difficulty toward ~70% success, honoring response time; a run-config toggle owns it.
- **Socratic hint ladder**: three progressive card-grounded hints (orientation → relationship → mechanism) precede every reveal, answer names sanitized out.
- **Local achievements & study streaks**: twelve on-device medals with progress bars and the daily-challenge toast strip — no cloud, no streak uploads.
- **Anki review history**: the `.apkg` export now writes each card's review history (revlog rows) beside its live SM-2 schedule, so spaced repetition continues seamlessly in the desktop app.
- **Vignette difficulty tiers**: the AI study desk composes board-style vignettes at three selectable tiers (basic-science mechanism through clinical-management framing), model-backed or template-fallen-back.
- **Voice navigation extensions**: "show me <structure>", "switch to <lab>" and parameter-setting phrases join the voice navigation grammar.

**Classroom & collaboration**

- **Live 3D laser pointer**: The instructor's clicked structure pulses on every screen in the room.
- **Real-time shared 3D pins**: Every participant drops live, seat-attributed pins that focus their structure on all screens.
- **Breakout rooms**: The presenter splits seats into sub-rooms (round-robin, stable codes), broadcasts the case to all rooms and recalls everyone; direct data channels carry the rooms end-to-end encrypted when the WebRTC transport is enabled.
- **Multiplayer anatomy relay race**: Teams answer in turn under a configurable timer, with a shared scoreboard, time bonuses and per-seat contribution from the ledger.
- **Session recording & replay**: The instructor's exact camera moves, selections and pins are recorded, exportable and replayable — with an optional quiz overlay for asynchronous classes.
- **TURN server integration + WebRTC transport**: Opt-in user-hosted TURN/STUN servers with an RTCDataChannel room transport (signaling over the existing relay), for strict symmetric NATs.
- **Anonymous peer tutoring matching**: Complementary-mastery pairing over the grade ledger, handles only.
- **Student-authored case peer review**: Student cases join a review desk with an automatic rubric (localization exists, options are plausible, the explanation teaches) and peer grading.
- **Offline classroom queue**: Outbound answers hold in an IndexedDB outbox while the room link is down and flush automatically on reconnect (with the Web Background Sync tag registered where available).
- **Threaded classroom discussions**: anchored to a structure or lab scenario — posts, indented replies, votes and presenter moderation, with late joiners replaying the board.
- **Instructor dashboard**: class-wide per-system heatmaps, lab completion rates and an at-risk list with reasons, exportable as CSV.
- **Instructor ghost mode**: instructors join invisibly (account-gated) to observe seats, laser usage and pins without appearing in the roster.
- **Cross-institution guest links**: the join link and QR carry a relay URL plus token, so a guest lecturer's room links across institutions through one shared relay.
- **Direct peer-to-peer classroom transport**: WebRTC data channels now run without any TURN server (LAN-first), with public STUN and user-hosted TURN as the remaining options for strict NATs.
- **Collaborative concept map**: a shared spatial board where every seat's nodes and edges live-sync with per-seat colors, presenter-authoritative.

**Platform, data & interoperability**

- **FHIR R4 export**: Lab readings and completions export as a FHIR bundle of Observations and DiagnosticReports.
- **Obsidian / Notion vault export**: Labs, bookmarks, quiz history and cases as a Markdown vault ZIP with hot-linked images.
- **BIDS dataset export**: The bundled DICOM sample series as a BIDS-layout dataset (original `.dcm` payloads, BIDS-compliant naming and sidecars).
- **WebWorker DICOM parsing**: File parsing runs in a two-worker pool off the main thread, with a graceful main-thread fallback.
- **Switch-control scanning**: A single-switch accessibility profile with a configurable scan interval and an on-screen switch.
- **Eye-tracking integration**: Dwell-to-select and gaze-driven orbit on the pointer-gaze source, with the vendor bridge auto-detected when present.
- **High-contrast Paper (e-ink) theme**: Pure black-on-white with no gradients, shadows or translucency — the 26th theme.
- **Desktop window state**: Bounds and maximize persist between launches (sanity-checked against connected displays), and the first launch opens maximized.
- **Deep links**: The `anatolab://` protocol routes the app to any view from the OS, registered at install time on Linux.
- **Command palette study tools**: The palette reaches every new surface — the quiz modes, the museum, the block-face viewer, the concept map, the AI desk and analytics.
- **LTI 1.3 tool**: the classroom server mounts a full LTI 1.3 tool — OIDC login, RS256 launch validation with a nonce replay cache, deep linking and AGS score postback — opt-in for embedding inside learning management systems.
- **FHIR R4 push**: the lab-data bundle now pushes directly to a user-authorized FHIR server endpoint (bearer token stored on-device only) beside the existing download.
- **End-to-end encrypted state sync**: an optional, user-controlled sync to the learner's own WebDAV server — PBKDF2 + AES-GCM snapshots, explicit Push/Pull, nothing automatic.
- **Markdown 3D embeds**: the Obsidian/Notion vault export embeds each structure page's interactive 3D view as an iframe deep-link into the app's new embed mode (`?embed=1` hides the shell).
- **Natural-language command palette**: an Ask mode ranks structures locally and optionally routes the phrase through the user's own model endpoint.
- **Keyboard shortcut profiles**: default, left-handed and Vim-style profiles with live remapping ship through the central shortcut registry.
- **Outbox exponential backoff**: the offline classroom queue retries on a 15 s → 60 s → 5 min → 30 min → 2 h ladder with dead-lettering and visible failure warnings.

### Changed

- **The desktop packaging chain** now mirrors the full pipeline: `python3 scripts/gen-favicons.py && npm run build && node scripts/dereference-standalone.js && npx electron-builder --<os> --publish never` (one `public/logo.svg` generates the whole web favicon suite, the ≥256 px desktop icon, the installer icon and the transparent splash tile).
- **The Windows installer** is now assisted with an upgrade notice when it replaces an existing installation, and explicitly never deletes user data on uninstall.
- **The desktop server** tries port 4317 first and increments by one until it finds a free port (`ANATOLAB_PORT` pins it) instead of taking a random port.
- **The service worker** stamps its cache names with the release version and carries a background-sync handler for the classroom outbox.
- **The release pipeline** is sequenced: the tag now drives the verification gate → the web build → the draft release → the desktop matrix, and attaching never auto-publishes; the publish job runs only after every platform attached.
- **The README** is a short tour with the details in the documentation set — the badges row, the author section, the featured-projects table and the support QR front the page (nine guide and reference pages ship: study tools, advanced atlas, classroom tools, interoperability, accessibility, desktop app, downloads, menu reference, settings reference).

### Fixed

- **The packaged desktop apps (portable AND installer) crashed at startup with `ERR_MODULE_NOT_FOUND`** — the packaging manifest (electron-builder.yml `files:`) never listed `tools/ltiTool.mjs`, the LTI 1.3 tool that `desktop/server.mjs` imports, so the Electron main process died resolving the eager ESM import before the first window opened (the Windows dialog "A JavaScript error occurred in the main process"). Dev runs never saw the crash because they execute from the repo tree where the file is always present. The tool now ships in the asar, and `tests/desktop-package.spec.ts` builds the exact packaged file set and fails the suite if any vendored module a packaged `.mjs` imports goes missing again — it also pins the zero-runtime-npm-dependencies contract and the `node_modules` exclusion.
- **The multi-system-integration lab's perfusion step set its flow-animation speed factor outside the content contract** (`flowRate` 5 against the 0-4 maximum the lab-step schema allows) — the release quality gate rejected the whole tree on this one value; it is clamped to the contract maximum (4).
- **The WebGPU gating suite killed the whole CI run on Node 20 before a single test could run** (`ReferenceError: navigator is not defined`): three r170's WebGPU build evaluates `navigator.userAgent` at module scope (its WGSL pow()/diagnostic polyfill gates), Node only ships a `navigator` global from 21 upward, and the node test shim stubbed `self` but not `navigator` — so the suite stayed green on Node 22 dev machines (`.nvmrc`) and died in the Node 20 CI runners at collection time. The shim now stubs both (the stub carries no `gpu`, so the capability probe keeps its honest "unsupported" node verdict), and the gating spec asserts the shim's contract under a deleted `navigator` on any host, so the gap fails a local run instead of hiding until CI.
- **The release pipeline's changelog gate could never run from a fresh clone**: `.gitignore` excluded the whole `scripts/` directory, so `scripts/check-changelog.mjs` — and the desktop-build helpers `gen-favicons.py` / `dereference-standalone.js` — existed in working copies but never committed; the tag-driven Verify job failed with `MODULE_NOT_FOUND`. The sandbox-era ignore rule is gone and the scripts ship with the repository.
- **The release draft step matched the changelog heading by exact string** (`## [0.2.0]` alone) while the real heading carries its date (`## [0.2.0] - 2026-12-21`) — the match is now a versioned-prefix pattern, so the per-release notes are cut from the changelog instead of the step failing with "no [0.2.0] section" on an otherwise green run.
- **The desktop pipeline's last step could never flip the draft** (`gh release edit` → `failed to run git: fatal: not a git repository`): the publish job deliberately checks out no code, but `gh` resolves its target repository from `--repo`, `GH_REPO` or the working directory's git remotes — on the bare runner it fell back to `git` and died before touching the release, while every earlier `gh` call in the pipeline runs inside a checkout and never showed the gap. The job now sets `GH_REPO: <owner>/<repo>` explicitly, so publishing completes once every platform attached.
- **The stale Open Graph description and JSON-LD** undercounted the app by nearly two-thirds (257 structures / 359+ questions / 23 labs); every public number now comes from the script-counted census.
- **The multi-size ICO writer** silently shipped a single 16 px frame when the base render was the smallest size — the favicon generator now leads with the largest frame so every size embeds.
- **The service worker's** hard-coded cache names served the previous release's shell after a deploy.
- **The PWA manifest's** "Flashcards due" shortcut duplicated the Quiz Center's URL.
- **A leftover debug hook** exposed the live particle flow on `window` in production.
- **The Windows desktop icon rendered with a dark background**: one icon chain now generates every derivative (web suite, desktop `.ico`/`.icns`, Linux PNGs, the transparent splash) from the single brand mark on its teal tile — the two divergent generators were merged, and the splash's corner-sample alpha strip (which never fired on a rounded tile) was replaced by rendering the floating mark directly.
- **The adaptive MCQ dealer could crowd out the current band's own questions** when widening (a uniform shuffle over the merged pool); the pools now shuffle in priority order.
- **A corrupted same-version progress blob survived hydration** (the migrate path only runs on version mismatch) — the persist merge now re-checks every collection, so a half-written array can never crash the first answer.
- **The seeded shuffle's raw seed ladder dealt correlated streams** (a hundred consecutive seeds drew a third of an eight-card deck); the seed is now hashed (splitmix-style avalanche) before dealing — every seed owns an independent, still-deterministic stream.
- **The socratic hint ladder dropped the third related structure and the mechanism's second sentence**, weakening two rungs; both ride now.
- **The Playwright webServer command required a local bun install** (`bunx`) — `npx` serves the same build everywhere.
- **The SEO surfaces carried the placeholder origin** (canonical, share images, robots, the sitemap and all 707 generated pages); the real Pages origin regenerates from the SEO generator.
- **The MS tile and the 404 meta-refresh used root-absolute paths** that break under the project-page sub-path; both went relative.
- **The full issue log** ships with the delivery's audit documentation rather than this changelog; every fix above is verified against the tree, not the docs.

### Housekeeping

- Governance set completed: `SECURITY.md`, `KNOWN-ISSUES.md`, `FEATURE-MATRIX.md` (132 code-verified paths), `SECURITY-INSIGHTS.yml`, `CODEOWNERS`, Dependabot, and issue templates join the repository.
- The i18n audit passes at 4,524 leaves (English) × 14 languages; the new feature keys ship in English with per-key fallback while the translation pipeline owns localization.
- The documentation builds with `-W` (zero warnings) with mermaid wired via `sphinxcontrib-mermaid>=1.0`.

## [0.1.0] - 2026-12-06

### Added

- **Procedurally generated Cardiovascular 3D model**: The entire vessel tree is now generated from a single procedural
  baker (`"tools/bake-cardiovascular-glb.ts"`) instead of hand-patched GLB surgery. Every course (heart, aorta and arch
  branches, carotids, subclavian to radial/ulnar chain, iliac to tibial chain, venous return, visceral service, coronary
  tree, and conduction nodes) is authored against measured real-body anatomy. New real parts include the
  interventricular septum and SA/AV conduction nodes. The containment audit confirms all 41 cardiovascular parts are
  inside the skin envelope and all 36 junctions are continuous.
- **Comprehensive 3D anatomical atlas**: Real-body meshes (BodyParts3D 4.0) streamed per system, featuring region cards,
  a collapsible structure tree, whole-entity highlighting with part-of families, X-ray and cut views, pathology
  overlays, a beating-heart pulse wave, and an interactive dermatome/myotome chart.
- **Integrated study tools**: Every interactive study surface (guided tours, study path, circuit tracing, embryology
  timeline, kinesiology lab, clinical case walks, and structure reading card) runs on the Study Hub tab beside its own
  live 3D body, deep-linkable via `"?study=…"`.
- **Whole-body overview and clinical corner**: Dedicated main tabs featuring a live 3D body, study tools, depth ladder,
  live stats, and quick jumps on one side; and a bedside pearl reader (with viva self-test), walk-the-patient case desk,
  and instructor case-authoring desk on the other.
- **Five comprehensive quiz modes**: 3D identification, a 5,341-question MCQ bank, SM-2 flashcards, microanatomy rounds
  over real histology slides, and timed mock exams. Includes printable worksheets with answer keys, a quiz studio, and
  real Anki `".apkg"` export/import.
- **81 interactive physiology labs**: Features live parameters, graphs, KaTeX equations with calculators,
  predict-observe-explain scenarios, narration, an instructor lab-authoring editor, and printable worksheets.
- **Lessons, lectures, and curriculum planning**: A complete theory layer, study plan generator, and progress ledger,
  all stored locally for curriculum gap analysis.
- **Classroom live mode**: Zero-config multi-device rooms with class codes, same-origin relay, join links, and QR codes.
  Supports staged case walkthroughs, a typed class roster, and a grade ledger.
- **Extended platform capabilities**: Includes an explorer, DICOM slice viewer, printable plate packs, WebXR support,
  offline system packs, read-aloud functionality in every language, an installable PWA, and native desktop apps
  (Electron + electron-builder).
- **14-language interface and accessibility**: Fully translated content dictionaries and a comprehensive accessibility
  self-audit (documented in `"A11Y_AUDIT.md"`).
- **Intellectual property and community standards**: Added `"IP_NOTICE.md"` (detailing the authorship statement
  regarding concept, architecture, and merge design versus openly licensed content texts), a dedicated docs page for
  "Ideas, licenses & intellectual property", and a `"CODE_OF_CONDUCT.md"` adapted from the Contributor Covenant.
- **Buy Me A Coffee badges**: Added support badges to both the README and the docs main page.

### Changed

- **Heart model resculpted for anatomical accuracy**: Features a blunt-apex LV cone with the apex at the fifth
  intercostal space / midclavicular line, a larger RV crescent reading as a second ventricle, real-proportioned atria
  seated on the fibrous base with their appendages, bigger valve annuli, and coronaries re-projected to ride proud of
  the epicardial surface grooves (previously buried 3 mm).
- **Cardiovascular 3D recalculated against the measured body**: The great saphenous vein and superficial arm veins
  (cephalic, basilic, median cubital) were rebuilt along courses measured from the real skin envelope. The brachial
  artery's shoulder end was tucked into the arm's medial wall, the tibial artery's terminal tip was lifted onto the
  foot's dorsum, and the axillary bridge seat was extended to meet the tucked brachial.

### Fixed

- **GitHub Pages blank-page incident**: Hardened deployment by making icon/manifest links in `"index.html"` relative
  (preventing 404s on project sub-paths). The service worker's fetch branches now degrade to a plain network fetch
  instead of throwing (preventing `"NS_ERROR_CORRUPTED_CONTENT"`), and cache names were bumped to v4 to ensure the
  activate pass sweeps previous generation caches.
- **Latent NaN-geometry bug in 3D tube builder**: Resolved a single-radius edge case that previously produced a
  fully-NaN position buffer for single-number-radius tubes (such as the small intestine coil), eliminating invisible
  organs and potential GPU-flicker sources on certain drivers.

### Housekeeping

- **Dependency toolchain unblocked**: Regenerated `"package-lock.json"` in sync with bumped dependencies and updated
  `"eslint-plugin-react-hooks"` to ^7.1.1 (the first version supporting ESLint 10), ensuring `"npm ci"` remains green in
  CI pipelines.
- **Documentation consolidation**: Merged post-release revision notes into the canonical v0.1.0 release block to
  maintain a single source of truth for the initial public launch.
