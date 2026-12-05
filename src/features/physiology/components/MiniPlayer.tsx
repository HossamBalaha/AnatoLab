import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  ChevronsDown,
  ChevronsLeft,
  ChevronsRight,
  ChevronsUp,
  ListVideo,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { SimRunner } from "@/physiology-engine/runner"
import type { PhysiologyFile } from "@/types/content"
import { speechSupported } from "@/lib/speech"
import { cn } from "@/lib/utils"

/** The one shared ladder of simulation playback speeds — the Animations
 *  settings tab imports the same constant so the two speed pill rows can
 *  never drift apart again. */
export const SIM_SPEED_STEPS = [0.5, 1, 1.5, 2] as const

/** A tiny keyboard-hint chip — the player teaches its own shortcuts. */
function KbdHint({ children }: { children: string }) {
  return (
    <kbd className="hidden rounded border border-line bg-surface-2 px-1 py-px font-mono text-[0.6875rem] font-bold text-ink-faint shadow-[inset_0_-1px_0_var(--line)] sm:inline-block">
      {children}
    </kbd>
  )
}

/**
 * MiniPlayer — the Watch view's floating glassmorphic playback HUD, docked
 * over the live 3D stage's bottom edge:
 *
 *  1. MASTER (left) — the oversized play head wrapped in a live SVG progress
 *     ring that fills with the run's completion, so the state of the whole
 *     walkthrough reads straight off the primary control;
 *  2. TRANSPORT — a real Bootstrap btn-group (skip-back / skip-forward) and
 *     the frame-stepper pair with their kbd hints (, / .) riding the theme
 *     bridge's .btn-soft palette — compact Bootstrap components, no custom
 *     padding chrome;
 *  3. TIMELINE (center, flexes) — tabular time readouts flanking a taller
 *     scrub rail that grows on hover, one clickable chapter tick per step
 *     (each with a tooltip preview of the narration), a gradient fill and a
 *     ringed playhead; the running chapter readout rides beneath;
 *  4. OUTPUT (right) — the Narrate toggle, the speed ladder as a Bootstrap
 *     segmented btn-group, and the expand toggle that folds the chapter
 *     strip away for the sleek compact bar;
 *  5. CHAPTER STRIP (expanded only) — one al-lab-chip per step in a
 *     scrollable filmstrip: click to jump, the running chapter highlighted,
 *     finished chapters checked.
 *
 * The HUD floats as an island over the anatomy (al-lab-deck glass console —
 * translucent, saturating, theme-true lift shadow) whose top al-lab-ridge
 * carries a live light sweep while a run is playing. It collapses to a
 * single transport row by default so it never crowds the model, expands
 * into the full chapter filmstrip on demand, keeps full keyboard/ARIA
 * semantics (the rail is a real slider — arrow keys nudge, Space/`,`/`.`/N
 * drive it from the page level) and every control carries a tooltip.
 */
