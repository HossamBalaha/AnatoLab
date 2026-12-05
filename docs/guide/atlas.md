# The 3D Atlas

The atlas (`/atlas/body`, `/atlas/:system`) is the real-body study workspace:
every system's **real meshes** (BodyParts3D, CC BY-SA — 230 real-mesh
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
| **Isolate / clip / transparency / X-ray** | isolate-mode dimming, the top-down clipping plane, organ transparency, X-ray |
| **Render-quality ladder** | Auto / Low / Medium / High / Ultra plus the presentation-grade tiers **Extreme** (3× supersampling), **Cinematic** (3.5× + 8K shadow maps) and **Hyper** (4×) — applied live, no reload |
| **Body-model switch** | female / male / both full-body models, camera pad, auto-rotate, labels, screenshot download |
| **The VR button** (WebXR) | appears only when the device reports immersive-vr support: one tap hands the canvas to the headset for the session; exiting VR from the headset restores the desktop view — unsupported devices see no button at all (no dead ends) |
| **CT-style cross-section** | the plane axis selector (axial / coronal / sagittal) beside the sweep slider, with the live slice readout naming and depth-ordering the structures the plane passes through |
| **The atlas caliper** | pick two structures, read the true nearest-point distance in millimetres and log the reading to the lab notebook |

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
- **Pathology overlays** — the disease-state picker: atheroma seeds lipid
  plaques along the living arterial tree; hypertrophy holds the left
  ventricle enlarged with a darker myocardium while the beat still runs.
  Both rebuild on every scene swap and clear back to the healthy body.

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
