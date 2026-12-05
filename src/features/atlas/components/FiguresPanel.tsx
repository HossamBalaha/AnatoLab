import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { BookText, ImageOff, RotateCcw } from "lucide-react"
import { Tip } from "@/components/ui/tooltip"
import { FigureViewer, type FigureMeta } from "@/components/common/FigureViewer"
import { RealDiagramPane } from "@/components/common/RealDiagramViewer"
import { SkeletonCard, useLoadGate } from "@/components/common/skeleton/SkeletonLoader"
import { StaggerChildren } from "@/components/common/Transitions"
import { LoadingKeys, useLoadingStore } from "@/stores/LoadingStore"
import { loadFigures } from "@/content/loader"
import type { RealDiagram } from "@/lib/diagrams"
import { diagramsForSystem, loadDiagramManifest } from "@/lib/diagrams"
import { ageAllowsSensitive, useAgeGateStore } from "@/stores/ageGate"
import { SYSTEMS } from "@/lib/utils"

/**
 * FiguresPanel — the "Real Figures" tab of the atlas. In a system atlas it
 * shows every real, openly-licensed resource for the current system in two
 * card sections — the classic photographic plates (figures.json) and the
 * real medical illustrations from the diagram manifest — each individually
 * credited. In whole-body mode (system="all") it becomes the all-systems
 * gallery: every figure grouped by system with section headers, so the tab
 * carries real content even before any system is picked.
 */
