import { describe, expect, it } from "vitest"
import {
  BuildFhirBundle,
  ParseMeasurement,
  FHIR_OBSERVATION_CATEGORY_SYSTEM,
  type FhirTopic,
} from "@/lib/fhirExport"
import type { NoteEntry } from "@/stores/notebook"

/**
 * fhir-export.spec.ts — verifies the FHIR R4 lab export (EXPORT-FHIR): the
 * Bundle shape, the Observation coding system, the measurement-label
 * parser's edge cases (the exact formats the labs log) and the honest
 * empty-notebook behaviour.
 */

/** A notebook entry with a fixed clock. */
const note = (over: Partial<NoteEntry>): NoteEntry => ({
  id: over.id ?? "e1",
  at: over.at ?? Date.parse("2025-06-01T10:20:30Z"),
  kind: over.kind ?? "measurement",
  label: over.label ?? "Cardiac output = 5.04 L/min",
  detail: over.detail,
})

describe("ParseMeasurement — the label formats the labs actually log", () => {
  it("parses the instrument readout format (name = value unit)", () => {
    expect(ParseMeasurement("Cardiac output = 5.04 L/min")).toEqual({
      name: "Cardiac output",
      value: 5.04,
      unit: "L/min",
    })
  })

  it("parses the dash and colon separator styles", () => {
    expect(ParseMeasurement("Cardiac output — 5.04 L/min")).toEqual({
      name: "Cardiac output",
      value: 5.04,
      unit: "L/min",
    })
    expect(ParseMeasurement("MAP: 93 mmHg")).toEqual({ name: "MAP", value: 93, unit: "mmHg" })
  })

  it("takes the first parseable readout of a multi-readout line", () => {
    const parsed = ParseMeasurement("Cardiac output = 5.04 L/min · Stroke volume = 70 mL")
    expect(parsed).toEqual({ name: "Cardiac output", value: 5.04, unit: "L/min" })
  })

  it("parses negative values and unit-less readouts", () => {
    expect(ParseMeasurement("Water balance = -350 mL")).toEqual({
      name: "Water balance",
      value: -350,
      unit: "mL",
    })
    const bare = ParseMeasurement("Reynolds number = 2000")
    expect(bare?.value).toBe(2000)
    expect(bare?.unit).toBe("")
  })

  it("honestly refuses labels without a clean readout", () => {
    expect(ParseMeasurement("Caliper: A ↔ B")).toBeNull()
    expect(ParseMeasurement("Bench set")).toBeNull()
    expect(ParseMeasurement("")).toBeNull()
    expect(ParseMeasurement("Lab run complete")).toBeNull()
  })
})

describe("BuildFhirBundle — the FHIR R4 collection shape", () => {
  const TOPIC: FhirTopic = {
    topic: "cardiac-pump",
    title: "The cardiac pump",
    entries: [
      note({ id: "m1", kind: "measurement", label: "Cardiac output = 5.04 L/min", detail: "HR 70 bpm" }),
      note({ id: "m2", kind: "measurement", label: "Caliper: femur ↔ tibia", detail: "Nearest-point distance 12.3 mm" }),
      note({ id: "c1", kind: "complete", label: "Lab run complete" }),
      note({ id: "p1", kind: "prediction", label: "Exercise: HR 150 — right" }),
    ],
  }

  it("builds a collection Bundle with one entry per measurement + completion", () => {
    const bundle = BuildFhirBundle({ exportedAt: Date.parse("2025-06-02T00:00:00Z"), source: "anatolab" }, [TOPIC])
    expect(bundle.resourceType).toBe("Bundle")
    expect(bundle.type).toBe("collection")
    expect(bundle.timestamp).toBe("2025-06-02T00:00:00.000Z")
    expect(bundle.meta.source).toBe("anatolab")
    // the two measurements + one completion become resources; predictions stay notebook prose
    expect(bundle.entry).toHaveLength(3)
    expect(bundle.entry.map((e) => e.resource.resourceType)).toEqual([
      "Observation",
      "Observation",
      "DiagnosticReport",
    ])
  })

  it("codes every Observation against the HL7 laboratory category system", () => {
    const bundle = BuildFhirBundle({ exportedAt: 0, source: "anatolab" }, [TOPIC])
    const obs = bundle.entry.filter((e) => e.resource.resourceType === "Observation")
    expect(FHIR_OBSERVATION_CATEGORY_SYSTEM).toBe(
      "http://terminology.hl7.org/CodeSystem/observation-category",
    )
    for (const e of obs) {
      const resource = e.resource as Extract<(typeof obs)[number]["resource"], { resourceType: "Observation" }>
      expect(resource.category[0]!.coding[0]!.system).toBe(FHIR_OBSERVATION_CATEGORY_SYSTEM)
      expect(resource.category[0]!.coding[0]!.code).toBe("laboratory")
      expect(resource.status).toBe("final")
      expect(resource.subject.display).toBe("AnatoLab user")
    }
  })

  it("carries parsed readouts as valueQuantity and unparsed ones as valueString", () => {
    const bundle = BuildFhirBundle({ exportedAt: 0, source: "anatolab" }, [TOPIC])
    const [first, second] = bundle.entry.map((e) => e.resource) as Array<{
      valueQuantity?: unknown
      valueString?: string | undefined
    }>
    expect(first.valueQuantity).toEqual({ value: 5.04, unit: "L/min" })
    expect(first.valueString).toBeUndefined()
    // the caliper label has no clean readout — the detail rides as valueString
    expect(second.valueQuantity).toBeUndefined()
    expect(second.valueString).toBe("Nearest-point distance 12.3 mm")
  })

  it("turns each completed session into a DiagnosticReport with the topic title", () => {
    const bundle = BuildFhirBundle({ exportedAt: 0, source: "anatolab" }, [TOPIC])
    const report = bundle.entry[2]!.resource as {
      status: string
      code: { text: string }
      conclusion: string
      effectiveDateTime: string
    }
    expect(report.status).toBe("final")
    expect(report.code.text).toBe("The cardiac pump")
    expect(report.conclusion).toContain("The cardiac pump")
    expect(report.conclusion).toContain("4 notebook entries")
    expect(report.effectiveDateTime).toBe(new Date(Date.parse("2025-06-01T10:20:30Z")).toISOString())
  })

  it("uses the explicit patient name when one rides along", () => {
    const bundle = BuildFhirBundle(
      { patientName: "A. Student", exportedAt: 0, source: "anatolab" },
      [TOPIC],
    )
    const obs = bundle.entry[0]!.resource as { subject: { display: string } }
    expect(obs.subject.display).toBe("A. Student")
  })

  it("answers an empty notebook with an honestly empty bundle", () => {
    const bundle = BuildFhirBundle({ exportedAt: 0, source: "anatolab" }, [
      { topic: "cardiac-pump", title: "The cardiac pump", entries: [] },
    ])
    expect(bundle.resourceType).toBe("Bundle")
    expect(bundle.entry).toEqual([])
  })

  it("is deterministic — the same input yields the same bundle", () => {
    const meta = { exportedAt: 1000, source: "anatolab" } as const
    expect(BuildFhirBundle(meta, [TOPIC])).toEqual(BuildFhirBundle(meta, [TOPIC]))
  })
})
