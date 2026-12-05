import { describe, expect, it } from 'vitest'
import {
  buildProgressCSV,
  buildProgressReportHTML,
  gradeLetter,
  gradePoints,
  reportFilename,
  reportTexts,
} from '@/lib/report'

/** The pre-translated bundle for the progress builder — each key doubles as
 *  its own value so assertions can grep for section names. */
const progressTexts = {
  ...reportTexts((key) => key),
  overallMastery: 'overallMastery',
  structuresSeen: 'structuresSeen',
  streak: 'streak',
  days: 'days',
  examsTaken: 'examsTaken',
  examHistory: 'examHistory',
  examDate: 'examDate',
  masteryBySystem: 'masteryBySystem',
  flashcardsDue: 'flashcardsDue',
  dueNext7: 'dueNext7',
  bookmarks: 'bookmarks',
  labsCompleted: 'labsCompleted',
  cardsTracked: 'cardsTracked',
  strengths: 'strengths',
  weaknesses: 'weaknesses',
  structure: 'structure',
  mastery: 'mastery',
  quizTrends: 'quizTrends',
  mode: 'mode',
  attempts: 'attempts',
  improvement: 'improvement',
  verdictTitle: 'verdictTitle',
}

/** Minimal RFC-4180-ish CSV parser for the export tests — handles quoted
 *  cells with embedded commas, quotes and doubled quotes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          quoted = false
        }
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

describe('gradeLetter boundaries', () => {
  it('maps the letter bands: A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60, else F', () => {
    expect(gradeLetter(100)).toBe('A')
    expect(gradeLetter(90)).toBe('A')
    expect(gradeLetter(89.9)).toBe('B')
    expect(gradeLetter(80)).toBe('B')
    expect(gradeLetter(79.9)).toBe('C')
    expect(gradeLetter(70)).toBe('C')
    expect(gradeLetter(69.9)).toBe('D')
    expect(gradeLetter(60)).toBe('D')
    expect(gradeLetter(59.9)).toBe('F')
    expect(gradeLetter(0)).toBe('F')
  })

  it('converts letters to the 4.0 GPA scale', () => {
    expect(gradePoints('A')).toBe(4)
    expect(gradePoints('B')).toBe(3)
    expect(gradePoints('C')).toBe(2)
    expect(gradePoints('D')).toBe(1)
    expect(gradePoints('F')).toBe(0)
  })
})

describe('reportFilename', () => {
  it('follows the AnatoLab_<Prefix>_YYYY-MM-DD.<ext> pattern', () => {
    expect(reportFilename('Progress', 'pdf')).toMatch(/^AnatoLab_Progress_\d{4}-\d{2}-\d{2}\.pdf$/)
    expect(reportFilename('Quiz_MCQ_skeletal', 'csv')).toMatch(
      /^AnatoLab_Quiz_MCQ_skeletal_\d{4}-\d{2}-\d{2}\.csv$/,
    )
  })
})

describe('buildProgressReportHTML', () => {
  const html = buildProgressReportHTML({
    title: 'Progress report',
    subtitle: 'Everything is stored locally on this device.',
    dateLabel: '2025-01-31, 10:00',
    overallPct: 82.4,
    structuresSeen: 9,
    streakDays: 3,
    exams: [{ name: 'Full mock', date: '2025-01-01', scorePct: 72 }],
    systems: [{ system: 'Skeletal', correct: 55, total: 100 }],
    dueToday: 2,
    dueNext7: 4,
    bookmarksCount: 1,
    labsCompleted: 2,
    cardsTracked: 6,
    examAttempts: 12,
    improvementDelta: 7.5,
    strengths: [{ name: 'Femur', system: 'Skeletal', masteryPct: 92 }],
    weaknesses: [{ name: 'Ulna', system: 'Skeletal', masteryPct: 25 }],
    quizTrends: [{ mode: 'MCQ', accuracyPct: 66, attempts: 30 }],
    verdict: 'Overall standing: grade B.',
    texts: progressTexts,
  })

  it('renders the mastery-by-system table section', () => {
    expect(html).toContain('masteryBySystem')
    expect(html).toContain('Skeletal')
    expect(html).toContain('55%')
  })

  it('renders the strengths and weaknesses sections with their rows', () => {
    expect(html).toContain('strengths')
    expect(html).toContain('weaknesses')
    expect(html).toContain('Femur')
    expect(html).toContain('Ulna')
    expect(html).toContain('92%')
    expect(html).toContain('25%')
  })

  it('renders the per-mode quiz trends table', () => {
    expect(html).toContain('quizTrends')
    expect(html).toContain('MCQ')
    expect(html).toContain('66%')
    expect(html).toContain('30')
  })

  it('renders the grade letter and the improvement chip', () => {
    expect(html).toContain('grade B')
    expect(html).toContain('+8 pts')
  })

  it('renders the verdict paragraph section', () => {
    expect(html).toContain('verdictTitle')
    expect(html).toContain('Overall standing: grade B.')
  })

  it('produces a complete standalone document', () => {
    expect(html).toMatch(/^<!doctype html>/i)
    expect(html).toContain('</html>')
    expect(html).toContain('@page')
  })
})

describe('buildProgressCSV', () => {
  it('emits a header row plus one line per structure', () => {
    const csv = buildProgressCSV([
      { structure: 'Femur', system: 'Skeletal', masteryPct: 91.6, reviews: 7, nextReview: '2025-02-01', correct: 6, wrong: 1, lastSeen: '2025-01-18', ease: 2.5, interval: 6, isDue: false },
      { structure: 'Ulna', system: 'Skeletal', masteryPct: 25, reviews: 2, nextReview: '', correct: 0, wrong: 2, lastSeen: '2025-01-20', ease: undefined, interval: undefined, isDue: false },
    ])
    const rows = parseCsv(csv)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toEqual([
      'structure', 'system', 'mastery_pct', 'reviews', 'next_review',
      'correct', 'wrong', 'last_seen', 'ease', 'interval_days', 'is_due',
    ])
    expect(rows[1]).toEqual(['Femur', 'Skeletal', '92', '7', '2025-02-01', '6', '1', '2025-01-18', '2.5', '6', 'no'])
    expect(rows[2]).toEqual(['Ulna', 'Skeletal', '25', '2', '', '0', '2', '2025-01-20', '', '', 'no'])
  })

  it('quotes cells that contain separators or quotes', () => {
    const csv = buildProgressCSV([
      { structure: 'Hip "ball", joint', system: 'Skeletal', masteryPct: 50, reviews: 1, nextReview: '' },
    ])
    const rows = parseCsv(csv)
    expect(rows).toHaveLength(2)
    expect(rows[1]![0]).toBe('Hip "ball", joint')
    expect(rows[1]![1]).toBe('Skeletal')
  })

  it('reduces to just the header row when nothing is tracked', () => {
    expect(buildProgressCSV([])).toBe(
      'structure,system,mastery_pct,reviews,next_review,correct,wrong,last_seen,ease,interval_days,is_due',
    )
  })
})
