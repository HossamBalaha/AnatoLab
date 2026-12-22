/**
 * labs-biometrics.spec.ts — HISTO-BIO: the local biometric import against
 * small in-test fixtures — an Apple Health export XML (2 heart-rate records +
 * 1 oxygen-saturation record), a Google Fit takeout JSON in the documented
 * shapes, and generic CSVs — plus the summary's lowest-decile resting HR, the
 * fraction normalization, the plausibility clamps, the rounding and the
 * wrong-extension / broken-input error paths.
 * Run: npx vitest run tests/labs-biometrics.spec.ts
 */
import { describe, expect, it } from "vitest"
import {
  BiometricSummary,
  ParseAppleHealthExport,
  ParseGenericCsv,
  ParseGoogleFitTakeover,
  ReadBiometricFile,
  type BiometricSeries,
} from "@/lib/biometrics"

/** The empty series the parsers hand back when nothing usable parsed. */
const emptySeries = (): BiometricSeries => ({
  hr: { t: [], v: [] },
  spo2: { t: [], v: [] },
})

/** An Apple Health export: two HR records, one saturation record (the 0–1
 *  fraction the older exports carry), and one irrelevant step-count row. */
const appleXml = (): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData SYSTEM "HealthData.dtd">
<HealthData locale="en_US">
  <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Watch" unit="count/min" startDate="2024-05-01T12:00:00Z" endDate="2024-05-01T12:01:00Z" value="55.4"/>
  <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Watch" unit="count/min" startDate="2024-05-01T12:01:00Z" endDate="2024-05-01T12:02:00Z" value="75"/>
  <Record type="HKQuantityTypeIdentifierOxygenSaturation" sourceName="Watch" unit="%" startDate="2024-05-01T12:30:00Z" endDate="2024-05-01T12:31:00Z" value="0.974"/>
  <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Watch" unit="count" startDate="2024-05-01T13:00:00Z" endDate="2024-05-01T14:00:00Z" value="1200"/>
</HealthData>`

/** A Google Fit takeout exercising all three documented shapes: the
 *  {startTime, endTime, value} point list, the compact {"fp","bt"} parallel
 *  arrays, and the nested {"point": […]} dataset. */
const googleFitJson = (): string =>
  JSON.stringify([
    { startTime: "2024-05-01T12:00:00Z", endTime: "2024-05-01T12:01:00Z", value: [{ fpVal: 58 }] },
    { startTime: "2024-05-01T12:10:00Z", endTime: "2024-05-01T12:11:00Z", value: [{ fpVal: 66 }] },
    { startTime: "2024-05-01T12:20:00Z", spo2: 0.95 },
    { fp: [1714500000000, 1714500060000], bt: [61, 64] },
    {
      point: [
        { startTime: "2024-05-02T12:00:00Z", heartRate: 72 },
        { startTime: "2024-05-02T12:05:00Z", spo2: 96 },
      ],
    },
  ])

/* ——— the Apple Health export ——————————————————————————— */

describe("ParseAppleHealthExport", () => {
  it("reads the two heart-rate records and the one saturation record, ignoring the rest", () => {
    const series = ParseAppleHealthExport(appleXml())
    expect(series.hr.v).toEqual([55.4, 75])
    expect(series.hr.t).toEqual([
      Date.parse("2024-05-01T12:00:00Z"),
      Date.parse("2024-05-01T12:01:00Z"),
    ])
    // the older exports carry the saturation as a 0–1 fraction — normalized to %
    expect(series.spo2.v).toHaveLength(1)
    expect(series.spo2.v[0]).toBeCloseTo(97.4, 6)
    expect(series.spo2.t).toEqual([Date.parse("2024-05-01T12:30:00Z")])
  })

  it("drops implausible values a living human cannot produce", () => {
    const xml = `<HealthData>
  <Record type="HKQuantityTypeIdentifierHeartRate" startDate="2024-05-01T12:00:00Z" value="300"/>
  <Record type="HKQuantityTypeIdentifierHeartRate" startDate="2024-05-01T12:01:00Z" value="25"/>
  <Record type="HKQuantityTypeIdentifierOxygenSaturation" startDate="2024-05-01T12:02:00Z" value="101"/>
  <Record type="HKQuantityTypeIdentifierOxygenSaturation" startDate="2024-05-01T12:03:00Z" value="0.4"/>
