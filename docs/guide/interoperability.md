# Interoperability: what leaves the app, in what format

AnatoLab is local-first, but nothing is locked in: six export paths carry
the lab records, the study decks and the paper artifacts into the tools
that actually read them — health software, note apps, flashcard trainers,
imaging suites and paper — and three server-side integrations move data
under your explicit command (the FHIR R4 push, the end-to-end encrypted
WebDAV state sync and the LTI 1.3 tool). Every export is generated
locally in the browser and lands as a file you choose to save; nothing
is uploaded anywhere without a button you press.

```{admonition} TL;DR
This page maps the six export formats — **FHIR R4** (lab data), the
**Obsidian/Notion vault** (markdown, with interactive 3D embed blocks),
**BIDS** (the DICOM samples), the **Anki `.apkg`** packages (including
the image-occlusion decks and the review history), the **CSV SRS
export** and the **worksheet PDFs** — plus the **FHIR push**, the
**encrypted WebDAV sync** and the **LTI 1.3 tool** — with the one table
that answers "which button, which file" and the decision flow for which
format your target tool wants.
```

## 📤 The formats at a glance

| format | what it carries | where the button lives | the filename |
| --- | --- | --- | --- |
| **FHIR R4** (`.json`) | every logged lab reading as an `Observation`, every completed lab session as a `DiagnosticReport`, in one collection `Bundle` | each lab's notebook drawer (**FHIR (.json)**) · **Settings → Data → Export all lab data as FHIR** | `AnatoLab-FHIR-<date>.json` |
| **Obsidian / Notion vault** (`.zip`) | one Markdown folder tree — lab reports, bookmarked structures, quiz history and authored cases, with a README at the root | each lab's notebook drawer (**Obsidian vault (.zip)**) · **Settings → Data → Obsidian vault export** | `anatolab-vault-<topic>-<date>.zip` · `anatolab-vault-all-<date>.zip` |
| **BIDS-style dataset** (`.zip`) | the bundled DICOM sample series as a Brain Imaging Data Structure layout — `dataset_description.json`, participants/session/scans tables, the `.dcm` payloads byte-for-byte | the DICOM viewer's **BIDS export** button (Settings → Data points there) | `AnatoLab-BIDS-<date>.zip` |
| **Anki package** (`.apkg`) | a real SQLite collection (schema 11) carrying the live SM-2 schedule of every card plus one `revlog` review-history row per reviewed card, in `AnatoLab::<system>::<kind>` decks | the flashcards page per system · **Settings → Data** for the whole library · the occlusion page for occlusion decks | `anatolab-srs-<system>-<date>.apkg` · `anatolab-srs-all-<date>.apkg` · `anatolab-occlusion-<system>.apkg` |
| **CSV SRS export** (`.csv`) | the same decks as plain UTF-8 CSV with Anki's import directives (`#separator`/`#html`/`#tags column`) — each row carrying its live SM-2 state (due, interval, ease, reps, lapses) | **Settings → Data → Export decks (CSV)** | `anatolab-srs-all-<date>.csv` |
| **Worksheet PDFs** (`.pdf`) | the physiology labs' print-ready worksheets — procedure steps with seeded parameterized blanks, response lines, graded questions, 1–30 uniquely-seeded copies + the instructor answer key | each lab's worksheet dialog (the **Print** path) | `anatolab-worksheet-<slug>-<variant>.pdf` (multi-copy runs add `-<N>v.pdf`) |

## 🩺 FHIR R4 — lab data for health software

The notebook is a clinical-adjacent data shape, so its take-home speaks
the health-data lingua franca. Parsing stays honest: labels are matched
against the exact formats the labs log ("Cardiac output = 5.04 L/min",
"Caliper: A ↔ B", multi-readout lines joined with "·"), and anything
without a clean number+unit falls back to a `valueString` — never a
guessed quantity. The bundle carries a provenance block (source,
export timestamp, optional patient name) and a stable per-entry identity,
so re-importing or diffing two exports works.

```{dropdown} What exactly becomes an Observation?
Every logged notebook reading. The category is laboratory, the code text
is the measurement's own label, and the value is the parsed number+unit
when the label carries one. Completed lab sessions additionally become
DiagnosticReport resources, and everything rides one collection Bundle —
the export toast names the resource count it wrote.
```

### ➡️ Pushing the bundle to your own FHIR server

