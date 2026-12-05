import { describe, expect, it, vi } from 'vitest'
import { reportTexts } from '@/lib/report'

/**
 * reportPdf — the jsPDF export builders. jsPDF's doc.save() triggers a
 * browser download, which does not exist under Node; the tests intercept it
 * with a stub doc, so nothing writes to disk while every layout path
 * (header, grade medallion, stat chips, tables, verdict, footer) runs.
 */

// jsPDF + autotable run in Node, but save() would try to spawn a download —
// stub the prototype before importing the module under test.
vi.mock('jspdf', async () => {
  const real = await vi.importActual<typeof import('jspdf')>('jspdf')
  const jsPDF = real.jsPDF as unknown as new (opts: unknown) => {
    [k: string]: unknown
  }
  class StubbedDoc extends (jsPDF as unknown as new (opts: unknown) => Record<string, unknown>) {
    constructor(opts: unknown) {
      super(opts)
    }
    save = vi.fn()
  }
  return { jsPDF: StubbedDoc as unknown, __esModule: true }
})

const { exportQuizReportPdf, exportProgressReportPdf } = await import('@/lib/reportPdf')

const texts = { ...reportTexts((key) => key) }

const quizOpts = {
  title: 'Quiz report',
  subtitle: 'MCQ · skeletal',
  dateLabel: '2026-11-27 10:00:00',
  scorePct: 75,
  correct: 6,
  total: 8,
  systems: [
    { system: 'skeletal', correct: 3, total: 4 },
    { system: 'muscular', correct: 3, total: 4 },
  ],
  questions: [
    { question: 'Which bone forms the forehead?', yourAnswer: 'Frontal', correctAnswer: 'Frontal', verdict: 'correct' as const },
    { question: 'Which muscle closes the jaw?', yourAnswer: 'Buccinator', correctAnswer: 'Masseter', verdict: 'wrong' as const },
    { question: 'Skipped one', yourAnswer: '—', correctAnswer: 'Answer', verdict: 'skipped' as const },
  ],
  texts,
}

describe('exportQuizReportPdf', () => {
  it('renders every section into the PDF without throwing', async () => {
    await expect(exportQuizReportPdf(quizOpts)).resolves.toBeUndefined()
  })

  it('copes with a session that has no per-question log', async () => {
    await expect(
      exportQuizReportPdf({ ...quizOpts, questions: undefined, systems: undefined }),
    ).resolves.toBeUndefined()
  })

  it('degrades gracefully when the systems list is null', async () => {
    await expect(
      exportQuizReportPdf({ ...quizOpts, systems: null as unknown as typeof quizOpts.systems }),
    ).resolves.toBeUndefined()
  })
})

describe('exportProgressReportPdf', () => {
  const progressTexts = {
    ...texts,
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

  it('renders the full transcript (systems, exams, strengths, trends, verdict)', async () => {
    await expect(
      exportProgressReportPdf({
        title: 'Progress report',
        subtitle: 'Progress',
        dateLabel: '2026-11-27 10:00:00',
        overallPct: 62,
        structuresSeen: 40,
        streakDays: 3,
        exams: [
          { name: 'Full Mock', date: '2026-11-20', scorePct: 70 },
          { name: 'Midterm', date: '2026-11-25', scorePct: 55 },
        ],
        systems: [
          { system: 'skeletal', correct: 70, total: 100 },
          { system: 'muscular', correct: 30, total: 100 },
        ],
        dueToday: 4,
        dueNext7: 9,
        bookmarksCount: 2,
        labsCompleted: 5,
        cardsTracked: 12,
        improvementDelta: 3.4,
        strengths: [{ name: 'Femur', system: 'skeletal', masteryPct: 90 }],
        weaknesses: [{ name: 'Masseter', system: 'muscular', masteryPct: 20 }],
        quizTrends: [{ mode: 'MCQ', accuracyPct: 68, attempts: 25 }],
        verdict: 'Grade C — improving.',
        texts: progressTexts,
      }),
    ).resolves.toBeUndefined()
  })

  it('renders an empty-history transcript cleanly', async () => {
    await expect(
      exportProgressReportPdf({
        title: 'Progress report',
        subtitle: 'Progress',
        dateLabel: '2026-11-27 10:00:00',
        overallPct: 0,
        structuresSeen: 0,
        streakDays: 0,
        exams: [],
        systems: [],
        dueToday: 0,
        dueNext7: 0,
        bookmarksCount: 0,
        labsCompleted: 0,
        cardsTracked: 0,
        texts: progressTexts,
      }),
    ).resolves.toBeUndefined()
  })
})
