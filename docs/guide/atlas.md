# The 3D Atlas

The atlas (`/atlas/body`, `/atlas/:system`) is the real-body study workspace:
every system's **real meshes** (BodyParts3D, CC BY-SA — 240 real-mesh
anatomical parts in all) stream over the whole-body stage, beside the
structure tree, the reading panes and the 2D surfaces.

::::{tab-set}

:::{tab-item} 🧑‍🎓 Cramming an exam
Start from a region card (`/atlas/body?region=thorax`) to compress one body
area across every system, sort the tree by **Mastery** to surface what you
don't know, and read the weakest cards top-down — the clinical mini-cases
behind their reveal are the exam-question fuel.
:::

:::{tab-item} 🧑‍🏫 Teaching a class
Turn on **X-ray** and the **living atlas** so the heart beats while you
talk, seed a **pathology overlay** (atheroma, hypertrophy) for the clinical
beat, and sweep the **cross-section** live on the projector.
:::

:::{tab-item} 🔭 Exploring
Just click — every pick runs the same cinematic flight and lights the
whole entity (the Sternum's manubrium + body + xiphoid together) while the
reading pane opens. When the mood strikes, switch **Model sources** to a
real NIH Human Reference Atlas body.
:::

::::

## Region-first browsing

The default atlas page renders the *whole body* — every system's real meshes
in one scene (~2 MB, streamed and cached) — beside a row of region cards,
each with its own body silhouette. **All** shows everything; **Head & Neck**
filters the scene to head-and-neck structures only (across all systems) and
frames the camera on them. The structure tree follows the filter, and the
region lives in the URL (`/atlas/body?region=thorax`) — region views are
deep-linkable, shareable and survive a reload, and selecting a structure
keeps the region filter around it.

The region cards, and what each frames:

| region card | what it frames |
| --- | --- |
| **All** | everything — every system's meshes in one scene |
| **Head & Neck** | skull, brain, face, senses and the cervical spine |
| **Thorax** | heart, great vessels, lungs and the rib cage around them |
| **Abdomen** | digestive organs, kidneys and the great abdominal vessels |
| **Pelvis** | pelvic girdle, bladder, reproductive organs and floor |
| **Back & Trunk** | spine, deep back muscles and the trunk wall |
| **Upper Limb** | shoulder girdle, arm, forearm and hand |
| **Lower Limb** | hip, thigh, leg and foot — the weight-bearing limb |
| **Whole body** | structures that span regions — skin, marrow, the trunk wall |

The 707 structure reference cards by system (counted from the eleven
anatomy files — see {doc}`the census </reference/numbers>`):

```{figure} /_static/structures-by-system.png
:alt: A bar chart of the 707 structure reference cards by system — skeletal 125, cardiovascular 90, nervous 90, down to lymphatic 35.
:width: 100%
Every system's deck size — the tree's sort orders and the quiz hubs all
read the same counts.
```

## The workspace

A persistent system pill bar (Whole Body + **Eyes** + all 11 systems + Back
to Systems — always reachable, no dead-end navigation) sits under a breadcrumb
(Home › Atlas › system › structure). Below it: a collapsible structure-tree
sidebar and three workspace tabs — **3D Model / 2D Diagram / Real Figures** —
with the active tab mirrored into the URL (`?tab=…`, deep-linkable). The
**Study tools** button beside the tab bar jumps to the Study Hub tab, and the
bedside reading lives on the Clinical tab.

The three workspace tabs, each mirrored into the URL (`?tab=model`,
`?tab=diagram`, `?tab=figures`):

::::{grid} 1 2 3 3
:gutter: 2

:::{grid-item-card} 🧊 3D Model
The real-mesh stage: every system streams over the whole body, with the
full viewer-control bar beneath the canvas.
:::

:::{grid-item-card} 🗺️ 2D Diagram
The system's real medical illustration (Blausen, Gray 1918, OpenStax,
NIH/NCI, Servier, CRUK) — interactive and colour-blind-safe.
:::

