import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * tests/a11y-announcer.spec.ts — the dedicated aria-live focus feed's unit
 * cover: the ~120 ms debounce (a burst of re-selections collapses to the
 * newest), the al-focus-announce window event's payload, the consecutive
 * duplicate suppression, the consume/peek contract and the silent no-op
 * outside a window (node, SSR).
 */

/** The freshly imported module type (each test re-imports after resetModules). */
type FocusAnnouncerModule = typeof import("@/lib/a11y/focusAnnouncer")

/** The announcement payloads the event carried. */
type Detail = { sid: string; name: string }

describe("focus announcer", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    vi.stubGlobal("window", new EventTarget())
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("debounces a burst of selections into ONE event carrying the newest", async () => {
    const fa: FocusAnnouncerModule = await import("@/lib/a11y/focusAnnouncer")
    const seen: Detail[] = []
    window.addEventListener("al-focus-announce", (e) => {
      seen.push((e as CustomEvent<Detail>).detail)
    })
    fa.AnnounceFocus("heart", "Heart")
    fa.AnnounceFocus("left-ventricle", "Left ventricle")
    fa.AnnounceFocus("aorta", "Aorta")
    // before the debounce window elapses nothing has fired
    expect(seen).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(130)
    expect(seen).toHaveLength(1)
    expect(seen[0]).toEqual({ sid: "aorta", name: "Aorta" })
  })

  it("fires the event after the debounce window even without a follow-up", async () => {
    const fa: FocusAnnouncerModule = await import("@/lib/a11y/focusAnnouncer")
    const seen: Detail[] = []
    window.addEventListener("al-focus-announce", (e) => {
      seen.push((e as CustomEvent<Detail>).detail)
    })
    fa.AnnounceFocus("heart", "Heart")
    expect(seen).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(130)
    expect(seen).toEqual([{ sid: "heart", name: "Heart" }])
  })

  it("never re-fires a consecutive identical announcement (no live-region chatter)", async () => {
    const fa: FocusAnnouncerModule = await import("@/lib/a11y/focusAnnouncer")
    const seen: Detail[] = []
    window.addEventListener("al-focus-announce", (e) => {
      seen.push((e as CustomEvent<Detail>).detail)
    })
    fa.AnnounceFocus("heart", "Heart")
    await vi.advanceTimersByTimeAsync(130)
    expect(seen).toHaveLength(1)
    // re-selecting the SAME structure re-arms the debounce but the
    // deduplicated dispatch drops it — a screen reader must not hear
    // "Heart — focused" twice for one logical focus
    fa.AnnounceFocus("heart", "Heart")
    await vi.advanceTimersByTimeAsync(130)
    expect(seen).toHaveLength(1)
    // a DIFFERENT structure still lands
    fa.AnnounceFocus("lungs", "Lungs")
    await vi.advanceTimersByTimeAsync(130)
    expect(seen).toHaveLength(2)
    expect(seen[1]).toEqual({ sid: "lungs", name: "Lungs" })
  })

  it("ConsumeFocusAnnouncement hands over the newest once, then reads null", async () => {
    const fa: FocusAnnouncerModule = await import("@/lib/a11y/focusAnnouncer")
    // nothing announced yet — a late-mounting consumer reads null
    expect(fa.ConsumeFocusAnnouncement()).toBeNull()
    fa.AnnounceFocus("kidney", "Kidney")
    await vi.advanceTimersByTimeAsync(130)
    expect(fa.ConsumeFocusAnnouncement()).toEqual({ sid: "kidney", name: "Kidney" })
    // the consume is destructive — a second consumer does not replay it
    expect(fa.ConsumeFocusAnnouncement()).toBeNull()
    // the peek is the non-destructive probe
    fa.AnnounceFocus("ureter", "Ureter")
    await vi.advanceTimersByTimeAsync(130)
    expect(fa.PeekFocusAnnouncement()).toEqual({ sid: "ureter", name: "Ureter" })
    expect(fa.PeekFocusAnnouncement()).toEqual({ sid: "ureter", name: "Ureter" })
    expect(fa.ConsumeFocusAnnouncement()).toEqual({ sid: "ureter", name: "Ureter" })
  })

  it("is a silent no-op without a window (node / server-side rendering)", async () => {
    vi.unstubAllGlobals()
    vi.stubGlobal("window", undefined)
    const fa: FocusAnnouncerModule = await import("@/lib/a11y/focusAnnouncer")
    expect(() => fa.AnnounceFocus("heart", "Heart")).not.toThrow()
    expect(fa.ConsumeFocusAnnouncement()).toBeNull()
  })

  it("drops an empty sid instead of announcing nothing-at-all", async () => {
    const fa: FocusAnnouncerModule = await import("@/lib/a11y/focusAnnouncer")
    const seen: Detail[] = []
    window.addEventListener("al-focus-announce", (e) => {
      seen.push((e as CustomEvent<Detail>).detail)
    })
    fa.AnnounceFocus("", "Nothing")
    await vi.advanceTimersByTimeAsync(130)
    expect(seen).toHaveLength(0)
  })
})

describe("mobile haptic channel (audioHaptics)", () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("vibrates the given pattern only while the channel is armed", async () => {
    const pulses: (number | number[])[] = []
    vi.stubGlobal("navigator", {
      vibrate: (p: number | number[]) => {
        pulses.push(p)
        return true
      },
    })
    const ah = await import("@/lib/audioHaptics")
    // the channel is armed by default
    expect(ah.HapticsEnabled()).toBe(true)
    ah.MobileHapticPulse([30])
    ah.MobileHapticPulse(12)
    expect(pulses).toEqual([[30], 12])
    // muting silences it completely — haptics are their own channel
    ah.SetHapticsEnabled(false)
    expect(ah.HapticsEnabled()).toBe(false)
    ah.MobileHapticPulse([30])
    expect(pulses).toHaveLength(2)
    ah.SetHapticsEnabled(true)
    ah.MobileHapticPulse(12)
    expect(pulses).toHaveLength(3)
  })

  it("no-ops safely where navigator.vibrate is missing (desktops, iOS)", async () => {
    vi.stubGlobal("navigator", {})
    const ah = await import("@/lib/audioHaptics")
    expect(() => ah.MobileHapticPulse([30])).not.toThrow()
    expect(() => ah.MobileHapticPulse(12)).not.toThrow()
  })
})
