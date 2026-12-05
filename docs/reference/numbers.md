# The honest content census

Every number below is counted from the shipped data files — nothing is
marketing math. The same census powers the Study Hub tab's live stat tiles
(`public/data/stats.json`).

::::{tab-set}

:::{tab-item} 🧑‍🎓 Cramming an exam
Trust the counts: the 707 cards, 5,341 MCQs and 4,401 flashcards are real
entries in real files — but read the **coverage honesty** section below
once, so you know which structures you can *walk around* in 3D and
which you meet as cards and diagrams.
:::

:::{tab-item} 🧑‍🏫 Teaching a class
The census is your caveat sheet: 230 parts carry real geometry, the female
pelvic assembly is real, the completions are procedural and flagged — cite
it when a student asks "is this real anatomy or a drawing?".
:::

:::{tab-item} 🔭 Exploring
Want to know what the big numbers feel like? 81 labs, 63 diagrams, 46 real
figures — the **counted-from** table tells you which file each number
lives in, and the recount recipe further down lets you check any of them
yourself.
:::

:::{tab-item} 🛠️ Building on it
The counts ship in `public/data/stats.json` (what the Study Hub's live
stat tiles read) — and every number on this page was recounted from the
data files themselves before it was written down.
:::

::::

## 📊 The census

| what | count |
| --- | --- |
| Anatomical structures (reference cards) | **707** |
| Body systems in the atlas | **11** |
| Real-mesh anatomical parts (BodyParts3D + supplements) | **230** |
| Real anatomical figures (openly licensed, hot-linked) | **46** |
| Generated SVG anatomical diagrams | **63** |
| Physiology labs | **81** (across 12 system buckets) |
| Explained formulas in the labs | **598** |
| Live calculators (formulas that compute) | **349** |
| MCQ questions | **5,341** — 4,097 across the eleven systems + 1,244 in the General & Applied Science deck |
| Fact flashcards | **4,401** (plus a live SM-2 structure card for each of the 707 structures) |
| Interface strings × 14 languages | **3,289** each, fully translated |
| Interface languages | **14** (incl. two right-to-left: Arabic, Urdu) |
| Per-structure SEO pages | **707** (the sitemap lists 822 URLs) |
| Theme catalog | **25** themes (+ the custom-accent builder) |

Where each number is counted from — every row below was recounted from the
shipped files, not copied from a brochure:

| the number | counted from |
| --- | --- |
| 707 structures | the `structures` arrays of the 11 `public/data/anatomy/*.json` files — and the 707 generated SEO pages under `public/seo/` |
| 230 real-mesh parts | the `real` arrays of `public/data/models.json` (11 systems) |
| 81 labs · 12 buckets | the 81 authored scripts in `public/data/physiology/` + the `bySystem` index |
| 598 formulas · 349 calculators | the labs' `formulas` arrays — 598 entries, 349 carrying a live `calc` |
| 5,341 MCQs | the `mcq` arrays of the 12 `public/data/quizzes/*.json` banks (1,244 of them in `general.json`) |
| 4,401 flashcards | the `cards` array of `public/data/flashcards.json` |
| 46 figures | the `figures` array of `public/data/figures.json` |
| 63 diagrams | the `diagrams` registry of `public/data/diagrams.json` |
| 707 SEO pages · 822 URLs | `public/seo/**/*.html` · the `<loc>` entries of `public/sitemap.xml` |
| 3,289 strings × 14 | the leaf keys of each `src/locales/*/ui.json` |
| 25 themes | the `THEMES` catalog in `src/stores/theme.ts` |

The 81 labs by their 12 system buckets:

| bucket | labs | bucket | labs |
| --- | --- | --- | --- |
| nervous | 17 | endocrine | 6 |
| cardiovascular | 11 | lymphatic | 6 |
| urinary | 7 | respiratory | 6 |
| digestive | 6 | skeletal | 6 |
| muscular | 5 | integumentary | 4 |
| reproductive | 4 | overview | 3 |

