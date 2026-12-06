# Changelog

All notable changes to **AnatoLab** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com),
and this project adheres to [Semantic Versioning](https://semver.org).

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
