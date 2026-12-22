import { useEffect, useMemo, useState, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import {
  ChevronLeft, ChevronRight, ClipboardList, ExternalLink, ListChecks, RotateCcw, TriangleAlert, Volume2,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SkeletonBlock } from "@/components/common/skeleton/SkeletonLoader"
import { loadSurgicalGuides } from "@/content/loader"
import { speak, speechSupported } from "@/lib/speech"
import { systemLabel } from "@/lib/systemLabel"
import { INSTRUMENTS } from "@/three/builders/instruments"
import { cn } from "@/lib/utils"

/**
 * SurgicalGuidesPanel — the procedure step-through desk: seven classic
 * procedures as landmark walk-throughs, each step carrying its number,
 * detail, landmark chips and an honest risk note, with the linked fascial
 * plane and the museum instruments named as chips. Prev/next and the
 * keyboard arrows walk the steps; "Read aloud" speaks the current step
 * through the app's own narrator; the per-procedure checklist lives in
 * this session only (a study aid, not a competence record).
 *
 * The guides stream from public/data/surgical-guides.json through the ONE
 * cached loader; the fascial-plane ids and instrument ids it references
 * resolve against the atlas overlay and the museum archive (read-only
 * imports), and the panel is honest whenever a procedure carries no
 * matching plane or instrument.
 */

/** One numbered step of a procedure. */
export interface SurgicalStep {
  n: number
  title: { en: string }
  detail: { en: string }
  landmarks: string[]
  risk: { en: string }
}

/** One procedure: its system, optional atlas fascial plane and steps. */
export interface SurgicalProcedure {
  id: string
  title: { en: string }
  system: string
  /** an id from the atlas fascial-plane overlay — absent when the atlas
   *  carries no honest plane for the procedure's corridor */
  fascialPlane?: string
  /** ids from the museum instruments archive — resolved to chips */
  instruments: string[]
  steps: SurgicalStep[]
  postop: { en: string }
}

/** The whole authored file as the loader resolves it. */
export interface SurgicalGuidesFile {
  $comment?: string
  procedures: SurgicalProcedure[]
}

export function SurgicalGuidesPanel({ className }: { className?: string }) {
  const { t } = useTranslation()
  const [file, setFile] = useState<SurgicalGuidesFile | null>(null)
  const [failed, setFailed] = useState(false)
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [stepN, setStepN] = useState(1)
  // the session checklist — done steps per procedure id (never persisted:
  // a study aid, not a competence record)
  const [doneByProc, setDoneByProc] = useState<Record<string, Set<number>>>({})

  // the shared cached fetch — one request per session, retried on failure
  useEffect(() => {
    let alive = true
    loadSurgicalGuides().then((res) => {
      if (!alive) return
      if (res == null) setFailed(true)
      else setFile(res)
    })
    return () => {
      alive = false
    }
  }, [])

  const procedures = useMemo(() => file?.procedures ?? [], [file])
  const procedure = useMemo(
    () => procedures.find((p) => p.id === pickedId) ?? procedures[0] ?? null,
    [procedures, pickedId],
  )

  // the step walk resets to the first step on every procedure switch
  useEffect(() => {
    setStepN(1)
  }, [procedure?.id])

  const step = useMemo(() => {
    if (procedure == null) return null
    return procedure.steps.find((s) => s.n === stepN) ?? procedure.steps[0] ?? null
  }, [procedure, stepN])

  const done = procedure != null ? (doneByProc[procedure.id] ?? new Set<number>()) : new Set<number>()
  const allDone = procedure != null && procedure.steps.length > 0 && procedure.steps.every((s) => done.has(s.n))

  // the keyboard contract: ArrowLeft / ArrowRight step through the walk
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return
      if (procedure == null) return
      if (e.key === "ArrowLeft") setStepN((n) => Math.max(1, n - 1))
      if (e.key === "ArrowRight") setStepN((n) => Math.min(procedure.steps.length, n + 1))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [procedure])

  /** Toggle one step's done mark in the session checklist. */
  const toggleDone = (n: number) => {
    if (procedure == null) return
    setDoneByProc((prev) => {
      const current = new Set(prev[procedure.id] ?? [])
      if (current.has(n)) current.delete(n)
      else current.add(n)
      return { ...prev, [procedure.id]: current }
    })
  }

  /** Speak the current step through the app's own narrator. */
  const readAloud = () => {
    if (procedure == null || step == null) return
    speak(`surgical-${procedure.id}-${step.n}`, `${step.title.en}. ${step.detail.en}`)
  }

  /** The step walk's arrow handler for the card's own buttons. */
  const onCardKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft" && procedure != null) setStepN((n) => Math.max(1, n - 1))
    if (e.key === "ArrowRight" && procedure != null) setStepN((n) => Math.min(procedure.steps.length, n + 1))
  }

  if (failed) {
    return (
      <div className={cn("al-card grid gap-1.5 p-3", className)} role="alert" data-testid="surgical-panel">
        <p className="m-0 text-xs text-ink-soft">{t("surgical.loadFailed")}</p>
      </div>
    )
  }
  if (file == null || procedure == null || step == null) {
    return (
      <div className={cn("al-card grid gap-2 p-3", className)} role="status" aria-label={t("surgical.loadingA11y")} data-testid="surgical-panel">
        <SkeletonBlock className="al-skel-line h-5 w-52 rounded-md" />
        <SkeletonBlock className="al-skel-line h-3 w-full rounded-full" />
        <SkeletonBlock className="al-skel-line h-3 w-5/6 rounded-full" delay={90} />
        <SkeletonBlock className="al-skel-line h-3 w-2/3 rounded-full" delay={180} />
      </div>
    )
  }

  const instrumentEntries = procedure.instruments
    .map((id) => INSTRUMENTS.find((i) => i.id === id) ?? null)
    .filter((x): x is (typeof INSTRUMENTS)[number] => x != null)
  const stepDone = done.has(step.n)

  return (
    <div className={cn("al-card grid gap-3 p-4", className)} data-testid="surgical-panel">
      {/* ——— the header — the mode name, the honest scope note ——— */}
      <div className="grid gap-1">
        <p className="m-0 flex items-center gap-1.5 text-sm font-black tracking-tight text-ink">
          <span className="grid size-7 place-items-center rounded-xl bg-primary-soft text-primary" aria-hidden>
            <ClipboardList className="size-4" />
          </span>
          {t("surgical.title")}
        </p>
        <p className="m-0 rounded-xl border border-amber/40 bg-amber-soft/40 px-2.5 py-2 text-[0.6875rem] leading-relaxed text-ink-soft">
          {t("surgical.honestNote")}
        </p>
      </div>

      {/* ——— the procedure picker ——— */}
      <div className="grid gap-1.5">
        <label htmlFor="surgical-picker" className="text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
          {t("surgical.pickerLabel")}
        </label>
        <select
          id="surgical-picker"
          value={procedure.id}
          onChange={(e) => setPickedId(e.target.value)}
          aria-label={t("surgical.pickerA11y")}
          className="h-9 w-full rounded-lg border border-line bg-surface-2/60 px-2 text-xs font-semibold text-ink focus:border-primary focus:outline-none"
        >
          {procedures.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title.en}
            </option>
          ))}
        </select>
      </div>

      {/* ——— the linked entities — the fascial plane + the museum instruments ——— */}
      <div className="grid gap-1.5 rounded-xl border border-line bg-bg-soft/40 p-2.5">
        <p className="m-0 flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-ink-soft">
          <span className="font-black uppercase tracking-wider text-ink-faint">{t("surgical.fascialPlaneLabel")}:</span>
          {procedure.fascialPlane ? (
            <Badge variant="default">{t(`atlas.fascialPlanes.${procedure.fascialPlane}.name`)}</Badge>
          ) : (
            <span className="text-ink-faint">{t("surgical.fascialPlaneNone")}</span>
          )}
          <Badge variant="outline" className="ml-auto">{systemLabel(procedure.system)}</Badge>
        </p>
        <p className="m-0 flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-ink-soft">
          <span className="font-black uppercase tracking-wider text-ink-faint">{t("surgical.instrumentsLabel")}:</span>
          {instrumentEntries.length === 0 ? (
            <span className="text-ink-faint">{t("surgical.instrumentsNone")}</span>
          ) : (
            instrumentEntries.map((inst) => (
              <Link
                key={inst.id}
                to="/atlas/museum"
                className="d-inline-flex align-items-center gap-1 rounded-full border border-primary/40 bg-primary-soft px-2.5 py-0.5 text-[0.6875rem] font-bold text-primary transition-transform hover:scale-105"
              >
                {t(`atlas.museum.${inst.id}.name`)}
                <ExternalLink className="size-3" aria-hidden />
              </Link>
            ))
          )}
        </p>
      </div>

      {/* ——— the current step card — the walk's one focus ——— */}
      <div
        className="grid gap-2.5 rounded-xl border border-primary/30 bg-primary-soft/25 p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        tabIndex={0}
        onKeyDown={onCardKey}
        role="group"
        aria-label={t("surgical.stepOf", { n: step.n, total: procedure.steps.length })}
        data-testid="surgical-step-card"
      >
        <p className="m-0 flex flex-wrap items-center gap-1.5 text-xs font-black uppercase tracking-wider text-primary">
          <span className="grid size-6 place-items-center rounded-full bg-primary font-mono text-[0.6875rem] text-primary-ink" aria-hidden>
            {step.n}
          </span>
          {t("surgical.stepOf", { n: step.n, total: procedure.steps.length })} · {step.title.en}
        </p>
        <p className="m-0 text-sm leading-relaxed text-ink-soft">{step.detail.en}</p>

        {/* the landmark chips — the step's own address in the body */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">{t("surgical.landmarksLabel")}</span>
          {step.landmarks.map((lm) => (
            <span key={lm} className="rounded-full border border-line bg-surface px-2 py-0.5 text-[0.625rem] font-semibold text-ink-soft">
              {lm}
            </span>
          ))}
        </div>

        {/* the honest risk note — the step's own warning */}
        <p className="m-0 flex items-start gap-1.5 rounded-lg border border-amber/40 bg-amber-soft/50 px-2.5 py-2 text-[0.6875rem] leading-relaxed text-ink-soft">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-amber" aria-hidden />
          <span>
            <span className="font-black uppercase tracking-wider text-amber">{t("surgical.riskLabel")}: </span>
            {step.risk.en}
          </span>
        </p>

        {/* the walk controls — prev / read aloud / checklist / next */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("surgical.prevStep")}
            disabled={step.n <= 1}
            onClick={() => setStepN((n) => Math.max(1, n - 1))}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          {speechSupported() && (
            <Button variant="soft" size="sm" className="gap-1.5" onClick={readAloud} aria-label={t("surgical.readAloudOf", { n: step.n })}>
              <Volume2 className="size-3.5" aria-hidden />
              {t("surgical.readAloud")}
            </Button>
          )}
          <Button
            variant={stepDone ? "default" : "outline"}
            size="sm"
            className="gap-1.5"
            aria-pressed={stepDone}
            aria-label={stepDone ? t("surgical.stepUndone", { n: step.n }) : t("surgical.stepDone", { n: step.n })}
            onClick={() => toggleDone(step.n)}
          >
            <ListChecks className="size-3.5" aria-hidden />
            {stepDone ? t("surgical.stepUndone", { n: step.n }) : t("surgical.stepDone", { n: step.n })}
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("surgical.nextStep")}
            disabled={step.n >= procedure.steps.length}
            onClick={() => setStepN((n) => Math.min(procedure.steps.length, n + 1))}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
          {allDone && (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto gap-1.5"
              onClick={() => setDoneByProc((prev) => ({ ...prev, [procedure.id]: new Set() }))}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              {t("surgical.resetChecklist")}
            </Button>
          )}
        </div>
      </div>

      {/* ——— the progress dots — the checklist's own map ——— */}
      <div className="grid gap-1.5">
        <p className="m-0 flex flex-wrap items-center justify-between gap-1.5 text-[0.6875rem] text-ink-faint">
          <span>
            {t("surgical.checklistTitle")} · {t("surgical.checklistStatus", { done: done.size, total: procedure.steps.length })}
          </span>
          {allDone && <span className="font-bold text-primary">{t("surgical.checklistComplete")}</span>}
        </p>
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label={t("surgical.stepsLabel")}>
          {procedure.steps.map((s) => {
            const isDone = done.has(s.n)
            const isCurrent = s.n === step.n
            return (
              <button
                key={s.n}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                aria-label={t("surgical.progressDotA11y", { n: s.n })}
                title={`${s.n}. ${s.title.en}`}
                onClick={() => setStepN(s.n)}
                className={cn(
                  "size-2.5 rounded-full border transition-colors",
                  isCurrent
                    ? "border-primary bg-primary"
                    : isDone
                      ? "border-primary/60 bg-primary/40"
                      : "border-line-strong bg-surface hover:bg-bg-soft",
                )}
              />
            )
          })}
        </div>
      </div>

      {/* ——— the post-procedure note ——— */}
      <div className="grid gap-1 rounded-xl border border-line bg-surface p-2.5">
        <p className="m-0 text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">{t("surgical.postopLabel")}</p>
        <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-soft">{procedure.postop.en}</p>
      </div>
    </div>
  )
}
