# Ideas & intellectual property notice

This notice states, plainly and honestly, where the intellectual
authorship of AnatoLab lies — what its author created, what the author
did *not* create, and what that means for anyone who builds on this
project. It is the standalone, citable form of the
[Ideas & authorship notice](https://github.com/HossamBalaha/AnatoLab/blob/main/LICENSE)
carried in `LICENSE`; the readable walkthrough lives in the
[documentation](https://anatolab.readthedocs.io/en/latest/guide/intellectual-property/).

Copyright (c) 2026 Hossam Magdy Balaha. Licensed as stated below;
authorship notices may not be removed.

---

## 1. What this project's author made — and what was not authored here

AnatoLab is an **integration design**. Its authorship is the creation of
one person working inside this repository, and it is worth being precise
about what that authorship is and is not:

**The author authored the *idea of the thing* — not the teaching
content itself:**

- the **concept** of this study environment — the decision to build an
  integrated anatomy-and-physiology platform that merges a real-mesh 3D
  atlas, interactive physiology labs, a five-mode quiz engine, a
  spaced-repetition study path, classroom live mode, an embryology
  timeline, a clinical case desk and an instructor-authoring layer into
  *one* coherent curriculum;
- the **architecture** — how the parts were divided into layers and
  features, how state, content contracts and the engines were designed to
  interlock, and how the whole runs as a static site, a PWA, a desktop
  app and a classroom relay from one codebase;
- the **merge design** — the judgment of *how each piece works together
  and what belongs where*: which study surface hosts which tool, what
  each depth layer of the 3D body shows, how a structure's card, quiz,
  flashcards, lab and case reference each other, and how the eleven
  anatomical systems compose into one body;
- the **selection & arrangement** — the curriculum decisions, the
  structure catalog, the depth ladder, the circuit definitions, the case
  and tour scripts, and every "what to place here and there" decision
  that makes AnatoLab a *designed* learning environment rather than a
  pile of features.

**The author did *not* author the third-party material, and does not
claim to:**

- the **3D anatomy geometry** is derived from
  [BodyParts3D 4.0](https://lifesciencedb.jp/bp3d/)
  (© The Database Center for Life Science, CC BY-SA 2.1 JP) and from
  NIH 3D / Human Reference Atlas specimens (CC BY 4.0), downloaded and
  fitted into the body frame by the integration work above;
- the **medical illustrations** are the openly licensed work of Blausen,
  Gray (1918), OpenStax, NIH/NCI, Servier and CRUK — each credited
  per-figure in [`ATTRIBUTION.md`](ATTRIBUTION.md);
- the **reference knowledge** behind the quiz and flashcard banks was
  paraphrase-rewritten into original wording by the repository's own
  tooling, precisely so no source's expression is copied;
- **upstream libraries** (React, three.js, Vite, Electron, …) remain the
  property of their authors under their own licenses.

In one line: **the content of the curriculum is openly licensed and
credited to its true sources; the design of the curriculum — the idea,
the architecture, the merge, the arrangement — is this author's
intellectual creation.**

## 2. What the licenses grant

AnatoLab is open source in the fullest sense, and the openness is
contractual, not vibes:

| Layer | License | What anyone may do |
| --- | --- | --- |
| **Code** (`src/`, `desktop/`, `tools/`, `tests/`) | **MIT** — see [`LICENSE`](LICENSE) | run, study, change, share, sell — keeping the copyright notice |
| **Authored content** (authored text, generated diagrams/icons/brand assets, the procedural 3D model definitions, this documentation) | **CC BY-SA 4.0** — see [`ATTRIBUTION.md`](ATTRIBUTION.md) | share and adapt — with credit, and adaptations stay under the same license |
| **Anatomy geometry** | BodyParts3D 4.0 (CC BY-SA 2.1 JP) + NIH 3D (CC BY 4.0) | as upstream grants — keep the per-mesh credits |

_Scope note: the MIT license in `LICENSE` applies to the **code** of
AnatoLab. The **content** — all authored text, all generated
diagrams/icons/brand assets, and the procedural 3D model definitions —
is separately licensed CC BY-SA 4.0; see
[`ATTRIBUTION.md`](ATTRIBUTION.md)._

## 3. What authorship keeps — the ideas

Copyright covers expression, not ideas — so this notice says what it
means instead of pretending a license does something it cannot. The
**pedagogical framework** behind AnatoLab — the depth-ladder study
model, the circuit-tracer concept, the walk-the-patient case format, the
study-plan generator design, the way the atlas, quizzes, labs, lessons
and classroom interlock into one curriculum — is a designed
intellectual creation, authored and invested in by its author, and it
is asserted through five commitments (the binding text lives in
`LICENSE`):

1. **Attribution is the deal.** If you use, teach with, or build on the
   ideas, designs or methodology embodied in AnatoLab, you credit the
   project and its author — cite [`CITATION.cff`](CITATION.cff) in
   academic work; name AnatoLab and its author in derivatives, courses
   and publications. Presenting these ideas as your own — even without
   copying a line of code — is plagiarism.
2. **This publication is prior art.** Everything disclosed in this
   repository, its documentation and its published site is published as
   defensive disclosure: no one may patent or otherwise monopolize these
   concepts and then assert such claims against the author, this
   project or its users.
3. **The name and the mark stay with the project.** "AnatoLab", the
   easel-and-heart mark and the overall visual identity are reserved as
   this project's identifiers; forks and derivatives are welcome to the
   code and content under their licenses, but ship them under their own
   name and branding.
4. **Share-alike protects the corpus.** CC BY-SA 4.0 ensures the
   authored teaching material — including adaptations of it, whatever
   produces them — cannot be swallowed into closed, uncredited
   derivatives.
5. **Uses beyond the licenses** (commercial licensing of the corpus as a
   whole, custom deployments, partnerships) are a conversation with the
   author, not a conflict.

## 4. What a compliant fork looks like

Forks are welcome under the licenses above, and this is what a compliant
fork looks like in practice — the checklist a fork author can self-check:

| Requirement | What it means concretely |
| --- | --- |
| Rebrand | A different application name, logo, icon, color identity and repository description — "AnatoLab", the easel-and-heart mark and the teal-tile brand suite do not travel with the code |
| Keep the licenses | MIT for the code (with its copyright notice intact), CC BY-SA 4.0 for the authored content (credit preserved, adaptations share-alike) |
| Keep the credits | `ATTRIBUTION.md`'s third-party credits (datasets, figures, meshes) travel unchanged — they are conditions of the upstream licenses |
| Cite the origin | The README or an equivalent notice names this repository and its author as the upstream |
| Do not imply endorsement | No claim that the fork is the original project, officially related, or endorsed by its author |

## 5. Reporting misuse

If you find an uncredited copy, a rebranded derivative, or a
license-violating redistribution of this project's content, report it
through the [security contact](SECURITY.md) (clearly marked as a
licensing report) or open a repository issue with links. Takedown
requests naming a specific third-party work claim a copyright or license
violation are handled with the same route and are taken seriously.

## 6. Where every notice lives

| File | What it governs |
| --- | --- |
| [`LICENSE`](LICENSE) | the MIT grant for the code + the binding ideas & authorship notice |
| [`ATTRIBUTION.md`](ATTRIBUTION.md) | the dual-license scope, per-figure credits, library attributions |
| [`DISCLAIMER.md`](DISCLAIMER.md) | the study-use-only / not-a-medical-device disclaimer |
| [`CITATION.cff`](CITATION.cff) | the machine-readable academic citation record |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | how to contribute under these terms |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | the community conduct standard |
| [`CHANGELOG.md`](CHANGELOG.md) | the public release history |

---

In one line: take the code freely, take the content openly — and carry
the ideas forward with the author's name on them.
