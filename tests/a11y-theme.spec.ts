import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * tests/a11y-theme.spec.ts — the accessibility preferences' store cover: the
 * two new prefs (focusMode, signLanguageOverlay) persist under the al-prefs
 * key, survive the boolean validation gate (corrupt payloads fall back to
 * the safe defaults), apply their <html> class names through the real
 * apply() path (the minimal DOM stub mirrors the classList/dataset/style
 * surface the store touches), and stay opt-in off by default.
 */

/** The freshly imported module type (each test re-imports after resetModules). */
type ThemeModule = typeof import("@/stores/theme")

/** A minimal in-memory Storage for the node test environment. */
function makeLocalStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

/** A minimal document stub — exactly the apply() surface the store touches. */
function makeDom() {
  const classes = new Set<string>()
  const root = {
    dataset: {} as Record<string, string>,
    style: {
      fontSize: "",
      setProperty: () => undefined,
      removeProperty: () => undefined,
    },
    classList: {
      add: (...names: string[]) => {
        names.forEach((n) => classes.add(n))
      },
      remove: (...names: string[]) => {
        names.forEach((n) => classes.delete(n))
      },
      toggle: (name: string, on?: boolean) => {
        const want = on === undefined ? !classes.has(name) : on
        if (want) classes.add(name)
        else classes.delete(name)
      },
      contains: (name: string) => classes.has(name),
    },
  }
  const metaAttrs: Record<string, string> = {}
  const doc = {
    documentElement: root,
    querySelector: () => null,
    createElement: () => ({
      setAttribute: (k: string, v: string) => {
        metaAttrs[k] = v
      },
    }),
    head: {
      appendChild: () => undefined,
    },
  }
  return { doc, classes, root, metaAttrs }
}

describe("a11y theme prefs", () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("ships focus mode and the sign-language overlay off by default", async () => {
    vi.stubGlobal("localStorage", makeLocalStorage())
    const theme: ThemeModule = await import("@/stores/theme")
    const s = theme.useThemeStore.getState()
    expect(s.focusMode).toBe(false)
    expect(s.signLanguageOverlay).toBe(false)
  })

  it("applies al-focus-mode to <html> and persists the flip", async () => {
    const ls = makeLocalStorage()
    const dom = makeDom()
    vi.stubGlobal("localStorage", ls)
    vi.stubGlobal("document", dom.doc)
    const theme: ThemeModule = await import("@/stores/theme")
    const store = theme.useThemeStore.getState()
    store.setPref("focusMode", true)
    expect(dom.classes.has("al-focus-mode")).toBe(true)
    // the flip landed in the persisted payload
    const saved = JSON.parse(ls.getItem("al-prefs") ?? "{}") as Record<string, unknown>
    expect(saved.focusMode).toBe(true)
    // switching off strips the class again
    theme.useThemeStore.getState().setPref("focusMode", false)
    expect(dom.classes.has("al-focus-mode")).toBe(false)
    const savedOff = JSON.parse(ls.getItem("al-prefs") ?? "{}") as Record<string, unknown>
    expect(savedOff.focusMode).toBe(false)
  })

  it("persists the sign-language overlay preference without touching <html> classes", async () => {
    const ls = makeLocalStorage()
    const dom = makeDom()
    vi.stubGlobal("localStorage", ls)
    vi.stubGlobal("document", dom.doc)
    const theme: ThemeModule = await import("@/stores/theme")
    theme.useThemeStore.getState().setPref("signLanguageOverlay", true)
    const saved = JSON.parse(ls.getItem("al-prefs") ?? "{}") as Record<string, unknown>
    expect(saved.signLanguageOverlay).toBe(true)
    // the overlay pref paints nothing at document level — its component
    // subscribes to the store directly, so no utility class may appear
    expect(dom.classes.has("al-focus-mode")).toBe(false)
  })

  it("drops corrupt non-boolean payloads and keeps the defaults", async () => {
    const ls = makeLocalStorage()
    ls.setItem("al-prefs", JSON.stringify({ theme: "clinical", focusMode: "yes", signLanguageOverlay: 1 }))
    vi.stubGlobal("localStorage", ls)
    const theme: ThemeModule = await import("@/stores/theme")
    const s = theme.useThemeStore.getState()
    expect(s.focusMode).toBe(false)
    expect(s.signLanguageOverlay).toBe(false)
  })

  it("initPrefs re-applies a stored focus-mode profile at boot (pre-paint mirror contract)", async () => {
    const ls = makeLocalStorage()
    ls.setItem("al-prefs", JSON.stringify({ theme: "night", focusMode: true }))
    const dom = makeDom()
    vi.stubGlobal("localStorage", ls)
    vi.stubGlobal("document", dom.doc)
    const theme: ThemeModule = await import("@/stores/theme")
    theme.initPrefs()
    expect(dom.classes.has("al-focus-mode")).toBe(true)
    // the pre-paint script's siblings stay intact for the stored theme
    expect(dom.classes.has("dark")).toBe(true)
  })

  it("reset returns both profiles to their off defaults and clears the class", async () => {
    const ls = makeLocalStorage()
    const dom = makeDom()
    vi.stubGlobal("localStorage", ls)
    vi.stubGlobal("document", dom.doc)
    const theme: ThemeModule = await import("@/stores/theme")
    const store = theme.useThemeStore.getState()
    store.setPref("focusMode", true)
    store.setPref("signLanguageOverlay", true)
    expect(dom.classes.has("al-focus-mode")).toBe(true)
    theme.useThemeStore.getState().reset()
    expect(theme.useThemeStore.getState().focusMode).toBe(false)
    expect(theme.useThemeStore.getState().signLanguageOverlay).toBe(false)
    expect(dom.classes.has("al-focus-mode")).toBe(false)
  })
})