export function MiniPlayer({
  file,
  runner,
  playing,
  stepIdx,
  ended,
  tick,
  speed,
  onSpeed,
  narrate,
  onNarrate,
}: {
  file: PhysiologyFile
  runner: SimRunner | null
  playing: boolean
  stepIdx: number
  ended: boolean
  /** increments on every runner tick — drives the scrub head re-render */
  tick: number
  speed: number
  onSpeed: (s: number) => void
  narrate: boolean
  onNarrate: (v: boolean) => void
}) {
  const { t } = useTranslation()
  // the HUD's own island — the play handler scrolls it into view when the
  // stage bottom (and with it the docked HUD) sits below the fold
  const deckRef = useRef<HTMLDivElement>(null)
  // the HUD's compact/expanded fold — compact keeps the floating bar sleek
  // (a single transport row); expanded adds the chapter filmstrip
  const [expanded, setExpanded] = useState(false)
  void tick // re-render driver
  const total = runner?.totalDuration ?? file.steps.reduce((a, s) => a + s.duration, 0)
  const elapsed = runner?.elapsedTotal ?? 0
  const progress = total > 0 ? Math.min(1, elapsed / total) : 0
  const stepDur = runner?.durationOf(file.steps[stepIdx]!, stepIdx) ?? file.steps[stepIdx]?.duration ?? 1
  // cumulative start fractions of each step (chapter ticks on the scrub bar)
  const tickFracs: number[] = []
  let acc = 0
  for (let i = 0; i < file.steps.length; i++) {
    tickFracs.push(acc / Math.max(0.01, total))
    acc += runner?.durationOf(file.steps[i]!, i) ?? file.steps[i]!.duration
  }
  // the running chapter label — the step the playhead currently sits in
  const chapter = file.steps[Math.min(stepIdx, file.steps.length - 1)]
  // the SVG progress ring geometry (the play head's own progress dial)
  const ringR = 26
  const ringC = 2 * Math.PI * ringR

  /** Play/pause with fold awareness (WIG-01): starting a run scrolls the
   *  page — but NEVER past the live model. The first cut called
   *  scrollIntoView({ block: "end" }) on the whole deck, which hurled the
   *  page ~950 px down: the 3D stage (the heart the cardiac story animates)
   *  left the viewport entirely and the animation read as "the simulation
   *  coordinates are wrong" while it had only lost its subject from view.
   *  When the whole stage — the live model AND the docked transport — fits
   *  one viewport, the stage top is brought to the fold whenever ANY part of
   *  the stage sits out of view (a restored deep scroll can leave the HUD
   *  visible while the model's heart sits above the fold); on short
   *  viewports only the minimal delta that reveals the transport scrolls. */
  const togglePlay = () => {
    runner?.toggle()
    const deck = deckRef.current
    if (!deck || playing) return
    const rect = deck.getBoundingClientRect()
    const stage = (deck.offsetParent ?? deck) as HTMLElement
    const stageRect = stage.getBoundingClientRect()
    const stageFits = stageRect.height + 24 <= window.innerHeight
    const stageOutOfView = stageRect.top < -8 || stageRect.bottom > window.innerHeight + 8
    if (stageFits && stageOutOfView) {
      // the stage (model + transport) fits one viewport — bring the stage top
      // to the fold so the model never leaves the screen during its own story
      window.scrollBy({ top: stageRect.top - 8, behavior: "smooth" })
    } else if (rect.bottom > window.innerHeight + 8) {
      window.scrollBy({ top: rect.bottom - window.innerHeight + 12, behavior: "smooth" })
    } else if (rect.top < -8) {
      window.scrollBy({ top: rect.top - 12, behavior: "smooth" })
    }
  }

  return (
    <div
      ref={deckRef}
      className={cn(
        "al-lab-deck absolute inset-x-3 bottom-3 z-20 overflow-hidden rounded-2xl border border-line/70 bg-surface/85",
        playing && "is-playing",
      )}
      role="group"
      aria-label={t("physio.playerLabel")}
    >
      {/* the deck's engraved top edge — the al-lab-ridge gradient hairline
          (carrying the live sweep while playing, from the CSS layer) */}
      <span aria-hidden className="al-lab-ridge absolute inset-x-0 top-0" />

      <div className="al-lab-ctl flex flex-wrap items-center gap-x-5 gap-y-3 px-3.5 py-3">
        {/* ——— zone 1: the master play with its live progress ring ——— */}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={togglePlay}
              aria-pressed={playing}
              aria-label={playing ? t("physio.pause") : t("physio.play")}
              className="relative grid size-14 shrink-0 place-items-center rounded-full text-primary-ink shadow-lg transition-transform active:scale-95"
            >
              {/* the progress dial — the run's completion as a live ring */}
              <svg
                aria-hidden
                viewBox="0 0 64 64"
                className="absolute inset-0 size-full -rotate-90"
              >
                <circle cx="32" cy="32" r={ringR} fill="none" stroke="var(--line)" strokeWidth="3.5" />
                <circle
                  cx="32"
                  cy="32"
                  r={ringR}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  strokeDashoffset={ringC * (1 - progress)}
                  style={{ transition: "stroke-dashoffset 240ms cubic-bezier(0.22, 1, 0.36, 1)" }}
                />
              </svg>
              <span
                className={cn(
                  "grid size-10 place-items-center rounded-full transition-all",
                  playing
                    ? "bg-primary-soft text-primary"
                    : "bg-primary text-primary-ink hover:brightness-110",
                )}
              >
                {playing ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
              </span>
            </button>
          </TooltipTrigger>
          <TooltipContent>
            {t("physio.playHint")} · <KbdHint>Space</KbdHint>
          </TooltipContent>
        </Tooltip>

        {/* ——— zone 2: transport + frame stepping — real Bootstrap control
            clusters on the theme bridge (btn-group + btn-soft, compact
            by Bootstrap's own scale, no custom padding chrome) ——— */}
        <div className="flex items-center gap-2">
          <div className="btn-group btn-group-sm" role="group" aria-label={t("physio.playerLabel")}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => runner?.prev()}
                  aria-label={t("physio.prev")}
                >
                  <SkipBack className="size-4" aria-hidden />
                </button>
              </TooltipTrigger>
              <TooltipContent>{t("physio.prevHint")}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => runner?.next()}
                  aria-label={t("physio.next")}
                >
                  <SkipForward className="size-4" aria-hidden />
                </button>
              </TooltipTrigger>
              <TooltipContent>{t("physio.nextHint")}</TooltipContent>
            </Tooltip>
          </div>
          {/* frame stepping — the on-screen twins of the , and . keys */}
          <div className="btn-group btn-group-sm" role="group" aria-label={t("physio.frameStep")}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => runner?.nudge(-0.5)}
                  aria-label={t("physio.frameBack")}
                >
                  <ChevronsLeft className="size-4" aria-hidden />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                {t("physio.frameBackHint")} · <KbdHint>,</KbdHint>
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => runner?.nudge(0.5)}
                  aria-label={t("physio.frameFwd")}
                >
                  <ChevronsRight className="size-4" aria-hidden />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                {t("physio.frameFwdHint")} · <KbdHint>.</KbdHint>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* ——— zone 3: the timeline — the run's spine ——— */}
        <div className="flex min-w-[16rem] flex-1 items-center gap-3">
          <span className="w-14 shrink-0 text-right font-mono text-[0.75rem] font-bold tabular-nums text-ink-soft">
            {elapsed.toFixed(1)}s
          </span>
          <div className="min-w-0 flex-1">
            <div
              className="group/rail relative h-7 cursor-pointer"
              role="slider"
              tabIndex={0}
              aria-label={t("physio.scrub")}
              aria-valuemin={0}
              aria-valuemax={Math.round(total * 10) / 10}
              aria-valuenow={Math.round(elapsed * 10) / 10}
              aria-valuetext={`${elapsed.toFixed(1)} of ${total.toFixed(1)} seconds`}
              onClick={(e) => {
                const el = e.currentTarget
                const rect = el.getBoundingClientRect()
                const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
                runner?.seek(frac * total)
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  runner?.nudge(-1)
                  e.preventDefault()
                } else if (e.key === "ArrowRight") {
                  runner?.nudge(1)
                  e.preventDefault()
                }
              }}
            >
              {/* the rail bed — slimmer at rest, grown on hover */}
              <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-surface-2 transition-all duration-150 group-hover/rail:h-2.5" />
              {/* the progress fill with its gradient */}
              <span
                className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-gradient-to-r from-primary via-primary to-primary/70 shadow-[0_0_10px_-2px_var(--primary)] transition-all duration-150 group-hover/rail:h-2.5"
                style={{ width: `${progress * 100}%` }}
              />
              {/* one tooltip-bearing tick per step (chapter index) */}
              {file.steps.map((s, i) => (
                <Tooltip key={s.id}>
                  <TooltipTrigger asChild>
                    <span
                      className={cn(
                        "absolute top-1/2 h-3.5 w-0.5 -translate-y-1/2 cursor-pointer rounded-full transition-colors",
                        i <= stepIdx ? "bg-primary-ink/80" : "bg-line-strong",
                      )}
                      style={{ left: `${tickFracs[i]! * 100}%` }}
                    />
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-52">
                    <p className="font-bold">
                      {t("physio.step")} {i + 1} — {s.label.en}
                    </p>
                    <p className="line-clamp-3 text-[0.6875rem] opacity-80">{s.narration.en}</p>
                  </TooltipContent>
                </Tooltip>
              ))}
              {/* the playhead — ringed, glowing, centered on the head */}
              <span
                className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-primary shadow-md ring-4 ring-primary/25 transition-[left] duration-150"
                style={{ left: `${progress * 100}%` }}
              />
            </div>
            {/* the chapter readout — running chapter + whole-run progress on
                its own line; the long keyboard hint moves to its OWN quiet
                line under it (wide screens only), so the readout never
                crowds against the timecodes again */}
            <div className="grid gap-0.5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="min-w-0 truncate text-[0.8125rem] font-bold text-ink-soft">
                  <span className="font-black tabular-nums text-primary">
                    {t("physio.step")} {Math.min(stepIdx + 1, file.steps.length)}/{file.steps.length}
                  </span>
                  <span className="mx-1.5 text-ink-faint">·</span>
                  <span className="truncate">{chapter?.label.en ?? ""}</span>
                  <span className="ml-1.5 font-mono text-[0.6875rem] font-bold tabular-nums text-ink-faint">
                    {Math.min(elapsed, stepDur).toFixed(1)}s / {stepDur.toFixed(1)}s
                  </span>
                </p>
              </div>
              <p className="hidden truncate text-[0.6875rem] font-semibold text-ink-faint/90 lg:block">
                {t("physio.scrubHint")}
              </p>
            </div>
          </div>
          <span className="w-14 shrink-0 font-mono text-[0.75rem] font-bold tabular-nums text-ink-faint">
            {total.toFixed(1)}s
          </span>
        </div>

        {/* ——— zone 4: narration + the speed ladder + the fold ——— */}
        {speechSupported() && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onNarrate(!narrate)}
                aria-pressed={narrate}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[0.75rem] font-bold transition-all",
                  narrate
                    ? "border-primary bg-primary-soft text-primary shadow-sm"
                    : "border-line bg-surface-2/60 text-ink-soft hover:border-primary hover:text-primary",
                )}
              >
                {narrate ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
                {t("physio.narrate")}
              </button>
            </TooltipTrigger>
            <TooltipContent>
              {t("physio.narrateHint")} · <KbdHint>N</KbdHint>
            </TooltipContent>
          </Tooltip>
        )}
        {/* ——— zone 4: the speed ladder — a Bootstrap segmented control ——— */}
        <Tooltip>
          <TooltipTrigger asChild>
            <div
              className="btn-group btn-group-sm"
              role="group"
              aria-label={t("physio.speed")}
            >
              {SIM_SPEED_STEPS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSpeed(s)}
                  aria-pressed={speed === s}
                  className={cn("btn btn-soft font-mono tabular-nums", speed === s && "active")}
                >
                  {s}×
                </button>
              ))}
            </div>
          </TooltipTrigger>
          <TooltipContent>{t("physio.speedHint")}</TooltipContent>
        </Tooltip>
        {/* the fold toggle — collapses/expands the chapter filmstrip so the
            floating HUD can read as a sleek one-row bar */}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-pressed={expanded}
              aria-label={expanded ? t("physio.playerCollapse") : t("physio.playerExpand")}
              className="btn btn-soft"
            >
              {expanded ? <ChevronsDown className="size-4" aria-hidden /> : <ChevronsUp className="size-4" aria-hidden />}
            </button>
          </TooltipTrigger>
          <TooltipContent>
            {expanded ? t("physio.playerCollapseHint") : t("physio.playerExpandHint")}
          </TooltipContent>
        </Tooltip>
      </div>

      {/* ——— zone 5: the chapter strip (expanded only) — one compact lab
          chip per step in a scrollable filmstrip ——— */}
      {expanded && (
      <div className="al-scroll-soft flex items-center gap-1.5 overflow-x-auto border-t border-line bg-bg-soft/30 px-3 py-1.5">
        <p className="mr-1.5 hidden shrink-0 items-center gap-1.5 text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint sm:flex">
          <ListVideo className="size-3.5 text-primary" aria-hidden />
          {t("physio.chapters")}
        </p>
        {file.steps.map((s, i) => {
          const active = i === stepIdx
          const done = i < stepIdx
          return (
            <Tooltip key={s.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => runner?.goto(i)}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "al-lab-chip shrink-0",
                    active ? "is-active" : done ? "is-done" : "text-ink-faint",
                  )}
                >
                  <span className="font-mono font-black tabular-nums">{i + 1}</span>
                  <span className="max-w-40 truncate">{s.label.en}</span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-52">
                <p className="font-bold">{s.label.en}</p>
                <p className="line-clamp-3 text-[0.6875rem] opacity-80">{s.narration.en}</p>
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>
      )}

      {ended && (
        <p
          className="border-t border-line bg-primary-soft/40 px-3 py-1.5 text-center text-[0.75rem] font-bold text-primary"
          aria-live="polite"
        >
          {t("physio.runEnded")} · {t("physio.nudgeHint")}
        </p>
      )}
    </div>
  )
}
