import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { X, ArrowLeft, ArrowRight, GitBranch, MapPinned, Shuffle } from "lucide-react"
import { cn } from "@/lib/utils"
import type { SystemId } from "@/lib/utils"
import type { SceneManager } from "@/three/scene/SceneManager"
import { CRANIAL_NERVES, CN_TYPE_KEYS, PickCranialVariant, cnKey } from "../cranialNerves"

/**
 * CranialNerveTracer — CN-TRACE's floating panel over the atlas model pane.
 *
 * The launcher sits in the viewer toolbar; the panel lists all twelve
 * cranial nerves as selectable rows and, for the selected nerve, walks its
 * course step by step — each step focuses, selects and pulses the live
 * nervous-system mesh it names. The branching card (CN-BRANCH) adds the
 * nerve's divisions as sub-rows (the atlas models each nerve as one
 * structure, so a division row rides the trunk's own mesh with the honest
 * offset note), the documented anastomosis chips, and the seeded
 * deterministic course-variant selector. The trace runs on the NERVOUS
 * system view: anywhere else the panel offers the one-click jump there
 * instead. Keyboard: ↑/↓ move between nerves, ←/→ between steps, Enter
 * applies, Esc closes.
 */
export function CranialNerveTracer({
  manager,
  open,
  onClose,
  system,
}: {
  manager: SceneManager | null
  open: boolean
  onClose: () => void
  /** the atlas's active system — the trace needs the nervous view */
  system: SystemId | null
}) {
  const { t } = useTranslation()
  const [activeIdx, setActiveIdx] = useState(0)
  const [stepIdx, setStepIdx] = useState(0)
  // CN-BRANCH — the staged course variant (the deterministic pick per nerve)
  const [variantStaged, setVariantStaged] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const nerve = CRANIAL_NERVES[activeIdx] ?? CRANIAL_NERVES[0]!
  const stepCount = nerve.courseSids.length
  const stepSid = nerve.courseSids[Math.min(stepIdx, stepCount - 1)]!
  const variant = PickCranialVariant(nerve.numeral, 1)

  // the live trace — every nerve or step change lands on the model: the
  // mesh selects, the camera flies to it, and the working pulse rings it
  useEffect(() => {
    if (!open || system !== "nervous" || !manager) return
    manager.select(stepSid)
    manager.focusOn(stepSid)
    manager.pulse(stepSid)
  }, [open, system, manager, stepSid])

  if (!open) return null

  const pickNerve = (idx: number) => {
    setActiveIdx(idx)
    setStepIdx(0)
    setVariantStaged(false)
  }

  /** the nerve list's keyboard contract — ↑/↓ walk the nerves, Enter
   *  traces the focused one (the click contract applies it too). */
  const onListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      pickNerve((activeIdx + 1) % CRANIAL_NERVES.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      pickNerve((activeIdx - 1 + CRANIAL_NERVES.length) % CRANIAL_NERVES.length)
    }
  }

  /** the step strip's keyboard contract — ←/→ walk the course. */
  const onStepsKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault()
      setStepIdx((i) => Math.min(i + 1, stepCount - 1))
    } else if (e.key === "ArrowLeft") {
      e.preventDefault()
      setStepIdx((i) => Math.max(i - 1, 0))
    }
  }

  return (
    <section
      role="dialog"
      aria-label={t("atlas.cranialTracerLabel")}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose()
      }}
      className="absolute bottom-3 left-3 z-20 flex max-h-[calc(100%-1.5rem)] w-80 max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface/95 shadow-card backdrop-blur-md"
      data-testid="cn-tracer-panel"
    >
      {/* the header — the panel's name and its close affordance */}
      <div className="flex items-center gap-2 border-b border-line/60 bg-surface-2/40 px-3.5 py-2.5">
        <MapPinned className="size-4 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm font-black text-ink">
          {t("atlas.cranialTracerLabel")}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common.close")}
          className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      {system !== "nervous" ? (
        /* the honest elsewhere state — the trace runs on the nervous view */
        <div className="grid gap-2 px-3.5 py-3">
          <p className="m-0 text-xs leading-relaxed text-ink-soft">
            {t("atlas.cnNeedsNervous")}
          </p>
          <Link
            to="/atlas/nervous"
            className="btn btn-soft btn-sm d-inline-flex align-items-center justify-content-center gap-1.5"
            onClick={onClose}
          >
            <MapPinned className="size-3.5" aria-hidden />
            {t("atlas.cnOpenNervous")}
          </Link>
        </div>
      ) : (
        <>
          {/* the nerve list — a single-stop keyboard roving listbox */}
          <div
            ref={listRef}
            role="listbox"
            aria-label={t("atlas.cnListLabel")}
            aria-activedescendant={`cn-row-${activeIdx}`}
            tabIndex={0}
            onKeyDown={onListKeyDown}
            className="al-scroll-soft grid max-h-52 content-start gap-0.5 overflow-y-auto px-1.5 py-1.5"
          >
            {CRANIAL_NERVES.map((n, idx) => {
              const active = idx === activeIdx
              return (
                <button
                  key={n.sid}
                  id={`cn-row-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => pickNerve(idx)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2 py-1.5 text-start transition-colors",
                    active ? "bg-primary-soft" : "hover:bg-bg-soft",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-lg text-[0.6875rem] font-black",
                      active ? "bg-primary text-primary-ink" : "bg-surface-2 text-ink-soft",
                    )}
                  >
                    {n.numeral}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">
                    {t(`${cnKey(n)}.name`)}
                  </span>
                  <span className="shrink-0 rounded-full bg-surface-2/80 px-1.5 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
                    {t(CN_TYPE_KEYS[n.type])}
                  </span>
                </button>
              )
            })}
          </div>

          {/* the selected nerve's reading card */}
          <div className="grid gap-2 border-t border-line/60 px-3.5 py-3">
            <p className="m-0 text-sm font-black text-ink">{t(`${cnKey(nerve)}.name`)}</p>
            <dl className="m-0 grid gap-1 text-[0.6875rem] leading-snug">
              <div className="grid grid-cols-[auto_1fr] gap-1.5">
                <dt className="font-black uppercase tracking-wide text-ink-faint">{t("atlas.cnOrigin")}</dt>
                <dd className="m-0 text-ink-soft">{t(`${cnKey(nerve)}.origin`)}</dd>
              </div>
              <div className="grid grid-cols-[auto_1fr] gap-1.5">
                <dt className="font-black uppercase tracking-wide text-ink-faint">{t("atlas.cnTargets")}</dt>
                <dd className="m-0 text-ink-soft">{t(`${cnKey(nerve)}.targets`)}</dd>
              </div>
              <div className="grid grid-cols-[auto_1fr] gap-1.5">
                <dt className="font-black uppercase tracking-wide text-ink-faint">{t("atlas.cnModalities")}</dt>
                <dd className="m-0 text-ink-soft">{t(`${cnKey(nerve)}.modalities`)}</dd>
              </div>
              <div className="grid grid-cols-[auto_1fr] gap-1.5">
                <dt className="font-black uppercase tracking-wide text-ink-faint">{t("atlas.cnLesion")}</dt>
                <dd className="m-0 text-ink-soft">{t(`${cnKey(nerve)}.lesion`)}</dd>
              </div>
            </dl>

            {/* the course walk — one chip per step, the note beneath */}
            <div
              role="group"
              aria-label={t("atlas.cnCourse")}
              onKeyDown={onStepsKeyDown}
              className="grid gap-1.5"
            >
              <div className="flex items-center justify-between">
                <p className="m-0 text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
                  {t("atlas.cnCourse")}
                </p>
                <span className="text-[0.625rem] font-bold text-ink-faint">
                  {t("atlas.cnStepOf", { n: stepIdx + 1, m: stepCount })}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {nerve.courseSids.map((sid, i) => (
                  <button
                    key={`${sid}-${i}`}
                    type="button"
                    aria-pressed={i === stepIdx}
                    onClick={() => setStepIdx(i)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[0.625rem] font-bold transition-colors",
                      i === stepIdx
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-line bg-surface text-ink-soft hover:border-primary/50",
                    )}
                  >
                    {manager?.nameOf(sid) ?? sid.replace(/-/g, " ")}
                  </button>
                ))}
              </div>
              <div className="flex items-start gap-2 rounded-xl bg-surface-2/60 px-2.5 py-2">
                <p className="m-0 min-h-8 flex-1 text-[0.6875rem] leading-relaxed text-ink-soft">
                  {t(`${cnKey(nerve)}.step${Math.min(stepIdx, stepCount - 1) + 1}`)}
                </p>
                <span className="mt-0.5 flex shrink-0 gap-0.5">
                  <button
                    type="button"
                    onClick={() => setStepIdx((i) => Math.max(i - 1, 0))}
                    disabled={stepIdx === 0}
                    aria-label={t("common.back")}
                    className="grid size-6 place-items-center rounded-lg bg-surface text-ink-soft transition-colors hover:text-primary disabled:opacity-40"
                  >
                    <ArrowLeft className="size-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStepIdx((i) => Math.min(i + 1, stepCount - 1))}
                    disabled={stepIdx === stepCount - 1}
                    aria-label={t("common.next")}
                    className="grid size-6 place-items-center rounded-lg bg-surface text-ink-soft transition-colors hover:text-primary disabled:opacity-40"
                  >
                    <ArrowRight className="size-3.5" aria-hidden />
                  </button>
                </span>
              </div>
            </div>

            {/* CN-BRANCH — the branching card: the divisions as sub-rows (each
                riding the nerve trunk's own mesh, the honest offset note
                beneath), the anastomosis chips, and the seeded deterministic
                course-variant selector */}
            {nerve.branches && nerve.branches.length > 0 && (
              <div className="grid gap-1.5" data-testid="cn-branches">
                <p className="m-0 text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
                  {t("atlas.cnBranchesLabel")}
                </p>
                <div className="flex flex-wrap gap-1">
                  {nerve.branches.map((branch) => (
                    <button
                      key={branch.labelKey}
                      type="button"
                      onClick={() => {
                        if (system !== "nervous" || !manager) return
                        manager.select(branch.sid)
                        manager.pulse(branch.sid, 900)
                      }}
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[0.625rem] font-bold transition-colors",
                        "border-line bg-surface text-ink-soft hover:border-primary/50 hover:text-primary",
                      )}
                      title={t(branch.offsetNoteKey ?? "atlas.cnBranch.trunkNote")}
                    >
                      {t(branch.labelKey)}
                    </button>
                  ))}
                </div>
                <p className="m-0 text-[0.5625rem] italic leading-snug text-ink-faint">
                  {t("atlas.cnBranch.trunkNote")}
                </p>
              </div>
            )}
            {nerve.anastomoses && nerve.anastomoses.length > 0 && (
              <div className="grid gap-1" data-testid="cn-anastomoses">
                <p className="m-0 text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
                  {t("atlas.cnAnastomosisLabel")}
                </p>
                {nerve.anastomoses.map((link) => (
                  <p
                    key={link.noteKey}
                    className="m-0 flex items-start gap-1.5 rounded-full bg-primary-soft/60 px-2 py-1 text-[0.625rem] leading-snug text-ink-soft"
                  >
                    <GitBranch className="mt-0.5 size-3 shrink-0 text-primary" aria-hidden />
                    {t(link.noteKey)}
                  </p>
                ))}
              </div>
            )}
            {variant && (
              <div className="grid gap-1" data-testid="cn-variant">
                <p className="m-0 text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
                  {t("atlas.cnVariantLabel")}
                </p>
                <button
                  type="button"
                  aria-pressed={variantStaged}
                  onClick={() => {
                    setVariantStaged(!variantStaged)
                    if (variantStaged || system !== "nervous" || !manager) return
                    for (const sid of variant.variant.sidsToPulse) manager.pulse(sid, 1200)
                  }}
                  className={cn(
                    "grid gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors",
                    variantStaged ? "bg-primary-soft" : "hover:bg-bg-soft",
                  )}
                >
                  <span className="flex items-center gap-1.5 text-[0.6875rem] font-bold text-ink">
                    <Shuffle className={cn("size-3 shrink-0", variantStaged ? "text-accent" : "text-primary")} aria-hidden />
                    {t(variant.variant.labelKey)}
                  </span>
                  <span className="pl-5 text-[0.5625rem] leading-snug text-ink-faint">
                    {t(variant.variant.noteKey)}
                  </span>
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
