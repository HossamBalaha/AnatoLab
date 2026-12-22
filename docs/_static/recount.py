#!/usr/bin/env python3
"""recount.py — the honest content census for the AnatoLab documentation.

Every count the docs pages claim is recomputed here, straight from the
shipped data files and the source of truth modules — nothing hand-typed.
The script also draws the three generated figures under docs/_static/
(the labs-per-bucket bar chart, the structures-per-system bar chart and
the quiz-kind pie), so every pixel on those charts traces back to a
counted value too.

Run it from the repository root (or from docs/ — the paths resolve either
way):

    python3 docs/_static/recount.py            # print the census
    python3 docs/_static/recount.py --write     # also regenerate the PNGs

The printed table is the single source the docs' numbers pages quote.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent          # docs/
ROOT = DOCS.parent                                     # repository root
STATIC = DOCS / "_static"

DATA = ROOT / "public" / "data"


def load(path: Path):
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


def leaves(node) -> int:
    """Count the leaf values of a nested JSON object (the i18n strings)."""
    if isinstance(node, dict):
        return sum(leaves(v) for v in node.values())
    return 1


def count_routes() -> int:
    """The <Route path=…> entries of src/App.tsx (one per app route)."""
    src = (ROOT / "src" / "App.tsx").read_text(encoding="utf-8")
    return len(re.findall(r"<Route\s+path=", src))


def count_themes() -> int:
    """The THEMES catalog entries in src/stores/theme.ts."""
    src = (ROOT / "src" / "stores" / "theme.ts").read_text(encoding="utf-8")
    m = re.search(r"export const THEMES.*?=.*?\[(.*?)\n\]", src, re.S)
    if m is None:  # pragma: no cover — the source always matches
        raise SystemExit("THEMES array not found in src/stores/theme.ts")
    return len(re.findall(r"\bid:\s*'", m.group(1)))


def census() -> dict:
    out: dict = {}

    # ——— anatomy: structures per system ————————————————————————————————
    per_system: dict[str, int] = {}
    for f in sorted((DATA / "anatomy").glob("*.json")):
        per_system[f.stem] = len(load(f)["structures"])
    out["structures"] = sum(per_system.values())
    out["structures_per_system"] = per_system
    out["anatomy_files"] = len(per_system)
    out["systems"] = len(per_system)

    # ——— real meshes (models.json systems.<system>.real arrays) ————————
    models = load(DATA / "models.json")["systems"]
    out["real_meshes"] = sum(len(v.get("real", [])) for v in models.values())

    # ——— physiology: labs, buckets, formulas, calculators, steps ————————
    idx = load(DATA / "physiology" / "index.json")
    by_system = {k: len(v) for k, v in idx["bySystem"].items()}
    labs = sorted(
        p for p in (DATA / "physiology").glob("*.json") if p.name != "index.json"
    )
    formulas = calculators = narrated = scenarios = 0
    for p in labs:
        lab = load(p)
        formulas += len(lab.get("formulas", []))
        calculators += sum(1 for f in lab.get("formulas", []) if f.get("calc"))
        for s in lab.get("steps", []):
            narration = s.get("narration")
            if isinstance(narration, dict):
                if any(str(v).strip() for v in narration.values()):
                    narrated += 1
            elif narration:
                narrated += 1
        scenarios += len(lab.get("scenarios", []))
    out["labs"] = len(idx["topics"])
    out["lab_files"] = len(labs)
    out["lab_buckets"] = len(by_system)
    out["labs_per_bucket"] = by_system
    out["formulas"] = formulas
    out["calculators"] = calculators
    out["narrated_steps"] = narrated
    out["scenarios"] = scenarios

    # ——— quizzes: totals + the four kinds ——————————————————————————————
    quiz_files = sorted((DATA / "quizzes").glob("*.json"))
    per_kind: dict[str, int] = {}
    per_bank: dict[str, int] = {}
    for p in quiz_files:
        bank = load(p)["mcq"]
        per_bank[p.stem] = len(bank)
        for q in bank:
            # absent `kind` = a plain single-best-answer item (the app's own
            # filterByKinds maps a missing kind to "mcq")
            kind = q.get("kind") or "mcq"
            per_kind[kind] = per_kind.get(kind, 0) + 1
    out["questions"] = sum(per_bank.values())
    out["quiz_banks"] = len(per_bank)
    out["quiz_per_bank"] = per_bank
    out["quiz_kinds"] = per_kind

    # ——— flashcards / figures / diagrams ———————————————————————————————
    out["flashcards"] = len(load(DATA / "flashcards.json")["cards"])
    out["figures"] = len(load(DATA / "figures.json")["figures"])
    out["diagrams"] = len(load(DATA / "diagrams.json")["diagrams"])

    # ——— themes / locales / i18n ———————————————————————————————————————
    out["themes"] = count_themes()
    locales = sorted(p.parent.name for p in (ROOT / "src" / "locales").glob("*/ui.json"))
    out["locales"] = len(locales)
    out["locale_ids"] = locales
    out["i18n_leaves"] = leaves(load(ROOT / "src" / "locales" / "en" / "ui.json"))

    # ——— SEO pages + sitemap URLs —————————————————————————————————————
    out["seo_pages"] = len(list((ROOT / "public" / "seo").rglob("*.html")))
    out["sitemap_urls"] = (
        (ROOT / "public" / "sitemap.xml").read_text(encoding="utf-8").count("<loc>")
    )

    # ——— PWA shortcuts + app routes ———————————————————————————————————
    out["pwa_shortcuts"] = len(load(ROOT / "public" / "manifest.webmanifest")["shortcuts"])
    out["routes"] = count_routes()

    return out


def render(c: dict) -> str:
    lines = []
    a = lines.append
    a("AnatoLab content census (script-counted — docs/_static/recount.py)")
    a("=" * 72)
    a(f"structures                    {c['structures']}")
    a(f"  per system                 {c['structures_per_system']}")
    a(f"systems (anatomy banks)      {c['systems']}")
    a(f"real-mesh parts              {c['real_meshes']}")
    a(f"physiology labs              {c['labs']} (files: {c['lab_files']})")
    a(f"  per bucket                 {c['labs_per_bucket']}")
    a(f"formulas / calculators       {c['formulas']} / {c['calculators']}")
    a(f"narrated lab steps           {c['narrated_steps']}")
    a(f"authored lab scenarios       {c['scenarios']}")
    a(f"MCQ questions                {c['questions']} in {c['quiz_banks']} banks")
    a(f"  per bank                   {c['quiz_per_bank']}")
    a(f"  by kind                    {c['quiz_kinds']}")
    a(f"fact flashcards              {c['flashcards']}")
    a(f"reference figures            {c['figures']}")
    a(f"interactive diagrams         {c['diagrams']}")
    a(f"themes                       {c['themes']}")
    a(f"interface languages          {c['locales']} ({', '.join(c['locale_ids'])})")
    a(f"i18n strings (en/ui.json)    {c['i18n_leaves']}")
    a(f"SEO pages / sitemap URLs     {c['seo_pages']} / {c['sitemap_urls']}")
    a(f"PWA shortcuts                {c['pwa_shortcuts']}")
    a(f"app routes (App.tsx)         {c['routes']}")
    return "\n".join(lines)


# ——— the three generated figures ————————————————————————————————————————


def draw_charts(c: dict) -> list[Path]:
    """Draw the three doc figures from the census — every value counted."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    written: list[Path] = []

    # A calm clinical palette that reads in both light and dark docs themes.
    TEAL = "#0e8f86"
    CORAL = "#e8604c"
    AMBER = "#e3a008"
    INK = "#334155"

    plt.rcParams.update({
        "font.size": 10,
        "text.color": INK,
        "axes.edgecolor": "#94a3b8",
        "axes.labelcolor": INK,
        "xtick.color": INK,
        "ytick.color": INK,
        "figure.facecolor": "white",
        "axes.facecolor": "white",
    })

    # 1 — labs per system bucket (from index.json bySystem counts)
    buckets = dict(sorted(c["labs_per_bucket"].items(), key=lambda kv: -kv[1]))
    fig, ax = plt.subplots(figsize=(7.2, 3.6), dpi=200)
    ax.bar(range(len(buckets)), list(buckets.values()), color=TEAL, width=0.62)
    ax.set_xticks(range(len(buckets)))
    ax.set_xticklabels(
        [k.replace("-", "\n") if len(k) > 9 else k for k in buckets], fontsize=8
    )
    for i, v in enumerate(buckets.values()):
        ax.text(i, v + 0.18, str(v), ha="center", fontsize=9, fontweight="bold")
    ax.set_ylabel("Labs")
    ax.set_title(
        f"The {c['labs']} physiology labs by system bucket", fontsize=11, fontweight="bold"
    )
    ax.set_ylim(0, max(buckets.values()) + 1.8)
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    p = STATIC / "labs-by-bucket.png"
    fig.savefig(p)
    plt.close(fig)
    written.append(p)

    # 2 — structures per system (from the anatomy files)
    per = dict(sorted(c["structures_per_system"].items(), key=lambda kv: -kv[1]))
    fig, ax = plt.subplots(figsize=(7.2, 3.6), dpi=200)
    ax.bar(range(len(per)), list(per.values()), color=CORAL, width=0.62)
    ax.set_xticks(range(len(per)))
    ax.set_xticklabels(
        [k.replace("-", "\n") if len(k) > 9 else k for k in per], fontsize=8
    )
    for i, v in enumerate(per.values()):
        ax.text(i, v + 2, str(v), ha="center", fontsize=9, fontweight="bold")
    ax.set_ylabel("Structures")
    ax.set_title(
        f"The {c['structures']} structure reference cards by system", fontsize=11, fontweight="bold"
    )
    ax.set_ylim(0, max(per.values()) + 14)
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    p = STATIC / "structures-by-system.png"
    fig.savefig(p)
    plt.close(fig)
    written.append(p)

    # 3 — quiz question kinds (the mcq `kind` fields; absent = plain MCQ)
    kinds = c["quiz_kinds"]
    order = ["mcq", "calculation", "clinical", "truefalse"]
    labels = {
        "mcq": "single best answer",
        "calculation": "calculation",
        "clinical": "clinical vignette",
        "truefalse": "true / false",
    }
    keys = [k for k in order if k in kinds]
    values = [kinds[k] for k in keys]
    fig, ax = plt.subplots(figsize=(7.2, 3.4), dpi=200)
    wedges, _, autotexts = ax.pie(
        values,
        labels=[f"{labels[k]}\n({v:,})" for k, v in zip(keys, values)],
        colors=[TEAL, AMBER, CORAL, "#7c9cd4"],
        autopct=lambda pct: f"{pct:.0f}%",
        startangle=100,
        textprops={"fontsize": 9},
        wedgeprops={"linewidth": 1.2, "edgecolor": "white"},
    )
    for t in autotexts:
        t.set_color("white")
        t.set_fontweight("bold")
    ax.set_title(
        f"The {c['questions']:,} quiz questions by kind", fontsize=11, fontweight="bold"
    )
    fig.tight_layout()
    p = STATIC / "quiz-kinds.png"
    fig.savefig(p)
    plt.close(fig)
    written.append(p)

    return written


def main() -> None:
    c = census()
    if "--write" in sys.argv:
        for p in draw_charts(c):
            print(f"chart written: {p}")
    print(render(c))


if __name__ == "__main__":
    main()
