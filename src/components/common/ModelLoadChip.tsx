import { useTranslation } from "react-i18next"
import { CheckCircle2, Grid2X2, Loader2, RotateCcw } from "lucide-react"
import { useLoadGate } from "@/components/common/skeleton/SkeletonLoader"
import { cn } from "@/lib/utils"

/**
 * ModelLoadChip — the shared 3D model load-state chip: ONE compact, live
 * readout of the 3D streaming gate (spinner + streamed percentage while the
 * GLBs arrive, a settled check once the model is on stage, a red retry
 * affordance the moment the watchdog flags a failed/hung load).
 *
 * The Explorer's top command bar and the Atlas workspace header BOTH render
 * this chip against their own loading-store key, so the two 3D surfaces share
 * one loading behavior and vocabulary — the atlas no longer reports its model
 * load any differently than the explorer does.
 */
export function ModelLoadChip({
  loadKey,
  className,
}: {
  /** the loading-store key whose 3D load this chip reports */
  loadKey: string
  /** extra classes for the chip's own frame */
  className?: string
}) {
  const { t } = useTranslation()
  // the gate API drives the chip: phase, streamed progress and the retry bump
  const gate = useLoadGate(loadKey)
  // 'idle' still means streaming here: the viewer may register its gate on a
  // later mount beat than the page paints this chip — the download is honest
  // but unreported for those first frames
  const loading = gate.phase === "idle" || gate.phase === "loading"
  const pct = loading && gate.progress > 0 ? Math.round(gate.progress * 100) : null
  const failed = gate.phase === "error"
  const label = failed
    ? t("viewer.loadChipRetry")
    : loading
      ? (pct != null ? t("viewer.loadChipPct", { pct }) : t("viewer.loadChipLoading"))
      : t("viewer.loadChipLoaded")
  return (
    <button
      type="button"
      onClick={() => {
        // the chip is only actionable on a failed load — retry re-arms the gate
        if (failed) gate.retry()
      }}
      className={cn(
        "d-inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors",
        failed
          ? "border-danger/40 bg-danger/10 text-danger hover:bg-danger/20"
          : loading
            ? "border-line bg-surface text-ink-soft"
            : "border-line bg-surface text-ink-faint",
        className,
      )}
      title={t("viewer.loadChipHint")}
      aria-live="polite"
      aria-label={label}
    >
      {failed ? (
        <RotateCcw className="size-3.5" aria-hidden />
      ) : loading ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
      ) : gate.phase === "loaded" ? (
        <CheckCircle2 className="size-3.5 text-correct" aria-hidden />
      ) : (
        <Grid2X2 className="size-3.5" aria-hidden />
      )}
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}