:::{grid-item-card} 📚 Real Figures
46 openly licensed anatomical illustrations, hot-linked from their
original Wikimedia Commons files — nothing stored in the repo, every
plate individually credited.
:::

::::

**Eyes study view (`/atlas/eyes`)** — a dedicated pill that lifts the two
detailed eye assemblies (cornea, sclera, iris, lens, ciliary body with
zonules, retina, choroid, humors, macula, fovea, optic disc, extraocular
muscles) out of the skull onto a focused stage with both optic nerves
converging on the optic chiasm.

## The structure tree

A hierarchical **Region → Layer → Items** tree (layer tiers run surface →
visceral, each with its own count and collapse state), three sort orders
(Region / A–Z / Mastery — persisted), a filter box and full keyboard walking
(↑/↓/Enter). The tree carries the `part-of` family tier as a collapsible
sub-section — parts nest beneath their parent row (Carpal bones → the eight
carpals, each its own pickable bone) — and the **bidirectional body-layer
filter**: the toolbar's body-layer chips drive BOTH the canvas and the tree,
in the one canonical taxonomy:

| layer | what it holds |
| --- | --- |
| **Skin** | the integument (skin, hair, nails, cutaneous glands) |
| **Surface** | the subcutaneous soft-tissue layer (superficial veins, adipose tissue, the breast) |
| **Muscles** | skeletal muscle tissue only — every named muscle, superficial and deep, plus the diaphragm and the sphincters |
| **Deep** | bones, cartilage, joints, teeth, blood and lymphatic conduits, peripheral nerves, meninges |
| **Organs** | the viscera, heart, brain/CNS organs, sensory organs, glands, lymph nodes, histology |

## The selection contract

Clicking a structure **any** way — a tree row, a 3D mesh pick, a diagram
hotspot, a tour stop — runs the identical sequence: the cinematic camera
flight onto the structure's comfortable framing (the focused part fills
roughly a third of the frame, with its neighborhood around it — see
{ref}`the framing contract <atlas:framing>`), the highlight, the floating 3D
callout label, the tree scrolling to the active row and the reading panes
refreshing. Picking a structure that is built from several meshes highlights
the **whole entity** — the Sternum lights up manubrium + body + xiphoid
together — and picking one PART of a covered whole turns the composite into
a translucent ghost shell. Clearing the selection restores the full pin pool
and returns the camera to the previous view.

## Research the selection — Search online & Ask AI

Every selected structure (in the atlas Details pane and the explorer's
floating details card alike) carries the **research cluster**: **Search
online** opens the structure's pre-filled query on a public source
(Wikipedia article search, a general Google search, or PubMed's biomedical
literature), and **Ask AI** opens an AI assistant with the structure's
name and Latin nomenclature already in the prompt — the query templates
live in the research menu, nothing is sent anywhere until you pick a
target.

## Model sources — real anatomy, honestly credited

The **3D Model** toolbar opens the **Model sources** picker:

| source | what it is | when to use it |
| --- | --- | --- |
| **The AnatoLab Core Atlas** (default) | the Z-Anatomy-referenced male/female rigs over the BodyParts3D real-mesh bundles, all 11 systems, offline and instant | everyday study — instant, offline |
| **The NIH 3D · Human Reference Atlas library** | the whole-body reference bodies downloaded **on the run** (details below) | when you want the HRA Visible Human bodies at full detail |

About the NIH library:
  the whole-body reference bodies (`3d.nih.gov` entries **3DPX-021022
  "Body, Male"** and **3DPX-020992 "Body, Female"** — the HRA Visible Human
  reference bodies, CC BY 4.0, ~2.4 M triangles with every organ system as
  named, pickable structures), which **complete themselves at load time** by
  merging their HRA organ sets (the liver with Couinaud segments, the
  biliary tree, every individual vertebra, both eyes mapped onto the app's
  own eye structures; the female merges her uterus, ovaries, tubes and
  ligament set). The stomach, esophagus and the male tract beyond the
  prostate are not yet published in the HRA library — the model cards note
  it honestly. Every mesh resolves onto a real app structure; every specimen
  carries its provenance + license and links to its `3d.nih.gov` entry.
  NIH 3D serves no CORS headers, so the browser streams the same models from
  the HRA library's canonical GitHub host and persists them in the
  **Cache API** — each specimen downloads **once per browser** and later
  visits load instantly. **No GLB is stored in the repository.**

