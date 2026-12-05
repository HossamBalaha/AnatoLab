/**
 * printPdf-pagination.spec.ts — the PDF pagination regression tests (the
 * per-copy / per-variant "Page x of y" fixes). The old loops stamped the
 * footers of EVERY page of the document from page 1 again for each later
 * copy/variant, so a 2-copy exam printed "Page 1 of 4" over the first
 * copy's "Page 1 of 2" — the numbering of a standalone paper must count
 * only its own pages.
 *
 * The real jsPDF engine runs (same pattern as reportPdf-visual.spec.ts);
 * `save` is intercepted and every drawn string is recorded per page, so
 * the assertions read exactly what the paper prints.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrintExamQuestion } from '@/lib/printExam'
import type { PhysiologyLabMeta } from '@/lib/worksheet'

const drawn: { page: number; text: string }[] = []

vi.mock('jspdf', async () => {
  const real = await vi.importActual<typeof import('jspdf')>('jspdf')
  const jsPDF = real.jsPDF as unknown as new (opts: unknown) => Record<string, unknown>
  class RecordedDoc extends (jsPDF as unknown as new (opts: unknown) => Record<string, unknown>) {
    save = vi.fn()
    constructor(opts: unknown) {
      super(opts)
      // wrap the inherited text(): record every drawn string against its
      // page, then delegate (jsPDF mixes its API in, so bind from `this`)
      const self = this as unknown as {
        text: (t: string | string[], x: number, y: number, ...rest: unknown[]) => unknown
        getCurrentPageInfo: () => { pageNumber: number }
      }
      const orig = self.text.bind(self)
      self.text = ((t: string | string[], x: number, y: number, ...rest: unknown[]) => {
        const page = self.getCurrentPageInfo().pageNumber
        for (const line of Array.isArray(t) ? t : [t]) drawn.push({ page, text: String(line) })
        return orig(t, x, y, ...rest)
      }) as typeof self.text
    }
  }
  return { jsPDF: RecordedDoc as unknown, __esModule: true }
})

const { downloadPrintExamPdf } = await import('@/lib/printExam')
const { buildWorksheet, renderWorksheetPdf } = await import('@/lib/worksheet')

/** long stems force each copy to spill onto a second page */
const QUESTIONS: PrintExamQuestion[] = Array.from({ length: 10 }, (_, i) => ({
  qid: `skeletal:q${i}`,
  system: 'skeletal',
  stem:
    `Stem ${i} `.repeat(28) +
    'Which lettered option is correct, considering every detail of the very long case vignette above?',
  options: ['One', 'Two', 'Three'],
  answer: i % 3,
}))

const LAB: PhysiologyLabMeta = {
  topic: 'pagination-drill',
  system: 'digestive',
  title: 'Pagination Drill',
  summary: 'Two variants, two pages each.',
  objectives: ['Explain pagination.'],
  background: 'The footer numbering must count only the variant pages.',
  steps: [
    { title: `Step ${1}`, body: 'Run the drill and read the gauge. '.repeat(90) },
    ...Array.from({ length: 8 }, (_, i) => ({
      title: `Step ${i + 2}`,
      body: 'Observe the readout and write the value. '.repeat(60),
    })),
  ],
  questions: [
    { stem: 'What does Page x of y count?', answer: 'Only the variant pages.', points: 5 },
    { stem: 'What did the old code count?', answer: 'The whole document.', points: 5 },
  ],
}

beforeEach(() => {
  drawn.length = 0
})

describe('printExam — per-copy page numbering', () => {
  it('stamps every copy with its OWN page count (never the document total)', async () => {
    const filename = await downloadPrintExamPdf(
      QUESTIONS,
      { name: 'Pagination', paper: 'a4', includeHeader: true, shuffleQuestions: false, shuffleOptions: false },
      { pageOf: 'Page {x} of {y}' },
      25,
      2, // two copies — the bug case
    )
    expect(filename).toMatch(/-2v\.pdf$/)
    const pages = drawn.map((d) => d.page)
    expect(Math.max(...pages)).toBeGreaterThanOrEqual(4) // two copies, 2+ pages each

    const texts = drawn.map((d) => d.text)
    // BOTH copies read "Page 1 of 2" on their first page…
    expect(texts.filter((t) => t === 'Page 1 of 2').length).toBe(2)
    // …and never a document-total count on a copy's paper
    expect(texts).not.toContain('Page 1 of 4')
    expect(texts).not.toContain('Page 3 of 4')
    expect(texts).not.toContain('Page 1 of 3')
  })
})

describe('worksheet — per-variant page numbering', () => {
  it('numbers each variant sheet on its own (a multi-variant file, not a book)', async () => {
    const { jsPDF } = await import('jspdf')
    const pdf = new (jsPDF as unknown as new (opts: unknown) => { addPage: () => void; [k: string]: unknown })({ unit: 'mm', format: 'a4' })
    for (let i = 0; i < 2; i++) {
      if (i > 0) pdf.addPage()
      const doc = buildWorksheet(LAB, { variant: 'student', seed: 11 + i, blanks: 2, variantIndex: i + 1, variantCount: 2, texts: WORKSHEET_TEXTS_EN })
      renderWorksheetPdf(doc, pdf as never)
    }
    const texts = drawn.map((d) => d.text)
    const pages = Math.max(...drawn.map((d) => d.page))
    expect(pages).toBeGreaterThanOrEqual(4)
    // every variant sheet numbers itself 1..(pages/2), never past itself
    const perVariant = pages / 2
    for (let v = 0; v < 2; v++) {
      for (let p = 1; p <= perVariant; p++) {
        expect(texts).toContain(`Page ${p} of ${perVariant}`)
      }
    }
    // …and never a whole-document count on a standalone sheet
    expect(texts).not.toContain(`Page 1 of ${pages}`)
    expect(texts).not.toContain(`Page 3 of ${pages}`)
  })
})

/** the minimal English label bundle buildWorksheet needs */
const WORKSHEET_TEXTS_EN = {
  worksheet: 'Lab worksheet',
  course: 'Course',
  date: 'Date',
  name: 'Name',
  objectives: 'Objectives',
  background: 'Background',
  procedure: 'Procedure',
  questions: 'Questions',
  answer: 'Answer',
  pointsShort: 'pts',
  variant: 'Variant',
  keyLabel: 'Instructor answer key',
  given: 'Given',
  total: 'Total',
  pageOf: 'Page {x} of {y}',
  footer: 'AnatoLab — generated lab worksheet.',
}
