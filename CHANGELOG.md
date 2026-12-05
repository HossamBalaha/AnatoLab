# Changelog

This is the first public release of AnatoLab — one complete study
environment, published as-is. Every notable change after this point will be
documented here, newest first.

## v0.1.0 — The first public release

The complete study environment, as published:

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
