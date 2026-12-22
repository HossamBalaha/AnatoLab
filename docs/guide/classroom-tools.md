# The classroom live tools

The Classroom tab carries a tool rail beyond the staged case walkthrough —
laser pointer, shared 3D pins, breakout rooms, the relay race, session
replay, threaded discussions, the shared concept-map board, peer
tutoring matching and student case peer review — every one riding the
same room transport the case itself uses. The presenter's panel adds
**ghost mode** (invisible observation) and the **class dashboard**. This
page catalogs the tools; the room basics (codes, joining, rosters, the
grade ledger) live on {doc}`the classroom guide </guide/classroom>`.

```{admonition} TL;DR
This page covers the **Live tools** rail of the Classroom tab: the
**laser pointer**, **shared 3D pins** (with their geometric projections
onto the stage), **breakout rooms**, **relay race**, **session replay**,
**discussion board**, **shared concept map**, **peer tutoring** and
**student case peer review** — plus the presenter-only **ghost mode**
and **class dashboard**, the **TURN / WebRTC** configuration (with the
no-TURN direct LAN mode) and the **offline queue** (the exponential
backoff ladder). One table per tool for controls and scoring, the
observable message kinds on the wire, and one sequence diagram each of a
breakout session and the ghost-mode handshake.
```

## 🧰 Where the tools live

The Classroom page's **Live tools** card (the wrench icon) stacks the
panels: the shared 3D stage on top (mounted whenever a 3D tool needs it),
then the laser, pins, race, breakouts, replay, discussion, concept-map,
tutoring and peer-review panels, with the TURN settings under the
**Advanced** row. The stage's system follows the live case, and its
picker can override. The presenter's own panel carries **Ghost mode**
and the **Class dashboard** buttons.

## 🔴 The laser pointer

The presenter arms the laser, and every structure clicked in the shared
3D stage beams to the whole room: each follower's stage pulses that
structure and a floating **LIVE** chip carries its name for three
seconds.

| side | what you see |
| --- | --- |
| **Presenter** | the **Laser pointer** arm button; once armed, every structure click is beamed (rate-limited to one per 200 ms so a wander never floods the room) |
| **Follower** | the pointed structure pulses for ~1.4 s with the live name chip; the panel names whatever the presenter is pointing at |

## 📌 Shared 3D pins

Any participant — presenter *and* followers — can drop a pin at a
structure: arm pin mode, click the structure in the shared stage, and
every tab's pin list updates live. Followers' stages auto-focus and
flash the pinned structure the moment it lands, and every live pin is
**projected geometrically onto the stage box**: the pin's anchor is the
structure's world-space position (its part-of family's bounding-box
center, or the canonical micro-surface station for proxied micro
structures) and its screen-space twin rides beside the list — so a pin
landed on a follower's canvas sits at the same anatomical point the
dropper aimed at, following the camera until the pin clears.

| pin fact | the value |
| --- | --- |
| who can pin | everyone in the room (presenter included) |
| the pin list | a colour dot, the structure's name, who dropped it, and a **Focus** button (camera flight + pulse) |
| the stage projection | the pin's DOM twin over the canvas — world anchor → screen coordinates, hidden when the anchor leaves the view or the clip plane cuts it |
| pin colours | a stable per-seat hash over an eight-colour palette — a seat's pins never change colour |
| the cap | the room keeps the last **16** pins (the oldest is evicted) |
| clear-all | the presenter's **Clear all pins** |

## 🚪 Breakout rooms

The presenter splits the room's seats into 2–8 sub-rooms and can send
the staged case to every one of them, then recall everyone to the main
room. Each sub-room is just another room code derived from the main one —
the relay needs no change, and the presenter sees every room's code to
read aloud.

| the scheme | the detail |
| --- | --- |
| the sub-room code | `<MAIN>-<LETTER>` — the main six-letter code plus **A** through **H** (e.g. `AB12CD-A`) |
| the grouping | round-robin by a stable hash of the seat name — the same roster always lands in the same groups, whatever order the seats arrived |
| the bounds | 2–8 groups; at least two seats are needed |
| broadcast | **Send case to all rooms** stages the current case in every sub-room at once |
| recall | **Recall everyone** folds every seat back into the main room |
| joining | a follower presses **Join breakout** for their assigned room — the assignment banner names it |

