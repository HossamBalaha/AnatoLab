# The study tools: cross-sections, teach-back, recall, occlusion & the AI desk

Seven study surfaces share one mastery store: the four new Quiz Center modes,
the concept map, the local AI study desk and the learning-analytics desk.
Every verdict any of them writes lands in the same SM-2 scheduler and the
same per-structure mastery map the flashcards, exams and Progress page read.

```{admonition} TL;DR
This page covers the four quiz modes that joined the hub beside the five
classics — **Cross-Section Quiz, Teach-Back Voice Mode, 3D Model Recall,
Image Occlusion** — plus the **Concept Map** (with its per-question event
pipeline and the missed-question weakness edges) and **AI Study Desk**
(link cards on the Study Plan tab, vignette difficulty tiers included) and
the **Learning Analytics** desk (a link on the Progress tab). Each section
states what the tool trains, how to run a session, and the SM-2 card keys
it grades. The classic five modes live on
{doc}`the Quiz Center page </guide/quiz>`.
```

## 🧭 The one loop every tool feeds

Every tool below is a door into the same loop — answer, grade, schedule,
resurface. The diagram is the whole contract; the per-tool tables only vary
what "answer" means (a click, a spoken paragraph, a named structure, a
revealed occluder).

```mermaid
flowchart LR
    A["Any study tool<br/>(quiz · teach-back · occlusion · AI desk)"] --> B["Verdict<br/>(right / wrong / self-grade)"]
    B --> C["Mastery map<br/>(per-structure score)"]
    B --> D["SM-2 card<br/>(ease · interval · due date)"]
    D --> E["Due queue<br/>(flashcards · daily challenge ·<br/>3D recall · daily rounds)"]
    E --> A
    C -. "weakest-first ordering" .-> A
```

## 🩻 Cross-Section Quiz (`/quiz/crosssection`)

**What it trains** — reading 2D imaging slices the way clinics read them:
which plane the cut rides, and which structure lies at the cut. The round
clips the live 3D model along a random axis at a random depth, lets the
scene settle, then photographs the viewport — the photograph becomes the
question, so every item is grounded in real geometry, never a stock image.

**How a session runs** — ten rounds, half plane-matches and half
structure-at-slice, drawn from random age-allowed systems. Pick one of
four options; after the verdict the live clipped model is revealed so you
can rotate it and verify the cut — the quiz teaches the plane, not just
the answer.

| round type | the question | the honest answer source |
| --- | --- | --- |
| **plane-match** | "which plane is this slice?" — axial / coronal / sagittal / none-of-these | the axis the clipper actually cut (the "none" option is a distractor; every slice here is a true orthogonal cut) |
| **structure-at-slice** | "which structure lies at the cut?" — four same-system names | the scene's own `sliceContents()` — the structures whose measured bounding boxes the cut plane actually passes through |

**Grading keys** — plane rounds write `xsec-plane-<system>`; structure
rounds write `xsec-<structure-id>`. Both also write the structure's
mastery, so the atlas tree re-sorts around what you miss.

```{dropdown} Why does a round sometimes look too easy?
The structure rounds read their distractors from the same system, and the
correct answer is always grounded in the real geometry — if the cut passes
through three structures, the distractors are the same-system neighbours.
Rotating the revealed model after each verdict is where the learning is:
say the plane out loud before you click.
```

## 🎙️ Teach-Back Voice Mode (`/quiz/teachback`)

**What it trains** — the explanation itself, the skill exams actually
probe: pick a structure and teach it aloud, in your own words, while the
Web Speech API transcribes continuously. A key-term checklist derived
honestly from the structure's own card (the name, the Latin, and the six
terms its summary repeats most) ticks live as each term is spoken.

**How a session runs** — search the picker over the whole atlas index,
press record, teach, stop. The score card shows which terms you covered
(case-insensitive, lightly lemmatized — "ventricles" matches "ventricle"),
which you missed, and the covered percentage.

| stage | what happens |
| --- | --- |
| **Pick** | a searchable picker over every structure card (age-filtered) |
| **Teach** | continuous transcription while you explain; the checklist ticks live |
| **Score** | terms hit / missed + the percentage — written through SM-2 and mastery |
| **Fallback** | no speech recognition in this browser (Firefox ships none)? The page says so plainly and offers the same checklist as a self-check mode — no fake microphone, no invented verdicts |

**Grading key** — `teachback-<structure-id>` per finished session.

```{tip}
The fastest fix for a weak structure is the analytics desk's own advice:
**teach back the card you keep missing** — the recommendation opens this
page with the structure's name already in it.
```

## 🧊 3D Model Recall (`/quiz/recall3d/:system`)

