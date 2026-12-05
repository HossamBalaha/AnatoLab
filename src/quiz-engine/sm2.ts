/**
 * SM-2 spaced repetition (Suppes-style scheduling, standard SM-2 quality
 * scale). A card is keyed by structure id; state lives in the progress store.
 */
import { todayKey } from '@/lib/utils'

export interface Sm2Card {
  ease: number
  interval: number // days
  due: string // ISO date key
  reps: number
  lapses: number
}

export type Grade = 1 | 3 | 4 | 5 // again | hard | good | easy

export function newCard(): Sm2Card {
  return { ease: 2.5, interval: 0, due: todayKey(), reps: 0, lapses: 0 }
}

export function review(card: Sm2Card, grade: Grade): Sm2Card {
  const c: Sm2Card = { ...card, reps: card.reps + 1 }
  if (grade <= 2) {
    c.lapses = card.lapses + 1
    c.ease = Math.max(1.3, card.ease - 0.2)
    c.interval = 0
  } else {
    c.ease = Math.max(1.3, Math.min(3.2, card.ease + (grade === 3 ? -0.12 : grade === 5 ? 0.1 : 0)))
    if (card.reps === 0) c.interval = grade === 3 ? 1 : grade === 4 ? 1 : 2
    else if (card.reps === 1) c.interval = grade === 3 ? 3 : grade === 4 ? 4 : 6
    else c.interval = Math.round(Math.max(1, card.interval) * c.ease * (grade === 3 ? 0.7 : grade === 5 ? 1.3 : 1))
    c.interval = Math.min(c.interval, 180)
  }
  const d = new Date()
  d.setDate(d.getDate() + Math.max(c.interval, 0))
  c.due = todayKey(d)
  return c
}

export function isDue(card: Sm2Card | undefined): boolean {
  if (!card) return true
  return card.due <= todayKey()
}

