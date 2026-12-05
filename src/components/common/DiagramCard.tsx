import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AlertTriangle, ExternalLink, Loader2, RotateCcw } from "lucide-react"
import { asset, cn } from "@/lib/utils"
import { useThemeStore } from "@/stores/theme"
import type { DiagramHotspot, RealDiagram } from "@/lib/diagrams"
import { diagramFileUrl, loadDiagramManifest, resolveDiagramKey } from "@/lib/diagrams"
import { SkeletonBlock } from "@/components/common/skeleton/SkeletonLoader"
import { DynamicImage, usePlateSrc } from "@/components/common/DynamicImage"
import { Button } from "@/components/ui/button"

/**
 * DiagramCard — the inline (toolbar-less) diagram surface. A diagram key
 * that resolves through the real-diagram manifest (structure mapping, key
 * alias or direct id) renders the real openly-licensed illustration on a
 * DynamicImage: the stage height is COMPUTED from the artwork's aspect
 * ratio (Task 12), wheel/keyboard zoom grows the container height, and a
 * decode skeleton cross-fades into the artwork. Every other key keeps the
 * original pipeline: fetch the generated diagram SVG, inline it (so CSS
 * variables + highlight classes apply) and manage hot/dim states.
 */
export function DiagramCard({
  diagram,
  hotId,
  dimOthers = true,
  className,
  onRegionClick,
}: {
  diagram: string
  hotId?: string | null
  dimOthers?: boolean
  className?: string
  onRegionClick?: (sid: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const [svg, setSvg] = useState<string | null>(null)
  // The SVG fetch lifecycle (IMG-03/IMG-18): fetching → ok | failed.
  const [svgFetching, setSvgFetching] = useState(true)
  const [svgFailed, setSvgFailed] = useState(false)
  // Bumping this counter re-runs the fetch — the Retry affordance (IMG-03).
  const [svgAttempt, setSvgAttempt] = useState(0)
  // undefined = manifest still loading · null = keep the SVG pipeline · object = real image
  const [real, setReal] = useState<RealDiagram | null | undefined>(undefined)
  const theme = useThemeStore((s) => s.theme)
  const { t } = useTranslation()

  useEffect(() => {
    let alive = true
    // a new key restarts both pipelines from a clean slate
    setReal(undefined)
    setSvg(null)
    setSvgFetching(true)
    setSvgFailed(false)
    const loadSvg = () => {
      // Every fetch attempt starts from a clean lifecycle state (IMG-03).
      setSvgFetching(true)
      setSvgFailed(false)
      fetch(asset(`assets/diagrams/${diagram}.svg`))
        .then((r) => {
          // A non-OK response (a missing legacy file) must surface the error
          // state instead of inlining an error page as SVG (IMG-03).
          if (!r.ok) {
            throw new Error(`svg ${r.status}`)
          }
          return r.text()
        })
        .then((txt) => {
          if (alive) {
            setSvg(txt)
            setSvgFetching(false)
          }
        })
        .catch(() => {
          if (alive) {
            setSvg(null)
            setSvgFailed(true)
            setSvgFetching(false)
          }
        })
    }
    loadDiagramManifest()
      .then(() => {
        if (!alive) {
          return null
        }
        // a real image behind this key upgrades it away from the schematic SVG
        const hit = resolveDiagramKey(diagram)
        setReal(hit)
        if (!hit) {
          loadSvg()
        }
        return null
      })
      .catch(() => {
        if (alive) {
          setReal(null)
          loadSvg()
        }
      })
    return () => {
      alive = false
    }
  }, [diagram, svgAttempt])

  // hot/dim regions inside the inlined SVG (no-ops on the real-image path)
  useEffect(() => {
    const root = host.current
    if (!root) return
    const regions = Array.from(root.querySelectorAll<SVGElement>("[data-struct]"))
    for (const r of regions) {
      const id = r.getAttribute("data-struct") ?? ""
      const isHot = hotId != null && id === hotId
      r.classList.toggle("is-hot", isHot)
      r.classList.toggle("is-dim", dimOthers && hotId != null && !isHot)
      r.style.zIndex = isHot ? "2" : "1"
    }
  }, [svg, hotId, dimOthers, theme])

  // Hot-link sourcing (IMG-HL) with the opt-in offline cache (PLATE-CACHE-01):
  // the REAL image path resolves through the student's downloaded copy when
  // cached, the Commons hotlink otherwise — nothing is stored in the repo,
  // and a dead remote surfaces the engine's own retry card (open-source link
  // + reload) instead of a local copy.
  const remoteRealSrc = real != null ? diagramFileUrl(real) : ""
  const cachedRealSrc = usePlateSrc(remoteRealSrc)

  // region clicks inside the inlined SVG (hotspot pins handle their own clicks)
  useEffect(() => {
    const root = host.current
    if (!root) return
    if (!onRegionClick) return
    const handler = (e: Event) => {
      const target = (e.target as SVGElement).closest("[data-struct]")
      if (target) onRegionClick(target.getAttribute("data-struct") ?? "")
    }
    root.addEventListener("click", handler)
    return () => root.removeEventListener("click", handler)
  }, [onRegionClick, svg])

  // real-image path — the DynamicImage engine (computed height, wheel/keyboard
  // zoom that grows the container, decode skeleton) with the same hotspot interactions
  if (real) {
    return (
      <div className={cn("al-diagram-host", className)}>
        <DynamicImage
          src={remoteRealSrc.length > 0 ? cachedRealSrc : remoteRealSrc}
          alt={real.title}
          kind="diagram"
          minHeight={320}
          priority
          aspectHint={real.width > 0 && real.height > 0 ? real.width / real.height : undefined}
          overlay={
            real.hotspots && real.hotspots.length > 0 ? (
              <HotspotOverlay hotspots={real.hotspots} activeSid={hotId} onHotspotClick={onRegionClick} />
            ) : null
          }
        />
      </div>
    )
  }

  // a failed SVG fetch surfaces an explicit error card with a Retry button
  // instead of an empty host with an unexplained toolbar (IMG-03)
  if (svgFailed && !svg) {
    return (
      <div
        className={cn("al-diagram-host grid min-h-[220px] place-items-center rounded-xl p-4 text-center", className)}
        role="alert"
      >
        <div className="grid place-items-center gap-2">
          <AlertTriangle className="size-6 text-danger" aria-hidden />
          <span className="text-xs font-bold text-ink">{t("common.error")}</span>
          {/* the missing schematic's own asset URL — visible and openable
              externally so the failure is never a dead end */}
          <code
            className="max-w-full truncate rounded-lg border border-line bg-surface-2/60 px-2 py-1 font-mono text-[0.625rem] text-ink-faint"
            title={asset(`assets/diagrams/${diagram}.svg`)}
          >
            {asset(`assets/diagrams/${diagram}.svg`)}
          </code>
          <a
            href={asset(`assets/diagrams/${diagram}.svg`)}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[0.6875rem] font-bold text-primary transition-colors hover:border-primary"
          >
            <ExternalLink className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{t("diagram.openSource")}</span>
          </a>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => {
              // Bump the attempt counter so the effect re-fetches the SVG (IMG-03).
              setSvgAttempt((n) => n + 1)
            }}
          >
            <RotateCcw className="size-3.5" aria-hidden />
            {t("diagram.reloadImage")}
          </Button>
        </div>
      </div>
    )
  }

  // The fetched-SVG branch — dangerouslySetInnerHTML may NEVER coexist with
  // children (React throws "Can only set one of children or
  // dangerouslySetInnerHTML" even for a falsy conditional child), so the
  // shimmer branch below renders through a separate return path.
  if (svg) {
    return (
      <div
        ref={host}
        className={cn("al-diagram-host relative", className)}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    )
  }

  return (
    <div
      ref={host}
      className={cn("al-diagram-host relative min-h-[220px]", className)}
    >
      {/* the fetch shimmer (IMG-18) — fills the frame while the manifest
          resolves or the SVG downloads, so the border never sits empty */}
      {svgFetching && (
        <div className="absolute inset-0 grid place-items-center" role="status" aria-live="polite">
          <SkeletonBlock className="absolute inset-0 rounded-xl" />
          <span className="relative z-10 flex items-center gap-2 text-xs font-semibold text-ink-soft">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {t("common.loading")}
          </span>
        </div>
      )}
    </div>
  )
}

/** Hotspot pin overlay for the DynamicImage real path — pins stay a constant
 *  on-screen size (no zoom counter-scaling needed: the container grows with zoom). */
function HotspotOverlay({
  hotspots,
  activeSid,
  onHotspotClick,
}: {
  hotspots: DiagramHotspot[]
  /** the structure id to highlight. */
  activeSid?: string | null
  /** called with the hotspot's structure id when a pin is clicked. */
  onHotspotClick?: (sid: string) => void
}) {
  return (
    <>
      {hotspots.map((h, idx) => (
        <span
          key={`${h.sid ?? h.label}-${idx}`}
          className="absolute block"
          style={{ left: `${h.x}%`, top: `${h.y}%`, transform: "translate(-50%, -50%)" }}
        >
          <button
            type="button"
            className={cn("al-hotspot", h.sid != null && h.sid === activeSid && "is-active")}
            aria-label={h.label}
            onClick={() => {
              if (h.sid) {
                onHotspotClick?.(h.sid)
              }
            }}
          >
            <span className="al-hotspot-tip">{h.label}</span>
          </button>
        </span>
      ))}
    </>
  )
}
