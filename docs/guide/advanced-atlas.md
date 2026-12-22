# The atlas's advanced overlays

Beyond the everyday atlas controls (X-ray, cross-sections, pathology —
see {doc}`the atlas guide </guide/atlas>`) sit the deeper study surfaces:
3D overlays armed from the viewer toolbar, a floating tracer panel, two
standalone side rooms reached from the search palette's **Go to** list,
and the clinical staging overlays that joined them.

```{admonition} TL;DR
This page covers the toolbar-armed overlays — **the fascial-plane
explorer** (with the live corridor check), **the fetal-shunt animator**
(with the flow-calibration readout), **the lymphatic macro-view** (with
the micro-lymphatic capillaries), **the anatomical-variations picker**
(thirteen documented variants), **the radiodensity view**, **the
proportions profiles** (adult / child / infant), **the palpable
landmarks** (fourteen), **the natural-asymmetry notes**, **the trauma
overlay** (with the healing-arc slider) and **the custom labels** —
plus **the cranial-nerve tracer** (a toolbar launcher that floats over
the model pane), the **historical-instruments archive** and **block-face
viewer** (their own pages under `/atlas/museum` and `/atlas/blockface`),
and the **comparative-anatomy card** + **surgical procedure guides** on
the Real Figures tab. One table per overlay: what it shows, its
controls, and where the switch lives.
```

## 🧻 The fascial-plane explorer

The switch **Fascial planes** in the 3D Model toolbar arms ten translucent
teal sheets at their anatomically-plausible body-space seats; the caption
opens the plane picker. Each entry lists the surgical corridor it defines,
and picking one brightens that plane and pulses the structures it encloses
on the live model.

