import { create } from 'zustand'
import {
  isVoiceStyle, setSpeechPauses, setSpeechPitch, setSpeechRate, setSpeechStyle,
  setSpeechVolume, setVoiceURI, type VoiceStyle,
} from '@/lib/speech'
import { customThemeVars } from '@/lib/color'

export type { VoiceStyle }

/**
 * UI preferences store — themes, font pairing, the custom accent,
 * accessibility, reading voice and the 3D body-model setting, persisted to
 * localStorage under `al-prefs` (legacy keys `al-theme` and the pre-refresh
 * `al-prefs` are migrated). Applied to <html> as data-theme / data-font /
 * utility classes so Tailwind, the inlined diagram SVGs (CSS variables) and
 * the custom accent (inline variables) all follow along.
 *
 * The colour-blind-safe 3D palette is switched by Viewer3D (which owns the
 * three.js materials) — keeps three.js out of this module and the entry
 * chunk entirely.
 */

export type ThemeId =
  | 'minimal' | 'paperwhite' | 'clinical' | 'sepia' | 'arctic' | 'mono' | 'coffee' | 'news' | 'contrast' | 'eink'
  | 'night' | 'forest' | 'sunset' | 'ocean'
  | 'cyberpunk' | 'matrix' | 'monokai' | 'github-dark' | 'retro-arcade'
  | 'solarized-light' | 'solarized-dark'
  | 'aurora' | 'dracula' | 'nord' | 'sakura' | 'dune'
  | 'custom'
export type Scheme = 'light' | 'dark'
export type FontPair = 'modern' | 'elegant' | 'mono'
export type BodyModel = 'both' | 'female' | 'male'
export type VoicePerson = 'any' | 'female' | 'male'
/** Cinematic camera-flight speed — scales the focus-flight duration. */
export type CameraSpeed = 'slow' | 'normal' | 'fast'
/** The render-quality ladder — three tiers beyond Ultra push the GPU
 *  further for studio-grade stills: Extreme (3× supersampling), Cinematic
 *  (3.5× + full-resolution shadows + stronger ambience) and Hyper (4× —
 *  the maximum the canvas will resolve on any display). */
export type RenderQuality =
  | 'auto'
  | 'low'
  | 'medium'
  | 'high'
  | 'ultra'
  | 'extreme'
  | 'cinematic'
  | 'hyper'

/** Gaze-control preference: 'off' (default), 'dwell' (dwell-to-select
 *  over gaze-target controls) or 'orbit' (dwell select + the gentle
 *  gaze-rest orbit nudge on the 3D canvas). */
export type GazeControl = 'off' | 'dwell' | 'orbit'

/** The curated education-first catalog — calm, print-inspired, readable —
 *  plus the advanced codeware palettes (terminal and editor classics). */
