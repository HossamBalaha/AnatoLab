import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_SHORTCUTS, LEFT_HANDED_SHORTCUTS, VIM_SHORTCUTS, BuildBindingFromEvent } from "@/lib/shortcuts"

/**
 * shortcuts.spec.ts — the central keyboard registry (KEY-PROFILES): the
 * matcher's normalization matrix (Ctrl OR ⌘, case-insensitive single
 * characters, shift inside glyphs, alternates), the built-in profiles'
 * binding sets, the resolver's custom-override merging, the keypress →
 * binding builder and the change notification.
 */

/** The freshly imported module type (each test re-imports after resetModules). */
type ShortcutsModule = typeof import("@/lib/shortcuts")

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

/** One keydown event double. */
function key(over: Partial<KeyboardEvent>): KeyboardEvent {
  return {
    key: "",
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...over,
  } as KeyboardEvent
}

describe("MatchesBinding — the normalization matrix", () => {
  let sc: ShortcutsModule

  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
    sc = await import("@/lib/shortcuts")
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("treats Ctrl and ⌘ as the same modifier, case-insensitively", () => {
    for (const mod of [key({ key: "k", ctrlKey: true }), key({ key: "K", ctrlKey: true }), key({ key: "k", metaKey: true })]) {
      expect(sc.MatchesBinding(mod, "Ctrl+K")).toBe(true)
    }
    for (const mod of [key({ key: "k" }), key({ key: "j", ctrlKey: true })]) {
      expect(sc.MatchesBinding(mod, "Ctrl+K")).toBe(false)
    }
    // an Alt in the event that the binding does not want is a mismatch
    expect(sc.MatchesBinding(key({ key: "k", ctrlKey: true, altKey: true }), "Ctrl+K")).toBe(false)
  })

  it("matches plain characters (the shift rides inside the glyph)", () => {
    expect(sc.MatchesBinding(key({ key: "/" }), "/")).toBe(true)
    expect(sc.MatchesBinding(key({ key: "?", shiftKey: true }), "?")).toBe(true)
    expect(sc.MatchesBinding(key({ key: ":" }), ":")).toBe(true)
    expect(sc.MatchesBinding(key({ key: "?" }), "/")).toBe(false)
  })

  it("matches named keys strictly on shift (Shift+Arrow stays a pan key)", () => {
    expect(sc.MatchesBinding(key({ key: "ArrowRight" }), "ArrowRight")).toBe(true)
    expect(sc.MatchesBinding(key({ key: "ArrowRight", shiftKey: true }), "ArrowRight")).toBe(false)
    expect(sc.MatchesBinding(key({ key: "ArrowRight", shiftKey: true }), "Shift+ArrowRight")).toBe(true)
    expect(sc.MatchesBinding(key({ key: "Escape" }), "Escape")).toBe(true)
    // old browsers report the bare "Esc"
    expect(sc.MatchesBinding(key({ key: "Esc" }), "Escape")).toBe(true)
  })

  it("supports alternates separated by | (the vim palette keeps Ctrl+K)", () => {
    const binding = ": | Ctrl+K"
    expect(sc.MatchesBinding(key({ key: ":" }), binding)).toBe(true)
    expect(sc.MatchesBinding(key({ key: "k", ctrlKey: true }), binding)).toBe(true)
    expect(sc.MatchesBinding(key({ key: "j" }), binding)).toBe(false)
  })

  it("an empty binding never matches", () => {
    expect(sc.MatchesBinding(key({ key: "v", ctrlKey: true }), "")).toBe(false)
  })
})

describe("the built-in profiles", () => {
  it("default mirrors the app's shipped bindings exactly", () => {
    expect(DEFAULT_SHORTCUTS["command-palette"]).toBe("Ctrl+K")
    expect(DEFAULT_SHORTCUTS.search).toBe("/")
    expect(DEFAULT_SHORTCUTS["shortcuts-help"]).toBe("?")
    expect(DEFAULT_SHORTCUTS["quiz-next"]).toBe("ArrowRight")
    expect(DEFAULT_SHORTCUTS["quiz-prev"]).toBe("ArrowLeft")
    expect(DEFAULT_SHORTCUTS["escape-overlay"]).toBe("Escape")
    // the toggles ship unbound — honest, they are palette actions
    expect(DEFAULT_SHORTCUTS["voice-toggle"]).toBe("")
    expect(DEFAULT_SHORTCUTS["theme-flip"]).toBe("")
    expect(DEFAULT_SHORTCUTS["labels-toggle"]).toBe("")
  })

  it("leftHanded moves the combos onto right-hand keys, vim keeps Ctrl+K as an alternate", () => {
    expect(LEFT_HANDED_SHORTCUTS["command-palette"]).toBe("Ctrl+;")
    expect(LEFT_HANDED_SHORTCUTS.search).toBe("'")
    expect(LEFT_HANDED_SHORTCUTS["shortcuts-help"]).toBe("?")
    expect(VIM_SHORTCUTS["command-palette"]).toBe(": | Ctrl+K")
    expect(VIM_SHORTCUTS["quiz-next"]).toBe("l | ArrowRight")
    expect(VIM_SHORTCUTS["quiz-prev"]).toBe("h | ArrowLeft")
  })
})