```mermaid
sequenceDiagram
    participant P as Presenter
    participant R as Main room (AB12CD)
    participant A as Sub-room A
    participant B as Sub-room B
    P->>R: Open breakouts (split seats)
    R-->>A: seats assigned (stable hash)
    R-->>B: seats assigned (stable hash)
    Note over A,B: each sub-room is its own room code
    P->>R: Stage a case
    P->>R: Send case to all rooms
    R-->>A: the case arrives
    R-->>B: the case arrives
    Note over A,B: rooms work the case on the shared 3D stage
    P->>R: Recall everyone
    R-->>A: back to the main room
    R-->>B: back to the main room
    Note over R: one room again — the debrief rides the main code
```

## 🏁 The relay race

The multiplayer anatomy speed round. The presenter splits the room into
2–6 teams (a stable hash round-robin, so the same roster always makes
the same teams), then starts a timed relay: play passes team→team,
seat→seat within the team, and the current player identifies structures
in the shared 3D stage before the turn timer expires.

| knob | bounds |
| --- | --- |
| teams | 2–6 |
| the queue | 10–16 structures drawn from the live case's system anatomy pool (a seeded shuffle) |
| the turn timer | 10–40 s per item |
| scoring | correct → **+100** plus a time bonus (an instant answer earns up to **+50**, scaling to 0 at the buzzer); wrong or skip → **0** and the pass |
| fairness | the secret queue never rides the wire — only the display prompt does; a follower's click rides an answer back to the presenter, whose state is authoritative |
| the board | live team scores, per-seat contributions (correct / wrong / points), and the graded turns land in the shared ledger like any case pick |

## ⏺ Session replay

The asynchronous classroom: the presenter records a live session — phase
changes, the staged case, structure focuses, laser pointers, shared pins
and periodic camera snapshots — and the recording is one portable JSON
file the teacher distributes.

| control | what it does |
| --- | --- |
| **Record this session** | captures the session to the local list; every camera move, focus and pin is being captured |
| **Export session / Import a session** | the portable JSON out and back in |
| the player | play/pause, 0.5–2× speed, the scrub timeline, the live clock |
| the restoration | re-renders the phase banner, restores the recorded camera poses and pulses the focused structures on the 3D stage |
| **Overlay quiz** | optional — pauses at every diagnose phase and asks the same MCQ; grades land in SM-2 and the *local* ledger, never broadcast to any room |

## 🤝 Peer tutoring matching

The anonymous matchmaker over the shared grade ledger (plus this
device's own mastery store): the pure matcher pairs seats with
**complementary** gaps — A strong exactly where B is weak — maximizing
mutual gain.

| what | the detail |
| --- | --- |
| the handles | anonymous — "Tutor 1", "Tutor 2"; identities never surface |
| the pairing | complementary mastery gaps per system, each pair with a **match strength** score |
| **Shuffle matches** | re-pairs under a new seed when a match is absent |
| **Export matches (CSV)** | the pairs for the presenter's records |
| the honesty line | computed locally on this device — stated in the panel |

## 📝 Student case peer review

Student-authored cases reviewed by peers against a fixed five-item
rubric. The machine pre-marks every rubric item — the localization
structure must exist in the anatomy pool, exactly four plausible
options, a valid answer index, an explanation that actually teaches, a
circuit that resolves — the reviewer adjusts the toggles, adds a comment
and submits.

| stage | what happens |
| --- | --- |
| **Author** | a student writes a case in the authoring desk and presses **Submit for peer review** — it joins the review desk under an anonymous handle |
| **Pre-marking** | the machine rubric checks itself against the anatomy |
| **Review** | a peer confirms or corrects each item, adds one honest line, submits |
| **Average** | each record carries its peer average score (out of 100) beside it |
| **Publish** | the presenter can promote a well-reviewed student case into the instructor deck |
| honest scope | the authored deck is device-local — across devices a case travels through the atlas's own export/import JSON |

## 💬 The discussion board

Threaded, asynchronous discussion anchored to the room: any participant
posts, anyone replies (threads, not flat feeds), every post carries a
**vote** affordance, and the whole board lands live in every tab. Posts
are anchored — the general board, the currently staged case, or the
structure the room is focused on — and the board is **session-lived**:
the presenter's client rebroadcasts the whole board to late joiners, and
nothing is stored on any server. Moderation: the author of a post (and
the presenter) can delete it, with its replies.

| the board's facts | the detail |
| --- | --- |
| anchoring | General board · Staged case · Current structure |
| threading | posts and replies, one level deep |
| votes | one toggle-vote per seat per post, counted live |
| moderation | the author or the presenter deletes a post and its replies |
| honesty | session-lived and serverless — stated in the panel; the presenter rebroadcasts to late joiners |
| ghost mode | a ghost reads the board but cannot post — the composer says so |

## 🧠 The shared concept map board

A per-room spatial whiteboard for building a concept map **together**:
anyone adds a concept (a labelled node), anyone connects two of them
(click one, click another, **Connect**), nodes drag freely, and edits
land in every tab live. Each seat's nodes carry its own colour (a stable
per-seat palette), so authorship reads at a glance; the presenter alone
can clear the map, and the whole board exports as JSON. It is a shared
spatial whiteboard — concepts and connections, not a graded exercise —
and the panel says so.

