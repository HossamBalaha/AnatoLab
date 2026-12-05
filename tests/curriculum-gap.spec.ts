import { describe, expect, it } from "vitest"
import { coverageOf, type CurriculumCoverage, type CurriculumItem } from "@/lib/curriculum"
import {
  buildGapReport,
  recommendFor,
  tokenize,
  type GapLab,
  type GapStructure,
} from "@/lib/curriculumGap"

/**
 * curriculum-gap.spec.ts — the gap analyzer's contract: token-overlap
 * matching (stopwords, ranking, reasons), uncovered detection through the
 * REAL coverageOf resolution, the coverage percent math, and empty-input
 * safety. All inputs are the compact stand-ins of what CurriculumPage
 * feeds the analyzer (labs from the physio index, structures from the
 * shared search index).
 */

/** Lab registry stand-in — the same shape the page builds from the physio index. */
const LABS: GapLab[] = [
  { id: "cardiac-cycle", title: "Cardiac cycle", system: "cardiovascular" },
  { id: "hemostasis", title: "Hemostasis", system: "cardiovascular" },
  { id: "muscle-contraction", title: "Muscle contraction", system: "muscular" },
  { id: "renal-clearance", title: "Renal clearance", system: "urinary" },
]

/** Structure registry stand-in — the search index's rows with names. */
const STRUCTURES: GapStructure[] = [
  { sid: "left-ventricle", name: "Left ventricle", system: "cardiovascular" },
  { sid: "right-atrium", name: "Right atrium", system: "cardiovascular" },
  { sid: "sarcomere", name: "Sarcomere", system: "muscular" },
]

/** The slices the curriculum lib resolves items against. */
const SEARCH_ROWS = STRUCTURES.map((s) => ({ sid: s.sid, system: s.system }))
const LAB_TOPICS = LABS.map((l) => l.id)

/** One curriculum row, resolved + scored exactly like the page does. */
function rowOf(
  code: string,
  competency: string,
  items: string[],
  system: string | null = null,
  opts?: { mastery?: string[]; labs?: string[] },
): CurriculumCoverage {
  const mastery: Record<string, unknown> = {}
  for (const sid of opts?.mastery ?? []) mastery[sid] = { seen: 1, correct: 1, wrong: 0, lastSeen: "2026-01-01" }
  const completedLabs: Record<string, unknown> = {}
  for (const topic of opts?.labs ?? []) completedLabs[topic] = { date: "2026-01-01", runs: 1 }
  return coverageOf({ code, competency, system, items }, SEARCH_ROWS, LAB_TOPICS, mastery, completedLabs)
}

describe("tokenize — normalization + stopwords", () => {
  it("lowercases and strips the fixed stopwords", () => {
    expect(tokenize("Trace THE Cardiac of and in to a with for Cycle")).toEqual(["trace", "cardiac", "cycle"])
  })
  it("splits hyphenated ids into words", () => {
    expect(tokenize("sliding-filament")).toEqual(["sliding", "filament"])
  })
  it("drops single characters (curriculum codes are noise)", () => {
    expect(tokenize("2.4.1")).toEqual([])
  })
  it("breaks words on any punctuation run", () => {
    expect(tokenize("Left ventricle! (the pumping chamber)")).toEqual(["left", "ventricle", "pumping", "chamber"])
  })
})

