/**
 * shortcuts.ts — the central keyboard-shortcut registry (KEY-PROFILES).
 *
 * One registry owns every global keyboard action the app exposes — the
 * command palette, the search focus, the cheatsheet, the quiz navigation
 * — so the bindings live in ONE place instead of being re-hardcoded in
 * every listener. Built-in profiles ship the app's current defaults, a
 * one-right-hand profile and a vim profile; every action can be remapped
 * per profile and the choice persists on this device
 * ("al-shortcut-profile").
 *
 * The binding grammar (the machine form the matcher reads):
 *   "Ctrl+K"   — Ctrl OR ⌘ (normalized across platforms) + a key
 *   "?"        — a literal event.key (Shift rides inside the character)
 *   "A | B"    — alternates: either binding fires the action
 * The matcher is PURE over the event's key + modifier flags, so it unit-
 * tests without a DOM; the typing guard (never fire while an input has
 * focus) stays with the caller, exactly where it lives today.
 */

/** Every keyboard action the registry knows. */
export type ShortcutAction =
  | "command-palette"
  | "search"
  | "shortcuts-help"
  | "voice-toggle"
  | "theme-flip"
  | "labels-toggle"
  | "quiz-next"
  | "quiz-prev"
  | "escape-overlay"

/** The registry's iteration order (the cheatsheet's row order). */
export const SHORTCUT_ACTIONS: ShortcutAction[] = [
  "command-palette",
  "search",
  "shortcuts-help",
  "voice-toggle",
  "theme-flip",
  "labels-toggle",
  "quiz-next",
  "quiz-prev",
  "escape-overlay",
]

/** One profile: an id, a human label key and one binding per action. */
export interface ShortcutProfile {
  id: string
  labelKey: string
  bindings: Record<ShortcutAction, string>
}

/** The i18n key of every action's row label. The palette / search / help
 *  rows reuse the keys the shipped cheatsheet already carries. */
export const ShortcutActionLabelKeys: Record<ShortcutAction, string> = {
  "command-palette": "nav.searchShortcut",
  search: "settings.shortcuts.filter",
  "shortcuts-help": "settings.shortcuts.cheats",
  "voice-toggle": "platform.shortcuts.actionVoice",
  "theme-flip": "palette.themeFlip",
  "labels-toggle": "palette.toggleLabels",
  "quiz-next": "settings.shortcuts.stepNext",
  "quiz-prev": "settings.shortcuts.stepPrev",
  "escape-overlay": "platform.shortcuts.actionEscape",
}

// ——— the built-in profiles —————————————————————————————————————————

/** The app's current bindings, exactly as TopBar and the quiz pages ship
 *  them: Ctrl/⌘+K opens the palette, "/" focuses search, "?" opens the
 *  cheatsheet, the arrows walk quiz cards, Escape closes overlays. The
 *  voice / theme / labels toggles have NO global binding today (they are
 *  palette actions and floating buttons) — the registry keeps them honest
 *  with empty defaults a custom profile may fill. */
export const DEFAULT_SHORTCUTS: Record<ShortcutAction, string> = {
  "command-palette": "Ctrl+K",
  search: "/",
  "shortcuts-help": "?",
  "voice-toggle": "",
  "theme-flip": "",
  "labels-toggle": "",
  "quiz-next": "ArrowRight",
  "quiz-prev": "ArrowLeft",
  "escape-overlay": "Escape",
}

/** One right hand reaches every global action: the left-leaning Ctrl+K
 *  combo moves to Ctrl+; , the search focus moves from the centre-line
 *  "/" to the right-hand apostrophe, and everything already right-hand
 *  (the "?" cheatsheet, the arrows, Escape) stays put. */
export const LEFT_HANDED_SHORTCUTS: Record<ShortcutAction, string> = {
  ...DEFAULT_SHORTCUTS,
  "command-palette": "Ctrl+;",
  search: "'",
}

/** The vim profile: ":" opens the palette (Ctrl/⌘+K kept as an
 *  alternate), h / l walk the quiz cards the way the arrows do today,
 *  "/" still focuses search and "?" still opens the cheatsheet. Only
 *  actions that really exist in the app are mapped. */
export const VIM_SHORTCUTS: Record<ShortcutAction, string> = {
  ...DEFAULT_SHORTCUTS,
  "command-palette": ": | Ctrl+K",
  "quiz-next": "l | ArrowRight",
  "quiz-prev": "h | ArrowLeft",
}