export const THEMES: { id: ThemeId; dark: boolean; blurbKey: string }[] = [
  { id: 'minimal', dark: false, blurbKey: 'settings.themes.blurbMinimal' },
  { id: 'paperwhite', dark: false, blurbKey: 'settings.themes.blurbPaperwhite' },
  { id: 'clinical', dark: false, blurbKey: 'settings.themes.blurbClinical' },
  { id: 'night', dark: true, blurbKey: 'settings.themes.blurbNight' },
  { id: 'sepia', dark: false, blurbKey: 'settings.themes.blurbSepia' },
  { id: 'forest', dark: true, blurbKey: 'settings.themes.blurbForest' },
  { id: 'sunset', dark: true, blurbKey: 'settings.themes.blurbSunset' },
  { id: 'ocean', dark: true, blurbKey: 'settings.themes.blurbOcean' },
  { id: 'arctic', dark: false, blurbKey: 'settings.themes.blurbArctic' },
  { id: 'mono', dark: false, blurbKey: 'settings.themes.blurbMono' },
  { id: 'coffee', dark: false, blurbKey: 'settings.themes.blurbCoffee' },
  { id: 'news', dark: false, blurbKey: 'settings.themes.blurbNews' },
  { id: 'contrast', dark: false, blurbKey: 'settings.themes.blurbContrast' },
  // e-ink Paper — the reflective-display profile: true #000 on #fff, no
  // gradients, shadows, blur or translucency (the globals.css override
  // block enforces the flat chrome) — a light theme by every measure
  { id: 'eink', dark: false, blurbKey: 'settings.themes.blurbEink' },
  { id: 'solarized-light', dark: false, blurbKey: 'settings.themes.blurbSolarizedLight' },
  { id: 'solarized-dark', dark: true, blurbKey: 'settings.themes.blurbSolarizedDark' },
  { id: 'github-dark', dark: true, blurbKey: 'settings.themes.blurbGithubDark' },
  { id: 'monokai', dark: true, blurbKey: 'settings.themes.blurbMonokai' },
  { id: 'matrix', dark: true, blurbKey: 'settings.themes.blurbMatrix' },
  { id: 'cyberpunk', dark: true, blurbKey: 'settings.themes.blurbCyberpunk' },
  { id: 'retro-arcade', dark: true, blurbKey: 'settings.themes.blurbRetroArcade' },
  { id: 'aurora', dark: true, blurbKey: 'settings.themes.blurbAurora' },
  { id: 'dracula', dark: true, blurbKey: 'settings.themes.blurbDracula' },
  { id: 'nord', dark: true, blurbKey: 'settings.themes.blurbNord' },
  { id: 'sakura', dark: false, blurbKey: 'settings.themes.blurbSakura' },
  { id: 'dune', dark: false, blurbKey: 'settings.themes.blurbDune' },
]

export const FONT_PAIRS: { id: FontPair; labelKey: string }[] = [
  { id: 'modern', labelKey: 'settings.fonts.modern' },
  { id: 'elegant', labelKey: 'settings.fonts.elegant' },
  { id: 'mono', labelKey: 'settings.fonts.mono' },
]

/** Suggested accent chips for the custom theme (Pixel-Arcade-style builder). */
export const ACCENT_SWATCHES = [
  '#6366f1', '#0e8f86', '#22c55e', '#e8604c', '#f59e0b', '#06b6d4', '#a855f7', '#ec4899',
] as const

export const FONT_STEPS = [0.875, 1, 1.125, 1.25, 1.4] as const