describe("recommendFor — token overlap matching", () => {
  it("ranks the strongest vocabulary match first with a human reason", () => {
    const comp: CurriculumItem = { code: "2.4.1", competency: "Trace the cardiac cycle", system: null, items: ["cycle"] }
    const recs = recommendFor(comp, LABS, STRUCTURES)
    expect(recs.recommendedLabs.map((l) => l.id)).toEqual(["cardiac-cycle"])
    expect(recs.recommendedLabs[0]?.reason).toBe("shares the cardiac cycle vocabulary")
  })
  it("matches structure names and sids", () => {
    const comp: CurriculumItem = { code: "1.2", competency: "Locate the left ventricle", system: null, items: [] }
    const recs = recommendFor(comp, LABS, STRUCTURES)
    expect(recs.recommendedStructures.map((s) => s.sid)).toEqual(["left-ventricle"])
    expect(recs.recommendedStructures[0]?.reason).toBe("shares the left ventricle vocabulary")
  })
  it("counts a lab's tags as matching surface", () => {
    const tagged: GapLab[] = [
      { id: "baroreflex-bp-control", title: "Baroreflex", system: "cardiovascular", tags: ["chronotropic"] },
    ]
    const comp: CurriculumItem = { code: "x", competency: "Chronotropic effects", system: null, items: [] }
    const recs = recommendFor(comp, tagged, [])
    expect(recs.recommendedLabs[0]?.id).toBe("baroreflex-bp-control")
    expect(recs.recommendedLabs[0]?.reason).toBe("shares the chronotropic vocabulary")
  })
  it("breaks score ties on id ascending (deterministic order)", () => {
    const tie: GapLab[] = [
      { id: "zz-lab", title: "Reflex arc", system: "nervous", tags: ["response"] },
      { id: "aa-lab", title: "Clotting cascade", system: "cardiovascular", tags: ["response"] },
    ]
    const comp: CurriculumItem = { code: "x", competency: "Immune response", system: null, items: [] }
    const recs = recommendFor(comp, tie, [])
    expect(recs.recommendedLabs.map((l) => l.id)).toEqual(["aa-lab", "zz-lab"])
  })
  it("caps each list at three recommendations", () => {
    const many: GapStructure[] = ["a", "b", "c", "d", "e"].map((k) => ({
      sid: `ventricle-${k}`,
      name: `Ventricle ${k}`,
      system: "cardiovascular",
    }))
    const comp: CurriculumItem = { code: "x", competency: "Describe the ventricle", system: null, items: [] }
    const recs = recommendFor(comp, [], many)
    expect(recs.recommendedStructures).toHaveLength(3)
    expect(recs.recommendedStructures[0]?.sid).toBe("ventricle-a")
  })
  it("returns empty lists when nothing shares a token", () => {
    const comp: CurriculumItem = { code: "x", competency: "Quantum tunnelling", system: null, items: [] }
    const recs = recommendFor(comp, LABS, STRUCTURES)
    expect(recs.recommendedLabs).toEqual([])
    expect(recs.recommendedStructures).toEqual([])
  })
})

describe("buildGapReport — uncovered detection", () => {
  it("recommends the un-started mapped items of a partially covered row", () => {
    const rows = [
      rowOf("1", "Chambers of the heart", ["left-ventricle", "right-atrium"], null, { mastery: ["left-ventricle"] }),
    ]
    const report = buildGapReport(rows, LABS, STRUCTURES)
    const gap = report.uncoveredCompetencies[0]
    expect(gap?.id).toBe("1")
    expect(gap?.title).toBe("Chambers of the heart")
    expect(gap?.missingCount).toBe(1)
    expect(gap?.recommendedStructures.map((s) => s.sid)).toEqual(["right-atrium"])
    expect(gap?.recommendedStructures[0]?.reason).toBe("mapped in your curriculum; not started yet")
    expect(gap?.recommendedLabs).toEqual([])
  })
  it("fully covered rows are not gaps", () => {
    const rows = [
      rowOf("1", "Trace the cardiac cycle", ["cardiac-cycle"], null, { labs: ["cardiac-cycle"] }),
      rowOf("2", "Left ventricle", ["left-ventricle"], null, { mastery: ["left-ventricle"] }),
    ]
    const report = buildGapReport(rows, LABS, STRUCTURES)
    expect(report.uncoveredCompetencies).toEqual([])
    expect(report.coveredCompetencies).toBe(2)
    expect(report.coveragePercent).toBe(100)
  })
  it("a row that resolved nothing falls back to token overlap over the whole corpus", () => {
    const rows = [rowOf("3", "Trace the cardiac cycle", ["cycle"])]
    const report = buildGapReport(rows, LABS, STRUCTURES)
    const gap = report.uncoveredCompetencies[0]
    expect(gap?.missingCount).toBe(1)
    expect(gap?.recommendedLabs.map((l) => l.id)).toEqual(["cardiac-cycle"])
    expect(gap?.recommendedLabs[0]?.reason).toBe("shares the cardiac cycle vocabulary")
  })
  it("mixes lab and structure recommendations on one partially covered row", () => {
    const rows = [
      rowOf("4", "Pump mechanics", ["left-ventricle", "cardiac-cycle"], null, { labs: ["cardiac-cycle"] }),
    ]
    const report = buildGapReport(rows, LABS, STRUCTURES)
    const gap = report.uncoveredCompetencies[0]
    expect(gap?.recommendedLabs).toEqual([])
    expect(gap?.recommendedStructures.map((s) => s.sid)).toEqual(["left-ventricle"])
  })
  it("a whole-system row ('*') recommends that system's structures", () => {
    const rows = [rowOf("5", "Muscle fine structure", ["*"], "muscular")]
    const report = buildGapReport(rows, LABS, STRUCTURES)
    const gap = report.uncoveredCompetencies[0]
    expect(gap?.missingCount).toBe(1)
    expect(gap?.recommendedStructures.map((s) => s.sid)).toEqual(["sarcomere"])
  })
})

