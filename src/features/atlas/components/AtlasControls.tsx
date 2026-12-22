import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Link } from 'react-router-dom'
import { Activity, ArrowRight, Baby, Bandage, Biohazard, Brain, Eye, EyeOff, GitBranch, Hand, Landmark, Layers3, MousePointerClick, RotateCw, ScanLine, ScanSearch, Droplets, Gauge, Highlighter, PersonStanding, Ruler, Scale, Tag, Users, Waypoints, X } from 'lucide-react'
import { GenIcon } from '@/components/common/SvgIcon'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ViewerNavPad } from '@/components/common/ViewerNavPad'
import { LAYER_NAMES, useViewerStore } from '@/stores/viewer'
import { useSectionAnnotationStore, type SectionAnnotation } from '@/stores/sectionAnnotations'
import { useNotebookStore } from '@/stores/notebook'
import { useThemeStore, type BodyModel, type RenderQuality } from '@/stores/theme'
import { ageAllowsSensitive, useAgeGateStore } from '@/stores/ageGate'
import { ModelSourceSwitcher } from '@/features/atlas/components/ModelSourceSwitcher'
import { getHotColor, setHotColor } from '@/three/materials'
import { CUSTOM_LABEL_CAP, LABEL_COLOR_SWATCHES, useCustomLabelStore } from '@/stores/customLabels'
import { FASCIAL_PLANES } from '@/three/extensions/fascialPlanes'
import { VARIATIONS } from '@/three/extensions/variations'
import { SYSTEM_DRAINAGE } from '@/three/extensions/lymphMapping'
import { GetLandmarkInfo, getLandmarkBusSnapshot, selectExtensionLandmark, subscribeLandmarkBus } from '@/three/extensions/palpableLandmarks'
import { GetAsymmetryInfo } from '@/three/extensions/naturalAsymmetry'
import { TRAUMA_LIBRARY, TRAUMA_PHASE_KEYS, TraumaPhaseOf } from '@/three/extensions/traumaOverlays'
import { GetFetalFlowInfo } from '@/three/extensions/fetalShunts'
import { getExtensionBusSnapshot, selectExtensionPlane, subscribeExtensionBus } from '@/three/extensions/atlasExtensions'
import { ErrataReport } from '@/features/atlas/components/ErrataReport'
import { FascialPlaneExplorer } from '@/features/atlas/components/FascialPlaneExplorer'
import type { SystemId } from '@/lib/utils'
import type { SceneManager } from '@/three/scene/SceneManager'
import { cn } from '@/lib/utils'

/**
 * AtlasControls — the viewer toolbar beneath the 3D canvas: layer visibility
 * + depth, camera navigation pad, isolation, cross-section, auto-rotate,
 * labels, screenshot, reset. Every control has a tooltip or labelled
 * popover.
 *
 * Spacing system: every control lives in an equal-height chip cell (`al-ctl`)
 * — icon + fixed-width caption + control on ONE line, 44px tall — and the
 * strip carries a single 8px rhythm (`gap-2`), so the wrapped rows stay
 * aligned instead of mixing two-line sliders with 32px icon rows at uneven
 * 16/12/8/6px gaps.
 */

/** One toolbar cell: the shared chip frame every control sits inside. */
function CtlCell({
  children,
  className,
  ...rest
}: {
  children: React.ReactNode
  className?: string
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('al-ctl', className)} {...rest}>
      {children}
    </div>
  )
}

/** The fixed caption column inside a cell — one width for every cell keeps
 *  wrapped rows vertically aligned. `auto` opts a cell out of the fixed
 *  column: captions that carry live values or long labels ("Transparency
 *  100%") size to their content instead of truncating. */
function CtlCaption({ children, auto = false }: { children: React.ReactNode; auto?: boolean }) {
  return <span className={cn('al-ctl-caption', auto && 'al-ctl-caption-auto')}>{children}</span>
}

/** PathologyCell — PATHOLOGY-01: the disease-state picker chip. One popover,
 *  three states (healthy · atheroma · hypertrophy) staged straight onto the
 *  shared viewer store — SceneManager grows the plaques / holds the
 *  ventricle on every live surface and re-arms them on scene swaps. With a
 *  disease state active, the PATHOLOGY-02 stage slider rides the same
 *  popover: the severity matures the SAME seeded lesions / widens the SAME
 *  ventricular hold deterministically. */