**What it trains** — recognition from an unfamiliar angle, the way a
specimen practical asks it. The card front is a live 3D model: each round
loads the system, throws the camera to a deterministic random orientation,
briefly pulses the target structure, then asks you to name it from four
same-system options.

**How a session runs** — ten rounds by default, **due-first**: structures
whose recall cards are scheduled for today resurface before fresh ones,
exactly the flashcard deck's own scheduling contract. A reverse mode
(`?reverse=1`) flips the ask — the name is shown and you click the
structure on the model, like the 3D-ID quiz's forward mode.

| session knob | value |
| --- | --- |
| session size | 10 rounds (default) |
| queue order | due cards first (oldest due first), then freshest-unseen |
| the camera nudge | deterministic from the seed — az ±60°, el ±35°, zoom 0.6–1.6× |
| the target pulse | ~0.9 s, then the four options open |
| reverse mode | `?reverse=1` — name shown, you click the structure |

**Grading key** — `recall3d-<structure-id>` per round.

## 🕶️ Image Occlusion (`/quiz/occlusion/:system`)

**What it trains** — active recall over the real atlas plates: the Anki
image-occlusion technique applied to the system's own openly licensed
diagrams. You draw occluder rectangles over the regions, then practice —
each occluder hides whichever labelled hotspots it intersects, the card
asks *what lies under the occluder?*, and the reveal shows the labels for
an honest self-grade.

**How a session runs** — pick the system, draw occluders by dragging on
the diagram, then press practice: one round per occluder, reveal at your
own pace, then one of the three honest grades. The whole set exports as a
genuine `.apkg` with the artwork and the occluder overlay as media (see
{doc}`interoperability </guide/interoperability>`).

| grade | what it writes |
| --- | --- |
| **Again** | the card returns in today's queue; a lapse is counted |
| **Good** | the normal SM-2 interval |
| **Mastered** | the easy interval (× ease × 1.3) |

**Grading key** — `occl-<structure-id>` per occluded structure. Honest
coverage: only diagrams whose manifest carries structure-mapped hotspots
can be occluded — a system without one says so plainly and points at the
systems that have plates.

## 🕸️ Concept Map (`/study/conceptmap`)

**What it trains** — the connectedness of what you already studied. Every
structure you have answered questions about becomes a node (sized by how
often you saw it, coloured red→green by mastery), and the edges come from
three sources: the anatomy data itself (`relatedIds` cross-links,
part-of family chains, shared anatomical tags) and — since every quiz
verdict now writes a **per-question event** — the **missed-question
weakness edges** the event log grows.

The event pipeline behind the map (every quizzing surface writes one
event per answered question — the bank item, its system, the mode, the
milliseconds from reveal to pick, the difficulty band, whether a hint was
opened, and the structure the question maps onto whenever it resolves):

```mermaid
flowchart LR
    A["Any quiz answer<br/>(MCQ · daily · exam · weak · teach-back)"] --> B["The per-question event<br/>(qid · sid · correct · ms · hintUsed)"]
    B --> C["The event log<br/>(newest first, capped at 4,000)"]
    C --> D["Per-structure aggregates<br/>(seen · correct · missed counts)"]
    C --> E["Missed-question clustering<br/>(the structures one question keeps missing together)"]
    D --> F["The concept map nodes<br/>(size = seen, colour = mastery, missed-count badge)"]
    E --> G["The 'missed together' edges<br/>(structures with ≥ 2 recent misses link to their top co-missed partner)"]
```

**How a session runs** — open it from the Study Plan tab's link card after
any quiz activity; the graph is built from your own history, laid out
top-to-bottom, and fully interactive — drag nodes, pan, zoom, click any
structure to open it in the atlas. An activity filter hides the
structures you have barely touched, and the **Question weaknesses**
toggle overlays the missed-question edges with their own style (the
legend names all three: related, part-of, missed together).

| control | what it does |
| --- | --- |
| **Minimum activity** | hides nodes below a seen-count threshold |
| **Question weaknesses** | toggles the missed-question edge overlay — the structures you recently missed on quiz questions, linked to the concepts you miss alongside them |
| the legend | node size = how often you quizzed it; colour = how well you know it; edge styles = related vs part-of vs missed together |
| a node click | opens the structure in the atlas |
| the empty state | no graph until you answer something — a quiz or a flashcard session grows it automatically |

## 🤖 The AI Study Desk (`/study/ai`)

**What it trains** — applied reasoning over the structure cards: generated
clinical vignettes for spaced practice, and natural-language questions
over all 707 structure cards answered by local retrieval.