/** The built-in profile catalog (the switcher's order). */
export const BUILT_IN_PROFILES: ShortcutProfile[] = [
  { id: "default", labelKey: "platform.shortcuts.profileDefault", bindings: { ...DEFAULT_SHORTCUTS } },
  { id: "leftHanded", labelKey: "platform.shortcuts.profileLeftHanded", bindings: { ...LEFT_HANDED_SHORTCUTS } },
  { id: "vim", labelKey: "platform.shortcuts.profileVim", bindings: { ...VIM_SHORTCUTS } },
]

// ——— the persisted config (localStorage "al-shortcut-profile") ——————

/** What persists on this device: the active profile plus the per-profile
 *  custom overrides the Customize rows wrote. */
export interface ShortcutConfig {
  profileId: string
  custom: Record<string, Partial<Record<ShortcutAction, string>>>
}

/** The localStorage key of the shortcut config. */
export const SHORTCUT_PROFILE_KEY = "al-shortcut-profile"

/** Load the stored config (defensive: any unknown shape falls back to the
 *  default profile with no overrides). */
export function LoadShortcutConfig(): ShortcutConfig {
  try {
    const raw = localStorage.getItem(SHORTCUT_PROFILE_KEY)
    if (!raw) return { profileId: "default", custom: {} }
    const parsed = JSON.parse(raw) as Partial<ShortcutConfig>
    const custom: ShortcutConfig["custom"] = {}
    if (parsed != null && typeof parsed === "object" && parsed.custom != null && typeof parsed.custom === "object") {
      for (const [profileId, overrides] of Object.entries(parsed.custom)) {
        if (overrides == null || typeof overrides !== "object") continue
        const clean: Partial<Record<ShortcutAction, string>> = {}
        for (const action of SHORTCUT_ACTIONS) {
          const v = (overrides as Record<string, unknown>)[action]
          if (typeof v === "string") clean[action] = v
        }
        custom[profileId] = clean
      }
    }
    return {
      profileId: typeof parsed?.profileId === "string" && BUILT_IN_PROFILES.some((p) => p.id === parsed.profileId)
        ? parsed.profileId
        : "default",
      custom,
    }
  } catch {
    return { profileId: "default", custom: {} }
  }
}

/** Persist the config (best-effort — private mode keeps the session copy). */
export function SaveShortcutConfig(config: ShortcutConfig): void {
  try {
    localStorage.setItem(SHORTCUT_PROFILE_KEY, JSON.stringify(config))
  } catch {
    /* private mode / quota — the session copy still works */
  }
  notifyShortcuts()
}

// ——— the resolver + the matcher ———————————————————————————————————

/** The active profile's bindings, with the profile's custom overrides
 *  merged over the built-ins. Pure — reads the current config each call
 *  so a profile switch applies on the very next keydown. */
export function ActiveBindings(config: ShortcutConfig = LoadShortcutConfig()): Record<ShortcutAction, string> {
  const profile = BUILT_IN_PROFILES.find((p) => p.id === config.profileId) ?? BUILT_IN_PROFILES[0]!
  const overrides = config.custom[profile.id] ?? {}
  const bindings = { ...profile.bindings }
  for (const action of SHORTCUT_ACTIONS) {
    const custom = overrides[action]
    if (custom != null) bindings[action] = custom
  }
  return bindings
}

/** The minimal event surface the matcher needs (a plain KeyboardEvent or
 *  a hand-built test double). */
export interface ShortcutEventShape {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
}

/** Match one binding string against an event — the grammar's single
 *  normalization point ("Ctrl" means Ctrl OR ⌘ on every platform, and
 *  single characters compare case-insensitively so K and k are one key). */
export function MatchesBinding(event: ShortcutEventShape, binding: string): boolean {
  for (const alt of binding.split("|").map((s) => s.trim()).filter((s) => s.length > 0)) {
    const parts = alt.split("+").map((s) => s.trim()).filter((s) => s.length > 0)
    const key = parts[parts.length - 1] ?? ""
    if (key.length === 0) continue
    const wantsCtrl = parts.includes("Ctrl")
    const wantsShift = parts.includes("Shift")
    const wantsAlt = parts.includes("Alt")
    const hasCtrl = event.ctrlKey || event.metaKey
    if (wantsCtrl !== hasCtrl) continue
    if (wantsAlt !== event.altKey) continue
    const eventKey = event.key
    // a shifted printable glyph ("?", "!") carries its Shift inside the
    // character — the binding matches on the character alone
    let keyMatch: boolean
    if (key.length === 1) {
      keyMatch = eventKey.toLowerCase() === key.toLowerCase()
    } else if (key === "Escape" && eventKey === "Esc") {
      // old browsers report the bare "Esc"
      keyMatch = true
    } else {
      keyMatch = eventKey === key
    }
    if (!keyMatch) continue
    if (wantsShift && key.length > 1 && !event.shiftKey) continue
    if (!wantsShift && key.length > 1 && event.shiftKey) continue
    return true
  }
  return false
}

