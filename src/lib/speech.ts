/**
 * speech.ts — a tiny, zero-dependency wrapper around the Web Speech API.
 *
 * One active utterance at a time: clicking another SpeakButton cancels the
 * previous one. Components subscribe via onSpeechChange to know whether
 * *their* id is the one talking.
 *
 * The browser's built-in voices are used (no downloads, works offline in
 * Chrome/Edge/Safari). Where speechSynthesis is missing the SpeakButtons
 * simply stay hidden.
 *
 * Humanized reading (task 2-d): a reading-style preset system (VoiceStyle)
 * layers tuned rate/pitch pairs over the raw sliders, sentence-boundary
 * "breathing" pauses chain one utterance per sentence with small gaps, the
 * loudness is a persisted 0–1 volume, and voices carry engine-quality
 * badges (HD / Google / Microsoft) so the most humanized engines are easy
 * to spot in the picker.
 *
 * Named narrator profiles (VOICE_PROFILES) take the humanization one step
 * further: curated personas ("Professor Hale", "Dr. Reyes", …) that pair a
 * preferred OS voice (Samantha, Google UK English Female, Microsoft
 * Aria/Jenny/Guy…) with their own pace and pitch, resolving onto whatever
 * the browser actually ships and degrading gracefully when a preferred
 * voice is missing. The active profile persists under its own
 * al-voice-profile localStorage key.
 */

type Listener = (activeId: string | null) => void

/** Narrator person preference ids, mirroring the theme store's VoicePerson. */
type VoicePerson = "any" | "female" | "male"

/** Reading-voice styles — humanized presets; "custom" defers to the raw
 *  rate/pitch sliders instead of any preset. */
export type VoiceStyle =
  | "natural" | "warm" | "bright" | "calm" | "narrator"
  | "lively" | "gentle" | "scholarly" | "crisp" | "custom"

/** Named narrator profiles — curated reading personalities. "none" leaves
 *  the style presets and the engine-voice choice fully in charge. */
export type VoiceProfileId =
  | "none"
  | "hale" | "reyes" | "maya" | "sam" | "grace"
  | "eli" | "june" | "theo" | "iris" | "noor"
  | "nova" | "atlas" | "sage" | "wren"

/** One curated narrator profile: the display name rides i18n (nameKey /
 *  descKey), while `prefers` lists OS voice-name fragments tried in order. */
export interface VoiceProfile {
  id: Exclude<VoiceProfileId, "none">
  /** i18n key for the profile's display name. */
  nameKey: string
  /** i18n key for the profile's one-line description. */
  descKey: string
  /** OS voice-name fragments preferred for this persona, best first. */
  prefers: string[]
  /** the persona's reading pace (0.85–1.05). */
  rate: number
  /** the persona's pitch tuning (0.9–1.1). */
  pitch: number
}

/**
 * The curated narrator catalog. Every profile prefers the most humanized
 * engine voices first (macOS Samantha, Google's online voices, Microsoft's
 * neural Edge voices) and degrades to whatever English voice exists, so a
 * profile is always audible even when its preferred voice is missing.
 */
