# License, ideas & authorship

What is open in AnatoLab, what stays authored, and how to credit it —
the plain-language companion to `LICENSE`, `IP_NOTICE.md`,
`ATTRIBUTION.md` and `CITATION.cff` in the repository root. The
authorship statement — what the project's author made (the concept, the
architecture, the merge design) versus what was openly licensed from
its true sources — has its own reading page:
{doc}`Ideas, licenses & intellectual property </guide/intellectual-property>`.

## What the licenses grant

AnatoLab is open source in the fullest sense, and the openness is
contractual, not vibes:

| layer | license | what anyone may do |
| --- | --- | --- |
| **Code** (`src/`, `desktop/`, `tools/`) | MIT | run, study, change, share, sell — with the copyright notice kept |
| **Authored content** (text, diagrams, figures, generated assets) | CC BY-SA 4.0 | share and adapt — with credit, and adaptations stay under the same license |
| **Anatomy geometry** | BodyParts3D 4.0 (CC BY-SA 2.1 JP) + NIH 3D (CC BY 4.0) | as upstream grants — keep the per-mesh credits (`ATTRIBUTION.md`) |

The site itself is free to use with no account, no ads and no telemetry,
and that stays true in every release.

## What authorship keeps — the ideas

Copyright covers expression, not ideas — so this project says what it
means with a notice instead of pretending a license does something it
cannot. The **pedagogical framework** behind AnatoLab — the depth-ladder
study model, the circuit-tracer concept, the walk-the-patient case
format, the study-plan generator design, the way the atlas, quizzes,
labs, lessons and classroom interlock into one curriculum — is a
designed intellectual creation, authored and invested in by its author.

Five commitments state it plainly (the binding text is the
[Ideas & authorship notice](https://github.com/HossamBalaha/AnatoLab/blob/main/LICENSE)
in `LICENSE`):

1. **Attribution is the deal.** If you use, teach with, or build on the
   ideas, designs or methodology embodied in AnatoLab, you credit the
   project and its author — cite `CITATION.cff` in academic work; name
   AnatoLab and its author in derivatives, courses and publications.
   Presenting these ideas as your own — even without copying a line of
   code — is plagiarism.
2. **This publication is prior art.** Everything disclosed in this
   repository, its documentation and its published site is published as
   defensive disclosure: no one may patent or otherwise monopolize these
   concepts and then assert such claims against the author, this project
   or its users. Publishing is itself the shield — by disclosing the
   ideas openly, the project makes them un-patentable by anyone,
   including people who read them here first.
3. **The name and the mark stay with the project.** "AnatoLab", the
   easel-and-heart mark and the overall visual identity identify this
   project. Forks and derivatives are welcome to the code and content
   under their licenses, but they ship under their own name and
   branding.
4. **Share-alike protects the corpus.** The authored teaching material —
   including adaptations of it, whatever produces them — cannot be
   swallowed into closed, uncredited derivatives; CC BY-SA 4.0 carries
   the openness forward.
5. **Uses beyond the licenses are a conversation, not a conflict.**
   Commercial licensing of the corpus as a whole, custom deployments,
   institutional partnerships: contact the author.

```{admonition} In one line
:class: tip
Take the code freely, take the content openly — and carry the ideas
forward with the author's name on them.
```

## Citing AnatoLab

Academic and formal work should cite the citation record in
`CITATION.cff` (GitHub renders it as a *Cite this repository* button) —
the same BibTeX entry is reproduced below:

```bibtex
@software{balaha_anatolab,
  author  = {Balaha, Hossam Magdy},
  title   = {AnatoLab — a 3D anatomy \& physiology study environment},
  year    = {2026},
  url     = {https://github.com/HossamBalaha/AnatoLab},
}
```

Informal credit — a course syllabus, a talk, a blog post — just needs
the project name and a link.

## Where the full legal texts live

- `LICENSE` — the MIT text for the code, the scope note, and the
  binding *Ideas & authorship notice*
- `ATTRIBUTION.md` — every per-figure, per-mesh and library credit the
  project owes upstream
- `CITATION.cff` — the machine-readable citation record
- `DISCLAIMER.md` — study use only; not a medical device
