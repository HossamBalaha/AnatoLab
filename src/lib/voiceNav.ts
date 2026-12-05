/**
 * voiceNav.ts — the voice navigation engine (Task 10).
 *
 * A small, locale-aware command grammar driven by SpeechRecognition: "go to
 * atlas / explorer / quiz / physiology / classroom / progress / docs / home",
 * "next", "previous", "read this", "stop" and "help". The parser is PURE —
 * it takes a transcript plus a translate function and returns a typed
 * command or null — so it unit-tests without a browser, and the localized
 * command phrases arrive through i18next keys (voice.cmd.<x>) with an
 * English fallback list so English always works, even before any locale
 * merges its own command strings.
 *
 * The recognition engine itself is only present in Chromium browsers
 * (window.SpeechRecognition / webkitSpeechRecognition) — Firefox and Safari
 * degrade honestly: recognitionSupported() reports false, the hook's
 * start() toasts "needs a Chromium browser" and the floating mic renders
 * disabled with a tooltip instead of a dead button.
 *
 * The module is router-agnostic: parseVoiceCommand returns a typed command
 * and VOICE_ROUTES maps destinations to path strings; the React hook
 * useVoiceNavigation() receives the router's navigate as an injected
 * callback and wires recognition + dispatch + feedback.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { speak, stopSpeech } from "@/lib/speech"

// ——— the command grammar ————————————————————————————————————————————

/** The eight navigable destinations (route targets, in help-list order). */
export const VOICE_DESTINATIONS = [
  "atlas",
  "explorer",
  "quiz",
  "physiology",
  "classroom",
  "progress",
  "docs",
  "home",
] as const

export type VoiceDestination = (typeof VOICE_DESTINATIONS)[number]

/** One parsed voice command — a discriminated union so dispatch is total. */
export type VoiceCommand =
  | { kind: "navigate"; destination: VoiceDestination }
  | { kind: "next" }
  | { kind: "previous" }
  | { kind: "read" }
  | { kind: "stop" }
  | { kind: "help" }

/** Every grammar key — the destinations plus the four action commands. */
export type VoiceCommandKey = VoiceDestination | "next" | "previous" | "read" | "stop" | "help"

/** The check order: action commands first so an imperative ("stop the
 *  quiz") wins a length tie against a destination, then the destinations
 *  in help-list order. Longest-phrase matching below dominates anyway. */
const COMMAND_KEYS: readonly VoiceCommandKey[] = [
  "stop",
  "help",
  "next",
  "previous",
  "read",
  ...VOICE_DESTINATIONS,
]

/**
 * The English fallback phrases for every command — they are ALWAYS part of
 * the match set (appended after any localized phrase), so English works in
 * every locale, even before locale files merge their own command strings.
 */
export const ENGLISH_COMMAND_PHRASES: Record<VoiceCommandKey, readonly string[]> = {
  atlas: ["atlas", "3d atlas"],
  explorer: ["explorer", "explore"],
  quiz: ["quiz", "quiz center"],
  physiology: ["physiology", "physiology lab", "physio"],
  classroom: ["classroom", "class"],
  progress: ["progress", "my progress"],
  docs: ["docs", "documentation"],
  home: ["home", "homepage"],
  next: ["next", "next question", "continue"],
  previous: ["previous", "previous question", "go back", "back"],
  read: ["read this", "read aloud", "read"],
  stop: ["stop", "stop reading", "stop speaking", "cancel"],
  help: ["help", "what can i say"],
}

/** Map a grammar key onto its typed command. */
function commandFor(key: VoiceCommandKey): VoiceCommand {
  if ((VOICE_DESTINATIONS as readonly string[]).includes(key)) {
    return { kind: "navigate", destination: key as VoiceDestination }
  }
  return { kind: key } as VoiceCommand
}

/** A translate function — the parser never imports i18next itself, so
 *  tests (and any future host) inject the strings. */
export type VoiceTranslate = (key: string) => string