</HealthData>`
    const series = ParseAppleHealthExport(xml)
    // 25 bpm is the documented lower plausibility bound — kept; 300 dropped
    expect(series.hr.v).toEqual([25])
    // both 101 % and the 0.4 fraction (40 %) sit outside the 50–100 corridor
    expect(series.spo2.v).toEqual([])
  })

  it("answers an empty series for empty or non-record input", () => {
    expect(ParseAppleHealthExport("")).toEqual(emptySeries())
    expect(ParseAppleHealthExport("<HealthData></HealthData>")).toEqual(emptySeries())
  })
})

/* ——— the Google Fit takeout ——————————————————————————— */

describe("ParseGoogleFitTakeover", () => {
  it("absorbs all three documented takeout shapes into the two channels", () => {
    const series = ParseGoogleFitTakeover(googleFitJson())
    // the {startTime, endTime, value} HR points + the compact parallel-array
    // HR pair + the nested dataset's heartRate row
    expect(series.hr.v).toEqual([58, 66, 61, 64, 72])
    // the spo2-keyed row and the nested dataset's spo2 row (both in %)
    expect(series.spo2.v).toEqual([95, 96])
    // the compact fp epoch timestamps parse as milliseconds
    expect(series.hr.t).toContain(1714500000000)
    expect(series.hr.t).toContain(1714500060000)
  })

  it("answers an empty series for broken JSON", () => {
    expect(ParseGoogleFitTakeover("not json {{{")).toEqual(emptySeries())
  })
})

/* ——— the generic CSV ————————————————————————————————— */

describe("ParseGenericCsv", () => {
  it("sniffs the hr/spo2 header and reads every row with its timestamps", () => {
    const csv = [
      "hr,spo2,timestamp",
      "52,97,2024-05-01T12:00:00Z",
      "58,96.6,2024-05-01T12:10:00Z",
      "88,98,2024-05-01T12:20:00Z",
      "",
    ].join("\n")
    const series = ParseGenericCsv(csv)
    expect(series.hr.v).toEqual([52, 58, 88])
    expect(series.spo2.v).toEqual([97, 96.6, 98])
    expect(series.hr.t).toEqual([
      Date.parse("2024-05-01T12:00:00Z"),
      Date.parse("2024-05-01T12:10:00Z"),
      Date.parse("2024-05-01T12:20:00Z"),
    ])
  })

  it("invents fallback timestamps when no timestamp column exists", () => {
    const series = ParseGenericCsv("hr,spo2\n60,97\n90,95\n70,96\n80,98\n")
    expect(series.hr.v).toEqual([60, 90, 70, 80])
    expect(series.hr.t.length).toBe(4)
    for (let i = 1; i < series.hr.t.length; i++) {
      expect(series.hr.t[i]).toBeGreaterThan(series.hr.t[i - 1]!)
    }
  })

  it("answers an empty series when no hr/spo2 column is sniffed", () => {
    expect(ParseGenericCsv("a,b\n1,2\n")).toEqual(emptySeries())
  })
})

/* ——— the summary ———————————————————————————————————— */

describe("BiometricSummary", () => {
  it("resting HR is the day's lowest-decile mean; the readouts round to whole numbers", () => {
    const series = ParseAppleHealthExport(appleXml())
    const summary = BiometricSummary(series)
    // one day, two samples: the lowest decile is the single lowest value 55.4
    expect(summary.restingHr).toBe(55)
    // the mean saturation 97.4 % rounds to 97
    expect(summary.meanSpo2).toBe(97)
    expect(summary.samples).toBe(3)
    expect(summary.window).toEqual({
      from: Date.parse("2024-05-01T12:00:00Z"),
      to: Date.parse("2024-05-01T12:30:00Z"),
    })
  })

  it("mediates the lowest-decile means across DAYS, not across the whole export", () => {
    const csv = [
      "hr,spo2,timestamp",
      "60,97,2024-05-01T12:00:00Z",
      "90,95,2024-05-01T12:30:00Z",
      "70,96,2024-05-02T12:00:00Z",
      "80,98,2024-05-02T12:30:00Z",
      "",
    ].join("\n")
    const summary = BiometricSummary(ParseGenericCsv(csv))
    // day one rests at 60, day two at 70 — the median across the two days is 65
    expect(summary.restingHr).toBe(65)
    expect(summary.samples).toBe(8)
  })

  it("answers honest zeros and a null window for an empty series", () => {
    expect(BiometricSummary(emptySeries())).toEqual({
      restingHr: 0,
      meanSpo2: 0,
      samples: 0,
      window: null,
    })
  })
})

/* ——— the file dispatcher ————————————————————————————— */

describe("ReadBiometricFile", () => {
  it("parses + summarizes the Apple Health export end to end", async () => {
    const summary = await ReadBiometricFile(new File([appleXml()], "export.xml"))
    expect(summary.samples).toBe(3)
    expect(summary.restingHr).toBe(55)
    expect(summary.meanSpo2).toBe(97)
  })

  it("parses + summarizes the Google Fit takeout end to end", async () => {
    const summary = await ReadBiometricFile(new File([googleFitJson()], "takeout.json"))
    expect(summary.samples).toBe(7)
    expect(summary.meanSpo2).toBe(96)
  })

  it("parses + summarizes the generic CSV end to end", async () => {
    const csv = "hr,spo2,timestamp\n52,97,2024-05-01T12:00:00Z\n58,96,2024-05-01T12:10:00Z\n88,98,2024-05-01T12:20:00Z\n"
    const summary = await ReadBiometricFile(new File([csv], "daily.csv"))
    expect(summary.samples).toBe(6)
    expect(summary.restingHr).toBe(52)
  })

  it("rejects an unsupported extension", async () => {
    await expect(ReadBiometricFile(new File(["hello"], "notes.txt"))).rejects.toThrow(
      "unsupported biometric format",
    )
  })

  it("rejects broken input that parses to zero samples (every format)", async () => {
    await expect(ReadBiometricFile(new File(["not json {{{"], "takeout.json"))).rejects.toThrow(
      "no heart rate or saturation readings found",
    )
    await expect(
      ReadBiometricFile(new File(["<HealthData></HealthData>"], "empty.xml")),
    ).rejects.toThrow("no heart rate or saturation readings found")
    await expect(ReadBiometricFile(new File(["a,b\n1,2\n"], "table.csv"))).rejects.toThrow(
      "no heart rate or saturation readings found",
    )
  })
})
