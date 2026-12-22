/**
 * classroom-analytics.spec.ts — CLASS-DASH: the instructor dashboard's pure
 * analytics over fabricated ledger rows — the per-system class heatmap
 * (caseId → system through the case bank, unknown rows skipped honestly),
 * the per-seat lab-completion bars, and the at-risk list reusing the
 * percentile machinery.
 */
import { describe, expect, it } from "vitest"
import {
  AtRiskList, ClassHeatmap, LabCompletion, caseSystemResolver, classSummary, seatScores,
} from "@/lib/peerAnalytics"
import type { LedgerRow } from "@/lib/ledger"
import type { SeatActivity } from "@/lib/classroomTransport"

/** One fabricated graded pick. */
function row(over: Partial<LedgerRow> & Pick<LedgerRow, "seat" | "caseId">): LedgerRow {
  return {
    room: "AB12CD",
    caseTitle: "fabricated",
    pick: 0,
    correct: false,
    at: "2025-01-01T00:00:00.000Z",
    ...over,
  }
}

describe("ClassHeatmap (accuracy by system)", () => {
  it("resolves caseIds through the staged case bank (dvt-pe → cardiovascular)", () => {
    const cells = ClassHeatmap([
      row({ seat: "Ada", caseId: "dvt-pe", correct: true }),
      row({ seat: "Bo", caseId: "dvt-pe", correct: false }),
    ])
    expect(cells["cardiovascular"]).toEqual({ picks: 2, correctPct: 50 })
  })

  it("skips rows whose caseId resolves nowhere (relay-race rows) — honestly", () => {
    const cells = ClassHeatmap([
      row({ seat: "Ada", caseId: "race:abc:0", correct: true }),
      row({ seat: "Bo", caseId: "dvt-pe", correct: true }),
    ])
    expect(Object.keys(cells)).toEqual(["cardiovascular"])
    expect(cells["cardiovascular"]!.picks).toBe(1)
  })

  it("aggregates every system separately through a custom resolver", () => {
    const resolver = (caseId: string) => caseId.split(":")[0] ?? null
    const cells = ClassHeatmap(
      [
        row({ seat: "Ada", caseId: "nervous:1", correct: true }),
        row({ seat: "Bo", caseId: "nervous:2", correct: true }),
        row({ seat: "Cy", caseId: "nervous:3", correct: false }),
        row({ seat: "Ada", caseId: "cardio:1", correct: false }),
      ],
      resolver,
    )
    expect(cells["nervous"]).toEqual({ picks: 3, correctPct: 67 })
    expect(cells["cardio"]).toEqual({ picks: 1, correctPct: 0 })
  })

  it("the case-bank resolver is rebuilt per call and never throws without a store", () => {
    const resolve = caseSystemResolver()
    expect(resolve("dvt-pe")).toBe("cardiovascular")
    expect(resolve("no-such-case")).toBeNull()
  })

  it("an empty ledger yields an empty heatmap (nothing to resolve, no division)", () => {
    expect(ClassHeatmap([])).toEqual({})
  })
})

describe("LabCompletion (the completion bars)", () => {
  it("folds each seat's self-reported completions, silent seats read as zero", () => {
    const summary = LabCompletion(["Ada", "Bo", "Cy"], { Ada: 4, Bo: 2 })
    expect(summary.seats).toEqual([
      { seat: "Ada", labs: 4 },
      { seat: "Bo", labs: 2 },
      { seat: "Cy", labs: 0 },
    ])
    expect(summary.average).toBeCloseTo(2)
    expect(summary.active).toBe(2)
  })

  it("an empty roster reads as an empty summary (no division by zero)", () => {
    expect(LabCompletion([], { Ada: 4 })).toEqual({ seats: [], average: 0, active: 0 })
  })
})

