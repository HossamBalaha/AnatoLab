/**
 * srsExport.ts — one-click export of AnatoLab's SM-2 decks (structure,
 * fact and lab cards) as an Anki-importable CSV (SR-EXPORT-01).
 *
 * The three deck kinds are DERIVED exactly like the flashcards session
 * derives them (anatomy structures, the fact bank, the physiology lab
 * formula/scenario cards), and each row carries the card's live SM-2
 * state (due date, interval, ease, reps, lapses) so external study
 * tools can interoperate with the schedule AnatoLab keeps locally.
 *
 * The file is a plain UTF-8 CSV with Anki's import header directives
 * (#separator/#html/#tags column) so pasting it into Anki's text import
 * maps the first three columns automatically (Front, Back, Tags); the
 * trailing scheduling columns are ignored-or-mapped at the importer's
 * choice and stay useful for any other tool.
 */
import { asset, SYSTEMS, todayKey, type SystemId } from '@/lib/utils'
import { loadSystem, loadPhysio } from '@/content/loader'
import { buildLabCards, loadPhysioIndex } from '@/features/physiology/labCards'
import { useProgressStore } from '@/stores/progress'

/** One export row — a deck card with its live SM-2 state. */
export interface SrsRow {
  /** the SM-2 key the app grades (structure id / fact id / lab card id) */
  key: string
  front: string
  back: string
  /** Anki tags: system + kind + topic */
  tags: string[]
  /** the SM-2 state as of export (ISO due date, interval days…) */
  sm2: { due: string; interval: number; ease: number; reps: number; lapses: number } | null
}

/** The deck kinds that can be exported. */
export type SrsKind = 'structure' | 'fact' | 'lab'

/** CSV-escape one field (quotes doubled inside quoted fields). */
function csvCell(value: string): string {
  const v = value.replace(/\r?\n/g, ' — ').trim()
  if (/[",;]/.test(v)) return `"${v.replace(/"/g, '""')}"`
  return v
}

/** Trigger a browser download for a text blob under a given filename. */
export function downloadTextFile(filename: string, text: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

/** The first two/three sentences of prose — the honest back-of-card size. */
function firstSentences(text: string, max = 3): string {
  const parts = text.split(/(?<=[.!?])\s/)
  const out: string[] = []
  for (const p of parts) {
    if (p.trim().length === 0) continue
    out.push(p.trim())
    if (out.length >= max) break
  }
  return out.join(' ')
}

/** Structure deck rows — one card per anatomy structure of the systems. */
async function structureRows(system: SystemId): Promise<SrsRow[]> {
  const flashcards = useProgressStore.getState().flashcards
  const bundle = await loadSystem(system)
  if (!bundle) return []
  return bundle.anatomy.structures.map((s) => {
    const key = s.id
    const st = flashcards[key]
    const back = [
      s.summary?.en,
      s.function?.en ? `Function: ${firstSentences(s.function.en, 1)}` : '',
      s.deepRef?.en?.[0]?.v ? `Detail: ${firstSentences(s.deepRef.en[0].v, 2)}` : '',
      s.clinical?.en?.[0] ? `Clinical: ${firstSentences(s.clinical.en[0], 2)}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    return {
      key,
      front: s.name.en,
      back,
      tags: ['anatolab', 'structure', system],
      sm2: st
        ? {
            due: st.due,
            interval: st.interval,
            ease: st.ease,
            reps: st.reps,
            lapses: st.lapses,
          }
        : null,
    }
  })
}

/** Fact deck rows — the shared fact bank filtered to a system. */
async function factRows(system: SystemId): Promise<SrsRow[]> {
  const flashcards = useProgressStore.getState().flashcards
  const r = await fetch(asset('data/flashcards.json'))
  if (!r.ok) return []
  const d: { cards?: { id: string; system: string; front: { en: string }; back: { en: string }; tag?: string }[] } =
    await r.json()
  const cards = (d.cards ?? []).filter((c) => c.system === system)
  return cards.map((c) => {
    const st = flashcards[c.id]
    return {
      key: c.id,
      front: c.front.en,
      back: c.back.en,
      tags: ['anatolab', 'fact', system, ...(c.tag ? [c.tag] : [])],
      sm2: st ? { due: st.due, interval: st.interval, ease: st.ease, reps: st.reps, lapses: st.lapses } : null,
    }
  })
}

/** Lab deck rows — the physiology labs' formula + scenario cards (derived). */
async function labRows(system: SystemId): Promise<SrsRow[]> {
  const flashcards = useProgressStore.getState().flashcards
  const idx = await loadPhysioIndex()
  if (!idx) return []
  const topics = idx.bySystem?.[system] ?? []
  const files = await Promise.all(topics.map((tp) => loadPhysio(tp)))
  const rows: SrsRow[] = []
  for (const f of files) {
    if (!f) continue
    for (const item of buildLabCards(f)) {
      const st = flashcards[item.id]
      rows.push({
        key: item.id,
        front: item.front,
        back: [item.back, item.ref ? `${item.ref.k}: ${item.ref.v}` : ''].filter(Boolean).join('\n'),
        tags: ['anatolab', 'lab', system, item.topic],
        sm2: st ? { due: st.due, interval: st.interval, ease: st.ease, reps: st.reps, lapses: st.lapses } : null,
      })
    }
  }
  return rows
}

/** Build the export rows for one system's chosen deck kinds. */
export async function buildSrsRows(system: SystemId, kinds: readonly SrsKind[]): Promise<SrsRow[]> {
  const parts: SrsRow[][] = []
  if (kinds.includes('structure')) parts.push(await structureRows(system))
  if (kinds.includes('fact')) parts.push(await factRows(system))
  if (kinds.includes('lab')) parts.push(await labRows(system))
  return parts.flat()
}

/** Render the rows as an Anki-importable CSV (header directives + columns
 *  Front,Back,Tags,Key,Due,IntervalDays,Ease,Reps,Lapses). */
export function srsRowsToCsv(rows: SrsRow[]): string {
  const lines: string[] = [
    '#separator:Comma',
    '#html:false',
    '#tags column:3',
    'Front,Back,Tags,Key,Due,IntervalDays,Ease,Reps,Lapses',
  ]
  for (const r of rows) {
    lines.push(
      [
        csvCell(r.front),
        csvCell(r.back),
        csvCell(r.tags.join(' ')),
        csvCell(r.key),
        csvCell(r.sm2?.due ?? todayKey()),
        csvCell(String(r.sm2?.interval ?? 0)),
        csvCell(String(r.sm2?.ease ?? 2.5)),
        csvCell(String(r.sm2?.reps ?? 0)),
        csvCell(String(r.sm2?.lapses ?? 0)),
      ].join(','),
    )
  }
  return lines.join('\n') + '\n'
}

/** The whole-library export: every system's three decks in one CSV. */
export async function exportAllSrsDecks(): Promise<{ csv: string; count: number }> {
  const rows: SrsRow[] = []
  for (const s of SYSTEMS) {
    rows.push(...(await buildSrsRows(s, ['structure', 'fact', 'lab'])))
  }
  return { csv: srsRowsToCsv(rows), count: rows.length }
}

/** One system's export (the flashcards page's deck export button). */
export async function exportSystemSrsDeck(system: SystemId): Promise<{ csv: string; count: number }> {
  const rows = await buildSrsRows(system, ['structure', 'fact', 'lab'])
  return { csv: srsRowsToCsv(rows), count: rows.length }
}
