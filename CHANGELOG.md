# Changelog

This is the first public release of AnatoLab — one complete study
environment, published as-is. Every notable change after this point will be
documented here, newest first.

## Post-release revision

- **Cardiovascular 3D, recalculated against the measured body** — the
  great saphenous vein and the superficial arm veins (cephalic, basilic,
  median cubital) were rebuilt along courses measured from the real skin
  envelope (the leg's medial line, the arm's lateral and medial lines);
  the brachial artery's shoulder end was tucked out of the armpit gap
  into the arm's own medial wall, the tibial artery's terminal tip lifted
  onto the foot's dorsum, and the axillary bridge seat extended to meet
  the tucked brachial. The containment audit now reads **all 38
  cardiovascular parts inside the skin envelope**, every junction chain
  welded.
- **A latent NaN-geometry bug fixed** — a single-radius edge case in the
  3D tube builder produced a fully-NaN position buffer for every
  single-number-radius tube (the small intestine coil was the live case:
  an invisible organ and a possible GPU-flicker source on some drivers).
- **WebGL auto-recovery** — a lost 3D context (GPU driver reset, memory
  pressure) no longer demands a page reload: the viewer remounts a fresh
  context after a grace window and restores the same scene; a failed
  context creation at mount retries before ever declaring the 3D view
  unavailable.
- **The dependency toolchain unblocked** — `package-lock.json` is
  regenerated in sync with the bumped dependencies, and
  `eslint-plugin-react-hooks` moved to ^7.1.1 (the first line supporting
  ESLint 10), keeping `npm ci` green in CI.
- **The ideas & intellectual property notice** — the authorship
  statement ("the author made the idea — the concept, the architecture,
  the merge design — not the content texts, which are openly licensed
  from their true sources") now has its own citable form: `IP_NOTICE.md`,
  plus the docs page *Ideas, licenses & intellectual property* and the
  honest-voice section in the README.
- **`CODE_OF_CONDUCT.md`** — the community conduct standard, adapted from
  the Contributor Covenant.

## The first public release

v0.1.0 — the complete study environment, as published:

- **The 3D atlas** — real-body meshes (BodyParts3D 4.0) streamed per system,
  region cards, a collapsible structure tree, whole-entity highlighting with
  part-of families, X-ray and cut views, pathology overlays, a beating-heart
  pulse wave, and an interactive dermatome/myotome chart.
- **The study tools** — every interactive study surface (guided tours, the
  study path, circuit tracing, the embryology timeline, the kinesiology
  lab, clinical case walks and the structure reading card) runs on the
 Study Hub tab, beside its own live 3D body, deep-linkable through
  `?study=…`.
- **The whole-body overview and the clinical corner** — each on its own main
  tab: the live 3D body, the study tools, the depth ladder, live stats and
  quick jumps on one side; the bedside pearl reader (with viva self-test),
  the walk-the-patient case desk and the instructor case-authoring desk on
  the other.
- **Five quiz modes** — 3D identification, a 5,341-question MCQ bank,
  SM-2 flashcards, microanatomy rounds over real histology slides, and timed
  mock exams — plus printable worksheets with answer keys, a quiz studio and
  a real Anki `.apkg` export/import.
- **81 interactive physiology labs** — live parameters, graphs, KaTeX
  equations with calculators, predict-observe-explain scenarios, narration,
  an instructor lab-authoring editor and printable worksheets.
- **Lessons & lectures, study plans, curriculum gap analysis** — the theory
  layer, the plan generator and progress ledger, all stored locally.
- **Classroom live mode** — zero-config multi-device rooms (a class code,
  a same-origin relay, join links and QR), staged case walkthroughs, a typed
  class roster and a grade ledger.
- **Everything else** — the explorer, DICOM slice viewer, printable plate
  packs, WebXR, offline system packs, read-aloud in every language, an
  installable PWA and native desktop apps (Electron + electron-builder), a 14-language interface
  with fully translated content dictionaries, and a full accessibility
  self-audit (see `A11Y_AUDIT.md`).

See [README.md](README.md) for the complete feature guide.
