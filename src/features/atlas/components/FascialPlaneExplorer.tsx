import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Ruler } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { SceneManager } from "@/three/scene/SceneManager"
import { CorridorVerdict, type CorridorVerdictKind, type FascialPlaneEntry } from "@/three/extensions/fascialPlanes"
import { cn } from "@/lib/utils"

/**
 * FascialPlaneExplorer — SURG-01's corridor check: for the selected fascial
 * plane, measure the live caliper distance between the plane's two boundary
 * structures and compare it against the documented corridor range with a
 * pass / high / low verdict. The documented ranges are educational
 * approximations from standard texts — the block says exactly that, and a
 * plane that names only one structure answers with the honest needs-a-pair
 * note instead of a meaningless zero.
 */

/** One corridor-check result block. */
export function FascialPlaneExplorer({
  plane,
  manager,
}: {
  plane: FascialPlaneEntry
  manager: SceneManager | null
}) {
  const { t } = useTranslation()
  const [measured, setMeasured] = useState<number | null>(null)
  const [verdict, setVerdict] = useState<CorridorVerdictKind | null>(null)
  const [busy, setBusy] = useState(false)

  const check = () => {
    const pair = plane.corridorSids
    if (!pair || !manager) return
    setBusy(true)
    // the caliper answers synchronously; the flag only feeds the aria state
    const mm = manager.caliperDistance(pair[0], pair[1])
    setMeasured(mm)
    setVerdict(CorridorVerdict(mm, plane.toleranceMm))
    setBusy(false)
  }

  /* single-structure planes have no boundary pair to caliper — the honest
     note instead of a self-to-self zero */
  if (!plane.corridorSids) {
    return (
      <p className="m-0 px-1 pt-1 text-[0.5625rem] leading-snug text-ink-faint">
        {t("atlas.corridor.needsPair")}
      </p>
    )
  }

  return (
    <div className="grid gap-1 px-1 pt-1" data-testid="corridor-check">
      <Button
        variant="soft"
        className="h-7 w-full justify-start gap-1.5 text-[0.6875rem]"
        disabled={busy || !manager}
        onClick={check}
        data-testid="corridor-check-button"
      >
        <Ruler className="size-3.5" aria-hidden />
        {t("atlas.corridor.check")}
      </Button>
      {verdict != null && (
        <div className="grid gap-0.5 rounded-xl bg-surface-2/60 px-2 py-1.5" data-testid="corridor-result">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="text-[0.625rem] font-bold text-ink-soft" dir="ltr">
              {t("atlas.corridor.measured", { mm: measured == null ? "—" : measured.toFixed(1) })}
            </span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide",
                verdict === "pass" && "bg-primary-soft text-primary",
                verdict === "high" && "bg-amber-soft text-amber",
                verdict === "low" && "bg-accent-soft text-accent",
                verdict === "unavailable" && "bg-surface-2 text-ink-faint",
              )}
            >
              {t(`atlas.corridor.verdict.${verdict}`)}
            </span>
          </div>
          <span className="text-[0.5625rem] font-semibold text-ink-faint" dir="ltr">
            {t("atlas.corridor.range", { min: plane.toleranceMm.min, max: plane.toleranceMm.max })}
            {" · "}
            {t("atlas.corridor.span", { span: plane.corridorSpanMm })}
          </span>
          <span className="text-[0.5625rem] leading-snug text-ink-faint">
            {t("atlas.corridor.honest")}
          </span>
        </div>
      )}
    </div>
  )
}