describe("buildGapReport — coverage percent math", () => {
  it("one of four fully covered rounds to 25", () => {
    const rows = [
      rowOf("1", "Done", ["left-ventricle"], null, { mastery: ["left-ventricle"] }),
      rowOf("2", "Nope", ["right-atrium"]),
      rowOf("3", "Also nope", ["sarcomere"]),
      rowOf("4", "Unmapped", ["ghost-item"]),
    ]
    const report = buildGapReport(rows, LABS, STRUCTURES)
    expect(report.totalCompetencies).toBe(4)
    expect(report.coveredCompetencies).toBe(1)
    expect(report.coveragePercent).toBe(25)
    expect(report.uncoveredCompetencies).toHaveLength(3)
  })
  it("one of three fully covered rounds to 33", () => {
    const rows = [
      rowOf("1", "Done", ["left-ventricle"], null, { mastery: ["left-ventricle"] }),
      rowOf("2", "Nope", ["right-atrium"]),
      rowOf("3", "Also nope", ["sarcomere"]),
    ]
    expect(buildGapReport(rows, LABS, STRUCTURES).coveragePercent).toBe(33)
  })
  it("zero covered is 0, not NaN", () => {
    const rows = [rowOf("1", "Nope", ["right-atrium"])]
    const report = buildGapReport(rows, LABS, STRUCTURES)
    expect(report.coveragePercent).toBe(0)
    expect(report.coveredCompetencies).toBe(0)
  })
})

describe("buildGapReport — empty-input safety + purity", () => {
  it("empty coverage yields an all-zero report", () => {
    const report = buildGapReport([], LABS, STRUCTURES)
    expect(report).toEqual({
      uncoveredCompetencies: [],
      coveragePercent: 0,
      totalCompetencies: 0,
      coveredCompetencies: 0,
    })
  })
  it("empty registries yield empty recommendations for every row", () => {
    const rows = [rowOf("1", "Trace the cardiac cycle", ["ghost-item"])]
    const report = buildGapReport(rows, [], [])
    const gap = report.uncoveredCompetencies[0]
    expect(gap?.recommendedLabs).toEqual([])
    expect(gap?.recommendedStructures).toEqual([])
    expect(gap?.missingCount).toBe(1)
  })
  it("a stopword-only competency recommends nothing (the honest no-recs row)", () => {
    const rows = [rowOf("1", "The of and with", ["ghost-item"])]
    const report = buildGapReport(rows, LABS, STRUCTURES)
    expect(report.uncoveredCompetencies[0]?.recommendedLabs).toEqual([])
    expect(report.uncoveredCompetencies[0]?.recommendedStructures).toEqual([])
  })
  it("is pure — the same inputs build the same report twice", () => {
    const rows = [
      rowOf("1", "Trace the cardiac cycle", ["cycle"]),
      rowOf("2", "Chambers", ["left-ventricle", "right-atrium"], null, { mastery: ["left-ventricle"] }),
    ]
    expect(buildGapReport(rows, LABS, STRUCTURES)).toEqual(buildGapReport(rows, LABS, STRUCTURES))
  })
})
