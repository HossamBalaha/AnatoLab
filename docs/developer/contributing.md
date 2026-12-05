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

- One entry per structure, kebab-case `id` (must be unique across all
  systems).
- Every text field is i18n-shaped: `{ "en": "…" }` — add other languages by
  adding keys, never by restructuring.
- `deepRef` = 3–7 `{k, v}` pairs. Use the domain keys (Origin / Insertion /
  Action / Innervation / Blood supply · Parts / Landmarks / Articulations /
  Foramina · Course / Branches / Supplies …).
- `clinical` = 1–4 pearls; at least one with a bioengineering angle
  (imaging, devices, signals, biomaterials, biomechanics).
- `diagram` must be a key from the diagram registry, and the diagram SVG
  must contain a region `data-struct="<id>"` — the validator enforces this,
  so if you add a structure you may need to extend the generator
  (`agent/generators/diagrams/*.mjs`) and its registry entry.

### Quiz banks (`public/data/quizzes/<system>.json`)

- Write questions fresh — no copying from textbooks or banks (the whole
  project ships as original CC BY-SA content).
- Exactly 4 distinct options, one indexed `answer`, `explanation` teaches
  why the right answer is right and the most tempting distractor is wrong.
- Never "all/none of the above" or yes/no stems.

### Physiology scripts (`public/data/physiology/<topic>.json`)

- Steps: `id`, `label`, `narration`, `duration`, `highlight` (structure ids
  to pulse), `diagram` (step-region ids in the sim diagram), `flow`
  (`venous-to-heart` | `pulmonary` | `systemic` | `filtrate` | `air` |
  `chyme` | `impulse`), `flowRate`.
- Params: `min < max`, sensible `default`, `step >= 0.01`.
- The 3D scene preset per topic is mapped in
  `src/features/physiology/SimPage.tsx` (`TOPIC_SCENE`).

### Locales

- UI strings: edit `src/locales/en/ui.json` — the single canonical
  interface dictionary (the old `public/locales` runtime mirror was removed;
  the app bundles `src/locales` directly). The `tools/check-i18n-keys.mjs`
  audit verifies every referenced key exists. To add a language, create
  `src/locales/<lang>/ui.json` with the complete key set, and register the
  language in `src/i18n/index.ts` (lazy chunk + catalog entry).

## Code contributions

- `npm run lint && npm run test && npm run validate:content` must pass.
- If you touch a generator in `agent/`, run the asset rebuild and commit
  the regenerated output together with the generator change (CI verifies
  determinism).
- Every PR runs the same quality gate as the site deploy — see the
  {doc}`project reference </../reference/project>` for the layout and
  contracts, and the performance notes before touching the bundle.

## Reporting issues

Reproducible reports are gold: browser + version, the route, what you
clicked, and the exportable breadcrumb from the error screen if one
appeared. File them on the
[issue tracker](https://github.com/HossamBalaha/AnatoLab/issues).
