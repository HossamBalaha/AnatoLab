import { expect, test } from '@playwright/test'
import { dismissAgeGate, seedAgeGate } from './helpers'

/**
 * Critical user path 4 — the 3D identification quiz mounts its workspace:
 * question UI plus a live 3D canvas (or the documented no-WebGL fallback —
 * headless CI GPUs make the canvas conditional; a blank pane is not).
 */
test('3D identification quiz mounts question and 3D pane', async ({ page }) => {
  await seedAgeGate(page)
  await page.goto('/#/quiz/id3d/skeletal')
  await dismissAgeGate(page)

  // the question/prompt UI of the 3D quiz renders
  await expect(page.locator('main')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('body')).toContainText(/identify|find|structure|3D/i)

  // the 3D pane is a live canvas or the documented fallback
  const canvas = page.locator('canvas.al-canvas')
  const fallback = page.getByTestId('viewer-fallback')
  await expect(canvas.or(fallback).first()).toBeVisible({ timeout: 60_000 })
})
