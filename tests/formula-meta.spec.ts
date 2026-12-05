import { describe, expect, it } from "vitest"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import {
  formulaTitle,
  formulaSymbol,
  formulaVarRows,
  formulaDescription,
  formulaCaseStudy,
  paramAnnotation,
} from "../src/features/physiology/formulaMeta"
import type { PhysiologyFile, SimFormula } from "../src/types/content"

/** Loads one real lab file from the content library. */
function loadLab(topic: string): PhysiologyFile {
  return JSON.parse(readFileSync(join("public/data/physiology", `${topic}.json`), "utf8"))
}

/** A tiny dictionary translator — mirrors i18next's {{var}} interpolation. */
const dict: Record<string, string> = {
  "physio.eqRelates": "Relates {{lead}} to {{rest}}.",
  "physio.eqLiveBinding":
    "In this lab, {{result}} is computed live from {{params}} — open the Experiment tab and move the sliders to see it respond.{{range}}",
  "physio.eqLiveBindingParams": "the live bench parameters ({{params}})",
  "physio.eqLiveBindingConsts": "the lab's fixed model constants",
  "physio.eqLiveBindingRange": " Its healthy reference interval is {{range}}.",
  "physio.eqCaseIn": "Inside the healthy reference interval of {{lo}}–{{hi}} {{unit}}.",
  "physio.eqCaseBelow": "Below the healthy reference interval of {{lo}}–{{hi}} {{unit}}.",
  "physio.eqCaseAbove": "Above the healthy reference interval of {{lo}}–{{hi}} {{unit}}.",
  "physio.eqCaseNoRange": "No reference interval is authored for this readout.",
  "physio.eqCaseAuthoredNote": "authored note",
  "physio.eqCaseDefaults": "defaults",
}
const t = (key: string, opts?: Record<string, unknown>) => {
  let s = dict[key] ?? key
  for (const [k, v] of Object.entries(opts ?? {})) s = s.replace(`{{${k}}}`, String(v))
  return s
}

describe("formulaTitle — names derived from the lab's own data", () => {
  it("prefers an authored name when present", () => {
    const f = { id: "some-equation", expr: { en: "x" }, name: { en: "Authored Name" } } as SimFormula
    expect(formulaTitle(f)).toBe("Authored Name")
  })
  it("captures the note's own famous name (Fick equation)", () => {
    const lab = loadLab("blood-oxygen-content")
    const f = lab.formulas.find((x) => x.id === "vo2eq")!
    expect(formulaTitle(f)).toBe("Fick equation")
  })
  it("title-cases the id with data-detected acronyms", () => {
    const lab = loadLab("adrenal-stress")
    const f = lab.formulas.find((x) => x.id === "acth-pattern")!
    expect(formulaTitle(f)).toBe("ACTH Pattern")
  })
  it("keeps stopwords lowercase", () => {
    const f = { id: "gh-decline-by-age", expr: { en: "GH output" } } as SimFormula
    expect(formulaTitle(f)).toBe("GH Decline by Age")
  })
})

