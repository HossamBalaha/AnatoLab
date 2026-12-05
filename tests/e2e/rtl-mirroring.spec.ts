import { expect, test, type BrowserContext, type Page } from "@playwright/test"

/**
 * RTL mirroring suite (Task 14) — Arabic (العربية, the full key set) and
 * Urdu (اردو, the core set) flip `<html dir="rtl">` and the whole interface
 * mirrors with it. For each of the two locales this suite proves the
 * mirroring contracts on the core pages:
 *
 *  - the document semantics are honest (dir="rtl", lang matches);
 *  - the route really painted its main heading inside <main>;
 *  - every visible top-bar nav link stays inside the viewport while its
 *    VISUAL order mirrors right-to-left (the DOM order never changes);
 *  - the body never grows a horizontal scrollbar;
 *  - the 3D pane keeps its LTR guard on the whole-body atlas (checked for
 *    Arabic only, the full RTL locale, to keep the runtime short) — the
 *    anatomy itself never flips;
 *  - the settings language picker labels the active locale with its own
 *    native name (اردو / العربية).
 */

const RTL_LOCALES: {
  id: "ur" | "ar"
  /** the language's own name for itself, shown by the settings picker. */
  nativeName: string
  /** the settings gear's accessible name (localized; core locales fall back to English). */
  settingsLabel: string
}[] = [
  { id: "ur", nativeName: "اردو", settingsLabel: "سیٹنگز" },
  { id: "ar", nativeName: "العربية", settingsLabel: "الإعدادات" },
]

/** The core page ladder — the hash routes (baseURL + fragment) of the home,
 * quiz hub, physiology hub and progress pages. */
const CORE_ROUTES: { name: string; url: string }[] = [
  { name: "home", url: "/" },
  { name: "quiz hub", url: "/#/quiz" },
  { name: "physiology hub", url: "/#/physiology" },
  { name: "progress", url: "/#/progress" },
]

/**
 * A locale-independent age-gate pass. The shipped helper matches the
 * interview's ENGLISH accessible names, which are localized under RTL — so
 * this one drives the gate structurally by its stable hooks (the
 * `.al-agegate` dialog, the `#al-agegate-input` spinbutton) instead.
 */
async function passAgeGate(page: Page): Promise<void> {
  const gate = page.locator(".al-agegate")
  await expect(gate).toBeVisible({ timeout: 20_000 })
  await page.locator("#al-agegate-input").fill("25")
  await gate.locator("button[type='button']").click()
  await expect(gate).toBeHidden({ timeout: 20_000 })
}

/**
 * The shared per-page RTL invariants: honest document semantics, a painted
 * main heading, the mirrored-but-contained primary nav, and no horizontal
 * overflow.
 */
async function assertRtlPage(page: Page, locale: string, pageName: string): Promise<void> {
  // the route painted its own headline (inside <main>, never the gate's h2).
  await expect(page.locator("main h1").first()).toBeVisible({ timeout: 60_000 })

  // 1 — document semantics: mirrored direction, matching language.
  const semantics = await page.evaluate(() => ({
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
  }))
  expect(semantics.dir, `${pageName}: html dir mirrors`).toBe("rtl")
  expect(semantics.lang, `${pageName}: html lang matches`).toBe(locale)

  // 2 — the visible top-bar nav links: every bounding box stays inside the
  // viewport, and the row mirrors — each DOM-ordered link's center sits LEFT
  // of its predecessor's, which is the mirroring itself.
  const navAudit = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const vh = document.documentElement.clientHeight
    const links = Array.from(document.querySelectorAll("header nav a"))
      .map((a) => a.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height, centerX: r.x + r.width / 2 }))
    return { vw, vh, links }
  })
  expect(navAudit.links.length, `${pageName}: the primary nav renders its links`).toBeGreaterThan(0)
  navAudit.links.forEach((link, i) => {
    expect(link.x, `${pageName}: nav link ${i} stays inside the viewport (left)`).toBeGreaterThanOrEqual(-1)
    expect(link.y, `${pageName}: nav link ${i} stays inside the viewport (top)`).toBeGreaterThanOrEqual(-1)
    expect(link.x + link.width, `${pageName}: nav link ${i} stays inside the viewport (right)`).toBeLessThanOrEqual(
      navAudit.vw + 1,
    )
    expect(link.y + link.height, `${pageName}: nav link ${i} stays inside the viewport (bottom)`).toBeLessThanOrEqual(
      navAudit.vh + 1,
    )
  })
  for (let i = 1; i < navAudit.links.length; i++) {
    expect(
      navAudit.links[i].centerX,
      `${pageName}: nav link ${i} mirrors to the right of link ${i - 1}`,
    ).toBeLessThan(navAudit.links[i - 1].centerX)
  }

  // 3 — no horizontal scrollbar: the mirrored layout must not overflow the
  // viewport by even a pixel (the +1 tolerates sub-pixel rounding).
  const overflow = await page.evaluate(() => {
    const sc = document.scrollingElement
    return sc ? sc.scrollWidth - sc.clientWidth : 0
  })
  expect(overflow, `${pageName}: the body never grows a horizontal scrollbar`).toBeLessThanOrEqual(1)
}

