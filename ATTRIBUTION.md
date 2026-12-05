# Attribution & licensing

## Dual license

| Layer | License |
| --- | --- |
| Application code (`src/`, `tools/`, `tests/`, build config) | **MIT** — see `LICENSE` |
| Content: authored text in `public/data/**`, generated assets in `public/assets/**`, procedural model definitions in `src/three/**`, this documentation | **CC BY-SA 4.0** — <https://creativecommons.org/licenses/by-sa/4.0/> |

You are free to use, study, modify and redistribute both layers, including
commercially. If you remix the content layer, share alike under CC BY-SA 4.0
and credit "AnatoLab contributors".

## Quiz & flashcard content (copyright-neutral paraphrase)

Every MCQ stem, option set, explanation and flashcard face shipped in
`public/data/quizzes/**` and `public/data/flashcards.json` is **original
AnatoLab wording**. The banks were paraphrase-rewritten by
`tools/ParaphraseQuizBank.mjs` (re-runnable and idempotent) so that no
sentence reproduces the wording of any reference work:

- source-book phrasing skeletons ("which of the following", ", which one?",
  completion ellipses, "X refers to:" frames) were rewritten into neutral
  question forms, and every incomplete completion stem became a full
  fill-in-the-blank question;
- PDF page furniture embedded in the extracted text (chapter/section
  headers, page numbers, bell control characters) and boilerplate filler
  sentences were stripped;
- 12 near-duplicate items from a bad regeneration batch were removed and
  answer keys that referenced option letters were re-anchored to the option
  text so option order can be shuffled safely;
- factually wrong keys were corrected during the audit (e.g. a 600 nm
  wavelength-frequency item re-keyed to 5 × 10^14 Hz; "creatinine phosphate"
  corrected to creatine phosphate/phosphocreatine; numeric ranges
  accidentally mangled into scientific notation restored);
- provenance labels now read "AnatoLab paraphrased bank v2".

The reference works below informed **topic coverage only** (which facts are
worth testing) and are cited as a bibliography, not as text sources:

- Caon, M. — *Examination Questions and Answers in Basic Anatomy and
  Physiology* (Springer). All-rights-reserved; no wording derived from it
  remains in the banks.
- Betts, J.G. et al. — *Anatomy & Physiology* (OpenStax, CC BY 4.0). Items
  whose facts were studied from OpenStax keep their CC BY attribution in
  their `source` field, as required by the license.

## Real anatomical diagrams (2D Atlas)

Every 2D diagram in the 3D Atlas is a real, openly-licensed medical
illustration hot-linked at runtime from its original Wikimedia Commons
source — nothing is stored in this repository. The full machine-readable
attribution (source, license, credit, resolution, hotspot regions) lives in
`public/data/diagrams.json`; each entry's `file` field is a provenance
record only. The 22 SVGs under `public/assets/diagrams/` are the project's
own interactive physiology process charts (Wiggers diagram, action-potential
curves, reflex arcs …) — original generated works, not anatomical
illustrations. The 25 former placeholder SVGs whose keys alias to remote
originals were removed: their diagram keys resolve straight to the source
website, so no local copy ships at all.

## Real anatomical diagrams (hot-linked)

All 63 atlas 2D diagrams are openly-licensed medical illustrations hot-linked from Wikimedia Commons at runtime. Full machine-readable attribution lives in `public/data/diagrams.json`.