describe("formulaVarRows — the symbol / meaning / unit table", () => {
  it("moves a pure unit parenthetical into the unit column", () => {
    const f = {
      id: "x",
      expr: { en: "E" },
      vars: [{ k: "E", v: { en: "potassium equilibrium potential (mV)" } }],
    } as SimFormula
    const rows = formulaVarRows(loadLab("cardiac-cycle"), f)
    expect(rows[0]!.unit).toBe("mV")
    expect(rows[0]!.meaning).not.toContain("(mV)")
  })
  it("keeps a typical-value meaning whole and donates its unit", () => {
    const f = {
      id: "x",
      expr: { en: "V" },
      vars: [{ k: "V", v: { en: "end-diastolic volume (~120 mL)" } }],
    } as SimFormula
    const rows = formulaVarRows(loadLab("cardiac-cycle"), f)
    expect(rows[0]!.unit).toBe("mL")
    expect(rows[0]!.meaning).toBe("end-diastolic volume (~120 mL)")
  })
  it("rejects prose parentheticals as units (no 'healthy', no 'Cl')", () => {
    // the prose "(55–70% healthy)" group is never ADOPTED as a unit token —
    // but the curated dictionary still resolves ejection fraction's own
    // scientific unit (%) from its meaning's vocabulary
    const healthy = {
      id: "x",
      expr: { en: "E" },
      vars: [{ k: "E", v: { en: "ejection fraction — the pump-out share (55–70% healthy)" } }],
    } as SimFormula
    const healthyRows = formulaVarRows(loadLab("cardiac-cycle"), healthy)
    expect(healthyRows[0]!.meaning).toBe("ejection fraction — the pump-out share (55–70% healthy)")
    expect(healthyRows[0]!.unit).toBe("%")
    const charged = {
      id: "x",
      expr: { en: "z" },
      vars: [{ k: "z", v: { en: "ion charge (+1 Na/K, +2 Ca, −1 Cl)" } }],
    } as SimFormula
    // the dimensionless charge number resolves to the honest dimensionless
    // label — a pure number, not a leaked prose parenthetical
    expect(formulaVarRows(loadLab("action-potential"), charged)[0]!.unit).toBe("dimensionless")
  })
  it("inherits the live-bound param's unit through the calc wiring", () => {
    const lab = loadLab("cardiac-cycle")
    const f = lab.formulas.find((x) => x.id === "cardiac-output")!
    const rows = formulaVarRows(lab, f)
    const hr = rows.find((r) => r.k === "HR")!
    expect(hr.unit).toBe("bpm")
  })
})

describe("formulaCaseStudy — worked case studies", () => {
  it("computes from the default bench with the real engine", () => {
    const lab = loadLab("cardiac-cycle")
    const f = lab.formulas.find((x) => x.id === "cardiac-output")!
    const defaults: Record<string, number> = {}
    for (const p of lab.params) defaults[p.id] = p.default
    const study = formulaCaseStudy(lab, f, defaults, t)
    expect(study).not.toBeNull()
    expect(study!.kind).toBe("computed")
    expect(study!.given).toContain("Heart rate = 72")
    // SV at the default bench is 68 mL (72 × 68 / 1000 = 4.90 L/min)
    expect(study!.result).toMatch(/4\.9\d L\/min/)
    expect(study!.working).toContain("CO")
  })
  it("returns authored typical values for reference-only formulas", () => {
    const lab = loadLab("action-potential")
    const f = lab.formulas.find((x) => x.id === "nernst-full")!
    const study = formulaCaseStudy(lab, f, {}, t)
    expect(study!.kind).toBe("authored")
    expect(study!.given).toContain("≈ −90 mV")
  })
  it("omits the study when the formula declares no numbers at all", () => {
    const f = {
      id: "word-map",
      expr: { en: "A ↑ + B ↓" },
      vars: [{ k: "A", v: { en: "a signal" } }],
    } as SimFormula
    expect(formulaCaseStudy(loadLab("cardiac-cycle"), f, {}, t)).toBeNull()
  })
})

describe("paramAnnotation — the lab bench annotations", () => {
  it("resolves the parameter's meaning and the readouts it drives", () => {
    const lab = loadLab("cardiac-cycle")
    const a = paramAnnotation(lab, "hr")
    expect(a.meaning).toBe("heart rate")
    expect(a.drives.length).toBeGreaterThanOrEqual(2)
    expect(a.drives.some((d) => d.startsWith("CO ("))).toBe(true)
  })
})

describe("formulaDescription — the composed elaboration", () => {
  it("composes the relates sentence from the var meanings", () => {
    const lab = loadLab("cardiac-cycle")
    const f = lab.formulas.find((x) => x.id === "cardiac-output")!
    const d = formulaDescription(lab, f, t)
    expect(d.composed).toContain("cardiac output")
    expect(d.composed).toContain("heart rate")
  })
  it("names the live bench binding and the reference interval", () => {
    const lab = loadLab("cardiac-cycle")
    const f = lab.formulas.find((x) => x.id === "cardiac-output")!
    const d = formulaDescription(lab, f, t)
    expect(d.composed).toContain("CO is computed live from")
    expect(d.composed).toContain("heart rate")
    expect(d.composed).toContain("4–8 L/min")
  })
})