Availability is context-aware: while a system is active, every specimen that
carries no meshes for that system disables with a tooltip instead of landing
a broken viewport. The default atlas body follows the Settings → Reproductive
anatomy choice.

```{warning} The NIH reference bodies are a real download
The male body is a large download (~56 MB + the completion sets), the
female ~52 MB — streamed once per browser into the Cache API, then instant
on every later visit. On a metered connection, the AnatoLab Core Atlas
(default) is fully offline and instant.
```

## Viewer controls

A solid bar BENEATH the 3D canvas — never floating over the anatomy:

| control | what it does |
| --- | --- |
| **Per-layer visibility switches** | Skin & hair / Superficial / Intermediate muscles / Deep / Organs — remove the skin to study the muscles, hide the organs to read the skeleton |
| **Layer-depth peel slider** | the progressive depth peel, five classes in one sweep |
| **Isolate / clip / transparency / X-ray** | isolate-mode dimming, the cross-section console (axis + sweep + the live slice readout + pinned notes and calipers), organ transparency, X-ray |
| **Render-quality ladder** | Auto / Low / Medium / High / Ultra plus the presentation-grade tiers **Extreme** (3× supersampling), **Cinematic** (3.5× + 8K shadow maps) and **Hyper** (4×) — applied live, no reload |
| **Body-model switch** | female / male / both full-body models, camera pad, auto-rotate, labels, screenshot download |
| **Proportions** (Adult / Child / Infant) | the demographic profile rescales the live meshes to illustrative pediatric proportions — teaching data, stated as such |
| **Radiodensity view** | CT-aligned grayscale tissue shading (an HU-informed illustrative tint — never a diagnostic read) |
| **Pathology** | the disease-state picker — Healthy · Atheroma · Hypertrophy — with the **Stage** slider that matures the staged disease 0–100 % |
| **Trauma overlay** | the staged-injury picker — the intact body, the femoral midshaft fracture or the patellar ligament tear — with the **Healing stage** slider walking the four-phase arc |
| **Custom labels** | your own persistent pins on any structure — text + colour, saved per profile, following every scene |
| **The VR button** (WebXR) | appears only when the device reports immersive-vr support: one tap hands the canvas to the headset for the session; exiting VR from the headset restores the desktop view — unsupported devices see no button at all (no dead ends) |
| **CT-style cross-section** | the plane axis selector (axial / coronal / sagittal) beside the sweep slider, with the live slice readout naming and depth-ordering the structures the plane passes through |
| **The atlas caliper** | pick two structures, read the true nearest-point distance in millimetres and log the reading to the lab notebook |
| **Report an anatomical error** | the errata reporter — a local correction draft tied to the live structure, exportable as JSON or one click from a prefilled GitHub issue |

(atlas:framing)=
```{note} **The framing contract.** A focused structure fills roughly **a
third of the view** — the camera parks far enough that the part reads inside
its neighborhood (neighbors give the position, the highlight gives the
subject). The two-beat cinematic flight pulls back first (the
spatial-orientation beat), then dollies onto that framing; reduced-motion
snaps instead. The flight speed is a persisted preference (Settings → 3D
Model → Camera speed).
```

## Anatomy in motion

- **The living atlas** — a toolbar switch makes the heart beat in sequence
  (atria, ventricles, valves) and sends a pulse wave down the welded arterial
  chains, each vessel dilating as the wave passes its height. Respects
  reduce-motion.
- **Pathology overlays, staged** — the disease-state picker: atheroma seeds
  lipid plaques along the living arterial tree; hypertrophy holds the left
  ventricle enlarged with a darker myocardium while the beat still runs.
  Both rebuild on every scene swap and clear back to the healthy body — and
  the **Stage** slider inside the picker now matures the staged disease
  continuously from 0 to 100 %: the plaques grow and densify, the ventricle
  widens, and the staged state reads at whatever severity the lesson needs.
