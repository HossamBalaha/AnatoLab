/**
 * fhirExport.ts — FHIR R4 export of the physiology lab records (EXPORT-FHIR).
 *
 * Lab notebooks are a clinical-adjacent data shape, so the take-home export
 * speaks the health-data lingua franca: every logged reading becomes a FHIR
 * R4 Observation (laboratory category, parsed value + unit when the label
 * carries one, the raw detail otherwise) and every completed lab session
 * becomes a DiagnosticReport, all wrapped in one collection Bundle with a
 * stable per-entry identity. Parsing stays honest — labels are matched
 * against the exact formats the labs log ("Cardiac output = 5.04 L/min",
 * "Caliper: A ↔ B", multi-readout lines joined with "·"), and anything
 * without a clean number+unit falls back to valueString, never a guessed
 * quantity. Pure builders — the download helpers feed them.
 */

import type { NoteEntry } from "@/stores/notebook"
import { useNotebookStore } from "@/stores/notebook"
import { loadPhysio } from "@/content/loader"
import { downloadTextFile } from "@/lib/srsExport"

/** The bundle's provenance block. */
export interface FhirMeta {
  patientName?: string
  /** epoch ms of the export moment */
  exportedAt: number
  source: "anatolab"
}

/** One notebook topic handed to the builder (title resolved by the caller). */
export interface FhirTopic {
  topic: string
  title: string
  entries: NoteEntry[]
}

/** A measurement pulled out of a notebook label. */
export interface ParsedMeasurement {
  name: string
  value: number
  unit: string
}

// ——— the emitted FHIR R4 subset (only what this export writes) ——————————

export interface FhirObservation {
  resourceType: "Observation"
  id: string
  status: "final"
  category: { coding: { system: string; code: string }[] }[]
  code: { text: string }
  subject: { display: string }
  effectiveDateTime: string
  valueQuantity?: { value: number; unit?: string }
  valueString?: string
}

export interface FhirDiagnosticReport {
  resourceType: "DiagnosticReport"
  id: string
  status: "final"
  code: { text: string }
  subject: { display: string }
  effectiveDateTime: string
  conclusion: string
}

export type FhirResource = FhirObservation | FhirDiagnosticReport

export interface FhirBundle {
  resourceType: "Bundle"
  type: "collection"
  timestamp: string
  meta: { source: string }
  entry: { fullUrl: string; resource: FhirResource }[]
}

/** The HL7 observation-category system every Observation codes against. */
export const FHIR_OBSERVATION_CATEGORY_SYSTEM =
  "http://terminology.hl7.org/CodeSystem/observation-category"

/** Split a readout label on any separator the labs use. */
const SEPARATOR_SPLIT = /\s*[·|]\s*/

/** One "name = value unit" readout, e.g. "Cardiac output = 5.04 L/min". */
const READOUT = /^(.+?)\s*[=:—–-]\s*(-?\d+(?:\.\d+)?)\s*(.*)$/

/** Parse a measurement label into its parts, or null when no readout rides
 *  in it. Multi-readout lines ("A = 1 L/min · B = 2 mL") answer with the
 *  first parseable readout; separator-less labels (caliper picks, bench
 *  sets) honestly refuse instead of guessing a quantity. */
export function ParseMeasurement(label: string): ParsedMeasurement | null {
  const segments = label.split(SEPARATOR_SPLIT)
  for (const segment of segments) {
    const m = READOUT.exec(segment.trim())
    if (m == null) continue
    const name = m[1]!.trim()
    const value = Number(m[2]!)
    const unit = m[3]!.trim()
    if (name.length === 0 || !Number.isFinite(value)) continue
    return { name, value, unit }
  }
  return null
}

/** The subject display line — an explicit patient name or the honest default. */
function subjectOf(meta: FhirMeta): { display: string } {
  return { display: meta.patientName?.trim() || "AnatoLab user" }
}

