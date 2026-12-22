# The Explorer, the DICOM viewer & the plate packs

Three companion surfaces, one page — pick yours:

| you want to… | open |
| --- | --- |
| sculpt the body layer by layer, chrome-free | **The Explorer** (`/explorer`) |
| read your own DICOM slices like a workstation | **The DICOM viewer** (`/dicom`) |
| print study plates for paper | **The plate packs** (`/plates/:system`) |

## The Explorer (`/explorer`)

The fullscreen, chrome-free 3D anatomy studio — a focused, immersive companion
to the study atlas, built around a hierarchical **Build the body** structure
tree. The four build layers, in anatomy's own assembly order:

::::{grid} 1 2 3 3
:gutter: 2

:::{grid-item-card} 🦴 1. Skeleton
The bones first — the deep frame everything else hangs on.
:::

:::{grid-item-card} 🧠 2. Deep organs
The viscera — cardiovascular, respiratory, digestive, urinary, endocrine,
lymphatic and nervous (plus the age-gated reproductive set).
:::

:::{grid-item-card} 💪 3. Muscles
The muscular layer wrapping the organs.
:::

:::{grid-item-card} 🧴 4. Skin & surface
The integumentary seal — the body's outer surface.
:::

::::

The tree in detail:

- **The hierarchical structure tree** — the left rail is a cascading tree in
  anatomy's own assembly order: four main headings (**1. Skeleton → 2. Deep
  organs → 3. Muscles → 4. Skin & surface**), region subheadings, organ
  system subheadings, and the `partOf` families nesting to the deepest
  structural level (Long bone → Compact bone → Osteon). The tree IS the
  navigation.
- **The universal eye toggle** — every node of the tree carries an eye icon
  that hides or shows its whole visibility scope on the live 3D stage; a
  partially hidden heading reports its mixed state. The body is sculpted
  layer by layer: hide the whole pelvis, show one specific muscle, add the
  skin back — all through the same one control at every level.
- **Global and local tree controls** — Expand all / Collapse all, a per-branch
  chevron, and a search box that flattens the tree to its matches (name,
  Latin, id, summary). A 3D pick auto-expands the selected structure's branch
  and glides its row into view.
- **Build every layer up to here** — each layer heading carries the one-click
  progressive assembly: skeleton first, then +organs, then +muscles, then
  +skin.
- **Bottom control deck** — the six standard anatomical view presets
  (Anterior / Posterior / Left / Right / Superior / Inferior — pure snaps
  that keep your zoom), a live "Selected: N" readout with **Clear selection,
  Centre, Isolate, Hide**, and the same body-layer chips the atlas carries.
- **Floating details card** — the selected structure's name, Latin name,
  system chip, summary, the bookmark toggle and a one-click **Open in the 3D
  Atlas** deep link.
- **Search online + Ask AI** — the details card's research cluster:

  | target | what opens |
  | --- | --- |
  | Wikipedia article / Google search / PubMed literature | the structure's pre-filled query on a public source |
  | ChatGPT · Claude · Copilot · Perplexity · Gemini | the assistant with the structure's name and Latin nomenclature already in the prompt |

  The query templates live in the research menu — nothing is sent anywhere
  until you pick a target. ChatGPT, Claude, Copilot and Perplexity open with
  the prompt pre-typed; Gemini has no public prefill, so its prompt is
  copied to the clipboard and a toast tells you to paste it.
- **Share / Reset** — Share copies the exact view (`?cat=…&sel=…`) as a deep
  link; Reset clears the selection, hidden parts and camera in one click.
- **True fullscreen**, a collapsible rail (auto-collapsed on phones), Esc to
  clear the selection, and skeleton loaders while the content and meshes
  stream.
- Everything is bidirectionally connected with the same selection contract as
  the atlas: click the 3D organ → its branch expands and the details card
  opens; click a tree row → the camera flies onto the organ.

## The DICOM viewer (`/dicom`)

Reads `.dcm` files with the in-house DICOM Part-10 parser — no file ever
leaves the device:

