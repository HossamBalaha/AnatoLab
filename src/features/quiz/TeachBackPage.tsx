import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { CheckCircle2, Circle, Mic, MicOff, Search, Square } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { ensureSearchIndex, structureByIdGlobal } from "@/content/loader"
import { systemAllowedByAge, useAgeGateStore } from "@/stores/ageGate"
import { useProgressStore, type FlashcardState } from "@/stores/progress"
import { review } from "@/quiz-engine/sm2"
import { todayKey, type SystemId } from "@/lib/utils"
import { systemLabel } from "@/lib/systemLabel"
import { QUIZ_CARD_BODY } from "@/features/quiz/QuizHubPage"
import type { Structure } from "@/types/content"

/**
 * TeachBackPage — the teach-back voice mode: explain a structure aloud,
 * get scored on the key terms you covered.
 *
 * The student picks a structure (a searchable picker over the whole atlas
 * index), then teaches it in their own words while the Web Speech API
 * transcribes continuously. The key-term checklist is derived honestly
 * from the structure's own card (name, latin, and the top terms its
 * summary repeats) and ticks live as each term is spoken. When speech
 * recognition is unavailable (Firefox ships none) the page says so plainly
 * and offers the same scoring as a self-check mode instead — no fake
 * microphone, no invented verdicts. Every finished session writes SM-2
 * (teachback-<sid>) and the mastery map.
 */

/** The stopwords shared by the key-term harvester and the scorer. */
const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from",
  "has", "have", "in", "into", "is", "it", "its", "of", "on", "or", "that",
  "the", "their", "there", "this", "to", "via", "was", "were", "which", "with",
  "each", "also", "than", "then", "when", "where", "will", "would", "can",
])

/** How many harvested terms ride beside the name and latin. */
const TERM_COUNT = 6

/** Tokenize text into lowercase words (stopwords dropped). */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
}

/** The key-term checklist derived from the structure's own card: the name,
 *  the latin, and up to TERM_COUNT terms harvested by tokenizing the
 *  name+latin+summary+function, counting repeats, and keeping the most
 *  frequent ones that also appear in the summary text. Pure. */
export function KeyTermsFor(structure: Structure): string[] {
  const out: string[] = [structure.name.en]
  if (structure.latin.en.trim().length > 0) out.push(structure.latin.en)
  const nameWords = new Set(words(`${structure.name.en} ${structure.latin.en}`))
  const summaryText = structure.summary.en.toLowerCase()
  const bag = words(
    `${structure.name.en} ${structure.latin.en} ${structure.summary.en} ${structure.function?.en ?? ""}`,
  )
  const counts = new Map<string, number>()
  for (const w of bag) {
    if (nameWords.has(w)) continue
    counts.set(w, (counts.get(w) ?? 0) + 1)
  }
  const harvested = [...counts.entries()]
    // only terms the summary itself uses — the checklist never teaches a
    // word the card does not repeat in its own summary
    .filter(([w]) => summaryText.includes(w))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([w]) => w)
  for (const term of harvested) {
    if (out.length >= TERM_COUNT + 2) break
    if (!out.includes(term)) out.push(term)
  }
  return out
}

/** Light lemmatization for matching: lowercase, strip punctuation, strip a
 *  trailing simple plural so "ventricles" matches "ventricle". */
function lemma(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .join(" ")
}

/** The teach-back score: which terms the transcript covered (case-
 *  insensitive, lightly lemmatized), which were missed, and the covered
 *  percentage. Pure. */
export function ScoreTeachBack(
  transcript: string,
  terms: string[],
): { hit: string[]; missed: string[]; pct: number } {
  const haystack = lemma(transcript)
  const hit: string[] = []
  const missed: string[] = []
  for (const term of terms) {
    if (haystack.includes(lemma(term))) hit.push(term)
    else missed.push(term)
  }
  const pct = terms.length === 0 ? 0 : Math.round((hit.length / terms.length) * 100)
  return { hit, missed, pct }
}

// ——— the Web Speech API, typed locally (no lib ships these) ———————————

interface RecognitionAlternative {
  transcript: string
}
interface RecognitionResult {
  isFinal: boolean
  length: number
  [index: number]: RecognitionAlternative
}
interface RecognitionEvent {
  resultIndex: number
  results: { length: number; [index: number]: RecognitionResult }
}
interface RecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  start(): void
  stop(): void
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
}
type RecognitionCtor = new () => RecognitionLike

/** Feature-detect the recognizer (Chrome/Edge ship it, Firefox does not). */
function speechRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null
  const w = window as unknown as Record<string, unknown>
  const ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as RecognitionCtor | undefined
  return typeof ctor === "function" ? ctor : null
}