describe("formulaSymbol — the principal symbol", () => {
  it("returns the first var's symbol", () => {
    const lab = loadLab("cardiac-cycle")
    const f = lab.formulas.find((x) => x.id === "cardiac-output")!
    expect(formulaSymbol(f)).toBe("CO")
  })
})

describe("formulaVarRows — the library-wide unit audit (v0.1.1)", () => {
  /** Loads every lab file of the content library once. */
  function loadAllLabs(): PhysiologyFile[] {
    return readdirSync(join("public/data/physiology"))
      .filter((f) => f.endsWith(".json") && f !== "index.json")
      .map((f) => JSON.parse(readFileSync(join("public/data/physiology", f), "utf8") as string) as PhysiologyFile)
  }

  it("resolves the endocrine hormone units to the data's clinical vocabulary", () => {
    const lab = loadLab("adrenal-stress")
    const acth = lab.formulas.find((x) => x.id === "acth-pattern")!
    const rows = formulaVarRows(lab, acth)
    const acthRow = rows.find((r) => r.k === "ACTH")!
    expect(acthRow.unit).toBe("pg/mL")
    const cortisolRow = rows.find((r) => r.k === "Cortisol")!
    expect(cortisolRow.unit).toBe("nmol/L")
  })

  it("resolves half-lives, rate constants and doses to their scientific units", () => {
    const lab = loadLab("thyroid-axis")
    const all = loadAllLabs()
    // every half-life var across the library resolves to a real time unit
    // (hours for hormones, days for lipoproteins — never a dash)
    for (const file of all) {
      for (const f of file.formulas) {
        for (const row of formulaVarRows(file, f)) {
          if (/half-life|t½/i.test(row.meaning) || /t½|half[- ]?life/i.test(row.k)) {
            expect(["h", "days", "min", "s", "ms"], `${file.topic}/${f.id}/${row.k} → ${row.unit}`).toContain(row.unit)
          }
        }
      }
    }
    // the thyroid file itself loads (the sanity half of the assertion)
    expect(lab.formulas.length).toBeGreaterThan(0)
  })

  it("leaves no QUANTITATIVE var without a unit across the whole library", () => {
    const all = loadAllLabs()
    // The quantitative vocabulary that must never render a dash: anything
    // carrying a pressure, volume, concentration, rate, time, hormone or
    // dose MEANING resolves through the dictionary; the remaining dashes
    // are only the genuinely qualitative legend rows (nerves, genes, cell
    // types, drugs, processes) — verified against the meaning text alone.
    const dashed: { ref: string; meaning: string }[] = []
    for (const file of all) {
      for (const f of file.formulas) {
        for (const row of formulaVarRows(file, f)) {
          if (row.unit === "") {
            dashed.push({ ref: `${file.topic}/${f.id}/${row.k}`, meaning: row.meaning })
          }
        }
      }
    }
    // The quantitative patterns that must all be resolved by now.
    const quantitativePatterns = [
      /half-life/i,
      /\bpressure\b/i,
      /\bvolume\b/i,
      /concentration/i,
      /\brate\b/i,
      /\bdose\b/i,
      /\bforce\b/i,
      /\barea\b/i,
      /distance/i,
      /half-time/i,
    ]
    for (const row of dashed) {
      for (const pattern of quantitativePatterns) {
        expect(row.meaning, `unresolved quantitative var ${row.ref}: ${row.meaning}`).not.toMatch(pattern)
      }
    }
    // The hormone symbols resolve through the symbol-keyed map even when
    // their prose meaning is purely descriptive.
    expect(dashed.some((r) => /ACTH|Cortisol|TSH|Insulin|Glucagon/.test(r.ref))).toBe(false)
  })

  it("labels the dimensionless class explicitly instead of a dash", () => {
    const lab = loadLab("action-potential")
    const nernst = lab.formulas.find((x) => x.id === "nernst-full")!
    const rows = formulaVarRows(lab, nernst)
    const chargeRow = rows.find((r) => r.k === "z")!
    expect(chargeRow.unit).toBe("dimensionless")
  })
})