function PathologyCell() {
  const { t } = useTranslation()
  const pathology = useViewerStore((s) => s.pathology)
  const pathologyStage = useViewerStore((s) => s.pathologyStage)
  const setPathology = useViewerStore((s) => s.setPathology)
  const [open, setOpen] = useState(false)
  const states = ['none', 'atheroma', 'hypertrophy'] as const
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild type={undefined}>
            <CtlCell data-testid="pathology-cell" role="button" tabIndex={0}>
              <Biohazard className={cn('size-4 shrink-0', pathology !== 'none' ? 'text-accent' : 'text-primary')} aria-hidden />
              <CtlCaption auto>{t(`atlas.pathologyStates.${pathology}`)}</CtlCaption>
            </CtlCell>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-bold">{t('atlas.pathology')}</p>
          <p className="text-[0.6875rem] opacity-80">{t('atlas.pathologyHint')}</p>
        </TooltipContent>
      </Tooltip>
      <PopoverContent className="w-64 p-2" align="start">
        <p className="px-1 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
          {t('atlas.pathology')}
        </p>
        {states.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setPathology(s)
              setOpen(false)
            }}
            aria-pressed={pathology === s}
            className={cn(
              'grid w-full gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors',
              pathology === s ? 'bg-primary-soft' : 'hover:bg-bg-soft',
            )}
          >
            <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <span
                aria-hidden
                className={cn(
                  'size-2.5 rounded-full border',
                  s === 'none' && 'border-primary bg-primary/40',
                  s === 'atheroma' && 'border-amber bg-amber',
                  s === 'hypertrophy' && 'border-accent bg-accent',
                )}
              />
              {t(`atlas.pathologyStates.${s}`)}
            </span>
            <span className="pl-6 text-[0.6875rem] leading-snug text-ink-faint">
              {t(`atlas.pathologyDesc.${s}`)}
            </span>
          </button>
        ))}
        {/* the severity slider — only while a disease state is staged; a
            drag keeps the popover open so the model matures live under it */}
        {pathology !== 'none' && (
          <div className="mt-1 grid gap-1 border-t border-line pt-2" data-testid="pathology-stage">
            <div className="flex items-center justify-between">
              <span className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('atlas.pathologyStageLabel')}
              </span>
              <span className="text-[0.625rem] font-black tabular-nums text-primary" dir="ltr">
                {Math.round(pathologyStage * 100)}%
              </span>
            </div>
            <Slider
              value={[Math.round(pathologyStage * 100)]}
              min={0}
              max={100}
              step={5}
              onValueChange={(n) => setPathology(pathology, (n[0] ?? 50) / 100)}
              aria-label={t('atlas.pathologyStageLabel')}
            />
            <p className="m-0 px-1 text-[0.625rem] leading-snug text-ink-faint">
              {t('atlas.pathologyStageHint')}
            </p>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** The curated highlight swatches — the classic study yellow plus the
 *  app-palette hues that stay readable on every theme. */
const HOT_SWATCHES = [
  '#ffff00', // classic study yellow
  '#e8604c', // brand coral
  '#0e8f86', // brand teal
  '#f97316', // vivid orange
  '#22c55e', // green
  '#a855f7', // violet
] as const

/** FascialPlanesCell — SURG-01: the fascial-plane explorer chip. The switch
 *  arms the translucent fascia sheets on the live model; the caption opens
 *  the plane picker — each entry lists its corridor note, and picking one
 *  brightens that plane and pulses the structures it encloses. The SELECTED
 *  plane row carries the corridor check (FascialPlaneExplorer): the live
 *  caliper measure between its boundary pair against the documented range. */
function FascialPlanesCell({ manager }: { manager: SceneManager | null }) {
  const { t } = useTranslation()
  const armed = useViewerStore((s) => s.fascialPlanes)
  const setArmed = useViewerStore((s) => s.setFascialPlanes)
  const [open, setOpen] = useState(false)
  // the shared plane selection — the mounted overlay reads the same bus
  const bus = useSyncExternalStore(subscribeExtensionBus, getExtensionBusSnapshot)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <CtlCell data-testid="fascial-cell">
          <Layers3 className={cn('size-4 shrink-0', armed ? 'text-accent' : 'text-primary')} aria-hidden />
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="al-ctl-caption al-ctl-caption-auto cursor-pointer rounded-none border-0 bg-transparent p-0 text-left underline decoration-dotted decoration-1 underline-offset-2"
                aria-haspopup="dialog"
                aria-expanded={open}
              >
                {t('atlas.fascialLabel')}
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-2" align="start">
              <p className="px-1 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('atlas.fascialPlanesTitle')}
              </p>
              {FASCIAL_PLANES.map((plane) => {
                const active = bus.plane === plane.id
                return (
                  <div key={plane.id} className="grid">
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        // picking a plane arms the overlay with it
                        if (!armed) setArmed(true)
                        selectExtensionPlane(active ? null : plane.id)
                      }}
                      className={cn(
                        'grid w-full gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors',
                        active ? 'bg-primary-soft' : 'hover:bg-bg-soft',
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
                        <span
                          aria-hidden
                          className={cn(
                            'size-2.5 rounded-full border',
                            active ? 'border-accent bg-accent' : 'border-line bg-surface-2',
                          )}
                        />
                        {t(`atlas.fascialPlanes.${plane.id}.name`)}
                        <span className="ml-auto pl-1 text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
                          {t(`atlas.fascialPlanes.${plane.id}.region`)}
                        </span>
                      </span>
                      <span className="pl-6 text-[0.6875rem] leading-snug text-ink-faint">
                        {t(`atlas.fascialPlanes.${plane.id}.note`)}
                      </span>
                    </button>
                    {/* the corridor check rides under the SELECTED plane row */}
                    {active && <FascialPlaneExplorer plane={plane} manager={manager} />}
                  </div>
                )
              })}
            </PopoverContent>
          </Popover>
          <Switch
            checked={armed}
            onCheckedChange={setArmed}
            aria-label={t('atlas.fascialLabel')}
            data-testid="fascial-toggle"
          />
        </CtlCell>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.fascialLabel')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.fascialHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** FetalShuntsCell — FETAL-3D: the fetal-circulation shunt animator. Two
 *  particle trains ride the fetal routes beside the adult circulation;
 *  reduced motion parks them as a static circuit. The caption opens the
 *  flow-calibration readout (GetFetalFlowInfo) — the caliber-class speeds
 *  and their honest illustrative m/s figures. */
function FetalShuntsCell() {
  const { t } = useTranslation()
  const armed = useViewerStore((s) => s.fetalShunts)
  const setArmed = useViewerStore((s) => s.setFetalShunts)
  const [open, setOpen] = useState(false)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <CtlCell data-testid="fetal-shunts-cell">
          <Baby className={cn('size-4 shrink-0', armed ? 'text-accent' : 'text-primary')} aria-hidden />
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="al-ctl-caption al-ctl-caption-auto cursor-pointer rounded-none border-0 bg-transparent p-0 text-left underline decoration-dotted decoration-1 underline-offset-2"
                aria-haspopup="dialog"
                aria-expanded={open}
              >
                {t('atlas.fetalShuntsLabel')}
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-2" align="start" data-testid="fetal-flow-readout">
              <p className="px-1 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('atlas.fetalFlowTitle')}
              </p>
              <div className="grid gap-1">
                {GetFetalFlowInfo().map((readout) => (
                  <p key={readout.segment} className="m-0 px-1 text-[0.6875rem] leading-snug text-ink-soft">
                    {t(readout.readout, { mps: readout.readoutMps.toFixed(2) })}
                  </p>
                ))}
              </div>
              <p className="m-0 border-t border-line px-1 pt-1.5 text-[0.5625rem] leading-snug text-ink-faint">
                {t('atlas.fetalFlowHint')}
              </p>
            </PopoverContent>
          </Popover>
          <Switch
            checked={armed}
            onCheckedChange={setArmed}
            aria-label={t('atlas.fetalShuntsLabel')}
            data-testid="fetal-shunts-toggle"
          />
        </CtlCell>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.fetalShuntsLabel')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.fetalShuntsHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** VariationsCell — VAR-01: the anatomical-variations picker chip. Mirrors
 *  the pathology picker exactly: one popover, the textbook "none" plus the
 *  thirteen documented variants, each with its prevalence note and the
 *  honest teaching note — the staged geometry and the absence land on the
 *  model itself. */
function VariationsCell() {
  const { t } = useTranslation()
  const variations = useViewerStore((s) => s.variations)
  const setVariations = useViewerStore((s) => s.setVariations)
  const [open, setOpen] = useState(false)
  const states = ['none', ...VARIATIONS.map((v) => v.id)] as ('none' | (typeof VARIATIONS)[number]['id'])[]
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild type={undefined}>
            <CtlCell data-testid="variations-cell" role="button" tabIndex={0}>
              <GitBranch className={cn('size-4 shrink-0', variations !== 'none' ? 'text-accent' : 'text-primary')} aria-hidden />
              <CtlCaption auto>
                {variations === 'none' ? t('atlas.variationsLabel') : t(`atlas.variationStates.${variations}`)}
              </CtlCaption>
            </CtlCell>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-bold">{t('atlas.variationsLabel')}</p>
          <p className="text-[0.6875rem] opacity-80">{t('atlas.variationsHint')}</p>
        </TooltipContent>
      </Tooltip>
      <PopoverContent className="w-64 p-2" align="start">
        <p className="px-1 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
          {t('atlas.variationsLabel')}
        </p>
        {states.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setVariations(s)
              setOpen(false)
            }}
            aria-pressed={variations === s}
            className={cn(
              'grid w-full gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors',
              variations === s ? 'bg-primary-soft' : 'hover:bg-bg-soft',
            )}
          >
            <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <span
                aria-hidden
                className={cn(
                  'size-2.5 rounded-full border',
                  s === 'none' && 'border-primary bg-primary/40',
                  s !== 'none' && (variations === s ? 'border-accent bg-accent' : 'border-line bg-surface-2'),
                )}
              />
              {s === 'none' ? t('atlas.variationsNone') : t(`atlas.variationStates.${s}`)}
            </span>
            <span className="pl-6 text-[0.6875rem] leading-snug text-ink-faint">
              {t(`atlas.variationDesc.${s}`)}
            </span>
            {s !== 'none' && (
              /* the honest teaching note (the registry's noteKey) */
              <span className="pl-6 text-[0.5625rem] italic leading-snug text-ink-faint">
                {t(`atlas.variationNote.${s}`)}
              </span>
            )}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}

/** LymphMicroCell — LYMPH-MICRO: the micro-lymphatic capillary sprays. One
 *  honest switch — the hint and the popover's density note both say the
 *  fans are an illustrative capillary density, not measured anatomy. */
function LymphMicroCell() {
  const { t } = useTranslation()
  const on = useViewerStore((s) => s.lymphMicro)
  const setOn = useViewerStore((s) => s.setLymphMicro)
  const [open, setOpen] = useState(false)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <CtlCell data-testid="lymph-micro-cell">
          <Waypoints className={cn('size-4 shrink-0', on ? 'text-accent' : 'text-primary')} aria-hidden />
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="al-ctl-caption al-ctl-caption-auto cursor-pointer rounded-none border-0 bg-transparent p-0 text-left underline decoration-dotted decoration-1 underline-offset-2"
                aria-haspopup="dialog"
                aria-expanded={open}
              >
                {t('atlas.lymphMicroLabel')}
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-2" align="start">
              <p className="px-1 text-[0.6875rem] leading-snug text-ink-faint">
                {t('atlas.lymphMicroDensity')}
              </p>
            </PopoverContent>
          </Popover>
          <Switch
            checked={on}
            onCheckedChange={setOn}
            aria-label={t('atlas.lymphMicroLabel')}
            data-testid="lymph-micro-toggle"
          />
        </CtlCell>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.lymphMicroLabel')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.lymphMicroHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** PalpableLandmarksCell — PALP-3D: the palpable-landmark overlay chip. The
 *  switch arms the ring-and-dot markers; the caption opens the landmark
 *  picker (GetLandmarkInfo) — each entry carries its surface note and, on
 *  selection, its full clinical fact plus the pulse on its anchor. */
function PalpableLandmarksCell() {
  const { t } = useTranslation()
  const armed = useViewerStore((s) => s.palpableLandmarks)
  const setArmed = useViewerStore((s) => s.setPalpableLandmarks)
  const [open, setOpen] = useState(false)
  const bus = useSyncExternalStore(subscribeLandmarkBus, getLandmarkBusSnapshot)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <CtlCell data-testid="palpable-cell">
          <Hand className={cn('size-4 shrink-0', armed ? 'text-accent' : 'text-primary')} aria-hidden />
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="al-ctl-caption al-ctl-caption-auto cursor-pointer rounded-none border-0 bg-transparent p-0 text-left underline decoration-dotted decoration-1 underline-offset-2"
                aria-haspopup="dialog"
                aria-expanded={open}
              >
                {t('atlas.palpableLabel')}
              </button>
            </PopoverTrigger>
            <PopoverContent className="al-scroll-soft max-h-96 w-72 overflow-y-auto p-2" align="start">
              <p className="px-1 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('atlas.palpableLabel')}
              </p>
              {GetLandmarkInfo().map((landmark) => {
                const active = bus.landmark === landmark.id
                return (
                  <button
                    key={landmark.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (!armed) setArmed(true)
                      selectExtensionLandmark(active ? null : landmark.id)
                    }}
                    className={cn(
                      'grid w-full gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors',
                      active ? 'bg-primary-soft' : 'hover:bg-bg-soft',
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
                      <span
                        aria-hidden
                        className={cn(
                          'size-2.5 rounded-full border',
                          active ? 'border-accent bg-accent' : 'border-line bg-surface-2',
                        )}
                      />
                      {t(landmark.nameKey)}
                    </span>
                    <span className="pl-6 text-[0.6875rem] leading-snug text-ink-faint">
                      {t(landmark.noteKey)}
                    </span>
                    {active && (
                      /* the full clinical fact rides under the selected row */
                      <span className="pl-6 text-[0.5625rem] leading-snug text-ink-soft">
                        {t(landmark.clinicalNote)}
                      </span>
                    )}
                  </button>
                )
              })}
            </PopoverContent>
          </Popover>
          <Switch
            checked={armed}
            onCheckedChange={setArmed}
            aria-label={t('atlas.palpableLabel')}
            data-testid="palpable-toggle"
          />
        </CtlCell>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.palpableLabel')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.palpableHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** NaturalAsymmetryCell — ASYM-3D: the natural-asymmetry toggle chip. The
 *  switch stages the documented population-level asymmetries; the popover
 *  lists them with their honest notes. */
function NaturalAsymmetryCell() {
  const { t } = useTranslation()
  const on = useViewerStore((s) => s.naturalAsymmetry)
  const setOn = useViewerStore((s) => s.setNaturalAsymmetry)
  const [open, setOpen] = useState(false)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <CtlCell data-testid="asymmetry-cell">
          <Scale className={cn('size-4 shrink-0', on ? 'text-accent' : 'text-primary')} aria-hidden />
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="al-ctl-caption al-ctl-caption-auto cursor-pointer rounded-none border-0 bg-transparent p-0 text-left underline decoration-dotted decoration-1 underline-offset-2"
                aria-haspopup="dialog"
                aria-expanded={open}
              >
                {t('atlas.asymmetryLabel')}
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-2" align="start">
              <p className="px-1 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('atlas.asymmetryLabel')}
              </p>
              {GetAsymmetryInfo().map((entry) => (
                <div key={entry.id} className="grid gap-0.5 rounded-lg px-2 py-1.5">
                  <span className="text-xs font-bold text-ink">{t(`atlas.asymmetry.${entry.id}.note`)}</span>
                </div>
              ))}
            </PopoverContent>
          </Popover>
          <Switch
            checked={on}
            onCheckedChange={setOn}
            aria-label={t('atlas.asymmetryLabel')}
            data-testid="asymmetry-toggle"
          />
        </CtlCell>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.asymmetryLabel')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.asymmetryHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** TraumaCell — TRAUMA-3D: the staged trauma overlay chip. Mirrors the
 *  pathology picker: one popover, the intact body plus the two staged
 *  injuries, each with its teaching note; the healing-stage slider rides
 *  inside the popover while an injury is staged, with the live phase label. */
function TraumaCell() {
  const { t } = useTranslation()
  const kind = useViewerStore((s) => s.traumaOverlay)
  const stage = useViewerStore((s) => s.traumaStage)
  const setTrauma = useViewerStore((s) => s.setTrauma)
  const [open, setOpen] = useState(false)
  const states = ['none', ...TRAUMA_LIBRARY.map((entry) => entry.id)] as ('none' | (typeof TRAUMA_LIBRARY)[number]['id'])[]
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild type={undefined}>
            <CtlCell data-testid="trauma-cell" role="button" tabIndex={0}>
              <Bandage className={cn('size-4 shrink-0', kind !== 'none' ? 'text-accent' : 'text-primary')} aria-hidden />
              <CtlCaption auto>{t(`atlas.traumaStates.${kind}`)}</CtlCaption>
            </CtlCell>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-bold">{t('atlas.traumaLabel')}</p>
          <p className="text-[0.6875rem] opacity-80">{t('atlas.traumaHint')}</p>
        </TooltipContent>
      </Tooltip>
      <PopoverContent className="w-64 p-2" align="start">
        <p className="px-1 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
          {t('atlas.traumaLabel')}
        </p>
        {states.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setTrauma(s)
              setOpen(false)
            }}
            aria-pressed={kind === s}
            className={cn(
              'grid w-full gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors',
              kind === s ? 'bg-primary-soft' : 'hover:bg-bg-soft',
            )}
          >
            <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <span
                aria-hidden
                className={cn(
                  'size-2.5 rounded-full border',
                  s === 'none' && 'border-primary bg-primary/40',
                  s !== 'none' && (kind === s ? 'border-accent bg-accent' : 'border-line bg-surface-2'),
                )}
              />
              {t(`atlas.traumaStates.${s}`)}
            </span>
            {s !== 'none' && (
              <span className="pl-6 text-[0.6875rem] leading-snug text-ink-faint">
                {t(`atlas.trauma.${s}.note`)}
              </span>
            )}
          </button>
        ))}
        {/* the healing-stage slider — only while an injury is staged */}
        {kind !== 'none' && (
          <div className="mt-1 grid gap-1 border-t border-line pt-2" data-testid="trauma-stage">
            <div className="flex items-center justify-between">
              <span className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('atlas.traumaStageLabel')}
              </span>
              <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[0.5625rem] font-black text-primary">
                {t(TRAUMA_PHASE_KEYS[TraumaPhaseOf(stage)])}
              </span>
            </div>
            <Slider
              value={[Math.round(stage * 100)]}
              min={0}
              max={100}
              step={5}
              onValueChange={(n) => setTrauma(kind, (n[0] ?? 50) / 100)}
              aria-label={t('atlas.traumaStageLabel')}
            />
            <p className="m-0 px-1 text-[0.625rem] leading-snug text-ink-faint">
              {t('atlas.traumaStageHint')}
            </p>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** InstrumentTrueScaleCell — MUSEUM-SCALE: the historical-instrument
 *  true-scale toggle. The flag arms in the museum archive (/atlas/museum):
 *  its reader reads it when building each diorama, rendering every
 *  instrument at its documented typical length beside the fixed reference
 *  rail. */
function InstrumentTrueScaleCell() {
  const { t } = useTranslation()
  const on = useViewerStore((s) => s.instrumentTrueScale)
  const setOn = useViewerStore((s) => s.setInstrumentTrueScale)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <CtlCell data-testid="instrument-scale-cell">
          <Landmark className={cn('size-4 shrink-0', on ? 'text-accent' : 'text-primary')} aria-hidden />
          <CtlCaption auto>{t('atlas.instrumentTrueScaleLabel')}</CtlCaption>
          <Switch
            checked={on}
            onCheckedChange={setOn}
            aria-label={t('atlas.instrumentTrueScaleLabel')}
            data-testid="instrument-scale-toggle"
          />
        </CtlCell>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.instrumentTrueScaleLabel')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.instrumentTrueScaleHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** CustomLabelsCell — CUST-LBL: the user's own persistent 3D pins. The
 *  collapsible popover holds the whole contract: pin a note with a color on
 *  the CURRENTLY SELECTED structure, list every pinned label with its
 *  structure name and a one-tap remove, clear them all, and flip the master
 *  switch that hides them without dropping them. The pins survive reloads
 *  (the persisted store) and scene swaps (the manager re-anchors them). */
function CustomLabelsCell({ manager }: { manager: SceneManager | null }) {
  const { t } = useTranslation()
  const labels = useCustomLabelStore((s) => s.labels)
  const enabled = useCustomLabelStore((s) => s.enabled)
  const addLabel = useCustomLabelStore((s) => s.add)
  const removeLabel = useCustomLabelStore((s) => s.remove)
  const clearLabels = useCustomLabelStore((s) => s.clear)
  const toggleEnabled = useCustomLabelStore((s) => s.toggleEnabled)
  const selected = useViewerStore((s) => s.selected)
  const [text, setText] = useState('')
  const [color, setColor] = useState<string>(LABEL_COLOR_SWATCHES[0])
  const [open, setOpen] = useState(false)
  const entries = Object.entries(labels)
  const nameOf = (sid: string) => (manager ? manager.nameOf(sid) : sid)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <CtlCell data-testid="custom-labels-cell">
            <Tag className={cn('size-4 shrink-0', entries.length > 0 && enabled ? 'text-accent' : 'text-primary')} aria-hidden />
            <PopoverTrigger asChild>
              <button
                type="button"
                className="al-ctl-caption al-ctl-caption-auto cursor-pointer rounded-none border-0 bg-transparent p-0 text-left underline decoration-dotted decoration-1 underline-offset-2"
                aria-haspopup="dialog"
                aria-expanded={open}
              >
                {t('atlas.customLabels.title')}
              </button>
            </PopoverTrigger>
            <Switch
              checked={enabled}
              onCheckedChange={toggleEnabled}
              aria-label={t('atlas.customLabels.enabled')}
              data-testid="custom-labels-toggle"
            />
          </CtlCell>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-bold">{t('atlas.customLabels.title')}</p>
          <p className="text-[0.6875rem] opacity-80">{t('atlas.customLabels.hint')}</p>
        </TooltipContent>
      </Tooltip>
      <PopoverContent className="w-72 p-2" align="start">
        <p className="px-1 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
          {t('atlas.customLabels.title')}
        </p>
        {/* the note composer — pins on the live selection */}
        {selected == null ? (
          <p className="px-1 py-1 text-[0.6875rem] leading-snug text-ink-faint">
            {t('atlas.customLabels.noSelection')}
          </p>
        ) : (
          <div className="grid gap-1.5" data-testid="custom-labels-composer">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('atlas.customLabels.textPlaceholder', { name: nameOf(selected) })}
              aria-label={t('atlas.customLabels.textLabel')}
              className="h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-[0.6875rem] text-ink placeholder:text-ink-faint/70 focus:border-primary focus:outline-none"
            />
            <div className="flex items-center gap-1" role="radiogroup" aria-label={t('atlas.customLabels.colorLabel')}>
              {LABEL_COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  role="radio"
                  aria-checked={color === hex}
                  aria-label={`${t('atlas.customLabels.colorLabel')} ${hex}`}
                  title={hex}
                  onClick={() => setColor(hex)}
                  className={cn(
                    'size-5 shrink-0 cursor-pointer rounded-full border-2 transition-transform',
                    color === hex ? 'border-ink scale-110 shadow-md' : 'border-transparent hover:scale-110',
                  )}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <Button
              variant="soft"
              className="h-8 w-full text-xs"
              disabled={text.trim().length === 0}
              onClick={() => {
                addLabel(selected, text, color)
                setText('')
              }}
            >
              {t('atlas.customLabels.add')}
            </Button>
          </div>
        )}
        {/* the pinned list — structure name + note, one-tap remove */}
        {entries.length === 0 ? (
          <p className="px-1 pt-1 text-[0.6875rem] text-ink-faint">{t('atlas.customLabels.empty')}</p>
        ) : (
          <div className="grid gap-0.5 pt-1" data-testid="custom-labels-list">
            {entries.map(([sid, label]) => (
              <div key={sid} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/50 px-2 py-1">
                <span
                  aria-hidden
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: label.color }}
                />
                <span className="min-w-0 flex-1 truncate text-[0.625rem] font-semibold text-ink-soft">
                  {label.text}
                  <span className="text-ink-faint"> · {nameOf(sid)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => removeLabel(sid)}
                  aria-label={t('atlas.customLabels.remove')}
                  className="grid size-5 shrink-0 place-items-center rounded-full text-ink-faint transition-colors hover:bg-accent-soft hover:text-accent"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={clearLabels}
              className="mt-0.5 justify-self-start rounded-full border border-line px-2 py-0.5 text-[0.5625rem] font-bold uppercase tracking-wide text-ink-faint transition-colors hover:border-accent hover:text-accent"
            >
              {t('atlas.customLabels.clearAll')}
            </button>
          </div>
        )}
        <p className="m-0 px-1 pt-1 text-[0.5625rem] leading-snug text-ink-faint">
          {t('atlas.customLabels.capHint', { cap: CUSTOM_LABEL_CAP })}
        </p>
      </PopoverContent>
    </Popover>
  )
}

/** RadiodensityCell — RADIO-3D: the CT-gray tissue shading toggle. One
 *  honest row: the label says exactly what it is (CT-aligned tissue
 *  shading) and the hint says exactly what it is NOT (diagnostic). */
function RadiodensityCell() {
  const { t } = useTranslation()
  const on = useViewerStore((s) => s.radiodensityShading)
  const setOn = useViewerStore((s) => s.setRadiodensityShading)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <CtlCell data-testid="radiodensity-cell">
          <ScanLine className={cn('size-4 shrink-0', on ? 'text-accent' : 'text-primary')} aria-hidden />
          <CtlCaption>{t('atlas.radiodensityLabel')}</CtlCaption>
          <Switch
            checked={on}
            onCheckedChange={setOn}
            aria-label={t('atlas.radiodensityLabel')}
            data-testid="radiodensity-toggle"
          />
        </CtlCell>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.radiodensityLabel')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.radiodensityHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** DemographicsCell — DEMO-3D: the proportion profile segmented control
 *  (Adult / Child / Infant). The rescale is illustrative pediatric
 *  proportion teaching data — the hint says exactly that. */
function DemographicsCell() {
  const { t } = useTranslation()
  const profile = useViewerStore((s) => s.demographicProfile)
  const setProfile = useViewerStore((s) => s.setDemographicProfile)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="al-ctl flex items-center gap-1.5" role="group" aria-label={t('atlas.demographicsLabel')}>
          <PersonStanding className="size-4 shrink-0 text-primary" aria-hidden />
          <div className="btn-group btn-group-sm" role="group" aria-label={t('atlas.demographicsLabel')}>
            {(['adult', 'child', 'infant'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={cn('btn px-2', profile === mode ? 'btn-primary' : 'btn-outline-secondary')}
                aria-pressed={profile === mode}
                onClick={() => setProfile(mode)}
              >
                {t(`atlas.demographicProfiles.${mode}`)}
              </button>
            ))}
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.demographicsLabel')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.demographicsHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** LymphMapCell — LYMPH-MAP: the lymphatic macro-view chip. The switch arms
 *  the node-station overlay; the caption opens the drainage mapping of the
 *  ACTIVE system — the beds that glow brighter on the model. */
function LymphMapCell({ system }: { system?: SystemId | null }) {
  const { t } = useTranslation()
  const armed = useViewerStore((s) => s.lymphOverlay)
  const setArmed = useViewerStore((s) => s.setLymphOverlay)
  const [open, setOpen] = useState(false)
  const routes = system != null ? SYSTEM_DRAINAGE[system] : null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <CtlCell data-testid="lymph-map-cell">
          <Waypoints className={cn('size-4 shrink-0', armed ? 'text-accent' : 'text-primary')} aria-hidden />
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="al-ctl-caption al-ctl-caption-auto cursor-pointer rounded-none border-0 bg-transparent p-0 text-left underline decoration-dotted decoration-1 underline-offset-2"
                aria-haspopup="dialog"
                aria-expanded={open}
              >
                {t('atlas.lymphMapLabel')}
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-2" align="start">
              <p className="px-1 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('atlas.lymphDrainageTitle')}
              </p>
              {routes == null || routes.length === 0 ? (
                <p className="px-1 pb-1 text-[0.6875rem] leading-snug text-ink-faint">
                  {t('atlas.lymphMapPickSystem')}
                </p>
              ) : (
                <div className="grid gap-2">
                  {routes.map((route) => (
                    <div key={route.noteKey} className="grid gap-1">
                      <div className="flex flex-wrap gap-1">
                        {route.beds.map((bed) => (
                          <span
                            key={bed}
                            className="rounded-full bg-primary-soft px-2 py-0.5 text-[0.625rem] font-bold text-primary"
                          >
                            {t(`atlas.lymphBed.${bed}`)}
                          </span>
                        ))}
                      </div>
                      <p className="m-0 px-1 text-[0.6875rem] leading-snug text-ink-faint">
                        {t(route.noteKey)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </PopoverContent>
          </Popover>
          <Switch
            checked={armed}
            onCheckedChange={setArmed}
            aria-label={t('atlas.lymphMapLabel')}
            data-testid="lymph-map-toggle"
          />
        </CtlCell>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.lymphMapLabel')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.lymphMapHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** CrossSectionCell — the CT-style cross-section control: the plane axis
 *  (axial / coronal / sagittal — the classic CT cuts), the sweep depth,
 *  and the LIVE SLICE READOUT — the structures the plane currently passes
 *  through, named and depth-ordered, refreshed as the cut moves. */
function CrossSectionCell({ manager }: { manager: SceneManager | null }) {
  const { t } = useTranslation()
  const clip = useViewerStore((s) => s.clip)
  const clipAxis = useViewerStore((s) => s.clipAxis)
  const setClip = useViewerStore((s) => s.setClip)
  const setClipAxis = useViewerStore((s) => s.setClipAxis)
  const selected = useViewerStore((s) => s.selected)
  // the annotation state (SEC-ANN-01): the store's pins + the composer fields
  const annotations = useSectionAnnotationStore((s) => s.annotations)
  const addAnnotation = useSectionAnnotationStore((s) => s.add)
  const removeAnnotation = useSectionAnnotationStore((s) => s.remove)
  const clearAxis = useSectionAnnotationStore((s) => s.clearAxis)
  const [noteText, setNoteText] = useState('')
  const [caliperA, setCaliperA] = useState('')
  const [caliperB, setCaliperB] = useState('')
  const [open, setOpen] = useState(false)
  // the live slice readout — debounced so a slider drag doesn't re-box the
  // whole scene per pixel; only computed while the popover is open
  const [contents, setContents] = useState<{ sid: string; name: string }[]>([])
  useEffect(() => {
    if (!open || !manager || clip >= 0.995) {
      setContents([])
      return
    }
    const id = window.setTimeout(() => {
      setContents(manager.sliceContents().map((c) => ({ sid: c.sid, name: c.name })))
    }, 120)
    return () => window.clearTimeout(id)
  }, [open, manager, clip, clipAxis])

  // the annotation pins follow the store AND the plane — the manager renders
  // only what the live cut actually slices (SEC-ANN-01)
  useEffect(() => {
    if (manager) manager.setSectionAnnotations(annotations)
  }, [annotations, manager, clip, clipAxis])

  const axes: ('axial' | 'coronal' | 'sagittal')[] = ['axial', 'coronal', 'sagittal']
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div
          className="al-ctl flex cursor-pointer items-center gap-1.5"
          role="group"
          aria-label={t('atlas.crossSection')}
          data-testid="cross-section-cell"
        >
          <GenIcon id="ctl-clip" className="size-4 shrink-0 text-primary" />
          <span className="al-ctl-caption">{t('atlas.crossSection')}</span>
          <span className="text-xs font-bold text-primary">{Math.round(clip * 100)}%</span>
        </div>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">{t('atlas.crossSection')}</p>
        <p className="pb-2 text-[0.6875rem] leading-relaxed text-ink-faint">{t('atlas.clipHint')}</p>
        {/* the plane axis — the classic CT orientations */}
        <div className="flex gap-1 pb-2" role="radiogroup" aria-label={t('atlas.clipAxisLabel')}>
          {axes.map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={clipAxis === a}
              onClick={() => setClipAxis(a)}
              className={
                'flex-1 rounded-lg border px-2 py-1 text-[0.625rem] font-bold transition-colors ' +
                (clipAxis === a
                  ? 'border-primary bg-primary-soft text-primary'
                  : 'border-line bg-surface text-ink-soft hover:border-primary/50')
              }
            >
              {t(`atlas.clipAxis.${a}`)}
            </button>
          ))}
        </div>
        <Slider
          value={[Math.round(clip * 100)]}
          min={2}
          max={100}
          step={1}
          onValueChange={(n) => setClip((n[0] ?? 100) / 100)}
          aria-label={t('atlas.crossSection')}
        />
        {/* the live slice readout — the CT label list */}
        <div className="pt-2" data-testid="slice-contents">
          <p className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('atlas.sliceContentsTitle')}
          </p>
          {clip >= 0.995 ? (
            <p className="pt-1 text-[0.6875rem] text-ink-faint">{t('atlas.sliceFullBody')}</p>
          ) : contents.length > 0 ? (
            <ul className="al-scroll-soft grid max-h-32 gap-0.5 overflow-y-auto pt-1 text-[0.6875rem] leading-snug text-ink-soft">
              {contents.map((c) => (
                <li key={c.sid} className="truncate">· {c.name}</li>
              ))}
            </ul>
          ) : (
            <p className="pt-1 text-[0.6875rem] text-ink-faint">{t('atlas.sliceEmpty')}</p>
          )}
        </div>

        {/* ——— the annotation tools (SEC-ANN-01): pin notes and caliper
                measurements on the live plane. A note pins on the structure
                under the live selection (when the slice carries it); a
                caliper spans two structures of the slice with the measured
                distance. The pins ride the plane — they show exactly while
                their structures stay in the slice. ——— */}
        {clip < 0.995 && (
          <div className="grid gap-1.5 border-t border-line pt-2" data-testid="slice-annotations">
            <p className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
              {t('atlas.secAnn.title')}
            </p>
            {/* the note composer — pins on the live selection */}
            <div className="grid gap-1">
              <input
                type="text"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder={t('atlas.secAnn.notePlaceholder')}
                aria-label={t('atlas.secAnn.noteLabel')}
                className="h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-[0.6875rem] text-ink placeholder:text-ink-faint/70 focus:border-primary focus:outline-none"
              />
              <Button
                variant="soft"
                className="h-8 w-full text-xs"
                disabled={noteText.trim().length === 0 || selected == null || !contents.some((c) => c.sid === selected)}
                onClick={() => {
                  if (selected == null) return
                  addAnnotation({ kind: 'note', sid: selected, text: noteText.trim(), axis: clipAxis, clip })
                  setNoteText('')
                }}
              >
                {t('atlas.secAnn.pinNote')}
              </Button>
              {selected != null && !contents.some((c) => c.sid === selected) && (
                <p className="text-[0.625rem] leading-snug text-ink-faint">{t('atlas.secAnn.pickInSlice')}</p>
              )}
            </div>
            {/* the caliper composer — two structures of the live slice */}
            <div className="grid gap-1">
              <div className="grid grid-cols-2 gap-1">
                {[
                  { v: caliperA, set: setCaliperA, label: 'A' },
                  { v: caliperB, set: setCaliperB, label: 'B' },
                ].map(({ v, set, label }) => (
                  <select
                    key={label}
                    value={v}
                    onChange={(e) => set(e.target.value)}
                    aria-label={`${t('atlas.secAnn.caliperLabel')} ${label}`}
                    className="h-8 w-full rounded-lg border border-line bg-surface px-1.5 text-[0.625rem] font-semibold text-ink focus:border-primary focus:outline-none"
                  >
                    <option value="">{t('atlas.secAnn.pick')} {label}</option>
                    {contents.map((c) => (
                      <option key={c.sid} value={c.sid}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ))}
              </div>
              <Button
                variant="soft"
                className="h-8 w-full text-xs"
                disabled={caliperA.length === 0 || caliperB.length === 0 || caliperA === caliperB}
                onClick={() => {
                  addAnnotation({ kind: 'caliper', sids: [caliperA, caliperB], axis: clipAxis, clip })
                  setCaliperA('')
                  setCaliperB('')
                }}
              >
                {t('atlas.secAnn.pinCaliper')}
              </Button>
            </div>
            {/* the pinned annotations on this axis */}
            {annotations.filter((a) => a.axis === clipAxis).length > 0 && (
              <div className="grid gap-0.5">
                {annotations
                  .filter((a) => a.axis === clipAxis)
                  .map((a) => (
                    <AnnotationRow
                      key={a.id}
                      a={a}
                      nameOf={(sid) => (manager ? manager.nameOf(sid) : sid)}
                      onRemove={() => removeAnnotation(a.id)}
                    />
                  ))}
                <button
                  type="button"
                  onClick={() => clearAxis(clipAxis)}
                  className="mt-0.5 justify-self-start rounded-full border border-line px-2 py-0.5 text-[0.5625rem] font-bold uppercase tracking-wide text-ink-faint transition-colors hover:border-accent hover:text-accent"
                >
                  {t('atlas.secAnn.clearAll')}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ——— the real-DICOM companion (DICOM-01): the CT-style plane here
                teaches the orientations; the slice viewer reads real .dcm
                stacks with window/level, presets and the metadata ——— */}
        <div className="border-t border-line pt-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                to="/dicom"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.6875rem] font-bold text-primary transition-colors hover:bg-primary-soft/40"
                aria-label={t('atlas.dicomLink')}
              >
                <ScanSearch className="size-3.5" aria-hidden />
                {t('atlas.dicomLink')}
                <ArrowRight className="ml-auto size-3.5" aria-hidden />
              </Link>
            </TooltipTrigger>
            <TooltipContent>{t('atlas.dicomLinkHint')}</TooltipContent>
          </Tooltip>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** CaliperCell — the measured-atlas caliper: pick two structures, get the
 *  true nearest-point distance in millimetres (the connection audit's own
 *  method), and log the reading to the lab notebook. Pick A → pick B → the
 *  reading appears with the Log button. */
/** One pinned cross-section annotation row (SEC-ANN-01) — the pin's own
 *  label (note text or the caliper span) with its sweep position and the
 *  one-tap remove. */
function AnnotationRow({
  a,
  nameOf,
  onRemove,
}: {
  a: SectionAnnotation
  /** resolves a sid to its display name (the manager's own resolver) */
  nameOf: (sid: string) => string
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const label =
    a.kind === 'note'
      ? `⌖ ${a.text ?? ''}`
      : (a.sids ?? []).map((sid) => nameOf(sid)).join(' ↔ ')
  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/50 px-2 py-1">
      <span className="min-w-0 flex-1 truncate text-[0.625rem] font-semibold text-ink-soft">{label}</span>
      <span className="shrink-0 font-mono text-[0.5625rem] tabular-nums text-ink-faint" dir="ltr">
        {Math.round(a.clip * 100)}%
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t('atlas.secAnn.remove')}
        className="grid size-5 shrink-0 place-items-center rounded-full text-ink-faint transition-colors hover:bg-accent-soft hover:text-accent"
      >
        <X className="size-3" aria-hidden />
      </button>
    </div>
  )
}

function CaliperCell({ manager }: { manager: SceneManager | null }) {
  const { t } = useTranslation()
  const selected = useViewerStore((s) => s.selected)
  // phase: idle → 'A' (waiting for the first pick) → 'B' → 'done'
  const [phase, setPhase] = useState<'idle' | 'A' | 'B' | 'done'>('idle')
  const [a, setA] = useState<string | null>(null)
  const [b, setB] = useState<string | null>(null)
  const [mm, setMm] = useState<number | null>(null)
  const lastPicked = useRef<string | null>(null)
  const addNote = useNotebookStore((s) => s.add)

  // the picker — a NEW selection while armed captures the pin
  useEffect(() => {
    if (!manager || (phase !== 'A' && phase !== 'B')) return
    if (selected == null || selected === lastPicked.current) return
    lastPicked.current = selected
    if (phase === 'A') {
      setA(selected)
      setPhase('B')
    } else if (phase === 'B' && selected !== a) {
      setB(selected)
      const d = manager.caliperDistance(a!, selected)
      setMm(d)
      setPhase('done')
    }
  }, [selected, phase, manager, a])

  const reset = () => {
    setPhase('idle')
    setA(null)
    setB(null)
    setMm(null)
    lastPicked.current = null
  }

  const log = () => {
    if (a == null || b == null || mm == null) return
    addNote('atlas-caliper', {
      kind: 'measurement',
      label: t('atlas.caliper.logLabel', {
        a: manager?.nameOf(a) ?? a,
        b: manager?.nameOf(b) ?? b,
      }),
      detail: t('atlas.caliper.logDetail', { mm: mm.toFixed(1) }),
    })
  }

  const nameOf = (sid: string | null) => (sid && manager ? manager.nameOf(sid) : null)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <div
          className="al-ctl flex cursor-pointer items-center gap-1.5"
          role="group"
          aria-label={t('atlas.caliper.title')}
          title={t('atlas.caliper.hint')}
          data-testid="caliper-cell"
        >
          <Ruler className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="al-ctl-caption">{t('atlas.caliper.title')}</span>
          {phase !== 'idle' && phase !== 'done' ? (
            <span className="text-xs font-black text-primary">{phase}</span>
          ) : mm != null ? (
            <span className="text-xs font-black text-primary">{mm.toFixed(0)} mm</span>
          ) : null}
        </div>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">{t('atlas.caliper.title')}</p>
        <p className="pb-2 text-[0.6875rem] leading-relaxed text-ink-faint">{t('atlas.caliper.hint')}</p>
        {phase === 'idle' ? (
          <Button variant="soft" className="h-8 w-full text-xs" onClick={() => { setPhase('A'); lastPicked.current = selected }}>
            {t('atlas.caliper.start')}
          </Button>
        ) : (
          <div className="grid gap-1.5" data-testid="caliper-result">
            <p className="mb-0 text-[0.6875rem] text-ink-soft">
              <span className="font-bold">A:</span> {nameOf(a) ?? '—'}
            </p>
            <p className="mb-0 text-[0.6875rem] text-ink-soft">
              <span className="font-bold">B:</span> {nameOf(b) ?? (phase === 'B' ? t('atlas.caliper.waiting') : '—')}
            </p>
            {mm != null ? (
              <>
                <p className="mb-0 pt-1 text-sm font-black text-primary">{t('atlas.caliper.result', { mm: mm.toFixed(1) })}</p>
                <div className="flex gap-1.5 pt-1">
                  <Button variant="soft" className="h-8 flex-1 text-xs" onClick={log}>
                    {t('atlas.caliper.log')}
                  </Button>
                  <Button variant="ghost" className="h-8 text-xs" onClick={reset}>
                    {t('atlas.caliper.reset')}
                  </Button>
                </div>
              </>
            ) : (
              <Button variant="ghost" className="h-8 text-xs" onClick={reset}>
                {t('atlas.caliper.cancel')}
              </Button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** HighlightCell — the selection-highlight color picker, straight in the
 *  toolbar: one click recolors the live selection highlight (and persists —
 *  the settings dialog's Model tab shows the same swatches). */
function HighlightCell() {
  const { t } = useTranslation()
  const [color, setColor] = useState(getHotColor())
  const pick = (hex: string) => {
    setHotColor(hex)
    setColor(hex)
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="al-ctl flex items-center gap-1.5" role="group" aria-label={t('atlas.highlightColor')}>
          <span className="al-ctl-caption flex items-center gap-1">
            <Highlighter className="size-3.5 text-primary" aria-hidden />
            {t('atlas.highlightColor')}
          </span>
          <span className="flex items-center gap-1" role="radiogroup" aria-label={t('atlas.highlightColor')}>
            {HOT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                role="radio"
                aria-checked={color.toLowerCase() === hex}
                aria-label={`${t('atlas.highlightColor')} ${hex}`}
                title={hex}
                onClick={() => pick(hex)}
                className={cn(
                  'size-5 shrink-0 cursor-pointer rounded-full border-2 transition-transform',
                  color.toLowerCase() === hex
                    ? 'border-ink scale-110 shadow-md'
                    : 'border-transparent hover:scale-110',
                )}
                style={{ backgroundColor: hex }}
              />
            ))}
            {/* the free-form swatch — the browser's own color picker */}
            <label
              className="relative size-5 shrink-0 cursor-pointer overflow-hidden rounded-full border-2 border-dashed border-line motion-safe:transition-transform hover:scale-110"
              title={t('atlas.highlightColorCustom')}
            >
              <span
                aria-hidden
                className="absolute inset-0"
                style={{
                  background:
                    'conic-gradient(#ffff00, #e8604c, #a855f7, #0e8f86, #22c55e, #f97316, #ffff00)',
                }}
              />
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : '#ffff00'}
                onChange={(e) => pick(e.target.value)}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
                aria-label={t('atlas.highlightColorCustom')}
              />
            </label>
          </span>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.highlightColor')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.highlightColorHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** Occupancy report for one depth class — how many pool structures carry the
 *  class and how many of them are CURRENTLY visible (either visibility
 *  engine counted: per-sid hides and depth-class hides alike). The explorer
 *  passes this so its deck chips mirror the Build-the-body tree's eyes. */
export interface LayerOccupancy {
  total: number
  visible: number
}

/** LayersCell — the DIRECT per-layer visibility row (LAY-08 upgrade): one
 *  quick-toggle chip per depth class (skin, superficial, muscles, deep,
 *  organs) sitting straight in the toolbar — removing the skin or hiding
 *  the organs is a single visible click instead of a popover away. The
 *  chip row carries its own Show-all reset; hidden layers read as struck,
 *  dimmed chips so the current body composition is readable at a glance.
 *  Classes the CURRENT scene carries nothing for (no skin on a skeletal
 *  view, no organs on the muscle plate) disable with an explanatory
 *  tooltip instead of toggling to no visible effect.
 *
 *  Pool-aware mode (`occupancy` passed — the explorer deck): the chips read
 *  the LIVE composition of the structure pool instead of the depth-class set
 *  alone, so a layer the Build-the-body eyes hid per-structure reads as
 *  PARTIAL (amber) or OFF exactly like the tree reports it, and toggling a
 *  partially-hidden chip routes through the caller's unified handler so both
 *  visibility engines move together (the bidirectional layer contract). */
export function LayersCell({
  availableLayers,
  occupancy,
  onToggleLayerOverride,
  onShowAllOverride,
  genitalsAvailable = false,
}: {
  availableLayers: Set<number> | null
  /** pool-derived per-class counts — enables the connected, pool-aware mode */
  occupancy?: Record<number, LayerOccupancy>
  /** the unified toggle the caller owns when in pool-aware mode (both engines) */
  onToggleLayerOverride?: (layer: number) => void
  /** the unified show-all the caller owns when in pool-aware mode */
  onShowAllOverride?: () => void
  /** whether the live scene carries external-genitalia meshes — the Genitals
   *  chip renders ONLY for a scene with something to gate (INIT-01) */
  genitalsAvailable?: boolean
}) {
  const { t } = useTranslation()
  const hiddenLayers = useViewerStore((s) => s.hiddenLayers)
  const toggleLayer = useViewerStore((s) => s.toggleLayer)
  const clearHiddenLayers = useViewerStore((s) => s.clearHiddenLayers)
  const genitalsHidden = useViewerStore((s) => s.genitalsHidden)
  const toggleGenitals = useViewerStore((s) => s.toggleGenitals)
  const hiddenCount = hiddenLayers.length
  return (
    <div className="al-ctl flex flex-wrap items-center gap-1" role="group" aria-label={t('atlas.layers.open')}>
      <span className="al-ctl-caption">{t('atlas.layers.title')}</span>
      {LAYER_NAMES.map((name, layer) => {
        // pool-aware visibility: a class is OFF when nothing of it is on
        // stage (whichever engine hid it), PARTIAL when some of it shows
        const pool = occupancy?.[layer]
        const poolOff = pool != null && pool.total > 0 && pool.visible === 0
        const poolPartial = pool != null && pool.visible > 0 && pool.visible < pool.total
        const visible = !hiddenLayers.includes(layer) && !poolOff
        // a depth class with no meshes in the live scene — disabled, muted
        // and explained (never a toggle that visibly does nothing)
        const inScene = availableLayers == null || availableLayers.has(layer)
        return (
          <Tooltip key={name}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-pressed={visible}
                aria-label={t(`atlas.layers.${layer}.label`)}
                aria-disabled={!inScene || undefined}
                disabled={!inScene}
                onClick={() => (onToggleLayerOverride ? onToggleLayerOverride(layer) : toggleLayer(layer))}
                className={cn(
                  'flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[0.6875rem] font-bold transition-all',
                  !inScene
                    ? 'cursor-not-allowed border-line/50 bg-surface-2/30 text-ink-faint/50'
                    : !visible
                      ? 'border-line bg-surface-2/70 text-ink-faint line-through decoration-ink-faint/60'
                      : poolPartial
                        ? 'border-amber/60 bg-amber-soft/60 text-amber'
                        : 'border-primary/40 bg-primary-soft text-primary',
                )}
              >
                {visible ? <Eye className="size-3" aria-hidden /> : <EyeOff className="size-3" aria-hidden />}
                {t(`atlas.layers.${layer}.short`)}
                {poolPartial && (
                  // the partial dot — some of this class is on stage, some hidden
                  <span className="size-1.5 rounded-full bg-amber" aria-hidden />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-bold">{t(`atlas.layers.${layer}.label`)}</p>
              <p className="text-[0.6875rem] opacity-80">
                {!inScene
                  ? t('atlas.layers.notInView')
                  : poolPartial
                    ? t('atlas.layers.partial', { visible: pool?.visible ?? 0, total: pool?.total ?? 0 })
                    : t(`atlas.layers.${layer}.hint`)}
              </p>
            </TooltipContent>
          </Tooltip>
        )
      })}
      {genitalsAvailable && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-pressed={!genitalsHidden}
              aria-label={t('atlas.layers.genitals.label')}
              onClick={() => toggleGenitals()}
              className={cn(
                'flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[0.6875rem] font-bold transition-all',
                !genitalsHidden
                  ? 'border-primary/40 bg-primary-soft text-primary'
                  : 'border-line bg-surface-2/70 text-ink-faint line-through decoration-ink-faint/60',
              )}
            >
              {!genitalsHidden ? <Eye className="size-3" aria-hidden /> : <EyeOff className="size-3" aria-hidden />}
              {t('atlas.layers.genitals.short')}
            </button>
          </TooltipTrigger>
          <TooltipContent>
            <p className="font-bold">{t('atlas.layers.genitals.label')}</p>
            <p className="text-[0.6875rem] opacity-80">{t('atlas.layers.genitals.hint')}</p>
          </TooltipContent>
        </Tooltip>
      )}
      {(hiddenCount > 0 || (occupancy != null && Object.values(occupancy).some((p) => p.visible === 0 && p.total > 0))) && (
        <Button
          variant="soft"
          size="sm"
          className="h-8 shrink-0 rounded-full px-2.5"
          onClick={() => (onShowAllOverride ? onShowAllOverride() : clearHiddenLayers())}
        >
          {t('atlas.layers.showAll')}
        </Button>
      )}
    </div>
  )
}

/** BodyModelCell — the female / male / both segmented control, shared by
 *  the atlas toolbar and the explorer's command bar so BOTH 3D surfaces
 *  expose the same body-model switch without a trip to Settings. `compact`
 *  drops the caption for tight bars (the explorer header). The female body
 *  and the both view carry the breast region on their skin — they stay
 *  locked until an adult age is confirmed (the content threshold). */
export function BodyModelCell({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation()
  const bodyModel = useThemeStore((s) => s.bodyModel)
  const setBodyModel = useThemeStore((s) => s.setPref)
  // the confirmed age — below the content threshold the female body and the
  // both view stay locked (their skin carries the breast region)
  const adultAge = ageAllowsSensitive(useAgeGateStore((s) => s.age))
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          className={compact ? 'flex items-center gap-0.5' : 'al-ctl flex items-center gap-1.5'}
          role="group"
          aria-label={t('settings.model.title')}
        >
          {!compact && (
            <span className="al-ctl-caption al-ctl-caption-auto flex items-center gap-1">
              <Users className="size-4 shrink-0 text-primary" aria-hidden />
              {t('settings.model.title')}
            </span>
          )}
          <div className="btn-group btn-group-sm" role="group" aria-label={t('settings.model.title')}>
            {(['female', 'male', 'both'] as BodyModel[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={cn('btn px-2', bodyModel === mode ? 'btn-primary' : 'btn-outline-secondary')}
                aria-pressed={bodyModel === mode}
                // the female body and the both view carry the breast region
                // on their skin — they stay locked under the content
                // threshold age (18+) until an adult age is confirmed
                disabled={!adultAge && mode !== 'male'}
                title={
                  !adultAge && mode !== 'male'
                    ? t('settings.model.ageLockedHint')
                    : mode === 'both'
                      ? t('settings.model.bothHint')
                      : t(`settings.model.${mode}Hint`)
                }
                onClick={() => setBodyModel('bodyModel', mode)}
              >
                {mode === 'both' ? <Users className="size-3.5" aria-hidden /> : <PersonStanding className="size-3.5" aria-hidden />}
                {mode === 'both' ? t('settings.model.both') : t(`settings.model.${mode}`)}
              </button>
            ))}
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('settings.model.title')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('settings.model.hint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** ViewsCell — the standard anatomical view presets (anterior, posterior,
 *  left, right, superior, inferior): one chip row that glides the camera to
 *  the cardinal azimuth on a level horizon, keeping the current viewing
 *  distance. Caption-free by design — the buttons name themselves and the
 *  toolbar's fixed caption column would truncate the label ("Standard
 *  vi…"); the group keeps its aria-label and tooltip for context. */
export function ViewsCell({ manager }: { manager: SceneManager | null }) {
  const { t } = useTranslation()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          className="al-ctl flex items-center gap-1"
          role="group"
          aria-label={t('atlas.views')}
        >
          {(['anterior', 'posterior', 'left', 'right', 'superior', 'inferior'] as const).map((view) => (
            <button
              key={view}
              type="button"
              onClick={() => manager?.setViewPreset(view)}
              aria-label={t(`explorer.view_${view}`)}
              title={t(`explorer.view_${view}`)}
              className="flex h-8 shrink-0 items-center rounded-full border border-line bg-surface-2/60 px-2.5 text-[0.6875rem] font-bold capitalize text-ink-soft transition-colors hover:border-primary hover:text-primary"
            >
              {t(`explorer.view_${view}`)}
            </button>
          ))}
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{t('atlas.views')}</p>
        <p className="text-[0.6875rem] opacity-80">{t('atlas.viewsHint')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function AtlasControls({
  manager,
  onScreenshot,
  className,
  system,
  onToggleLayerOverride,
  onOpenCnTracer,
}: {
  manager: SceneManager | null
  onScreenshot?: (dataUrl: string) => void
  className?: string
  /** the active anatomical system — drives the model-source catalog's
   *  context-aware availability (sources without meshes for this system
   *  disable with the explanatory tooltip) */
  system?: SystemId | null
  /** optional caller-owned layer toggle (the explorer and the atlas both
   *  route their chips through it so hiding a depth class can dismiss a
   *  live selection that lives inside it — EXP-12) */
  onToggleLayerOverride?: (layer: number) => void
  /** opens the cranial-nerve tracer panel (the atlas mounts the panel
   *  beside its own 3D stage; absent on surfaces without the panel) */
  onOpenCnTracer?: () => void
}) {
  const { t } = useTranslation()
  const v = useViewerStore()
  const organOpacity = useThemeStore((s) => s.organOpacity)
  const setOrganOpacity = useThemeStore((s) => s.setPref)
  const renderQuality = useThemeStore((s) => s.renderQuality)
  const setRenderQuality = useThemeStore((s) => s.setPref)
  // the body-model preference and the age lock moved into the shared
  // BodyModelCell above — the toolbar renders it directly now
  const [shot, setShot] = useState<string | null>(null)
  const [pinCount, setPinCount] = useState(0)
  // the scene's occupied depth classes — polled beside the pin count so the
  // layer chips disable for classes the live meshes never carry (a skeletal
  // view has no skin; an NIH heart specimen has no skeleton). null = the
  // scene is not ready yet, every chip stays enabled.
  const [layerOccupancy, setLayerOccupancy] = useState<Set<number> | null>(null)
  // whether the live scene carries external-genitalia meshes (INIT-01) —
  // polled with the occupancy so the Genitals chip follows every scene swap
  const [genitalsInScene, setGenitalsInScene] = useState(false)

  // live pin count + layer occupancy — polled cheaply while the toolbar is
  // on screen so the chip tracks the pool's re-decluttering and the layer
  // chips follow every scene swap without a per-render subscription
  useEffect(() => {
    if (!manager) return
    let alive = true
    const tick = () => {
      // a hidden document needs no polling — the pane is off screen
      if (!alive || document.hidden) return
      const next = manager.getLabelCount()
      // only re-render when the count actually moved
      setPinCount((prev) => (prev === next ? prev : next))
      // the occupancy follows scene swaps (real mesh upgrades land late)
      const occ = manager.getLayerOccupancy()
      // the genitalia availability follows the same swaps (INIT-01)
      setGenitalsInScene((prev) => {
        const next = manager.hasGenitalParts()
        return prev === next ? prev : next
      })
      setLayerOccupancy((prev) => {
        if (prev == null || prev.size !== occ.size) return occ
        for (const l of occ) {
          if (!prev.has(l)) return occ
        }
        return prev
      })
    }
    tick()
    const id = window.setInterval(tick, 250)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [manager])

  // the selected structure's display name — resolved through the manager so
  // the chip always agrees with the canvas labels (null = nothing selected)
  const selectedName = manager && v.selected ? manager.nameOf(v.selected) : null

  const grab = () => {
    if (!manager) return
    const url = manager.screenshot()
    setShot(url)
    onScreenshot?.(url)
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface/92 p-2 backdrop-blur-md',
        className,
      )}
    >
      {/* mesh source switcher — the AnatoLab Core Atlas and the curated
          public-domain / CC-BY NIH 3D specimen library (3d.nih.gov), with
          the external reference archives; availability follows the active
          anatomical system */}
      <ModelSourceSwitcher system={system} />

      {/* LAY-08 upgrade: the DIRECT per-layer visibility chips lead the
          toolbar — the explicit "remove the skin" style control, one visible
          click per depth class — before the depth peel. Classes the scene
          carries nothing for disable with the "not in this view" tooltip. */}
      <LayersCell
        availableLayers={layerOccupancy}
        onToggleLayerOverride={onToggleLayerOverride}
        genitalsAvailable={genitalsInScene}
      />

      {/* the depth peel — how deep the visible stack reaches (0 skin .. 4
          visceral); pairs with the per-layer switches above */}
      <Tooltip>
        <TooltipTrigger asChild>
          <CtlCell>
            <GenIcon id="ctl-layers" className="size-4 shrink-0 text-primary" />
            <CtlCaption>{t('atlas.layer')}</CtlCaption>
            <Slider
              value={[v.maxLayer]}
              min={0}
              max={4}
              step={1}
              onValueChange={(n) => v.setMaxLayer(n[0] ?? 4)}
              aria-label={t('atlas.layer')}
              className="min-w-[6.5rem] flex-1"
            />
          </CtlCell>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-bold">{t('atlas.layer')}</p>
          <p className="text-[0.6875rem] opacity-80">{t('atlas.layerHint')}</p>
        </TooltipContent>
      </Tooltip>

      {/* the CT-style cross-section: axis (axial/coronal/sagittal) + sweep
          depth + the live slice readout — the structures the plane passes
          through, named as the cut moves */}
      <CrossSectionCell manager={manager} />

      {/* the measured-atlas caliper: pick two structures, read the true
          nearest-point distance in mm, log the reading to the notebook */}
      <CaliperCell manager={manager} />

      {/* the living atlas: the heart beats, the valves flutter and a pulse
          wave travels the welded arterial chains (respects reduce-motion) */}
      <Tooltip>
        <TooltipTrigger asChild>
          <CtlCell>
            <Activity className="size-4 shrink-0 text-primary" aria-hidden />
            <CtlCaption>{t('atlas.living')}</CtlCaption>
            <Switch
              checked={v.living}
              onCheckedChange={v.setLiving}
              aria-label={t('atlas.living')}
              data-testid="living-toggle"
            />
          </CtlCell>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-bold">{t('atlas.living')}</p>
          <p className="text-[0.6875rem] opacity-80">{t('atlas.livingHint')}</p>
        </TooltipContent>
      </Tooltip>

      {/* PATHOLOGY-01: the disease-state overlay picker — stage atheroma on
          the arterial tree or LV hypertrophy on the living atlas; each state
          rides the pulse machinery and every scene swap. The PATHOLOGY-02
          stage slider rides inside the popover while a state is active. */}
      <PathologyCell />

      {/* CUST-LBL: the user's own persistent pins — compose, list, remove and
          toggle them; the manager anchors them on the live model */}
      <CustomLabelsCell manager={manager} />

      {/* RADIO-3D: the CT-gray tissue shading toggle — illustrative CT
          alignment over the shared tissue palette, never a diagnostic read */}
      <RadiodensityCell />

      {/* SURG-01: the fascial-plane explorer — the translucent fascia
          sheets over the live model, with the surgical-corridor picker and
          the live corridor check on the selected plane */}
      <FascialPlanesCell manager={manager} />

      {/* FETAL-3D: the fetal-shunt animator — the particle circuit rides
          the fetal routes beside the adult circulation (static under
          reduced motion), with the caliber-class flow readout */}
      <FetalShuntsCell />

      {/* VAR-01: the anatomical-variations picker — stage one of the
          thirteen documented variants on the live body */}
      <VariationsCell />

      {/* LYMPH-MAP: the lymphatic macro-view — the node stations glow
          beside the active system, with its drainage mapping */}
      <LymphMapCell system={system} />

      {/* LYMPH-MICRO: the capillary sprays at every node station — an
          illustrative density, honestly labelled */}
      <LymphMicroCell />

      {/* PALP-3D: the palpable-landmark overlay — ring-and-dot markers at
          the fourteen documented surface landmarks */}
      <PalpableLandmarksCell />

      {/* ASYM-3D: the natural-asymmetry overlay — the documented
          population-level asymmetries on the live meshes */}
      <NaturalAsymmetryCell />

      {/* TRAUMA-3D: the staged trauma overlay — one of the two teaching
          injuries with its healing-arc slider */}
      <TraumaCell />

      {/* MUSEUM-SCALE: the historical-instrument true-scale toggle — the
          museum archive (/atlas/museum) reads it when building its
          dioramas */}
      <InstrumentTrueScaleCell />

      {/* ERRATA-01: the community errata dialog — draft a correction for
          the live structure, keep it on the device, open the prefilled
          GitHub content issue on request */}
      <ErrataReport manager={manager} />

      {/* CN-TRACE: the cranial-nerve tracer launcher — the panel floats
          over the atlas model pane (absent on surfaces without it) */}
      {onOpenCnTracer && (
        <CtlCell>
          <button
            type="button"
            onClick={onOpenCnTracer}
            data-testid="cn-tracer-launcher"
            aria-label={t('atlas.cranialTracerLabel')}
            className="flex items-center gap-1.5 rounded-lg px-1 py-0.5 transition-colors hover:bg-bg-soft"
          >
            <Brain className="size-4 shrink-0 text-primary" aria-hidden />
            <CtlCaption>{t('atlas.cranialTracerLabel')}</CtlCaption>
          </button>
        </CtlCell>
      )}

      <Tooltip>
        <TooltipTrigger asChild>
          <CtlCell>
            <Droplets className="size-4 shrink-0 text-primary" aria-hidden />
            <CtlCaption auto>
              {t('atlas.transparency', { pct: Math.round(organOpacity * 100) })}
            </CtlCaption>
            <Slider
              value={[Math.round(organOpacity * 100)]}
              min={10}
              max={100}
              step={5}
              onValueChange={(n) => setOrganOpacity('organOpacity', (n[0] ?? 100) / 100)}
              aria-label={t('atlas.transparencyLabel')}
              className="min-w-[6.5rem] flex-1"
            />
          </CtlCell>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-bold">{t('atlas.transparencyLabel')}</p>
          <p className="text-[0.6875rem] opacity-80">{t('atlas.transparencyHint')}</p>
        </TooltipContent>
      </Tooltip>

      {/* quality selector — applies immediately, no reload */}
      <Tooltip>
        <TooltipTrigger asChild>
          <CtlCell>
            <Gauge className="size-4 shrink-0 text-primary" aria-hidden />
            <CtlCaption>{t('atlas.quality.label')}</CtlCaption>
            <select
              aria-label={t('atlas.quality.label')}
              title={t('atlas.quality.hint')}
              className="form-select form-select-sm min-w-[6rem] flex-1"
              value={renderQuality}
              onChange={(e) => setRenderQuality('renderQuality', e.target.value as RenderQuality)}
            >
              <option value="auto">{t('atlas.quality.auto')}</option>
              <option value="low">{t('atlas.quality.low')}</option>
              <option value="medium">{t('atlas.quality.medium')}</option>
              <option value="high">{t('atlas.quality.high')}</option>
              <option value="ultra">{t('atlas.quality.ultra')}</option>
              {/* the three tiers beyond Ultra — supersampling escalation */}
              <option value="extreme">{t('atlas.quality.extreme')}</option>
              <option value="cinematic">{t('atlas.quality.cinematic')}</option>
              <option value="hyper">{t('atlas.quality.hyper')}</option>
            </select>
          </CtlCell>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-bold">{t('atlas.quality.label')}</p>
          <p className="text-[0.6875rem] opacity-80">{t('atlas.quality.hint')}</p>
        </TooltipContent>
      </Tooltip>

      {/* ——— body-model segmented control (Task 9): female / male / both —
          the in-canvas mirror of the settings radio so switching gender is
          immediate and discoverable; 'both' is the side-by-side teaching
          view of two complete figures; 'female' is the full female body.
          The SAME shared cell the explorer's command bar carries. */}
      <BodyModelCell />

      {/* ——— DEMO-3D: the proportion profile segmented control (adult /
          child / infant) — illustrative pediatric proportions on the live
          model, honest about what they are */}
      <DemographicsCell />

      {/* ——— the standard anatomical views (ATLAS-VIEW): the same six
          presets the explorer deck carries — anterior, posterior, left,
          right, superior, inferior — gliding the camera around the orbit
          target at its current distance */}
      <ViewsCell manager={manager} />

      {/* ——— the selection-highlight color (the bottom-panel picker): one
          click recolors the live highlight, persisted with the settings ——— */}
      <HighlightCell />

      {/* camera navigation pad — same chip frame as the other controls */}
      <CtlCell className="al-ctl-tight">
        <ViewerNavPad manager={manager} />
      </CtlCell>

      {/* view actions — compact icon toggles inside the same chip frame */}
      <div className="al-ctl al-ctl-tight">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant={v.isolate ? 'default' : 'ghost'}
              size="icon-sm"
              aria-pressed={v.isolate}
              aria-label={t('atlas.isolate')}
              onClick={() => v.setIsolate(!v.isolate)}
              disabled={!v.selected}
            >
              <GenIcon id="ctl-isolate" className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p className="font-bold">{t('atlas.isolate')}</p>
            <p className="text-[0.6875rem] opacity-80">{t('atlas.isolateHint')}</p>
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant={v.autoRotate ? 'default' : 'ghost'}
              size="icon-sm"
              aria-pressed={v.autoRotate}
              aria-label={t('atlas.rotate')}
              onClick={() => v.setAutoRotate(!v.autoRotate)}
            >
              {/* the lucide glyph — the old custom ctl-reset arc carried its
                  arrowhead outside the circle's box, so the icon rendered
                  visibly off-centre inside the 32px button (the “reset icon
                  is not centred” report); the lucide rotate is optically
                  centred and matches the toolbar's other icons */}
              <RotateCw className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p className="font-bold">{t('atlas.rotate')}</p>
            <p className="text-[0.6875rem] opacity-80">{t('atlas.rotateHint')}</p>
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant={v.xray ? 'default' : 'ghost'}
              size="icon-sm"
              aria-pressed={v.xray}
              aria-label={t('atlas.xray')}
              onClick={() => v.setXray(!v.xray)}
            >
              <ScanSearch className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p className="font-bold">{t('atlas.xray')}</p>
            <p className="text-[0.6875rem] opacity-80">{t('atlas.xrayHint')}</p>
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={t('atlas.shot')} onClick={grab}>
              <GenIcon id="ctl-screenshot" className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p className="font-bold">{t('atlas.shot')}</p>
            <p className="text-[0.6875rem] opacity-80">{t('atlas.shotHint')}</p>
          </TooltipContent>
        </Tooltip>
        {shot && (
          <a
            href={shot}
            download="anatolab-view.png"
            className="btn btn-sm btn-primary"
          >
            {/* the download label routes through i18n (A11Y-02). */}
            {t('atlas.shotDownload')}
          </a>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            {/* the gestures hint keeps a keyboard tab stop, but as a named
                button instead of a bare focusable span (LAY-07 companion). */}
            <Button variant="ghost" size="icon-sm" aria-label={t('viewer.nav.gesturesTitle')}>
              <MousePointerClick className="size-4 text-ink-faint" aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p className="font-bold">{t('viewer.nav.gesturesTitle')}</p>
            <p className="text-[0.6875rem] opacity-80">{t('viewer.nav.gestures')}</p>
          </TooltipContent>
        </Tooltip>
      </div>

      {/* ——— the labels toggle (Task 6 fix): a plain span + Radix Switch with
          an explicit id — a native <label> wrapper made the browser forward a
          second click onto the switch button, double-toggling the store and
          desyncing the pin pool from the DOM. Clicking the text now toggles
          exactly once through the same setShowLabels path as the switch. */}
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="al-ctl flex cursor-pointer select-none items-center text-xs font-semibold text-ink-soft">
            {/* the plain text affordance — mouse users can click the words
                directly; the Radix Switch beside it owns the keyboard and
                screen-reader semantics (a single role=switch in the tree) */}
            <span onClick={() => v.setShowLabels(!v.showLabels)}>
              {t('atlas.labels')}
            </span>
            <Switch
              id="atlas-labels-switch"
              checked={v.showLabels}
              onCheckedChange={v.setShowLabels}
              aria-label={t('atlas.labels')}
            />
          </span>
        </TooltipTrigger>
        <TooltipContent>
          <p className="text-[0.6875rem]">{t('atlas.labelsHint')}</p>
        </TooltipContent>
      </Tooltip>

      {/* live status chips — persistent-label count + selection name, plain
          inline text so the flex-wrap toolbar stays compact */}
      <div className="flex h-11 items-center gap-2 text-[0.6875rem] font-semibold text-ink-faint">
        <span
          data-testid="atlas-labels-chip"
          className="whitespace-nowrap rounded-full border border-line bg-surface-2/70 px-2 py-0.5"
        >
          {v.showLabels ? t('viewer.labelsShowing', { count: pinCount }) : t('viewer.labelsNone')}
        </span>
        {selectedName && (
          <span
            data-testid="atlas-selected-chip"
            className="whitespace-nowrap rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-primary"
          >
            {t('viewer.selectedName', { name: selectedName })}
          </span>
        )}
      </div>
    </div>
  )
}