export interface Prefs {
  theme: ThemeId
  /** remembered per-scheme themes for the quick light/dark toggle */
  lastLight: ThemeId
  lastDark: ThemeId
  /** font pairing applied app-wide (data-font on <html>) */
  fontPair: FontPair
  /** custom-theme accent hex; drives inline CSS variables when theme = custom */
  accent: string
  fontScale: number
  readableFont: boolean
  reduceMotion: boolean
  colorblind: boolean
  focusRings: boolean
  /** playback speed of the read-aloud voice (0.5–1.5) */
  speechRate: number
  /** chosen voice person (SpeechSynthesisVoice.voiceURI); null = default */
  voiceURI: string | null
  /** narrator voice person — any / female / male; filters the voice list and
   *  is the strictly-typed preference behind settings.a11y.voicePerson.* */
  voicePerson: VoicePerson
  /** which body the 3D atlas shows: both assemblies, or one sex's organs */
  bodyModel: BodyModel
  /** the atlas's whole-body 3D source: the runtime-downloaded NIH/HRA
   *  reference bodies (the 3d.nih.gov entries 3DPX-021022 / 3DPX-020992),
   *  or the lightweight offline AnatoLab Core Atlas */
  atlasBodySource: 'hra' | 'core'
  /** one-time opt-in for the NIH/HRA specimen catalog — the models are
   *  runtime downloads from 3d.nih.gov (the whole bodies are tens of MB),
   *  so the picker shows them only after an informed confirmation */
  nihSpecimensOptIn: boolean
  /** animated 3D flip of flashcards (turned off for a flat crossfade) */
  flashcardFlip: boolean
  /** allow search engines to index this deployment (robots meta) */
  seoIndexing: boolean
  /** 3D render quality tier — caps the WebGL pixel ratio (GPU load) */
  renderQuality: RenderQuality
  /** cinematic camera-flight speed — scales the focus-flight duration */
  cameraSpeed: CameraSpeed
  /** global organ opacity for the 3D atlas: 1 = solid, lower = translucent */
  organOpacity: number
  /** open the atlas viewer in X-ray (see-through) mode by default */
  xrayByDefault: boolean
  /** default simulation playback speed for physiology labs */
  simSpeed: number
  /** equation-card grid density of the physiology Formulas shelf: how many
   *  study cards fit per row (1 / 2 / 3) — a persisted studio preference */
  eqDensity: 1 | 2 | 3
  /** read-aloud voice pitch (0.5–1.5, 1 = natural) */
  speechPitch: number
  /** animated page/section transitions (off = instant swaps) */
  pageTransitions: boolean
  /** reading-voice style preset — natural/warm/bright/calm/narrator, or
   *  "custom" to drive rate/pitch from the raw sliders */
  speechStyle: VoiceStyle
  /** read-aloud loudness (0–1, 1 = full) */
  speechVolume: number
  /** sentence-boundary breathing pauses in read-aloud (default on) */
  speechPauses: boolean
  /** image-export density in DPI — every PNG export (lab graphs, 3D stills,
   *  progress charts) renders at this resolution and stamps it as file
   *  metadata (96 = screen native, 192 = crisp 2×, 384 = print-grade 4×,
   * 600/720 = professional print densities) */
  exportDpi: number
  /** interface transition duration in ms (150–600, default 300) — the
   *  FadeIn / SlideIn / SwitchTransition vocabulary reads this token */
  animDuration: number
  /** interface transition easing preset id — the house curves */
  animEase: 'standard' | 'entrance' | 'snappy' | 'smooth'
  /** per-child stagger delay in ms (0–150) for staggered entrances */
  animStagger: number
  /** the page-transition effect style — the SwitchTransition choreography
   *  (slide / fade / zoom / flip / blur / rise / fold / glow) */
  animStyle: 'slide' | 'fade' | 'zoom' | 'flip' | 'blur' | 'rise' | 'fold' | 'glow'
  /** motion intensity (0.5–1.5, default 1) — the travel-distance and
   *  scale-amplitude multiplier every transition composes from, the
   *  granular “how far it moves” control of the animation console */
  animIntensity: number
  /** the 3D cinematic focus-flight camera animation (off = instant cuts) */
  focusFlight: boolean
  /** the skeleton shimmer / sweep atoms (off = flat static placeholders) */
  skeletonAnim: boolean
  /** the lab deck sweep, rail live-dots and glow pulses */
  ambientAnim: boolean
  /** the brand heartbeat and other micro flourishes */
  microAnim: boolean
  /** voice navigation — the floating mic and its Shift+V shortcut. Off by
   *  default (opt-in): the engine needs a Chromium SpeechRecognition and
   *  the microphone, so browsers without it degrade to a disabled control */
  voiceNav: boolean
  /** single-switch scanning accessibility profile: a highlight ring walks
   *  the interactive elements on a timer and one switch action (Space/Enter
   *  or the floating on-screen switch button) activates the highlighted
   *  control — motor-impaired users drive the whole app from one input */
  switchAccess: boolean
  /** the single-switch sweep cadence in ms (600–2400, default 1200) */
  switchIntervalMs: number
  /** the 3D views' renderer backend: WebGPU (with the PMREM environment
   *  pipeline) instead of WebGL — opt-in beta, falls back to WebGL on
   *  browsers without a WebGPU adapter */
  useWebgpu: boolean
  /** eye-tracking-driven control: dwell-to-select over gaze targets and
   *  (at 'orbit') the gentle gaze-rest orbit nudge on the 3D canvas */
  gazeControl: GazeControl
  /** cognitive-load reduction profile: one class on <html> that hides
   *  non-essential decoration and re-presents dense surfaces as smaller,
   *  sequential chunks (Settings → Accessibility → Focus mode) */
  focusMode: boolean
  /** the sign-language picture-in-picture overlay: plays the user-imported
   *  interpretation clip (device-local, none ship with the app) for the
   *  structure currently in focus (Settings → Accessibility → Sign language) */
  signLanguageOverlay: boolean
}

