import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { Activity, ArrowUpRight, Eye, EyeOff, Layers, Loader2, RotateCw, ScanSearch, Tag, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FadeIn } from '@/components/common/Transitions'
import { DermatomeMap } from '@/features/atlas/components/DermatomeMap'
import { GuidedTour } from '@/features/atlas/components/GuidedTour'
import { StudyPath } from '@/features/atlas/components/StudyPath'
import { CircuitTrace } from '@/features/atlas/components/CircuitTrace'
import { CasePanel } from '@/features/atlas/components/CasePanel'
import { EmbryologyTimeline } from '@/features/atlas/components/EmbryologyTimeline'
import { KinesiologyPanel } from '@/features/atlas/components/KinesiologyPanel'
import { CaseEditor } from '@/features/atlas/components/CaseEditor'
import { InfoPanel } from '@/features/atlas/components/InfoPanel'
import { AtlasSelectionCard } from '@/features/atlas/components/AtlasSelectionCard'
import { STUDY_TOOL_ICONS, isStudyTool, type StudyTool } from '@/features/atlas/components/StudyTools'
import { CASES } from '@/features/atlas/cases'
import { loadAuthoredCases } from '@/features/atlas/authoredCases'
import { circuitsAvailableIn } from '@/features/atlas/circuits'
import { Viewer3D } from '@/components/common/Viewer3D'
import { loadAnatomyOnly } from '@/content/loader'
import { buildHero } from '@/three/registry'
import { dropAgeSensitiveSids } from '@/three/sensitiveFilter'
import { ageAllowsSensitive, systemAllowedByAge, useAgeGateStore } from '@/stores/ageGate'
import { LAYER_NAMES, useSurfaceScope, useViewerStore } from '@/stores/viewer'
import { asset, SYSTEMS, type SystemId } from '@/lib/utils'
import { systemLabel } from '@/lib/systemLabel'
import type { SceneManager } from '@/three/scene/SceneManager'
import type { Structure } from '@/types/content'

/** The shape of public/data/stats.json as the overview reads it. */
interface BodyStats {
  structures: number
  systems: number
  figures: number
  diagrams: number
  flashcards: number
  questions: number
}

/** Quick-stat fields shown on the overview's live stat tiles. */
const BODY_STAT_FIELDS: (keyof BodyStats)[] = [
  'structures', 'systems', 'figures', 'diagrams', 'flashcards', 'questions',
]

/** Each stat tile deep-links into the surface that owns the number — a
 *  one-click jump from the library-in-numbers row into the study surface. */
const STAT_ROUTES: Record<keyof BodyStats, { to: string; tab?: string }> = {
  structures: { to: '/atlas/body' },
  systems: { to: '/atlas/body' },
  figures: { to: '/atlas/body', tab: 'figures' },
  diagrams: { to: '/physiology' },
  flashcards: { to: '/quiz' },
  questions: { to: '/quiz' },
}

/** One compact view-control button for the mini 3D body's floating rail —
 *  the same shared store the atlas toolbar drives, so a flip here peels
 *  through every 3D surface and the chips always agree. */