export const VOICE_PROFILES: VoiceProfile[] = [
  {
    id: "hale",
    nameKey: "voice.profileHale",
    descKey: "voice.profileHaleHint",
    prefers: ["Samantha", "Google UK English Female", "Microsoft Sonia", "Microsoft Libby", "Serena", "Karen"],
    rate: 0.92,
    pitch: 0.95,
  },
  {
    id: "reyes",
    nameKey: "voice.profileReyes",
    descKey: "voice.profileReyesHint",
    prefers: ["Microsoft Jenny", "Google US English", "Ava", "Allison", "Samantha", "Zira"],
    rate: 0.98,
    pitch: 1.02,
  },
  {
    id: "maya",
    nameKey: "voice.profileMaya",
    descKey: "voice.profileMayaHint",
    prefers: ["Microsoft Aria", "Google US English", "Ava", "Victoria", "Moira", "Tessa"],
    rate: 1.04,
    pitch: 1.08,
  },
  {
    id: "sam",
    nameKey: "voice.profileSam",
    descKey: "voice.profileSamHint",
    prefers: ["Microsoft Guy", "Microsoft Ryan", "Google UK English Male", "Daniel", "Alex", "David", "Tom"],
    rate: 0.95,
    pitch: 0.92,
  },
  {
    id: "grace",
    nameKey: "voice.profileGrace",
    descKey: "voice.profileGraceHint",
    prefers: ["Microsoft Guy", "Daniel", "Alex", "Microsoft Sonia", "Grandpa", "Fred"],
    rate: 0.85,
    pitch: 0.9,
  },
  {
    id: "eli",
    nameKey: "voice.profileEli",
    descKey: "voice.profileEliHint",
    prefers: ["Microsoft Michelle", "Google UK English Female", "Samantha", "Serena", "Microsoft Zira"],
    rate: 0.94,
    pitch: 1.0,
  },
  {
    id: "june",
    nameKey: "voice.profileJune",
    descKey: "voice.profileJuneHint",
    prefers: ["Microsoft Ana", "Google US English", "Ava", "Tessa", "Microsoft Aria"],
    rate: 1.06,
    pitch: 1.12,
  },
  {
    id: "theo",
    nameKey: "voice.profileTheo",
    descKey: "voice.profileTheoHint",
    prefers: ["Microsoft Eric", "Microsoft Christopher", "Google UK English Male", "Daniel", "Microsoft Guy"],
    rate: 0.96,
    pitch: 1.0,
  },
  {
    id: "iris",
    nameKey: "voice.profileIris",
    descKey: "voice.profileIrisHint",
    prefers: ["Microsoft Emma", "Microsoft Michelle", "Moira", "Karen", "Microsoft Jenny"],
    rate: 0.9,
    pitch: 1.05,
  },
  {
    id: "noor",
    nameKey: "voice.profileNoor",
    descKey: "voice.profileNoorHint",
    prefers: ["Microsoft Zira", "Google US English", "Victoria", "Fiona", "Allison"],
    rate: 1.08,
    pitch: 1.0,
  },
  {
    id: "nova",
    nameKey: "voice.profileNova",
    descKey: "voice.profileNovaHint",
    prefers: ["Microsoft Michelle", "Microsoft Ana", "Google UK English Female", "Samantha", "Ava"],
    rate: 1.1,
    pitch: 1.14,
  },
  {
    id: "atlas",
    nameKey: "voice.profileAtlas",
    descKey: "voice.profileAtlasHint",
    prefers: ["Microsoft Guy", "Microsoft Ryan", "Daniel", "Google UK English Male", "Alex"],
    rate: 0.9,
    pitch: 0.88,
  },
  {
    id: "sage",
    nameKey: "voice.profileSage",
    descKey: "voice.profileSageHint",
    prefers: ["Microsoft Eric", "Microsoft Christopher", "Microsoft David", "Daniel", "Fred"],
    rate: 0.88,
    pitch: 0.95,
  },
  {
    id: "wren",
    nameKey: "voice.profileWren",
    descKey: "voice.profileWrenHint",
    prefers: ["Microsoft Sonia", "Microsoft Libby", "Karen", "Serena", "Microsoft Aria"],
    rate: 1.02,
    pitch: 1.1,
  },
]

/** The localStorage key the narrator profile persists under (its own key so
 *  the theme store's wholesale al-prefs rewrites can never drop it). */
const PROFILE_KEY = "al-voice-profile"

/** Engine-quality badges shown next to voices in the picker. */
export type VoiceBadge = "hd" | "google" | "microsoft"

/** The localStorage key the UI preferences store persists under. */
const PREFS_KEY = "al-prefs"

const listeners = new Set<Listener>()
let activeId: string | null = null
/** global speech rate (set from the accessibility preferences) */
let speechRate = 1

let speechPitch = 1
/** selected voice (set from settings — "voice person"); null = browser default */
let voiceURI: string | null = null

/** the active reading style — a named preset, or "custom" for raw sliders */
let voiceStyle: VoiceStyle = "natural"
/** the active narrator profile ("none" = off); persisted separately from
 *  al-prefs so the theme store's rewrites never drop the choice */
