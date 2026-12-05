import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"
import { ArrowRight, Boxes, Layers, Printer, RotateCcw, SlidersHorizontal, Timer, ToggleLeft } from "lucide-react"
import { GenIcon } from "@/components/common/SvgIcon"
import { SYSTEMS, isQuizSystemId, type SystemId, type QuizSystemId } from "@/lib/utils"
import { systemAllowedByAge, useAgeGateStore } from "@/stores/ageGate"
import { cn } from "@/lib/utils"
import {
  FlashcardsDefaults,
  Id3dDefaults,
  McqDefaults,
  ExamDefaults,
  useQuizSettingsStore,
  type FlashcardDirection,
  type McqFeedback,
  type QuizDifficulty,
} from "@/stores/quizSettings"
import { PrintExamDialog } from "@/features/quiz/PrintExamDialog"

type StudioMode = "mcq" | "id3d" | "flashcards" | "exam"

/** The one pill used for every chip-style choice in the studio. */
function Chip({
  active,
  onClick,
  children,
  title,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
  title?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={cn(
        "rounded-full border px-3 py-1.5 text-xs font-bold transition-colors",
        active
          ? "border-primary bg-primary text-primary-ink shadow-sm"
          : "border-line bg-surface text-ink-soft hover:border-primary hover:text-primary",
      )}
    >
      {children}
    </button>
  )
}

/** A labeled settings row — label column left, controls wrapping right. */
function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-[minmax(7.5rem,11rem)_1fr] sm:items-center sm:gap-3">
      <span className="text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  )
}

/** One system toggle chip carrying the system's own glyph. */
function SystemChip({
  system,
  active,
  onToggle,
  label,
}: {
  system: QuizSystemId
  active: boolean
  onToggle: () => void
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold capitalize transition-colors",
        active
          ? "border-primary bg-primary-soft text-primary"
          : "border-line bg-surface text-ink-faint hover:border-primary hover:text-primary",
      )}
    >
      <GenIcon id={`sys-${system}`} className={cn("size-3.5", !active && "opacity-60")} />
      {label}
    </button>
  )
}

