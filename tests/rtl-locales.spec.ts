import { beforeAll, describe, expect, it } from "vitest"
import i18n, { LANGUAGES, ensureLocaleLoaded } from "@/i18n"

/** The scripts the interface mirrors — the complete right-to-left set of the
 * catalog (everything else must stay left-to-right). */
const RTL_IDS = ["ar", "ur"]

/** i18next initializes on a deferred tick (initImmediate), so the resource
 * audit waits for the "initialized" event before inspecting the store. */
async function i18nReady(): Promise<void> {
  if (i18n.isInitialized) return
  await new Promise<void>((resolve) => {
    i18n.on("initialized", () => resolve())
  })
}

beforeAll(async () => {
  await i18nReady()
})

describe("the language catalog's writing directions", () => {
  it("marks exactly Arabic and Urdu as right-to-left", () => {
    const rtlIds = LANGUAGES.filter((l) => l.dir === "rtl").map((l) => l.id)
    expect(rtlIds).toEqual(RTL_IDS)
  })

  it("gives every catalog language the direction the app promises", () => {
    for (const lang of LANGUAGES) {
      const expected = RTL_IDS.includes(lang.id) ? "rtl" : "ltr"
      expect(lang.dir, `${lang.id} declares ${expected}`).toBe(expected)
    }
  })

  it("keeps language ids unique — no picker chip can shadow another", () => {
    const ids = LANGUAGES.map((l) => l.id)
    expect(new Set(ids).size).toBe(LANGUAGES.length)
  })

  it("ships i18n resources for every catalog id", async () => {
    // I18N-LAZY: the 13 non-English locales ship as lazy chunks — load each
    // one the way the app does, then assert the resourceStore holds it
    for (const lang of LANGUAGES) {
      await ensureLocaleLoaded(lang.id)
    }
    const resourceIds = Object.keys(i18n.services.resourceStore.data)
    for (const lang of LANGUAGES) {
      expect(resourceIds, `${lang.id} has a resource bundle`).toContain(lang.id)
      expect(i18n.hasResourceBundle(lang.id, "translation"), `${lang.id} carries a translation namespace`).toBe(true)
    }
  })

  it("declares every catalog id as a supported language", () => {
    const supported = i18n.options.supportedLngs ?? []
    for (const lang of LANGUAGES) {
      expect(supported, `${lang.id} is a supportedLngs entry`).toContain(lang.id)
    }
  })
})