let voiceProfile: VoiceProfileId = readStoredVoiceProfile()
/** read-aloud loudness (0–1, 1 = full) */
let speechVolume = 1
/** sentence-boundary breathing pauses on/off (default on) */
let speechPauses = true

/** Read the persisted narrator profile (its own localStorage key; a corrupt
 *  or missing value simply means "none"). */
function readStoredVoiceProfile(): VoiceProfileId {
  try {
    const raw = localStorage.getItem(PROFILE_KEY)
    if (raw && isVoiceProfile(raw)) return raw
  } catch {
    /* private mode — no profile applies */
  }
  return "none"
}

/**
 * Reading-style presets: tuned rate/pitch pairs that make the narrator
 * sound like a person instead of a monotone. While a named style is active
 * its values REPLACE the raw sliders; "custom" is deliberately absent —
 * it is the id that hands control back to the sliders.
 */
export const VOICE_STYLES: { id: VoiceStyle; rate: number; pitch: number }[] = [
  { id: "natural", rate: 1, pitch: 1 },
  { id: "warm", rate: 0.92, pitch: 0.94 },
  { id: "bright", rate: 1.08, pitch: 1.08 },
  { id: "calm", rate: 0.85, pitch: 0.9 },
  { id: "narrator", rate: 0.95, pitch: 0.85 },
  { id: "lively", rate: 1.12, pitch: 1.16 },
  { id: "gentle", rate: 0.82, pitch: 0.92 },
  { id: "scholarly", rate: 0.87, pitch: 0.82 },
  { id: "crisp", rate: 1.05, pitch: 0.98 },
]

/** Type guard for untrusted persisted profile ids. */
export function isVoiceProfile(v: unknown): v is VoiceProfileId {
  return v === "none" || VOICE_PROFILES.some((p) => p.id === v)
}

/** Type guard for untrusted persisted style ids. */
export function isVoiceStyle(v: unknown): v is VoiceStyle {
  return VOICE_STYLES.some((s) => s.id === v) || v === "custom"
}

/** Clamp a number into [lo, hi]. */
function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

/** Set the playback speed used by every SpeakButton (0.5–1.5). */
export function setSpeechRate(rate: number) {
  speechRate = clamp(rate, 0.5, 1.5)
}

/** Set the global read-aloud pitch (0.5–1.5, 1 = natural). */
export function setSpeechPitch(p: number) {
  speechPitch = clamp(p, 0.5, 1.5)
}

/** Set the global read-aloud loudness (0–1, 1 = full volume). */
export function setSpeechVolume(v: number) {
  speechVolume = clamp(v, 0, 1)
}

/** Set the reading style preset ("custom" defers to the raw sliders). */
export function setSpeechStyle(style: VoiceStyle) {
  voiceStyle = isVoiceStyle(style) ? style : "natural"
}

/** Enable or disable the sentence-boundary breathing pauses. */
export function setSpeechPauses(on: boolean) {
  speechPauses = on
}

export function getSpeechRate(): number {
  return speechRate
}

export function getSpeechVolume(): number {
  return speechVolume
}

export function getSpeechStyle(): VoiceStyle {
  return voiceStyle
}

export function getSpeechPauses(): boolean {
  return speechPauses
}

/** The profile object currently active, or null when profiles are off. */
export function activeVoiceProfile(): VoiceProfile | null {
  return VOICE_PROFILES.find((p) => p.id === voiceProfile) ?? null
}

/** The narrator profile id currently active ("none" = off). */
export function getVoiceProfile(): VoiceProfileId {
  return voiceProfile
}

/** Select the narrator profile and persist it. Bad ids fall back to "none". */
export function setVoiceProfile(id: VoiceProfileId) {
  voiceProfile = isVoiceProfile(id) ? id : "none"
  try {
    localStorage.setItem(PROFILE_KEY, voiceProfile)
  } catch {
    /* private mode — the choice still applies for this session */
  }
}

/** The rate that will actually be spoken: an active narrator profile owns
 *  it, then the style preset, then the raw slider ("custom"). */
export function effectiveSpeechRate(): number {
  const profile = activeVoiceProfile()
  if (profile) return profile.rate
  const preset = VOICE_STYLES.find((s) => s.id === voiceStyle)
  return preset ? preset.rate : speechRate
}