/** Normalize a transcript for matching: lowercased, punctuation stripped
 *  (Latin, Arabic and CJK enders alike) and whitespace collapsed. */
function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[.,!?;:"'`´()[\]{}…—–_\-؟،؛।۔。、！？「」]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Word-boundary containment: the phrase must appear as whole words, so
 *  "homepage" never trips "home" and "reading" never trips "read". */
function containsPhrase(text: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")
  return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(text)
}

/** Classic edit distance (Levenshtein) — the fuzzy tolerance for a word
 *  the recognizer mis-heard. */
function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur: number[] = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]!
}

/** The typo tolerance for one candidate phrase: one edit once the phrase is
 *  five characters or longer, two once it reaches nine — short words never
 *  fuzzy-match, so "top" can never be heard as "stop". */
function typoBudget(phrase: string): number {
  if (phrase.length >= 9) return 2
  if (phrase.length >= 5) return 1
  return 0
}

/** Pull the localized phrases for one command through t(). A missing or
 *  untranslated key yields the key itself (i18next's raw fallback) — the
 *  English list then carries the command alone. A localized string may hold
 *  comma-, semicolon- or pipe-separated alternates ("quiz, test"). */
function localizedPhrases(t: VoiceTranslate, key: VoiceCommandKey): string[] {
  const i18nKey = `voice.cmd.${key}`
  let out: unknown
  try {
    out = t(i18nKey)
  } catch {
    return []
  }
  if (typeof out !== "string") return []
  const raw = out.trim()
  if (!raw || raw === i18nKey || raw.includes(i18nKey)) return []
  return raw
    .split(/[,;|]|\s+\/\s+/)
    .map((p) => normalizeText(p))
    .filter((p) => p.length > 0)
}

/**
 * Collect the match phrases for every command: the localized phrases first
 * (voice.cmd.<key>), then the English fallbacks — deduped, all normalized.
 */
export function collectCommandPhrases(t: VoiceTranslate): Record<VoiceCommandKey, string[]> {
  const out = {} as Record<VoiceCommandKey, string[]>
  for (const key of COMMAND_KEYS) {
    const merged = [...localizedPhrases(t, key)]
    for (const phrase of ENGLISH_COMMAND_PHRASES[key]) {
      if (!merged.includes(phrase)) merged.push(phrase)
    }
    out[key] = merged
  }
  return out
}

/**
 * parseVoiceCommand — the pure grammar parser. Returns the parsed command,
 * or null when the transcript holds no command.
 *
 * Matching is three-tiered: (1) an exact match of the whole normalized
 * utterance, (2) word-boundary containment — the longest phrase wins, so
 * "go to the quiz please" lands on quiz and "next question" beats "next" —
 * and (3) a fuzzy pass that forgives one typo in phrases of five or more
 * characters (two beyond nine). Everything is case- and
 * punctuation-insensitive, and the localized phrases match alongside the
 * English fallbacks.
 */
export function parseVoiceCommand(transcript: string, t: VoiceTranslate): VoiceCommand | null {
  const text = normalizeText(transcript)
  if (!text) return null
  const phrases = collectCommandPhrases(t)

  // 1. the whole utterance IS the command
  for (const key of COMMAND_KEYS) {
    for (const phrase of phrases[key]) {
      if (text === phrase) return commandFor(key)
    }
  }

  // 2. containment, longest phrase first (ties keep the COMMAND_KEYS order)
  const candidates: { key: VoiceCommandKey; phrase: string }[] = []
  for (const key of COMMAND_KEYS) {
    for (const phrase of phrases[key]) candidates.push({ key, phrase })
  }
  candidates.sort(
    (x, y) =>
      y.phrase.length - x.phrase.length ||
      COMMAND_KEYS.indexOf(x.key) - COMMAND_KEYS.indexOf(y.key),
  )
  for (const c of candidates) {
    if (containsPhrase(text, c.phrase)) return commandFor(c.key)
  }

  // 3. fuzzy — a mis-heard word within the typo budget of a phrase
  const words = text.split(" ")
  for (const c of candidates) {
    const budget = typoBudget(c.phrase)
    if (budget === 0) continue
    if (editDistance(text, c.phrase) <= budget) return commandFor(c.key)
    for (const w of words) {
      if (editDistance(w, c.phrase) <= budget) return commandFor(c.key)
    }
  }
  return null
}

