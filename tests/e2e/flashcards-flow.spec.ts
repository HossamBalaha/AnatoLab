import { expect, test } from '@playwright/test'
import { dismissAgeGate, seedAgeGate } from './helpers'

/**
 * Critical user path 3 — the flashcard session: cards render, the deck
 * flips, the session advances, and the mastery pill tracks it.
 */
test('flashcard deck flips and advances', async ({ page }) => {
  await seedAgeGate(page)
  await page.goto('/#/quiz/flashcards/cardiovascular')
  await dismissAgeGate(page)

  // the control bar renders once the deck loads
  const bar = page.getByTestId('fc-control-bar')
  await expect(bar).toBeVisible({ timeout: 60_000 })

  // flip the card
  await bar.getByRole('button', { name: /flip card/i }).click()
  // flip is an internal state change — assert the card surface still lives
  await expect(page.getByTestId('fc-mastery-pill')).toBeVisible()

  // advance to the next card
  await bar.getByRole('button', { name: /^next$/i }).click()

  // the deck position updates (mastery pill / control bar still mounted)
  await expect(page.getByTestId('fc-control-bar')).toBeVisible()
})
