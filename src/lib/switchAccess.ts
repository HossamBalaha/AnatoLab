import { useEffect } from "react"
import { useThemeStore } from "@/stores/theme"

/**
 * Switch control — the single-switch scanning accessibility profile
 * (A11Y): a highlight ring walks the page's interactive elements on a
 * timer and ONE switch action — Space/Enter, a click on the floating
 * on-screen switch button, or a gaze dwell on the highlight itself —
 * activates the highlighted control. Escape exits the profile.
 *
 * The pure ordering and timing state machine (advanceIndex / visibleOrder /
 * nextScanState) is kept free of DOM so it is unit-testable; the DOM
 * gathering (collectCandidates / isCandidateVisible) is a thin wrapper, and
 * the global runtime is an imperative singleton that outlives the settings
 * tab that armed it.
 */

/** The interactive-element selector the scanner walks (DOM order). */
export const SCAN_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ")

/** The scanner's timing states: off, sweeping, or paused (just activated —
 *  the sweep resumes on the next tick so the user can watch the result). */
export type ScanState = "off" | "scanning" | "paused"

/** The events of the single-switch state machine. */
export type ScanEvent = "start" | "stop" | "tick" | "activate"

/** Pure transition table of the scanning state machine. */
export function nextScanState(state: ScanState, event: ScanEvent): ScanState {
  if (state === "off") return event === "start" ? "scanning" : "off"
  if (event === "stop") return "off"
  // an activation pauses the sweep so its result stays on screen; the next
  // tick resumes it
  if (event === "activate") return "paused"
  // a tick while paused resumes the sweep; a tick while scanning advances
  return "scanning"
}

/** Pure wrap-around advance: the next index in a list of `len` items
 *  (starting at -1 meaning "before the first"). */
export function advanceIndex(len: number, cur: number): number {
  if (len <= 0) return -1
  return (cur + 1) % len
}

/** Pure visibility-aware ordering: keeps the items the injected predicate
 *  marks visible, in their original order. */
export function visibleOrder<T>(items: T[], isVisible: (item: T) => boolean): T[] {
  return items.filter(isVisible)
}

/** True when the element is actually rendered (occupies layout space and is
 *  not visibility:hidden) — the candidate filter of the sweep. */
export function isCandidateVisible(el: Element): boolean {
  try {
    if (el.getClientRects().length === 0) return false
    const style = window.getComputedStyle(el)
    if (style.visibility === "hidden" || style.display === "none") return false
    return style.pointerEvents !== "none" || el.tagName === "INPUT" || el.tagName === "SELECT"
  } catch {
    return false
  }
}

/** Gather the sweep's candidates under `root` in DOM order — interactive
 *  elements that are visible and outside this runtime's own chrome. */
export function collectCandidates(root: ParentNode | null): Element[] {
  if (!root || typeof root.querySelectorAll !== "function") return []
  let found: Element[]
  try {
    found = Array.from(root.querySelectorAll(SCAN_SELECTOR))
  } catch {
    return []
  }
  return visibleOrder(found, (el) => {
    // the runtime's own chrome (the floating switch, the highlight overlay)
    // must never scan itself
    if (el.closest("[data-al-switch-chrome]") != null) return false
    return isCandidateVisible(el)
  })
}

/** The accessible label of a swept element — what the highlight chip and the
 *  live region announce. */
export function candidateLabel(el: Element): string {
  const html = el as HTMLElement
  const aria = html.getAttribute("aria-label")
  if (aria) return aria
  const labelledby = html.getAttribute("aria-labelledby")
  if (labelledby) {
    const names = labelledby
      .split(/\s+/)
      .map((id) => html.ownerDocument?.getElementById(id)?.textContent?.trim())
      .filter(Boolean)
    if (names.length > 0) return names.join(" ")
  }
  const text = html.textContent?.trim()
  if (text) return text.slice(0, 60)
  const title = html.getAttribute("title")
  if (title) return title
  return html.tagName.toLowerCase()
}

/** The single-switch state machine + sweep cursor — the testable heart of
 *  the runtime. The DOM runtime below drives it with ticks and switch
 *  actions. */
export class SwitchScanner {
  state: ScanState = "off"
  index = -1
  private readonly onHighlight: (el: Element | null) => void

  constructor(onHighlight: (el: Element | null) => void = () => undefined) {
    this.onHighlight = onHighlight
  }