/** Build the FHIR R4 collection Bundle from the notebook topics: each
 *  'measurement' entry becomes an Observation, each 'complete' entry a
 *  DiagnosticReport. Deterministic — the same input always yields the
 *  same bundle (stable ids in entry order). */
export function BuildFhirBundle(meta: FhirMeta, topics: FhirTopic[]): FhirBundle {
  const subject = subjectOf(meta)
  const entry: FhirBundle["entry"] = []
  for (const topic of topics) {
    for (const e of topic.entries) {
      if (e.kind === "measurement") {
        const parsed = ParseMeasurement(e.label)
        const observation: FhirObservation = {
          resourceType: "Observation",
          id: `anatolab-${topic.topic}-obs-${e.id}`,
          status: "final",
          category: [
            { coding: [{ system: FHIR_OBSERVATION_CATEGORY_SYSTEM, code: "laboratory" }] },
          ],
          code: { text: e.label },
          subject,
          effectiveDateTime: new Date(e.at).toISOString(),
        }
        if (parsed != null) {
          observation.valueQuantity =
            parsed.unit.length > 0 ? { value: parsed.value, unit: parsed.unit } : { value: parsed.value }
        } else {
          observation.valueString = e.detail ?? e.label
        }
        entry.push({ fullUrl: `urn:anatolab:observation:${topic.topic}:${e.id}`, resource: observation })
      } else if (e.kind === "complete") {
        const conclusion = `${topic.title} — lab session complete (${topic.entries.length} notebook entries)`
        entry.push({
          fullUrl: `urn:anatolab:report:${topic.topic}:${e.id}`,
          resource: {
            resourceType: "DiagnosticReport",
            id: `anatolab-${topic.topic}-report-${e.id}`,
            status: "final",
            code: { text: topic.title },
            subject,
            effectiveDateTime: new Date(e.at).toISOString(),
            conclusion,
          },
        })
      }
    }
  }
  return {
    resourceType: "Bundle",
    type: "collection",
    timestamp: new Date(meta.exportedAt).toISOString(),
    meta: { source: meta.source },
    entry,
  }
}

// ——— the download helpers (browser callers; file content is English like
//  the rest of the app's exported reports) ————————————————————————————

/** Dated bundle filename — AnatoLab-FHIR-2025-01-31.json. */
function fhirFilename(): string {
  return `AnatoLab-FHIR-${new Date().toISOString().slice(0, 10)}.json`
}

/** Export one lab notebook as a FHIR bundle. Returns the resource count. */
export function exportNotebookFhir(topic: string, title: string, entries: NoteEntry[]): number {
  const bundle = BuildFhirBundle(
    { exportedAt: Date.now(), source: "anatolab" },
    [{ topic, title, entries }],
  )
  downloadTextFile(fhirFilename(), JSON.stringify(bundle, null, 2), "application/json;charset=utf-8")
  return bundle.entry.length
}

/** Collect EVERY lab notebook into one FHIR bundle (the builder the
 *  download helper and the push share — no side effects). */
export async function BuildAllLabDataFhirBundle(): Promise<FhirBundle> {
  const books = useNotebookStore.getState().books
  const topics: FhirTopic[] = []
  for (const [topic, entries] of Object.entries(books)) {
    const file = await loadPhysio(topic).catch(() => null)
    topics.push({ topic, title: file?.title?.en ?? topic, entries })
  }
  return BuildFhirBundle({ exportedAt: Date.now(), source: "anatolab" }, topics)
}

/** Export EVERY lab notebook as one FHIR bundle. Titles resolve through
 *  the content loader; a topic whose file cannot be fetched keeps its id
 *  as the honest title. Returns the resource count. */
export async function exportAllLabDataFhir(): Promise<number> {
  const bundle = await BuildAllLabDataFhirBundle()
  downloadTextFile(fhirFilename(), JSON.stringify(bundle, null, 2), "application/json;charset=utf-8")
  return bundle.entry.length
}