````{dropdown} Recount it yourself (the honest way)
Every number above is one command away. From the repository root:

```text
python3 -c "import json,glob; print(sum(len(json.load(open(f))['structures']) for f in glob.glob('public/data/anatomy/*.json')))"
# 707
python3 -c "import json,glob; print(sum(len(json.load(open(f))['mcq']) for f in glob.glob('public/data/quizzes/*.json')))"
# 5341
python3 -c "import json; print(len(json.load(open('public/data/flashcards.json'))['cards']))"
# 4401
```

The same census runs live in the app: `public/data/stats.json` feeds the
Study Hub's stat tiles, so the tiles and this page describe the same
census.
````

## 🔍 Coverage honesty — what is real, what is modelled

Reference cards enumerate the full canonical sets (all 206 bones, the taught
muscular set, named vessels and nerves); **230 real-mesh parts** carry real
3D geometry from BodyParts3D (a male donor model).

Setting the body model to **Female** hides the male reproductive assembly
and mounts a **real** female pelvic assembly — uterus, fallopian tubes and
ovaries from the Human Reference Atlas / Visible Human female (via NIH 3D,
CC BY 4.0) — plus a procedurally modelled vaginal canal and vulva (no real
geometry exists for them in the app's open sources), all fitted against
the bladder so the female body view has real organs to show. The mammary
glands are the real HRA pair; the kidney's interior (pyramids, papillae,
calyces, pelvis) is modelled procedurally **inside** the real kidney mesh
and revealed by the X-ray toggle.

Structures the donor data does not resolve — micro-anatomy such as nephrons
and alveoli, the cardiac nodes, most named nerves — remain in the reference
cards and diagrams; selecting them focuses the relevant real region (the
focus-proxy chain resolves through to the parent geometry, so even
proxy-only picks highlight, label and isolate correctly). Parameters with
no physiological reference interval (toggles, elapsed time, visualization
speed) honestly show no normal band. Grouped series (C3–C7, carpals, rib
classes) appear as grouped structures, exactly how courses test them.

**Language scope, stated honestly**: the interface ships complete in all 14
languages, the atlas structure names and the histology slide titles ride the
per-language content dictionaries, and the quiz paper worksheets print in
the active language. Deeper authored content — the lesson lecture bodies,
the MCQ stems and physiology scenario texts — ships in English; the merge
layer accepts parallel dictionaries for them with zero code change when they
land.

**Editorial status**: every structure card carries an honest `generated`
editorial status (tracked by the content validator) until an expert review
pass promotes it, and much of the authored content was drafted with AI
assistance and curated by humans — errors can remain (see the
{ref}`disclaimer <numbers:Disclaimer>`).

```{tip}
The census deliberately separates *reference cards* (707) from *real
geometry* (230): if a course asks "how many structures are in the app?",
the honest answer is "707 study cards, 230 of which you can rotate as real
meshes" — see {doc}`the atlas guide </guide/atlas>` for how the two layers
meet.
```

```{dropdown} Why are there 598 formulas but only 349 calculators?
A formula entry is an explained equation — the KaTeX expression, its
variable legend and a teaching note. Only the 349 that can be safely
computed (inputs, expression, unit, and a result the app can bound) carry
a live `calc` and become working calculators with reference intervals.
The rest are teaching equations you read, not sliders you pull.
```

```{dropdown} Do the 12 quiz banks include the general deck?
Yes — eleven system banks (skeletal, muscular, cardiovascular, …) plus the
**General & Applied Science** deck (`general.json`, 1,244 questions), which
is why the bank count is 12 while the body systems are 11.
```

```{dropdown} Who updates these numbers?
The shipped data files are the source of truth, and
`public/data/stats.json` rides the build so the Study Hub's live stat
tiles always read the same census this page reports. The recount recipe
above reproduces every number straight from those files — no trust
required.
```