for (const locale of RTL_LOCALES) {
  test.describe.serial(`RTL mirroring (${locale.id})`, () => {
    // one browser context per language, reused across the serial tests —
    // the confirmed age and the language choice survive every visit.
    let context: BrowserContext
    let page: Page

    test.beforeAll(async ({ browser }) => {
      context = await browser.newContext()
      // the language preference is seeded BEFORE any page load — exactly how
      // the app persists it (the "al-language" key) — so the first meaningful
      // paint already renders RTL (no English flash to race).
      await context.addInitScript((id) => localStorage.setItem("al-language", id), locale.id)
      page = await context.newPage()
    })

    test.afterAll(async () => {
      await context?.close()
    })

    test("the age gate passes in RTL and the picker shows the native name", async () => {
      // deliberately NOT seeding the age store — the entry interview must
      // present itself in the RTL language and still work mirrored.
      await page.goto("/")
      await passAgeGate(page)

      // the home page holds the full set of mirroring invariants.
      await assertRtlPage(page, locale.id, "home")

      // the settings console opens from the (localized) gear button and the
      // language picker labels the active language with its native name.
      await page.locator("header").getByRole("button", { name: locale.settingsLabel, exact: true }).click()
      const chip = page.getByTestId(`lang-${locale.id}`)
      await expect(chip).toBeVisible()
      await expect(chip).toHaveAttribute("aria-checked", "true")
      await expect(chip).toContainText(locale.nativeName)

      // close the console so the next test audits the page, not the dialog —
      // via the modal overlay, which stays locale-independent (a single
      // Escape is swallowed while a tooltip trigger inside the dialog owns
      // the focus; see the reported a11y finding).
      await page.mouse.click(8, 450)
      await expect(chip).toBeHidden()
    })

    test("every core page mirrors without horizontal overflow", async () => {
      // the age confirmation persists in the context, so the gate never
      // re-presents itself on these routes.
      for (const route of CORE_ROUTES) {
        await page.goto(route.url)
        await assertRtlPage(page, locale.id, route.name)
      }
    })

    if (locale.id === "ar") {
      test("the atlas 3D pane keeps its LTR guard under the RTL document", async () => {
        await page.goto("/#/atlas/body")

        // the atlas workspace renders its 3D pane (a live canvas, or the
        // documented no-WebGL fallback — both acceptable, a blank pane is not).
        const canvas = page.locator("canvas.al-canvas")
        const fallback = page.getByTestId("viewer-fallback")
        await expect(canvas.or(fallback).first()).toBeVisible({ timeout: 60_000 })

        // the document itself still mirrors, and the page still fits.
        const semantics = await page.evaluate(() => ({
          dir: document.documentElement.dir,
          lang: document.documentElement.lang,
        }))
        expect(semantics.dir, "atlas: html dir mirrors").toBe("rtl")
        expect(semantics.lang, "atlas: html lang matches").toBe("ar")

        // the LTR guard: every 3D canvas host (and every canvas through its
        // guard ancestor) computes an LTR direction under the RTL document —
        // the `[dir='rtl'] .canvas-host, [dir='rtl'] .al-ltr-guard` rule.
        const guardDirections = await page.evaluate(() => {
          const hosts = Array.from(document.querySelectorAll(".canvas-host, .al-ltr-guard")).map(
            (el) => getComputedStyle(el).direction,
          )
          const canvases = Array.from(document.querySelectorAll("canvas")).map((el) => {
            const guardEl = el.closest(".canvas-host, .al-ltr-guard") ?? el
            return getComputedStyle(guardEl).direction
          })
          return { hosts, canvases }
        })
        expect(
          guardDirections.hosts.length + guardDirections.canvases.length,
          "atlas: a 3D pane guard element renders",
        ).toBeGreaterThan(0)
        for (const d of [...guardDirections.hosts, ...guardDirections.canvases]) {
          expect(d, "atlas: the 3D panes keep an LTR direction").toBe("ltr")
        }

        // the mirrored atlas page still fits the viewport.
        const overflow = await page.evaluate(() => {
          const sc = document.scrollingElement
          return sc ? sc.scrollWidth - sc.clientWidth : 0
        })
        expect(overflow, "atlas: the body never grows a horizontal scrollbar").toBeLessThanOrEqual(1)
      })
    }
  })
}