/** The advanced Quiz Studio — mode-aware run configuration that persists between visits. */
export function QuizStudio() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [mode, setMode] = useState<StudioMode>("mcq")
  const mcq = useQuizSettingsStore((s) => s.mcq)
  const id3d = useQuizSettingsStore((s) => s.id3d)
  const flashcards = useQuizSettingsStore((s) => s.flashcards)
  const exam = useQuizSettingsStore((s) => s.exam)
  const setMcq = useQuizSettingsStore((s) => s.setMcq)
  const setId3d = useQuizSettingsStore((s) => s.setId3d)
  const setFlashcards = useQuizSettingsStore((s) => s.setFlashcards)
  const setExam = useQuizSettingsStore((s) => s.setExam)
  const resetMcq = useQuizSettingsStore((s) => s.resetMcq)
  const resetId3d = useQuizSettingsStore((s) => s.resetId3d)
  const resetFlashcards = useQuizSettingsStore((s) => s.resetFlashcards)
  const resetExam = useQuizSettingsStore((s) => s.resetExam)
  // PRINT-EXAM: the printed-paper bridge — the exam settings become a PDF
  // solved on paper (with the optional stored Q/A sheet for later grading)
  const [printOpen, setPrintOpen] = useState(false)

  // every selectable system + the quiz-only general science deck — the
  // age-sensitive systems leave the lists until an adult age is confirmed
  const confirmedAge = useAgeGateStore((s) => s.age)
  const selectableSystems = SYSTEMS.filter((s) => systemAllowedByAge(s, confirmedAge))
  const allSystems: (SystemId | "general")[] = [...selectableSystems, "general"]
  const systemLabel = (s: QuizSystemId) => (s === "general" ? t("quiz.generalDeck.title") : s.replace(/-/g, " "))

  // multi-select toggle that always keeps at least one system selected
  const toggleSystem = (list: QuizSystemId[], s: QuizSystemId, apply: (systems: QuizSystemId[]) => void) => {
    if (list.includes(s)) {
      if (list.length === 1) return
      apply(list.filter((x) => x !== s))
    } else {
      apply([...list, s])
    }
  }

  const toggleKind = (kind: string) => {
    if (kind === "all" || mcq.kinds.includes("all")) {
      setMcq({ kinds: kind === "all" ? ["all"] : [kind as (typeof mcq.kinds)[number]] })
      return
    }
    const next = mcq.kinds.includes(kind as (typeof mcq.kinds)[number])
      ? mcq.kinds.filter((k) => k !== kind)
      : [...mcq.kinds, kind as (typeof mcq.kinds)[number]]
    setMcq({ kinds: next.length === 0 ? ["all"] : next })
  }

  const launch = () => {
    if (mode === "mcq") {
      const params = new URLSearchParams()
      params.set("sys", mcq.systems.join(","))
      if (mcq.count !== "all") params.set("count", String(mcq.count))
      else params.set("count", "all")
      if (mcq.difficulty !== "any") params.set("level", mcq.difficulty)
      if (!mcq.kinds.includes("all")) params.set("kinds", mcq.kinds.join(","))
      if (mcq.timerMinutes > 0) params.set("timer", String(mcq.timerMinutes))
      if (mcq.feedback !== "instant") params.set("feedback", mcq.feedback)
      if (!mcq.shuffleOptions) params.set("shuffle", "0")
      if (!mcq.showExplanations) params.set("expl", "0")
      if (mcq.repeatWrong) params.set("retry", "1")
      if (mcq.passPercent > 0) params.set("pass", String(mcq.passPercent))
      navigate(`/quiz/mcq/${mcq.systems[0]}?${params.toString()}`)
    } else if (mode === "id3d") {
      const params = new URLSearchParams()
      params.set("count", String(id3d.count))
      if (id3d.reverse) params.set("reverse", "1")
      if (!id3d.latinHint) params.set("latin", "0")
      if (id3d.timerMinutes > 0) params.set("timer", String(id3d.timerMinutes))
      navigate(`/quiz/id3d/${id3d.system}?${params.toString()}`)
    } else if (mode === "flashcards") {
      const params = new URLSearchParams()
      if (flashcards.direction !== "front") params.set("dir", flashcards.direction)
      if (flashcards.dueOnly) params.set("due", "1")
      if (flashcards.deck !== "all") params.set("deck", flashcards.deck)
      if (flashcards.sessionLimit > 0) params.set("limit", String(flashcards.sessionLimit))
      navigate(`/quiz/flashcards/${flashcards.system}?${params.toString()}`)
    } else {
      navigate("/quiz/exam/custom")
    }
  }

  const modeTabs: { id: StudioMode; icon: string; key: string }[] = [
    { id: "mcq", icon: "mode-mcq", key: "quiz.modes.mcq.short" },
    { id: "id3d", icon: "mode-id3d", key: "quiz.modes.id3d.short" },
    { id: "flashcards", icon: "mode-flashcards", key: "quiz.modes.flashcards.short" },
    { id: "exam", icon: "mode-exam", key: "quiz.modes.exam.full" },
  ]

  return (
    <div className="al-lab-card mt-6 overflow-hidden rounded-2xl" data-testid="quiz-studio">
      <div className="grid gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
            <SlidersHorizontal className="size-[1.05rem]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="mb-0 text-base font-black leading-tight tracking-tight">{t("quiz.studio.title")}</h2>
            <p className="mb-0 pt-0.5 text-[0.75rem] leading-snug text-ink-soft">{t("quiz.studio.desc")}</p>
          </div>
          <span className="hidden items-center gap-1 text-[0.625rem] font-bold uppercase tracking-wide text-ink-faint sm:inline-flex">
            <ToggleLeft className="size-3.5" aria-hidden />
            {t("quiz.studio.savedHint")}
          </span>
        </div>

        {/* the mode tabs — each mode owns its own advanced controls */}
        <div
          className="flex flex-wrap items-center gap-1 rounded-full border border-line bg-surface-2/70 p-1"
          role="tablist"
          aria-label={t("quiz.studio.modeLabel")}
        >
          {modeTabs.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[0.6875rem] font-bold transition-all",
                mode === m.id ? "bg-surface text-primary shadow-sm" : "text-ink-faint hover:text-ink",
              )}
            >
              <GenIcon id={m.icon} className="size-3.5" />
              {t(m.key)}
            </button>
          ))}
        </div>

        {mode === "mcq" && (
          <div role="tabpanel" className="grid gap-2.5">
            <SettingRow label={t("quiz.studio.systems")}>
              {allSystems.map((s) => (
                <SystemChip
                  key={s}
                  system={s}
                  active={mcq.systems.includes(s)}
                  label={systemLabel(s)}
                  onToggle={() => toggleSystem(mcq.systems, s, (systems) => setMcq({ systems }))}
                />
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.count")}>
              {([5, 10, 20, 40, "all"] as const).map((c) => (
                <Chip key={String(c)} active={mcq.count === c} onClick={() => setMcq({ count: c })}>
                  {c === "all" ? t("quiz.builder.countAll") : c}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.builder.level")}>
              {(["any", "foundational", "clinical", "easy", "medium", "hard"] as const).map((d) => (
                <Chip
                  key={d}
                  active={mcq.difficulty === d}
                  onClick={() => setMcq({ difficulty: d as QuizDifficulty })}
                  title={t(`quiz.studio.difficulty.${d}`)}
                >
                  {d === "any"
                    ? t("common.all")
                    : d === "foundational"
                      ? t("quiz.builder.levelFoundational")
                      : d === "clinical"
                        ? t("quiz.builder.levelClinical")
                        : t(`quiz.studio.difficulty.${d}`)}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.kinds")}>
              {(["all", "mcq", "truefalse", "clinical", "calculation"] as const).map((k) => (
                <Chip key={k} active={mcq.kinds.includes(k)} onClick={() => toggleKind(k)}>
                  {k === "all" ? t("common.all") : t(`quiz.kind${k === "mcq" ? "Mcq" : k === "truefalse" ? "Truefalse" : k === "clinical" ? "Clinical" : "Calculation"}`)}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.timer")}>
              {[0, 5, 10, 20].map((m) => (
                <Chip key={m} active={mcq.timerMinutes === m} onClick={() => setMcq({ timerMinutes: m })}>
                  {m === 0 ? t("quiz.studio.timerOff") : `${m} ${t("quiz.studio.min")}`}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.feedbackLabel")}>
              {(["instant", "end"] as const).map((f) => (
                <Chip key={f} active={mcq.feedback === f} onClick={() => setMcq({ feedback: f as McqFeedback })}>
                  {t(`quiz.studio.feedback.${f}`)}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.toggles")}>
              <Chip active={mcq.shuffleOptions} onClick={() => setMcq({ shuffleOptions: !mcq.shuffleOptions })}>
                {t("quiz.studio.shuffleOptions")}
              </Chip>
              <Chip active={mcq.showExplanations} onClick={() => setMcq({ showExplanations: !mcq.showExplanations })}>
                {t("quiz.studio.showExplanations")}
              </Chip>
              {/* the mastery loop — one extra pass re-asking every question the
                  run got wrong, so a session can only close clean */}
              <Chip
                active={mcq.repeatWrong}
                onClick={() => setMcq({ repeatWrong: !mcq.repeatWrong })}
                title={t("quiz.studio.masteryLoopHint")}
              >
                {t("quiz.studio.masteryLoop")}
              </Chip>
            </SettingRow>
            {/* the pass bar — the verdict the summary renders against */}
            <SettingRow label={t("quiz.studio.passBar")}>
              {[0, 60, 75, 90].map((p) => (
                <Chip key={p} active={mcq.passPercent === p} onClick={() => setMcq({ passPercent: p })}>
                  {p === 0 ? t("quiz.studio.passOff") : `${p}%`}
                </Chip>
              ))}
            </SettingRow>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                className="btn btn-ghost btn-sm text-ink-faint"
                onClick={() => resetMcq()}
                title={t("quiz.studio.resetHint")}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                {t("quiz.studio.reset")}
              </button>
              <span className="mr-auto hidden items-center gap-1 text-[0.625rem] font-semibold text-ink-faint sm:inline-flex">
                <Layers className="size-3" aria-hidden />
                {t("quiz.studio.summary", {
                  count: mcq.count === "all" ? t("quiz.builder.countAll") : String(mcq.count),
                  systems: mcq.systems.length,
                })}
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1.5 shadow-sm"
                onClick={launch}
              >
                {t("quiz.builder.launch")}
                <ArrowRight className="size-3.5" aria-hidden />
              </button>
            </div>
          </div>
        )}

        {mode === "id3d" && (
          <div role="tabpanel" className="grid gap-2.5">
            <SettingRow label={t("quiz.builder.system")}>
              {selectableSystems.map((s) => (
                <SystemChip
                  key={s}
                  system={s}
                  active={id3d.system === s}
                  label={s.replace(/-/g, " ")}
                  onToggle={() => setId3d({ system: s })}
                />
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.id3dCount")}>
              {[5, 10, 15, 20].map((c) => (
                <Chip key={c} active={id3d.count === c} onClick={() => setId3d({ count: c })}>
                  {c}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.direction")}>
              <Chip active={!id3d.reverse} onClick={() => setId3d({ reverse: false })}>
                {t("quiz.studio.findMode")}
              </Chip>
              <Chip active={id3d.reverse} onClick={() => setId3d({ reverse: true })}>
                {t("quiz.studio.nameMode")}
              </Chip>
            </SettingRow>
            <SettingRow label={t("quiz.studio.toggles")}>
              <Chip active={id3d.latinHint} onClick={() => setId3d({ latinHint: !id3d.latinHint })}>
                {t("quiz.studio.latinHint")}
              </Chip>
              {[0, 5, 10].map((m) => (
                <Chip key={m} active={id3d.timerMinutes === m} onClick={() => setId3d({ timerMinutes: m })}>
                  <Timer className="mr-1 inline size-3" aria-hidden />
                  {m === 0 ? t("quiz.studio.timerOff") : `${m} ${t("quiz.studio.min")}`}
                </Chip>
              ))}
            </SettingRow>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                className="btn btn-ghost btn-sm text-ink-faint"
                onClick={() => resetId3d()}
                title={t("quiz.studio.resetHint")}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                {t("quiz.studio.reset")}
              </button>
              <span className="mr-auto hidden items-center gap-1 text-[0.625rem] font-semibold text-ink-faint sm:inline-flex">
                <Boxes className="size-3" aria-hidden />
                {t("quiz.studio.id3dSummary", { count: id3d.count })}
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1.5 shadow-sm"
                onClick={launch}
              >
                {t("quiz.builder.launch")}
                <ArrowRight className="size-3.5" aria-hidden />
              </button>
            </div>
          </div>
        )}

        {mode === "flashcards" && (
          <div role="tabpanel" className="grid gap-2.5">
            <SettingRow label={t("quiz.builder.system")}>
              {allSystems.map((s) => (
                <SystemChip
                  key={s}
                  system={s}
                  active={flashcards.system === s}
                  label={systemLabel(s)}
                  onToggle={() => setFlashcards({ system: s })}
                />
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.direction")}>
              {(["front", "back", "mixed"] as const).map((d) => (
                <Chip
                  key={d}
                  active={flashcards.direction === d}
                  onClick={() => setFlashcards({ direction: d as FlashcardDirection })}
                >
                  {t(`quiz.studio.fcDirection.${d}`)}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.deck")}>
              {(["all", "structure", "fact"] as const).map((d) => (
                <Chip key={d} active={flashcards.deck === d} onClick={() => setFlashcards({ deck: d })}>
                  {t(`quiz.flashcards.deck_${d}`)}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.toggles")}>
              <Chip active={flashcards.dueOnly} onClick={() => setFlashcards({ dueOnly: !flashcards.dueOnly })}>
                {t("quiz.studio.dueOnly")}
              </Chip>
            </SettingRow>
            {/* the session size — cap the walking queue at this many cards
                (the scheduler's order still decides which ones) */}
            <SettingRow label={t("quiz.studio.sessionSize")}>
              {[0, 10, 20, 50].map((n) => (
                <Chip key={n} active={flashcards.sessionLimit === n} onClick={() => setFlashcards({ sessionLimit: n })}>
                  {n === 0 ? t("quiz.studio.sessionAll") : n}
                </Chip>
              ))}
            </SettingRow>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                className="btn btn-ghost btn-sm text-ink-faint"
                onClick={() => resetFlashcards()}
                title={t("quiz.studio.resetHint")}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                {t("quiz.studio.reset")}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1.5 shadow-sm"
                onClick={launch}
              >
                {t("quiz.builder.launch")}
                <ArrowRight className="size-3.5" aria-hidden />
              </button>
            </div>
          </div>
        )}

        {mode === "exam" && (
          <div role="tabpanel" className="grid gap-2.5">
            <SettingRow label={t("quiz.studio.systems")}>
              {allSystems.map((s) => (
                <SystemChip
                  key={s}
                  system={s}
                  active={exam.systems.includes(s)}
                  label={systemLabel(s)}
                  onToggle={() => toggleSystem(exam.systems, s, (systems) => setExam({ systems }))}
                />
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.perSystem")}>
              {[3, 5, 8, 12].map((c) => (
                <Chip key={c} active={exam.perSystem === c} onClick={() => setExam({ perSystem: c })}>
                  {c}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.id3dSection")}>
              {[0, 3, 5, 8].map((c) => (
                <Chip key={c} active={exam.id3dCount === c} onClick={() => setExam({ id3dCount: c })}>
                  {c === 0 ? t("quiz.studio.timerOff") : `+${c}`}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.minutes")}>
              {[10, 20, 25, 45].map((m) => (
                <Chip key={m} active={exam.minutes === m} onClick={() => setExam({ minutes: m })}>
                  {m} {t("quiz.studio.min")}
                </Chip>
              ))}
            </SettingRow>
            <SettingRow label={t("quiz.studio.toggles")}>
              <Chip active={exam.timed} onClick={() => setExam({ timed: !exam.timed })}>
                {t("quiz.studio.timed")}
              </Chip>
            </SettingRow>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                className="btn btn-ghost btn-sm text-ink-faint"
                onClick={() => resetExam()}
                title={t("quiz.studio.resetHint")}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                {t("quiz.studio.reset")}
              </button>
              <span className="mr-auto hidden items-center gap-1 text-[0.625rem] font-semibold text-ink-faint sm:inline-flex">
                <Layers className="size-3" aria-hidden />
                {t("quiz.studio.examSummary", {
                  total: exam.systems.length * exam.perSystem + exam.id3dCount,
                  systems: exam.systems.length,
                })}
              </span>
              <button
                type="button"
                className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
                onClick={() => setPrintOpen(true)}
                title={t("print.studioButtonHint")}
                data-testid="print-exam-button"
              >
                <Printer className="size-3.5" aria-hidden />
                {t("print.studioButton")}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1.5 shadow-sm"
                onClick={launch}
              >
                {t("quiz.builder.launch")}
                <ArrowRight className="size-3.5" aria-hidden />
              </button>
            </div>
            {/* PRINT-EXAM: the print console rides the studio's exam panel */}
            <PrintExamDialog
              open={printOpen}
              onOpenChange={setPrintOpen}
              systems={exam.systems.filter((s): s is SystemId => s !== "general")}
              perSystem={exam.perSystem}
              minutes={exam.minutes}
            />
          </div>
        )}
      </div>
    </div>
  )
}

/** Re-exported so the hub and studio share one definition of the defaults. */
export { McqDefaults, Id3dDefaults, FlashcardsDefaults, ExamDefaults }

/** Guard used by the studio's system chips. */
export function isSelectableSystem(v: string): v is QuizSystemId {
  return isQuizSystemId(v)
}