describe("AtRiskList (percentiles + honest heuristics)", () => {
  // four seats with clearly separated accuracies: Ada 100%, Bo 66%, Cy 33%, Dee 0%
  const rows: LedgerRow[] = [
    row({ seat: "Ada", caseId: "c1", correct: true }),
    row({ seat: "Ada", caseId: "c2", correct: true }),
    row({ seat: "Bo", caseId: "c1", correct: true }),
    row({ seat: "Bo", caseId: "c2", correct: false }),
    row({ seat: "Cy", caseId: "c1", correct: false }),
    row({ seat: "Cy", caseId: "c2", correct: true }),
    row({ seat: "Dee", caseId: "c1", correct: false }),
    row({ seat: "Dee", caseId: "c2", correct: false }),
  ]

  it("flags the struggling seats with reasons, high risk first", () => {
    const list = AtRiskList(rows, {
      Ada: { labsCompleted: 5, casesSeen: 9, quizzesPct: 90 },
      Bo: { labsCompleted: 3, casesSeen: 8, quizzesPct: 70 },
      Cy: { labsCompleted: 1, casesSeen: 4, quizzesPct: 40 },
      Dee: { labsCompleted: 0, casesSeen: 2, quizzesPct: 20 },
    })
    expect(list[0]!.seat).toBe("Dee")
    expect(list[0]!.risk).toBe("high")
    expect(list[0]!.reasons).toContain("lowAccuracyPercentile")
    expect(list[0]!.reasons).toContain("lowQuizAccuracy")
    expect(list[0]!.reasons).toContain("noLabsCompleted")
    const ada = list.find((e) => e.seat === "Ada")!
    expect(ada.risk).toBe("low")
    expect(ada.reasons).toEqual([])
  })

  it("a healthy class reading (equal accuracies) flags one reason as watch, two as high", () => {
    // everyone 2/2 — the percentile group ties at the middle, so the only
    // signals left come from the self-reported activity
    const even: LedgerRow[] = [
      row({ seat: "Ada", caseId: "c1", correct: true }),
      row({ seat: "Ada", caseId: "c2", correct: true }),
      row({ seat: "Bo", caseId: "c1", correct: true }),
      row({ seat: "Bo", caseId: "c2", correct: true }),
      row({ seat: "Cy", caseId: "c1", correct: true }),
      row({ seat: "Cy", caseId: "c2", correct: true }),
      row({ seat: "Dee", caseId: "c1", correct: true }),
      row({ seat: "Dee", caseId: "c2", correct: true }),
    ]
    const list = AtRiskList(even, {
      Ada: { labsCompleted: 5, quizzesPct: 90 },
      Bo: { labsCompleted: 5, quizzesPct: 90 },
      Cy: { labsCompleted: 0, quizzesPct: 90 },
      Dee: { labsCompleted: 0, quizzesPct: 20 },
    })
    const cy = list.find((e) => e.seat === "Cy")!
    expect(cy.risk).toBe("watch")
    expect(cy.reasons).toEqual(["noLabsCompleted"])
    const dee = list.find((e) => e.seat === "Dee")!
    expect(dee.risk).toBe("high")
    expect(dee.reasons).toEqual(["lowQuizAccuracy", "noLabsCompleted"])
    expect(list.find((e) => e.seat === "Ada")!.risk).toBe("low")
  })

  it("a class with no rows yields no flags (nothing to compare)", () => {
    expect(AtRiskList([], {})).toEqual([])
  })

  it("reuses the percentile machinery — seatScores still ranks the same class", () => {
    const scores = seatScores(rows)
    expect(scores[0]!.seat).toBe("Ada")
    expect(classSummary(rows).answered).toBe(8)
  })

  it("flags fewAnswers when a seat trails half the class average", () => {
    // Ada 6/6, Bo 5/6 (83%), Cy 1/6 (17%): the class averages ~67%, so Cy
    // sits far under the half-average line — the low-volume warning fires
    const trailing: LedgerRow[] = [
      ...Array.from({ length: 6 }, () => row({ seat: "Ada", caseId: "c1", correct: true })),
      ...Array.from({ length: 6 }, (_, i) => row({ seat: "Bo", caseId: "c1", correct: i < 5 })),
      ...Array.from({ length: 6 }, (_, i) => row({ seat: "Cy", caseId: "c1", correct: i < 1 })),
    ]
    const list = AtRiskList(trailing, {
      Ada: { labsCompleted: 4, quizzesPct: 90 },
      Bo: { labsCompleted: 3, quizzesPct: 80 },
      Cy: { labsCompleted: 2, quizzesPct: 80 },
    })
    const cy = list.find((e) => e.seat === "Cy")!
    expect(cy.risk).toBe("high")
    expect(cy.reasons).toContain("fewAnswers")
    expect(cy.reasons).toContain("lowAccuracyPercentile")
    // Bo sits above every threshold — a clean seat
    const bo = list.find((e) => e.seat === "Bo")!
    expect(bo.risk).toBe("low")
    expect(bo.reasons).toEqual([])
  })

  it("reads a lone bottom-percentile seat as high risk", () => {
    // ten seats at 90% under one seat at 0%: the weak seat's percentile is
    // 100 * (0 + 0.5) / 11 ≈ 4.5 — the bottom band alone (and the volume
    // line beside it) lands the seat in high
    const bottom: LedgerRow[] = []
    for (let i = 0; i < 10; i++) {
      for (let k = 0; k < 10; k++) bottom.push(row({ seat: `S${i}`, caseId: "c1", correct: k < 9 }))
    }
    bottom.push(row({ seat: "Weak", caseId: "c1", correct: false }))
    const activity: Record<string, { labsCompleted: number; casesSeen: number; quizzesPct: number }> = {}
    for (let i = 0; i < 10; i++) activity[`S${i}`] = { labsCompleted: 2, casesSeen: 5, quizzesPct: 70 }
    activity["Weak"] = { labsCompleted: 2, casesSeen: 5, quizzesPct: 70 }
    const list = AtRiskList(bottom, activity)
    const weak = list[0]!
    expect(weak.seat).toBe("Weak")
    expect(weak.risk).toBe("high")
    expect(weak.reasons).toContain("lowAccuracyPercentile")
    // every healthy seat stays low
    expect(list.filter((e) => e.risk === "low").length).toBe(10)
  })

  it("carries the seat's display name through and falls back to the seat", () => {
    const list = AtRiskList(rows, {
      Ada: { name: "Ada Lovelace", labsCompleted: 5, quizzesPct: 90 },
      Bo: { labsCompleted: 3, quizzesPct: 70 },
      Cy: { labsCompleted: 1, quizzesPct: 40 },
      Dee: { name: "Dee Nomym", labsCompleted: 0, quizzesPct: 20 },
    })
    expect(list.find((e) => e.seat === "Ada")!.name).toBe("Ada Lovelace")
    expect(list.find((e) => e.seat === "Bo")!.name).toBe("Bo")
    expect(list.find((e) => e.seat === "Dee")!.name).toBe("Dee Nomym")
  })

  it("folds the hello/self-report wire shape — SeatActivity rides every hello", () => {
    // the follower's SeatActivity (CLASS-ACTIVITY, classroomTransport.ts) is
    // the exact record the presenter's dashboard receives per seat — it must
    // flow into AtRiskList without any adapter
    const hello: Record<string, SeatActivity> = {
      Ada: { labsCompleted: 5, casesSeen: 9, quizzesPct: 90, name: "Ada" },
      Bo: { labsCompleted: 3, casesSeen: 8, quizzesPct: 70, name: "Bo" },
      Cy: { labsCompleted: 1, casesSeen: 4, quizzesPct: 40, name: "Cy" },
      Dee: { labsCompleted: 0, casesSeen: 2, quizzesPct: 20, name: "Dee" },
    }
    const list = AtRiskList(rows, hello)
    expect(list[0]!.seat).toBe("Dee")
    expect(list[0]!.risk).toBe("high")
    expect(list.find((e) => e.seat === "Ada")!.risk).toBe("low")
  })
})