- **The trauma overlay** — one picker over: the intact body, a **femoral
  midshaft fracture** (overriding fragments with the hematoma) or a
  **patellar ligament tear** (the fiber-disrupted tube beside the intact
  contralateral one). The **Healing stage** slider walks the documented
  four-phase fracture-healing arc — inflammation → soft callus → hard
  callus → remodeling — with the live phase named in the picker (the full
  table lives on {doc}`the advanced overlays page </guide/advanced-atlas>`).
- **Radiodensity view** — the CT-gray tissue shading toggle: an HU-informed,
  illustrative alignment of the tissue palette onto the CT grayscale — the
  hint says exactly what it is not (a diagnostic read).
- **Proportions** — the Adult / Child / Infant segmented control rescales
  the live meshes to illustrative pediatric proportion profiles; the hint
  states they are teaching figures, not patient-specific growth data.

## The advanced overlays

The deeper study surfaces arm from the same toolbar and the search
palette's Go-to list: the **fascial-plane explorer** (ten translucent
sheets with their surgical corridors and the live corridor check), the
**fetal-shunt animator** (the two fetal circulation streams as live bead
trains, with the per-vessel flow calibration readout), the **lymphatic
macro-view** (the eight node-station chains, each system's drainage, and
the micro-lymphatic capillary sprays), the **anatomical-variations**
picker (**thirteen** documented variants on the live model), the
**cranial-nerve tracer** (a twelve-nerve walking panel with branching
patterns, anastomoses and course variants), the **palpable-landmarks**
overlay (**fourteen** clinical surface landmarks), the **natural
asymmetry** notes, the **historical-instruments archive** (eight modeled
instruments, with the true-scale toggle), the **block-face viewer** (the
micro-CT-style stack bridge) and the **trauma overlay**. One table per
overlay, on {doc}`the advanced overlays page </guide/advanced-atlas>`.

## Custom labels — your own persistent 3D pins

The toolbar's **Custom labels** popover pins a short note with a colour
onto the currently selected structure: type the note, pick one of the
swatches, press **Pin label**, and the pin anchors on the model beside
the built-in callout labels. The pins persist per profile (the store
survives reloads), re-anchor on every scene swap, and can be removed
one-by-one, cleared in bulk, or hidden behind the master switch without
dropping them — up to the cap the popover states.

| control | where | what it does |
| --- | --- | --- |
| the composer | the **Custom labels** popover | note text + colour swatches + **Pin label**, on the live selection |
| the pin list | the same popover | every pinned label with its structure name and a one-tap remove |
| **Clear all** | the same popover | drops every pin in one click |
| the master switch | the toolbar cell | hides the pins without deleting them |

## Comparative anatomy & surgical guides on the Real Figures tab

A system's **Real Figures** tab carries two study additions below the
plates (see {doc}`the advanced overlays page </guide/advanced-atlas>` for
the tables):

- **the comparative-anatomy card** — the human baseline of the covered
  system read against the three mammalian models of pre-clinical
  bioengineering training (canine, feline, porcine), one trait table per
  species tab (Trait · Human · Species · Why it matters) with the honest
  scope note at the header; and
- **the surgical procedure guides** — seven step-by-step landmark
  walk-throughs, each tied to the fascial plane and the museum instruments
  the atlas carries, with read-aloud per step, keyboard step-through and a
  session checklist.

## The community errata tool

The toolbar's **Report an anatomical error** opens the errata reporter:
any structure card or 3D mesh can carry a correction draft — the live
selection pre-fills the structure, the note field describes the error,
and drafts stay on the device until you choose to send them. The export
paths are a JSON file (for the repository's issue tracker, email, a
course forum) or **Open GitHub issue**, which opens the prefilled content
issue in a new tab — nothing leaves the device until that button is
pressed.

```mermaid
flowchart LR
    A["Pick a structure<br/>(the live selection pre-fills it)"] --> B["Write the note<br/>(what is wrong + the correct fact)"]
    B --> C["Save draft<br/>(stored on this device only)"]
    C --> D{"How does it leave?"}
    D -->|"Export JSON"| E["the file — attach it anywhere"]
    D -->|"Open GitHub issue"| F["the prefilled issue<br/>opens in a new tab"]
```

