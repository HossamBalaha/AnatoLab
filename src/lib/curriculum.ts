/**
 * curriculum.ts — the AAMC-style curriculum import (CURR-01): instructors
 * map their program's competencies onto AnatoLab's content, and the app
 * reports per-competency coverage from the STUDENT'S OWN mastery and lab
 * history — one import, one honest coverage ledger.
 *
 * The accepted CSV is deliberately simple and header-flexible:
 *   code, competency, system, items
 * · `code` (or id) — the competency's own identifier ("1.1.2", "BIO-10");
 * · `competency` (or objective/text) — the human sentence;
 * · `system` (optional) — one of the app's 11 system ids (or "all");
 * · `items` (or structures/labs/topics) — structure ids and lab topics,
 *   semicolon-separated; a single `*` maps the WHOLE system.
 * A JSON array of { code, competency, system, items } objects imports too.
 * Everything persists locally (al-curriculum) — nothing is uploaded.
 */

import { SYSTEMS } from "@/lib/utils"

/** One imported curriculum mapping row. */
export interface CurriculumItem {
  code: string
  competency: string
  /** the mapped system id (null when the row is program-wide) */
  system: string | null
  /** structure ids / lab topics; ["*"] = the whole system's structures */
  items: string[]
}

const CURR_KEY = "al-curriculum"

/** Is this one of the app's system ids? */
export function isSystemName(value: string): boolean {
  return (SYSTEMS as readonly string[]).includes(value.trim().toLowerCase())
}

/** Split ONE CSV line — quotes wrap commas, doubled quotes escape. */
function splitCsvLine(line: string): string[] {
  const cells: string[] = []
  let cur = ""
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(cur)
      cur = ""
    } else {
      cur += ch
    }
  }
  cells.push(cur)
  return cells
}

/** Parse a curriculum CSV (header detected case-insensitively). */
export function parseCurriculumCsv(text: string): CurriculumItem[] {
  const rows = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => splitCsvLine(line))
  if (rows.length === 0) return []
  const header = rows[0]!.map((c) => c.toLowerCase())
  const codeIdx = header.findIndex((c) => /^(code|id|competency.?id)$/i.test(c))
  const compIdx = header.findIndex((c) => /competenc|objective|outcome|text|statement/i.test(c))
  const sysIdx = header.findIndex((c) => /^system$|discipline|course/i.test(c))
  const itemsIdx = header.findIndex((c) => /item|structure|lab|topic|content/i.test(c))
  // headerless files assume the canonical order code, competency, system, items
  const hasHeader = codeIdx >= 0 || compIdx >= 0 || itemsIdx >= 0
  const data = hasHeader ? rows.slice(1) : rows
  const pick = (cells: string[], idx: number): string => (idx >= 0 ? (cells[idx] ?? "").trim() : "")
  const out: CurriculumItem[] = []
  const seen = new Set<string>()
  for (const cells of data) {
    const code = pick(cells, hasHeader ? codeIdx : 0) || `C${out.length + 1}`
    const competency = pick(cells, hasHeader ? compIdx : 1)
    if (competency.length === 0) continue
    const systemRaw = pick(cells, hasHeader ? sysIdx : 2).toLowerCase()
    const system = systemRaw.length === 0 || systemRaw === "all" ? null : systemRaw
    const itemsRaw = pick(cells, hasHeader ? itemsIdx : 3)
    const items = itemsRaw
      .split(/[;|]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
    if (system != null && !isSystemName(system)) continue
    // dedupe on the code — one row per competency
    if (seen.has(code)) continue
    seen.add(code)
    out.push({ code, competency, system, items: items.length > 0 ? items : ["*"] })
  }
  return out
}

