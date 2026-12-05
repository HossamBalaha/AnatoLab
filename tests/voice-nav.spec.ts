import { describe, expect, it } from "vitest"
import {
  collectCommandPhrases,
  ENGLISH_COMMAND_PHRASES,
  parseVoiceCommand,
  speechLangTag,
  VOICE_DESTINATIONS,
  VOICE_ROUTES,
  type VoiceCommandKey,
  type VoiceTranslate,
} from "@/lib/voiceNav"

/**
 * voice-nav.spec — the pure command parser of the voice navigation engine
 * (Task 10). The parser is exercised against the English fallback command
 * list and against injected localized strings, exactly the way the live
 * hook feeds it i18next's t().
 */

/** A translate function that simulates an untranslated locale: i18next
 *  hands back the raw key, which the parser must treat as "no localized
 *  phrase" so the English fallback list carries every command. */
const untranslated: VoiceTranslate = (key) => key

/** Parse with English-only phrases (the fallback grammar). */
const parse = (transcript: string) => parseVoiceCommand(transcript, untranslated)

describe("parseVoiceCommand — exact matches (English fallback list)", () => {
  it("matches every destination exactly", () => {
    for (const destination of VOICE_DESTINATIONS) {
      const primary = ENGLISH_COMMAND_PHRASES[destination][0]!
      expect(parse(primary)).toEqual({ kind: "navigate", destination })
    }
  })

  it("matches the action commands exactly", () => {
    expect(parse("next")).toEqual({ kind: "next" })
    expect(parse("previous")).toEqual({ kind: "previous" })
    expect(parse("read this")).toEqual({ kind: "read" })
    expect(parse("stop")).toEqual({ kind: "stop" })
    expect(parse("help")).toEqual({ kind: "help" })
  })

  it("accepts the English synonyms of the fallback list", () => {
    expect(parse("continue")).toEqual({ kind: "next" })
    expect(parse("next question")).toEqual({ kind: "next" })
    expect(parse("go back")).toEqual({ kind: "previous" })
    expect(parse("read aloud")).toEqual({ kind: "read" })
    expect(parse("cancel")).toEqual({ kind: "stop" })
    expect(parse("3d atlas")).toEqual({ kind: "navigate", destination: "atlas" })
    expect(parse("homepage")).toEqual({ kind: "navigate", destination: "home" })
  })

  it("ignores wrapping politeness and navigation filler", () => {
    expect(parse("go to the quiz please")).toEqual({ kind: "navigate", destination: "quiz" })
    expect(parse("take me to the docs")).toEqual({ kind: "navigate", destination: "docs" })
    expect(parse("open the classroom")).toEqual({ kind: "navigate", destination: "classroom" })
    expect(parse("next question please")).toEqual({ kind: "next" })
  })

  it("is case- and punctuation-insensitive", () => {
    expect(parse("GO TO THE QUIZ PLEASE")).toEqual({ kind: "navigate", destination: "quiz" })
    expect(parse("  Quiz. ")).toEqual({ kind: "navigate", destination: "quiz" })
    expect(parse("Next!")).toEqual({ kind: "next" })
    expect(parse("Read this?")).toEqual({ kind: "read" })
  })

  it("matches phrases only on word boundaries", () => {
    // "homepage" is its own phrase, but must not trip the shorter "home"
    // logic elsewhere — and "reading" must never trip the "read" command
    expect(parse("i am reading a book")).toBeNull()
    expect(parse("stop reading")).toEqual({ kind: "stop" })
  })
})

describe("parseVoiceCommand — next / previous ordering", () => {
  it("keeps next and previous strictly distinct", () => {
    expect(parse("next")).toEqual({ kind: "next" })
    expect(parse("previous")).toEqual({ kind: "previous" })
    expect(parse("next")).not.toEqual({ kind: "previous" })
    expect(parse("previous")).not.toEqual({ kind: "next" })
  })

  it("prefers the longer phrase when both could match", () => {
    // "next question" (the longer phrase) wins over the bare "next"
    expect(parse("next question")).toEqual({ kind: "next" })
    expect(parse("previous question")).toEqual({ kind: "previous" })
    // and the action commands win a length tie over a destination, so an
    // imperative like "stop the quiz" stops rather than navigating
    expect(parse("stop the quiz")).toEqual({ kind: "stop" })
  })
})

describe("parseVoiceCommand — fuzzy match (mis-heard words)", () => {
  it("forgives one typo in phrases of five or more characters", () => {
    expect(parse("atles")).toEqual({ kind: "navigate", destination: "atlas" })
    expect(parse("explorr")).toEqual({ kind: "navigate", destination: "explorer" })
    expect(parse("previus")).toEqual({ kind: "previous" })
    expect(parse("go to the atles please")).toEqual({ kind: "navigate", destination: "atlas" })
  })

  it("forgives two typos once the phrase reaches nine characters", () => {
    expect(parse("physiologgy")).toEqual({ kind: "navigate", destination: "physiology" })
    expect(parse("read thus")).toEqual({ kind: "read" })
  })

  it("never fuzzy-matches short words", () => {
    // "top" must not be heard as "stop" — four-letter words carry no budget
    expect(parse("top")).toBeNull()
    expect(parse("hell")).toBeNull()
    expect(parse("nes")).toBeNull()
  })
})