const DEFAULTS: Prefs = {
  // the house default is Clinical — the calm scrub-green palette the app's
  // identity (logos, OG art) already wears; paperwhite stays one click away
  theme: 'clinical',
  lastLight: 'clinical',
  lastDark: 'night',
  fontPair: 'modern',
  accent: '#6366f1',
  fontScale: 1,
  readableFont: false,
  reduceMotion: false,
  colorblind: false,
  focusRings: false,
  speechRate: 1,
  voiceURI: null,
  voicePerson: 'any',
  // the default body model is 'male' so the atlas opens on the male organ
  // assembly; 'both' (the side-by-side teaching view) and 'female' stay one
  // click away
  bodyModel: 'male',
  // the default whole-body 3D source is 'core' — the lightweight offline
  // AnatoLab Core Atlas loads instantly with no runtime download; the NIH
  // HRA reference bodies (the 3d.nih.gov entries 3DPX-021022 male /
  // 3DPX-020992 female) stay one click away in the model-source catalog
  atlasBodySource: 'core',
  // the NIH/HRA specimens are opt-in: their downloads are external and
  // large, so the picker waits for an explicit informed confirmation
  nihSpecimensOptIn: false,
  flashcardFlip: true,
  seoIndexing: true,
  renderQuality: 'auto',
  cameraSpeed: 'normal',
  organOpacity: 1,
  xrayByDefault: false,
  simSpeed: 1,
  eqDensity: 3,
  speechPitch: 1,
  pageTransitions: true,
  speechStyle: 'natural',
  speechVolume: 1,
  speechPauses: true,
  exportDpi: 192,
  animDuration: 300,
  animEase: 'standard',
  animStagger: 50,
  animStyle: 'slide',
  animIntensity: 1,
  focusFlight: true,
  skeletonAnim: true,
  ambientAnim: true,
  microAnim: true,
  // voice navigation is opt-in — the mic only opens after an explicit choice
  voiceNav: false,
  // switch-control scanning is opt-in — the profile arms only after an
  // explicit choice in Settings → Accessibility
  switchAccess: false,
  // the sweep cadence default — 1200 ms reads as one relaxed beat per item
  switchIntervalMs: 1200,
  // WebGPU is an opt-in beta — the default stays the WebGL pipeline
  useWebgpu: false,
  gazeControl: 'off',
  // focus mode (the cognitive-load profile) is opt-in — the plain, full
  // interface stays the default until an explicit choice arms it
  focusMode: false,
  // the sign-language overlay is opt-in — the PiP mounts only after the
  // profile is armed AND the user has imported interpretation clips
  signLanguageOverlay: false,
}

const KEY = 'al-prefs'

const KNOWN: Set<string> = new Set(THEMES.map((t) => t.id))

/** Migrate ids that existed before the curated catalog refresh. */
function migrateTheme(id: unknown): ThemeId | null {
  if (typeof id !== 'string') return null
  if (KNOWN.has(id)) return id as ThemeId
  if (id === 'paper') return 'paperwhite'
  if (id === 'arcade') return 'night' // novelty theme retired with the refresh
  return null
}