/** Parse a curriculum JSON array. */
export function parseCurriculumJson(text: string): CurriculumItem[] {
  const parsed = JSON.parse(text) as unknown
  if (!Array.isArray(parsed)) return []
  const out: CurriculumItem[] = []
  for (const raw of parsed) {
    if (raw == null || typeof raw !== "object") continue
    const o = raw as Record<string, unknown>
    const code = typeof o.code === "string" ? o.code.trim() : typeof o.id === "string" ? o.id.trim() : ""
    const competency = typeof o.competency === "string" ? o.competency.trim() : typeof o.objective === "string" ? o.objective.trim() : ""
    if (competency.length === 0) continue
    const systemRaw = typeof o.system === "string" ? o.system.trim().toLowerCase() : ""
    const system = systemRaw.length === 0 || systemRaw === "all" ? null : isSystemName(systemRaw) ? systemRaw : null
    const items = Array.isArray(o.items)
      ? (o.items as unknown[]).filter((i): i is string => typeof i === "string" && i.trim().length > 0).map((i) => i.trim())
      : typeof o.items === "string"
        ? o.items.split(/[;|]/).map((s) => s.trim()).filter((s) => s.length > 0)
        : []
    out.push({ code: code.length > 0 ? code : `C${out.length + 1}`, competency, system, items: items.length > 0 ? items : ["*"] })
  }
  return out
}

/** Parse either format (by sniffing the leading character). */
export function parseCurriculum(text: string): CurriculumItem[] {
  const trimmed = text.trim()
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    return parseCurriculumJson(trimmed)
  }
  return parseCurriculumCsv(trimmed)
}

/** The saved curriculum (empty when never imported). */
export function loadCurriculum(): CurriculumItem[] {
  try {
    const raw = localStorage.getItem(CURR_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as CurriculumItem[]
    return Array.isArray(parsed)
      ? parsed.filter((r) => r && typeof r.competency === "string" && r.competency.length > 0)
      : []
  } catch {
    return []
  }
}

/** Persist the curriculum (best-effort — private mode keeps the session). */
export function saveCurriculum(items: CurriculumItem[]): void {
  try {
    localStorage.setItem(CURR_KEY, JSON.stringify(items))
  } catch {
    /* private mode */
  }
}

/** Drop the saved curriculum. */
export function clearCurriculum(): void {
  try {
    localStorage.removeItem(CURR_KEY)
  } catch {
    /* private mode */
  }
}

/** One curriculum row's resolved coverage. */
export interface CurriculumCoverage {
  item: CurriculumItem
  /** the resolved content ids (structures + labs) behind the row */
  resolved: { sid: string; kind: "structure" | "lab" }[]
  /** how many of the resolved items carry student progress */
  covered: number
  /** the resolved ids with progress (for the row's tooltip) */
  coveredIds: string[]
}

/** Resolve a curriculum row's items against the content index + lab index,
 *  then score each resolved item against the student's mastery / lab runs. */
export function coverageOf(
  item: CurriculumItem,
  searchRows: { sid: string; system: string }[],
  labTopics: string[],
  mastery: Record<string, unknown>,
  completedLabs: Record<string, unknown>,
): CurriculumCoverage {
  const resolved: { sid: string; kind: "structure" | "lab" }[] = []
  for (const raw of item.items) {
    if (raw === "*") {
      // the whole system's structures (or everything for program-wide rows)
      for (const row of searchRows) {
        if (item.system == null || row.system === item.system) {
          resolved.push({ sid: row.sid, kind: "structure" })
        }
      }
      continue
    }
    if (labTopics.includes(raw)) {
      resolved.push({ sid: raw, kind: "lab" })
      continue
    }
    if (searchRows.some((r) => r.sid === raw)) {
      resolved.push({ sid: raw, kind: "structure" })
    }
  }
  // score: a structure counts when the mastery store carries it; a lab
  // counts when the completed-labs store has run it
  const coveredIds: string[] = []
  for (const r of resolved) {
    const done = r.kind === "lab" ? completedLabs[r.sid] != null : mastery[r.sid] != null
    if (done) coveredIds.push(r.sid)
  }
  return { item, resolved, covered: coveredIds.length, coveredIds }
}

/** The coverage table as an instructor CSV. */
export function coverageToCsv(rows: CurriculumCoverage[]): string {
  const esc = (v: string | number) => {
    const s = String(v)
    return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = ["Code,Competency,System,MappedItems,ItemsWithProgress,CoveragePct"]
  for (const r of rows) {
    const pct = r.resolved.length > 0 ? Math.round((r.covered / r.resolved.length) * 100) : 0
    lines.push(
      [
        esc(r.item.code),
        esc(r.item.competency),
        esc(r.item.system ?? "all"),
        r.resolved.length,
        r.covered,
        pct,
      ].join(","),
    )
  }
  return lines.join("\n") + "\n"
}
