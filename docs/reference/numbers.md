# The honest content census

Every number below is counted from the shipped data files — nothing is
marketing math. The Study Hub tab's live stat tiles read the shipped
`public/data/stats.json` snapshot; this page recounts the data files
themselves (`docs/_static/recount.py`), so every row traces back to the
file that carries it.

::::{tab-set}

:::{tab-item} 🧑‍🎓 Cramming an exam
Trust the counts: the 707 cards, 5,341 MCQs and 4,401 flashcards are real
entries in real files — but read the **coverage honesty** section below
once, so you know which structures you can *walk around* in 3D and
which you meet as cards and diagrams.
:::

:::{tab-item} 🧑‍🏫 Teaching a class
The census is your caveat sheet: 240 parts carry real geometry, the female
pelvic assembly is real, the completions are procedural and flagged — cite
it when a student asks "is this real anatomy or a drawing?".
:::

:::{tab-item} 🔭 Exploring
Want to know what the big numbers feel like? 82 labs, 63 diagrams, 46 real
figures, 7 surgical walk-throughs, 13 stageable variations — the
**counted-from** table tells you which file each number lives in, and the
recount recipe further down lets you check any of them yourself.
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
| Real-mesh anatomical parts (BodyParts3D + baked supplements) | **240** |
| Real anatomical figures (openly licensed, hot-linked) | **46** |
| Generated SVG anatomical diagrams | **63** |
| Physiology labs | **82** (across 12 system buckets) |
| Explained formulas in the labs | **607** |
| Live calculators (formulas that compute) | **358** |
| Narrated lab steps · authored scenarios | **510 · 242** |
| MCQ questions | **5,341** — 4,097 across the eleven systems + 1,244 in the General & Applied Science deck |
| Fact flashcards | **4,401** (plus a live SM-2 structure card for each of the 707 structures) |
| Interface strings × 14 languages | **4,524** each, fully translated |
| Interface languages | **14** (incl. two right-to-left: Arabic, Urdu) |
| Per-structure SEO pages | **707** (the sitemap lists 822 URLs) |
| Theme catalog | **26** themes (+ the custom-accent builder) |
| App routes (`src/App.tsx`) · PWA shortcuts | **41 · 4** |
| Offline histology plate pack | **12** original schematic plates (the offline fallback for 12 slide-library micrographs) |
| Surgical procedure guides | **7** procedures · **65** steps (instrument + fascial-plane links each) |
| Comparative-anatomy chapters | **7** systems × **3** species each (canine · feline · porcine) |
| Palpable surface landmarks | **14** (each with its surface note + clinical fact) |
| Anatomical variations in the atlas picker | **13** (each with its prevalence note) |
| Randomizer stress scenarios | **8** (the lab scenario dealer's deck) |

Where each number is counted from — every row below was recounted from the
shipped files, not copied from a brochure:

| the number | counted from |
| --- | --- |
| 707 structures | the `structures` arrays of the 11 `public/data/anatomy/*.json` files — and the 707 generated SEO pages under `public/seo/` |
| 240 real-mesh parts | the `real` arrays of `public/data/models.json` (11 systems) — every id resolves onto a structure card |
| 82 labs · 12 buckets | the 82 authored scripts in `public/data/physiology/` + the `bySystem` index |
| 607 formulas · 358 calculators | the labs' `formulas` arrays — 607 entries, 358 carrying a live `calc` |
| 510 narrated steps · 242 scenarios | the labs' `steps` (`narration`) and `scenarios` arrays |
| 5,341 MCQs | the `mcq` arrays of the 12 `public/data/quizzes/*.json` banks (1,244 of them in `general.json`) |
| 4,401 flashcards | the `cards` array of `public/data/flashcards.json` |
| 46 figures | the `figures` array of `public/data/figures.json` |
| 63 diagrams | the `diagrams` registry of `public/data/diagrams.json` |
| 707 SEO pages · 822 URLs | `public/seo/**/*.html` · the `<loc>` entries of `public/sitemap.xml` |
| 4,524 strings × 14 | the leaf keys of each `src/locales/*/ui.json` |
| 26 themes | the `THEMES` catalog in `src/stores/theme.ts` |
| 41 routes · 4 shortcuts | the `<Route path=…>` entries of `src/App.tsx` · `public/manifest.webmanifest` |
| 12 offline plates | the `PLATE_PACK` registry in `src/lib/histologyPlates.ts` (files under `public/assets/plates/`) |
| 7 procedures · 65 steps | the `procedures` array of `public/data/surgical-guides.json` |
| 7 comparative chapters | the `entries` array of `public/data/comparative-anatomy.json` (3 species blocks each) |
| 14 landmarks | the `GetLandmarkInfo()` registry in `src/three/extensions/palpableLandmarks.ts` |
| 13 variations | the `VARIATIONS` registry in `src/three/extensions/variations.ts` |
| 8 stress scenarios | the `STRESS_SCENARIOS` deck in `src/physiology-engine/scenarioRandomizer.ts` |

The 82 labs by their 12 system buckets:

| bucket | labs | bucket | labs |
| --- | --- | --- | --- |
| nervous | 17 | endocrine | 6 |
| cardiovascular | 11 | lymphatic | 6 |
| urinary | 7 | respiratory | 6 |
| digestive | 6 | skeletal | 6 |
| muscular | 5 | integumentary | 4 |
| reproductive | 4 | overview | 4 |

And the same census reads the two distributions the study pages draw as
figures — the 5,341 questions by their four kinds (the `kind` field; a
missing `kind` reads as a plain single-best-answer item, exactly how the
app's own run filter treats it) and the 707 cards by system:

| kind | questions | | system | structures |
| --- | --- | --- | --- | --- |
| single best answer | 4,294 | | skeletal | 125 |
| calculation | 547 | | cardiovascular | 90 |
| clinical vignette | 313 | | nervous | 90 |
| true / false | 187 | | muscular | 83 |
| | | | digestive | 67 |
| | | | respiratory | 52 |
| | | | urinary | 47 |
| | | | reproductive | 43 |
| | | | endocrine | 38 |
| | | | integumentary | 37 |
| | | | lymphatic | 35 |

````{dropdown} Recount it yourself (the honest way)
Every number above is one command away — the repo ships the census script
itself, and it draws the generated figures from the same run:

```text
python3 docs/_static/recount.py
# prints every count on this page, straight from the data files
python3 docs/_static/recount.py --write
# also regenerates the three figure PNGs under docs/_static/
```

The one-liners still work for spot checks — from the repository root:

```text
python3 -c "import json,glob; print(sum(len(json.load(open(f))['structures']) for f in glob.glob('public/data/anatomy/*.json')))"
# 707
python3 -c "import json,glob; print(sum(len(json.load(open(f))['mcq']) for f in glob.glob('public/data/quizzes/*.json')))"
# 5341
python3 -c "import json; print(len(json.load(open('public/data/flashcards.json'))['cards']))"
# 4401
python3 -c "import json; print(sum(len(v['real']) for v in json.load(open('public/data/models.json'))['systems'].values()))"
# 240
```

The same census runs live in the app: `public/data/stats.json` feeds the
Study Hub's stat tiles, so the tiles and this page describe the same
census.
````

## 🔍 Coverage honesty — what is real, what is modelled

Reference cards enumerate the full canonical sets (all 206 bones, the taught
muscular set, named vessels and nerves); **240 real-mesh parts** carry real
3D geometry from BodyParts3D (a male donor model) plus the measured,
baked cardiovascular course set.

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
geometry* (240): if a course asks "how many structures are in the app?",
the honest answer is "707 study cards, 240 of which you can rotate as real
meshes" — see {doc}`the atlas guide </guide/atlas>` for how the two layers
meet.
```

```{dropdown} Why are there 607 formulas but only 358 calculators?
A formula entry is an explained equation — the KaTeX expression, its
variable legend and a teaching note. Only the 358 that can be safely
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