function readStored(): Prefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Prefs> & { voiceGender?: VoicePerson; fontPair?: string }
      const out: Partial<Prefs> = { ...parsed }
      const theme = migrateTheme(parsed.theme)
      if (theme) out.theme = theme
      else delete out.theme
      const lastLight = migrateTheme(parsed.lastLight)
      if (lastLight) out.lastLight = lastLight
      const lastDark = migrateTheme(parsed.lastDark)
      if (lastDark) out.lastDark = lastDark
      // migrate the pre-rename narrator-gender field onto voicePerson
      if (out.voicePerson == null && (parsed.voiceGender === 'any' || parsed.voiceGender === 'female' || parsed.voiceGender === 'male')) {
        out.voicePerson = parsed.voiceGender
      }
      // migrate retired novelty font pairings onto professional stacks
      if (out.fontPair === ('retro' as FontPair) || out.fontPair === ('playful' as FontPair)) {
        out.fontPair = out.fontPair === ('retro' as FontPair) ? 'mono' : 'modern'
      }
      // migrate the retired 'balanced' quality tier onto 'medium' (the same
      // tier, renamed when the quality scale grew low→ultra)
      if (out.renderQuality === ('balanced' as RenderQuality)) {
        out.renderQuality = 'medium'
      }
      // validate the humanized-voice prefs so a corrupt or stale payload
      // can never reach the speech engine — defaults fill any gap below
      if (!isVoiceStyle(out.speechStyle)) delete out.speechStyle
      if (typeof out.speechPauses !== 'boolean') delete out.speechPauses
      if (typeof out.speechVolume !== 'number' || !Number.isFinite(out.speechVolume)) {
        delete out.speechVolume
      } else {
        out.speechVolume = Math.min(1, Math.max(0, out.speechVolume))
      }
      // validate the equation-card grid density (1 / 2 / 3 per row)
      if (out.eqDensity !== 1 && out.eqDensity !== 2 && out.eqDensity !== 3) delete out.eqDensity
      // validate the NIH/HRA specimen opt-in (a strict boolean flag)
      if (out.nihSpecimensOptIn !== true) delete out.nihSpecimensOptIn
      // validate the camera-flight speed preference
      if (out.cameraSpeed !== 'slow' && out.cameraSpeed !== 'normal' && out.cameraSpeed !== 'fast') {
        delete out.cameraSpeed
      }
      // validate the export density (96–720 DPI — the screen band plus the
      // two print-grade densities)
      if (typeof out.exportDpi !== 'number' || !Number.isFinite(out.exportDpi)) {
        delete out.exportDpi
      } else {
        out.exportDpi = Math.min(720, Math.max(96, Math.round(out.exportDpi)))
      }
      // validate the animation vocabulary prefs (duration, easing, stagger,
      // effect style and the granular toggles)
      if (typeof out.animDuration !== 'number' || !Number.isFinite(out.animDuration)) {
        delete out.animDuration
      } else {
        out.animDuration = Math.min(600, Math.max(150, Math.round(out.animDuration)))
      }
      if (
        out.animEase !== 'standard' && out.animEase !== 'entrance' && out.animEase !== 'snappy' && out.animEase !== 'smooth'
      ) {
        delete out.animEase
      }
      if (
        out.animStyle !== 'slide' &&
        out.animStyle !== 'fade' &&
        out.animStyle !== 'zoom' &&
        out.animStyle !== 'flip' &&
        out.animStyle !== 'blur' &&
        out.animStyle !== 'rise' &&
        out.animStyle !== 'fold' &&
        out.animStyle !== 'glow'
      ) {
        delete out.animStyle
      }
      // validate the motion-intensity multiplier (0.5–1.5, the granular
      // travel-distance control)
      if (typeof out.animIntensity !== 'number' || !Number.isFinite(out.animIntensity)) {
        delete out.animIntensity
      } else {
        out.animIntensity = Math.min(1.5, Math.max(0.5, out.animIntensity))
      }
      if (typeof out.animStagger !== 'number' || !Number.isFinite(out.animStagger)) {
        delete out.animStagger
      } else {
        out.animStagger = Math.min(150, Math.max(0, Math.round(out.animStagger)))
      }
      for (const k of ['focusFlight', 'skeletonAnim', 'ambientAnim', 'microAnim', 'voiceNav', 'switchAccess', 'useWebgpu', 'focusMode', 'signLanguageOverlay'] as const) {
        if (typeof out[k] !== 'boolean') delete out[k]
      }
      // validate the gaze-control preference (off / dwell / orbit)
      if (out.gazeControl !== 'off' && out.gazeControl !== 'dwell' && out.gazeControl !== 'orbit') {
        delete out.gazeControl
      }
      // validate the single-switch sweep cadence (600–2400 ms)
      if (typeof out.switchIntervalMs !== 'number' || !Number.isFinite(out.switchIntervalMs)) {
        delete out.switchIntervalMs
      } else {
        out.switchIntervalMs = Math.min(2400, Math.max(600, Math.round(out.switchIntervalMs)))
      }
      for (const k of ['speechRate', 'speechPitch'] as const) {
        if (typeof out[k] !== 'number' || !Number.isFinite(out[k])) {
          delete out[k]
        } else {
          out[k] = Math.min(1.5, Math.max(0.5, out[k]))
        }
      }
      return { ...DEFAULTS, ...out }
    }
    // migrate the legacy single-theme key
    if (localStorage.getItem('al-theme') === 'dark') {
      return { ...DEFAULTS, theme: 'night', lastDark: 'night' }
    }
  } catch {
    /* private mode */
  }
  return DEFAULTS
}