| the plane (region) | what it wraps / the corridor |
| --- | --- |
| **Investing layer of deep cervical fascia** (neck) | the outer sleeve of the neck — the envelope every other neck plane sits inside |
| **Pretracheal fascia** (anterior neck) | the trachea, thyroid and larynx — the pretracheal corridor |
| **Carotid sheath** (lateral neck) | the common carotid, internal jugular and vagus — the vascular corridor of the neck |
| **Scarpa's fascia** (lower abdomen) | the membranous subcutaneous layer — the plane beneath the skin incision |
| **Rectus sheath** (anterior abdominal wall) | the rectus abdominis in its aponeurotic wrap |
| **Transversalis fascia** (abdominal wall) | the endo-abdominal fascia lining the peritoneal cavity |
| **Iliotibial tract** (lateral thigh) | the tensor–gluteal band down to the lateral tibial condyle |
| **Fascia lata** (thigh) | the thigh's deep fascia envelope |
| **Thoracolumbar fascia** (back) | the low-back envelope around the erector spinae — the lumbar corridor |
| **Renal (Gerota's) fascia** (retroperitoneum) | the perirenal fat and kidney — the surgical plane of renal exposure |

| control | where | what it does |
| --- | --- | --- |
| the arm switch | the 3D Model toolbar, **Fascial planes** | mounts all ten sheets over the live anatomy |
| the plane picker | the **Fascial planes** caption (underlined) | one row per plane with its corridor note; a pick brightens the plane and pulses the structures it encloses |
| **Check corridor** | the selected plane's row | measures the live corridor between the plane's boundary pair on the model (in millimetres) and reads it against the plane's documented tolerance range — the verdict says within / wider than / narrower than documented, with the "documented ranges are educational approximations" note |
| disarm | the same switch | removes the sheets; the selection survives for the next arm |

## 👶 The fetal-shunt animator

The switch **Fetal shunts** animates the fetal circulation on the live
body: two bead trains ride hand-authored routes through the fetal heart,
and the three shunt structures pulse on every pass so the foramen ovale,
the ductus arteriosus and the ductus venosus read even before the beads
arrive. Reduced motion parks the trains as a static circuit.

| stream | colour | the route it rides |
| --- | --- | --- |
| **left** (oxygenated) | crimson | placenta → umbilical vein → ductus venosus → IVC → right atrium → **foramen ovale** → left atrium → left ventricle → ascending aorta toward the brain |
| **right** (deoxygenated share) | cobalt | right atrium → right ventricle → pulmonary trunk → **ductus arteriosus** → descending aorta → umbilical arteries → back to the placenta |

The caption opens the **Flow calibration** readout: each vessel's bead
speed is calibrated to its documented caliber class, so the narrow ductus
venosus reads the fastest linear velocity and the wide ductus arteriosus
the slowest — with the illustrative m/s figures printed per segment and
the honest note that they are teaching figures, not Doppler data.

```mermaid
flowchart TD
    PL["Placenta"] --> UV["Umbilical vein"]
    UV --> DV["Ductus venosus<br/>(the liver bypass)"]
    DV --> IVC["Inferior vena cava"]
    IVC --> RA["Right atrium"]
    RA -->|"foramen ovale"| LA["Left atrium"]
    RA --> RV["Right ventricle"]
    RV -->|"ductus arteriosus<br/>(past the high-resistance lungs)"| DAo["Descending aorta"]
    LA --> LV["Left ventricle"]
    LV --> AAo["Ascending aorta<br/>(to the brain)"]
    AAo --> DAo
    DAo --> UA["Umbilical arteries"]
    UA --> PL
```

```{tip}
Pair the animator with the **fetal-circulation physiology lab** — its Watch
view narrates the same route while an interactive node graph traces it,
and the lab's particle flows ride the identical stream colours, so the
atlas overlay and the lab read as one lesson.
```

## 🟢 The lymphatic macro-view

The switch **Lymphatic map** arms the node-station overlay: glowing lymph
nubs at the seats the lymphatic builder authors against, joined by a
translucent vessel web that funnels into the cisterna chyli and up the
thoracic duct. The **Lymphatic map** caption opens the drainage mapping of
the *active* system — the beds that glow brighter on the model while their
system owns the atlas.

| the eight curated chains | where they sit |
| --- | --- |
| **cervical** | along the carotid sheath, both sides |
| **axillary** | the mid-axilla cluster |
| **mediastinal** | between the lungs, along the trachea |
| **celiac** | around the coeliac trunk |
| **para-aortic** | flanking the aorta |
| **mesenteric** | along the mesenteric arcades |
| **pelvic** | the pelvic sidewalls |
| **inguinal** | the groin beds |

| control | where | what it does |
| --- | --- | --- |
| the arm switch | the 3D Model toolbar, **Lymphatic map** | mounts the stations and vessel web |
| the drainage list | the **Lymphatic map** caption | the active system's primary nodal beds, each with its drainage note; the listed beds glow brighter on the model |
| **Micro-lymphatic capillaries** | its own toolbar switch | sprays the capillary fans around each node station — an illustrative capillary density, labelled as such in the hint and the popover note (the same seeded fan at every station, not individual anatomy) |

## 🧬 Anatomical variations

The picker **Variations** stages one of thirteen documented variants on
the live model — variant geometry lands at the exact body-space seat the
textbook structure occupies, and a true absence (the palmaris longus
story) actually hides the textbook structure instead of drawing a ghost.
Each row carries its prevalence note and an honest teaching line.

| variant | what it shows |
| --- | --- |
| **Absent palmaris longus** | the flexor overlay thins but grip is unaffected — absent in about 14 % of limbs |
| **Superficial radial artery** | the radial artery crosses the wrist's flexor surface in front of the tendons — an aberrant pulse can sit at the base of the thumb |
| **Accessory renal artery** | an extra renal artery from the aorta to the kidney's pole — the renal-surgery and transplant pitfall |
| **Situs inversus** | the viscera mirrored left-to-right — apex, stomach, spleen and liver on the opposite side |
| **Persistent left SVC** | the left superior vena cava never regressed — venous return drains through the coronary sinus |
| **Retroaortic left renal vein** | the left renal vein passes behind the aorta — the aortic-surgery hazard |
| **Bile duct variant** | the cystic duct joins low or spirals the hepatic duct — the classic cholecystectomy trap |
| **Fetal Circle of Willis** | the posterior cerebral arteries are fed almost wholly by the carotids through large patent posterior communicating arteries |
| **PCom hypoplasia** | the posterior communicating arteries narrow to near-strings, so the circle cannot cross-shunt when a feeder narrows |
| **Persistent trigeminal artery** | an embryonic carotid–basilar link kept into adult life — found in well under 1 % of angiograms |
| **Cervical rib** | a supernumerary rib from C7 crossing toward the first rib over the subclavian artery — the thoracic outlet story |
| **Lumbar rib** | a small supernumerary stub riding from L1 into the renal bed — the plain-film mimic of a renal mass |
| **Os acromiale** | the acromion's accessory centre never fuses, leaving a mobile suture line under the deltoid |

| control | where | what it does |
| --- | --- | --- |
| **Textbook anatomy** (the default) | the **Variations** picker | the standard body |
| a variant row | the **Variations** picker | stages the variant; the button label carries the active variant's name until you return to textbook |

## 🩻 The radiodensity view

The **Radiodensity view** switch retints the live meshes with CT-aligned
grayscale tissue shading — the HU-informed luminance of each tissue class
(bone bright, air dark, soft tissue in between) with a subtle cool
blue-gray cast, blended over the shared tissue palette. The label and the
hint both state the honest scope: it is an illustrative alignment for
teaching the CT look, not a diagnostic read.

| control | where | what it does |
| --- | --- | --- |
| the switch | the 3D Model toolbar, **Radiodensity view** | swaps the shared tissue palette for the CT-gray shading, live on every mesh |

## 👶 The proportions profiles

The **Proportions** segmented control (Adult / Child / Infant) rescales
the live meshes to illustrative pediatric proportion profiles — the
relatively larger head, shorter limbs and smaller trunk fractions of the
growing body. The per-mesh scale factors are captured before the first
rescale so returning to Adult restores the exact original geometry; the
hint states plainly that the profiles are illustrative pediatric
proportions, not patient-specific growth data.

| profile | what it shows |
| --- | --- |
| **Adult** (the default) | the standard adult proportions |
| **Child** | the school-age proportions — larger head-to-trunk ratio, shorter limbs |
| **Infant** | the infant proportions — the head dominates, the limbs shorten further |

## 🩹 The trauma overlay

The **Trauma overlay** picker stages one of the two teaching injuries
beside the live anatomy, then walks its healing arc with the **Healing
stage** slider (0–100 %, 5 % steps). The staged geometry is deterministic
— the same jitter every arm — and hides itself whenever its anchor
structures are missing from the live scene.

| the staged injury | what it shows |
| --- | --- |
| **Intact body** (the default) | no overlay — the healthy reference |
| **Femoral midshaft fracture** | the midshaft fragments override and the hematoma swells; the callus arc walks the documented healing stages |
| **Patellar ligament tear** | the torn fiber tube beside the intact contralateral one — the atlas carries no ligament structure, so the tubes span the patella-to-tuberosity anchors |

The healing arc itself — the same four phases the fracture-healing
physiology lab and the staged callus geometry document:

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Inflammation : stage 0–24 %
    Inflammation --> SoftCallus : stage 25–49 %
    SoftCallus --> HardCallus : stage 50–79 %
    HardCallus --> Remodeling : stage 80–100 %
    Remodeling --> [*] : near-anatomical alignment
    note right of SoftCallus
        the translucent early callus
        bridges the fragments
    end note
```

| control | where | what it does |
| --- | --- | --- |
| the picker | the 3D Model toolbar, **Trauma overlay** | stages the intact body or one of the two injuries |
| **Healing stage** | the picker, while an injury is staged | drags the 0–1 stage with the live phase label — inflammation → soft callus → hard callus → remodeling |

## 🤲 The palpable-landmarks overlay

The switch **Landmarks** arms ring-and-dot markers at fourteen documented
surface landmarks, each anchored to the structure it names. The caption
opens the landmark picker: every row carries its surface note, and
selecting one pulses its anchor on the live model and opens the full
clinical fact beneath the row.

| the landmark | the surface note |
| --- | --- |
| **McBurney's point** | right iliac fossa — the appendix base's surface projection |
| **Sternal angle (angle of Louis)** | the manubriosternal joint — the 2nd costal cartilages |
| **Thyroid cartilage notch** | the laryngeal prominence — the Adam's apple |
| **Costal margin** | the 7th–10th cartilage rim |
| **Iliac crest** | the hip-hands resting rail |
| **Greater trochanter** | the lateral hip post |
| **Patella** | the floating knee shield |
| **Radial pulse point** | the distal radial gutter |
| **Anterior superior iliac spine** | the groin fold's corner |
| **Umbilicus** | the navel — the L3–L4 level |
| **Pubic symphysis** | the pelvic brim's front midline |
| **Vertebra prominens (C7)** | the first prominent neck spinous tip |
| **Head of fibula** | the lateral knee knob |
| **Deltoid tuberosity** | the humerus's lateral mid-shaft ridge |

| control | where | what it does |
| --- | --- | --- |
| the arm switch | the 3D Model toolbar, **Landmarks** | mounts all fourteen markers on their anchor structures |
| the picker | the **Landmarks** caption | one row per landmark — the note, and on selection the full clinical fact + the anchor pulse |

## ⚖️ The natural-asymmetry notes

The **Natural asymmetry** toggle stages the documented population-level
asymmetries on the live model, and its popover lists every fact with its
honest note. Where the meshes cannot show a fact (the liver is one mesh,
the paired organs symmetric), the fact rides as the note instead — the
hint says exactly that: illustrative teaching data, never a patient scan.

| the documented asymmetry | the note it carries |
| --- | --- |
| **Liver lobe dominance** | the right hepatic lobe normally dominates the left by volume — the atlas models the liver as one mesh, so the fact rides as a note |
| **Kidney height** | the right kidney sits roughly 1–1.5 cm lower than the left (the liver's right-lobe push) |
| **Right middle lobe** | the right lung carries three lobes against the left's two — the heart carves the left's notch |
| **Gonadal volume** | the paired gonads differ side to side — the right testis commonly sits higher; the meshes stay symmetric, so the fact rides as a note |
| **Dominant forearm volume** | the dominant side carries a little more forearm muscle volume (+4 % here, simplified to the right side) |

## 🏷️ Custom labels

The **Custom labels** cell pins your own persistent notes on the model —
text + colour, saved per profile, re-anchored on every scene swap, with
the composer, the list, the one-tap removes and the master switch. The
full control table lives on {doc}`the atlas guide </guide/atlas>`.

## 🧠 The cranial-nerve tracer

The launcher **Cranial nerve tracer** in the 3D Model toolbar opens a
floating panel over the atlas model pane. The panel lists all twelve
cranial nerves as selectable rows; picking one walks its course step by
step — each step selects, focuses and pulses the live mesh it names, so
the trace is the anatomy itself moving, not a diagram.

| control | what it does |
| --- | --- |
| the nerve list | all twelve nerves, `↑ ↓` to walk them, `Enter` to trace the focused one |
| the step walk | `← →` between course steps; `Enter` applies the step; `Esc` closes the panel |
| **Branches** | the branching-pattern rows — V1/V2/V3 for the trigeminal, the five facial branches, the pharyngeal and recurrent-laryngeal vagal branches, the accessory's spinal and cranial roots (a nerve the atlas models as one structure reads its row on the trunk's own mesh) |
| **Anastomoses** | the documented cross-nerve links — the chorda tympani riding V3 with VII's taste fibers, the accessory's cranial root joining the vagus at the jugular foramen |
| **Course variant** | the probabilistic course variants — the auriculotemporal loop, the marginal-mandibular dip, the right non-recurrent laryngeal nerve |
| the honest guard | the trace runs on the **nervous system** view — anywhere else the panel offers the one-click jump there instead |

```{note}
The same twelve nerves are quizzed in the **cranial-nerve-exam physiology
lab** and authored as tubes along their real courses in the Core Atlas —
trace first, then let the lab ask you about the lesion signs.
```

## 🏛️ The historical-instruments archive (`/atlas/museum`)

A standalone side room: the collection list on the left, the live
diorama on the right (stacked on phones), prev/next walking the eight
instruments, and the reader card carrying each piece's year, inventor,
use and supersession — with the atlas structures it interacts with linked
straight into the atlas. Reach it from the search palette (`Ctrl/⌘+K` →
**Historical Instruments**).

| instrument | what the card carries |
| --- | --- |
| **Laennec's stethoscope (1816)** | the turned wooden cylinder — inventor René Laennec |
| **Binaural stethoscope (1852)** | the two-ear form that replaced it |
| **Sims vaginal speculum (1861)** | rides the same age gate as the reproductive system it serves |
| **Trephine** | the cranial bore |
| **Trocar with cannula** | the decompression access set |
| **Obstetric forceps** | the delivery instrument |
| **Aural speculum** | the ear canal view |
| **Ophthalmoscope (1851)** | the fundus view |

The **Historical true scale** toggle (the same toolbar) renders each
instrument at its documented typical length beside a fixed reference
rail — museum dimensions instead of the diorama's display scale, so the
pieces read at the size a cabinet actually holds them.

## 🪟 The block-face viewer (`/atlas/blockface`)

The micro-CT-style reconstruction bridging the macro 3D atlas and the
microscopy stage: pick a structure (search + system filter over the
histology slide library) and its plates stack as equal-spaced textured
planes in a private 3D stage. The depth slider sweeps a highlight plane
through the block — the plates ahead of it fading away exactly like a
microtome shaving a block-face series. The read card carries the plate
under the cursor (title · stain · magnification), and two bridges run
out: one to the macro atlas, one to the microanatomy quiz.

| control | what it does |
| --- | --- |
| the picker | search + system filter over the histology slide library (up to eight plates stack per block) |
| the depth slider | sweeps the cut plane through the stack |
| the read card | the plate under the cursor — title, stain, magnification |
| **Offline schematic plates** | renders the vendored schematic plates (the offline pack) instead of the remote micrographs — the badge under a substituting plate says so, and a micrograph that fails to load falls back to its plate automatically |
| the two bridges | jump to the structure in the atlas, or into a microanatomy round |

## 🔬 The comparative-anatomy card (the Real Figures tab)

Below a system's openly licensed plates, the **comparative-anatomy card**
reads the human baseline of the covered system against the three
mammalian models of pre-clinical bioengineering training — canine, feline
and porcine. One collapsible header per system; inside, one tab per
species (plus the Human-baseline tab), each a trait table — **Trait ·
Human · Species · Why it matters** — authored from standard
veterinary-anatomy teaching, with the honest scope note at the header
(illustrative comparisons, always confirm against your curriculum's
specimens).

| fact | the value |
| --- | --- |
| the chapters | **7** body systems — cardiovascular, respiratory, digestive, urinary, skeletal, muscular, nervous |
| the species per chapter | **3** — canine · feline · porcine |
| the tabs | Human baseline + one per species |
| the honest scope | the header's note — authored educational content, clinical teaching values, never a specimen measurement |

## 🧷 The surgical procedure guides (the Real Figures tab)

Beside the comparative card, the **surgical procedure guides** step
through seven classic procedures landmark by landmark — the plain
walk-through of pre-clinical training, not a surgical protocol (the panel
says so, and points at your program's operative steps and supervision).
Each procedure carries its fascial-plane link (jumping straight to the
atlas overlay's plane), its linked museum instruments, per-step
read-aloud, keyboard step-through (previous / next step), a session
checklist (mark each step done; the checklist clears on your next visit)
and the after-the-procedure note.

| the procedure | the approach |
| --- | --- |
| **Tracheostomy — the open surgical airway** | the pretracheal corridor |
| **Cricothyrotomy — the emergency surgical airway** | the emergency airway through the cricothyroid membrane |
| **Appendectomy — the McBurney gridiron approach** | the right iliac fossa, from McBurney's point |
| **Carotid endarterectomy — exposing the carotid sheath** | the carotid sheath corridor |
| **Chest tube — tube thoracostomy at the safe triangle** | the safe triangle of the chest wall |
| **Inguinal hernia repair — the open Lichtenstein approach** | the inguinal canal planes |
| **Radial artery cannulation — the arterial line at the wrist** | the radial pulse point |

## 🧭 Pick your overlay — reader paths

::::{tab-set}

:::{tab-item} 🧑‍🎓 Cramming an exam
The surgical planes, the fourteen landmarks and the thirteen variations
are classic practical-exam questions — arm one overlay at a time, rotate
the model, and say the corridor, the clinical fact or the prevalence out
loud before you read the picker's note.
:::

:::{tab-item} 🧑‍🏫 Teaching a class
The fetal-shunt animator on the projector is the whole embryology
lecture in one switch — pair it with the tracer panel (a cranial nerve a
day) and the museum's Laennec card for the history beat. The trauma
overlay's healing arc pairs with the fracture-healing lab: the slider on
the model, the phases on the bench.
:::

:::{tab-item} 🔬 Bridging scales
Block-face first (how the section was cut), the cross-section quiz next
(which plane you are reading), then microanatomy (what the tissue is) —
three surfaces, one skill. The radiodensity view bridges the other way:
the CT look on the model before the DICOM viewer's real windows.
:::

::::