describe("ActiveBindings + the persistence", () => {
  let sc: ShortcutsModule

  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
    sc = await import("@/lib/shortcuts")
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("resolves the default profile, then swaps profiles wholesale", () => {
    expect(sc.ActiveBindings()["command-palette"]).toBe("Ctrl+K")
    sc.SetActiveProfile("vim")
    expect(sc.ActiveBindings()["command-palette"]).toBe(": | Ctrl+K")
    expect(sc.ActiveBindings()["quiz-next"]).toBe("l | ArrowRight")
    sc.SetActiveProfile("leftHanded")
    expect(sc.ActiveBindings()["command-palette"]).toBe("Ctrl+;")
    // an unknown profile id falls back to default honestly
    sc.SetActiveProfile("nope")
    expect(sc.ActiveBindings()["command-palette"]).toBe("Ctrl+K")
  })

  it("stacks custom overrides over the chosen profile and resets them", () => {
    sc.SetCustomBinding("default", "voice-toggle", "Ctrl+M")
    expect(sc.ActiveBindings()["voice-toggle"]).toBe("Ctrl+M")
    expect(sc.MatchesShortcut(key({ key: "m", ctrlKey: true }), "voice-toggle")).toBe(true)
    // an override survives a SaveShortcutConfig round trip through the store
    expect(sc.ActiveBindings(sc.LoadShortcutConfig())["voice-toggle"]).toBe("Ctrl+M")
    // removing the override restores the built-in (empty for the toggles)
    sc.SetCustomBinding("default", "voice-toggle", "")
    expect(sc.ActiveBindings()["voice-toggle"]).toBe("")
    // per-profile isolation: a vim override never touches default
    sc.SetCustomBinding("vim", "search", "Ctrl+P")
    expect(sc.ActiveBindings({ profileId: "vim", custom: sc.LoadShortcutConfig().custom }).search).toBe("Ctrl+P")
    sc.SetActiveProfile("default")
    expect(sc.ActiveBindings().search).toBe("/")
    sc.ClearProfileCustom("vim")
    expect(sc.LoadShortcutConfig().custom.vim).toBeUndefined()
  })

  it("defends against a corrupted store (unknown profiles, wrong shapes)", () => {
    localStorage.setItem(sc.SHORTCUT_PROFILE_KEY, "{corrupt")
    expect(sc.LoadShortcutConfig()).toEqual({ profileId: "default", custom: {} })
    localStorage.setItem(
      sc.SHORTCUT_PROFILE_KEY,
      JSON.stringify({ profileId: "vim", custom: { vim: { search: "Ctrl+P", bogus: "x", "command-palette": 7 } } }),
    )
    const config = sc.LoadShortcutConfig()
    expect(config.profileId).toBe("vim")
    expect(config.custom.vim?.search).toBe("Ctrl+P")
    expect((config.custom.vim as Record<string, unknown>).bogus).toBeUndefined()
    expect((config.custom.vim as Record<string, unknown>)["command-palette"]).toBeUndefined()
  })

  it("FindsMatchingAction dispatches the event to its action", () => {
    expect(sc.FindMatchingAction(key({ key: "k", ctrlKey: true }))).toBe("command-palette")
    expect(sc.FindMatchingAction(key({ key: "/" }))).toBe("search")
    expect(sc.FindMatchingAction(key({ key: "?" }))).toBe("shortcuts-help")
    expect(sc.FindMatchingAction(key({ key: "x" }))).toBeNull()
    sc.SetActiveProfile("leftHanded")
    expect(sc.FindMatchingAction(key({ key: "k", ctrlKey: true }))).toBeNull()
    expect(sc.FindMatchingAction(key({ key: ";", ctrlKey: true }))).toBe("command-palette")
  })
})

describe("BuildBindingFromEvent — the customize-row capture", () => {
  it("stores combos, shifted glyphs as their own character, and named keys", async () => {
    vi.resetModules()
    expect(BuildBindingFromEvent(key({ key: "k", ctrlKey: true }))).toBe("Ctrl+k")
    expect(BuildBindingFromEvent(key({ key: "?", shiftKey: true }))).toBe("?")
    expect(BuildBindingFromEvent(key({ key: "ArrowRight" }))).toBe("ArrowRight")
    expect(BuildBindingFromEvent(key({ key: "ArrowRight", shiftKey: true }))).toBe("Shift+ArrowRight")
    expect(BuildBindingFromEvent(key({ key: "Escape" }))).toBe("Escape")
    // a bare modifier press is nothing to bind yet
    expect(BuildBindingFromEvent(key({ key: "Control", ctrlKey: true }))).toBe("")
  })
})

describe("SubscribeShortcuts — the live change notification", () => {
  it("fires when the config changes", async () => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
    const sc: ShortcutsModule = await import("@/lib/shortcuts")
    const seen: number[] = []
    const stop = sc.SubscribeShortcuts(() => seen.push(1))
    sc.SetActiveProfile("vim")
    sc.SetCustomBinding("vim", "search", "Ctrl+P")
    expect(seen.length).toBeGreaterThanOrEqual(2)
    stop()
    sc.SetActiveProfile("default")
    expect(seen.length).toBe(2)
    vi.unstubAllGlobals()
  })
})
