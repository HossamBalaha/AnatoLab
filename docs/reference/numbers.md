# The honest content census

Every number below is counted from the shipped data files — nothing is
marketing math. The same census powers the Study Hub tab's live stat tiles
(`public/data/stats.json`).

## The census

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
| Interface strings × 14 languages | **3,287** each, fully translated |
| Interface languages | **14** (incl. two right-to-left: Arabic, Urdu) |
| Per-structure SEO pages | **707** (the sitemap lists 822 URLs) |
| Theme catalog | **25** themes (+ the custom-accent builder) |

## Coverage honesty — what is real, what is modelled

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
layer accepts parallel dictionaries for them with zero code change when
they land.

**Editorial status**: every structure card carries an honest `generated`
editorial status (tracked by the content validator) until an expert review
pass promotes it, and much of the authored content was drafted with AI
assistance and curated by humans — errors can remain (see the
{ref}`disclaimer <numbers:Disclaimer>`).
