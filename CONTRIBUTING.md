# Contributing to AnatoLab

Thanks for helping build the body. This guide covers the two ways people
contribute: **content** (no coding) and **code**.

## Content contributions (the high-impact lane)

All content lives in `public/data/**` as plain JSON — you never touch
application code. Run the contract gate while you work:

```bash
npm run validate:content
```

### Anatomy (`public/data/anatomy/<system>.json`)

- One entry per structure, kebab-case `id` (must be unique across all systems).
- Every text field is i18n-shaped: `{ "en": "…" }` — add other languages by
  adding keys, never by restructuring.
- `deepRef` = 3–7 `{k, v}` pairs. Use the domain keys (Origin / Insertion /
  Action / Innervation / Blood supply · Parts / Landmarks / Articulations /
  Foramina · Course / Branches / Supplies …).
- `clinical` = 1–4 pearls; at least one with a bioengineering angle
  (imaging, devices, signals, biomaterials, biomechanics).
- `diagram` must be a key from `agent/lib/registry.mjs`, and the diagram SVG
  must contain a region `data-struct="<id>"` — the validator enforces this, so
  if you add a structure you may need to extend the generator
  (`agent/generators/diagrams/*.mjs`) and its registry entry.

### Quiz banks (`public/data/quizzes/<system>.json`)

- Write questions fresh — no copying from textbooks or banks (the whole
  project ships as original CC BY-SA content).
- Exactly 4 distinct options, one indexed `answer`, `explanation` teaches why
  the right answer is right and the most tempting distractor is wrong.
- Never "all/none of the above" or yes/no stems.

### Physiology scripts (`public/data/physiology/<topic>.json`)

- Steps: `id`, `label`, `narration`, `duration`, `highlight` (structure ids to
  pulse), `diagram` (step-region ids in the sim diagram), `flow`
  (`venous-to-heart` | `pulmonary` | `systemic` | `filtrate` | `air` | `chyme`
  | `impulse`), `flowRate`.
- Params: `min < max`, sensible `default`, `step >= 0.01`.
- The 3D scene preset per topic is mapped in
  `src/features/physiology/SimPage.tsx` (`TOPIC_SCENE`).

### Locales

- UI strings: edit **both** `src/locales/en/ui.json` (bundled) and
  `public/locales/en/ui.json` (runtime mirror) — they must be identical or the
  validator fails. To add a language, copy the file, translate, and register
  the language in `src/i18n/index.ts`.

## Code contributions

- `npm run lint && npm run test && npm run validate:content` must pass, along with the content audits (`node tools/audit-assets.mjs`, `node tools/audit-physiology.mjs`) and the i18n key audit (`node tools/check-i18n-keys.mjs`).
- If you touch content counts, themes, locales or the changelog: re-run `python3 docs/_static/recount.py` and `node scripts/check-changelog.mjs` so every published number and version surface stays in agreement.
- If you touch an asset generator (`scripts/gen-favicons.py`, `tools/gen-histology-plates.py`, `tools/generate-seo-pages.mjs`), run it and commit
  the regenerated output together with the generator change.
- Keep the landmark table (`src/three/bodySpace.ts`) and the diagram
  generators in sync: 2D and 3D must agree on where structures live.

## Originality pledge

Everything merged into this repository must be original work — authored text,
generated graphics, procedural models. No traced figures, no copied
questions, no imported meshes. If a PR can't pass that bar, it can't ship.

## Contribution terms

By submitting a pull request to this repository you agree your
contribution is licensed to AnatoLab under the same terms the project
ships: **MIT** for code and **CC BY-SA 4.0** for authored content (see
[`IP_NOTICE.md`](IP_NOTICE.md)). You confirm the contribution is your
original work or properly licensed third-party material with its credit
carried alongside. The project never re-sells or re-licenses your
contribution on exclusive terms — everything stays under these open
licenses, attributed through the project's authorship statements.