function isDark(id: ThemeId): boolean {
  if (id === 'custom') return readStoredDarkPref()
  return THEMES.find((t) => t.id === id)?.dark ?? false
}

/** The custom theme follows the explicit light/dark base the user picked. */
function readStoredDarkPref(): boolean {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Prefs> & { customDark?: boolean }
      if (typeof parsed.customDark === 'boolean') return parsed.customDark
      if (parsed.theme === 'custom') return parsed.lastDark === 'custom'
    }
  } catch {
    /* private mode */
  }
  return false
}

function apply(p: Prefs, customDark = false) {
  const root = document.documentElement
  const dark = p.theme === 'custom' ? customDark : isDark(p.theme)
  root.dataset.theme = p.theme
  root.classList.toggle('dark', dark)
  root.style.fontSize = `${Math.round(p.fontScale * 100)}%`
  // the dyslexia-friendly font overrides any font pairing while active
  if (p.readableFont) {
    delete root.dataset.font
  } else {
    root.dataset.font = p.fontPair
  }
  root.classList.toggle('font-readable', p.readableFont)
  root.classList.toggle('al-reduce-motion', p.reduceMotion)
  root.classList.toggle('al-cb-deutan', p.colorblind)
  root.classList.toggle('al-focus-lg', p.focusRings)
  // the cognitive-load profile: the globals.css al-focus-mode block reads
  // this class (the sign-language overlay pref needs no <html> class — its
  // overlay component subscribes to the store directly)
  root.classList.toggle('al-focus-mode', p.focusMode)
  // the granular animation-family classes (Settings → Animations): each
  // decorative family owns its own off-switch class the CSS layer reads
  root.classList.toggle('al-no-skel-anim', !p.skeletonAnim)
  root.classList.toggle('al-no-ambient', !p.ambientAnim)
  root.classList.toggle('al-no-micro', !p.microAnim)
  // search-engine indexing preference drives the robots meta tag
  let robotsMeta = document.querySelector('meta[name="robots"]')
  if (!robotsMeta) {
    robotsMeta = document.createElement('meta')
    robotsMeta.setAttribute('name', 'robots')
    document.head.appendChild(robotsMeta)
  }
  robotsMeta.setAttribute('content', p.seoIndexing ? 'index, follow' : 'noindex, nofollow')
  // custom theme: derive the palette variables from the chosen accent
  for (const k of ['--primary', '--primary-ink', '--primary-soft', '--accent', '--accent-ink', '--accent-soft', '--ring']) {
    root.style.removeProperty(k)
  }
  if (p.theme === 'custom') {
    const vars = customThemeVars(p.accent)
    if (vars) for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
  }
  setSpeechRate(p.speechRate)
  setSpeechPitch(p.speechPitch)
  setVoiceURI(p.voiceURI)
  setSpeechStyle(p.speechStyle)
  setSpeechVolume(p.speechVolume)
  setSpeechPauses(p.speechPauses)
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...p, customDark }))
  } catch {
    /* private mode */
  }
}

interface PrefsState extends Prefs {
  scheme: Scheme
  customDark: boolean
  setTheme: (id: ThemeId) => void
  toggleScheme: () => void
  setFontPair: (id: FontPair) => void
  setAccent: (hex: string) => void
  randomize: () => void
  bumpFont: (dir: 1 | -1) => void
  resetFont: () => void
  setPref: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void
  reset: () => void
}