describe("parseVoiceCommand — unknown transcripts", () => {
  it("returns null for speech with no command", () => {
    expect(parse("hello world")).toBeNull()
    expect(parse("the weather is nice today")).toBeNull()
    expect(parse("tell me about the heart")).toBeNull()
  })

  it("returns null for empty or whitespace-only input", () => {
    expect(parse("")).toBeNull()
    expect(parse("   ")).toBeNull()
  })
})

describe("parseVoiceCommand — locale-aware matching (injected strings)", () => {
  /** An Arabic locale: three localized command phrases, the rest missing. */
  const arabic: VoiceTranslate = (key) => {
    const table: Record<string, string> = {
      "voice.cmd.quiz": "اختبار",
      "voice.cmd.stop": "توقف",
      "voice.cmd.next": "التالي",
      "voice.cmd.home": "الرئيسية",
    }
    return table[key] ?? key
  }

  it("matches the localized phrases exactly", () => {
    expect(parseVoiceCommand("اختبار", arabic)).toEqual({ kind: "navigate", destination: "quiz" })
    expect(parseVoiceCommand("توقف", arabic)).toEqual({ kind: "stop" })
    expect(parseVoiceCommand("التالي", arabic)).toEqual({ kind: "next" })
  })

  it("matches localized phrases inside longer sentences", () => {
    expect(parseVoiceCommand("من فضلك توقف", arabic)).toEqual({ kind: "stop" })
    expect(parseVoiceCommand("اذهب إلى الرئيسية", arabic)).toEqual({ kind: "navigate", destination: "home" })
  })

  it("keeps the English fallback working alongside the localized phrases", () => {
    expect(parseVoiceCommand("quiz", arabic)).toEqual({ kind: "navigate", destination: "quiz" })
    expect(parseVoiceCommand("stop please", arabic)).toEqual({ kind: "stop" })
    expect(parseVoiceCommand("previous", arabic)).toEqual({ kind: "previous" })
  })

  it("still returns null for unknown speech in the localized language", () => {
    expect(parseVoiceCommand("مرحبا كيف حالك", arabic)).toBeNull()
  })

  it("accepts comma-separated alternates in one localized string", () => {
    const alternates: VoiceTranslate = (key) =>
      key === "voice.cmd.quiz" ? "quiz, test" : key
    expect(parseVoiceCommand("test", alternates)).toEqual({ kind: "navigate", destination: "quiz" })
    expect(parseVoiceCommand("quiz", alternates)).toEqual({ kind: "navigate", destination: "quiz" })
  })
})

describe("collectCommandPhrases — the phrase tables", () => {
  it("places the localized phrase before the English fallbacks", () => {
    const arabic: VoiceTranslate = (key) => (key === "voice.cmd.quiz" ? "اختبار" : key)
    const phrases = collectCommandPhrases(arabic)
    expect(phrases.quiz[0]).toBe("اختبار")
    expect(phrases.quiz).toContain("quiz")
  })

  it("falls back to the English list alone when nothing is translated", () => {
    const phrases = collectCommandPhrases(untranslated)
    for (const key of Object.keys(ENGLISH_COMMAND_PHRASES) as VoiceCommandKey[]) {
      expect(phrases[key]).toEqual([...ENGLISH_COMMAND_PHRASES[key]])
    }
  })

  it("yields at least one phrase for every grammar key", () => {
    const phrases = collectCommandPhrases(untranslated)
    for (const key of Object.keys(ENGLISH_COMMAND_PHRASES) as VoiceCommandKey[]) {
      expect(phrases[key].length).toBeGreaterThan(0)
    }
  })
})

describe("voice navigation wiring data", () => {
  it("routes every destination to a path (home is the root)", () => {
    expect(VOICE_ROUTES.home).toBe("/")
    for (const destination of VOICE_DESTINATIONS) {
      expect(VOICE_ROUTES[destination]).toMatch(/^\//)
    }
    expect(VOICE_ROUTES.atlas).toBe("/atlas/body")
    expect(VOICE_ROUTES.quiz).toBe("/quiz")
  })

  it("maps every app language onto a BCP-47 speech tag", () => {
    expect(speechLangTag("en")).toBe("en-US")
    expect(speechLangTag("ar")).toBe("ar-SA")
    expect(speechLangTag("zh")).toBe("zh-CN")
    expect(speechLangTag("ur")).toBe("ur-PK")
  })

  it("strips regions to the language and defaults the empty string", () => {
    expect(speechLangTag("en-GB")).toBe("en-US")
    expect(speechLangTag("pt_BR")).toBe("pt-PT")
    expect(speechLangTag("")).toBe("en-US")
    expect(speechLangTag("xx")).toBe("xx")
  })
})
