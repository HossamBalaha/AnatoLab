import { expect, test } from '@playwright/test'
import { dismissAgeGate, seedAgeGate } from './helpers'

/**
 * Critical user path 1 — home loads and the whole-body atlas renders its
 * workspace: the region-first atlas with the structure list and a live 3D
 * pane (canvas, or the documented no-WebGL fallback — both acceptable,
 * a blank pane is not).
 */
test('home loads, atlas opens with workspace and structure list', async ({ page }) => {
  await seedAgeGate(page)
  await page.goto('/')
  await dismissAgeGate(page)

  // the app shell renders
  await expect(page.locator('body')).toContainText(/AnatoLab/i)

  // navigate to the whole-body atlas
  await seedAgeGate(page)
  await page.goto('/#/atlas/body')
  await dismissAgeGate(page)

  // the atlas workspace: the whole-body view renders its region cards row
  // (Head & Neck, Thorax, …) — the region-first navigation of the atlas
  await expect(page.locator('main').getByRole('button', { name: /thorax|head|abdomen/i }).first()).toBeVisible({
    timeout: 60_000,
  })

  // the 3D pane either renders a canvas or the documented fallback
  const canvas = page.locator('canvas.al-canvas')
  const fallback = page.getByTestId('viewer-fallback')
  await expect(canvas.or(fallback).first()).toBeVisible({ timeout: 60_000 })
})

test('a structure deep link opens its atlas card', async ({ page }) => {
  // deep link into a verified structure of the cardiovascular system
  await seedAgeGate(page)
  await page.goto('/#/atlas/cardiovascular/aorta')

  // the info panel shows the structure's name (localized card content)
  await expect(page.locator('body')).toContainText(/Aorta/i, { timeout: 60_000 })
})
