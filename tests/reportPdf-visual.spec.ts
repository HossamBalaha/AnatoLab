import { describe, expect, it, vi } from 'vitest'
import { reportTexts } from '@/lib/report'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * reportPdf visual artifact check — runs the REAL progress-report builder
 * (real jsPDF, real autotable) and writes the produced PDF to the OS temp
 * dir so the pipeline can render + eyeball the layout (banner, KPI cards,
 * mastery bars, recommendations, pagination). save() is intercepted —
 * nothing downloads; the bytes land in <tmpdir>/anatolab-report-check.pdf.
 */

const OUT_DIR = join(tmpdir(), 'anatolab-report-check')

vi.mock('jspdf', async () => {
  const real = await vi.importActual<typeof import('jspdf')>('jspdf')
  const jsPDF = real.jsPDF as unknown as new (opts: unknown) => {
    [k: string]: unknown
  }
  class CheckedDoc extends (jsPDF as unknown as new (opts: unknown) => Record<string, unknown>) {
    constructor(opts: unknown) {
      super(opts)
    }
    save = vi.fn((name: string) => {
      const bytes = (this as unknown as { output: (t: string) => Uint8Array }).output('arraybuffer')
      mkdirSync(OUT_DIR, { recursive: true })
      writeFileSync(join(OUT_DIR, name), new Uint8Array(bytes))
    })
  }
  return { jsPDF: CheckedDoc as unknown, __esModule: true }
})

const { exportProgressReportPdf } = await import('@/lib/reportPdf')

const texts = {
  ...reportTexts((key) => key),
  overallMastery: 'Overall mastery',
  structuresSeen: 'Structures seen',
  streak: 'Study streak',
  days: 'days',
  examsTaken: 'Exams taken',
  examHistory: 'Exam history',
  examDate: 'Date',
  masteryBySystem: 'Mastery by system',
  flashcardsDue: 'Flashcards due',
  dueNext7: 'Due next 7 days',
  bookmarks: 'Bookmarks',
  labsCompleted: 'Labs completed',
  cardsTracked: 'Cards tracked',
  strengths: 'Strengths',
  weaknesses: 'Weakest structures',
  structure: 'Structure',
  mastery: 'Mastery',
  quizTrends: 'Quiz performance by mode',
  mode: 'Mode',
  attempts: 'Attempts',
  improvement: 'Improvement',
  verdictTitle: 'Verdict',
  // the executive extensions
  questionsAnswered: 'Questions answered',
  quizAccuracy: 'Quiz accuracy',
  weakestFocus: 'Weakest focus system',
  itemsStudied: 'Items',
  statusMastered: 'Mastered',
  statusInProgress: 'In progress',
  statusNeedsReview: 'Needs review',
  recommendationsTitle: 'Personalized study recommendations',
  recommendationLine: 'Review the {system} atlas structures, then complete the 10-question {system} quiz.',
  pageOf: 'Page {x} of {y}',
  disclaimer: 'AnatoLab local-only progress reports — generated on this device; not a medical record.',
  sessionLabel: 'Student session · local progress',
  bannerTitle: 'ANATOMY & PHYSIOLOGY MASTERY REPORT',
}

describe('exportProgressReportPdf — visual artifact', () => {
  it('writes a multi-page branded mastery report to the temp dir', async () => {
    await expect(
      exportProgressReportPdf({
        title: 'Progress report',
        subtitle: 'Local progress transcript',
        dateLabel: '2026-11-27 21:41:00',
        overallPct: 62,
        structuresSeen: 40,
        streakDays: 3,
        exams: [
          { name: 'Full Mock', date: '2026-11-20', scorePct: 70 },
          { name: 'Midterm', date: '2026-11-25', scorePct: 55 },
          { name: 'Ocular Retake', date: '2026-11-26', scorePct: 61 },
        ],
        systems: [
          { system: 'Skeletal', correct: 70, total: 100 },
          { system: 'Muscular', correct: 30, total: 100 },
          { system: 'Nervous', correct: 84, total: 100 },
          { system: 'Cardiovascular', correct: 55, total: 100 },
          { system: 'Ocular', correct: 41, total: 100 },
        ],
        dueToday: 4,
        dueNext7: 9,
        bookmarksCount: 2,
        labsCompleted: 5,
        cardsTracked: 12,
        improvementDelta: 3.4,
        strengths: [{ name: 'Femur', system: 'Skeletal', masteryPct: 90 }],
        weaknesses: [{ name: 'Masseter', system: 'Muscular', masteryPct: 20 }],
        quizTrends: [
          { mode: '3D-ID', accuracyPct: 58, attempts: 12 },
          { mode: 'MCQ', accuracyPct: 66, attempts: 40 },
          { mode: 'Cards', accuracyPct: 72, attempts: 26 },
        ],
        verdict:
          'Overall standing: grade D at 62% (GPA 1.0 of 4.0) across 55 attempts. Muscular and Ocular need the most attention.',
        texts,
      }),
    ).resolves.toBeUndefined()
  })
})