/** The pitch that will actually be spoken (profile > preset > slider). */
export function effectiveSpeechPitch(): number {
  const profile = activeVoiceProfile()
  if (profile) return profile.pitch
  const preset = VOICE_STYLES.find((s) => s.id === voiceStyle)
  return preset ? preset.pitch : speechPitch
}

/** Resolve the engine voice a profile wants: the first English voice whose
 *  name matches one of the profile's preferred fragments (best first).
 *  Returns null when nothing matches — callers keep their own fallbacks so
 *  a missing preferred voice can never break reading. */
function resolveProfileVoice(profile: VoiceProfile): SpeechSynthesisVoice | null {
  const en = window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith("en"))
  for (const frag of profile.prefers) {
    const hit = en.find((v) => v.name.toLowerCase().includes(frag.toLowerCase()))
    if (hit) return hit
  }
  return null
}

/** VOICE-LANG: find an engine voice that actually speaks the requested
 *  language — exact tag first ("ar-SA"), then the language base ("ar").
 *  Returns null when the engine ships none; the caller then keeps the
 *  utterance's u.lang and lets the engine apply its own default for that
 *  language instead of forcing an English voice onto foreign text. */
function findVoiceForLang(synth: SpeechSynthesis, lang: string): SpeechSynthesisVoice | null {
  const wanted = lang.toLowerCase()
  const base = wanted.split(/[-_]/)[0] || wanted
  const all = synth.getVoices()
  return (
    all.find((v) => v.lang.toLowerCase() === wanted) ??
    all.find((v) => v.lang.toLowerCase().split(/[-_]/)[0] === base) ??
    null
  )
}

/** The engine voice a profile will actually use right now (its preferred
 *  match, or null when the browser ships none of them — the UI then shows
 *  the graceful fallback). Exposed for the picker's "via …" captions. */
export function profileEngineName(profile: VoiceProfile): string | null {
  if (!speechSupported()) return null
  return resolveProfileVoice(profile)?.name ?? null
}

/** Select the reading voice by its SpeechSynthesisVoice.voiceURI (persisted). */
export function setVoiceURI(uri: string | null) {
  voiceURI = uri
}

export function getVoiceURI(): string | null {
  return voiceURI
}

export interface VoiceInfo {
  uri: string
  name: string
  lang: string
  /** best-effort gender guess from the voice name — browsers expose it
   *  inconsistently, so this is only used to tag the chips */
  gender: 'female' | 'male' | 'unknown'
  /** engine-quality badges — HD / Google / Microsoft (may be several) */
  badges: VoiceBadge[]
}

function guessGender(name: string): 'female' | 'male' | 'unknown' {
  const n = name.toLowerCase()
  if (/\b(female|woman|samantha|victoria|karen|moira|tessa|fiona|serena|allison|ava|susan|zira|hazel|catherine|linda|heather|google uk english female|google us english)\b/.test(n)) return 'female'
  if (/\b(male|man|alex|daniel|tom|fred|oliver|david|mark|james|george|rishi|aaron|arthur|guy|reed|rocko|grandpa)\b/.test(n)) return 'male'
  return 'unknown'
}

/**
 * Engine-quality badges for a voice name: "HD" marks the neural / natural /
 * premium / enhanced / multilingual engines (the most humanized voices),
 * plus the household engine names. A voice can carry several at once.
 */
export function voiceBadges(name: string): VoiceBadge[] {
  const badges: VoiceBadge[] = []
  if (/natural|neural|premium|enhanced|multilingual/i.test(name)) badges.push('hd')
  if (/google/i.test(name)) badges.push('google')
  if (/microsoft/i.test(name)) badges.push('microsoft')
  return badges
}

/** Read the narrator-person preference the settings UI persists to
 *  localStorage (the theme store owns the write side; reading it here keeps
 *  speech.ts free of a store import cycle). */
function readStoredVoicePerson(): VoicePerson {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return "any"
    const parsed = JSON.parse(raw) as { voicePerson?: unknown }
    if (parsed.voicePerson === "female" || parsed.voicePerson === "male" || parsed.voicePerson === "any") {
      return parsed.voicePerson
    }
  } catch {
    /* private mode or a corrupt payload — the default person applies */
  }
  return "any"
}