The same FHIR bundle can also **travel to a FHIR R4 server you trust** —
an institutional store, a research endpoint, your own test server.
Settings → Data carries the push panel under the export buttons: the
**FHIR server URL**, an optional **access token**, **Save target** (the
target and the token are stored on the device only — the token leaves
this browser solely as the push's own Bearer header) and **Push to
server**, which sends one POST of the bundle. Nothing is sent anywhere
until that button is pressed; the panel says so, and the push result
lands as a toast.

| the push contract | the detail |
| --- | --- |
| the authorization | user-authorized — your own access token, stored locally, never shared with any other feature |
| the transport | one HTTP POST of the same collection Bundle the file export writes |
| the honesty | no background sync, no retries — an explicit button press per push |

## 🗂️ The Obsidian / Notion vault

Study data as a plain Markdown folder tree inside one ZIP — one lab
report per physiology topic (built by the same export the in-app
notebook uses), the bookmarked atlas structures with links back into the
running app, the persisted quiz history and per-structure mastery, and
every authored clinical case:

| vault folder | the files |
| --- | --- |
| `Labs/` | one lab report per topic, Markdown |
| `Bookmarks/` | the saved structures, linking back into the app |
| `Quiz rationales/` | the quiz history and per-structure mastery |
| `Cases/` | every authored clinical case |

Images stay hot-linked to their original sources — the vault ships no
binary copies, and the README inside says so plainly. Anything that
reads Markdown folders (Obsidian, Notion, Foam, a plain editor) opens
it; file content is English like every other exported report in the app.

### 🧊 The 3D embed blocks

Every structure page in the vault carries an `anatolab-embed` block: a
documented comment header (the structure id, `view: focus`, `theme:
follow`), a lazy `<iframe>` into the app's own **embed mode** (the same
route with `?embed=1` appended — the app detects the parameter and
renders the study view **without the shell**: no top bar, no footer, no
floating docks, the age gate still protecting sensitive content), and
the plain-markdown deep link beside it. The iframe follows the saved
AnatoLab theme of the browser that opens it, so a vault note reads like
the app itself — the interactive 3D view right inside the note.

| the block's parts | what each does |
| --- | --- |
| the comment header | the embed's documented parameters — structure, view, theme |
| the `<iframe loading="lazy">` | the focused 3D view, embedded chrome-free via `?embed=1` |
| the plain deep link | the same route without the embed parameter — the full app on demand |

## 🧠 BIDS — the DICOM samples for imaging suites

The bundled phantom sample series leaves the viewer as a BIDS-compatible
dataset: `dataset_description.json`, a README, participants tables,
per-subject session tables and per-sample scan rows, with every `.dcm`
payload copied byte-for-byte into `sub-<id>/ses-<id>/anat/`. The scope is
stated in the README itself: the pixel data stays in its native DICOM
encoding — a BIDS-compatible organization of the original files, not a
NIfTI conversion. Entity labels are normalized to the alphanumeric set
BIDS filenames allow, and one subject/session's files share the series
with sequential run labels so every path stays unique.

## 🗂️ Anki `.apkg` — both directions

| direction | what happens |
| --- | --- |
| **Export** | one click builds a genuine Anki package in the browser: a SQLite collection carrying the live SM-2 schedule of every structure/fact/lab card, organized into `AnatoLab::<system>::<kind>` decks; the occlusion page exports its own deck (`AnatoLab::Occlusion`) with the artwork and the occluder overlay as media, identical artwork deduplicated into one file |
| **Import** | drop an `.apkg` (a real ZIP + SQLite parse in-house) or a front/back TSV onto the flashcards page and the cards join the SM-2 store with their schedules preserved (zstd "newest format" packages are refused with the compatible-export hint) |

