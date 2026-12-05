import { expect, test, type Page } from "@playwright/test"
import { seedAgeGate } from "./helpers"

/**
 * Per-locale a11y audit (Task 14) — table-driven over a representative
 * locale subset: en (the default), ur (a right-to-left core locale) and zh
 * (a CJK core locale). For every audited locale, on the home page and the
 * quiz hub:
 *
 *  - <html lang> declares the audited locale;
 *  - every top-bar button carries a non-empty accessible name;
 *  - every <img> on the page has non-empty alt text or is explicitly
 *    marked decorative (aria-hidden / role="presentation");
 *  - the page renders exactly one h1.
 *
 * Core-set locales (ur, zh) fall back per key to English strings, so the
 * audit deliberately checks STRUCTURAL a11y only, never the text's language.
 */

/** The audited locales — the default plus one RTL and one CJK core locale. */
const AUDIT_LOCALES = ["en", "ur", "zh"] as const

/** The audited pages — the home page and the quiz hub. */
const AUDIT_PAGES: { name: string; url: string }[] = [
  { name: "home page", url: "/" },
  { name: "quiz hub", url: "/#/quiz" },
]

/**
 * Seed the confirmed-age store AND the locale preference before load — the
 * persisted "al-language" key is exactly how the app remembers a language,
 * so the first paint already renders the audited locale.
 */
async function seedLocale(page: Page, locale: string): Promise<void> {
  await seedAgeGate(page)
  await page.addInitScript((id) => localStorage.setItem("al-language", id), locale)
}

/**
 * The structural a11y floor, locale-agnostic: the html lang attribute, an
 * accessible name for every top-bar button, and alt text (or an explicit
 * decorative marking) for every image on the page.
 */
async function assertStructuralA11y(page: Page, locale: string, pageName: string): Promise<void> {
  // the page painted its own headline inside <main> before auditing.
  await expect(page.locator("main h1").first()).toBeVisible({ timeout: 60_000 })

  // the document declares the audited language.
  const htmlLang = await page.evaluate(() => document.documentElement.lang)
  expect(htmlLang, `${pageName}: html lang is set`).toBe(locale)

  // every top-bar button is named (aria-label first, then its content).
  const buttons = await page.evaluate(() =>
    Array.from(document.querySelectorAll("header button")).map((el) => ({
      name: el.getAttribute("aria-label") ?? (el.textContent ?? "").trim(),
    })),
  )
  expect(buttons.length, `${pageName}: the top bar renders its controls`).toBeGreaterThan(0)
  const unnamedButtons = buttons.filter((b) => !b.name)
  expect(unnamedButtons, `${pageName}: every top-bar button carries an accessible name`).toEqual([])

  // every image is alt-texted, or explicitly marked decorative.
  const images = await page.evaluate(() =>
    Array.from(document.querySelectorAll("img")).map((el) => ({
      alt: el.getAttribute("alt"),
      decorative:
        el.getAttribute("aria-hidden") === "true" || el.getAttribute("role") === "presentation",
    })),
  )
  const unnamedImages = images.filter((i) => !i.decorative && !(i.alt ?? "").trim())
  expect(unnamedImages, `${pageName}: every image has alt text or is marked decorative`).toEqual([])
}

for (const locale of AUDIT_LOCALES) {
  test.describe(`a11y audit (${locale})`, () => {
    for (const route of AUDIT_PAGES) {
      test(`the ${route.name} passes the structural a11y audit`, async ({ page }) => {
        await seedLocale(page, locale)
        await page.goto(route.url)

        await assertStructuralA11y(page, locale, `${route.name} (${locale})`)

        // the heading hierarchy opens with exactly one h1 — counted as the
        // h1s actually EXPOSED to assistive tech: index.html always ships a
        // display:none legacy-browser fallback (#al-unsupported) whose h1 no
        // AT ever sees, so raw DOM counting would report ghost duplicates.
        // The walk covers the whole ancestor chain (computed display or
        // visibility, aria-hidden, the hidden attribute).
        const exposedH1s = await page.evaluate(() =>
          Array.from(document.querySelectorAll("h1")).filter((el) => {
            let node: Element | null = el
            while (node) {
              const cs = getComputedStyle(node)
              if (cs.display === "none" || cs.visibility === "hidden") return false
              if (node.getAttribute("aria-hidden") === "true" || node.hasAttribute("hidden")) return false
              node = node.parentElement
            }
            return true
          }).length,
        )
        expect(exposedH1s, `${route.name} (${locale}): exactly one h1 is exposed`).toBe(1)
      })
    }
  })
}