// ——— the user-authorized FHIR push (EXPORT-FHIR-PUSH) ————————————————

/** A configured FHIR R4 server target — where the bundle may be pushed.
 *  The token stays on this device only (the settings note says so). */
export interface FhirTarget {
  /** the server's FHIR base URL, e.g. https://fhir.example.org/baseR4. */
  baseUrl: string
  /** an optional bearer token for the push. */
  token?: string
}

/** The localStorage key the target persists under. */
export const FHIR_TARGET_KEY = "al-fhir-target"

/** Load the saved FHIR target (null when none was saved or it is blank). */
export function LoadFhirTarget(): FhirTarget | null {
  try {
    const raw = localStorage.getItem(FHIR_TARGET_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<FhirTarget>
    if (typeof parsed.baseUrl !== "string" || parsed.baseUrl.trim().length === 0) return null
    return { baseUrl: parsed.baseUrl, token: typeof parsed.token === "string" ? parsed.token : undefined }
  } catch {
    return null
  }
}

/** Persist the FHIR target (best-effort — private mode keeps the session copy). */
export function SaveFhirTarget(target: FhirTarget): void {
  try {
    localStorage.setItem(FHIR_TARGET_KEY, JSON.stringify(target))
  } catch {
    /* private mode / quota — the fields stay for this session */
  }
}

/** What one push attempt answers — honest about every failure mode. */
export interface FhirPushResult {
  ok: boolean
  /** the HTTP status, or 0 when the server was never reached. */
  status: number
  message: string
}

/** The push timeout — a slow health-data server must not hang the tab. */
const FHIR_PUSH_TIMEOUT_MS = 10_000

/**
 * Push a FHIR bundle to the user's own configured server: POST to the
 * base URL with Accept/Content-Type application/fhir+json and a Bearer
 * token when one is configured, over a 10-second abortable request. The
 * error mapping is honest — a network failure, a timeout and a non-2xx
 * answer each get their own plain message, and a non-2xx body is only
 * mined for an OperationOutcome's own text (never echoed raw).
 */
export async function PushFhirBundle(bundle: FhirBundle, target: FhirTarget): Promise<FhirPushResult> {
  const base = target.baseUrl.trim().replace(/\/+$/, "")
  if (base.length === 0) return { ok: false, status: 0, message: "no FHIR server URL is configured" }
  const headers: Record<string, string> = { accept: "application/fhir+json", "content-type": "application/fhir+json" }
  if (target.token && target.token.length > 0) headers.authorization = `Bearer ${target.token}`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), FHIR_PUSH_TIMEOUT_MS)
  try {
    const res = await fetch(base, {
      method: "POST",
      headers,
      body: JSON.stringify(bundle),
      signal: ctrl.signal,
    })
    if (res.ok) {
      return { ok: true, status: res.status, message: `the server accepted the bundle (${bundle.entry.length} resources)` }
    }
    // a non-2xx answer: read only the OperationOutcome's own text when the
    // server sent one — no raw body echo, no internals
    const message = await res
      .json()
      .then((body: unknown) => {
        const outcome = body as { resourceType?: string; issue?: { diagnostics?: string; details?: { text?: string } }[] }
        if (outcome?.resourceType !== "OperationOutcome") return `the server refused the bundle (HTTP ${res.status})`
        const first = outcome.issue?.[0]
        return first?.diagnostics ?? first?.details?.text ?? `the server refused the bundle (HTTP ${res.status})`
      })
      .catch(() => `the server refused the bundle (HTTP ${res.status})`)
    return { ok: false, status: res.status, message }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, status: 0, message: "the push timed out after 10 s — the server did not answer" }
    }
    return { ok: false, status: 0, message: "the server could not be reached — check the URL, the network and CORS" }
  } finally {
    clearTimeout(timer)
  }
}