## Anatomical supplements & the female body

The real bundles ship only whole-organ geometry, so the viewer attaches
**procedural completions** fitted against the real anchors: the **macro
nephron** beside the left kidney (glomerulus in a translucent Bowman
capsule, the loop of Henle hairpin, vasa recta); the **male tract
completion**; and the **female assembly** (anteverted uterus, tubes with
fimbriae, follicular ovaries, vaginal canal, breasts on the chest wall). All
supplement organs are pickable, labelled and age-gated like every other
part. Setting the body model to **Female** mounts a **real** female pelvic
assembly (uterus, fallopian tubes and ovaries from the Human Reference Atlas
/ Visible Human female, via NIH 3D, CC BY 4.0) — see
{doc}`the census </reference/numbers>` for exactly what is real and what is
modelled.

## The reading panes

- **Info panel** (progressive disclosure): summary + function, a key-facts
  tier, deep-dive accordions grouped into standard sections (Anatomy / Blood
  supply / Innervation / Histology / Development) with per-item read-aloud,
  clinical mini-cases behind a reveal, etymology under the Latin name,
  related-structure jumps and **"See it in action"** links that deep-link
  into the physiology lab step that animates the structure.
- **2D Diagram** — the system's real medical illustration (Blausen, Gray
  1918, OpenStax, NIH/NCI, Servier, CRUK), interactive and colour-blind-safe.
- **Real Figures** — 46 openly licensed anatomical illustrations, hot-linked
  from their original Wikimedia Commons files (nothing stored in the repo),
  individually credited with license and source.

## The vessel chain

The real-body atlas bridges the measured vessel-chain gaps so the trees read
continuous — the common + external iliac arteries, the axillary artery, the
popliteal, the brachiocephalic veins, the azygos vein, the thyroid arteries,
the cisterna chyli and the sympathetic trunk — every bridge seated on its
measured docking box (all 22 junctions weld within 7 mm, locked by an audit
test). The **pulmonary circuit completes the same way**: the left and right
pulmonary arteries run from the trunk's bifurcation out to the lung hila
and the four pulmonary veins return into the left atrium's posterior walls
— the heart reads as a CLOSED loop, and picking the pulmonary trunk or the
left atrium lights the whole unit (the branches and veins register under
their parent structures). The Core Atlas additionally authors the cranial
nerves I–XII as tubes along their real courses.

## Flashcards from the atlas

The atlas's flashcard surface carries a full control bar — Previous (←) /
Flip card (Space) / Next (→), audio pronunciation, shuffle and reset deck —
and the back's three SM-2 confidence ratings (Again / Good / Mastered) each
showing their honest next-review interval. See {doc}`/guide/quiz`.

## ❓ Atlas questions

```{dropdown} Why did the organ I clicked turn translucent?
You picked one PART of a covered whole — the composite turns into a
translucent ghost shell so the part reads as one solid highlight. Pick the
parent row in the tree instead and the whole entity lights up (the
Sternum: manubrium + body + xiphoid together).
```

```{dropdown} How do I get the full body back?
Click the empty space beside the anatomy — the selection clears, the full
pin pool returns and the camera flies back to the previous view. A stuck
region filter lives in the URL: drop `?region=…` or click the **All**
region card.
```

```{dropdown} Is the female body real geometry or modelled?
Both, and it says so. Setting the body model to **Female** mounts a real
female pelvic assembly (uterus, fallopian tubes and ovaries from the Human
Reference Atlas / Visible Human female, via NIH 3D, CC BY 4.0), while the
breasts and vaginal canal are procedural completions fitted against the
real anchors — the {doc}`census </reference/numbers>` lists, structure by
structure, which is which.
```

```{dropdown} Can I measure real distances on the model?
Yes — the **atlas caliper**: pick two structures and read the true
nearest-point distance in millimetres, with the reading logged to the lab
notebook (exportable as Markdown / PDF from the lab side).
```