  private candidates(): Element[] {
    // the sweep runs inside the app's main surface (the #root React tree)
    const root = typeof document === "undefined" ? null : (document.getElementById("root") ?? document.body)
    return collectCandidates(root)
  }

  /** Arm the sweep (a no-op when already running). */
  start(): void {
    this.state = nextScanState(this.state, "start")
    this.index = -1
    this.tick()
  }

  /** Disarm the sweep and drop the highlight. */
  stop(): void {
    this.state = nextScanState(this.state, "stop")
    this.index = -1
    this.onHighlight(null)
  }

  /** One sweep step: advance to the next visible interactive element. */
  tick(): void {
    if (this.state === "off") return
    this.state = nextScanState(this.state, "tick")
    const list = this.candidates()
    this.index = advanceIndex(list.length, this.index)
    this.onHighlight(this.index >= 0 ? (list[this.index] ?? null) : null)
  }

  /** The switch action: activate the highlighted element and pause the sweep
   *  for one step so the result stays on screen. Returns the activated
   *  element (null when nothing was highlighted). */
  activate(): Element | null {
    if (this.state === "off") return null
    const list = this.candidates()
    const el = this.index >= 0 ? (list[this.index] ?? null) : null
    if (!el) return null
    this.state = nextScanState(this.state, "activate")
    this.onHighlight(el)
    return el
  }
}

/* ——— the global runtime ——————————————————————————————————————————
   An imperative singleton: the floating switch button, the highlight ring
   overlay and the live region live directly under <body> (like ModalPortal
   overlays) so they survive the settings tab that armed the profile. */

const chrome = { root: null as HTMLDivElement | null, scanner: null as SwitchScanner | null, timer: 0 as unknown as number, live: null as HTMLDivElement | null, label: null as HTMLDivElement | null, active: false }

function announce(text: string): void {
  if (!chrome.live) return
  chrome.live.textContent = text
}

/** Draw (or clear) the 3px highlight ring + name chip over the element. */
function paintHighlight(el: Element | null): void {
  const root = chrome.root
  const label = chrome.label
  if (!root || !label) return
  if (!el) {
    root.style.display = "none"
    label.style.display = "none"
    return
  }
  const rect = (el as HTMLElement).getBoundingClientRect()
  // the ring rides the element's box with breathing room for the 3px stroke
  root.style.display = "block"
  root.style.left = `${rect.left - 3}px`
  root.style.top = `${rect.top - 3}px`
  root.style.width = `${rect.width + 6}px`
  root.style.height = `${rect.height + 6}px`
  label.style.display = "block"
  label.style.left = `${Math.max(8, Math.min(window.innerWidth - 220, rect.left))}px`
  label.style.top = `${Math.max(8, rect.top - 34)}px`
  label.textContent = candidateLabel(el)
}

/** The switch action from any input path (key, floating button, gaze). */
function switchAction(): void {
  const el = chrome.scanner?.activate()
  if (!el) return
  const html = el as HTMLElement
  try {
    html.scrollIntoView({ block: "nearest", inline: "nearest" })
    html.focus({ preventScroll: true })
    html.click()
  } catch {
    /* exotic elements reject focus — the click still lands */
  }
  announce(candidateLabel(el))
  // a short pause lets the activation's result paint before the sweep resumes
  const scanner = chrome.scanner
  if (scanner) window.setTimeout(() => {
    if (chrome.active && scanner.state !== "off") scanner.tick()
  }, 900)
}

function onKeyDown(e: KeyboardEvent): void {
  if (!chrome.active) return
  const target = e.target as HTMLElement | null
  const typing = target != null && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
  if (e.key === "Escape") {
    e.preventDefault()
    stopSwitchAccess()
    useThemeStore.getState().setPref("switchAccess", false)
    return
  }
  // the single switch: Space or Enter anywhere outside a text field
  if (!typing && (e.key === " " || e.key === "Spacebar" || e.key === "Enter")) {
    e.preventDefault()
    switchAction()
  }
}