/** Route targets for the destinations — pure data, no router import. */
export const VOICE_ROUTES: Record<VoiceDestination, string> = {
  atlas: "/atlas/body",
  explorer: "/explorer",
  quiz: "/quiz",
  physiology: "/physiology",
  classroom: "/classroom",
  progress: "/progress",
  docs: "/docs",
  home: "/",
}

// ——— locale ————————————————————————————————————————————————————————

/** App language → BCP-47 speech tag, for both the recognition locale and
 *  the read-aloud lang hint passed to speech.ts's voice resolution. */
export const SPEECH_LANGUAGE_TAGS: Record<string, string> = {
  en: "en-US",
  ar: "ar-SA",
  es: "es-ES",
  fr: "fr-FR",
  de: "de-DE",
  pt: "pt-PT",
  it: "it-IT",
  ru: "ru-RU",
  zh: "zh-CN",
  ja: "ja-JP",
  ko: "ko-KR",
  tr: "tr-TR",
  hi: "hi-IN",
  ur: "ur-PK",
}

/** The BCP-47 speech tag for an app language id ("ar" → "ar-SA"): the
 *  id is stripped to its language, mapped through the curated table, and
 *  unknown languages pass their base through unchanged. */
export function speechLangTag(lang: string): string {
  const base = (lang || "en").toLowerCase().split(/[-_]/)[0]!
  return SPEECH_LANGUAGE_TAGS[base] ?? base
}

// ——— the recognition engine (structural types) ————————————————————————

/**
 * Minimal structural types for the W3C SpeechRecognition engine. TypeScript's
 * DOM lib ships the result-list interfaces but not the engine itself, and
 * the vendor prefix varies — these local shapes accept both
 * window.SpeechRecognition and window.webkitSpeechRecognition unchanged.
 */
export interface RecognitionAlternative {
  transcript: string
  confidence: number
}

export interface RecognitionResult {
  isFinal: boolean
  length: number
  [index: number]: RecognitionAlternative
}

export interface RecognitionResults {
  length: number
  [index: number]: RecognitionResult
}

export interface RecognitionEvent {
  resultIndex: number
  results: RecognitionResults
}

export interface RecognitionErrorEvent {
  error: string
}

export interface SpeechRecognitionEngine {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionEngine

/** The engine constructor the browser ships, or null (Firefox, Safari,
 *  non-DOM runtimes) — never throws. */
export function speechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  try {
    return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
  } catch {
    return null
  }
}

/** Whether this browser can run voice navigation at all. */
export function recognitionSupported(): boolean {
  return speechRecognitionCtor() != null
}

/** Build one configured recognition session (continuous, final results
 *  only, the app language as its locale). Null when unsupported or the
 *  constructor rejects — callers degrade honestly. */
export function createRecognition(lang: string): SpeechRecognitionEngine | null {
  const Ctor = speechRecognitionCtor()
  if (!Ctor) return null
  try {
    const engine = new Ctor()
    engine.lang = lang
    engine.continuous = true
    engine.interimResults = false
    engine.maxAlternatives = 1
    return engine
  } catch {
    return null
  }
}

// ——— page reading ————————————————————————————————————————————————————

/** How much of a page "read this" will speak — a whole-page utterance chain
 *  would queue for minutes, so the main region's text is capped. */
const READ_CAP = 4000

/** The main region's visible text (for "read this"), capped to READ_CAP
 *  characters. Empty when nothing readable is on the page. */
