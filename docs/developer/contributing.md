# Contributing to AnatoLab

Thanks for helping build the body. This guide covers the two ways people
contribute: **content** (no coding) and **code**.

::::{tab-set}

:::{tab-item} ✍️ Authoring content
The high-impact lane: every structure card, question, lab step and
clinical pearl is plain JSON under `public/data/**` — no application code,
no toolchain beyond a JSON editor and the contract gate.
:::

:::{tab-item} 🌐 Translating
Fourteen locales ship the complete interface (3,289 strings each) and
the atlas names ride the content dictionaries — adding or fixing a
language is JSON + one registration line.
:::

:::{tab-item} 🛠️ Coding
React + Three.js + Vite, typed and tested — same gate as the deploy.
Read the {doc}`project layout </reference/project>` first, then the
performance notes before touching the bundle.
:::

:::{tab-item} 🐛 Reporting
The zero-skill, high-value lane: a reproducible report (browser, route,
what you clicked, the error breadcrumb) is often the fix's missing half.
:::

::::

The lanes at a glance — what you touch, and the gate that keeps you
honest:

| lane | what you touch | the gate |
| --- | --- | --- |
| ✍️ **Content** | `public/data/**` (JSON) | `npm run validate:content` |
| 🌐 **Translations** | `src/locales/<lang>/ui.json` + `public/data/i18n/` | `node tools/check-i18n-keys.mjs` + the complete-key-set rule |
| 🎨 **Assets & generators** | `agent/` + `tools/` generators, committed output under `public/assets` | rebuild + the determinism check |
| 🛠️ **Code** | `src/**` | `npm run lint && npm run test && npm run validate:content` |
| 🐛 **Reports** | the [issue tracker](https://github.com/HossamBalaha/AnatoLab/issues) | a reproducible recipe |

## 📚 Content contributions (the high-impact lane)

All content lives in `public/data/**` as plain JSON — you never touch
application code. Run the contract gate while you work:

```bash
npm run validate:content
```

### 🫀 Anatomy (`public/data/anatomy/<system>.json`)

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

### ❓ Quiz banks (`public/data/quizzes/<system>.json`)

- Write questions fresh — no copying from textbooks or banks (the whole
  project ships as original CC BY-SA content).
- Exactly 4 distinct options, one indexed `answer`, `explanation` teaches
  why the right answer is right and the most tempting distractor is wrong.
- Never "all/none of the above" or yes/no stems.

### 🧪 Physiology scripts (`public/data/physiology/<topic>.json`)

- Steps: `id`, `label`, `narration`, `duration`, `highlight` (structure ids
  to pulse), `diagram` (step-region ids in the sim diagram), `flow`
  (`venous-to-heart` | `pulmonary` | `systemic` | `filtrate` | `air` |
  `chyme` | `impulse`), `flowRate`.
- Params: `min < max`, sensible `default`, `step >= 0.01`.
- The 3D scene preset per topic is mapped in
  `src/features/physiology/SimPage.tsx` (`TOPIC_SCENE`).

### 🗣️ Locales

- UI strings: edit `src/locales/en/ui.json` — the single canonical
  interface dictionary (the old `public/locales` runtime mirror was removed;
  the app bundles `src/locales` directly). The `tools/check-i18n-keys.mjs`
  audit verifies every referenced key exists. To add a language, create
  `src/locales/<lang>/ui.json` with the complete key set, and register the
  language in `src/i18n/index.ts` (lazy chunk + catalog entry).

## 🛠️ Code contributions

- `npm run lint && npm run test && npm run validate:content` must pass.
- If you touch a generator in `agent/`, run the asset rebuild and commit
  the regenerated output together with the generator change (CI verifies
  determinism).
- Keep the landmark table (`src/three/bodySpace.ts`) and the diagram
  generators in sync: 2D and 3D must agree on where structures live.
- Every PR runs the same quality gate as the site deploy — see the
  {doc}`project reference </../reference/project>` for the layout and
  contracts, and the performance notes before touching the bundle.

The full local gate — the same checks the CI workflows run, plus the two
on-demand ones:

| command | the gate |
| --- | --- |
| `npm run validate:content` | the content contracts over `public/data/**` (ids, i18n shapes, MCQ anatomy, physiology schemas) |
| `node tools/check-i18n-keys.mjs` | every `t('ns.key')` referenced in `src/` exists in `src/locales/en/ui.json` |
| `npm run lint` · `npm run typecheck` | eslint · `tsc --noEmit` |
| `npm run test` | the full vitest suite — unit + contract + audit specs |
| `npm run e2e` | the Playwright critical-path smokes against the **built** site |
| `npm run check:budgets` | the gzipped JS/CSS + per-asset ceilings over `dist/` |

The test layers:

| layer | where | what it covers |
| --- | --- | --- |
| **vitest specs** | `tests/*.spec.ts` | SM-2 scheduling, scoring, the content contracts, the theme catalog, DICOM, worksheets & PDF artifacts, the mesh/region audits, the classroom relay, RTL locales, voice navigation |
| **Playwright E2E** | `tests/e2e/` | the critical user paths on the built site: the atlas + 3D-ID smokes, the MCQ and flashcards flows, the exam timer, locale a11y, RTL mirroring |

## 🐛 Reporting issues

Reproducible reports are gold: browser + version, the route, what you
clicked, and the exportable breadcrumb from the error screen if one
appeared. File them on the
[issue tracker](https://github.com/HossamBalaha/AnatoLab/issues).

```{tip}
The error screen's breadcrumb is privacy-clean (never transmitted) — copy
it into the issue: it already carries the route sequence, which turns "the
quiz broke" into a fixable report.
```

## ⚖️ Originality pledge

Everything merged into this repository must be original work — authored
text, generated graphics, procedural models. No traced figures, no copied
questions, no imported meshes. If a PR can't pass that bar, it can't ship.

## ❓ Contributing questions

```{dropdown} Can I contribute without writing a single line of code?
Yes — the content lane is the high-impact one: structure cards, quiz
questions, lab scenarios and translations are all plain JSON under
`public/data/**` and `src/locales/`, guarded by the validator so you can't
ship a broken bank. A good reproducible bug report is also a real
contribution.
```

```{dropdown} How do I add a new interface language?
Create `src/locales/<lang>/ui.json` with the COMPLETE key set (copy the
English tree, translate the leaves — every locale ships all 3,289 keys),
register the language in `src/i18n/index.ts` (the lazy chunk + the catalog
entry), then run `node tools/check-i18n-keys.mjs`. Structure names can
then ride `public/data/i18n/<lang>/anatomy.json`.
```

```{dropdown} I found a wrong fact in a card — is that a bug or content?
Content — and the fastest fix in the repo: the card lives in
`public/data/anatomy/<system>.json`, the editor runs the contract gate,
and the PR is a JSON diff. (If the fact is in the generated editorial
status tier, the census honestly labels it — see
{doc}`the content census </reference/numbers>`.)
```

```{dropdown} Do I need to run the full E2E suite locally?
No — `npm run test` (vitest) plus the contract gates is the bar for every
PR; the Playwright E2E suite runs against the built site and is the deep
check before a release-scale change. If you touch the quiz engine, the
atlas loading or the classroom transport, running it locally first saves
you a CI round trip.
```