function buildChrome(): void {
  if (chrome.root) return
  const root = document.createElement("div")
  root.dataset.alSwitchChrome = ""
  root.setAttribute("aria-hidden", "true")
  Object.assign(root.style, {
    position: "fixed",
    display: "none",
    zIndex: "80",
    borderRadius: "10px",
    border: "3px solid var(--ring)",
    boxShadow: "0 0 0 1px var(--bg)",
    pointerEvents: "none",
  } satisfies Partial<CSSStyleDeclaration>)

  const label = document.createElement("div")
  label.dataset.alSwitchChrome = ""
  label.setAttribute("aria-hidden", "true")
  Object.assign(label.style, {
    position: "fixed",
    display: "none",
    zIndex: "80",
    maxWidth: "220px",
    padding: "4px 10px",
    borderRadius: "8px",
    border: "1.5px solid var(--line)",
    background: "var(--surface)",
    color: "var(--ink)",
    font: "700 12px/1.3 system-ui, sans-serif",
    pointerEvents: "none",
  } satisfies Partial<CSSStyleDeclaration>)

  // the floating on-screen switch — the large always-reachable activation
  // pad (mouse, touch and eye-gaze users all drive the sweep through it);
  // it doubles as a gaze target for dwell selection
  const pad = document.createElement("button")
  pad.type = "button"
  pad.dataset.alSwitchChrome = ""
  pad.dataset.gazeTarget = ""
  pad.textContent = "⏿"
  pad.setAttribute("aria-label", "Switch")
  Object.assign(pad.style, {
    position: "fixed",
    left: "50%",
    bottom: "18px",
    transform: "translateX(-50%)",
    zIndex: "81",
    width: "64px",
    height: "64px",
    borderRadius: "50%",
    border: "3px solid var(--primary)",
    background: "var(--surface)",
    color: "var(--primary)",
    font: "900 24px/1 system-ui, sans-serif",
    cursor: "pointer",
    boxShadow: "var(--shadow)",
  } satisfies Partial<CSSStyleDeclaration>)
  pad.addEventListener("click", () => switchAction())

  const live = document.createElement("div")
  live.setAttribute("aria-live", "polite")
  live.setAttribute("role", "status")
  Object.assign(live.style, {
    position: "fixed",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
  } satisfies Partial<CSSStyleDeclaration>)

  document.body.append(root, label, pad, live)
  chrome.root = root
  chrome.label = label
  chrome.live = live
}

function teardownChrome(): void {
  for (const node of [chrome.root, chrome.label]) {
    node?.remove()
  }
  chrome.root = null
  chrome.label = null
  chrome.live?.remove()
  chrome.live = null
  // the floating pad dies with the runtime
  document.querySelectorAll("[data-al-switch-chrome]").forEach((n) => n.remove())
}

/** Arm the single-switch scanning profile (idempotent). */
export function startSwitchAccess(intervalMs = 1200): void {
  if (chrome.active) return
  buildChrome()
  chrome.active = true
  const scanner = new SwitchScanner((el) => paintHighlight(el))
  chrome.scanner = scanner
  scanner.start()
  chrome.timer = window.setInterval(() => {
    if (chrome.scanner?.state === "scanning") chrome.scanner.tick()
  }, Math.max(400, intervalMs))
  window.addEventListener("keydown", onKeyDown, true)
  announce("Switch control on")
}

/** Disarm the profile and clear every highlight. */
export function stopSwitchAccess(): void {
  if (!chrome.active) return
  window.clearInterval(chrome.timer)
  window.removeEventListener("keydown", onKeyDown, true)
  chrome.scanner?.stop()
  chrome.scanner = null
  chrome.active = false
  teardownChrome()
}

/** Whether the scanning profile is currently armed. */
export function isSwitchAccessActive(): boolean {
  return chrome.active
}

/**
 * SwitchControlRuntime — the React control surface mounted from the
 * Accessibility tab. The runtime itself is a global singleton (the floating
 * pad and highlight ring must survive this tab unmounting), so this
 * component only syncs the persisted preference to it — deliberately
 * WITHOUT an unmount cleanup, so browsing away from the settings tab never
 * disarms the profile mid-session.
 */
export function SwitchControlRuntime(): null {
  const on = useThemeStore((s) => s.switchAccess)
  const intervalMs = useThemeStore((s) => s.switchIntervalMs)
  useEffect(() => {
    if (on) startSwitchAccess(intervalMs)
    else stopSwitchAccess()
    // re-run on preference changes only — no cleanup on unmount by design
     
  }, [on, intervalMs])
  return null
}
