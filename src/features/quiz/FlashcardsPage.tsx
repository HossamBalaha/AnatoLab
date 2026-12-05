import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, ArrowRight, Brain, Download, FileText, FlaskConical, FlipHorizontal2, Layers3, PackageOpen, RotateCcw, Scissors, Shuffle, Sparkles, Square, Stethoscope, Upload, Volume2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { SpeakButton } from '@/components/common/SpeakButton'
import { SkeletonBlock } from '@/components/common/skeleton/SkeletonLoader'
import { loadPhysio, loadSystem } from '@/content/loader'
import { buildLabCards, loadPhysioIndex, type LabCardItem } from '@/features/physiology/labCards'
import { asset, isQuizSystemId, todayKey, type QuizSystemId } from '@/lib/utils'
import { systemAllowedByAge, useAgeGateRedirect, useAgeGateStore } from "@/stores/ageGate"
import { useProgressStore, type FlashcardState } from '@/stores/progress'
import { useThemeStore } from '@/stores/theme'
import { useQuizSettingsStore } from '@/stores/quizSettings'
import { isDue, review, type Grade } from '@/quiz-engine/sm2'
import { onSpeechChange, speak, stopSpeech } from '@/lib/speech'
import { buildQuizReportHTML, exportReportHTMLFile, exportReportPDF, reportFilename, reportTexts, type QuizReportOptions, type ReportQuestionRow, type ReportStatRow } from '@/lib/report'
import { exportQuizReportPdfSafe } from '@/lib/reportPdf'
import { downloadTextFile, exportSystemSrsDeck } from '@/lib/srsExport'
import { exportSystemSrsDeckApkg, apkgExportSupported } from '@/lib/apkgExport'
import { ApkgImportError, importApkgIntoDeck, importTsvIntoDeck } from '@/lib/apkgImport'
import { Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { PagePrintButton } from '@/components/common/PagePrint'
import { usePrintScope } from '@/lib/printScope'
import { buildPaperQuizElement } from '@/lib/printQuiz'
import { CutCardsDialog } from '@/features/quiz/CutCardsDialog'
import type { Structure } from '@/types/content'
import type { SystemId } from '@/lib/utils'
import { QUIZ_CARD_BODY, QuizLoadError } from '@/features/quiz/QuizHubPage'
import { systemLabel } from '@/lib/systemLabel'
import { tEn } from '@/i18n'

interface CardItem {
  id: string
  kind: 'structure' | 'fact' | 'lab'
  system: string
  front: string
  latin?: string
  back: string
  ref?: { k: string; v: string }
  clinical?: string
  tag: string
  sm2: FlashcardState | undefined
}

interface FactCard {
  id: string
  system: string
  front: { en: string }
  back: { en: string }
  tag: string
}

type DeckFilter = 'all' | 'structure' | 'fact' | 'lab'

/** FlashcardsSkeleton — the layout-matched loading placeholder (SKL-04/
 *  SKL-17): title row, the flip-card footprint and the grade-button row,
 *  with live-region semantics so the busy state is announced. */
function FlashcardsSkeleton() {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="mx-auto max-w-3xl px-4 py-6 sm:px-6"
    >
      {/* the only readable text — every shimmer shape below is decorative */}
      <span className="sr-only">{t("common.loading")}</span>
      {/* header row: title + due badge */}
      <div className="flex items-center justify-between pb-4">
        <SkeletonBlock className="h-8 w-56 rounded-lg" />
        <SkeletonBlock className="h-6 w-16 rounded-full" delay={80} />
      </div>
      {/* the flip-card footprint */}
      <SkeletonBlock className="h-[19rem] w-full rounded-2xl" delay={160} />
      {/* the grade-button row */}
      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonBlock key={i} className="h-11 rounded-xl" delay={240 + i * 90} />
        ))}
      </div>
    </div>
  )
}

/** A per-system accent hue (degrees) for the system color-coding badges —
 *  one distinct hue per anatomical system so a deck is recognizable at a
 *  glance from its cards. */
const SYSTEM_HUES: Record<string, number> = {
  skeletal: 25,
  muscular: 5,
  cardiovascular: 350,
  respiratory: 190,
  nervous: 265,
  digestive: 45,
  urinary: 160,
  endocrine: 90,
  lymphatic: 220,
  integumentary: 30,
  reproductive: 315,
  general: 210,
}

/** The system color-coding chip carried by every card face. */
function SystemBadge({ system }: { system: string }) {
  const { t } = useTranslation()
  const hue = SYSTEM_HUES[system] ?? 210
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide"
      style={{
        borderColor: `hsl(${hue} 70% 55% / 0.35)`,
        background: `hsl(${hue} 70% 55% / 0.12)`,
        color: `hsl(${hue} 60% 38%)`,
      }}
      title={t('quiz.systemBadge', { system: system.replace(/-/g, ' ') })}
    >
      <span className="size-1.5 rounded-full" style={{ background: `hsl(${hue} 70% 50%)` }} aria-hidden />
      {system.replace(/-/g, ' ')}
    </span>
  )
}

/** One control-bar button — icon + label + optional keyboard-shortcut badge. */
function CtlBtn({
  onClick,
  disabled,
  title,
  kbd,
  children,
  variant = 'soft',
  primary,
}: {
  onClick: () => void
  disabled?: boolean
  title: string
  kbd?: string
  children: React.ReactNode
  variant?: 'soft' | 'outline' | 'ghost' | 'default'
  primary?: boolean
}) {
  return (
    <Button
      variant={primary ? 'default' : variant}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xl',
        primary && 'shadow-sm',
      )}
    >
      {children}
      {kbd && (
        <kbd className="pointer-events-none ml-1 hidden rounded border border-line bg-surface-2 px-1 py-px text-[0.5625rem] font-bold text-ink-faint sm:inline-block">
          {kbd}
        </kbd>
      )}
    </Button>
  )
}