export function mainContentText(): string {
  if (typeof document === "undefined") return ""
  try {
    const el = document.getElementById("main") ?? document.querySelector("main")
    const text = (el as HTMLElement | null)?.innerText ?? ""
    return text.replace(/\s+/g, " ").trim().slice(0, READ_CAP)
  } catch {
    return ""
  }
}

/** Whether the read-aloud engine is mid-utterance — while a "read this" is
 *  playing, the microphone hears the loudspeaker, so recognition results
 *  are then suppressed (except the lifeline "stop"). */
function speakingNow(): boolean {
  try {
    return typeof window !== "undefined" && !!window.speechSynthesis?.speaking
  } catch {
    return false
  }
}

// ——— the React hook ————————————————————————————————————————————————————

/** Options for useVoiceNavigation. */
export interface UseVoiceNavigationOptions {
  /** Route dispatch, injected by the caller so this module never imports
   *  the router (the app shell passes react-router's navigate). */
  navigate: (to: string) => void
}

/** What useVoiceNavigation hands back. */
export interface VoiceNavigation {
  /** whether this browser ships a SpeechRecognition engine at all. */
  supported: boolean
  /** true while the mic is live and commands are being parsed. */
  listening: boolean
  /** Start listening — toasts the honest Chromium notice when unsupported. */
  start: () => void
  /** Stop listening and release the microphone. */
  stop: () => void
}

/**
 * useVoiceNavigation — wires the recognition engine to the command grammar.
 *
 * start() opens a continuous session in the ACTIVE interface language (the
 * locale follows i18n.language, so commands work in all 14 languages — the
 * parser matches the localized phrases with the English fallbacks behind
 * them). Final hypotheses are parsed; commands dispatch with a toast as
 * feedback: navigation goes through the injected navigate callback, "next"
 * and "previous" page through the synthetic arrow keys every paged surface
 * already honors (plus namespaced al-voice-next / al-voice-previous events
 * any page can subscribe to), "read this" speaks the main region through
 * speech.ts (the existing voice/locale resolution), "stop" silences it and
 * "help" lists the localized command phrases.
 *
 * Chromium ends every session after a silence gap, so onend restarts the
 * engine while the user still wants the mic. While a read is playing the
 * mic hears the loudspeaker: every result but "stop" is then ignored.
 */
