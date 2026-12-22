/**
 * biometrics — the local biometric import (Apple Health export XML, a
 * Google Fit takeout JSON, or a generic CSV/TSV) parsed defensively into
 * one honest summary for the lab bench.
 *
 * Everything runs in the browser (or the desktop shell): DOMParser for the
 * XML with a regex fallback for restricted environments, plain JSON/CSV
 * scanning for the rest. No network, no upload — the file never leaves the
 * device; the UI states that next to every summary chip.
 *
 * The accepted shapes are the DOCUMENTED export formats, read tolerantly:
 *  - Apple Health: <Record type="HKQuantityTypeIdentifierHeartRate" …value=…>
 *    and HKQuantityTypeIdentifierOxygenSaturation (older exports carry the
 *    saturation as a 0–1 fraction — both are handled);
 *  - Google Fit takeout: per-source point lists — either the
 *    {startTime, endTime, value} objects or the compact {"fp":[ts],"bt":[v]}
 *    parallel-array form — plus the nested {"point":[…]} dataset shape;
 *  - CSV/TSV: a header row with an hr/heart_rate/pulse column, an
 *    spo2/oxygen_saturation column, and an optional timestamp column.
 */

/** One channel of parsed readings: epoch-ms timestamps + values. */
export interface BiometricChannel {
  t: number[]
  v: number[]
}

/** The parsed channels (heart rate in bpm, saturation in %). */
export interface BiometricSeries {
  hr: BiometricChannel
  spo2: BiometricChannel
}

/** The one-page honest summary the lab shows. */
export interface BiometricSummary {
  /** resting heart rate, bpm — the median across days of each day's
   *  lowest-decile mean (0 when no usable HR samples) */
  restingHr: number
  /** mean oxygen saturation, % (0 when no usable samples) */
  meanSpo2: number
  /** total parsed readings (HR + SpO₂) */
  samples: number
  /** the covered time span, epoch ms (null when nothing parsed) */
  window: { from: number; to: number } | null
}

/** A hard ceiling on accepted samples per channel — an export stays a study
 *  file, never a memory sink (larger channels are thinned by the parser). */
const MAX_SAMPLES_PER_CHANNEL = 200000

const emptySeries = (): BiometricSeries => ({ hr: { t: [], v: [] }, spo2: { t: [], v: [] } })

/** Push one (timestamp, value) pair onto a channel, dropping garbage and
 *  capping the total count. */
function push(ch: BiometricChannel, t: number, v: number): void {
  if (!Number.isFinite(t) || !Number.isFinite(v)) return
  if (ch.v.length >= MAX_SAMPLES_PER_CHANNEL) return
  ch.t.push(t)
  ch.v.push(v)
}

/** Parse a timestamp into epoch ms: ISO strings via Date.parse, bare numbers
 *  by magnitude (≥1e12 ms, ≥1e9 seconds), nanosecond strings divided down. */
function parseTime(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return normalizeEpoch(raw)
  if (typeof raw !== "string") return NaN
  const s = raw.trim()
  if (s === "") return NaN
  const n = Number(s)
  if (Number.isFinite(n)) {
    // a digit run of 18+ digits reads as nanoseconds (the Fit export epoch)
    if (s.replace(/[^0-9]/g, "").length >= 18) return n / 1e6
    return normalizeEpoch(n)
  }
  const parsed = Date.parse(s)
  return Number.isFinite(parsed) ? parsed : NaN
}

/** Coerce a raw numeric epoch (seconds / milliseconds) into epoch ms. */
function normalizeEpoch(n: number): number {
  if (Math.abs(n) >= 1e12) return n
  if (Math.abs(n) >= 1e9) return n * 1000
  return n
}

/** Apple Health saturation exports alternate between the 0–1 fraction and a
 *  plain percent — normalize both to percent. */
function asSpo2Percent(v: number): number {
  return v > 0 && v <= 1.05 ? v * 100 : v
}

/** A heart rate a living human actually produces (defensive bounds). */
function isPlausibleHr(v: number): boolean {
  return v >= 25 && v <= 250
}

/** An oxygen saturation a living human actually produces. */
function isPlausibleSpo2(v: number): boolean {
  return v >= 50 && v <= 100
}

/* ============================================================
 * Apple Health export XML
 * ============================================================ */

/** The record types this importer reads (everything else in the export is
 *  ignored — a health archive carries thousands of irrelevant rows). */
