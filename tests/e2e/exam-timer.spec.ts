import { expect, test } from '@playwright/test'
import { dismissAgeGate, seedAgeGate } from './helpers'

/**
 * Critical user path 5 — the timed mock exam: the blueprint loads its
 * items, the exam starts, and the countdown timer actually ticks.
 */
test('timed exam starts and the countdown runs', async ({ page }) => {
  await seedAgeGate(page)
  await page.goto('/#/quiz/exam/anatomy-midterm')
  await dismissAgeGate(page)

  // items load and the start button becomes enabled
  const startBtn = page.getByRole('button', { name: /^start$/i }).first()
  await expect(startBtn).toBeEnabled({ timeout: 90_000 })
  await startBtn.click()

  // the exam session renders its first question surface
  await expect(page.locator('main')).toBeVisible()

  // the countdown clock exists (mm:ss) and keeps ticking
  const clock = page.locator('body').getByText(/\d+:\d\d\b/)
  const first = await clock.first().textContent()
  await page.waitForTimeout(2100)
  const second = await clock.first().textContent()
  expect(first).toMatch(/\d+:\d\d/)
  expect(second).toMatch(/\d+:\d\d/)
  expect(second).not.toEqual(first)
})