```{dropdown} A CDN hiccup ate my .apkg export — now what?
The SQLite engine that writes the package loads from a CDN at export
time. If that fetch fails, the export falls back to the CSV deck export
(the `#separator`/`#html`/`#tags column` directives included) and says so
— the CSV carries the same rows with their live SM-2 state.
```

## 📄 CSV — the plain-text fallback

The whole-library deck export as one CSV: front, back, tags (system +
kind + topic), then the card's live SM-2 state (due date, interval days,
ease, reps, lapses) — so Anki's text import maps the first three columns
automatically, and any other study tool can read the schedule columns at
its own choice.

## 🖨️ Worksheet PDFs — paper in, history out

The lab worksheet generator turns any authored lab into a print-ready
PDF: A4 or US Letter, procedure steps with seeded parameterized blanks
(every variant draws its own values via a deterministic PRNG — re-print
the same variant number and the same sheet comes back), response lines,
graded questions, and the instructor answer-key variant. 1–30
uniquely-seeded student copies ride one file. The quiz side has its own
paper bridges (worksheets, cut-out sheets, printed exams with the
store-and-grade loop) — see
{doc}`the Quiz Center page </guide/quiz>`.

## 🔐 The end-to-end encrypted state sync (your own WebDAV)

Settings → Data → **Sync (end-to-end encrypted)** moves the whole local
study state — progress, preferences, decks, notes — to **your own
WebDAV server**: a NAS, a cloud drive, any endpoint you control. The
snapshot is encrypted **on this device** with your passphrase
(PBKDF2-HMAC-SHA-256 at 310,000 iterations deriving an AES-GCM-256 key,
WebCrypto, a fresh 12-byte IV per snapshot) before it ever touches the
wire — the server never sees plaintext, and wrong-passphrase pulls fail
the GCM authentication honestly.

| the sync contract | the detail |
| --- | --- |
| the fields | the WebDAV folder URL · username · password · the encryption passphrase |
| **Push** | writes the encrypted snapshot to the server — one explicit button, never automatic |
| **Pull** | fetches, decrypts and applies the snapshot through the same import path as the backup file (a two-step confirm — a pull replaces the local state) |
| the last-sync stamp | shown under the buttons; "Never synced" until the first push |
| the honesty | the credentials and the passphrase are stored on this device only; losing the passphrase means losing the snapshot — there is no recovery |

```{note}
The app stays offline-first: the sync is a pair of explicit buttons, not
a background service. Between machines, the order is export → push from
the old device, pull → import on the new one — or skip the server
entirely and move the one-file backup (below).
```

## 🎓 LTI 1.3 — the classroom server as an LMS-gradable activity

The classroom server (the desktop app's local origin, the dev/preview
servers — anything mounting the relay) can additionally mount a
**zero-dependency LTI 1.3 tool** at `/lti`, turning the local classroom
into a launchable, gradeable LMS activity. It is opt-in: the
`ANATOLAB_LTI=1` environment switch (the standalone relay also accepts a
`--lti` flag), with the platform registration read from
`ANATOLAB_LTI_CONFIG` or the built-in template at
`public/data/lti-platform.json` — until the registration is filled in,
every `/lti` endpoint answers **503 with a plain pointer** instead of
pretending to work.

| the tool's pieces | what each does |
| --- | --- |
| **JWKS** | an RSA-2048 keypair generated on first run, exported at `GET /lti/keys` so the platform verifies the tool's JWTs |
| **OIDC login** | `GET /lti/login` redirects to the platform's authentication request with the standard third-party-initiation parameters; state + nonce travel in a signed cookie |
| **Resource launch** | `POST /lti/launch` verifies the platform's `id_token` — RS256 against the platform JWKS, `iss`/`aud`/`exp` with a 300 s clock skew, a **10-minute nonce replay cache**, the required LTI 1.3 claims — then answers a signed session cookie and a 302 into the classroom route with the mapped role |
| **Deep linking** | `POST /lti/deep-link` verifies a DeepLinkingRequest and answers the auto-submitting, signed `LtiDeepLinkingResponse` content items |
| **AGS score postback** | `POST /lti/scores` validates the tool session and posts a score to the platform's line item through the full OAuth2 client-credentials exchange (a client-assertion JWT signed with the tool key, the token cached) |

```mermaid
flowchart TD
    LMS["The LMS platform"] -->|"1 · the instructor picks the tool"| LOGIN["GET /lti/login"]
    LOGIN -->|"2 · redirect: the authentication request"| LMS
    LMS -->|"3 · POST /lti/launch (the signed id_token)"| LAUNCH["launch validation"]
    LAUNCH --> V{"RS256 vs the platform JWKS ·<br/>iss / aud / exp · the nonce cache"}
    V -->|"valid"| SESSION["a signed session cookie +<br/>a 302 into the classroom, role mapped"]
    V -->|"invalid"| REJ["refused — no launch"]
    SESSION --> ROOM["the classroom room runs"]
    ROOM -->|"a seat's grade"| AGS["POST /lti/scores"]
    AGS -->|"OAuth2 client credentials +<br/>the score POST"| LMS
```

Every verification piece is a pure exported function, exercised headless
by the test suite and `node tools/ltiTool.mjs --selftest` — the full
accept/reject matrix runs without an LMS.

## 🧭 Which format do I need?

```mermaid
flowchart TD
    A["AnatoLab export"] --> B{"Where is the data going?"}
    B -->|"health software, an EHR sandbox,<br/>a research pipeline" | FHIR["FHIR R4 (.json)<br/>Observations + DiagnosticReports<br/>(or Push to server — the same bundle)"]
    B -->|"a note app — Obsidian,<br/>Notion, Foam" | VAULT["The Markdown vault (.zip)<br/>four folders + a README"]
    B -->|"Anki or another<br/>flashcard trainer" | ANKI{"Flashcards"}
    ANKI -->|"a real package" | APKG["Anki .apkg<br/>live SM-2 schedules"]
    ANKI -->|"plain text" | CSV["CSV export<br/>Anki import directives"]
    B -->|"an imaging suite<br/>(BIDS-aware tools)" | BIDS["BIDS dataset (.zip)<br/>native .dcm payloads"]
    B -->|"paper" | PDF["Worksheet PDFs<br/>seeded variants + answer key"]
```

```{tip}
Everything above exports FROM the app. The full-device backup (progress,
preferences, decks, notes in one JSON file) is a different path —
**Settings → Data → Export** — and the import side of that pair is how
you move between machines; the encrypted WebDAV sync (above) is the same
move through your own server. See
{doc}`the offline & desktop guide </guide/offline-desktop>`.
```