/** One atlas index row in the picker (the shared search index shape). */
interface PickerRow {
  sid: string
  system: SystemId
  name: string
  latin: string
}

export function TeachBackPage() {
  const { t } = useTranslation()
  // subscribe to the confirmed age so the picker re-filters when it changes
  useAgeGateStore((s) => s.age)
  const addResult = useProgressStore((s) => s.addResult)
  const setFlashcard = useProgressStore((s) => s.setFlashcard)

  // the picker: the shared atlas index, age-filtered for this profile
  const [rows, setRows] = useState<PickerRow[] | null>(null)
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<Structure | null>(null)

  // the recording stage
  const [recording, setRecording] = useState(false)
  const [finalText, setFinalText] = useState("")
  const [interimText, setInterimText] = useState("")
  const [selfChecked, setSelfChecked] = useState<string[]>([])
  const [score, setScore] = useState<{ hit: string[]; missed: string[]; pct: number } | null>(null)
  const recognizer = useRef<RecognitionLike | null>(null)
  const finalRef = useRef("")
  const ctor = useMemo(() => speechRecognitionCtor(), [])

  useEffect(() => {
    let alive = true
    ensureSearchIndex()
      .then((index) => {
        if (!alive) return
        const adult = useAgeGateStore.getState().age
        setRows(
          index
            .filter((r) => systemAllowedByAge(r.system, adult))
            .map((r) => ({ sid: r.sid, system: r.system, name: r.name, latin: r.latin })),
        )
      })
      .catch(() => {
        if (alive) setRows([])
      })
    return () => {
      alive = false
    }
     
  }, [])

  /** The filtered picker list (name + latin + summary text match). */
  const matches = useMemo(() => {
    if (rows == null) return null
    const q = query.trim().toLowerCase()
    if (q.length === 0) return rows.slice(0, 8)
    return rows
      .filter((r) => r.name.toLowerCase().includes(q) || r.latin.toLowerCase().includes(q))
      .slice(0, 8)
  }, [rows, query])

  /** The derived checklist for the selected structure. */
  const terms = useMemo(() => (selected ? KeyTermsFor(selected) : []), [selected])

  /** The live score while the student is speaking (or the self-check picks). */
  const live = useMemo(() => {
    if (selected == null) return null
    if (ctor != null) return ScoreTeachBack(`${finalText} ${interimText}`, terms)
    return ScoreTeachBack(selfChecked.join(" "), terms)
     
  }, [selected, terms, finalText, interimText, selfChecked, ctor])

  const pickStructure = (sid: string) => {
    const found = structureByIdGlobal(sid)
    if (!found) return
    // a fresh structure resets the stage — never carries the last score over
    stopRecording()
    setSelected(found.structure)
    setFinalText("")
    setInterimText("")
    setSelfChecked([])
    setScore(null)
    finalRef.current = ""
  }

  /** Write the finished session: SM-2 teachback-<sid> + mastery. */
  const persistScore = (result: { pct: number }) => {
    if (selected == null) return
    const key = `teachback-${selected.id}`
    const base: FlashcardState =
      useProgressStore.getState().flashcards[key] ??
      { ease: 2.5, interval: 0, due: todayKey(), reps: 0, lapses: 0 }
    // the SM-2 grade mirrors the coverage: easy ≥ 85, good ≥ 60, again below
    const grade = result.pct >= 85 ? 5 : result.pct >= 60 ? 4 : 1
    setFlashcard(key, review(base, grade))
    addResult(selected.id, result.pct >= 60)
  }

  const startRecording = () => {
    if (selected == null || ctor == null) return
    try {
      const rec = new ctor()
      rec.continuous = true
      rec.interimResults = true
      rec.lang = "en-US"
      rec.onresult = (event) => {
        let interim = ""
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i]!
          const text = result[0]?.transcript ?? ""
          if (result.isFinal) {
            finalRef.current = `${finalRef.current} ${text}`.trim()
          } else {
            interim += text
          }
        }
        setFinalText(finalRef.current)
        setInterimText(interim)
      }
      rec.onerror = (event) => {
        // honest failure states: a denied microphone or a dead service
        // ends the recording with a toast, never a silent freeze
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          toast.error(t("quiz.teach.micDenied"))
        } else if (event.error === "no-speech") {
          toast.info(t("quiz.teach.noSpeech"))
        }
        setRecording(false)
      }
      rec.onend = () => {
        // the engine stopped (timeout or a quiet pause) — surface the
        // session's score so far; the student can keep going in a new take
        setRecording(false)
        setInterimText("")
      }
      recognizer.current = rec
      rec.start()
      setRecording(true)
    } catch {
      toast.error(t("quiz.teach.micDenied"))
      setRecording(false)
    }
  }

  const stopRecording = useCallback(() => {
    recognizer.current?.stop()
    setRecording(false)
    setInterimText("")
  }, [])

  // the recognizer is released whenever the stage unmounts or swaps
  useEffect(() => () => recognizer.current?.stop(), [])

  const finish = () => {
    stopRecording()
    if (selected == null || terms.length === 0) return
    const result =
      ctor != null
        ? ScoreTeachBack(finalText, terms)
        : ScoreTeachBack(selfChecked.join(" "), terms)
    setScore(result)
    persistScore(result)
  }

  const resetStage = () => {
    stopRecording()
    setFinalText("")
    setInterimText("")
    setSelfChecked([])
    setScore(null)
    finalRef.current = ""
  }

  const checklist = score ?? live
  const showStage = selected != null

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight">
          <Mic className="size-6 text-primary" aria-hidden />
          {t("quiz.teachbackTitle")}
        </h1>
        <Link to="/quiz" className="text-sm font-semibold text-ink-soft hover:text-primary">
          {t("quiz.hub")}
        </Link>
      </div>
      <p className="max-w-3xl pb-6 text-sm text-ink-soft">{t("quiz.teachbackDesc")}</p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        {/* the structure picker */}
        <Card>
          <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY}`}>
            <label className="grid gap-1.5 text-sm font-bold" htmlFor="teachback-search">
              {t("quiz.teach.pick")}
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
              <input
                id="teachback-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("quiz.teach.searchPlaceholder")}
                className="h-11 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm outline-none transition-colors focus:border-primary"
              />
            </div>
            {matches == null ? (
              <p className="py-6 text-center text-sm text-ink-faint" role="status">
                {t("common.loading")}
              </p>
            ) : matches.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-faint">{t("quiz.teach.noMatches")}</p>
            ) : (
              <ul className="grid max-h-[19rem] gap-1.5 overflow-y-auto pr-1">
                {matches.map((row) => (
                  <li key={row.sid}>
                    <button
                      type="button"
                      onClick={() => pickStructure(row.sid)}
                      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                        selected?.id === row.sid
                          ? "border-primary bg-primary-soft/40"
                          : "border-line bg-surface hover:border-primary hover:bg-surface-2"
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{row.name}</span>
                        {row.latin && (
                          <span className="block truncate text-xs italic text-ink-faint">{row.latin}</span>
                        )}
                      </span>
                      <span className="shrink-0 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                        {systemLabel(row.system)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* the recording stage */}
        {showStage ? (
          <div className="grid content-start gap-4">
            {score ? (
              /* the score card */
              <Card>
                <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
                  <p className="text-5xl font-black text-primary">{score.pct}%</p>
                  <p className="text-sm text-ink-soft">{t("quiz.teach.scoreNote")}</p>
                  <div className="mx-auto grid w-full max-w-md gap-2 text-left">
                    <p className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                      {t("quiz.teach.hit")} · {score.hit.length}/{terms.length}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {score.hit.map((term) => (
                        <span
                          key={term}
                          className="inline-flex items-center gap-1 rounded-full border border-correct/40 bg-correct-soft px-2 py-0.5 text-xs font-semibold"
                        >
                          <CheckCircle2 className="size-3 text-correct" aria-hidden />
                          {term}
                        </span>
                      ))}
                    </div>
                    {score.missed.length > 0 && (
                      <>
                        <p className="pt-1 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                          {t("quiz.teach.missed")}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {score.missed.map((term) => (
                            <span
                              key={term}
                              className="inline-flex items-center gap-1 rounded-full border border-line bg-bg-soft px-2 py-0.5 text-xs font-semibold text-ink-faint"
                            >
                              <Circle className="size-3" aria-hidden />
                              {term}
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button onClick={resetStage}>
                      <Mic className="size-4" />
                      {t("quiz.teach.again")}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        resetStage()
                        setSelected(null)
                      }}
                    >
                      {t("quiz.teach.another")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <>
                <Card>
                  <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-lg font-black leading-tight">{selected!.name.en}</p>
                        {selected!.latin.en && (
                          <p className="truncate text-sm italic text-ink-faint">{selected!.latin.en}</p>
                        )}
                      </div>
                      {recording && (
                        <Badge variant="accent">
                          <span className="mr-1 inline-block size-1.5 animate-pulse rounded-full bg-accent" aria-hidden />
                          {t("quiz.teach.listening")}
                        </Badge>
                      )}
                    </div>
                    {terms.length > 0 && (
                      <div>
                        <p className="pb-1.5 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                          {t("quiz.teach.terms")}
                        </p>
                        {ctor != null ? (
                          /* the live checklist — ticks as each term is spoken */
                          <ul className="grid gap-1.5 sm:grid-cols-2">
                            {terms.map((term) => {
                              const covered = checklist?.hit.includes(term) ?? false
                              return (
                                <li
                                  key={term}
                                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-sm font-medium transition-colors ${
                                    covered ? "border-correct/50 bg-correct-soft text-ink" : "border-line bg-surface text-ink-soft"
                                  }`}
                                >
                                  {covered ? (
                                    <CheckCircle2 className="size-4 shrink-0 text-correct" aria-hidden />
                                  ) : (
                                    <Circle className="size-4 shrink-0 text-ink-faint" aria-hidden />
                                  )}
                                  <span className="truncate">{term}</span>
                                </li>
                              )
                            })}
                          </ul>
                        ) : (
                          /* self-check mode: the same terms as honest checkboxes */
                          <ul className="grid gap-1.5 sm:grid-cols-2">
                            {terms.map((term) => {
                              const covered = selfChecked.includes(term)
                              return (
                                <li key={term}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelfChecked((prev) =>
                                        prev.includes(term) ? prev.filter((x) => x !== term) : [...prev, term],
                                      )
                                    }
                                    aria-pressed={covered}
                                    className={`flex w-full items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-sm font-medium transition-colors ${
                                      covered
                                        ? "border-correct/50 bg-correct-soft text-ink"
                                        : "border-line bg-surface text-ink-soft hover:border-primary"
                                    }`}
                                  >
                                    {covered ? (
                                      <CheckCircle2 className="size-4 shrink-0 text-correct" aria-hidden />
                                    ) : (
                                      <Circle className="size-4 shrink-0 text-ink-faint" aria-hidden />
                                    )}
                                    <span className="truncate">{term}</span>
                                  </button>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {ctor == null ? (
                  /* the honest no-recognition notice */
                  <p className="flex items-start gap-2 rounded-xl bg-bg-soft/70 p-3 text-sm text-ink-soft">
                    <MicOff className="mt-0.5 size-4 shrink-0 text-ink-faint" aria-hidden />
                    {t("quiz.teach.selfCheckNotice")}
                  </p>
                ) : (
                  /* the live transcript */
                  <Card>
                    <CardContent className={`grid gap-2 ${QUIZ_CARD_BODY}`}>
                      <p className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                        {t("quiz.teach.transcript")}
                      </p>
                      <p
                        className="min-h-24 rounded-xl bg-bg-soft/60 p-3 text-sm leading-relaxed"
                        aria-live="polite"
                      >
                        {finalText || interimText ? (
                          <>
                            {finalText}
                            <span className="text-ink-faint">{interimText}</span>
                          </>
                        ) : (
                          <span className="italic text-ink-faint">{t("quiz.teach.transcriptEmpty")}</span>
                        )}
                      </p>
                    </CardContent>
                  </Card>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {ctor != null &&
                    (recording ? (
                      <Button variant="default" onClick={stopRecording}>
                        <Square className="size-4" />
                        {t("quiz.teach.stopTeaching")}
                      </Button>
                    ) : (
                      <Button onClick={startRecording} disabled={terms.length === 0}>
                        <Mic className="size-4" />
                        {t("quiz.teach.startTeaching")}
                      </Button>
                    ))}
                  {ctor != null && !recording && (finalText.trim().length > 0 || selfChecked.length > 0) && (
                    <Button variant="outline" onClick={finish}>
                      {t("quiz.teach.scoreSession")}
                    </Button>
                  )}
                  {ctor == null && (
                    <Button onClick={finish} disabled={selfChecked.length === 0}>
                      {t("quiz.teach.scoreSession")}
                    </Button>
                  )}
                </div>
                {checklist != null && terms.length > 0 && (
                  <div className="grid gap-1.5">
                    <Progress value={checklist.pct} />
                    <p className="text-xs font-semibold text-ink-faint">
                      {t("quiz.teach.coveredCount", {
                        hit: checklist.hit.length,
                        total: terms.length,
                      })}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          /* no structure selected yet — the picker explains itself */
          <Card>
            <CardContent className={`grid min-h-64 place-items-center text-center ${QUIZ_CARD_BODY}`}>
              <div className="grid justify-center gap-2">
                <Mic className="mx-auto size-10 text-ink-faint/60" aria-hidden />
                <p className="max-w-sm text-sm leading-relaxed text-ink-soft">
                  {t("quiz.teach.stageHint")}
                </p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </section>
  )
}