**How a session runs** — two tools under one endpoint card, and a
**vignette tier** row framing the next case (both paths — model or
offline template — follow it):

| tool | with a local model endpoint | without one (offline) |
| --- | --- | --- |
| **Clinical vignettes** | a grounded patient case generated by your own local model from the structure card | a vignette composed deterministically from the structure's own clinical notes |
| **Ask the atlas** | the model synthesizes a streamed explanation over the ranked cards | the ranked matching cards themselves are the answer's backbone |

| the vignette tier | the framing it asks for |
| --- | --- |
| **Basic science** (foundational) | board-style basic science — the underlying mechanism decides the answer |
| **Mechanism** (intermediate) | the mechanism-centered middle framing |
| **Clinical management** (advanced) | board-style clinical management — the patient's workup and care hinge on the structure |

The vignette plays as a normal MCQ round — SM-2 and mastery writes
included — and every card is labelled with its source ("generated by your
local model" vs "composed from the structure's own clinical notes"), so a
fallback never masquerades as a generation.

```{admonition} The privacy contract, stated on the page itself
:class: note
Everything runs on your machine — the endpoint is your own local model
(an Ollama-compatible server on localhost), and without it both tools stay
fully offline on the built-in template retrieval. Nothing is sent to any
cloud; the configuration (base URL + model name) persists locally under
one key and a **Test connection** button probes it before you rely on it.
```

## 📈 Learning Analytics (`/progress/analytics`)

Two desks computed entirely from your own local records — SM-2 states,
mastery, study days, labs, lessons, exams and the classroom ledger.
Nothing leaves the device, and the page says so.

**Risk** — four weighted signals blend into one 0–100 score with three
bands, each recommendation traceable to exactly one signal and opening the
tool that fixes it:

| signal | weight | reads |
| --- | --- | --- |
| **Overdue cards** | 40 | SM-2 cards due today or earlier (the ratio saturates at half the deck) |
| **Weak structures** | 25 | seen structures stuck under 50 % correct |
| **Study velocity** | 20 | answers per day, last 14 days vs the 14 before them |
| **Inactive days** | 15 | whole days since the last recorded answer (saturates at 14) |

| band | score | the page says |
| --- | --- | --- |
| **Low risk** | 0–34 | keep the streak |
| **Watch** | 35–64 | the recommendations list names structures and systems |
| **High risk** | 65–100 | every CTA opens the exact tool that fixes its signal |

A 28-day activity sparkline rides beside the score, and each
recommendation's button opens the matching fix — the overdue cards open
the flashcards, the weak structure opens the teach-back picker with its
name in it, the decay signal opens a 3D recall session on the weakest
system.

**Competency milestones** — your activity mapped onto the ACGME core
competencies and CanMEDS roles as self-reported approximations, with
transparent thresholds (the page calls itself an approximation, not an
assessment):

| framework | competency | the AnatoLab activity that feeds it |
| --- | --- | --- |
| ACGME | Medical Knowledge | atlas study and quiz rounds |
| ACGME | Patient Care | clinical case walkthroughs read end to end |
| ACGME | Practice-Based Learning & Improvement | mock exams and graded printed sheets |
| ACGME | Systems-Based Practice | classroom relay participation with peers |
| ACGME | Interpersonal & Communication Skills | teach-back sessions |
| ACGME | Professionalism | consistent study discipline across recorded days |
| CanMEDS | Medical Expert | physiology labs completed (level 3 also needs breadth) |
| CanMEDS | Communicator | structured explanations rehearsed in teach-back |
| CanMEDS | Collaborator | shared classroom sessions and graded relays |
| CanMEDS | Scholar | lessons and lectures read to the end |

| evidence level | threshold |
| --- | --- |
| **Level 1** | engaged — the activity happened at all |
| **Level 2** | five sessions |
| **Level 3** | fifteen sessions (Medical Expert additionally needs two or more lab systems) |

## 🧭 Pick your tool — reader paths

::::{tab-set}

:::{tab-item} 🧑‍🎓 Cramming an exam
Weakest structure on the analytics desk? Teach it back (the recommendation
opens the picker with its name), then let the daily challenge's due-card
slice resurface it tomorrow — the loop closes itself.
:::

:::{tab-item} 🧑‍🏫 Teaching a class
Point students at the **cross-section quiz** before a practical, and run
the **relay race** (see {doc}`classroom tools </guide/classroom-tools>`) —
its queue draws from the case's own system, so the two prepare the same
structures.
:::

:::{tab-item} 🔍 Learning for yourself
Draw occluders over your weakest system's plate, grade yourself honestly,
and check the concept map weekly — the red clusters are your next week's
study plan, already drawn.
:::

::::