| control | who | what it does |
| --- | --- | --- |
| **Add** a concept | anyone | a labelled node in the seat's own colour |
| **Connect** | anyone | click one concept, then another, then Connect — the edge lands everywhere |
| drag / double-click | anyone | move a concept · double-click deletes it; clicking a connection deletes the edge |
| **Clear map** | the presenter | removes every concept and connection |
| **Export JSON** | anyone | the whole board as a file |
| ghost mode | ghosts | read-only — a ghost observes, the banner says so |

## 👻 Ghost mode (the presenter's invisible observation)

A presenter-privilege switch, gated by the local instructor account
(Settings-free, device-local — no server account): while on, this
tab **observes the room invisibly**. Entering ghost mode announces a
`ghost: true` hello so a co-presenter's roster skips the seat (but still
answers it with the full state, so the ghost receives everything), and
while a ghost the tab neither beacons nor heartbeats — the banner states
the trade-off honestly. Every presenter tool is off: no laser, no pins,
no race answers, no posts — the panels disable with the "ghost mode is
on — this tool is off" note. Leaving re-asserts the presenter's presence
with a full welcome.

```mermaid
sequenceDiagram
    participant G as Presenter tab (turning ghost on)
    participant R as The room (relay / co-presenter)
    G->>R: hello { seat, ghost: true }
    Note over R: the roster skips the seat — no liveness stamp, no seat bump
    R-->>G: welcome { the full room state }
    Note over G: ghost receives everything, emits nothing — no beacons, no heartbeats, no tool posts
    G->>R: (leaving ghost mode)
    G->>R: hello { seat, ghost: false } — the presence re-asserts
    R-->>G: welcome { the full state, roster back to normal }
```

| ghost fact | the behavior |
| --- | --- |
| the gate | the local instructor account on this device — without one the switch answers "sign in as an instructor to use ghost mode" |
| the roster | a ghost's hello is invisible — no liveness stamp, no activity fold, no seat bump |
| the state | a ghost still receives the full welcome — observing, not blind |
| the tools | laser, pins, race, discussions, the concept map: all off (read-only) |
| the beacons | the ghost neither beacons nor heartbeats while it observes |

## 📊 The class dashboard (the instructor's view)

The presenter's panel opens the **Class dashboard**: the whole class's
graded activity as one computed view — honest local aggregates (every
figure derives from the shared grade ledger on this device plus each
seat's own self-reported activity; nothing is verified by a server, and
the panel says so). **Export CSV** writes the tables for the records.

| the dashboard's view | what it shows |
| --- | --- |
| **Accuracy by system** | the per-system class heatmap — every system's graded accuracy, coloured low → high |
| **Lab completion** | how many seats completed labs, with the class average |
| **Needs attention** | the at-risk list — seats flagged Low / Watch / High with the named signals (accuracy in the lowest quarter of the class, reported quiz accuracy under 50 %, far fewer answers than the class, no completed labs while the class has some) |
| **Export CSV** | the whole dashboard as rows for the grade book |

## 🔐 TURN / WebRTC configuration

Under the classroom's **Advanced** row: an opt-in direct-transport layer.
When enabled, the presenter and each follower negotiate a
DTLS-encrypted `RTCDataChannel` that carries the same room messages —
with the WebSocket relay demoted to the signaling channel and the
fallback path. The **Connectivity** row picks the ICE strategy:

| the connectivity mode | what it means |
| --- | --- |
| **Direct P2P (LAN)** | no ICE servers requested at all — peers on the same network connect directly, offline-first; across strict symmetric NATs the room stays on the server relay |
| **STUN (most networks)** | the public STUN default — direct connections work across most home and office NATs |
| **TURN (strict NATs)** | your own TURN relay — the answer for strict symmetric NATs, where no direct path exists |

| setting | what it does |
| --- | --- |
| **TURN / STUN servers** | your own `turn:` / `turns:` / `stun:` URLs (one per line), with optional username + credential |
| **Use direct data channels when possible** | the opt-in switch — off by default |
| the status line | "Direct data channels are live." vs "Messages ride the room relay." |

```{note}
Honest limits, stated in the UI too: without a TURN server, peers behind
strict symmetric NATs cannot hole-punch each other — those rooms keep
riding the WebSocket relay (the transport falls back per-message, so the
room never breaks). The no-TURN LAN mode is exactly that — a same-network
mode; anything stricter needs the user-hosted TURN server.
```

## 📶 The offline queue

Answers survive a dropped connection: while the room's transport is
disconnected, outbound classroom messages (picks, ledger rows, laser/pin
broadcasts) hold in an outbox and re-deliver the moment the link
returns — on an honest, bounded retry schedule.

| fact | the value |
| --- | --- |
| storage | IndexedDB (`anatolab-sync` → `outbox` + `dead`) with a graceful localStorage fallback |
| the chip | "`{{count}}` queued" — visible while anything is waiting |
| the backoff ladder | a failed attempt schedules the next try at **15 s → 1 min → 5 min → 30 min → 2 h** (the rungs cap at the last step) |
| the dead-letter list | a row that failed more than **5** tries moves to the dead-letter store — surfaced, never silently dropped |
| the visible warning | once a row has hit three attempts, **Settings → Data** raises the alert: the queued count, the last error, **Retry now** (attempts every row immediately) and **Clear failed messages** for the dead letters |
| delivery | an HTTP POST with a 4-second timeout per row (the classroom page flushes through the live reconnected transport) |
| what rides it | every outbound room message — nothing is lost by walking out of Wi-Fi range mid-case |

```mermaid
flowchart TD
    M["A classroom message is queued"] --> T{"Attempt delivery"}
    T -->|delivered| OK["Row removed — done"]
    T -->|failed| R{"Tries so far?"}
    R -->|"≤ 5"| B["Wait the backoff rung:<br/>15 s → 1 min → 5 min → 30 min → 2 h"]
    B --> T
    R -->|"> 5"| DL["The dead-letter list —<br/>visible in Settings → Data"]
    DL --> C{"The user"}
    C -->|"Retry now"| T
    C -->|"Clear failed messages"| X["The row is dropped on purpose"]
```

## 📡 The message kinds on the wire

The room channel carries one JSON shape; the kinds a user can observe
behaviour from:

| kind | who sends it | what you see |
| --- | --- | --- |
| `laser` | the presenter | every follower's stage pulses the pointed structure + the LIVE name chip |
| `pin3d` / `pin3d-clear` | anyone / the presenter | a pin joins (or the board clears) on every screen at once — geometrically projected onto each stage |
| `race` | the presenter (snapshots) · a follower (answers) | the live race board; the current player's identify prompt |
| `breakout` | the presenter | the assignment banner, the join button, the recall |
| `thread` / `thread-vote` / `thread-remove` | anyone / anyone / the author or presenter | the discussion board's posts, votes and moderations landing live |
| `cmap-node` / `cmap-edge` / `cmap-clear` | anyone / anyone / the presenter | the shared concept map's nodes, edges and clears |
| `signal` | WebRTC negotiation | the direct-transport handshake riding the relay quietly |
| `hello` / `welcome` / `case` / `phase` / `pick` / `ledger` / `roster` / `bye` / `close` / `ping` | the room core | the staged-case walkthrough itself (see {doc}`the classroom guide </guide/classroom>`) |

Older clients ignore any kind they do not know — the relay broadcasts
verbatim — so a room never strands a device on an older build.
