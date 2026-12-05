import { useTranslation } from "react-i18next"
import type { LucideIcon } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { GenIcon } from "@/components/common/SvgIcon"
import { cn } from "@/lib/utils"

/**
 * StudioRail — the section navigation of the merged Lab studio view (the
 * old Experiment + Reference tabs fused under one name). The three former
 * reference-shelf tabs (Formulas & equations, Calculators, Notebook) and the
 * experiment's own sections (bench, scenarios, measurements, graphs, self
 * check) are now equal STUDIO SECTIONS in one vertical rail:
 *
 *  - desktop (lg+): a sticky al-lab-rail sidebar of compact icon-led
 *    entries — the running section carrying the accent side-bar, a soft
 *    fill and (when no count chip rides along) a quiet live-dot pulse;
 *    count badges on the right — the same vertical-tab pattern the settings
 *    dialog uses, so the two surfaces read as one application;
 *  - mobile: the same entries collapse into a horizontally scrollable
 *    al-lab-chip row so no section is ever more than a swipe away.
 *
 * Every entry carries a tooltip (its section's one-line description), so the
 * rail teaches itself without consuming layout width. All box metrics come
 * from the al-lab-rail / al-lab-railbtn / al-lab-chip primitives — the
 * markup only arranges, so no extra paddings or margins pile up.
 */

/** The merged studio's own navigation sections. */
export type StudioSectionId =
  | "bench"
  | "scenarios"
  | "patients"
  | "measurements"
  | "graphs"
  | "formulas"
  | "calculators"
  | "notebook"
  | "selfcheck"

/** One rail entry — label, description and count come from the caller. */
export interface StudioSectionSpec {
  id: StudioSectionId
  label: string
  description: string
  /** a Lucide icon; takes precedence over genIcon */
  icon?: LucideIcon
  /** an SvgIcon registry id (the bench knob / graph glyphs) */
  genIcon?: string
  /** the section's item count — rendered as a chip when present */
  count?: number
}

export function StudioRail({
  sections,
  activeId,
  onSelect,
  className,
}: {
  sections: StudioSectionSpec[]
  /** the currently-running studio section id */
  activeId: StudioSectionId
  onSelect: (id: StudioSectionId) => void
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <>
      {/* ——— desktop rail — the studio's instrument sidebar (the al-lab-rail
          surface + al-lab-railbtn entries own the chrome and metrics) ——— */}
      <nav
        aria-label={t("physio.studioRailLabel")}
        className={cn(
          "al-lab-rail hidden min-w-0 flex-col gap-1 overflow-hidden rounded-2xl lg:flex",
          className,
        )}
      >
        {sections.map((s) => {
          const IconComp = s.icon
          const isActive = s.id === activeId
          return (
            <Tooltip key={s.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  aria-current={isActive ? "true" : undefined}
                  className={cn(
                    "al-lab-railbtn",
                    isActive && "is-active",
                    s.count != null && "has-count",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-lg transition-colors",
                      isActive ? "bg-primary text-primary-ink" : "bg-bg-soft/70 text-ink-soft group-hover:text-primary",
                    )}
                  >
                    {IconComp ? (
                      <IconComp className="size-[1.05rem]" aria-hidden />
                    ) : (
                      <GenIcon id={s.genIcon ?? "lab-knob"} className="size-[1.05rem]" aria-hidden />
                    )}
                  </span>
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate",
                      isActive ? "" : "text-ink-soft/90",
                    )}
                  >
                    {s.label}
                  </span>
                  {s.count != null && (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[0.6875rem] font-black tabular-nums",
                        isActive ? "bg-primary text-primary-ink" : "bg-surface-2 text-ink-faint",
                      )}
                    >
                      {s.count}
                    </span>
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" className="max-w-56">
                <p className="font-bold">{s.label}</p>
                <p className="text-[0.6875rem] leading-snug opacity-80">{s.description}</p>
              </TooltipContent>
            </Tooltip>
          )
        })}
      </nav>

      {/* ——— mobile rail — the same entries as a compact chip scroller ——— */}
      <nav
        aria-label={t("physio.studioRailLabel")}
        className={cn("al-scroll-soft -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:hidden", className)}
      >
        {sections.map((s) => {
          const IconComp = s.icon
          const isActive = s.id === activeId
          return (
            <Tooltip key={s.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  aria-current={isActive ? "true" : undefined}
                  className={cn(
                    "al-lab-chip shrink-0",
                    isActive ? "is-active" : "text-ink-soft",
                  )}
                >
                  {IconComp ? (
                    <IconComp className="size-3.5" aria-hidden />
                  ) : (
                    <GenIcon id={s.genIcon ?? "lab-knob"} className="size-3.5" aria-hidden />
                  )}
                  <span className="whitespace-nowrap">{s.label}</span>
                  {s.count != null && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 font-mono text-[0.6875rem] font-black tabular-nums",
                        isActive ? "bg-primary-ink/20 text-primary-ink" : "bg-surface-2 text-ink-faint",
                      )}
                    >
                      {s.count}
                    </span>
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-56">
                <p className="font-bold">{s.label}</p>
                <p className="text-[0.6875rem] leading-snug opacity-80">{s.description}</p>
              </TooltipContent>
            </Tooltip>
          )
        })}
      </nav>
    </>
  )
}

/**
 * StudioSectionHeader — the running banner of the active studio section: an
 * instrument faceplate (the al-lab-head primitive: engraved hairline +
 * ruler-tick edge + compact 10/14px metrics) carrying an icon chip, the
 * section title at display weight, its one-line description, optional meta
 * chips and an actions cluster (the bench's pin / reset, the formulas'
 * density + expand-all) — one consistent header card above every section's
 * content.
 */
export function StudioSectionHeader({
  icon,
  genIcon,
  title,
  description,
  meta,
  actions,
}: {
  icon?: LucideIcon
  genIcon?: string
  title: string
  description?: string
  /** small context chips under/beside the title (counts, pinned-baseline…) */
  meta?: React.ReactNode
  /** right-side cluster — the section's own controls */
  actions?: React.ReactNode
}) {
  const IconComp = icon
  return (
    <div className="al-lab-head flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
        {IconComp ? (
          <IconComp className="size-[1.05rem]" aria-hidden />
        ) : (
          <GenIcon id={genIcon ?? "lab-knob"} className="size-[1.05rem]" aria-hidden />
        )}
      </span>
      {/* the basis floor keeps the title block readable on narrow screens:
          when the icon + 14rem + actions cannot fit one row, the actions
          wrap onto their own line instead of crushing the description into
          a one-word-per-line sliver */}
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[1rem] font-black leading-tight tracking-tight text-ink">
          {title}
          {meta}
        </h2>
        {description && (
          <p className="pt-0.5 text-[0.75rem] leading-snug text-ink-soft">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
  )
}
