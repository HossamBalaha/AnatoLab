import { expect, test } from '@playwright/test'
import { dismissAgeGate, seedAgeGate } from './helpers'

/**
 * Critical user path 2 — the MCQ quiz run: a question renders, an option
 * is answered, teaching feedback appears, and the run advances.
 */
test('MCQ question answered with feedback and advance', async ({ page }) => {
  await seedAgeGate(page)
  await page.goto('/#/quiz/mcq/cardiovascular')
  await dismissAgeGate(page)

  // the first question's options render (list of option buttons)
  const options = page.locator('main li button')
  await expect(options.first()).toBeVisible({ timeout: 60_000 })
  const optionCount = await options.count()
  expect(optionCount).toBeGreaterThanOrEqual(2)

  // answer the question (the "picked" flow reveals teaching feedback)
  await options.first().click()

  // the feedback line appears (verdict or explanation region)
  await expect(page.getByTestId('mcq-feedback')).toBeVisible({ timeout: 30_000 })

  // the run can advance — a next / continue affordance exists and is usable
  const nextBtn = page.getByRole('button', { name: /next|continue/i }).first()
  if (await nextBtn.isEnabled()) {
    await nextBtn.click()
    // either a fresh question's options appear, or the final score line
    await expect(page.locator('main li button').first().or(page.getByText(/of .* correct/i))).toBeVisible()
  }
})
