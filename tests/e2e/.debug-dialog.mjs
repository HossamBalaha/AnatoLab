import { chromium } from "playwright"

const b = await chromium.launch()

async function probe(label, lang) {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  await p.addInitScript(() => {
    localStorage.setItem("al-age-gate", JSON.stringify({ state: { age: 25, confirmedAt: new Date().toISOString() }, version: 0 }))
  })
  if (lang) await p.addInitScript((l) => localStorage.setItem("al-language", l), lang)
  await p.goto("http://localhost:4173/")
  await p.waitForSelector("main h1", { timeout: 60000 })
  await p.locator("header").getByRole("button", { name: "Settings", exact: true }).click()
  await p.waitForSelector(`[data-testid=lang-${lang ?? "en"}]`, { timeout: 20000 })
  await p.waitForTimeout(1500)

  // the language chip radio — a plain button inside the dialog.
  try {
    await p.getByTestId(`lang-${lang ?? "en"}`).click({ timeout: 4000 })
    console.log(label, "chip click OK")
  } catch {
    console.log(label, "chip click FAILED")
  }

  // the X close button via a structural class locator.
  const x = p.locator("[role=dialog] button.absolute.right-4")
  try {
    await x.click({ timeout: 4000 })
    console.log(label, "X structural click OK")
  } catch (e) {
    console.log(label, "X structural click FAILED:", String(e).slice(0, 200))
  }
  await p.waitForTimeout(500)
  console.log(label, "dialogs now:", await p.evaluate(() => document.querySelectorAll("[role=dialog]").length))
  await p.close()
}

await probe("en", null)
await probe("ur", "ur")
await b.close()