| capability | what it supports |
| --- | --- |
| **Transfer syntaxes** | uncompressed (explicit/implicit little-endian, explicit big-endian), RLE Lossless (a hand-rolled PackBits codec), JPEG Baseline/Extended (through the browser's own image codec). JPEG-LS and JPEG 2000 are refused with readable errors — no browser codec, the honest scope, with the re-export hint |
| **Multi-frame files** | frame scrubber and play mode |
| **Values & windows** | rescale into Hounsfield units, the file's own window honored, window/level sliders, the classic CT presets, invert, slice stepping, per-file metadata |
| **MPR** | load a stack of slices for the orthogonal coronal and sagittal reformats beside the axial view — crosshairs synced, click to move the slice |
| **Annotation pins** | click to place pins with optional notes and a JSON export |
| **Correlate 3D** | the **Correlate 3D** toggle builds the procedural atlas thorax beside the slice stack and cuts it **at the same level**: one shared 0–1 fraction maps the DICOM slice index to the model's cross-section depth, so sweeping either slider moves both planes together — the "At this level" list names the modeled structures the cut passes through, the stack direction can be inverted (series ordering conventions differ), and the honest note rides the stage: illustrative correlation, the procedural model is not patient-specific |

The classic CT window presets, one tap each:

| preset | window center / width (HU) | the read |
| --- | --- | --- |
| **Soft tissue** | 40 / 400 | the standard abdomen read |
| **Lung** | −600 / 1,500 | the air-filled read |
| **Bone** | 300 / 1,500 | the dense read |
| **Brain** | 40 / 80 | the narrow grey-matter read |

Reached from the atlas cross-section console.

```{tip}
Load a *stack* of slices, not just one — the coronal and sagittal MPR
reformats only unlock when there is a volume to reformat, and the
crosshairs stay synced across all three planes.
```

```{tip}
**Pair the viewer with the atlas cross-section**: the atlas toolbar's
CT-style clipper teaches the axial / coronal / sagittal orientations on
the procedural model, and the viewer's **Correlate 3D** mode then holds
that model beside your real DICOM stack at the same swept level — see
{doc}`the atlas guide </guide/atlas>`.
```

## The plate packs (`/plates/:system`)

One plate per page (image + credit + license + source URL) through a print
stylesheet that hides the app chrome — print it or save it as PDF from the
browser dialog. Opened from the atlas's Real Figures tab; every plate's
credit and license ride the print.

The study plates also carry an **offline schematic pack** for the
histology side: twelve original schematic plates ship inside the app
(files under `public/assets/plates/`), and the histology surfaces — the
slide viewer's per-plate toggle and the block-face viewer's stack — can
render them instead of the remote micrographs: a micrograph that cannot
load falls back to its plate automatically, the substituting plate wears
the honest "Schematic plate (offline pack)" badge, and the whole stage
then works with no network at all (the toggle also lives in the viewer
itself). The drawings are original project artwork, so the vendored pack
changes nothing about the repository's third-party license surface.

| fact | the value |
| --- | --- |
| the pack | 12 original schematic plates (two-tone drawings with labelled leader lines, no photographic content) |
| the coverage | 12 slide-library micrographs — skin, compact bone, skeletal muscle, blood smear, aorta, alveolus, stomach, small intestine, colon, liver, kidney, lymph node |
| the honesty | labelled for what they are: schematic illustrations beside the real micrographs, never instead of them when the remote is reachable |

## ❓ Explorer, DICOM & plates questions

```{dropdown} The Explorer or the 3D Atlas — which one?
Different jobs. The Explorer is the fullscreen, chrome-free studio for
building and sculpting the body — its tree IS the navigation. The atlas is
the reading workspace: the structure tree, the reading panes, the diagrams.
The details card's **Open in the 3D Atlas** carries your selection straight
over when you want the full card.
```

```{dropdown} Do my DICOM files leave the device?
No — the in-house DICOM Part-10 parser and the canvas renderer both run in
the browser; the annotation pins live in an in-memory map. Nothing is
uploaded anywhere, and nothing about your files is stored after you close
the tab.
```

```{dropdown} Which DICOM compressions can it read?
The classic uncompressed encodings (explicit / implicit little-endian,
explicit big-endian), RLE Lossless (a hand-rolled PackBits codec) and JPEG
Baseline/Extended (through the browser's own image codec). JPEG-LS and
JPEG 2000 have no browser codec and are refused with a readable, honest
error — plus the hint to re-export the file in a supported form.
```

```{dropdown} Can I print the plates?
Yes — each plate renders through a print stylesheet that hides the app
chrome, so **Print** (or "Save as PDF") from the browser dialog gives you a
one-plate-per-page study sheet with the credit, license and source URL
riding along.
```