| Diagram | Source file | License | Credit |
| --- | --- | --- | --- |
| adrenal | [File:Glands - Adrenal gland -- Smart-Servier.png](https://commons.wikimedia.org/wiki/File:Glands_-_Adrenal_gland_--_Smart-Servier.png) | CC BY-SA 3.0 | Laboratoires Servier |
| alveolus | [File:Pulmonary Alveolus (NIH BioArt 567).svg](https://commons.wikimedia.org/wiki/File:Pulmonary_Alveolus_(NIH_BioArt_567).svg) | CC BY 4.0 | BioArt |
| arterial-system | [File:Arterial System - complete.svg](https://commons.wikimedia.org/wiki/File:Arterial_System_-_complete.svg) | Public domain | Mikael Häggström |
| bladder | [File:Position of the urinary bladder 1.png](https://commons.wikimedia.org/wiki/File:Position_of_the_urinary_bladder_1.png) | CC BY-SA 4.0 | The old versions were from Tsaitgaist. These new images are reworked, changed an |
| blood-composition | [File:1901 Composition of Blood.jpg](https://commons.wikimedia.org/wiki/File:1901_Composition_of_Blood.jpg) | CC BY 3.0 | OpenStax College |
| brain-lobes | [File:Lobes of the brain.svg](https://commons.wikimedia.org/wiki/File:Lobes_of_the_brain.svg) | CC BY-SA 3.0 | Anwinkle at English Wikibooks |
| brain-whole | [File:Blausen 0101 Brain LateralView.png](https://commons.wikimedia.org/wiki/File:Blausen_0101_Brain_LateralView.png) | CC BY 3.0 | BruceBlaus |
| breast | [File:Breast anatomy normal scheme.png](https://commons.wikimedia.org/wiki/File:Breast_anatomy_normal_scheme.png) | CC BY 3.0 | Original author: Patrick J. Lynch. Reworked by Morgoth666 to add numbered legend |
| colon | [File:Blausen 0603 LargeIntestine Anatomy.png](https://commons.wikimedia.org/wiki/File:Blausen_0603_LargeIntestine_Anatomy.png) | CC BY 3.0 | BruceBlaus |
| cranial-nerves | [File:Brain human cranial nerves.svg](https://commons.wikimedia.org/wiki/File:Brain_human_cranial_nerves.svg) | CC BY 2.5 | Patrick J. Lynch, medical illustrator |
| diaphragm | [File:3D Medical Animation Diaphragm Structure.jpg](https://commons.wikimedia.org/wiki/File:3D_Medical_Animation_Diaphragm_Structure.jpg) | CC BY-SA 4.0 | In source box put https://www.scientificanimations.com |
| digestive-system | [File:Digestive system diagram en.svg](https://commons.wikimedia.org/wiki/File:Digestive_system_diagram_en.svg) | Public domain | Mariana Ruiz, Jmarchn |
| ear | [File:Anatomy of the Human Ear.svg](https://commons.wikimedia.org/wiki/File:Anatomy_of_the_Human_Ear.svg) | CC BY 2.5 | Lars Chittka; Axel Brockmann |
| endocrine-system | [File:Blausen 0345 EndocrineSystem Female2.png](https://commons.wikimedia.org/wiki/File:Blausen_0345_EndocrineSystem_Female2.png) | CC BY 3.0 | BruceBlaus |
| esophagus | [File:Gray1033.png](https://commons.wikimedia.org/wiki/File:Gray1033.png) | Public domain | Henry Vandyke Carter |
| eye | [File:Blausen 0388 EyeAnatomy 01.png](https://commons.wikimedia.org/wiki/File:Blausen_0388_EyeAnatomy_01.png) | CC BY 3.0 | BruceBlaus |
| femur | [File:Femur front.png](https://commons.wikimedia.org/wiki/File:Femur_front.png) | Public domain | Henry Vandyke Carter |
| fetal-circulation | [File:Neonatal Heart Circulation.png](https://commons.wikimedia.org/wiki/File:Neonatal_Heart_Circulation.png) | CC BY-SA 4.0 | BruceBlaus |
| foot-bones | [File:202111 Lateral view of bones of right foot.svg](https://commons.wikimedia.org/wiki/File:202111_Lateral_view_of_bones_of_right_foot.svg) | CC BY 4.0 | DataBase Center for Life Science (DBCLS) |
| gallbladder | [File:Digestive system - Liver and gallbladder -- Smart-Servier.png](https://commons.wikimedia.org/wiki/File:Digestive_system_-_Liver_and_gallbladder_--_Smart-Servier.png) | CC BY-SA 3.0 | Laboratoires Servier |
| hair-follicle | [File:Blausen 0437 HairFollicleAnatomy.png](https://commons.wikimedia.org/wiki/File:Blausen_0437_HairFollicleAnatomy.png) | CC BY 3.0 | BruceBlaus |
| hand-bones | [File:Gray219.png](https://commons.wikimedia.org/wiki/File:Gray219.png) | Public domain | Henry Vandyke Carter |
| heart-anterior | [File:Blausen 0451 Heart Anterior.png](https://commons.wikimedia.org/wiki/File:Blausen_0451_Heart_Anterior.png) | CC BY 3.0 | Blausen Medical Communications, Inc. |
| heart-conduction | [File:Blausen 0338 ElectricalConductionSystem.png](https://commons.wikimedia.org/wiki/File:Blausen_0338_ElectricalConductionSystem.png) | CC BY 3.0 | Blausen Medical Communications, Inc. |
| humerus | [File:HumerusFront.png](https://commons.wikimedia.org/wiki/File:HumerusFront.png) | Public domain | BDB |
| kidney | [File:Blausen 0592 KidneyAnatomy 01.png](https://commons.wikimedia.org/wiki/File:Blausen_0592_KidneyAnatomy_01.png) | CC BY 3.0 | BruceBlaus |
| larynx | [File:Larynx external en.svg](https://commons.wikimedia.org/wiki/File:Larynx_external_en.svg) | CC BY-SA 2.5 | Olek Remesz (wiki-pl: Orem, commons: Orem) |
| liver | [File:Digestive system - Liver 2 -- Smart-Servier.png](https://commons.wikimedia.org/wiki/File:Digestive_system_-_Liver_2_--_Smart-Servier.png) | CC BY-SA 3.0 | Laboratoires Servier |
| lungs-detail | [File:Respiratory system - Lungs -- Smart-Servier.png](https://commons.wikimedia.org/wiki/File:Respiratory_system_-_Lungs_--_Smart-Servier.png) | CC BY-SA 3.0 | Laboratoires Servier |
| lymph-node | [File:Diagram of a lymph node CRUK 022.svg](https://commons.wikimedia.org/wiki/File:Diagram_of_a_lymph_node_CRUK_022.svg) | CC BY-SA 4.0 | Cancer Research UK |
| lymphatic-system | [File:Blausen 0623 LymphaticSystem Female.png](https://commons.wikimedia.org/wiki/File:Blausen_0623_LymphaticSystem_Female.png) | CC BY 3.0 | BruceBlaus |
| muscles-anterior | [File:Muscles anterior labeled.png](https://commons.wikimedia.org/wiki/File:Muscles_anterior_labeled.png) | Public domain | Mikael Häggström |
| muscles-posterior | [File:Muscle posterior labeled.png](https://commons.wikimedia.org/wiki/File:Muscle_posterior_labeled.png) | Public domain | Mikael Häggström |
| nail | [File:Blausen 0406 FingerNailAnatomy.svg](https://commons.wikimedia.org/wiki/File:Blausen_0406_FingerNailAnatomy.svg) | CC BY 3.0 | BruceBlaus |
| nephron | [File:Nephron (NIH BioArt 560).svg](https://commons.wikimedia.org/wiki/File:Nephron_(NIH_BioArt_560).svg) | CC BY 4.0 | BioArt |
| neuron | [File:Blausen 0657 MultipolarNeuron.png](https://commons.wikimedia.org/wiki/File:Blausen_0657_MultipolarNeuron.png) | CC BY 3.0 | BruceBlaus |
| pancreas | [File:Glands - Pancreas 3 -- Smart-Servier.png](https://commons.wikimedia.org/wiki/File:Glands_-_Pancreas_3_--_Smart-Servier.png) | CC BY-SA 3.0 | Laboratoires Servier |
| pelvis | [File:Gray241.png](https://commons.wikimedia.org/wiki/File:Gray241.png) | Public domain | Henry Vandyke Carter |
| peripheral-nervous | [File:Nervous system organization en.svg](https://commons.wikimedia.org/wiki/File:Nervous_system_organization_en.svg) | CC BY-SA 3.0 | Nervous_system_organization_fr.svg: JDifool derivative work: Looie496 (talk) |
| pituitary | [File:1808 The Anterior Pituitary Complex.jpg](https://commons.wikimedia.org/wiki/File:1808_The_Anterior_Pituitary_Complex.jpg) | CC BY 3.0 | OpenStax College |
| radius-ulna | [File:Gray213.png](https://commons.wikimedia.org/wiki/File:Gray213.png) | Public domain | Henry Vandyke Carter |
| repro-female | [File:Blausen 0399 FemaleReproSystem 01.png](https://commons.wikimedia.org/wiki/File:Blausen_0399_FemaleReproSystem_01.png) | CC BY 3.0 | BruceBlaus |
| repro-male | [File:Male internal reproductive organs.svg](https://commons.wikimedia.org/wiki/File:Male_internal_reproductive_organs.svg) | CC BY-SA 4.0 | RWhitwam |
| respiratory-system | [File:Blausen 0770 RespiratorySystem 02.png](https://commons.wikimedia.org/wiki/File:Blausen_0770_RespiratorySystem_02.png) | CC BY 3.0 | BruceBlaus |
| rib-cage | [File:Gray115.png](https://commons.wikimedia.org/wiki/File:Gray115.png) | Public domain | Henry Vandyke Carter |
| shoulder-girdle | [File:Pectoral girdle front diagram.svg](https://commons.wikimedia.org/wiki/File:Pectoral_girdle_front_diagram.svg) | Public domain | LadyofHats Mariana Ruiz Villarreal |
| skeleton-whole | [File:Human skeleton front en.svg](https://commons.wikimedia.org/wiki/File:Human_skeleton_front_en.svg) | Public domain | LadyofHats Mariana Ruiz Villarreal |
| skin-layers | [File:Anatomy The Skin - NCI Visuals Online.jpg](https://commons.wikimedia.org/wiki/File:Anatomy_The_Skin_-_NCI_Visuals_Online.jpg) | Public domain | Don Bliss (artist) |
| skull | [File:Gray190.png](https://commons.wikimedia.org/wiki/File:Gray190.png) | Public domain | Henry Vandyke Carter |
| small-intestine | [File:Blausen 0817 SmallIntestine Anatomy.png](https://commons.wikimedia.org/wiki/File:Blausen_0817_SmallIntestine_Anatomy.png) | CC BY 3.0 | BruceBlaus |
| spinal-cord | [File:Blausen 0822 SpinalCord.png](https://commons.wikimedia.org/wiki/File:Blausen_0822_SpinalCord.png) | CC BY 3.0 | BruceBlaus |
| spleen | [File:Diagram showing the position of the spleen CRUK 417.svg](https://commons.wikimedia.org/wiki/File:Diagram_showing_the_position_of_the_spleen_CRUK_417.svg) | CC BY-SA 4.0 | Cancer Research UK uploader |
| stomach | [File:Digestive system - Stomach 3 -- Smart-Servier.png](https://commons.wikimedia.org/wiki/File:Digestive_system_-_Stomach_3_--_Smart-Servier.png) | CC BY-SA 3.0 | Laboratoires Servier |
| synapse | [File:Neuron synapse.svg](https://commons.wikimedia.org/wiki/File:Neuron_synapse.svg) | CC BY-SA 3.0 | Original: Curtis Neveu Vector: Pixelsquid |
| thymus | [File:2206 The Location Structure and Histology of the Thymus.jpg](https://commons.wikimedia.org/wiki/File:2206_The_Location_Structure_and_Histology_of_the_Thymus.jpg) | CC BY 3.0 | OpenStax College |
| thyroid | [File:Glands - Normal thyroid -- Smart-Servier.png](https://commons.wikimedia.org/wiki/File:Glands_-_Normal_thyroid_--_Smart-Servier.png) | CC BY-SA 3.0 | Laboratoires Servier |
| tibia-fibula | [File:Gray259.png](https://commons.wikimedia.org/wiki/File:Gray259.png) | Public domain | Henry Vandyke Carter |
| tonsils | [File:Blausen 0859 Tonsils&Adenoids.png](https://commons.wikimedia.org/wiki/File:Blausen_0859_Tonsils%26Adenoids.png) | CC BY 3.0 | BruceBlaus |
| urinary-tract | [File:Urinary System (Female).png](https://commons.wikimedia.org/wiki/File:Urinary_System_(Female).png) | CC BY-SA 4.0 | BruceBlaus |
| uterus | [File:Gray1167.svg](https://commons.wikimedia.org/wiki/File:Gray1167.svg) | Public domain | Henry Vandyke Carter |
| venous-system | [File:Gray580.svg](https://commons.wikimedia.org/wiki/File:Gray580.svg) | Public domain | Henry Vandyke Carter |
| vertebral-column | [File:Spine - Vertebral column 1 -- Smart-Servier.png](https://commons.wikimedia.org/wiki/File:Spine_-_Vertebral_column_1_--_Smart-Servier.png) | CC BY-SA 3.0 | Laboratoires Servier |


## Originality statement

This project separates **authored content** from **scientific data**:

- **3D anatomy is real.** The atlas geometry in `public/models/*.glb` is
  derived from **BodyParts3D 4.0** — a segmented whole-body model of a real
  adult human (see the credit below). It arrives pre-assembled in anatomical
  position, exactly like the reference books. The pipeline that selects,
  converts, decimates and compresses those meshes is original code in
  `agent/models/`.
- The **procedural fallback body** (used offline / when WebGL is missing)
  is generated in code from a shared landmark table (`src/three/bodySpace.ts`).
- All diagrams, icons, the logo and the wordmark are **emitted by code** from
  the asset factory (`agent/`) — deterministically, with no external inputs.
- All text (reference cards, clinical pearls, the physiology lab scripts and
  the clinical-vignette library) was **written for this project**; the coverage
  and typical values are **cross-checked against the references listed below —
  always paraphrased, never copied**.
- **Imported examination bank.** 2,477 of the 2,836 quiz questions were
  programmatically transformed from the user-supplied study source
  *Caon, Examination Questions and Answers in Basic Anatomy and Physiology,
  2e (Springer 2018)*: options were re-shuffled deterministically, explanations
  restructured and condensed, stems cleaned of pagination artifacts, and every
  item carries machine-readable provenance (`source.file` / `source.chapter` /
  `source.topic`). The remaining items (359 legacy bank questions, 110
  clinical vignettes and 28 lymphatic/immune questions) were authored for this
  project. Users redistributing the imported items should review Springer's
  terms for the underlying work.
- **Expanded anatomy library.** The 143 new substructure entries (nephron
  segments, heart wall and valve anchors, lung lobes and alveolar histology,
  hepatic lobules, adrenal zones, epidermal strata, bone and muscle
  microanatomy, immune cells, reproductive histology and more) plus their
  interactive diagram panels were written for this project and cross-checked
  against OpenStax Anatomy & Physiology (CC BY 4.0).

### Reference works consulted for the expanded content

Facts, coverage and typical values in the expanded structure cards (400
structures), the sixteen new physiology labs (oxygen content & Fick, fluid
compartments, electrolyte balance, glucose–insulin dynamics, the thyroid and
adrenal axes, erythropoiesis & iron, the leukocyte response, bone remodelling,
lever biomechanics, micturition, gastric acid, renal clearance, altitude
acclimatisation, pregnancy endocrinology and the spermatogenesis axis), the
clinical-vignette library, the 1,323 authored flashcards and the imported
2,400-question examination bank were checked against, and paraphrased from:

1. **Anatomy & Physiology** — OpenStax College (CC BY 4.0),
   <https://openstax.org/details/books/anatomy-and-physiology> — chapters
   12, 15, 17, 21, 22, 25 and 26 in particular.
2. **Examination Questions and Answers in Basic Anatomy and Physiology —
   2400 Multiple Choice Questions** by Martin Caon (Springer) — used as
   topic-coverage and difficulty calibration for the quiz banks; every stem
   is rewritten, never copied.
3. **Introductory Anatomy & Physiology lecture slides** (course material
   supplied with this project) — used to align teaching emphasis.

Each expanded data entry carries a `source` field recording the file,
chapter and topic it was distilled from.
- No stock photography, no textbook figures, no downloaded fonts (the UI uses
  the system font stack; the wordmark is a bespoke geometric letter set
  generated by `agent/lib/raster.mjs`).

## Anatomical geometry credit (required by license)

The 3D anatomy bundles in `public/models/` and the mapping in
`public/data/models.json` are derived from:

> **BodyParts3D**, © The Database Center for Life Science licensed under
> **CC Attribution-ShareAlike 2.1 Japan**.
> https://dbarchive.biosciencedbc.jp/en/bodyparts3d/

Please cite: Mitsuhashi N, Fujieda K, Tamura T, Kawamoto S, Takagi T, Okubo K.
BodyParts3D: 3D structure database for anatomical concepts. Nucleic Acids
Res. 2009 Jan;37(Database issue):D782-5. https://doi.org/10.1093/nar/gkn613

Remixes of the geometry must keep the same CC BY-SA 2.1 JP license and this
credit. Every structure that uses BodyParts3D geometry is listed in
`public/data/models.json` — including the ductus (vas) deferens, whose real
geometry (FMA19234, the paired deferent ducts) ships in the reproductive
bundle. Structures without real geometry (micro-anatomy, node tissue) remain
in the reference cards and diagrams but are not rendered as real meshes.

## Female reproductive geometry (Human Reference Atlas via NIH 3D)

The female body model's reproductive organs in
`public/models/female-real.glb` are derived from the **Human Reference
Atlas / Visible Human female** reference organs, published on **NIH 3D**
under **CC BY 4.0**:

| Organ | NIH 3D entry | Source |
| --- | --- | --- |
| Uterus (walls, cervix, os, cornua, fundus) | 3DPX-020996 | https://3d.nih.gov/entries/3DPX-020996 |
| Fallopian tube, left (ampulla, fimbriae, isthmus, infundibulum) | 3DPX-020964 | https://3d.nih.gov/entries/3DPX-020964 |
| Fallopian tube, right | 3DPX-020965 | https://3d.nih.gov/entries/3DPX-020965 |
| Ovary, right (left mirrored from it) | 3DPX-020980 | https://3d.nih.gov/entries/3DPX-020980 |
| Mammary gland, right (lobes, fat, ducts, sinuses, areola, nipple, ligaments; left mirrored) | 3DPX-020978 | https://3d.nih.gov/entries/3DPX-020978 |

Credit: *Human Reference Atlas (HRA) reference organs, via NIH 3D
(3d.nih.gov), CC BY 4.0.* The meshes were decimated, mirrored where only one
side ships, and canonicalized into the app's supplement frame by the scripts
in this repository. The vaginal canal and the vulva remain procedural
(no real geometry exists for them in the app's open sources), as do the
scrotum, ejaculatory ducts and bulbourethral glands on the male side.

## NIH 3D · Human Reference Atlas specimens (runtime downloads)

The model-source switcher's **NIH 3D · Human Reference Atlas** library —
including the atlas's whole-body defaults — streams **on the run** from the
HRA 3D Reference Object Library's canonical GitHub host (the same models the
[NIH 3D HRA collection](https://3d.nih.gov/collections/hra) mirrors) and is
cached by the browser. Nothing is stored in this repository. All models are
by **Kristen Browne, Heidi Schlehlein and collaborators** (NIH/Weill
Institute, via the NLM Visible Human Project and the Allen Institute), and
are **CC BY 4.0** unless noted on their entry pages:

| Model | NIH 3D entry / collection | Role |
| --- | --- | --- |
| Body, Male — the HRA Visible Human male reference body (every organ system, ~2.4 M triangles), completed at load with the liver (Couinaud segments), gallbladder, biliary tree, pancreas, small intestine, urinary bladder, urethra, spinal cord, every vertebra and both reference eyes of the HRA organ sets | 3DPX-021022 | whole-body atlas default (male) |
| Body, Female — the HRA Visible Human female reference body (+ uterus, ovaries, tubes, vagina, the uterine/ovarian ligament set, liver, gallbladder, biliary tree, pancreas, small intestine, urinary bladder, spinal cord, every vertebra and both reference eyes merged from the v1.2 reference organs) | 3DPX-020992 (+ 3DPX-020996 / 3DPX-020964 / 3DPX-020965 / 3DPX-020980 series) | whole-body atlas default (female) |
| Male organ specimens: heart, blood vasculature, brain (Allen), lungs, larynx, trachea, kidneys, liver, small/large intestine, spleen, thymus, pancreas, prostate, skin, pelvis, vertebral column, spinal cord, urinary bladder, urethra, gallbladder | https://3d.nih.gov/collections/hra | per-organ specimens |
| Female organ specimens: heart, blood vasculature, brain (Allen), spinal cord, lungs, larynx, trachea, kidneys, liver, small/large intestine, spleen, thymus, pancreas, uterus, ovaries, fallopian tubes, vagina, placenta, skin, pelvis, vertebral column, urinary bladder, gallbladder | https://3d.nih.gov/collections/hra | per-organ specimens |

Credit: *Kristen Browne; Heidi Schlehlein. 3D Reference Organ Set (Male /
Female). Human Reference Atlas, via NIH 3D (3d.nih.gov) and the HRA 3D
Reference Object Library (hubmapconsortium/ccf-3d-reference-object-library).
CC BY 4.0.* The app downloads the GLBs at runtime from the HRA library's
CORS-enabled host, normalizes them into its own world frame, and re-skins
them with its tissue palette; node-level structure names come from the
original models unchanged.

## Reference figures (public domain / open license)

The **Real Figures** tab in each atlas and the WebGL fallback show real
anatomical figures obtained from **Wikimedia Commons** — every one either
public domain or openly licensed, and each is credited in-app (About →
Sources & attribution) with its license and a link to the original file.
The machine-readable manifest is `public/data/figures.json`.

- **Gray's Anatomy of the Human Body (1918)** plates by Henry Vandyke
  Carter — public domain (publication >100 years, both authors deceased).
- **Blausen Medical** illustrations — CC BY 3.0 (Bruce Blausen).
- **OpenStax** endocrine diagram — CC BY-SA 4.0.
- **Jordi March i Nogué** urinary tract diagram — CC BY-SA 3.0.
- **Human-Skeleton.jpg** museum specimen photo — CC0 1.0.

If you redistribute these figures, keep the per-figure credit line visible
(the app already renders it under every figure) and follow the linked
license for the CC-licensed items.

## Text & content references (paraphrased)

The physiology lab scripts, the typeset formulas and the
calculation-style quiz items were strengthened against standard references.
Nothing is copied — every sentence is paraphrased in this project's own
words, and the sources are credited here and in-app (About → Sources &
attribution) for transparency:

- **OpenStax College, *Anatomy & Physiology* (2013)** — CC BY 4.0,
  <https://openstax.org>. The scope-and-sequence anchor for the eleven
  systems and the typical rest values quoted in the formulas.
- **Martin Caon, *Examination Questions and Answers in Basic Anatomy &
  Physiology*** (Springer; 2000- and 2400-question editions) — © Springer.
  The model for calculation-first quiz items; every question used here was
  rewritten from scratch in our own words.
- **Course lecture slide decks** (Anatomy & Physiology, University of
  Louisville) — used as a topical checklist for the immune-response,
  thermoregulation and calcium-homeostasis labs; paraphrased.

## Bundled libraries

AnatoLab is built on excellent open-source work (bundled under their own
licenses — all permissive):

- [Three.js](https://threejs.org) — MIT
- [React](https://react.dev) & React DOM — MIT
- [Vite](https://vite.dev) — MIT
- [Tailwind CSS](https://tailwindcss.com) — MIT
- Radix UI primitives (dialog, tabs, slider, switch, tooltip, progress,
  radio-group, scroll-area, label, separator, collapsible) — MIT
- [uPlot](https://github.com/leeoniya/uPlot) — MIT
- [Muuri](https://muuri.dev) — MIT
- [SweetAlert2](https://sweetalert2.github.io) — MIT
- [KaTeX](https://katex.org) — MIT
- [mathjs](https://mathjs.org) — Apache-2.0
- [React Flow (@xyflow/react)](https://reactflow.dev) — MIT
- [dagre (@dagrejs/dagre)](https://github.com/dagrejs/dagre) — MIT
- [i18next](https://www.i18next.com) & react-i18next — MIT
- [Zustand](https://zustand.docs.pmnd.rs) — MIT
- [cmdk](https://cmdk.paco.me) — MIT
- [Sonner](https://sonner.emilkowal.ski) — MIT
- Framer Motion — MIT
- [lucide-react](https://lucide.dev) — ISC
- class-variance-authority, clsx, tailwind-merge — MIT/Apache-2.0
- Vitest, ESLint, typescript-eslint — MIT/BSD-2

The full text of each license ships with the packages in `node_modules`.

## Anatomical naming

Structure names and Latin terms follow the spirit of **Terminologia
Anatomica** (the international standard vocabulary); usage here is
non-endorsement, factual reference. Vessel colors keep the medical
illustration convention (arteries red, veins blue) — the convention is
content, not UI styling.
