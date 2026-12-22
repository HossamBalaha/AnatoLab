# Classroom live mode

Present-this-case sessions with a class code (`/classroom` — a MAIN nav tab):
the instructor drives one case through its phases, every joined device
follows the shared clock live, students submit their diagnosis into the
presenter's live tally. A whole **Live tools** rail rides the same room —
laser pointer, shared 3D pins (with real geometric projections onto the
stage), breakout rooms, the relay race, session replay, threaded
discussions, the shared concept-map board, peer tutoring matching and
student case peer review — plus the presenter-only surfaces: **ghost
mode** (invisible observation) and the **class dashboard**. Everything is
cataloged on {doc}`the classroom tools page </guide/classroom-tools>`;
the room basics (codes, rosters, the grade ledger) live here.

## 📡 Zero-config multi-device rooms

Real multi-device rooms are **zero-config**: the app's own dev / preview /
desktop servers mount the classroom server at `/classroom-relay` on the same
origin — the relay is a zero-dependency WebSocket server that ships *inside*
the app itself. The Classroom page auto-detects it and every room opens
multi-device by default — **nobody types an address, an IP or a port.**

- The presenter shares a **JOIN LINK** (a URL that opens the classroom with
  the code pre-filled, built from the machine's LAN address) or the **QR
  plate** (camera-ready); students who open it pick their name and press
  Join. A room riding a manual relay shares its **relay URL and token in
  the link itself** — a guest from another institution opens it and dials
  the right relay without typing anything (the join card shows the
  *Linked from another institution* badge when the link carried one).

| where you run it | the room transport |
| --- | --- |
| The **desktop app** (easiest) | the relay rides the app's own local origin automatically |
| `npm run dev` / `npm run build && npm start` | the dev / preview server mounts the relay at `/classroom-relay` |
| The **published static site** | same-browser rooms via BroadcastChannel — or the instructor runs the standalone `node tools/classroom-relay.mjs` relay for real multi-device rooms (its `ws://` address can also be typed once into the classroom's **Advanced** row, or carried by a shared guest link) |

- The transport owns the room code, and the presenter answers every join
  with a full state sync (plus a 12 s presence beacon and roster hygiene)
  so late joiners, reconnects and relay restarts self-heal.

```{note}
The desktop app (and any local `npm run dev` / `npm run build && npm start`
session) carries the relay automatically — that is the easiest way to run
real multi-device rooms. The published static site cannot host a WebSocket
server, so it falls back to same-browser rooms unless the instructor runs
the standalone relay.
```

### 🎭 The two room roles

| role | the room in four steps |
| --- | --- |
| **Presenter** (instructor) | Press **Open a room** — a six-letter class code appears → share the code (or the JOIN LINK / QR plate) → stage a case → advance the phases; every follower screen follows yours live. The presenter panel also carries **Ghost mode** (invisible observation — instructor-account gated) and the **Class dashboard** |
| **Follower** (student) | Get the six-letter code from the presenter (or open the join link) → pick your name and press **Join** → follow the phases as they advance → submit your diagnosis when the room asks |

```{tip}
**Project the QR plate, not the code.** The plate renders the join *link* —
so a phone camera lands on an address that device can actually reach (the
presenter's LAN address), with the room code already filled in.
```

```{dropdown} How is a classroom room created?
Press **Open a room** on the Classroom page — the app generates a
**six-letter class code** and opens the live room on that device (over the
site's own classroom server when one is present, otherwise same-browser).
Followers type the code into the Join card, or open the JOIN LINK /
scan the QR plate, pick their name from the roster, and press Join.
```

```{dropdown} Does the classroom need the internet?
No hosted service — the relay is a zero-dependency WebSocket server that
ships inside the desktop app and the dev/preview servers, so devices join
over your **local network** (classroom, lab LAN). The published static site
cannot host a WebSocket server, so from GitHub Pages the rooms run
same-browser unless the instructor runs the standalone
`node tools/classroom-relay.mjs` relay — on any machine the class can
reach. Nothing is uploaded to anyone's cloud, either way.
```

## 🎬 Staged case walkthroughs

The presenter picks one of the authored case bundles (or an
instructor-authored one) and walks the room through its phases on a shared
clock — every device follows the same phase at the same time, and every
diagnosis pick lands in the live tally:

| phase | what happens on every screen |
| --- | --- |
| **Presentation** | the history and vitals of the case |
| **Localize the lesion** | every student clicks the live 3D body on their own screen |
| **Reveal** | the localization is confirmed with the clinical why |
| **Trace the circuit** | the vessel path the pathology travels |
| **Graded diagnosis** | the verdict with the mechanism — first-try scoring is honest |
| **Done** | the answer, the explanation and the clinical lens |

## 🧾 The roster & the grade ledger

- **Roster import** — the lobby imports a CSV class list
  (name/id/email columns) or types students in one by one (duplicate-name
  protection); the roster rides the room, so remote followers pick their
  seat from the same list.
- **The shared grade ledger** — every diagnosis pick appends an identical
  ledger row in every room tab AND into the shared ledger (the browser's
  Origin Private File System, cross-tab live sync, with graceful
  fallbacks). The grade book panel adds peer-comparison analytics — per-seat
  totals with class percentile, per-case difficulty, class summary — with
  the export/clear tools riding the grade-book card directly (no
  instructor-account gate: the ledger never leaves the device, so the old
  device-local password gate guarded nothing real — the destructive clear
  keeps its two-step confirm). The room's **Print** button produces the
  session's paper record as a PDF.

| roster CSV column | required | what it feeds |
| --- | --- | --- |
| **name** (or student / learner) | yes — a header row is detected case-insensitively; a headerless file reads the first column as the name | the seat each follower picks when joining |
| **id** (id / no / number / matric / sid) | optional | the row's stable student id |
| **email** (any column matching *mail*) | optional | contact bookkeeping — nothing is ever sent |

Duplicate names collapse on import (the same protection as the typed
one-by-one add), quotes and CRLF are handled, and blank rows are skipped.

```{dropdown} What happens if the presenter's tab closes?
Followers keep **re-announcing every 1.5 s**; after **40 seconds** without
any presenter message the follower tabs show an honest "Presenter lost"
card (the room is waiting, not dead). If the presenter's tab returns, the
room resumes automatically — the next presence beacon re-syncs the roster
and the live phase. A *closed* room (Close room) signs every follower out
with a toast instead.
```

```{dropdown} Where do the grades live, and how do I export them?
On the presenter's device only: the shared ledger is one JSON file in the
browser's Origin Private File System (BroadcastChannel keeps every tab of
that browser in sync; localStorage and session-memory are the graceful
fallbacks). The grade book's **Export CSV** writes one row per graded pick
— room, seat, case, pick, correct, timestamp — and the room's **Print**
button saves the session's paper record as a PDF. Clearing is two-step
(armed label → click again) and erases only the device's own copy.
```

## 🧭 Run a session — reader paths

::::{tab-set}

:::{tab-item} 🧑‍🏫 Instructor — host a room
1. Open the **desktop app** (easiest — the relay rides it automatically),
   go to **Classroom → Host a room → Open a room**.
2. Import the class list (CSV) or type students in; the roster rides the
   room.
3. Share the **JOIN LINK** or project the **QR plate**; watch the seats
   arrive.
4. **Stage a case** and advance the phases — every follower follows, and
   every diagnosis lands in the live tally and the grade book.
:::

:::{tab-item} 🎓 Student — join a room
1. Open the join link the instructor shared (the code is pre-filled) — or
   type the six-letter code into the Join card.
2. Pick your name from the roster and press **Join**.
3. Follow the phases as they advance: click the live 3D body when the room
   asks *where does the lesion live*, then commit your diagnosis — your
   pick locks in and the verdict reveals with the class.
:::

::::
