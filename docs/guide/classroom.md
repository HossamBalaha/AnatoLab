# Classroom live mode

Present-this-case sessions with a class code (`/classroom` — a MAIN nav tab):
the instructor drives one case through its phases, every joined device
follows the shared clock live, students submit their diagnosis into the
presenter's live tally.

## Zero-config multi-device rooms

Real multi-device rooms are **zero-config**: the app's own dev / preview /
desktop servers mount the classroom server at `/classroom-relay` on the same
origin — the relay is a zero-dependency WebSocket server that ships *inside*
the app itself. The Classroom page auto-detects it and every room opens
multi-device by default — **nobody types an address, an IP or a port.**

- The presenter shares a **JOIN LINK** (a URL that opens the classroom with
  the code pre-filled, built from the machine's LAN address) or the **QR
  plate** (camera-ready); students who open it pick their name and press
  Join.
| where you run it | the room transport |
| --- | --- |
| The **desktop app** (easiest) | the relay rides the app's own local origin automatically |
| `npm run dev` / `npm run build && npm start` | the dev / preview server mounts the relay at `/classroom-relay` |
| The **published static site** | same-browser rooms via BroadcastChannel — or the instructor runs the standalone `node tools/classroom-relay.mjs` relay for real multi-device rooms |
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

## Staged case walkthroughs

The presenter picks one of the authored case bundles (or an
instructor-authored one) and walks the room through its phases on a shared
clock — every device follows the same phase at the same time, and every
diagnosis pick lands in the live tally:

| phase | what happens on every screen |
| --- | --- |
| **Presentation** | the history and vitals of the case |
| **Localize the lesion** | every student clicks the live 3D body on their own screen |
| **Trace the circuit** | the vessel path the pathology travels |
| **Graded diagnosis** | the verdict with the mechanism — first-try scoring is honest |

## The roster & the grade ledger

- **Roster import** — the lobby imports a CSV class list
  (name/id/email columns) or types students in one by one (duplicate-name
  protection); the roster rides the room, so remote followers pick their
  seat from the same list.
- **The shared grade ledger** — every diagnosis pick appends an identical
  ledger row in every room tab AND into the shared ledger (the browser's
  Origin Private File System, cross-tab live sync, with graceful
  fallbacks). The grade book panel adds peer-comparison analytics — per-seat
  totals with class percentile, per-case difficulty, class summary — with
  the export/clear tools behind device-local instructor accounts (salted
  SHA-256; an identity gate, not server security — stated honestly).