export function FlashcardsPage() {
  const { t } = useTranslation()
  const { system: raw } = useParams()
  const system = isQuizSystemId(raw ?? '') ? (raw as QuizSystemId) : 'skeletal'
  // the age gate: an age-sensitive deck redirects to the hub until an adult age is confirmed
  useAgeGateRedirect(systemAllowedByAge(system, useAgeGateStore.getState().age), '/quiz')
  const [searchParams] = useSearchParams()
  const flashcards = useProgressStore((s) => s.flashcards)
  const setFlashcard = useProgressStore((s) => s.setFlashcard)
  const touchStudy = useProgressStore((s) => s.touchStudy)
  const flashcardFlip = useThemeStore((s) => s.flashcardFlip)
  const reduceMotion = useThemeStore((s) => s.reduceMotion)
  const animate = flashcardFlip && !reduceMotion
  // advanced session settings — URL params over the persisted store
  const storeSettings = useQuizSettingsStore((s) => s.flashcards)
  const setStoreSettings = useQuizSettingsStore((s) => s.setFlashcards)
  const direction =
    searchParams.get('dir') === 'back' || searchParams.get('dir') === 'mixed'
      ? searchParams.get('dir')
      : storeSettings.direction
  const dueOnly = searchParams.get('due') === '1' ? true : storeSettings.dueOnly
  // the session size — 0 walks the full deck; a positive limit caps the
  // session at that many cards (the scheduler's order still picks WHICH)
  const sessionLimitParam = searchParams.get('limit')
  const sessionLimit =
    sessionLimitParam != null && /^\d+$/.test(sessionLimitParam)
      ? Math.max(1, Math.min(500, Number(sessionLimitParam)))
      : storeSettings.sessionLimit

  const [structures, setStructures] = useState<Structure[] | null>(null)
  const [facts, setFacts] = useState<FactCard[] | null>(null)
  // the deck filter initialises from the advanced settings (URL may override);
  // a ?topic= param narrows the LAB deck to ONE physiology lab (the SR
  // study-session scheduler's per-lab sessions — LAB-SCHED-01)
  const schedulerTopic = searchParams.get('topic')
  const [deckFilter, setDeckFilter] = useState<DeckFilter>(
    searchParams.get('deck') === 'structure' || searchParams.get('deck') === 'fact' || searchParams.get('deck') === 'lab'
      ? (searchParams.get('deck') as DeckFilter)
      : storeSettings.deck,
  )
  const [flipped, setFlipped] = useState(false)
  const [pos, setPos] = useState(0)
  const [sessionDone, setSessionDone] = useState(false)
  // SR-EXPORT-01: the deck-export busy flag — the button stays disabled
  // while the three decks (structure + fact + lab) stream into the CSV
  const [exporting, setExporting] = useState(false)
  // SR-IMPORT-01: the import busy flag + the hidden file input driving it.
  const [importing, setImporting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  // QUIZ-01 companion: the shuffle permutation — null keeps the scheduler's
  // frozen order; a set permutation re-orders the SAME frozen cards without
  // re-reading live progress (shuffle must never rebuild the queue)
  const [shuffleOrder, setShuffleOrder] = useState<number[] | null>(null)
  // SKL-04: a failed deck load flips this flag — the retryable error card
  // re-runs both fetches by bumping the attempt counter
  const [labCards, setLabCards] = useState<LabCardItem[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  // QUIZ-01: the session identity — bumping it re-sorts the frozen queue
  // from the current scheduler state; grading never rebuilds the deck
  const [sessionKey, setSessionKey] = useState(0)
  // session report data: the grade tally + the reviewed-card log, feeding
  // the export on the completion card.
  const [sessionGrades, setSessionGrades] = useState<Record<Grade, number>>({ 1: 0, 3: 0, 4: 0, 5: 0 })
  const [sessionLog, setSessionLog] = useState<{ id: string; front: string; back: string; grade: Grade }[]>([])
  // FC-CUTOUT-01: the cut-out flashcard sheet dialog's open flag
  const [cutOpen, setCutOpen] = useState(false)

  // the system's SR lab deck (LAB-SR-01): the labs whose system matches the
  // route, converted into flashcards through the shared builder — the SAME
  // SM-2 keys the lab's own verdicts grade, so a card scheduled in the lab
  // resurfaces here with its history intact, and vice versa. A ?topic=
  // param narrows the deck to ONE lab (the scheduler's per-lab session).
  useEffect(() => {
    let alive = true
    setLabCards(null)
    void loadPhysioIndex()
      .then(async (idx) => {
        if (!alive || idx == null) return
        const topics = idx.bySystem?.[system] ?? []
        const wanted = schedulerTopic != null ? topics.filter((tp) => tp === schedulerTopic) : topics
        const decks = await Promise.all(wanted.map((tp) => loadPhysio(tp)))
        if (!alive) return
        setLabCards(decks.filter((f) => f != null).flatMap((f) => buildLabCards(f as NonNullable<typeof f>)))
      })
      .catch(() => {
        if (alive) setLabCards([])
      })
    return () => {
      alive = false
    }
  }, [system, schedulerTopic])

  useEffect(() => {
    let alive = true
    // a fresh attempt always clears the failure flag and stale data first
    setLoadFailed(false)
    setStructures(null)
    setFacts(null)
    loadSystem(system)
      .then((b) => {
        if (!alive) return
        // a null bundle (unresolvable system) is surfaced as a failure too
        if (!b) {
          setLoadFailed(true)
          return
        }
        setStructures(b.anatomy.structures)
      })
      .catch(() => {
        // SKL-04: a rejected bundle fetch must surface, not strand the deck
        if (alive) setLoadFailed(true)
      })
    // the high-yield fact deck ships as one shared file; filter to this system
    fetch(asset('data/flashcards.json'))
      .then((r) => r.json())
      .then((m: { cards: FactCard[] }) => {
        if (!alive) return
        setFacts((m.cards ?? []).filter((c) => c.system === system || c.system === 'general'))
      })
      .catch(() => {
        if (alive) setFacts([])
      })
    return () => {
      alive = false
    }
  }, [system, loadAttempt])

  // QUIZ-01: the deck is FROZEN per session — computed once for a given
  // deck source + system + session identity, never from the mutable
  // flashcard progress. Grading advances the position pointer through this
  // array, so no due card is skipped and no scheduled card surfaces
  // mid-session; re-sorting happens only on an explicit restart (the
  // sessionKey bump) or a deck/source switch.
  const deck = useMemo<CardItem[] | null>(() => {
    if (!structures || !facts) return null
    // snapshot the scheduler state at session build time — an imperative
    // store read keeps the memo independent of live progress updates
    const progress = useProgressStore.getState().flashcards
    const items: CardItem[] = []
    if (deckFilter === 'all' || deckFilter === 'structure') {
      for (const s of structures) {
        items.push({
          id: s.id,
          kind: 'structure',
          system,
          front: s.name.en,
          latin: s.latin.en,
          back: s.summary.en,
          ref: s.deepRef.en[0],
          clinical: s.clinical.en[0],
          tag: 'anatomy',
          sm2: progress[s.id],
        })
      }
    }
    if (deckFilter === 'all' || deckFilter === 'fact') {
      for (const c of facts) {
        items.push({
          id: c.id,
          kind: 'fact',
          system: c.system,
          front: c.front.en,
          back: c.back.en,
          tag: c.tag,
          sm2: progress[c.id],
        })
      }
    }
    // the SR lab deck (LAB-SR-01): formula cards + scenario verdicts ride
    // the same queue — the lab-keyed SM-2 states schedule them together with
    // every other card the daily rounds walk
    if (deckFilter === 'all' || deckFilter === 'lab') {
      for (const c of labCards ?? []) {
        items.push({ ...c, sm2: progress[c.id] })
      }
    }
    // the due-only filter keeps just the cards the scheduler would show today
    const filtered = dueOnly ? items.filter((it) => (it.sm2 ? isDue(it.sm2) : true)) : items
    const sorted = filtered.sort((a, b) => {
      const aDue = a.sm2 ? isDue(a.sm2) : true
      const bDue = b.sm2 ? isDue(b.sm2) : true
      if (aDue !== bDue) return aDue ? -1 : 1
      if (!a.sm2) return -1
      if (!b.sm2) return 1
      return a.sm2.ease - b.sm2.ease
    })
    // the session size — a positive limit walks only the FIRST `limit` cards
    // of the scheduler's order (0 = the full deck)
    return sessionLimit > 0 ? sorted.slice(0, sessionLimit) : sorted
    // `flashcards` is deliberately absent from the deps: the queue must not
    // re-sort underneath a running session (QUIZ-01)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structures, facts, labCards, system, deckFilter, sessionKey, dueOnly, sessionLimit])

  // the LIVE queue the session walks: the frozen deck in the scheduler's
  // order, or under the shuffle permutation when one is active. The
  // permutation re-orders the same frozen cards only — never a re-read of
  // live progress (QUIZ-01).
  const orderedDeck = useMemo<CardItem[] | null>(() => {
    if (!deck) return null
    if (!shuffleOrder) return deck
    return shuffleOrder.map((i) => deck[i]).filter(Boolean)
  }, [deck, shuffleOrder])

  const current = orderedDeck?.[pos] ?? null
  const total = orderedDeck?.length ?? 0
  // the due badge tracks the LIVE scheduler — graded cards drop out of the
  // count even though the session queue underneath stays frozen (QUIZ-01)
  const dueCount = deck
    ? deck.filter((card) => {
        const st = flashcards[card.id]
        return st ? isDue(st) : true
      }).length
    : 0

  const grade = (g: Grade) => {
    if (!current) return
    // QUIZ-01: SM-2 updates still flow through the progress store — the
    // queue stays frozen but the scheduler state stays live
    const base: FlashcardState =
      flashcards[current.id] ??
      current.sm2 ?? { ease: 2.5, interval: 0, due: todayKey(), reps: 0, lapses: 0 }
    const next = review(base, g)
    setFlashcard(current.id, next)
    touchStudy()
    // the session report tally — counts and the card log for the export.
    setSessionGrades((prev) => ({ ...prev, [g]: prev[g] + 1 }))
    setSessionLog((prev) => [...prev, { id: current.id, front: current.front, back: current.back, grade: g }])
    setFlipped(false)
    if (pos + 1 >= total) setSessionDone(true)
    else setPos((p) => p + 1)
  }

  /** prev/next browse navigation — moves through the frozen queue WITHOUT
   *  grading (SM-2 stays untouched; the card can still be graded on return). */
  const goPrev = useCallback(() => {
    setPos((p) => Math.max(0, p - 1))
    setFlipped(false)
  }, [])
  const goNext = useCallback(() => {
    setPos((p) => Math.min(total - 1, p + 1))
    setFlipped(false)
  }, [total])

  /** shuffle the frozen deck — a random permutation of the SAME cards; the
   *  queue never re-reads live scheduler state (QUIZ-01). */
  const shuffleDeck = useCallback(() => {
    if (!deck) return
    const idx = deck.map((_, i) => i)
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[idx[i], idx[j]] = [idx[j], idx[i]]
    }
    setShuffleOrder(idx)
    setPos(0)
    setFlipped(false)
    setSessionDone(false)
  }, [deck])

  /** read the card aloud — the visible face first, then the hidden one */
  const pronounce = useCallback(() => {
    if (!current) return
    const promptText = direction === 'back' ? current.back : `${current.front}${current.latin ? `. ${current.latin}.` : ''}`
    const answerText = direction === 'back' ? `${current.front}${current.latin ? `. ${current.latin}.` : ''}` : current.back
    speak(`fc-${current.id}-${flipped ? 'back' : 'front'}-bar`, flipped ? answerText : promptText)
  }, [current, flipped, direction])

  /** the control bar's pronounce id — the one speak() above talks under. */
  const barId = current ? `fc-${current.id}-${flipped ? 'back' : 'front'}-bar` : null
  // the live talking state: true while THIS card's bar utterance is playing,
  // false again the moment it completes or is swapped/stopped — so the
  // button reads Pronounce → Stop → Pronounce across a full playback
  const [barTalking, setBarTalking] = useState(false)
  useEffect(() => {
    if (!barId) {
      setBarTalking(false)
      return
    }
    return onSpeechChange((activeId) => setBarTalking(activeId === barId))
  }, [barId])

  /** keyboard shortcuts: Space flips, ← / → browse, the exact controls the
   *  bar's badges advertise — ignored while typing in an input/textarea. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault()
        setFlipped((f) => !f)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        goPrev()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        goNext()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goPrev, goNext])

  /** explicit session restart — the only path that re-sorts the queue from
   *  the current scheduler state (QUIZ-01). */
  const restartSession = () => {
    setSessionKey((k) => k + 1)
    setPos(0)
    setFlipped(false)
    setSessionDone(false)
    setShuffleOrder(null)
    setSessionGrades({ 1: 0, 3: 0, 4: 0, 5: 0 })
    setSessionLog([])
  }

  /** SR-EXPORT-01 — one-click deck export: this system's three SM-2 decks
   *  (structure + fact + lab cards, each carrying its live SM-2 state)
   *  rendered as an Anki-importable CSV and downloaded locally. The general
   *  science deck has no anatomy/lab content, so its export button hides. */
  const deckSystem: SystemId | null = (['skeletal', 'muscular', 'cardiovascular', 'urinary', 'respiratory', 'nervous', 'digestive', 'endocrine', 'lymphatic', 'integumentary', 'reproductive'] as const).includes(
    system as SystemId,
  )
    ? (system as SystemId)
    : null
  const exportDeck = async () => {
    if (!deckSystem) return
    setExporting(true)
    try {
      const { csv, count } = await exportSystemSrsDeck(deckSystem)
      const stamp = new Date().toISOString().slice(0, 10)
      downloadTextFile(`anatolab-srs-${deckSystem}-${stamp}.csv`, csv)
      // the completion note — cards exported + the Anki hint
      console.info(`[anatolab] SR deck exported: ${count} cards (${deckSystem})`)
    } finally {
      setExporting(false)
    }
  }

  /** SR-EXPORT-02 — the same system deck as a REAL Anki .apkg binary
   *  (SQLite collection + ZIP; sql.js loads at runtime from its CDN). A
   *  CDN hiccup falls back to the CSV path with a note. */
  const exportDeckApkg = async () => {
    if (!deckSystem) return
    setExporting(true)
    try {
      const { count } = await exportSystemSrsDeckApkg(deckSystem)
      if (count === 0) return
      console.info(`[anatolab] SR deck exported as .apkg: ${count} cards (${deckSystem})`)
    } catch {
      await exportDeck()
    } finally {
      setExporting(false)
    }
  }

  /** SR-IMPORT-01 — the reverse of the two exports: an Anki .apkg binary
   *  parsed with the in-house ZIP + SQLite reader (zero runtime deps) or a
   *  plain front⇥back .tsv/.csv list, synced into the SM-2 deck store via
   *  setFlashcard so the live schedule (due, interval, ease, reps, lapses)
   *  survives the trip. Every failure surfaces as a toast, never silently. */
  const importDeckFile = async (file: File) => {
    setImporting(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const lowerName = file.name.toLowerCase()
      const isTextList = lowerName.endsWith('.tsv') || lowerName.endsWith('.csv')
      const result = isTextList
        ? importTsvIntoDeck(new TextDecoder().decode(bytes))
        : await importApkgIntoDeck(bytes)
      if (result.imported === 0) {
        toast.info(t('quiz.importDeckEmpty'))
        return
      }
      toast.success(
        t('quiz.importDeckDone', { imported: result.imported, skipped: result.skipped }),
      )
      toast.info(
        isTextList
          ? t('quiz.importDeckSummaryNew', { model: result.model })
          : t('quiz.importDeckSummary', { model: result.model }),
      )
    } catch (err) {
      if (err instanceof ApkgImportError && err.code === 'zstd') {
        toast.error(t('quiz.importDeckUnsupported'))
      } else {
        toast.error(
          t('quiz.importDeckFailed', { message: err instanceof Error ? err.message : String(err) }),
        )
      }
    } finally {
      setImporting(false)
    }
  }

  /** The grade label shown in the session report rows. */
  const gradeLabel = (g: Grade): string =>
    g === 1 ? t('quiz.flashcards.again') : g === 3 ? t('quiz.flashcards.hard') : g === 4 ? t('quiz.flashcards.good') : t('quiz.flashcards.easy')

  // EXPORT: the flashcard session summary — retention medallion (good+easy
  // share), the grade tally as stat chips and every graded card as a row.
  // The options feed BOTH exports (the true jsPDF file + the HTML fallback).
  const reportOpts = useMemo<QuizReportOptions | null>(() => {
    if (sessionLog.length === 0) return null
    const graded = sessionLog.length
    const retention = ((sessionGrades[4] + sessionGrades[5]) / graded) * 100
    const stats: ReportStatRow[] = [
      { label: t('quiz.flashcards.again'), value: String(sessionGrades[1]) },
      { label: t('quiz.flashcards.hard'), value: String(sessionGrades[3]) },
      { label: t('quiz.flashcards.good'), value: String(sessionGrades[4]) },
      { label: t('quiz.flashcards.easy'), value: String(sessionGrades[5]) },
      { label: t('quiz.flashcards.due'), value: String(dueCount) },
    ]
    const questions: ReportQuestionRow[] = sessionLog.map((c) => ({
      question: c.front,
      yourAnswer: gradeLabel(c.grade),
      correctAnswer: c.back,
      verdict: c.grade === 1 ? 'wrong' : c.grade === 3 ? 'skipped' : 'correct',
    }))
    return {
      title: t('report.sessionTitle'),
      subtitle: `${t('quiz.flashcards.title')} · ${system.replace(/-/g, ' ')}`,
      dateLabel: new Date().toLocaleString(),
      scorePct: retention,
      correct: sessionGrades[4] + sessionGrades[5],
      total: graded,
      stats,
      questions,
      texts: reportTexts(t),
      // PDF-T: the paper's English twin for non-Latin locales
      textsEn: reportTexts(tEn),
    }
    // gradeLabel is a stable pure helper over t — excluded from deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionLog, sessionGrades, dueCount, system, t])
  const reportHtml = useMemo(
    () => (reportOpts ? buildQuizReportHTML(reportOpts) : null),
    [reportOpts],
  )

  // the live deck mastery pill — the share of the frozen deck carrying an
  // SM-2 state that has survived at least one review (interval ≥ 1 day)
  const masteryPct = useMemo(() => {
    if (!deck || deck.length === 0) return 0
    const mastered = deck.filter((c) => c.sm2 != null && c.sm2.interval >= 1).length
    return Math.round((mastered / deck.length) * 100)
  }, [deck])

  /** the honest next-review interval a grade would schedule for the CURRENT
   *  card — computed from its own SM-2 state, never invented. */
  const nextIntervalLabel = useCallback(
    (g: Grade): string => {
      if (!current) return '—'
      const base: FlashcardState =
        flashcards[current.id] ??
        current.sm2 ?? { ease: 2.5, interval: 0, due: todayKey(), reps: 0, lapses: 0 }
      const next = review(base, g)
      if (next.interval <= 0) return t('quiz.flashcards.today')
      return t('quiz.flashcards.inDays', { count: next.interval })
    },
    // gradeLabel is a stable pure helper over t — excluded from deps.
    [current, flashcards, t],
  )

  // QUIZ-PAPER: the flashcard session prints as a purpose-built TERM SHEET —
  // every card of the frozen deck as a numbered front term with a ruled
  // write-in line, plus the definitions in the fresh-page key column (cover
  // it to self-test) — not a clone of the single live card. Sits BEFORE
  // the failed-deck early return so the hook order never changes.
  usePrintScope(
    () =>
      deck != null && deck.length > 0
        ? buildPaperQuizElement({
            instructions: t('quiz.flashcards.paperIntro'),
            keyLabel: t('quiz.paper.key'),
            items: deck.map((c) => ({
              stem: c.latin != null && c.latin.length > 0 ? `${c.front} (${c.latin})` : c.front,
              answer: c.back,
            })),
          })
        : null,
    `${t('quiz.flashcards.title')} · ${systemLabel(system)}`,
    t('quiz.subtitle'),
  )


  if (loadFailed || (deck != null && deck.length === 0)) {
    // SKL-04: a failed (or impossibly empty) deck load surfaces a retryable
    // error card — never an eternal plain-text "Loading" line
    return (
      <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <QuizLoadError onRetry={() => setLoadAttempt((a) => a + 1)} />
      </section>
    )
  }

  if (!deck || !current) {
    // SKL-04/SKL-17: a layout-matched skeleton with live-region semantics
    return <FlashcardsSkeleton />
  }

  const c = current
  // the live SM-2 state for the current card — falls back to the frozen
  // session snapshot before the store carries one
  const liveSm2 = flashcards[c.id] ?? c.sm2
  // the study direction: answer-first cards swap the two faces; mixed flips
  // per card on a stable hash so a card never changes orientation mid-session
  const cardReversed =
    direction === 'back' ||
    (direction === 'mixed' && (c.id.split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 997, 7) % 2 === 1))
  const facePrompt = cardReversed ? c.back : c.front
  const faceAnswer = cardReversed ? c.front : c.back

  return (
    <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div data-print-hide className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="text-2xl font-black tracking-tight">
          {t('quiz.flashcards.title')}{' '}
          <span className="capitalize text-primary">{systemLabel(system)}</span>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          {/* PAGE-PRINT-01: the whole flashcards session prints (→ Save as
              PDF) — the run's card flow is a study artifact too */}
          <PagePrintButton />
          {/* FC-CUTOUT-01: printable cut-out card sheets — fronts plus
              aligned backs for double-sided printing */}
          <button
            type="button"
            className="d-inline-flex align-items-center gap-1.5 btn btn-soft btn-sm"
            onClick={() => setCutOpen(true)}
            aria-label={t('quiz.cutout.button')}
            title={t('quiz.cutout.buttonHint')}
            data-testid="cutout-button"
          >
            <Scissors className="size-3.5" aria-hidden />
            <span className="hidden md:inline">{t('quiz.cutout.button')}</span>
          </button>
          <Badge variant="amber">
            {dueCount} {t('quiz.flashcards.due')}
          </Badge>
          {/* SR-EXPORT-01: one-click export of this system's whole SM-2 deck
              (structure + fact + lab cards) as an Anki-importable CSV */}
          {deckSystem && (
          <button
            type="button"
            className="d-inline-flex align-items-center gap-1.5 btn btn-soft btn-sm"
            disabled={exporting || importing}
            aria-label={t('quiz.exportDeck')}
            title={t('quiz.exportDeckHint')}
            onClick={() => void exportDeck()}
          >
            <Download className="size-3.5" aria-hidden />
            {exporting ? t('common.loading') : t('quiz.exportDeck')}
          </button>
          )}
          {/* SR-EXPORT-02: the same deck as a genuine Anki .apkg binary */}
          {deckSystem && apkgExportSupported() && (
          <button
            type="button"
            className="d-inline-flex align-items-center gap-1.5 btn btn-soft btn-sm"
            disabled={exporting || importing}
            aria-label={t('quiz.exportDeckApkg')}
            title={t('quiz.exportDeckApkgHint')}
            onClick={() => void exportDeckApkg()}
          >
            <PackageOpen className="size-3.5" aria-hidden />
            {exporting ? t('common.loading') : t('quiz.exportDeckApkg')}
          </button>
          )}
          {/* SR-IMPORT-01: the reverse direction — an Anki .apkg (parsed
              in-browser with the in-house ZIP + SQLite reader) or a
              front⇥back .tsv/.csv synced into the SM-2 deck store */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".apkg,.tsv,.csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null
              e.target.value = ''
              if (file) void importDeckFile(file)
            }}
          />
          <button
            type="button"
            className="d-inline-flex align-items-center gap-1.5 btn btn-soft btn-sm"
            disabled={exporting || importing}
            aria-label={t('quiz.importDeck')}
            title={t('quiz.importDeckHint')}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="size-3.5" aria-hidden />
            {importing ? t('common.loading') : t('quiz.importDeck')}
          </button>
          <Link to="/quiz" className="text-sm font-semibold text-ink-soft hover:text-primary">
            {t('quiz.hub')}
          </Link>
        </div>
      </div>

      {/* deck source: structures, high-yield facts, or both — every chip
          carries its own honest count so the size of each deck reads before
          the switch (the total on "both", the split on the two halves) */}
      <div className="flex items-center gap-1 rounded-full border border-line bg-surface-2/70 p-1" role="group" aria-label={t('quiz.flashcards.deckLabel')}>
        {(['all', 'structure', 'fact', 'lab'] as DeckFilter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => {
              setDeckFilter(f)
              setStoreSettings({ deck: f })
              setPos(0)
              setFlipped(false)
              setSessionDone(false)
              setShuffleOrder(null)
              setSessionGrades({ 1: 0, 3: 0, 4: 0, 5: 0 })
              setSessionLog([])
            }}
            aria-pressed={deckFilter === f}
            className={cn(
              'flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[0.6875rem] font-bold transition-all',
              deckFilter === f ? 'bg-surface text-primary shadow-sm' : 'text-ink-faint hover:text-ink',
            )}
          >
            {f === 'fact' && <Brain className="size-3.5" />}
            {f === 'lab' && <FlaskConical className="size-3.5" />}
            {t(`quiz.flashcards.deck_${f}`)}
            {structures != null && facts != null && (
              <span className="rounded-full bg-bg-soft px-1.5 text-[0.5625rem] tabular-nums">
                {f === 'all'
                  ? structures.length + facts.length + (labCards?.length ?? 0)
                  : f === 'structure'
                    ? structures.length
                    : f === 'fact'
                      ? facts.length
                      : labCards?.length ?? 0}
              </span>
            )}
          </button>
        ))}
      </div>

      {sessionDone ? (
        <Card className="mt-4">
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
            <p className="text-4xl font-black text-primary">{t('quiz.flashcards.deckDone')}</p>
            <p className="text-ink-soft">{t('quiz.flashcards.rescheduled')}</p>
            <div className="flex justify-center gap-3">
              {/* an explicit restart — the one path that re-sorts the frozen
                  queue from the current scheduler state (QUIZ-01) */}
              <Tip label={t('quiz.flashcards.studyMore')} hint={t('quiz.flashcards.rescheduled')}>
                <Button onClick={restartSession}>
                  {t('quiz.flashcards.studyMore')}
                </Button>
              </Tip>
              <Link
                to={`/quiz/mcq/${system}`}
                className="inline-flex h-11 items-center rounded-xl border border-line-strong px-5 text-sm font-semibold hover:bg-surface-2"
              >
                {t('quiz.tryMcq')}
              </Link>
            </div>
            {/* EXPORT: the session summary as a real PDF file (jsPDF) or a
                standalone HTML file. */}
            {reportHtml && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  title={t('export.hint')}
                  onClick={() => {
                    if (!reportOpts) return
                    void exportQuizReportPdfSafe(
                      reportOpts,
                      reportHtml,
                      reportFilename(`Quiz_Flashcards_${system}`, 'pdf'),
                      exportReportPDF,
                    )
                  }}
                >
                  <FileText className="size-4" />
                  {t('export.pdf')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => exportReportHTMLFile(reportHtml, reportFilename(`Quiz_Flashcards_${system}`, 'html'))}
                >
                  <Download className="size-4" />
                  {t('export.html')}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* progress strip — bar + card counter + live mastery pill */}
          <div className="pb-4 pt-4">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">
                {t('quiz.cardOf', { current: pos + 1, total })}
              </p>
              <p
                className="rounded-full border border-primary/30 bg-primary-soft/50 px-2 py-0.5 text-[0.6875rem] font-black text-primary"
                data-testid="fc-mastery-pill"
              >
                {t('quiz.flashcards.masteryPct', { pct: masteryPct })}
              </p>
            </div>
            <div className="pt-1.5">
              <Progress value={(pos / total) * 100} />
            </div>
          </div>

          {/* the flip card — a true 3D rotateY flip when animations are on
              (inline styles: arbitrary-property classes proved unreliable).
              QUIZ-06: the rotating wrapper is a plain div — the flip control
              is a dedicated overlay button on the front face, so the back
              face content stays individually readable instead of being
              flattened into one giant toggle's description. */}
          <div className="relative" style={{ perspective: 1400 }}>
            <div
              className="relative block w-full text-left"
              style={animate ? {
                transformStyle: 'preserve-3d',
                transition: 'transform 600ms cubic-bezier(0.22, 1, 0.36, 1)',
                transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
              } : undefined}
            >
              {/* front face — the prompt (face-swapped under answer-first direction) */}
              <div
                className={cn(
                  'grid min-h-[19rem] gap-2 rounded-2xl border border-line bg-surface shadow-card',
                  QUIZ_CARD_BODY,
                  flipped && !animate && 'hidden',
                )}
                style={animate ? { backfaceVisibility: 'hidden' } : undefined}
                aria-hidden={flipped}
              >
                <p className="flex flex-wrap items-center gap-2 pr-11 text-xs font-bold uppercase tracking-wider text-ink-faint">
                  {c.kind === 'fact' ? <Brain className="size-3.5 text-accent" /> : null}
                  {c.kind === 'lab' ? <FlaskConical className="size-3.5 text-primary" /> : null}
                  {cardReversed ? t('quiz.flashcards.back') : t('quiz.flashcards.front')}
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
                    {t(`quiz.flashcards.tag_${c.tag.replace(/-/g, '_')}`) !== `quiz.flashcards.tag_${c.tag.replace(/-/g, '_')}` ? t(`quiz.flashcards.tag_${c.tag.replace(/-/g, '_')}`) : c.tag}
                  </span>
                  {/* the anatomical breadcrumb — system color-coding chip */}
                  <SystemBadge system={c.system} />
                </p>
                <p className="pt-2 text-3xl font-black leading-tight tracking-tight">{facePrompt}</p>
                {!cardReversed && c.latin && <p className="text-lg italic text-ink-faint">{c.latin}</p>}
                <p className="pt-2 text-sm text-ink-faint">{t('quiz.flashcards.tapToFlip')}</p>
              </div>

              {/* back face — LAY-02: scrollable and clamped so a long answer
                  stays inside the card instead of spilling over the buttons */}
              <div
                id={`fc-back-${c.id}`}
                className={cn(
                  'al-scroll-soft grid min-h-[19rem] content-start gap-4 overflow-y-auto rounded-2xl border border-primary bg-surface shadow-card',
                  QUIZ_CARD_BODY,
                  animate ? 'absolute inset-0' : 'max-h-[36rem]',
                  !flipped && !animate && 'hidden',
                )}
                style={animate ? {
                  backfaceVisibility: 'hidden',
                  transform: 'rotateY(180deg)',
                } : undefined}
                aria-hidden={!flipped}
              >
                <div className="pr-11 pt-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-primary">
                    {cardReversed ? t('quiz.flashcards.front') : t('quiz.flashcards.back')}
                  </p>
                  <p className="pt-1 text-sm leading-relaxed">{faceAnswer}</p>
                  {cardReversed && c.latin && <p className="pt-1 text-sm italic text-ink-faint">{c.latin}</p>}
                </div>
                {c.ref && (
                  <div className="rounded-xl bg-bg-soft/60 p-3">
                    <p className="flex items-center gap-2 pb-1 text-xs font-bold uppercase tracking-wider text-primary">
                      <Layers3 className="size-3.5" />
                      {c.ref.k}
                    </p>
                    <p className="text-sm leading-relaxed">{c.ref.v}</p>
                  </div>
                )}
                {c.clinical && (
                  <div className="flex items-start gap-2 rounded-xl bg-amber-soft/60 p-3 text-sm">
                    <Sparkles className="mt-0.5 size-4 shrink-0 text-amber" />
                    {c.clinical}
                  </div>
                )}
                {liveSm2 && (
                  <p className="flex items-center gap-2 text-xs text-ink-faint">
                    <Stethoscope className="size-3.5" />
                    {t('quiz.flashcards.seen', { reps: liveSm2.reps })} · ease {liveSm2.ease.toFixed(2)}
                  </p>
                )}
                {/* flip back — keyboard users need a real control to return
                    to the prompt (QUIZ-06); rendered only while the back face
                    is exposed so it can never be focused while invisible */}
                {flipped && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="justify-self-start text-ink-faint"
                    onClick={() => setFlipped(false)}
                  >
                    {t('quiz.flashcards.flipBack')}
                  </Button>
                )}
              </div>
              {/* read the card aloud — QUIZ-FLIP-01: the speak control rides
                  INSIDE the preserve-3d wrapper, one copy per face, so the icon
                  flips WITH the card instead of hovering statically above the
                  spinning faces (the "sound icon does not flip with the
                  flashcard" defect). Each copy carries its face's own rotation
                  and backface-visibility, so exactly one icon is ever visible —
                  the front copy reads the prompt, the back copy the answer. */}
              {animate ? (
                <>
                  <div className="absolute right-3 top-3 z-10" style={{ backfaceVisibility: 'hidden' }}>
                    <SpeakButton
                      id={`fc-${c.id}-front`}
                      text={facePrompt}
                      label={t('common.readAloud')}
                      size="sm"
                    />
                  </div>
                  {/* the back copy anchors the MIRRORED corner: the card's
                      180° flip maps the wrapper's LEFT corner onto the
                      screen's right, so anchoring left lands the icon upright
                      at the card's right edge once flipped (anchoring right
                      strands it mirrored at the screen's left corner) */}
                  <div
                    className="absolute left-3 top-3 z-10"
                    style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                  >
                    <SpeakButton
                      id={`fc-${c.id}-back`}
                      text={faceAnswer}
                      label={t('common.readAloud')}
                      size="sm"
                    />
                  </div>
                </>
              ) : (
                /* reduced motion — no 3D flip: one static control that reads
                   whichever face is on stage */
                <div className="absolute right-3 top-3 z-10">
                  <SpeakButton
                    id={`fc-${c.id}-${flipped ? 'back' : 'front'}`}
                    text={flipped ? faceAnswer : facePrompt}
                    label={t('common.readAloud')}
                    size="sm"
                  />
                </div>
              )}
            </div>
            {/* QUIZ-06: the flip control — a proper button overlaying the
                front face only, expanding/collapsing the answer region; the
                grade buttons below stay reachable in DOM order after it */}
            {!flipped && (
              <button
                type="button"
                className="absolute inset-0 z-[5] rounded-2xl focus-visible:outline-2 focus-visible:outline-primary"
                onClick={() => setFlipped(true)}
                aria-expanded={false}
                aria-controls={`fc-back-${c.id}`}
                aria-label={t('quiz.flashcards.flip')}
              />
            )}
            {/* QUIZ-06: announce the revealed answer politely so screen
                readers hear the flip without navigating the card */}
            <span className="sr-only" role="status" aria-live="polite">
              {flipped ? `${t('quiz.flashcards.revealed')} ${faceAnswer}` : ''}
            </span>
          </div>

          {/* the spaced-repetition confidence ratings — three SM-2 grades
              (Again → 1, Good → 4, Mastered → 5), each carrying its honest
              next-review interval derived from the card's own SM-2 state */}
          {flipped && (
            <div className="grid gap-2 pt-4 sm:grid-cols-3" data-testid="fc-confidence-bar">
              <Tip label={t('quiz.flashcards.againHard')} hint={t('quiz.flashcards.nextInterval', { days: nextIntervalLabel(1) })}>
                <Button variant="accent" onClick={() => grade(1)}>
                  <span className="grid text-left leading-tight">
                    <span className="text-sm font-bold">{t('quiz.flashcards.againHard')}</span>
                    <span className="text-[0.625rem] font-semibold opacity-80">{t('quiz.flashcards.nextInterval', { days: nextIntervalLabel(1) })}</span>
                  </span>
                </Button>
              </Tip>
              <Tip label={t('quiz.flashcards.good')} hint={t('quiz.flashcards.nextInterval', { days: nextIntervalLabel(4) })}>
                <Button variant="outline" onClick={() => grade(4)}>
                  <span className="grid text-left leading-tight">
                    <span className="text-sm font-bold">{t('quiz.flashcards.good')}</span>
                    <span className="text-[0.625rem] font-semibold opacity-70">{t('quiz.flashcards.nextInterval', { days: nextIntervalLabel(4) })}</span>
                  </span>
                </Button>
              </Tip>
              <Tip label={t('quiz.flashcards.mastered')} hint={t('quiz.flashcards.nextInterval', { days: nextIntervalLabel(5) })}>
                <Button variant="soft" onClick={() => grade(5)}>
                  <span className="grid text-left leading-tight">
                    <span className="text-sm font-bold">{t('quiz.flashcards.mastered')}</span>
                    <span className="text-[0.625rem] font-semibold opacity-80">{t('quiz.flashcards.nextInterval', { days: nextIntervalLabel(5) })}</span>
                  </span>
                </Button>
              </Tip>
            </div>
          )}

          {/* ——— the ergonomic control bar — prev / flip / next navigation,
              audio pronunciation, shuffle and reset — every button carrying
              its keyboard-shortcut badge ——— */}
          <div
            className="mt-4 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-line bg-surface-2/60 p-2"
            role="group"
            aria-label={t('quiz.flashcards.controls')}
            data-testid="fc-control-bar"
          >
            <CtlBtn onClick={goPrev} disabled={pos === 0} title={t('quiz.flashcards.prev')} kbd="←" variant="outline">
              <ArrowLeft className="size-4" aria-hidden />
              <span className="hidden sm:inline">{t('quiz.flashcards.prev')}</span>
            </CtlBtn>
            <CtlBtn onClick={() => setFlipped((f) => !f)} title={t('quiz.flashcards.flip')} kbd="Space" primary>
              <FlipHorizontal2 className="size-4" aria-hidden />
              {t('quiz.flashcards.flipBtn')}
            </CtlBtn>
            <CtlBtn onClick={goNext} disabled={pos + 1 >= total} title={t('quiz.flashcards.next')} kbd="→" variant="outline">
              <span className="hidden sm:inline">{t('quiz.flashcards.next')}</span>
              <ArrowRight className="size-4" aria-hidden />
            </CtlBtn>
            <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden />
            {/* pronounce ↔ stop: the button flips to Stop while THIS card's
                utterance plays, and back to Pronounce the moment it completes
                (or is stopped) — mirroring the on-card SpeakButton behaviour */}
            <CtlBtn
              onClick={() => (barTalking ? stopSpeech() : pronounce())}
              title={barTalking ? t('common.stopVoice') : t('quiz.flashcards.audio')}
              variant="ghost"
              primary={barTalking}
            >
              {barTalking ? <Square className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
              <span className="hidden sm:inline">
                {barTalking ? t('common.stopVoice') : t('quiz.flashcards.audio')}
              </span>
            </CtlBtn>
            <CtlBtn onClick={shuffleDeck} title={t('quiz.flashcards.shuffle')} variant="ghost">
              <Shuffle className="size-4" aria-hidden />
              <span className="hidden sm:inline">{t('quiz.flashcards.shuffle')}</span>
            </CtlBtn>
            <CtlBtn onClick={restartSession} title={t('quiz.flashcards.reset')} variant="ghost">
              <RotateCcw className="size-4" aria-hidden />
              <span className="hidden sm:inline">{t('quiz.flashcards.reset')}</span>
            </CtlBtn>
          </div>
        </>
      )}
      {/* FC-CUTOUT-01: the cut-out sheet dialog — renders only in the loaded
          branch, where the header button and the deck's cards exist */}
      <CutCardsDialog open={cutOpen} onOpenChange={setCutOpen} system={system} structures={structures} />
    </section>
  )
}
