/**
 * worksheet.spec.ts — the pure-builder tests for the print-ready worksheet
 * generator (Task 12): seeded PRNG determinism, the parameter blank
 * substitution, the instructor answer-key rendering, and the multi-variant
 * seed ladder. Everything here is node-pure — no jsPDF, no DOM: the PDF
 * engine is dynamically imported only at download time.
 */
import { describe, expect, it } from "vitest"
import {
  WORKSHEET_BLANKS_MAX,
  WORKSHEET_VARIANT_MAX,
  buildWorksheet,
  drawParameterValue,
  mulberry32,
  substituteParameterValue,
  worksheetFilename,
  worksheetLabFromPhysiologyFile,
  worksheetVariantSeeds,
  type PhysiologyLabMeta,
  type WorksheetBlock,
  type WorksheetDoc,
} from "../src/lib/worksheet"
import type { PhysiologyFile } from "../src/types/content"

/** A compact authored-lab-shaped fixture (two parameterized steps, two questions). */
const LAB: PhysiologyLabMeta = {
  topic: "gastric-acid-drill",
  system: "digestive",
  title: "Gastric Acid Drill",
  summary: "Titrate the meal.",
  objectives: ["Explain the proton pump.", "Quantify the acid load."],
  background: "The parietal cell drives a million-fold proton gradient.",
  steps: [
    {
      title: "Set the drive",
      body: "Set the gastrin drive to {value} and observe the output.",
      parameter: { name: "Gastrin drive", unit: "x", defaultValue: 1, min: 0, max: 3 },
    },
    {
      title: "The barrier",
      body: "Lower the barrier integrity and watch the pH climb.",
      parameter: { name: "Barrier integrity", unit: "%", defaultValue: 100, min: 10, max: 100 },
    },
  ],
  questions: [
    { stem: "Which pump moves the protons?", answer: "The H+/K+-ATPase.", points: 2 },
    { stem: "Name the two roads to an ulcer.", answer: "Acid excess and barrier failure.", points: 8 },
  ],
}

/** A minimal shipped physiology file fixture (the self-check becomes questions). */
const FILE: PhysiologyFile = {
  topic: "gastric-acid",
  title: { en: "Gastric Acid" },
  system: "digestive",
  modes: ["lab"],
  diagram: "",
  summary: { en: "The parietal cell." },
  params: [],
  steps: [
    {
      id: "pump",
      label: { en: "The proton pump" },
      narration: { en: "The H+/K+-ATPase runs against a million-fold gradient." },
      duration: 5,
      highlight: [],
      diagram: [],
      flow: "none",
      flowRate: 1,
    },
    {
      id: "barrier",
      label: { en: "The barrier" },
      narration: { en: "Mucus and bicarbonate hold the pH gradient." },
      duration: 5,
      highlight: [],
      diagram: [],
      flow: "none",
      flowRate: 1,
    },
  ],
  formulas: [],
  selfCheck: [
    {
      id: "q1",
      question: { en: "Which drug binds the pump irreversibly?" },
      options: { en: ["Proton pump inhibitors", "H2 receptor blockers"] },
      answer: 0,
      explanation: { en: "Covalent binding of the activated form." },
    },
  ],
  takeaways: { en: ["One pump, three drivers."] },
}

/** The step blocks of a built doc. */
const stepsOf = (doc: WorksheetDoc) =>
  doc.blocks.filter((b): b is Extract<WorksheetBlock, { kind: "step" }> => b.kind === "step")

/** The question blocks of a built doc. */
const questionsOf = (doc: WorksheetDoc) =>
  doc.blocks.filter((b): b is Extract<WorksheetBlock, { kind: "question" }> => b.kind === "question")

/** The title block of a built doc. */
const titleOf = (doc: WorksheetDoc) =>
  doc.blocks.find((b): b is Extract<WorksheetBlock, { kind: "title" }> => b.kind === "title")