function ViewCtlBtn({
  active, label, onClick, children,
}: {
  active: boolean
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={cn(
        'grid size-8 place-items-center rounded-lg border backdrop-blur-sm transition-colors',
        active
          ? 'border-primary/50 bg-primary-soft text-primary'
          : 'border-line bg-surface/85 text-ink-faint hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}

/**
 * OverviewPage — the whole-body study tab: the study-tools home AND the
 * whole-body reading in one place (STUDY-TAB).
 *
 * The interactive study surfaces that used to squeeze into a floating
 * companion column beside the atlas canvas now live HERE, each running
 * beside the page's OWN small live 3D body — the same real-mesh hero the
 * home page carries:
 *
 *  - the live 3D body (drag to orbit, click any organ — a tool's focus
 *    flies the camera onto the structure, exactly like the atlas),
 *  - the study tools: the guided tour, the SR study path, the circuit
 *    tracer, the dermatome chart (a modal — it needs no canvas), the
 *    clinical case walk, the embryology timeline, the kinesiology lab,
 *    the instructor case-authoring desk and the structure reading card,
 *  - the five-layer depth ladder (the same ladder the 3D model peels),
 *  - the live content stats (fetched from data/stats.json),
 *  - quick jumps into every system's atlas.
 *
 * One ?study= URL param names the open tool (deep-linkable, shareable,
 * back/forward-safe); ?case= seeds a case and ?read= seeds the reading
 * card from an atlas/bookmark deep link.
 */

/** One study-tool card — label + hint from the SAME keys the atlas read,
 *  so a tool wears one name everywhere it appears. */
function StudyToolCard({
  id,
  label,
  hint,
  active,
  onPick,
}: {
  id: StudyTool
  label: string
  hint: string
  active: boolean
  onPick: (id: StudyTool) => void
}) {
  const Icon = STUDY_TOOL_ICONS[id]
  return (
    <button
      type="button"
      onClick={() => onPick(id)}
      data-testid={`overview-tool-${id}`}
      aria-pressed={active}
      className="group grid-flow-col items-start gap-3 rounded-2xl border border-line bg-surface p-3.5 text-start shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-card sm:p-4"
    >
      <span className="mb-2 grid size-10 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary" aria-hidden>
        <Icon className="size-5" />
      </span>
      <span className="grid min-w-0 flex-1 content-start gap-1">
        <span className="text-sm font-black leading-snug text-ink">{label}</span>
        <span className="text-xs leading-relaxed text-ink-soft">{hint}</span>
      </span>
      <ArrowUpRight className="mt-1 size-4 shrink-0 text-ink-faint transition-colors group-hover:text-primary" aria-hidden />
    </button>
  )
}

export function OverviewPage() {
  const { t } = useTranslation()
  // the page's 3D surface — its picks record against its OWN selection
  // history, never bleeding into the atlas or the home hero
  useSurfaceScope('overview')
  const v = useViewerStore()
  // live content counters — one best-effort cached fetch; tiles hide offline
  const [stats, setStats] = useState<BodyStats | null>(null)
  // the dermatome chart modal — the one study surface that needs no canvas
  const [dermaOpen, setDermaOpen] = useState(false)
  // the SceneManager ref — the tools' focus/pulse calls ride it
  const mgr = useRef<SceneManager | null>(null)

  // ——— the study tool's URL contract —————————————————————————
  // ONE ?study= param names the open tool; ?case= seeds the case walk and
  // ?read= seeds the reading card (the atlas and the bookmarks deep-link
  // here with it). Everything survives reloads and the back button.
  const [searchParams, setSearchParams] = useSearchParams()
  const studyParam = searchParams.get('study')
  const caseParam = searchParams.get('case')
  const readParam = searchParams.get('read')
  const study: StudyTool | null = isStudyTool(studyParam) ? studyParam : null
  // the dermatome chart opens as a MODAL — its card param says "dermatome"
  // only while the modal is open, so picking it never leaves the cards
  const [caseId, setCaseId] = useState<string | null>(null)
  const [circuitId, setCircuitId] = useState<string | null>(null)

  /** open a study tool — ONE ?study= param in the URL (shareable,
   *  back-button-safe); a case/tool switch keeps every other param. */
  const openTool = useCallback(
    (tool: StudyTool) => {
      if (tool === 'dermatome') {
        setDermaOpen(true)
        return
      }
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('study', tool)
          // a running case only rides along while the case tool is open
          if (tool !== 'case') next.delete('case')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  /** close the open tool — back to the cards (the read card's selection
   *  stays: the 3D body keeps its pick either way). */
  const closeTool = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('study')
        next.delete('case')
        return next
      },
      { replace: true },
    )
  }, [setSearchParams])

  // ——— the age-gated content sweep ————————————————————————————
  // the same ANATOMY-ONLY sweep the atlas body mode runs: every system the
  // confirmed age allows loads its structure list (the tools' pool).
  const confirmedAge = useAgeGateStore((s) => s.age)
  const allowedSystems = useMemo(
    () => SYSTEMS.filter((s) => systemAllowedByAge(s, confirmedAge)),
    [confirmedAge],
  )
  const [entries, setEntries] = useState<{ structure: Structure; system: SystemId }[] | null>(null)
  useEffect(() => {
    let alive = true
    setEntries(null)
    Promise.all(allowedSystems.map((s) => loadAnatomyOnly(s).catch(() => null))).then((files) => {
      if (!alive) return
      const list: { structure: Structure; system: SystemId }[] = []
      for (const anatomy of files) {
        if (!anatomy) continue
        for (const structure of anatomy.structures) {
          list.push({ structure, system: anatomy.system as SystemId })
        }
      }
      setEntries(list)
    })
    return () => {
      alive = false
    }
  }, [allowedSystems])

  // ——— the tool pools ————————————————————————————————————————
  const structures = useMemo(() => entries?.map((e) => e.structure) ?? [], [entries])
  const availableCircuits = useMemo(() => circuitsAvailableIn(structures), [structures])
  const availableCases = useMemo(() => {
    const ids = new Set(structures.map((s) => s.id))
    const circuitIds = new Set(availableCircuits.map((c) => c.id))
    // AUTH-CASE-01: the instructor's locally authored bundles ride the same
    // availability gate (localization + circuit must resolve)
    const deck = [...CASES, ...loadAuthoredCases()]
    return deck.filter((c) => ids.has(c.localizationSid) && circuitIds.has(c.circuitId))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structures, availableCircuits, study])

  // a deep link (?case=…) seeds the running case once its deck resolves
  useEffect(() => {
    if (study === 'case' && caseParam != null && caseId !== caseParam) {
      setCaseId(caseParam)
    }
    if (caseParam == null && caseId != null) {
      setCaseId(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study, caseParam])

  // the running case must stay resolvable — a stale link falls back to the chooser
  const activeCaseId =
    study === 'case' && caseId != null && availableCases.some((c) => c.id === caseId)
      ? caseId
      : 'pick'
  // the running circuit must stay resolvable — a stale link falls back to the chooser
  const activeCircuitId =
    study === 'circuit' && circuitId != null && availableCircuits.some((c) => c.id === circuitId)
      ? circuitId
      : 'pick'

  // a ?read=… deep link (an atlas reading card, a bookmark) seeds the
  // selection the moment the content pool resolves — the reading card and
  // the 3D body both light up on the same structure
  useEffect(() => {
    if (readParam == null || entries == null) return
    if (!entries.some((e) => e.structure.id === readParam)) return
    if (useViewerStore.getState().selected !== readParam) {
      useViewerStore.getState().select(readParam)
      window.setTimeout(() => mgr.current?.focusOn(readParam), 150)
    }
    // a read deep link opens the reading card when no other tool holds the page
    if (studyParam == null) openTool('read')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readParam, entries])

  // the live stats — one best-effort cached fetch
  useEffect(() => {
    let alive = true
    fetch(asset('data/stats.json'))
      .then((r) => (r.ok ? (r.json() as Promise<BodyStats>) : Promise.resolve(null)))
      .then((s) => {
        if (alive && s != null) setStats(s)
      })
      .catch(() => {
        /* offline — the stat tiles simply stay hidden */
      })
    return () => {
      alive = false
    }
  }, [])

  // ——— the small live 3D body ———————————————————————————————
  // the same hero build the home page carries (the procedural composite
  // upgraded to the real-mesh whole body), age-gated exactly like the
  // atlas body mode. The tools' focus/pulse calls ride the manager.
  const build = useMemo(() => {
    const adult = ageAllowsSensitive(confirmedAge)
    return () => (adult ? buildHero() : dropAgeSensitiveSids(buildHero()))
  }, [confirmedAge])

  const nameOf = useCallback(
    (sid: string) => entries?.find((e) => e.structure.id === sid)?.structure.name.en ?? sid.replace(/-/g, ' '),
    [entries],
  )

  /** the unified focus contract — every tool's onFocus lands here: select
   *  (highlight + callout label) + the camera flight onto the part. */
  const focusStructure = useCallback((sid: string) => {
    useViewerStore.getState().select(sid)
    mgr.current?.focusOn(sid)
  }, [])

  const selectedEntry = useMemo(
    () => (v.selected != null ? entries?.find((e) => e.structure.id === v.selected) ?? null : null),
    [entries, v.selected],
  )

  /** the study tools on offer — each card names a tool this page can run
   *  over the whole-body pool (label + hint from the shared atlas.study
   *  keys, so a tool wears one name everywhere). */
  const studyTools: { id: StudyTool; label: string; hint: string }[] = useMemo(() => {
    const list: { id: StudyTool; label: string; hint: string }[] = []
    if (entries != null) {
      list.push({ id: 'tour', label: t('atlas.study.tour.label'), hint: t('atlas.study.tour.hint') })
      if (structures.length > 0) {
        list.push({ id: 'path', label: t('atlas.study.path.label'), hint: t('atlas.study.path.hint') })
        list.push({ id: 'embryo', label: t('atlas.study.embryo.label'), hint: t('atlas.study.embryo.hint') })
      }
    }
    if (availableCircuits.length > 0) {
      list.push({ id: 'circuit', label: t('atlas.study.circuit.label'), hint: t('atlas.study.circuit.hint') })
    }
    list.push({ id: 'dermatome', label: t('atlas.study.dermatome.label'), hint: t('atlas.study.dermatome.hint') })
    if (availableCases.length > 0) {
      list.push({ id: 'case', label: t('atlas.study.case.label'), hint: t('atlas.study.case.hint') })
    }
    if (entries?.some((e) => e.system === 'muscular')) {
      list.push({ id: 'kinesio', label: t('atlas.study.kinesio.label'), hint: t('atlas.study.kinesio.hint') })
    }
    if (availableCircuits.length > 0) {
      list.push({ id: 'author', label: t('atlas.study.author.label'), hint: t('atlas.study.author.hint') })
    }
    list.push({ id: 'read', label: t('atlas.study.read.label'), hint: t('atlas.study.read.hint') })
    return list
  }, [t, entries, structures.length, availableCircuits.length, availableCases.length])

  // a stale or hand-written ?study= link names a tool this page does not
  // offer (or the retired atlas-only specimen card) — the honest answer is
  // the cards grid, not a half-broken tool. Only AFTER the pool resolves:
  // while the pool still loads, every pool-backed tool may still arrive.
  useEffect(() => {
    if (entries == null) return
    if (study != null && !studyTools.some((tool) => tool.id === study) && study !== 'dermatome') {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.delete('study')
          return next
        },
        { replace: true },
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study, studyTools, entries])

  /** the open tool's panel — header (icon + title + close) + the tool's
   *  own surface, scrolling inside the column. */
  const toolPanel = study != null && study !== 'dermatome' ? (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card" data-testid="overview-study-panel">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface-2/60 px-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
          {(() => {
            const Icon = STUDY_TOOL_ICONS[study]
            return <Icon className="size-4" aria-hidden />
          })()}
        </span>
        <p className="m-0 min-w-0 flex-1 truncate text-sm font-black tracking-tight text-ink">
          {t(`atlas.study.${study}.label`)}
        </p>
        <button
          type="button"
          onClick={closeTool}
          aria-label={t('common.close')}
          className="grid size-8 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div className="al-scroll-soft min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {/* the reading card — the selected structure's full reference card */}
        {study === 'read' ? (
          selectedEntry != null ? (
            <div className="al-atlas-reading p-3 sm:p-4">
              <InfoPanel key={selectedEntry.structure.id} structure={selectedEntry.structure} />
            </div>
          ) : (
            <div className="grid h-full place-items-center p-6">
              <p className="m-0 max-w-xs text-center text-sm leading-relaxed text-ink-soft">
                {t('overview.readPickFirst')}
              </p>
            </div>
          )
        ) : study === 'tour' && entries != null ? (
          <div className="al-atlas-reading p-3 sm:p-4">
            <GuidedTour
              system="body"
              structures={structures}
              onFocus={focusStructure}
              onExit={closeTool}
            />
          </div>
        ) : study === 'path' && structures.length > 0 ? (
          // the audited SR path over the whole-body pool (SR-PATH-01)
          <div className="al-atlas-reading p-3 sm:p-4">
            <StudyPath structures={structures} onFocus={focusStructure} onExit={closeTool} />
          </div>
        ) : study === 'circuit' && availableCircuits.length > 0 ? (
          <div className="al-atlas-reading p-3 sm:p-4">
            <CircuitTrace
              circuits={availableCircuits}
              activeId={activeCircuitId}
              onPick={(id) => setCircuitId(id)}
              structures={structures}
              onFocus={(sid) => {
                focusStructure(sid)
                // the travelling bolus — the stop's vessel pulses as the
                // flow arrives (reduce-motion degrades to a flash)
                mgr.current?.pulse(sid)
              }}
              onExit={closeTool}
            />
          </div>
        ) : study === 'case' && availableCases.length > 0 ? (
          // "walk the patient": presentation → localize on the live 3D
          // body → trace the circuit → the graded diagnosis — the canvas
          // sits BESIDE this panel, so the canvas/reading choreography is
          // a no-op on this page
          <div className="al-atlas-reading p-3 sm:p-4">
            <CasePanel
              cases={availableCases}
              activeId={activeCaseId}
              onPick={(id) => setCaseId(id)}
              structures={structures}
              circuits={availableCircuits}
              selectedSid={v.selected}
              onFocus={(sid) => {
                focusStructure(sid)
                mgr.current?.pulse(sid)
              }}
              onNeedsCanvas={() => { /* the live body is always on stage */ }}
              onNeedsReading={() => { /* the panel is always the reading side */ }}
              onExit={closeTool}
            />
          </div>
        ) : study === 'embryo' && structures.length > 0 ? (
          // the week-by-week body plan (EMBRYO-01)
          <div className="al-atlas-reading p-3 sm:p-4">
            <EmbryologyTimeline
              structures={structures}
              onFocus={focusStructure}
              onPulse={(sid) => mgr.current?.pulse(sid)}
              onExit={closeTool}
            />
          </div>
        ) : study === 'kinesio' && structures.length > 0 ? (
          // the kinesiology lab — the movement presets over the whole-body
          // muscle pool, with the live origin/insertion readout
          <div className="al-atlas-reading p-3 sm:p-4">
            <KinesiologyPanel
              structures={structures}
              onFocus={(sid) => {
                focusStructure(sid)
                // the contraction — the mover's working pulse
                mgr.current?.pulse(sid)
              }}
              onExit={closeTool}
            />
          </div>
        ) : study === 'author' ? (
          // the authored-case desk (AUTH-CASE-01)
          <div className="al-atlas-reading p-3 sm:p-4">
            <CaseEditor
              circuits={availableCircuits.map((c) => ({ id: c.id, title: c.title }))}
              structureIds={structures.map((s) => s.id)}
              onSaved={closeTool}
              onExit={closeTool}
            />
          </div>
        ) : (
          // the tool's pool is still streaming in (or it went away mid-run)
          // — a small honest loading state, never a half-broken surface
          <div className="grid h-full place-items-center gap-2 p-6" role="status" aria-live="polite">
            <Loader2 className="size-5 animate-spin text-ink-faint" aria-hidden />
            <p className="m-0 text-sm text-ink-soft">{t('common.loading')}</p>
          </div>
        )}
      </div>
    </div>
  ) : null

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* ——— hero ——— */}
      <FadeIn className="grid gap-2">
        <h1 className="flex flex-wrap items-center gap-3 text-3xl font-black tracking-tight">
          <span className="grid size-11 place-items-center rounded-2xl bg-primary-soft text-primary" aria-hidden>
            <Layers className="size-6" />
          </span>
          {t('atlas.bodyOverview.title')}
        </h1>
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-ink-soft sm:text-base">
          {t('atlas.bodyOverview.intro')}
        </p>
      </FadeIn>

      {/* ——— the study-tools region — the live 3D body + the tools ——— */}
      <div className="grid gap-3 pt-8">
        <h2 className="text-xs font-black uppercase tracking-wider text-ink-faint">
          {t('overview.studyTitle')}
        </h2>
        <p className="m-0 text-xs text-ink-faint">{t('overview.studyHint')}</p>
        <div className="grid items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,33rem)]">
          {/* the small live 3D body — the same real-mesh hero the home
              page carries: orbit it, zoom it, click any organ; every
              tool's focus flies the camera onto its structure here */}
          <div className="relative min-h-[300px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card sm:min-h-[380px]">
            <Viewer3D
              build={build}
              nameOf={nameOf}
              onPick={(sid) => {
                if (sid) useViewerStore.getState().select(sid)
              }}
              onReady={(m) => {
                mgr.current = m
              }}
              className="h-full w-full"
              realBody
            />
            {/* the corner captions — provenance top-left, gesture hint bottom-left */}
            <span className="pointer-events-none absolute left-3 top-3 rounded-full border border-line bg-surface/85 px-3 py-1 text-[0.625rem] font-black uppercase tracking-wider text-ink-soft backdrop-blur-sm">
              {t('overview.liveTitle')} · BodyParts3D · CC-BY
            </span>
            {/* the floating view-control rail — the same shared store the
                atlas toolbar drives (labels / X-ray / auto-rotate / living
                atlas): flipping one here updates this body the same moment
                and the atlas chips agree (the bidirectional contracts) */}
            <div
              role="group"
              aria-label={t('overview.viewControls')}
              className="absolute right-3 top-3 flex flex-col gap-1.5"
            >
              <ViewCtlBtn
                active={v.showLabels}
                label={t('atlas.labels')}
                onClick={() => v.setShowLabels(!v.showLabels)}
              >
                <Tag className="size-4" aria-hidden />
              </ViewCtlBtn>
              <ViewCtlBtn active={v.xray} label={t('atlas.xray')} onClick={() => v.setXray(!v.xray)}>
                <ScanSearch className="size-4" aria-hidden />
              </ViewCtlBtn>
              <ViewCtlBtn
                active={v.autoRotate}
                label={t('atlas.rotate')}
                onClick={() => v.setAutoRotate(!v.autoRotate)}
              >
                <RotateCw className="size-4" aria-hidden />
              </ViewCtlBtn>
              <ViewCtlBtn
                active={v.living}
                label={t('atlas.living')}
                onClick={() => v.setLiving(!v.living)}
              >
                <Activity className="size-4" aria-hidden />
              </ViewCtlBtn>
            </div>
            <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-ink/80 px-3.5 py-1.5 text-xs font-bold text-bg backdrop-blur-sm">
              {t('overview.liveHint')}
            </span>
            {/* the floating selection card — the SAME compact presentation
                the atlas canvas carries; the read action opens the reading
                card right here in the tool panel */}
            {selectedEntry != null && study !== 'read' && (
              <AtlasSelectionCard
                structure={selectedEntry.structure}
                system={selectedEntry.system}
                onClear={() => useViewerStore.getState().select(null)}
                onOpenDetails={() => openTool('read')}
              />
            )}
          </div>
          {/* the tool side — the cards grid (nothing open) or the open
              tool's own panel; the panel keeps the viewer's height on lg
              so the two read as one study stage */}
          {toolPanel ?? (
            <div className="grid content-start gap-2.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2" role="list">
              {studyTools.map((tool) => (
                <div key={tool.id} role="listitem" className="grid">
                  <StudyToolCard
                    id={tool.id}
                    label={tool.label}
                    hint={tool.hint}
                    active={study === tool.id}
                    onPick={openTool}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ——— the five-layer depth ladder — live: every card toggles its
          whole depth class off/on on the 3D body, the same shared layer
          set the atlas chips drive (the bidirectional layer contract) ——— */}
      <div className="grid gap-3 pt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-black uppercase tracking-wider text-ink-faint">
            {t('atlas.bodyOverview.layersTitle')}
          </h2>
          {v.hiddenLayers.length > 0 && (
            <button
              type="button"
              onClick={() => v.clearHiddenLayers()}
              className="btn btn-soft btn-sm"
            >
              <Eye className="size-3.5" aria-hidden />
              {t('atlas.layers.showAll')}
            </button>
          )}
        </div>
        <p className="m-0 text-xs text-ink-faint">{t('overview.ladderHint')}</p>
        <FadeIn className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3" role="list">
          {LAYER_NAMES.map((layer, i) => {
            const hidden = v.hiddenLayers.includes(i)
            return (
              <div
                key={layer}
                role="listitem"
                className={cn(
                  'grid content-start gap-1 rounded-2xl border bg-surface p-4 shadow-sm transition-all',
                  hidden ? 'border-line/60 opacity-55' : 'border-line',
                )}
              >
                <p className="m-0 flex items-center gap-2 text-sm font-black text-ink">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-[0.6875rem] font-black text-primary">
                    {i + 1}
                  </span>
                  {t(`atlas.bodyOverview.layers.${layer}.label`)}
                  <button
                    type="button"
                    data-testid={`overview-layer-${layer}`}
                    onClick={() => v.toggleLayer(i)}
                    aria-pressed={!hidden}
                    aria-label={t(`atlas.layers.${i}.label`)}
                    className={cn(
                      'ms-auto grid size-7 shrink-0 place-items-center rounded-lg border transition-colors',
                      hidden
                        ? 'border-line bg-surface-2/70 text-ink-faint'
                        : 'border-primary/40 bg-primary-soft text-primary hover:border-primary',
                    )}
                  >
                    {hidden ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
                  </button>
                </p>
                <p className="m-0 text-xs leading-relaxed text-ink-soft">
                  {t(`atlas.bodyOverview.layers.${layer}.desc`)}
                </p>
              </div>
            )
          })}
        </FadeIn>
      </div>

      {/* ——— the live stat tiles — fetched from data/stats.json, each
          deep-linking into the surface that owns the number ——— */}
      {stats != null && (
        <div className="grid gap-3 pt-8">
          <h2 className="text-xs font-black uppercase tracking-wider text-ink-faint">
            {t('atlas.bodyOverview.statsTitle')}
          </h2>
          <FadeIn className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {BODY_STAT_FIELDS.map((k) => (
              <Link
                key={k}
                to={STAT_ROUTES[k].tab ? `${STAT_ROUTES[k].to}?tab=${STAT_ROUTES[k].tab}` : STAT_ROUTES[k].to}
                className="rounded-2xl border border-line bg-surface p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-card"
              >
                <p className="m-0 text-[0.6875rem] font-bold text-ink-faint">{t(`atlas.bodyOverview.stats.${k}`)}</p>
                <p className="m-0 pt-1 text-2xl font-black tabular-nums text-primary">
                  {stats[k] ? stats[k].toLocaleString() : '—'}
                </p>
              </Link>
            ))}
          </FadeIn>
        </div>
      )}

      {/* ——— quick jumps — one-click system atlases ——— */}
      <div className="grid gap-3 pb-4 pt-8">
        <h2 className="text-xs font-black uppercase tracking-wider text-ink-faint">
          {t('atlas.bodyOverview.jumpTitle')}
        </h2>
        <p className="m-0 text-xs text-ink-faint">{t('atlas.bodyOverview.jumpHint')}</p>
        <FadeIn className="flex flex-wrap gap-2">
          {SYSTEMS.map((s: SystemId) => (
            <Link
              key={s}
              to={`/atlas/${s}`}
              className="btn btn-soft btn-sm capitalize transition-all hover:-translate-y-0.5"
            >
              {systemLabel(s)}
            </Link>
          ))}
        </FadeIn>
      </div>

      {/* ——— the dermatome chart modal — the standalone 2D study surface ——— */}
      <Dialog open={dermaOpen} onOpenChange={setDermaOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t('atlas.dermatomeTitle')}</DialogTitle>
          </DialogHeader>
          <div className="px-1 pb-1">
            <DermatomeMap />
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