export function useVoiceNavigation({ navigate }: UseVoiceNavigationOptions): VoiceNavigation {
  const { t, i18n } = useTranslation()
  const supported = recognitionSupported()
  const [listening, setListening] = useState(false)
  /** the engine of the live session, for stop() to abort */
  const engineRef = useRef<SpeechRecognitionEngine | null>(null)
  /** whether the user still wants the mic (drives the onend restart) */
  const wantMicRef = useRef(false)
  /** fresh t / navigate for the engine callbacks, read at event time */
  const tRef = useRef(t)
  const navigateRef = useRef(navigate)
  useEffect(() => {
    tRef.current = t
    navigateRef.current = navigate
  }, [t, navigate])

  /** Turn the page in `direction`: the synthetic arrow keydown every paged
   *  surface already honors (the flashcard deck), plus a namespaced custom
   *  event other pages may subscribe to; surfaces without paging simply
   *  ignore it and the toast still acknowledges the command. */
  const turnPage = (direction: "next" | "previous") => {
    if (typeof window !== "undefined") {
      try {
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: direction === "next" ? "ArrowRight" : "ArrowLeft",
          }),
        )
        window.dispatchEvent(
          new CustomEvent(direction === "next" ? "al-voice-next" : "al-voice-previous"),
        )
      } catch {
        /* synthetic events unavailable — nothing to page, the toast below still fires */
      }
    }
    toast.info(direction === "next" ? tRef.current("voice.navNext") : tRef.current("voice.navPrevious"))
  }

  /** Speak the main region through speech.ts's existing voice resolution. */
  const readPage = () => {
    const body = mainContentText()
    if (!body || !speak("voice-nav-read", body, { lang: speechLangTag(i18n.language) })) {
      toast.info(tRef.current("voice.navCantRead"))
    }
  }

  /** List the localized command phrases (the grammar's own help). */
  const showHelp = () => {
    const phrases = collectCommandPhrases(tRef.current)
    const list = COMMAND_KEYS.map((key) => phrases[key][0]).filter(Boolean).join(" · ")
    toast.info(`${tRef.current("voice.navHelp")} ${list}`)
  }

  /** Dispatch one parsed command with its feedback toast. */
  const dispatch = (command: VoiceCommand) => {
    switch (command.kind) {
      case "navigate": {
        stopSpeech()
        toast.success(
          tRef.current("voice.navGoingTo", { where: tRef.current(`nav.${command.destination}`) }),
        )
        navigateRef.current(VOICE_ROUTES[command.destination])
        break
      }
      case "next":
      case "previous":
        turnPage(command.kind)
        break
      case "read":
        readPage()
        break
      case "stop":
        stopSpeech()
        toast.info(tRef.current("voice.navStopped"))
        break
      case "help":
        showHelp()
        break
    }
  }

  const lang = speechLangTag(i18n.language)

  /** fresh dispatch for the engine callbacks, read at event time (the
   *  session effect below re-arms only on listening/locale changes) */
  const dispatchRef = useRef<(command: VoiceCommand) => void>(() => {})
  useEffect(() => {
    dispatchRef.current = dispatch
  })

  // the live session — keyed on the listening flag and the recognition
  // locale, so a mid-session language switch re-arms the engine in the new
  // language. tRef/navigateRef/dispatchRef above keep the callbacks fresh
  // without re-creating the session on every render.
  useEffect(() => {
    if (!listening) return
    const engine = createRecognition(lang)
    if (!engine) {
      setListening(false)
      toast.info(tRef.current("voice.navUnsupported"))
      return
    }
    engineRef.current = engine
    wantMicRef.current = true

    engine.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!
        if (!result.isFinal) continue
        const transcript = result[0]?.transcript ?? ""
        const command = parseVoiceCommand(transcript, tRef.current)
        if (!command) {
          // while a read plays, the mic hears the loudspeaker — anything
          // but the "stop" lifeline is dropped instead of toasting noise
          if (!speakingNow()) toast.info(tRef.current("voice.navUnknown"))
          continue
        }
        if (speakingNow() && command.kind !== "stop") continue
        dispatchRef.current(command)
      }
    }

    engine.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        wantMicRef.current = false
        toast.error(tRef.current("voice.navDenied"))
        return
      }
      // transient hiccups (no-speech, aborted, network) just end the turn —
      // onend decides whether the mic stays live
    }

    engine.onend = () => {
      // Chromium closes every session after a silence gap: restart while
      // the user still wants the mic, with a breath so the loop can settle
      if (!wantMicRef.current) {
        setListening(false)
        return
      }
      window.setTimeout(() => {
        try {
          if (wantMicRef.current && engineRef.current === engine) engine.start()
        } catch {
          /* the restart raced a stop — the session is already gone */
        }
      }, 250)
    }

    try {
      engine.start()
    } catch {
      // start() throws when the engine is mid-restart or misconfigured —
      // degrade honestly rather than spinning
      setListening(false)
      toast.info(tRef.current("voice.navUnsupported"))
      return
    }

    return () => {
      wantMicRef.current = false
      engine.onresult = null
      engine.onerror = null
      engine.onend = null
      if (engineRef.current === engine) engineRef.current = null
      try {
        engine.abort()
      } catch {
        /* already dead */
      }
    }
  }, [listening, lang])

  const start = useCallback(() => {
    if (!supported) {
      toast.info(tRef.current("voice.navUnsupported"))
      return
    }
    setListening(true)
  }, [supported])

  const stop = useCallback(() => {
    wantMicRef.current = false
    setListening(false)
  }, [])

  return { supported, listening, start, stop }
}