/** Pick an English voice matching the narrator-person preference (the
 *  "Reading voice person" setting): natural Google/Microsoft voices first,
 *  then any voice whose name matches the requested person. Returns null for
 *  "any" or when nothing matches — the browser default then speaks. */
function pickVoiceByPerson(): SpeechSynthesisVoice | null {
  const person = readStoredVoicePerson()
  if (person === "any") return null
  const en = window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith("en"))
  const matching = en.filter((v) => guessGender(v.name) === person)
  if (matching.length === 0) return null
  // prefer the engine's natural/neural voices when one matches the person
  const natural = matching.find((v) => /google|microsoft|natural|neural|premium|enhanced/i.test(v.name))
  return natural ?? matching[0]!
}

/**
 * List the reading voices. Voice lists load asynchronously in most
 * engines — call `onVoices` which fires immediately with whatever is
 * available and again when the engine finishes loading voices.
 *
 * VOICE-LANG: the list is no longer English-locked. English voices lead
 * (the app's own reading content is English), then every other engine
 * language follows so Arabic/French/… users can actually pick a voice
 * that speaks their UI language — each row carries its language tag.
 */
export function listVoices(onVoices: (voices: VoiceInfo[]) => void): () => void {
  if (!speechSupported()) {
    onVoices([])
    return () => {}
  }
  const synth = window.speechSynthesis
  const collect = () => {
    const all = synth.getVoices()
    const en = all.filter((v) => v.lang.toLowerCase().startsWith('en'))
    const others = all.filter((v) => !v.lang.toLowerCase().startsWith('en'))
    onVoices(
      [...en, ...others].map((v) => ({
        uri: v.voiceURI,
        name: v.name,
        lang: v.lang,
        gender: guessGender(v.name),
        badges: voiceBadges(v.name),
      })),
    )
  }
  collect()
  synth.addEventListener?.('voiceschanged', collect)
  return () => synth.removeEventListener?.('voiceschanged', collect)
}

function notify() {
  for (const l of listeners) l(activeId)
}

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/** Subscribe to active-utterance changes. Returns an unsubscribe fn. */
export function onSpeechChange(cb: Listener): () => void {
  listeners.add(cb)
  cb(activeId)
  return () => {
    listeners.delete(cb)
  }
}

/** The pending "breathe, then speak the next sentence" timer, if any. */
let chainTimer: number | null = null

/** Cancel the pending breathing timer (call before any cancel/speak). */
function clearChainTimer() {
  if (chainTimer !== null) {
    window.clearTimeout(chainTimer)
    chainTimer = null
  }
}

export function stopSpeech(): void {
  if (!speechSupported()) return
  // a stopped chain must not resume after its breathing gap
  clearChainTimer()
  window.speechSynthesis.cancel()
  if (activeId !== null) {
    activeId = null
    notify()
  }
}

/** One spoken chunk plus the depth of the breath that should follow it. */
interface Breath {
  text: string
  /** deep = after a colon or at a paragraph break (a longer pause) */
  deep: boolean
}

/**
 * Split text into sentence chunks for the breathing pauses: sentences end
 * at . ! and ?, blank lines are paragraph breaks, and colons get special
 * treatment (a list is about to follow). Abbreviation dots can over-split —
 * harmless, the engine just takes an extra small breath.
 */
function splitSentences(raw: string): Breath[] {
  const out: Breath[] = []
  const paragraphs = raw.split(/\n{2,}/)
  paragraphs.forEach((para, pIdx) => {
    const flat = para.replace(/\s+/g, ' ').trim()
    if (!flat) return
    const isLastParagraph = pIdx === paragraphs.length - 1
    const pieces: string[] = []
    let start = 0
    for (let i = 0; i < flat.length; i++) {
      const ch = flat[i]
      if (ch === '.' || ch === '!' || ch === '?' || ch === ':') {
        const piece = flat.slice(start, i + 1).trim()
        start = i + 1
        if (piece) pieces.push(piece)
      }
    }
    const tail = flat.slice(start).trim()
    if (tail) pieces.push(tail)
    pieces.forEach((text, idx) => {
      const endsParagraph = idx === pieces.length - 1
      out.push({
        text,
        deep: (!isLastParagraph && endsParagraph) || text.endsWith(':'),
      })
    })
  })
  return out
}

