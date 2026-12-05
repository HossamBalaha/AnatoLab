import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Stable content asset URL under any deploy base. */
export function asset(path: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`
}

export function contentUrl(kind: 'anatomy' | 'quizzes' | 'physiology', file: string): string {
  return asset(`data/${kind}/${file}.json`)
}

export const SYSTEMS = [
  'skeletal',
  'muscular',
  'cardiovascular',
  'urinary',
  'respiratory',
  'nervous',
  'digestive',
  'endocrine',
  'lymphatic',
  'integumentary',
  'reproductive',
] as const

export type SystemId = (typeof SYSTEMS)[number]

/** quiz-only cross-cutting deck: foundations, chemistry, physics & measurement */
export const QUIZ_EXTRA_SYSTEMS = ['general'] as const
export type QuizSystemId = SystemId | (typeof QUIZ_EXTRA_SYSTEMS)[number]

/** systems that own anatomy + quizzes … plus the general science deck (quiz-only) */
export function isQuizSystemId(v: string): v is QuizSystemId {
  return isSystemId(v) || (QUIZ_EXTRA_SYSTEMS as readonly string[]).includes(v)
}

export function isSystemId(v: string): v is SystemId {
  return (SYSTEMS as readonly string[]).includes(v)
}

export function pct(n: number): string {
  return `${Math.round(n * 100)}%`
}

export function todayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10)
}

/* ——— LESSON-PASCAL: the Pascal Case label helpers (LESSON-02) ——— */

/** Connectives and short prepositions stay lowercase inside a Pascal Case label. */
const PASCAL_STOPWORDS = new Set([
  'a', 'an', 'and', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on',
  'or', 'per', 'the', 'to', 'vs', 'with', 'without',
])

/** Medical acronyms that rise to full capitals inside a Pascal Case label. */
const PASCAL_ACRONYMS = new Set([
  'bp', 'csf', 'hcg', 'ecg', 'eeg', 'ans', 'cns', 'adh', 'anp', 'atp',
  'gfr', 'rbc', 'wbc', 'hdl', 'ldl', 'ii', 'iii', 'iv', 'vi', 'vii', 'viii',
  'ix', 'x', 'xi', 'xii', 'saO2', 'ph', 'gfr', 'ng', 'hgh',
])

/** Lowercase a word then re-capitalize its first letter, with the medical
 *  acronyms rising to full capitals. */
function pascalWord(word: string, forceCapitalize: boolean): string {
  const lower = word.toLowerCase()
  if (PASCAL_ACRONYMS.has(word)) return word.toUpperCase()
  if (!forceCapitalize && PASCAL_STOPWORDS.has(lower)) return lower
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

/** Turn a kebab-case id (or any all-lowercase phrase) into a Pascal Case
 *  display label: 'cardiac-cycle' → 'Cardiac Cycle', 'csf-brain-barriers'
 *  → 'CSF Brain Barriers', 'baroreflex-bp-control' → 'Baroreflex BP Control',
 *  'cranial-nerves-exam' → 'Cranial Nerves Exam'. A word that already
 *  carries an inner capital (BP, CSF, ECG) is preserved exactly as typed. */
export function pascalLabel(idOrPhrase: string): string {
  const tokens = idOrPhrase.replace(/-/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return ''
  return tokens
    .map((token, i) => {
      // a token that already carries an inner capital stays exactly as typed
      if (/[A-Z]/.test(token.slice(1))) return token
      return pascalWord(token, i === 0 || i === tokens.length - 1)
    })
    .join(' ')
}

/** LESSON-PASCAL: Pascal-case an ALREADY-CASED human title (an authored
 *  lesson title, a step label): every word rises — 'Cardiac Cycle — the
 *  Wiggers Story' becomes 'Cardiac Cycle — The Wiggers Story'. Words that
 *  already carry an inner capital (BP, pH, SAO2, Wiggers) stay exactly as
 *  typed, and the medical acronyms rise to full capitals. This is the
 *  naming rule the user asked for across Lessons & Lectures — small-case
 *  words inside titles are gone. */
export function pascalTitle(title: string): string {
  const tokens = title.trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return ''
  return tokens
    .map((token) => {
      // an inner capital means the word is already deliberately cased
      if (/[A-Z]/.test(token.slice(1))) return token
      // strip leading/trailing punctuation so 'the:' and '—' survive intact
      const m = token.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u)
      if (!m || m[2].length === 0) return token
      return m[1] + pascalWord(m[2], true) + m[3]
    })
    .join(' ')
}


/** The page-settled gate for heavy background work (the 3D mesh streaming):
 *  resolves once the document has fully LOADED and the main thread went idle
 *  — the app shell, the route chunk and the content JSONs land first, then
 *  the multi-megabyte GLB sweep starts (the "load the page, then the model"
 *  order). On an already-loaded document (in-app navigation) it resolves on
 *  the next idle tick, so hot navigation gains no artificial delay. */
export function whenPageSettled(): Promise<void> {
  return new Promise((resolve) => {
    const idle = () => {
      const ric = (window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      }).requestIdleCallback
      if (typeof ric === 'function') {
        ric(() => resolve(), { timeout: 400 })
      } else {
        window.setTimeout(resolve, 200)
      }
    }
    if (typeof document !== 'undefined' && document.readyState !== 'complete') {
      window.addEventListener('load', idle, { once: true })
      // a safety valve — a stuck subresource must never gate the meshes forever
      window.setTimeout(idle, 2500)
      return
    }
    idle()
  })
}
