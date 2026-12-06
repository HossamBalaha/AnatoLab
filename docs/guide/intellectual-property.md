# Ideas, licenses & intellectual property

AnatoLab is an **open** project with an **authored** design — and it is
worth being precise about what each of those words means here. This page
is the plain-language companion to [`IP_NOTICE.md`](https://github.com/HossamBalaha/AnatoLab/blob/main/IP_NOTICE.md),
[`LICENSE`](https://github.com/HossamBalaha/AnatoLab/blob/main/LICENSE) and
[`ATTRIBUTION.md`](https://github.com/HossamBalaha/AnatoLab/blob/main/ATTRIBUTION.md)
in the repository — what the project's author made, what was *not* made
here, what the licenses grant, and how the ideas are protected.

## What the author made — and what was not authored here

AnatoLab is an **integration design**. The project's authorship is the
author's own idea and work, and it is stated honestly:

**Authored here — the idea of the thing:**

- the **concept** — the decision to build *one* integrated study
  environment merging a real-mesh 3D atlas, interactive physiology labs,
  a five-mode quiz engine, a spaced-repetition study path, classroom
  live mode, an embryology timeline, a clinical case desk and an
  instructor-authoring layer into a single curriculum;
- the **architecture** — how the layers, features, stores, engines and
  content contracts were designed to interlock, and how the whole runs
  as a static site, a PWA, a desktop app and a classroom relay from one
  codebase;
- the **merge design** — the judgment of *how each piece works together
  and what belongs where*: which study surface hosts which tool, what
  each depth layer of the 3D body shows, how a structure's card, quiz,
  flashcards, lab and case reference each other, and how eleven
  anatomical systems compose into one body;
- the **selection & arrangement** — the curriculum decisions: the
  structure catalog, the depth ladder, the circuits, the cases, the
  tours, and every placement decision that makes this a *designed*
  learning environment rather than a pile of features.

**Not authored here — and never claimed to be:**

- the **3D anatomy geometry** is BodyParts3D 4.0
  (© The Database Center for Life Science, CC BY-SA 2.1 JP) plus NIH 3D /
  Human Reference Atlas specimens (CC BY 4.0), fitted into the body
  frame by the integration work;
- the **medical illustrations** are the openly licensed work of Blausen,
  Gray (1918), OpenStax, NIH/NCI, Servier and CRUK, credited per-figure;
- the **reference knowledge** behind the quiz and flashcard banks is
  paraphrase-rewritten into original wording, so no source's expression
  is copied;
- the **upstream libraries** stay the property of their authors.

In one line: **the content of the curriculum is openly licensed and
credited to its true sources; the design of the curriculum — the idea,
the architecture, the merge, the arrangement — is the author's
intellectual creation.**

## What the licenses grant

| Layer | License | What anyone may do |
| --- | --- | --- |
| **Code** (`src/`, `desktop/`, `tools/`, `tests/`) | **MIT** | run, study, change, share, sell — keeping the copyright notice |
| **Authored content** (authored text, generated diagrams/icons/brand assets, the procedural 3D model definitions, this documentation) | **CC BY-SA 4.0** | share and adapt — with credit, and adaptations stay under the same license |
| **Anatomy geometry** | BodyParts3D 4.0 (CC BY-SA 2.1 JP) + NIH 3D (CC BY 4.0) | as upstream grants — keep the per-mesh credits |

> Scope note: the MIT license applies to the **code** of AnatoLab. The
> **content** — all authored text, all generated diagrams/icons/brand
> assets, and the procedural 3D model definitions — is separately
> licensed CC BY-SA 4.0; see `ATTRIBUTION.md`.

The site itself is free to use — no account, no ads, no telemetry — and
that stays true in every release.

## What authorship keeps — the ideas

Copyright covers expression, not ideas — so the project says what it
means with a notice instead of pretending a license does something it
cannot. The **pedagogical framework** — the depth-ladder study model, the
circuit-tracer concept, the walk-the-patient case format, the study-plan
generator design, the way the atlas, quizzes, labs, lessons and
classroom interlock — is a designed intellectual creation, asserted
through five commitments (the binding text lives in `LICENSE` and
`IP_NOTICE.md`):

1. **Attribution is the deal.** Build on the ideas, teach with them,
   adapt them — and credit the project and its author. Cite
   `CITATION.cff` in academic work; name AnatoLab and its author in
   derivatives, courses and publications. Presenting these ideas as
   your own — even without copying a line of code — is plagiarism.
2. **This publication is prior art.** Everything in this repository,
   its documentation and its published site is published as defensive
   disclosure: no one may patent or otherwise monopolize these concepts
   and then assert such claims against the author, the project or its
   users. Publishing is the shield.
3. **The name and the mark stay with the project.** "AnatoLab", the
   easel-and-heart mark and the visual identity are this project's
   identifiers. Forks are welcome to the code and content under their
   licenses — ship them under your own name and branding.
4. **Share-alike protects the corpus.** CC BY-SA 4.0 keeps the authored
   teaching material — and adaptations of it — out of closed, uncredited
   derivatives.
5. **Uses beyond the licenses** — commercial licensing of the corpus as a
   whole, custom deployments, partnerships — are a conversation with the
   author, not a conflict.

## Citing AnatoLab

The machine-readable citation record is `CITATION.cff` in the repository
root (GitHub and Zenodo both read it directly); cite the project by its
name, author, version and repository URL in academic work.

## Where every notice lives

| File | Governs |
| --- | --- |
| `LICENSE` | the MIT grant for the code + the binding ideas & authorship notice |
| `IP_NOTICE.md` | the standalone ideas & intellectual property notice (this page's source text) |
| `ATTRIBUTION.md` | the dual-license scope, per-figure credits, library attributions |
| `DISCLAIMER.md` | the study-use-only / not-a-medical-device disclaimer |
| `CITATION.cff` | the machine-readable citation record |
| `CONTRIBUTING.md` | how to contribute under these terms |
| `CODE_OF_CONDUCT.md` | the community conduct standard |
| `CHANGELOG.md` | the public release history |

If any of this is unclear, or your use is not obviously covered — open an
issue; the answer is almost always "yes, with credit."