describe("the shared percentile machinery (the documented rank formula)", () => {
  it("computes percentile = 100 * (L + 0.5*T) / N with ties sharing the average", () => {
    // Ada 100%, Bo and Cy tie at 50%: the tied pair shares 33⅓, Ada reads 83⅓
    const rows: LedgerRow[] = [
      row({ seat: "Ada", caseId: "c1", correct: true }),
      row({ seat: "Bo", caseId: "c1", correct: true }),
      row({ seat: "Bo", caseId: "c2", correct: false }),
      row({ seat: "Cy", caseId: "c1", correct: false }),
      row({ seat: "Cy", caseId: "c2", correct: true }),
    ]
    const scores = seatScores(rows)
    expect(scores[0]!.seat).toBe("Ada")
    expect(scores[0]!.percentile).toBeCloseTo((100 * (2 + 0.5)) / 3, 5)
    expect(scores[1]!.percentile).toBeCloseTo((100 * 0.5 * 2) / 3, 5)
    expect(scores[2]!.percentile).toBeCloseTo((100 * 0.5 * 2) / 3, 5)
    // the alphabetical tie-break orders the pair deterministically
    expect(scores[1]!.seat).toBe("Bo")
    expect(scores[2]!.seat).toBe("Cy")
  })

  it("aggregates the whole class honestly: seats, graded picks, accuracy", () => {
    expect(classSummary([])).toEqual({ seats: 0, answered: 0, accuracy: 0 })
    expect(classSummary([
      row({ seat: "Ada", caseId: "c1", correct: true }),
      row({ seat: "Ada", caseId: "c2", correct: false }),
      row({ seat: "Bo", caseId: "c1", correct: true }),
    ])).toEqual({ seats: 2, answered: 3, accuracy: 2 / 3 })
  })
})