export function FiguresPanel({ system }: { system: string }) {
  const { t } = useTranslation()
  // whole-body mode — the all-systems gallery instead of one system's cards.
  const allSystems = system === "all"
  // the confirmed age — below the content threshold the age-sensitive
  // plates (the reproductive system photographs) never enter the gallery
  const adultAge = ageAllowsSensitive(useAgeGateStore((s) => s.age))
  const [figures, setFigures] = useState<FigureMeta[] | null>(null)
  const [diagrams, setDiagrams] = useState<RealDiagram[] | null>(null)
  // The global loading gate for the figures manifest (drives the retry alert).
  const gate = useLoadGate(LoadingKeys.figures())

  useEffect(() => {
    let alive = true
    // Register the manifest fetch on the global loading board (5 s watchdog).
    useLoadingStore.getState().begin(LoadingKeys.figures(), { timeoutMs: 5000 })
    // ONE shared cached loader for data/figures.json (DATA-08) — the atlas
    // page and this pane share the same fetch; null means the manifest
    // could not be fetched (the cache clears so a retry re-fetches).
    loadFigures().then((list) => {
      if (!alive) return
      if (list == null) {
        // A failed fetch surfaces on the board so the retry alert renders.
        useLoadingStore.getState().fail(LoadingKeys.figures(), "manifest")
        // The gallery still shows (empty) instead of staying blocked on skeletons.
        setFigures([])
        return
      }
      setFigures(list)
      useLoadingStore.getState().succeed(LoadingKeys.figures())
    })
    return () => {
      alive = false
    }
    // The attempt counter bumps on retry — the effect re-runs and re-fetches.
  }, [gate.attempt])

  useEffect(() => {
    // The whole-body gallery shows the photographic plates only — no
    // per-system diagram sections to resolve.
    if (allSystems) {
      setDiagrams([])
      return
    }
    let alive = true
    setDiagrams(null)
    loadDiagramManifest()
      .then(() => {
        if (alive) setDiagrams(diagramsForSystem(system))
      })
      .catch(() => {
        if (alive) setDiagrams([])
      })
    return () => {
      alive = false
    }
  }, [system, allSystems])

  const mine = useMemo(
    () =>
      (figures ?? [])
        // the age-sensitive figure plates (the reproductive system's photo
        // plates) leave the gallery under a non-adult confirmed age
        .filter((f) => (allSystems ? true : f.systems?.includes(system)))
        .filter((f) => adultAge || !f.systems?.includes("reproductive")),
    [figures, system, allSystems, adultAge],
  )

  // Whole-body grouping: every figure bucketed per system in the canonical
  // SYSTEMS order (unknown tags trail alphabetically) — one section header
  // per group so the gallery reads like a book of plates.
  const groups = useMemo(() => {
    if (!allSystems) return null
    const bySystem = new Map<string, FigureMeta[]>()
    for (const f of mine) {
      for (const s of f.systems ?? []) {
        const arr = bySystem.get(s) ?? []
        arr.push(f)
        bySystem.set(s, arr)
      }
    }
    const ordered: string[] = SYSTEMS.filter((s) => bySystem.has(s))
    const extra = Array.from(bySystem.keys())
      .filter((s) => !ordered.includes(s))
      .sort()
    return [...ordered, ...extra].map((s) => [s, bySystem.get(s)!] as const)
  }, [mine, allSystems])

  if (!figures || !diagrams) {
    // Two skeleton card grids match the two real sections exactly, so the
    // loaded cards cross-fade in without any layout shift.
    return (
      <div className="min-w-0" aria-busy="true">
        <p className="pb-3 text-sm text-ink-soft">{t("figures.subtitle")}</p>
        <h3 className="pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">{t("figures.title")}</h3>
        <div className="row row-cols-1 row-cols-md-2 g-4 mx-0">
          {Array.from({ length: 2 }).map((_, i) => (
            <div className="col" key={`fig-skel-${i}`}>
              <SkeletonCard rows={2} media mediaHeight={400} />
            </div>
          ))}
        </div>
        <h3 className="pb-2 pt-4 text-xs font-black uppercase tracking-wider text-ink-faint">{t("diagram.real")}</h3>
        <div className="row row-cols-1 row-cols-md-2 g-4 mx-0">
          {Array.from({ length: 2 }).map((_, i) => (
            <div className="col" key={`diag-skel-${i}`}>
              <SkeletonCard rows={2} media mediaHeight={420} />
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (mine.length === 0 && diagrams.length === 0) {
    return (
      <div className="grid min-h-[300px] place-items-center rounded-2xl border border-dashed border-line bg-surface/60 text-center">
        <div className="grid justify-center gap-2 p-6">
          <ImageOff className="mx-auto size-8 text-ink-faint" />
          <p className="text-sm font-semibold text-ink-soft">{t("figures.none")}</p>
        </div>
      </div>
    )
  }

  // per-section empty note (the panel-level empty state is handled above)
  const emptySection = (
    <div className="rounded-2xl border border-dashed border-line bg-surface/60 p-4 text-center text-sm text-ink-faint">
      {t("figures.none")}
    </div>
  )

  /** One photographic-plate card — shared by the system gallery and every
   *  whole-body group section. */
  const figureCard = (f: FigureMeta) => (
    <div className="col h-100" key={f.id}>
      <div className="card h-100">
        <div className="card-body">
          <FigureViewer figure={f} />
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <p className="mb-0 min-w-0 flex-1 text-sm text-ink-soft">
          {allSystems ? t("atlas.bodyFigures.hint") : t("figures.subtitle")}
        </p>
        {/* the printable plate pack (PLATE-PACK-01) — one system's plates as a
            print-ready, one-plate-per-page document with credits and source
            URLs on every plate */}
        <Tip label={t("atlas.plates.open")} hint={t("atlas.plates.openHint")}>
          <Link
            to={allSystems ? "/plates/all" : `/plates/${system}`}
            className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
            data-testid="plate-pack-link"
          >
            <BookText className="size-3.5" aria-hidden />
            {t("atlas.plates.open")}
          </Link>
        </Tip>
      </div>

      {/* a failed (or timed-out) figures manifest — retryable, above the sections */}
      {gate.phase === "error" && (
        <div className="al-skel-error d-flex flex-wrap align-items-center justify-content-between gap-2 rounded-2xl p-3" role="alert">
          <span className="small fw-bold">
            {t("common.error")} — {t("common.loadSlow")}
          </span>
          <button
            type="button"
            className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
            onClick={() => gate.retry()}
          >
            <RotateCcw className="size-3.5" aria-hidden />
            {t("common.retry")}
          </button>
        </div>
      )}

      {allSystems && groups != null ? (
        <>
          {/* the all-systems gallery — one section per system, header + cards */}
          <h3 className="pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">
            {t("atlas.bodyFigures.title")}
          </h3>
          {groups.map(([sys, figs]) => (
            <section key={sys} className="pb-2">
              <h4 className="pb-2 pt-3 text-xs font-black uppercase tracking-wider text-ink-faint">
                {sys.replace(/-/g, " ")} · {figs.length}
              </h4>
              <StaggerChildren staggerMs={70} className="row row-cols-1 row-cols-md-2 g-4 mx-0">
                {figs.map(figureCard)}
              </StaggerChildren>
            </section>
          ))}
        </>
      ) : (
        <>
          {/* photographic plates — the classic figures.json gallery */}
          <h3 className="pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">
            {t("figures.title")}
          </h3>
          {mine.length === 0 ? (
            emptySection
          ) : (
            <StaggerChildren staggerMs={70} className="row row-cols-1 row-cols-md-2 g-4 mx-0">
              {mine.map(figureCard)}
            </StaggerChildren>
          )}

          {/* medical illustrations — the real diagram manifest for this system */}
          <h3 className="pb-2 pt-4 text-xs font-black uppercase tracking-wider text-ink-faint">
            {t("diagram.real")}
          </h3>
          {diagrams.length === 0 ? (
            emptySection
          ) : (
            <StaggerChildren staggerMs={70} className="row row-cols-1 row-cols-md-2 g-4 mx-0">
              {diagrams.map((d) => (
                <div className="col h-100" key={d.id}>
                  <div className="card h-100">
                    <div className="card-body">
                      {/* gallery sizing — a taller fixed card height (520 px,
                          up from 420) so the illustration reads at a true
                          study-plate scale instead of a mid-size card crop */}
                      <RealDiagramPane diagram={d} size="gallery" maxHeightClass="h-[520px]" />
                    </div>
                  </div>
                </div>
              ))}
            </StaggerChildren>
          )}
        </>
      )}
    </div>
  )
}
