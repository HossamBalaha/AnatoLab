/**
 * classRoster.ts — the instructor roster import (ROSTER-01) and the
 * cross-tab grade ledger (LEDGER-01) behind the classroom live mode.
 *
 * Both live on this device (the classroom itself is same-browser
 * cross-tab over a BroadcastChannel — stated in the UI): the roster is the
 * instructor's own import, the ledger is appended by EVERY tab in the room
 * (each pick broadcasts a row) so the grade book stays identical whichever
 * tab exports it. Nothing is uploaded anywhere.
 */

// ——— the roster ——————————————————————————————————————————————————————

/** One student in the imported roster. */
export interface RosterEntry {
  id: string
  name: string
  email?: string
}

const ROSTER_KEY = 'al-class-roster'

/** Parse a roster CSV — flexible columns: a header row naming a
 *  name/student column (plus optional id/number and email/mail columns) is
 *  detected case-insensitively; a headerless file reads the FIRST column
 *  as the name. Quotes, CRLF and stray whitespace are handled; blank rows
 *  and duplicates collapse. */
export function parseRosterCsv(text: string): RosterEntry[] {
  const rows = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => splitCsvLine(line))
  if (rows.length === 0) return []
  const header = rows[0]!.map((cell) => cell.toLowerCase())
  const nameIdx = header.findIndex((c) => /name|student|learner/i.test(c))
  const idIdx = header.findIndex((c) => /^(id|no|number|matric|sid)$/i.test(c))
  const emailIdx = header.findIndex((c) => /mail/i.test(c))
  // a header row exists when any known column name matched; otherwise the
  // file is headerless and the first column is the name
  const hasHeader = nameIdx >= 0 || idIdx >= 0 || emailIdx >= 0
  const data = hasHeader ? rows.slice(1) : rows
  const nameCol = hasHeader ? (nameIdx >= 0 ? nameIdx : 0) : 0
  const idCol = hasHeader && idIdx >= 0 ? idIdx : -1
  const emailCol = hasHeader && emailIdx >= 0 ? emailIdx : -1
  const out: RosterEntry[] = []
  const seen = new Set<string>()
  for (let i = 0; i < data.length; i++) {
    const cells = data[i]!
    const name = (cells[nameCol] ?? '').trim()
    if (name.length === 0) continue
    const email = emailCol >= 0 ? (cells[emailCol] ?? '').trim() : undefined
    const id = idCol >= 0 ? (cells[idCol] ?? '').trim() : String(i + 1)
    // dedupe on the name — a roster import never duplicates a student
    if (seen.has(name)) continue
    seen.add(name)
    out.push({ id: id.length > 0 ? id : String(i + 1), name, email: email && email.length > 0 ? email : undefined })
  }
  return out
}

/** Split ONE CSV line — quotes wrap commas, doubled quotes escape. */
function splitCsvLine(line: string): string[] {
  const cells: string[] = []
  let cur = ''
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
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  cells.push(cur)
  return cells
}

/** The saved roster (empty when never imported). */
export function loadRoster(): RosterEntry[] {
  try {
    const raw = localStorage.getItem(ROSTER_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as RosterEntry[]
    return Array.isArray(parsed) ? parsed.filter((r) => r && typeof r.name === 'string' && r.name.length > 0) : []
  } catch {
    return []
  }
}

/** Persist the roster (best-effort — private mode keeps the session copy). */
export function saveRoster(entries: RosterEntry[]): void {
  try {
    localStorage.setItem(ROSTER_KEY, JSON.stringify(entries))
  } catch {
    /* private mode */
  }
}

/** Drop the saved roster. */
export function clearRoster(): void {
  try {
    localStorage.removeItem(ROSTER_KEY)
  } catch {
    /* private mode */
  }
}

// ——— the cross-tab grade ledger ———————————————————————————————————————

/** One graded pick in the ledger — written identically in every room tab. */
export interface LedgerRow {
  room: string
  seat: string
  caseId: string
  caseTitle: string
  pick: number
  correct: boolean
  at: string
}

const LEDGER_KEY = 'al-grade-ledger'
const LEDGER_CAP = 2000

/** Read the whole ledger (oldest first). */
export function readLedger(): LedgerRow[] {
  try {
    const raw = localStorage.getItem(LEDGER_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as LedgerRow[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** Append one row (the pick's own tab and every broadcast recipient call
 *  this — idempotent on the row's identity so a tab never double-writes). */
export function appendLedgerRow(row: LedgerRow): boolean {
  const rows = readLedger()
  // identity: same room + seat + case + pick already recorded — skip
  const dup = rows.some(
    (r) => r.room === row.room && r.seat === row.seat && r.caseId === row.caseId && r.pick === row.pick,
  )
  if (dup) return false
  rows.push(row)
  try {
    localStorage.setItem(LEDGER_KEY, JSON.stringify(rows.slice(-LEDGER_CAP)))
  } catch {
    /* private mode — the in-memory copy still serves this session */
  }
  return true
}

/** Drop the whole ledger. */
export function clearLedger(): void {
  try {
    localStorage.removeItem(LEDGER_KEY)
  } catch {
    /* private mode */
  }
}

/** The ledger as an instructor-friendly CSV — one row per graded pick. */
export function ledgerToCsv(rows: LedgerRow[]): string {
  const esc = (v: string | number | boolean) => {
    const s = String(v)
    return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = ['Room,Seat,CaseId,CaseTitle,Pick,Correct,At']
  for (const r of rows) {
    lines.push(
      [esc(r.room), esc(r.seat), esc(r.caseId), esc(r.caseTitle), r.pick, r.correct ? 'yes' : 'no', esc(r.at)].join(','),
    )
  }
  return lines.join('\n') + '\n'
}