describe("mulberry32 — the seeded PRNG", () => {
  it("reproduces the exact same sequence for the same seed", () => {
    const a = Array.from({ length: 10 }, () => mulberry32(42)())
    const b = Array.from({ length: 10 }, () => mulberry32(42)())
    expect(a).toEqual(b)
  })

  it("draws a different sequence for a different seed", () => {
    const a = Array.from({ length: 10 }, () => mulberry32(42)())
    const b = Array.from({ length: 10 }, () => mulberry32(43)())
    expect(a).not.toEqual(b)
  })

  it("emits uniform floats in [0, 1)", () => {
    const rng = mulberry32(7)
    for (let i = 0; i < 200; i++) {
      const v = rng()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })

  it("draws parameter values inside the min..max range, at honest precision", () => {
    const rng = mulberry32(11)
    const coarse = { name: "n", unit: "x", defaultValue: 1, min: 100, max: 300 }
    const fine = { name: "n", unit: "x", defaultValue: 1, min: 0, max: 3 }
    for (let i = 0; i < 100; i++) {
      const c = drawParameterValue(rng, coarse)
      expect(c).toBeGreaterThanOrEqual(100)
      expect(c).toBeLessThanOrEqual(300)
      expect(Number.isInteger(c)).toBe(true)
      const f = drawParameterValue(rng, fine)
      expect(f).toBeGreaterThanOrEqual(0)
      expect(f).toBeLessThanOrEqual(3)
      expect(String(f).split(".")[1]?.length ?? 0).toBeLessThanOrEqual(1)
    }
  })
})

describe("parameter blank substitution", () => {
  it("replaces {value}, {{value}} and {param} tokens with the drawn value", () => {
    expect(substituteParameterValue("Set to {value} now", 1.5, "x")).toEqual({
      text: "Set to 1.5 x now",
      substituted: true,
    })
    expect(substituteParameterValue("Set to {{value}} now", 1.5, "x").text).toBe("Set to 1.5 x now")
    expect(substituteParameterValue("Set to {param} now", 2, "").text).toBe("Set to 2 now")
    expect(substituteParameterValue("Pump at {{ param }}!", 3, "x").text).toBe("Pump at 3 x!")
  })

  it("reports unsubstituted bodies so the builder can add the Given line", () => {
    expect(substituteParameterValue("No token here", 1.5, "x")).toEqual({
      text: "No token here",
      substituted: false,
    })
  })

  it("builds the step text with the drawn value and the ____ (unit) blanks", () => {
    const doc = buildWorksheet(LAB, { variant: "student", seed: 5, blanks: 2 })
    const steps = stepsOf(doc)
    expect(steps).toHaveLength(2)
    // token body — the drawn value lands in the text, the token is gone
    expect(steps[0].body).not.toContain("{value}")
    expect(steps[0].body).toMatch(/Set the gastrin drive to \d+(\.\d)? x and observe the output\./)
    // no token, but a parameter — the Given line carries the drawn value
    expect(steps[0].given).toBeUndefined()
    expect(steps[1].given).toBeDefined()
    expect(steps[1].given?.unit).toBe("%")
    expect(steps[1].given?.value ?? -1).toBeGreaterThanOrEqual(10)
    expect(steps[1].given?.value ?? -1).toBeLessThanOrEqual(100)
    // the response blanks render exactly as ____ (unit)
    expect(steps[0].blanks).toEqual(["____ (x)", "____ (x)"])
    expect(steps[1].blanks).toEqual(["____ (%)", "____ (%)"])
  })

  it("clamps the blank density into 0..4", () => {
    expect(buildWorksheet(LAB, { variant: "student", seed: 1, blanks: 99 }).blanks).toBe(WORKSHEET_BLANKS_MAX)
    expect(buildWorksheet(LAB, { variant: "student", seed: 1, blanks: -3 }).blanks).toBe(0)
    expect(stepsOf(buildWorksheet(LAB, { variant: "student", seed: 1, blanks: 0 }))[0].blanks).toEqual([])
  })

  it("keeps the title block's course / date / name fill lines", () => {
    const doc = buildWorksheet(LAB, { variant: "student", seed: 1, blanks: 0 })
    const meta = doc.blocks.find((b): b is Extract<WorksheetBlock, { kind: "meta" }> => b.kind === "meta")
    expect(meta?.lines.map((l) => l.label)).toEqual(["Course", "Date", "Name"])
    expect(titleOf(doc)?.text).toBe("Gastric Acid Drill")
  })
})

describe("instructor answer-key rendering", () => {
  it("carries the full answers with point values on the instructor variant", () => {
    const instructor = buildWorksheet(LAB, { variant: "instructor", seed: 3, blanks: 1 })
    const qi = questionsOf(instructor)
    expect(qi).toHaveLength(2)
    qi.forEach((q, i) => {
      expect(q.answer).toBe(LAB.questions[i]?.answer)
      expect(q.points).toBe(LAB.questions[i]?.points)
      expect(q.answerLines).toBe(0)
    })
    expect(titleOf(instructor)?.badge).toContain("Instructor answer key")
    const total = instructor.blocks.find((b): b is Extract<WorksheetBlock, { kind: "total" }> => b.kind === "total")
    expect(total?.points).toBe(10)
  })

  it("gives the student variant ruled answer lines instead of answers", () => {
    const student = buildWorksheet(LAB, { variant: "student", seed: 3, blanks: 1 })
    const qs = questionsOf(student)
    expect(qs).toHaveLength(2)
    qs.forEach((q) => {
      expect(q.answer).toBeUndefined()
      expect(q.answerLines).toBeGreaterThanOrEqual(1)
      expect(q.answerLines).toBeLessThanOrEqual(3)
    })
    // more points earn more writing room
    expect(qs[1]?.answerLines).toBeGreaterThan(qs[0]?.answerLines ?? 0)
    expect(titleOf(student)?.badge).toBeUndefined()
  })

  it("still prints the drawn parameter values on the instructor key", () => {
    const instructor = buildWorksheet(LAB, { variant: "instructor", seed: 3, blanks: 1 })
    const student = buildWorksheet(LAB, { variant: "student", seed: 3, blanks: 1 })
    const gi = stepsOf(instructor).map((s) => s.body + (s.given?.value ?? ""))
    const gs = stepsOf(student).map((s) => s.body + (s.given?.value ?? ""))
    expect(gi).toEqual(gs)
  })
})

describe("variant count — the multi-variant seed ladder", () => {
  it("gives every variant a distinct, deterministic seed", () => {
    const seeds = worksheetVariantSeeds(1234, 5)
    expect(seeds).toHaveLength(5)
    expect(new Set(seeds).size).toBe(5)
    expect(worksheetVariantSeeds(1234, 5)).toEqual(seeds)
    // count is clamped into 1..30
    expect(worksheetVariantSeeds(1234, 0)).toHaveLength(1)
    expect(worksheetVariantSeeds(1234, 99)).toHaveLength(WORKSHEET_VARIANT_MAX)
  })

  it("numbers the printed copies Variant 1/2/… and makes each sheet unique", () => {
    const seeds = worksheetVariantSeeds(77, 5)
    const docs = seeds.map((seed, i) =>
      buildWorksheet(LAB, { variant: "student", seed, blanks: 1, variantIndex: i + 1, variantCount: 5 }),
    )
    expect(docs).toHaveLength(5)
    expect(titleOf(docs[0] as WorksheetDoc)?.badge).toBe("Variant 1 / 5")
    expect(titleOf(docs[4] as WorksheetDoc)?.badge).toBe("Variant 5 / 5")
    // every variant's sheet is unique — the drawn givens differ per seed
    const jsons = docs.map((d) => JSON.stringify(d))
    expect(new Set(jsons).size).toBe(5)
  })

  it("labels the instructor key variant numbers too", () => {
    const doc = buildWorksheet(LAB, {
      variant: "instructor",
      seed: 77,
      blanks: 0,
      variantIndex: 2,
      variantCount: 4,
    })
    expect(titleOf(doc)?.badge).toBe("Variant 2 / 4 · Instructor answer key")
  })
})

describe("the shipped-lab converter and the download filename", () => {
  it("maps a physiology file onto the worksheet meta shape", () => {
    const meta = worksheetLabFromPhysiologyFile(FILE)
    expect(meta.title).toBe("Gastric Acid")
    expect(meta.topic).toBe("gastric-acid")
    expect(meta.steps).toHaveLength(2)
    expect(meta.steps[0]?.title).toBe("The proton pump")
    expect(meta.questions).toHaveLength(1)
    expect(meta.questions[0]?.answer).toContain("Proton pump inhibitors")
    expect(meta.questions[0]?.answer).toContain("Covalent binding")
    expect(meta.background).toContain("One pump")
  })

  it("saves as anatolab-worksheet-<slug>-<variant>.pdf", () => {
    expect(worksheetFilename(LAB, "student", 1)).toBe("anatolab-worksheet-gastric-acid-drill-student.pdf")
    expect(worksheetFilename(LAB, "instructor", 1)).toBe("anatolab-worksheet-gastric-acid-drill-instructor.pdf")
    expect(worksheetFilename(LAB, "student", 5)).toBe("anatolab-worksheet-gastric-acid-drill-student-5v.pdf")
  })
})

// ——— WS-ADV: the advanced options change the built doc honestly —————————
describe("worksheet advanced options (WS-ADV)", () => {
  const meta = {
    topic: "ws-adv",
    system: "cardiovascular",
    title: "Advanced worksheet",
    summary: "A summary",
    objectives: ["Objective one", "Objective two"],
    background: "Background prose",
    steps: [{ title: "Step", body: "Do it" }],
    questions: [
      { stem: "Q1", answer: "A1", points: 2 },
      { stem: "Q2", answer: "A2", points: 3 },
      { stem: "Q3", answer: "A3", points: 5 },
    ],
  } as const

  it("drops the objectives/background/meta sections when toggled off", () => {
    const doc = buildWorksheet(meta as never, {
      variant: "student",
      seed: 7,
      blanks: 0,
      includeObjectives: false,
      includeBackground: false,
      includeNameLine: false,
    })
    const kinds = doc.blocks.map((b) => b.kind)
    expect(kinds).not.toContain("meta")
    expect(kinds).not.toContain("list")
    expect(kinds).not.toContain("para")
  })

  it("carries the paper + font tier on the doc", () => {
    const doc = buildWorksheet(meta as never, { variant: "student", seed: 7, blanks: 0, paper: "letter", fontScale: "large" })
    expect(doc.paper).toBe("letter")
    expect(doc.fontScale).toBe("large")
  })

  it("shuffles questions per variant when asked (and keeps them all)", () => {
    const plain = buildWorksheet(meta as never, { variant: "student", seed: 7, blanks: 0 })
    const shuffled = buildWorksheet(meta as never, { variant: "student", seed: 7, blanks: 0, shuffleQuestions: true })
    const plainStems = plain.blocks.filter((b) => b.kind === "question").map((b) => (b as { stem: string }).stem)
    const shuffledStems = shuffled.blocks.filter((b) => b.kind === "question").map((b) => (b as { stem: string }).stem)
    expect(shuffledStems.length).toBe(plainStems.length)
    expect(new Set(shuffledStems)).toEqual(new Set(plainStems))
  })
})