/**
 * The breathing gap after a chunk — a natural 140–220 ms breath between
 * sentences, a deeper 320 ms one after colons and paragraph breaks.
 */
function breathingGap(deep: boolean): number {
  if (deep) return 320
  return 140 + Math.random() * 80
}

/**
 * Build one utterance with the shared voice/rate/pitch/volume setup. A
 * stale or foreign voice object can be rejected by the engine's converter —
 * the utterance then falls back to the engine's default voice instead of
 * throwing mid-read.
 */
function buildUtterance(
  body: string,
  lang?: string,
  rate?: number,
  synth?: SpeechSynthesis,
): SpeechSynthesisUtterance {
  const u = new SpeechSynthesisUtterance(body)
  u.lang = lang ?? 'en-US'
  u.rate = rate ?? effectiveSpeechRate()
  u.pitch = effectiveSpeechPitch()
  u.volume = speechVolume
  if (synth) {
    // VOICE-LANG: a NON-English utterance language resolves a voice that
    // actually speaks that language first (ar-SA, fr-FR, …) — an explicit
    // user-picked voice (voiceURI) still wins. When the engine ships none,
    // u.lang stays and the engine picks its own default for that language —
    // an English profile/person voice may NEVER override a foreign tag (that
    // was the "no speaker in Arabic" defect: foreign text through an
    // English voice fails silently).
    const reqLang = (lang ?? '').toLowerCase()
    const reqBase = reqLang.split(/[-_]/)[0] || reqLang
    if (reqLang !== '' && reqBase !== 'en') {
      const explicit = voiceURI ? synth.getVoices().find((v) => v.voiceURI === voiceURI) : null
      const foreign = explicit ?? findVoiceForLang(synth, lang as string)
      if (foreign) {
        try {
          u.voice = foreign
          u.lang = foreign.lang
        } catch {
          /* keep the engine default — reading must never crash on a voice */
        }
      }
      return u
    }
    // voice resolution for English (and language-less) utterances: an
    // explicitly chosen engine voice (voiceURI) wins, then the active
    // narrator profile's preferred voice, then the narrator-person
    // preference, then the engine default — every step is optional so a
    // missing voice can never break reading
    const profile = activeVoiceProfile()
    const chosen =
      (voiceURI ? synth.getVoices().find((v) => v.voiceURI === voiceURI) : null) ??
      (profile ? resolveProfileVoice(profile) : null) ??
      pickVoiceByPerson()
    if (chosen) {
      try {
        u.voice = chosen
        u.lang = chosen.lang
      } catch {
        /* keep the engine default — reading must never crash on a voice */
      }
    }
  }
  return u
}

/** The default preview sentence — the two-sentence body with a pause in the
 *  middle doubles as a demo of the sentence-breathing feature. */
const PREVIEW_SAMPLE = "The heart pumps blood through the body. Listen to how it breathes."

/** Speak a short sample sentence with one specific voice (the preview button
 * in the voice picker) — bypasses the persisted voice choice so the user
 * hears exactly the voice they are hovering on, with the current reading
 * style, speed, pitch and volume applied. `sample` (optional) lets the UI
 * pass its localized sentence; the English default above keeps working for
 * every other caller.
 */
export function previewVoice(uri: string, sample?: string): boolean {
  if (!speechSupported()) return false
  // interrupt any running narration first — the preview is the boss
  stopSpeech()
  // the hovered voice wins; when the engine no longer lists it, the same
  // person-aware fallback as speak() applies so the preview still speaks
  const voice = window.speechSynthesis.getVoices().find((v) => v.voiceURI === uri) ?? pickVoiceByPerson()
  if (!voice) return false
  const u = new SpeechSynthesisUtterance(sample?.trim() || PREVIEW_SAMPLE)
  // the preview honours the stored style, speed, pitch and volume exactly
  // like speak() does, so users hear what reading will sound like
  u.rate = effectiveSpeechRate()
  u.pitch = effectiveSpeechPitch()
  u.volume = speechVolume
  try {
    u.voice = voice
    u.lang = voice.lang
  } catch {
    /* a foreign voice object was rejected — the default voice still speaks */
  }
  try {
    window.speechSynthesis.speak(u)
    return true
  } catch {
    return false
  }
}

