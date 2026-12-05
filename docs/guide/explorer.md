# The Explorer, the DICOM viewer & the plate packs

## The Explorer (`/explorer`)

The fullscreen, chrome-free 3D anatomy studio — a focused, immersive companion
to the study atlas, built around a hierarchical **Build the body** structure
tree:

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
  | Wikipedia / Radiopaedia / GeekyMedics … | the structure's pre-filled query on a public medical source |
  | ChatGPT · Claude · Copilot · Perplexity · Gemini | the assistant with the structure's name and summary already in the prompt |

  The query templates live in the research menu — nothing is sent anywhere
  until you pick a target.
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

Reached from the atlas cross-section console.

## The plate packs (`/plates/:system`)

One plate per page (image + credit + license + source URL) through a print
stylesheet that hides the app chrome — print it or save it as PDF from the
browser dialog. Opened from the atlas's Real Figures tab; every plate's
credit and license ride the print.
