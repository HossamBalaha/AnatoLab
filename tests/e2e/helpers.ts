import { expect, type Page } from '@playwright/test'

/**
 * Pre-seed the confirmed-age store so the one-time age interview never
 * blocks the smoke paths (the gate appears asynchronously after load, which
 * races any post-navigation dismissal). Must run BEFORE page.goto.
 */
export async function seedAgeGate(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem(
      'al-age-gate',
      JSON.stringify({ state: { age: 25, confirmedAt: new Date().toISOString() }, version: 0 }),
    )
  })
}

/**
 * Fallback dismissal if the interview still presents itself on some route
 * (belt-and-braces — the seeded store normally prevents it entirely).
 */
export async function dismissAgeGate(page: Page): Promise<void> {
  const ageInput = page.getByRole('spinbutton', { name: /how old are you\?/i })
  if (await ageInput.isVisible().catch(() => false)) {
    await ageInput.fill('25')
    await page.getByRole('button', { name: /continue/i }).click()
    await expect(page.getByRole('dialog', { name: /confirm your age/i })).toBeHidden({ timeout: 20_000 })
  }
}
