import { useTranslation } from "react-i18next"
import { useNavigate, useSearchParams } from "react-router-dom"
import {
  Activity, Baby, Bone, Brain, Droplets, Eye, Heart, Layers, LayoutGrid, Lock,
  PersonStanding, Shield, Sparkles, Utensils, Wind, type LucideIcon,
} from "lucide-react"
import { SYSTEMS, cn, type SystemId } from "@/lib/utils"
import { systemAllowedByAge, useAgeGateStore } from "@/stores/ageGate"
import { systemLabel } from '@/lib/systemLabel'

/** One lucide icon per system — a quick visual anchor in the pill row and
 *  the search palette's systems group. */
export const SYSTEM_ICONS: Record<SystemId, LucideIcon> = {
  skeletal: Bone,
  muscular: Activity,
  cardiovascular: Heart,
  respiratory: Wind,
  digestive: Utensils,
  urinary: Droplets,
  nervous: Brain,
  endocrine: Sparkles,
  lymphatic: Shield,
  integumentary: Layers,
  reproductive: Baby,
}

/**
 * SystemNav — the persistent system selector of the atlas: one scrollable
 * Bootstrap pill row (Whole Body + all 11 systems) that stays visible in
 * every mode, so jumping between systems never requires going "back" first.
 * The current ?tab= deep link (and ?region= when returning to the body)
 * survives every jump, and SM-2 due counts surface as amber pill badges.
 */
export function SystemNav({ activeSystem, dueCounts }: {
  /** the system whose atlas is open, the Eyes study view, or null in Whole Body mode */
  activeSystem: SystemId | "eyes" | null
  /** SM-2 flashcards due per system (Whole Body mode pill badges) */
  dueCounts?: Record<string, number>
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // the confirmed age gates the age-sensitive systems (reproductive) — a
  // non-adult age renders them as locked, non-navigable pills instead of
  // silently vanishing rows
  const confirmedAge = useAgeGateStore((s) => s.age)

  /** Jump to a system (null = the whole-body overview), preserving the
   *  deep-linked view tab — and the region filter when heading back to the
   *  body, so a region study session survives the round trip. The Eyes
   *  study view rides the same navigation contract. */
  const go = (target: SystemId | "eyes" | null) => {
    const next = new URLSearchParams()
    const tab = searchParams.get("tab")
    if (tab) next.set("tab", tab)
    if (target == null) {
      const region = searchParams.get("region")
      if (region) next.set("region", region)
      navigate({ pathname: "/atlas/body", search: next.toString() })
      return
    }
    navigate({ pathname: `/atlas/${target}`, search: next.toString() })
  }

  return (
    <div className="card shadow-sm">
      <div className="card-body d-flex flex-wrap align-items-center gap-2 py-2">
        <span className="d-none text-xs font-black uppercase tracking-wider text-ink-faint md:inline">
          {t("atlas.nav.systems")}
        </span>
        {/* basis-0 keeps the row on ONE line: with an auto basis the pill
            strip reports its full content width, forcing the Back button
            onto a second awkward row — at basis 0 it grows into the
            remaining space and scrolls its pills internally instead */}
        <div className="relative min-w-0 flex-grow-1 basis-0">
          {/* A11Y-04: the landmark lives on this wrapping nav element, so the
              pills stay a real list for screen readers — the old navigation
              role on the ul itself stripped the native list semantics. */}
          <nav aria-label={t("atlas.nav.systems")} className="h-100">
            <ul className="nav nav-pills al-atlas-systembar al-scroll-soft h-100 min-w-0 flex-row flex-nowrap gap-1 overflow-x-auto">
              {/* Whole Body — the region-card overview mode */}
              <li className="nav-item">
                <button
                  type="button"
                  className={cn("nav-link d-inline-flex align-items-center gap-1.5", activeSystem == null && "active")}
                  onClick={() => go(null)}
                  aria-current={activeSystem == null ? "page" : undefined}
                >
                  <PersonStanding className="size-3.5 shrink-0" aria-hidden />
                  {t("atlas.nav.wholeBody")}
                </button>
              </li>
              {/* the dedicated eye study view — the visual system's window,
                  parked beside Whole Body so it is always discoverable */}
              <li className="nav-item">
                <button
                  type="button"
                  className={cn("nav-link d-inline-flex align-items-center gap-1.5", activeSystem === "eyes" && "active")}
                  onClick={() => go("eyes")}
                  aria-current={activeSystem === "eyes" ? "page" : undefined}
                >
                  <Eye className="size-3.5 shrink-0" aria-hidden />
                  {t("atlas.nav.eyes")}
                </button>
              </li>
              {/* the 11 body systems — an age-sensitive system renders as a
                  locked, non-navigable pill until an adult age is confirmed */}
              {SYSTEMS.map((s) => {
                const Icon = SYSTEM_ICONS[s]
                const due = dueCounts?.[s] ?? 0
                const active = activeSystem === s
                const ageLocked = !systemAllowedByAge(s, confirmedAge)
                if (ageLocked) {
                  return (
                    <li className="nav-item" key={s}>
                      <span
                        className="nav-link d-inline-flex align-items-center gap-1.5 opacity-50 pe-none"
                        title={t("atlas.ageLocked", { min: 18 })}
                        aria-disabled="true"
                      >
                        <Lock className="size-3.5 shrink-0" aria-hidden />
                        {systemLabel(s)}
                      </span>
                    </li>
                  )
                }
                return (
                  <li className="nav-item" key={s}>
                    <button
                      type="button"
                      className={cn("nav-link d-inline-flex align-items-center gap-1.5", active && "active")}
                      onClick={() => go(s)}
                      aria-current={active ? "page" : undefined}
                    >
                      <Icon className="size-3.5 shrink-0" aria-hidden />
                      {systemLabel(s)}
                      {due > 0 && (
                        <span
                          title={t("atlas.dueTip", { count: due })}
                          className="ml-1 rounded-full bg-amber-soft px-1.5 py-0.5 text-[0.5625rem] font-black text-amber"
                        >
                          {due}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>
          {/* soft fade hinting the row continues — prevents the last pill
              from reading as clipped at the card edge */}
          <span aria-hidden className="al-scrollfade" />
        </div>
        {/* always-visible escape hatch back to the whole-body overview */}
        <button
          type="button"
          className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
          onClick={() => go(null)}
          title={t("atlas.nav.backToSystemsHint")}
        >
          <LayoutGrid className="size-3.5 shrink-0" aria-hidden />
          {t("atlas.nav.backToSystems")}
        </button>
      </div>
    </div>
  )
}
