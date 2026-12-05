import { describe, expect, it } from 'vitest'
import {
  applyOptionShuffle,
  applyQuestionShuffle,
  fill,
  gradeSheet,
  type PrintExamQuestion,
  type PrintSheet,
} from '@/lib/printExam'

/** printExam.spec.ts — the printed-exam engine's pure pieces: the seeded
 *  shuffles (question order + option order with the answer riding along)
 *  and the grading verdict (unanswered counts incorrect). */

const QUESTIONS: PrintExamQuestion[] = [
  { qid: 'skeletal:q1', system: 'skeletal', stem: 'Stem one', options: ['A1', 'B1', 'C1'], answer: 0 },
  { qid: 'skeletal:q2', system: 'skeletal', stem: 'Stem two', options: ['A2', 'B2'], answer: 1 },
  { qid: 'muscular:q3', system: 'muscular', stem: 'Stem three', options: ['A3', 'B3', 'C3'], answer: 2 },
]

describe('printExam — the seeded shuffles', () => {
  it('question shuffle keeps every question exactly once', () => {
    const shuffled = applyQuestionShuffle(QUESTIONS, 42)
    expect(shuffled.length).toBe(QUESTIONS.length)
    expect(new Set(shuffled.map((q) => q.qid))).toEqual(new Set(QUESTIONS.map((q) => q.qid)))
  })

  it('option shuffle keeps the answer tracking the correct option text', () => {
    for (const q of QUESTIONS) {
      const shuffled = applyOptionShuffle([q], 7)
      const moved = shuffled[0]
      expect(moved.options).toContain(q.options[q.answer])
      expect(moved.options[moved.answer]).toBe(q.options[q.answer])
    }
  })

  it('option shuffle is reproducible from the same seed', () => {
    expect(applyOptionShuffle(QUESTIONS, 13)).toEqual(applyOptionShuffle(QUESTIONS, 13))
  })
})

describe('printExam — the grading verdict', () => {
  const base: PrintSheet = {
    id: 'ws-test',
    name: 'Test sheet',
    createdAt: new Date().toISOString(),
    systems: ['skeletal'],
    minutes: 25,
    questions: QUESTIONS,
    answers: {},
    state: 'todo',
  }

  it('scores the picks — correct letters only', () => {
    const sheet = { ...base, answers: { 0: 0, 1: 0, 2: 2 } }
    const verdict = gradeSheet(sheet)
    expect(verdict.correct).toBe(2)
    expect(verdict.total).toBe(3)
    expect(verdict.pct).toBe(67)
  })

  it('unanswered questions count as incorrect', () => {
    const sheet = { ...base, answers: { 0: 0 } }
    const verdict = gradeSheet(sheet)
    expect(verdict.correct).toBe(1)
    expect(verdict.pct).toBe(33)
  })

  it('a wrong pick scores zero for that question', () => {
    const sheet = { ...base, answers: { 0: 1, 1: 0, 2: 1 } }
    expect(gradeSheet(sheet).correct).toBe(0)
  })
})

describe('printExam — the label placeholder fill (the literal "{n} …" PDF bug)', () => {
  it('interpolates the single-brace locale idiom: "{n} questions · {min} minutes"', () => {
    expect(fill('{n} questions · {min} minutes', { n: 12, min: 25 })).toBe('12 questions · 25 minutes')
  })

  it('interpolates the double-brace idiom: "Page {x} of {y}" and "{{count}} …" alike', () => {
    expect(fill('Page {x} of {y}', { x: 1, y: 3 })).toBe('Page 1 of 3')
    expect(fill('{{count}} printed sheet(s)', { count: 4 })).toBe('4 printed sheet(s)')
  })

  it('leaves unknown placeholders untouched (no partial mangling)', () => {
    expect(fill('{n} of {total}', { n: 2 })).toBe('2 of {total}')
  })
})
