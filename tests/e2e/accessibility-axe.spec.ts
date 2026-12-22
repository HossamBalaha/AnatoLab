import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { dismissAgeGate, seedAgeGate } from './helpers'

/**
 * The automated accessibility pipeline (A11Y-CI): axe-core sweeps the key
 * routes after every push — the author-conducted self-audit stays the
 * human layer, this is the regression net that catches a broken label, a
 * lost focus ring or a contrast slip between reviews. The sweep targets
 * serious and critical violations (moderate "best practice" findings are
 * triaged by hand, not gate-failed), on a representative route set: the
 * marketing home, the region-first atlas workspace, the quiz hub and the
 * settings dialog's own page.
 */
const ROUTES: Array<{ name: string; hash: string }> = [
  { name: 'home', hash: '#/' },
  { name: 'atlas-body', hash: '#/atlas/body' },
  { name: 'quiz-hub', hash: '#/quiz' },
  { name: 'progress', hash: '#/progress' },
]

for (const route of ROUTES) {
  test(`${route.name}: no serious axe violations`, async ({ page }) => {
    await seedAgeGate(page)
    await page.goto(`/${route.hash}`)
    await dismissAgeGate(page)
    // give the lazy page + its skeleton gates a moment to settle
    await expect(page.locator('main')).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(1200)
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    if (blocking.length > 0) {
      const summary = blocking
        .map((v) => `${v.impact} ${v.id} (${v.nodes.length} nodes): ${v.help}`)
        .join('; ')
      const targets = blocking
        .flatMap((v) => v.nodes.slice(0, 20).map((n) => `${v.id}: ${(n.html || '').slice(0, 400)}`))
        .join(' | ')
      throw new Error(`axe violations on ${route.name}: ${summary} :: targets: ${targets}`)
    }
    expect(blocking).toHaveLength(0)
  })
}