const initial = readStored()
const initialCustomDark = initial.theme === 'custom' ? readStoredDarkPref() : false

export const useThemeStore = create<PrefsState>((set, get) => ({
  ...initial,
  scheme: initial.theme === 'custom' ? (initialCustomDark ? 'dark' : 'light') : isDark(initial.theme) ? 'dark' : 'light',
  customDark: initialCustomDark,

  setTheme: (id) => {
    const cur = get()
    const p: Prefs = { ...cur, theme: id }
    const customDark = id === 'custom' ? cur.customDark : cur.scheme === 'dark'
    if (id === 'custom') {
      // remember which base the custom theme runs on
      apply(p, customDark)
      set({ ...p, customDark, scheme: customDark ? 'dark' : 'light' })
      return
    }
    // the high-contrast theme is an accessibility override, not a palette
    // the user "lives in" — it must never capture the remembered last-light
    // / last-dark slots, or switching it back off would re-select it
    if (id !== 'contrast') {
      if (isDark(id)) p.lastDark = id
      else p.lastLight = id
    }
    apply(p, customDark)
    set({ ...p, scheme: isDark(id) ? 'dark' : 'light' })
  },

  toggleScheme: () => {
    const cur = get()
    // the custom theme flips its own base; fixed themes swap to the
    // remembered theme of the other scheme
    if (cur.theme === 'custom') {
      const next = !cur.customDark
      apply({ ...cur }, next)
      set({ customDark: next, scheme: next ? 'dark' : 'light' })
      return
    }
    const next = cur.scheme === 'dark' ? cur.lastLight : cur.lastDark
    get().setTheme(next)
  },

  setFontPair: (id) => {
    get().setPref('fontPair', id)
  },

  setAccent: (hex) => {
    const cur = get()
    const p: Prefs = { ...cur, accent: hex, theme: 'custom' }
    apply(p, cur.customDark)
    set({ ...p, scheme: cur.customDark ? 'dark' : 'light' })
  },

  /** Surprise me — a random palette from the curated catalog, a random font
   *  pairing and a random custom accent, applied and saved immediately. */
  randomize: () => {
    const cur = get()
    const theme = THEMES[Math.floor(Math.random() * THEMES.length)]!
    const fontPair = FONT_PAIRS[Math.floor(Math.random() * FONT_PAIRS.length)]!.id
    const accent = ACCENT_SWATCHES[Math.floor(Math.random() * ACCENT_SWATCHES.length)]!
    const p: Prefs = { ...cur, theme: theme.id, fontPair, accent }
    if (theme.dark) p.lastDark = theme.id
    else p.lastLight = theme.id
    apply(p, cur.customDark)
    set({ ...p, scheme: theme.dark ? 'dark' : 'light' })
  },

  bumpFont: (dir) => {
    const cur = get().fontScale
    const idx = FONT_STEPS.findIndex((s) => s >= cur - 0.001)
    const nextIdx = Math.min(FONT_STEPS.length - 1, Math.max(0, (idx < 0 ? 1 : idx) + dir))
    get().setPref('fontScale', FONT_STEPS[nextIdx])
  },

  resetFont: () => {
    get().setPref('fontScale', 1)
  },

  setPref: (key, value) => {
    const cur = get()
    const p = { ...cur, [key]: value } as Prefs
    apply(p, cur.customDark)
    set(p)
  },

  reset: () => {
    apply(DEFAULTS)
    set({ ...DEFAULTS, scheme: 'light', customDark: false })
  },
}))

/** Apply stored prefs once at startup (call before first render). */
export function initPrefs() {
  const s = useThemeStore.getState()
  apply(s, s.customDark)
  const dark = s.theme === 'custom' ? s.customDark : isDark(s.theme)
  if (s.scheme !== (dark ? 'dark' : 'light')) {
    useThemeStore.setState({ scheme: dark ? 'dark' : 'light' })
  }
}