/**
 * Speak a short sample sentence as one narrator profile (the preview button
 * on each profile card): the profile's own preferred voice, pace and pitch
 * play, whatever the persisted state says — and when the browser ships none
 * of the preferred voices the person-aware fallback still speaks, so the
 * preview button can never go silent. `sample` (optional) carries the UI's
 * localized sentence; the English default keeps every other caller working.
 */
export function previewVoiceProfile(profile: VoiceProfile, sample?: string): boolean {
  if (!speechSupported()) return false
  // interrupt any running narration first — the preview is the boss
  stopSpeech()
  const voice = resolveProfileVoice(profile) ?? pickVoiceByPerson()
  const u = new SpeechSynthesisUtterance(sample?.trim() || PREVIEW_SAMPLE)
  // the preview uses the profile's own tuning, not the persisted one
  u.rate = profile.rate
  u.pitch = profile.pitch
  u.volume = speechVolume
  if (voice) {
    try {
      u.voice = voice
      u.lang = voice.lang
    } catch {
      /* a foreign voice object was rejected — the default voice still speaks */
    }
  }
  try {
    window.speechSynthesis.speak(u)
    return true
  } catch {
    return false
  }
}

/**
 * Speak `text` under key `id`. Returns false when speech is unsupported or
 * the text is empty. With `opts.pauses` (default: the persisted Natural
 * pauses setting) the text is split at sentence enders and spoken as a
 * chain of utterances with small breathing gaps between them.
 */
export function speak(
  id: string,
  text: string,
  opts: { rate?: number; lang?: string; pauses?: boolean } = {},
): boolean {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  if (!speechSupported() || !collapsed) return false
  const synth = window.speechSynthesis
  clearChainTimer()
  synth.cancel()

  const usePauses = opts.pauses ?? speechPauses
  const breaths = usePauses ? splitSentences(text) : []
  const chunks = breaths.length > 1 ? breaths : null

  const clearIfMine = () => {
    if (activeId === id) {
      activeId = null
      notify()
    }
  }

  activeId = id
  notify()

  if (!chunks) {
    // single utterance — the classic path (short text or pauses off)
    const u = buildUtterance(collapsed, opts.lang, opts.rate, synth)
    u.onend = clearIfMine
    u.onerror = clearIfMine
    try {
      synth.speak(u)
    } catch {
      clearIfMine()
      return false
    }
    armWatchdog(id)
    return true
  }

  /** Speak chunk `index`, then breathe before the next one. */
  const speakChunk = (index: number) => {
    if (activeId !== id) return // superseded by a newer speak() or stopped
    const chunk = chunks[index]
    if (!chunk) {
      clearIfMine()
      return
    }
    const u = buildUtterance(chunk.text, opts.lang, opts.rate, synth)
    u.onend = () => {
      if (activeId !== id) return
      const next = index + 1
      if (next >= chunks.length) {
        clearIfMine()
        return
      }
      // the breathing pause — a short breath after a sentence, a deeper
      // one after colons and paragraph breaks
      chainTimer = window.setTimeout(() => {
        chainTimer = null
        speakChunk(next)
      }, breathingGap(chunk.deep))
    }
    u.onerror = clearIfMine
    try {
      synth.speak(u)
    } catch {
      clearIfMine()
    }
  }
  speakChunk(0)
  armWatchdog(id)
  return true
}

/**
 * Watchdog: some engines silently drop an utterance queued right after a
 * cancel(). If nothing is speaking 400 ms in, drop the active state —
 * unless a breathing gap is pending, in which case the chain is alive.
 */
function armWatchdog(id: string) {
  const synth = window.speechSynthesis
  window.setTimeout(() => {
    if (activeId === id && !synth.speaking && !synth.pending && chainTimer === null) {
      activeId = null
      notify()
    }
  }, 400)
}