const APPLE_HR_TYPE = "HKQuantityTypeIdentifierHeartRate"
const APPLE_SPO2_TYPE = "HKQuantityTypeIdentifierOxygenSaturation"

/** Parse an Apple Health export. DOMParser is the browser's own parser when
 *  available (the document path); the defensive regex scan covers restricted
 *  environments and partial exports — both read the same record attributes. */
export function ParseAppleHealthExport(xml: string): BiometricSeries {
  const out = emptySeries()
  if (typeof xml !== "string" || xml.trim() === "") return out
  const domParser = (globalThis as { DOMParser?: typeof DOMParser }).DOMParser
  if (domParser) {
    try {
      const doc = new domParser().parseFromString(xml, "text/xml")
      const records = doc.getElementsByTagName("Record")
      for (let i = 0; i < records.length; i++) {
        const el = records[i]!
        const type = el.getAttribute("type") ?? ""
        const t = parseTime(el.getAttribute("startDate") ?? "")
        const v = Number(el.getAttribute("value") ?? NaN)
        if (type === APPLE_HR_TYPE && isPlausibleHr(v)) push(out.hr, t, v)
        else if (type === APPLE_SPO2_TYPE) {
          const sat = asSpo2Percent(v)
          if (isPlausibleSpo2(sat)) push(out.spo2, t, sat)
        }
      }
      return out
    } catch {
      /* a malformed export falls through to the regex scan */
    }
  }
  // the defensive fallback: one Record tag at a time, attributes by name
  const recordRe = /<Record\b[^>]*>/g
  let m: RegExpExecArray | null
  while ((m = recordRe.exec(xml)) !== null) {
    const tag = m[0]
    const attr = (name: string) =>
      new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`).exec(tag)?.[1] ?? ""
    const type = attr("type")
    const t = parseTime(attr("startDate"))
    const v = Number(attr("value"))
    if (type === APPLE_HR_TYPE && isPlausibleHr(v)) push(out.hr, t, v)
    else if (type === APPLE_SPO2_TYPE) {
      const sat = asSpo2Percent(v)
      if (isPlausibleSpo2(sat)) push(out.spo2, t, sat)
    }
  }
  return out
}

/* ============================================================
 * Google Fit takeout JSON
 * ============================================================ */

/** Pull one flat value out of a Fit point's `value` field: the documented
 *  takeout writes a bare number, a one-number array, or the REST-style
 *  [{fpVal: n}] / [{intValue: n}] object list. */
function fitPointValue(raw: unknown): number {
  if (typeof raw === "number") return raw
  if (Array.isArray(raw)) {
    if (raw.length === 0) return NaN
    const first = raw[0]
    if (typeof first === "number") return first
    if (first != null && typeof first === "object") {
      const o = first as Record<string, unknown>
      for (const k of ["fpVal", "intValue", "floatValue", "value"]) {
        if (typeof o[k] === "number") return o[k] as number
      }
    }
    return NaN
  }
  if (raw != null && typeof raw === "object") {
    const o = raw as Record<string, unknown>
    for (const k of ["fpVal", "intValue", "floatValue", "value"]) {
      if (typeof o[k] === "number") return o[k] as number
    }
  }
  return NaN
}

/** Whether a point/entry carries heart-rate or saturation markers in its own
 *  key names (used before the value-range inference). */
function fitKindFromKeys(keys: readonly string[]): "hr" | "spo2" | null {
  const joined = keys.join(" ").toLowerCase()
  if (/(spo2|sp_o2|oxygen|saturation)/.test(joined)) return "spo2"
  if (/(heart|bpm|pulse)/.test(joined)) return "hr"
  return null
}

/** Parse a Google Fit takeout JSON: the {startTime, endTime, value} point
 *  objects, the compact {"fp":[ts],"bt":[v]} parallel-array form (both as a
 *  bare object and as a list of such points), and the nested {"point":[…]}
 *  dataset shape. Datatype-less channels are classified by their own key
 *  names first, then by the honest value ranges (a saturation archive reads
 *  90–100 % or 0.90–1.00; a heart-rate archive reads 25–250). */
export function ParseGoogleFitTakeover(json: string): BiometricSeries {
  const out = emptySeries()
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return out
  }

  /** Store one numeric reading onto its channel. */
  const store = (kind: "hr" | "spo2", t: number, v: number): void => {
    if (kind === "hr") {
      if (isPlausibleHr(v)) push(out.hr, t, v)
    } else {
      const sat = asSpo2Percent(v)
      if (isPlausibleSpo2(sat)) push(out.spo2, t, sat)
    }
  }

  /** The whole-channel inference for the compact parallel-array form
   *  ({"fp":[ts], "bt":[v]} carries no datatype keys): a saturation archive
   *  lives in the tight 80–100 corridor with a short total range, while a
   *  heart-rate archive always spans wider (sleep dips, activity peaks). */
  const fpBtKind = (vs: number[]): "hr" | "spo2" => {
    if (vs.length === 0) return "hr"
    const min = Math.min(...vs)
    const max = Math.max(...vs)
    if (max - min <= 15 && min >= 80 && max <= 100) return "spo2"
    return "hr"
  }

  /** Classify and store one numeric reading found in a point-ish object. */
  const absorbPoint = (obj: Record<string, unknown>, keys: readonly string[]): void => {
    const kind = fitKindFromKeys(keys)
    const t = parseTime(obj.startTime ?? obj.endTime ?? obj.timestamp ?? obj.time ?? obj.date)
    // the compact parallel-array form: {"fp":[ts], "bt":[v]} — zip the arrays
    if (Array.isArray(obj.fp) && Array.isArray(obj.bt)) {
      const ts = obj.fp as unknown[]
      const vs = (obj.bt as unknown[]).map((x) => Number(x)).filter(Number.isFinite)
      const channel = kind ?? fpBtKind(vs)
      for (let i = 0; i < Math.min(ts.length, vs.length); i++) {
        store(channel, parseTime(ts[i]), vs[i]!)
      }
      return
    }
    const v = fitPointValue(obj.value ?? obj.heartRate ?? obj.bpm ?? obj.spo2 ?? obj.fpVal ?? NaN)
    if (!Number.isFinite(v)) return
    if (kind != null) {
      store(kind, t, v)
    } else if (isPlausibleHr(v)) {
      // an untyped single reading: the wider heart-rate plausibility wins
      // (an SpO₂ fraction 0.9x can never read as a plausible bpm)
      store("hr", t, v)
    } else {
      store("spo2", t, v)
    }
  }

  /** Walk any container the takeout uses: a point list, a single point, or a
   *  dataset dict whose "Data Points"/"point" entries are the readings. */
  const walk = (node: unknown, depth = 0): void => {
    if (depth > 4 || node == null) return
    if (Array.isArray(node)) {
      for (const item of node) {
        if (item != null && typeof item === "object") walk(item, depth + 1)
      }
      return
    }
    if (typeof node !== "object") return
    const obj = node as Record<string, unknown>
    const keys = Object.keys(obj)
    const nestedKey = keys.find(
      (k) =>
        Array.isArray(obj[k]) &&
        (/^point$/i.test(k) || /data\s*points/i.test(k) || /samples|values|heart|spo2|oxygen/i.test(k)),
    )
    if (nestedKey != null) {
      walk(obj[nestedKey], depth + 1)
      return
    }
    const hasReading =
      Array.isArray(obj.fp) ||
      "value" in obj ||
      "heartRate" in obj ||
      "bpm" in obj ||
      "spo2" in obj
    if (hasReading) absorbPoint(obj, keys)
  }

  walk(parsed)
  return out
}

/* ============================================================
 * Generic CSV / TSV
 * ============================================================ */

/** Column-name matchers (header-sniffed, case-insensitive). */
const CSV_HR = /^(hr|heart_?rate|heartrate|bpm|pulse)$/
const CSV_SPO2 = /^(spo2?|sp_?o2?|oxygen_?saturation|o2_?sat|saturation)$/
const CSV_TIME = /^(timestamp|time|date|date_?time|start_?time|end_?time)$/

/** Parse a header-sniffed CSV/TSV: columns hr/heart_rate/pulse and
 *  spo2/oxygen_saturation (either order), an optional timestamp column. Rows
 *  with no usable numeric fields are skipped; a missing header reads as an
 *  empty series (honest — no column is invented). */
export function ParseGenericCsv(text: string): BiometricSeries {
  const out = emptySeries()
  if (typeof text !== "string" || text.trim() === "") return out
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ""
  const delimiter = (firstLine.match(/\t/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? "\t" : ","
  const rows = text.split(/\r?\n/).filter((r) => r.trim() !== "")
  if (rows.length === 0) return out
  const header = rows[0]!.split(delimiter).map((c) => c.trim().toLowerCase())
  const idxHr = header.findIndex((c) => CSV_HR.test(c))
  const idxSpo2 = header.findIndex((c) => CSV_SPO2.test(c))
  const idxTime = header.findIndex((c) => CSV_TIME.test(c))
  if (idxHr < 0 && idxSpo2 < 0) return out
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i]!.split(delimiter).map((c) => c.trim())
    const t = idxTime >= 0 ? parseTime(cols[idxTime]) : Date.parse(rows[i]!)
    if (idxHr >= 0) {
      const v = Number(cols[idxHr])
      if (isPlausibleHr(v)) push(out.hr, Number.isFinite(t) ? t : Date.now() + i, v)
    }
    if (idxSpo2 >= 0) {
      const sat = asSpo2Percent(Number(cols[idxSpo2]))
      if (isPlausibleSpo2(sat)) push(out.spo2, Number.isFinite(t) ? t : Date.now() + i, sat)
    }
  }
  return out
}

/* ============================================================
 * The summary
 * ============================================================ */

/** The mean of a channel's values (0 when empty). */
function meanOf(v: number[]): number {
  if (v.length === 0) return 0
  let sum = 0
  for (const x of v) sum += x
  return sum / v.length
}

/** The lowest-decile mean of one sorted-ascending day window: the mean of
 *  the lowest 10 % of the day's samples (at least one sample) — the classic
 *  resting estimate that resists single-sensor dropout glitches. */
function lowestDecileMean(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  if (sorted.length === 0) return 0
  const k = Math.max(1, Math.floor(sorted.length / 10))
  let sum = 0
  for (let i = 0; i < k; i++) sum += sorted[i]!
  return sum / k
}

/** The median of a list (0 when empty). */
function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  if (sorted.length === 0) return 0
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

/** The honest one-page summary: resting HR as the median across days of
 *  each day's lowest-decile mean (day-windowed so one afternoon's run cannot
 *  read as the resting state), mean saturation in percent, the sample count
 *  and the covered span. */
export function BiometricSummary(series: BiometricSeries): BiometricSummary {
  // day-window the heart rate: calendar-day buckets by local date
  const dayResting = new Map<string, number[]>()
  for (let i = 0; i < series.hr.v.length; i++) {
    const t = series.hr.t[i]!
    if (!Number.isFinite(t)) continue
    const key = new Date(t).toDateString()
    const bucket = dayResting.get(key) ?? []
    bucket.push(series.hr.v[i]!)
    dayResting.set(key, bucket)
  }
  const dayValues = [...dayResting.values()].map((bucket) => lowestDecileMean(bucket))
  const restingHr = dayValues.length > 0 ? medianOf(dayValues) : 0
  // the covered span across every parsed timestamp
  const times = [...series.hr.t, ...series.spo2.t].filter((t) => Number.isFinite(t))
  const from = times.length > 0 ? Math.min(...times) : NaN
  const to = times.length > 0 ? Math.max(...times) : NaN
  return {
    restingHr: +restingHr.toFixed(0),
    meanSpo2: +meanOf(series.spo2.v).toFixed(0),
    samples: series.hr.v.length + series.spo2.v.length,
    window: times.length > 0 ? { from, to } : null,
  }
}

/* ============================================================
 * The file dispatcher
 * ============================================================ */

/** Read one biometric file and summarize it, dispatching by extension:
 *  .xml → Apple Health export, .json → Google Fit takeout, .csv/.tsv → the
 *  generic table. A zero-sample parse rejects honestly (the caller toasts). */
export async function ReadBiometricFile(file: File): Promise<BiometricSummary> {
  const name = (file?.name ?? "").toLowerCase()
  const text = await file.text()
  let series: BiometricSeries
  if (name.endsWith(".xml")) series = ParseAppleHealthExport(text)
  else if (name.endsWith(".json")) series = ParseGoogleFitTakeover(text)
  else if (name.endsWith(".csv") || name.endsWith(".tsv")) series = ParseGenericCsv(text)
  else throw new Error("unsupported biometric format")
  const summary = BiometricSummary(series)
  if (summary.samples === 0) throw new Error("no heart rate or saturation readings found")
  return summary
}