/** Does this event fire the given action under the ACTIVE profile? The
 *  typing guard (an input with focus) stays with the caller. */
export function MatchesShortcut(event: ShortcutEventShape, action: ShortcutAction): boolean {
  const binding = ActiveBindings()[action] ?? ""
  if (binding.length === 0) return false
  return MatchesBinding(event, binding)
}

/** Which action (if any) this event fires under the active profile — the
 *  single-dispatch helper a future centralized listener can build on. */
export function FindMatchingAction(event: ShortcutEventShape): ShortcutAction | null {
  const bindings = ActiveBindings()
  for (const action of SHORTCUT_ACTIONS) {
    if (bindings[action] != null && bindings[action].length > 0 && MatchesBinding(event, bindings[action])) {
      return action
    }
  }
  return null
}

// ——— the customize-row helpers —————————————————————————————————————

/** Turn a keypress into the binding string the registry stores: combos
 *  keep their modifiers ("Ctrl+K"), a shifted printable glyph stores its
 *  own character ("?" — the Shift is inside it), and bare modifier
 *  presses answer "" (nothing to bind yet). */
export function BuildBindingFromEvent(event: ShortcutEventShape): string {
  if (event.key === "Control" || event.key === "Shift" || event.key === "Alt" || event.key === "Meta") return ""
  const parts: string[] = []
  if (event.ctrlKey || event.metaKey) parts.push("Ctrl")
  if (event.altKey) parts.push("Alt")
  if (event.shiftKey && event.key.length > 1) parts.push("Shift")
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  parts.push(key)
  return parts.join("+")
}

/** Write one custom override into the given profile (the Customize rows).
 *  An empty binding REMOVES the action from the profile (restores the
 *  built-in). */
export function SetCustomBinding(profileId: string, action: ShortcutAction, binding: string): ShortcutConfig {
  const config = LoadShortcutConfig()
  const overrides = { ...(config.custom[profileId] ?? {}) }
  if (binding.length === 0) delete overrides[action]
  else overrides[action] = binding
  const next: ShortcutConfig = { ...config, custom: { ...config.custom, [profileId]: overrides } }
  SaveShortcutConfig(next)
  return next
}

/** Switch the active profile (persisted immediately). */
export function SetActiveProfile(profileId: string): ShortcutConfig {
  const config = LoadShortcutConfig()
  const next: ShortcutConfig = { ...config, profileId: BUILT_IN_PROFILES.some((p) => p.id === profileId) ? profileId : "default" }
  SaveShortcutConfig(next)
  return next
}

/** Clear every custom override of one profile (the profile's own
 *  "reset customizations" affordance). */
export function ClearProfileCustom(profileId: string): ShortcutConfig {
  const config = LoadShortcutConfig()
  const custom = { ...config.custom }
  delete custom[profileId]
  const next: ShortcutConfig = { ...config, custom }
  SaveShortcutConfig(next)
  return next
}

/** The display form of a binding — "Ctrl" prints as the platform-honest
 *  "Ctrl / ⌘" and alternates split onto their own chips. */
export function DisplayBinding(binding: string): string[] {
  return binding
    .split("|")
    .map((alt) => alt.trim())
    .filter((alt) => alt.length > 0)
    .map((alt) => alt.replace(/\bCtrl\b/g, "Ctrl / ⌘"))
}

// ——— the change notification (the overlay re-renders live) ——————————

/** The live subscribers of config changes. */
const shortcutListeners = new Set<() => void>()

/** Subscribe to profile / binding changes (the ShortcutsOverlay's live
 *  table). Returns the unsubscribe function. */
export function SubscribeShortcuts(cb: () => void): () => void {
  shortcutListeners.add(cb)
  return () => {
    shortcutListeners.delete(cb)
  }
}

/** Push the change to every subscriber. */
function notifyShortcuts(): void {
  for (const cb of [...shortcutListeners]) {
    try {
      cb()
    } catch {
      /* a broken subscriber never breaks the registry */
    }
  }
}
