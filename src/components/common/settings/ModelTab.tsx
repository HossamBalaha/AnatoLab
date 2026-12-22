import { useState } from 'react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { BookMarked, Boxes, Cpu, Droplets, ExternalLink, Gauge, Highlighter, PersonStanding, ScanSearch, Timer, Zap } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { useThemeStore, type BodyModel, type CameraSpeed, type RenderQuality } from '@/stores/theme'
import { ageAllowsSensitive, useAgeGateStore } from '@/stores/ageGate'
import { getHotColor, setHotColor } from '@/three/materials'
import { SharedComputeAvailable } from '@/lib/sharedCompute'
import { cn } from '@/lib/utils'

const MODELS: { id: BodyModel; labelKey: string; hintKey: string }[] = [
  { id: 'both', labelKey: 'settings.model.both', hintKey: 'settings.model.bothHint' },
  { id: 'female', labelKey: 'settings.model.female', hintKey: 'settings.model.femaleHint' },
  { id: 'male', labelKey: 'settings.model.male', hintKey: 'settings.model.maleHint' },
]

const QUALITY: { id: RenderQuality; labelKey: string; hintKey: string }[] = [
  { id: 'auto', labelKey: 'settings.model.qualityAuto', hintKey: 'settings.model.qualityAutoHint' },
  { id: 'low', labelKey: 'settings.model.qualityLow', hintKey: 'settings.model.qualityLowHint' },
  // medium reuses the retired 'balanced' copy — no new i18n keys needed
  { id: 'medium', labelKey: 'atlas.quality.medium', hintKey: 'settings.model.qualityBalancedHint' },
  { id: 'high', labelKey: 'settings.model.qualityHigh', hintKey: 'settings.model.qualityHighHint' },
  { id: 'ultra', labelKey: 'atlas.quality.ultra', hintKey: 'settings.model.qualityHighHint' },
  // the three tiers beyond Ultra — supersampling escalation for
  // presentation-grade captures (3x, 3.5x + 8K shadows, 4x ceiling)
  { id: 'extreme', labelKey: 'settings.model.qualityExtreme', hintKey: 'settings.model.qualityExtremeHint' },
  { id: 'cinematic', labelKey: 'settings.model.qualityCinematic', hintKey: 'settings.model.qualityCinematicHint' },
  { id: 'hyper', labelKey: 'settings.model.qualityHyper', hintKey: 'settings.model.qualityHyperHint' },
]

/** Curated openly-licensed NIH 3D deep links (open in the NIH 3D viewer) —
 *  the public-domain subset also loads in-app via the viewport's Model
 *  source switcher. */
const NIH_MODELS: { labelKey: string; url: string }[] = [
  { labelKey: 'settings.modelLibrary.heart', url: 'https://3d.nih.gov/entries/3DPX-022787' },
  { labelKey: 'settings.modelLibrary.heartNorm', url: 'https://3d.nih.gov/entries/3DPX-002636' },
  { labelKey: 'settings.modelLibrary.kidneyNih', url: 'https://3d.nih.gov/entries/3DPX-023373' },
  { labelKey: 'settings.modelLibrary.stroke', url: 'https://3d.nih.gov/entries/3DPX-001564' },
  { labelKey: 'settings.modelLibrary.lumbar', url: 'https://3d.nih.gov/entries/3DPX-000803' },
  { labelKey: 'settings.modelLibrary.femur', url: 'https://3d.nih.gov/entries/3DPX-000833' },
]

/** The curated selection-highlight swatches — the same palette the atlas
 *  bottom control panel offers, so the two pickers always agree. */
const HOT_SWATCHES = [
  '#ffff00', // classic study yellow
  '#e8604c', // brand coral
  '#0e8f86', // brand teal
  '#f97316', // vivid orange
  '#22c55e', // green
  '#a855f7', // violet
] as const

const CAMERA_SPEEDS: { id: CameraSpeed; labelKey: string; hintKey: string }[] = [
  { id: 'slow', labelKey: 'settings.model.cameraSpeedSlow', hintKey: 'settings.model.cameraSpeedSlowHint' },
  { id: 'normal', labelKey: 'settings.model.cameraSpeedNormal', hintKey: 'settings.model.cameraSpeedNormalHint' },
  { id: 'fast', labelKey: 'settings.model.cameraSpeedFast', hintKey: 'settings.model.cameraSpeedFastHint' },
]

/** The whole-body 3D source options — the runtime-downloaded NIH/HRA
 *  reference bodies vs the lightweight offline AnatoLab Core Atlas. */
const BODY_SOURCES: { id: 'hra' | 'core'; labelKey: string; hintKey: string }[] = [
  { id: 'hra', labelKey: 'settings.model.bodySourceHra', hintKey: 'settings.model.bodySourceHraHint' },
  { id: 'core', labelKey: 'settings.model.bodySourceCore', hintKey: 'settings.model.bodySourceCoreHint' },
]

/**
 * ModelTab — which body the 3D views show. The preference drives every
 * viewer (whole-body atlas, home hero, physiology labs and the reproductive
 * system page). 'both' renders TWO complete figures side by side (the male
 * real-mesh body plus a full female clone carrying the female supplement);
 * 'female' / 'male' renders the single body with only that sex's assembly.
 * Honest scope (GEN-01): the bundles ship one shared (male-derived)
 * BodyParts3D geometry set — the female figure is that body with the
 * detailed female supplement (uterus, ovaries, tubes, vagina, breasts) and
 * the male assembly hidden, not a resculpted skeleton.
 */
export function ModelTab() {
  const { t } = useTranslation()
  const bodyModel = useThemeStore((s) => s.bodyModel)
  const atlasBodySource = useThemeStore((s) => s.atlasBodySource)
  const renderQuality = useThemeStore((s) => s.renderQuality)
  const cameraSpeed = useThemeStore((s) => s.cameraSpeed)
  const organOpacity = useThemeStore((s) => s.organOpacity)
  const xrayByDefault = useThemeStore((s) => s.xrayByDefault)
  const useWebgpu = useThemeStore((s) => s.useWebgpu)
  const setPref = useThemeStore((s) => s.setPref)
  // the confirmed age — below the content threshold the female body and
  // the both view stay locked (their skin carries the breast region)
  const adultAge = ageAllowsSensitive(useAgeGateStore((s) => s.age))
  // the live selection-highlight color (the materials layer owns the value;
  // this state only re-renders the swatch row on pick)
  const [hotColor, setHotColorState] = useState(getHotColor())
  // the WebGPU capability probe — resolved once behind the dynamic import
  // (the three/webgpu bundle never rides the settings chunk) and cached by
  // the module itself
  const [webgpuProbe, setWebgpuProbe] = useState<{ supported: boolean; vendor?: string } | null>(null)
  useEffect(() => {
    let alive = true
    void import('@/three/webgpu').then(
      (wg) => {
        void wg.ProbeWebgpu().then((r) => {
          if (alive) setWebgpuProbe(r)
        })
      },
      () => {
        /* the chunk failed to load — the probe line stays quiet */
      },
    )
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="grid gap-3">
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <PersonStanding className="size-3.5" />
          {t('settings.model.title')}
        </p>
        <p className="mb-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t('settings.model.hint')}</p>
        <RadioGroup
          value={adultAge ? bodyModel : 'male'}
          onValueChange={(v) => setPref('bodyModel', v as BodyModel)}
          aria-label={t('settings.model.title')}
          className="pt-1"
        >
          {MODELS.map(({ id, labelKey, hintKey }) => (
            <label
              key={id}
              className={cn(
                'flex items-start gap-3 rounded-2xl border p-3 transition-colors',
                adultAge && bodyModel === id ? 'border-primary bg-primary-soft' : 'border-line bg-surface-2/50 hover:border-primary/50',
                !adultAge && id !== 'male' && 'cursor-not-allowed opacity-50 hover:border-line',
              )}
            >
              <RadioGroupItem
                value={id}
                disabled={!adultAge && id !== 'male'}
                className="mt-0.5"
              />
              <span className="grid min-w-0 gap-0.5">
                <span className="text-xs font-bold">{t(labelKey)}</span>
                <span className="text-[0.625rem] leading-relaxed text-ink-faint">
                  {!adultAge && id !== 'male' ? t('settings.model.ageLockedHint') : t(hintKey)}
                </span>
              </span>
            </label>
          ))}
        </RadioGroup>
        {!adultAge && (
          <p className="mb-0 rounded-xl border border-primary/30 bg-primary/10 p-2.5 text-[0.625rem] leading-relaxed text-primary">
            {t('settings.model.ageLockedNote')}
          </p>
        )}
        <p className="mb-0 pt-1 text-[0.625rem] leading-relaxed text-ink-faint">
          {t('settings.model.note')}
        </p>
      </section>

      {/* ——— the whole-body 3D source (the requested Settings toggle): the
          runtime-downloaded NIH/HRA reference bodies vs the lightweight
          offline AnatoLab Core Atlas — the atlas follows this preference the
          next time it opens */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Boxes className="size-3.5" />
          {t('settings.model.bodySourceTitle')}
        </p>
        <p className="mb-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t('settings.model.bodySourceHint')}</p>
        <RadioGroup
          value={atlasBodySource}
          onValueChange={(v) => setPref('atlasBodySource', v as 'hra' | 'core')}
          aria-label={t('settings.model.bodySourceTitle')}
          className="pt-1"
        >
          {BODY_SOURCES.map(({ id, labelKey, hintKey }) => (
            <label
              key={id}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition-colors',
                atlasBodySource === id ? 'border-primary bg-primary-soft' : 'border-line bg-surface-2/50 hover:border-primary/50',
              )}
            >
              <RadioGroupItem value={id} className="mt-0.5" />
              <span className="grid min-w-0 gap-0.5">
                <span className="text-xs font-bold">{t(labelKey)}</span>
                <span className="text-[0.625rem] leading-relaxed text-ink-faint">{t(hintKey)}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
      </section>

      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Gauge className="size-3.5" />
          {t('settings.model.qualityTitle')}
        </p>
        <p className="mb-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t('settings.model.qualityHint')}</p>
        <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
          {QUALITY.map(({ id, labelKey, hintKey }) => (
            <button
              key={id}
              type="button"
              onClick={() => setPref('renderQuality', id)}
              aria-pressed={renderQuality === id}
              title={t(hintKey)}
              className={cn(
                'grid gap-1 rounded-2xl border p-2.5 text-left transition-colors',
                renderQuality === id
                  ? 'border-primary bg-primary-soft'
                  : 'border-line bg-surface-2/50 hover:border-primary/50',
              )}
            >
              <span className="text-xs font-bold">{t(labelKey)}</span>
              <span className="text-[0.625rem] leading-snug text-ink-faint">{t(hintKey)}</span>
            </button>
          ))}
        </div>
      </section>

      {/* ——— the renderer backend: the opt-in WebGPU pipeline with its
          PMREM environment maps — plus the honest compute-parallelism line ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Zap className="size-3.5" />
          {t('settings.webgpuTitle')}
        </p>
        <div className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/50 p-3 transition-colors hover:border-primary/50">
          <span className="grid min-w-0 gap-0.5" onClick={() => setPref('useWebgpu', !useWebgpu)}>
            <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
              <Zap className="size-3.5 text-primary" />
              {t('settings.webgpuTitle')}
            </span>
            <span className="text-[0.625rem] leading-relaxed text-ink-faint">{t('settings.webgpuHint')}</span>
          </span>
          <Switch
            checked={useWebgpu}
            onCheckedChange={(v) => setPref('useWebgpu', v)}
            aria-label={t('settings.webgpuTitle')}
          />
        </div>
        {/* the capability probe line — the adapter's own verdict, vendor and all */}
        {webgpuProbe && (
          <p className="mb-0 rounded-xl border border-line bg-surface p-2.5 text-[0.6875rem] leading-relaxed text-ink-soft">
            {webgpuProbe.supported
              ? t('settings.model.webgpuAvailable', { vendor: webgpuProbe.vendor ?? 'WebGPU' })
              : t('settings.model.webgpuUnavailable')}
          </p>
        )}
        {/* the honest beta scope note */}
        <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">{t('settings.model.webgpuBeta')}</p>
        {/* the multi-threaded compute line — SharedArrayBuffer parallelism
            for the simulation pools, single-threaded fallback otherwise */}
        <p className="mb-0 flex items-center gap-1.5 rounded-xl border border-line bg-surface p-2.5 text-[0.6875rem] font-bold leading-relaxed text-ink-soft">
          <Cpu className="size-3.5 shrink-0 text-primary" aria-hidden />
          {SharedComputeAvailable()
            ? t('settings.model.computeShared')
            : t('settings.model.computeSingle')}
        </p>
      </section>

      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Timer className="size-3.5" />
          {t('settings.model.cameraSpeedTitle')}
        </p>
        <p className="mb-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t('settings.model.cameraSpeedHint')}</p>
        <div className="grid grid-cols-3 gap-2 pt-1">
          {CAMERA_SPEEDS.map(({ id, labelKey, hintKey }) => (
            <button
              key={id}
              type="button"
              onClick={() => setPref('cameraSpeed', id)}
              aria-pressed={cameraSpeed === id}
              title={t(hintKey)}
              className={cn(
                'grid gap-1 rounded-2xl border p-2.5 text-left transition-colors',
                cameraSpeed === id
                  ? 'border-primary bg-primary-soft'
                  : 'border-line bg-surface-2/50 hover:border-primary/50',
              )}
            >
              <span className="text-xs font-bold">{t(labelKey)}</span>
              <span className="text-[0.625rem] leading-snug text-ink-faint">{t(hintKey)}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Droplets className="size-3.5" />
          {t('settings.model.transparencyTitle')}
        </p>
        <div className="rounded-2xl border border-line bg-surface-2/50 p-3">
          <div className="flex items-center justify-between gap-3 pb-2">
            <Label className="text-xs font-bold">{t('settings.model.opacityLabel')}</Label>
            <span className="text-xs font-bold tabular-nums text-primary">
              {Math.round(organOpacity * 100)}%
            </span>
          </div>
          <Slider
            value={[Math.round(organOpacity * 100)]}
            min={10}
            max={100}
            step={5}
            onValueChange={(n) => setPref('organOpacity', (n[0] ?? 100) / 100)}
            aria-label={t('settings.model.opacityLabel')}
          />
          <p className="mb-0 pt-1.5 text-[0.625rem] leading-relaxed text-ink-faint">
            {t('settings.model.opacityHint')}
          </p>
        </div>
        <div className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/50 p-3 transition-colors hover:border-primary/50">
          <span className="grid min-w-0 gap-0.5" onClick={() => setPref('xrayByDefault', !xrayByDefault)}>
            <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
              <ScanSearch className="size-3.5 text-primary" />
              {t('settings.model.xrayDefault.label')}
            </span>
            <span className="text-[0.625rem] leading-relaxed text-ink-faint">
              {t('settings.model.xrayDefault.hint')}
            </span>
          </span>
          <Switch
            checked={xrayByDefault}
            onCheckedChange={(v) => setPref('xrayByDefault', v)}
            aria-label={t('settings.model.xrayDefault.label')}
          />
        </div>
      </section>

      {/* ——— the selection-highlight color (mirrors the atlas bottom control
          panel's picker — one choice, shown everywhere) ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Highlighter className="size-3.5" />
          {t('atlas.highlightColor')}
        </p>
        <p className="mb-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t('atlas.highlightColorHint')}</p>
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface-2/50 p-3">
          <span className="flex items-center gap-1.5" role="radiogroup" aria-label={t('atlas.highlightColor')}>
            {HOT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                role="radio"
                aria-checked={hotColor.toLowerCase() === hex}
                aria-label={`${t('atlas.highlightColor')} ${hex}`}
                title={hex}
                onClick={() => {
                  setHotColor(hex)
                  setHotColorState(hex)
                }}
                className={cn(
                  'size-7 shrink-0 cursor-pointer rounded-full border-2 transition-transform',
                  hotColor.toLowerCase() === hex
                    ? 'border-ink scale-110 shadow-md'
                    : 'border-transparent hover:scale-110',
                )}
                style={{ backgroundColor: hex }}
              />
            ))}
            {/* the free-form swatch — the browser's own color picker */}
            <label
              className="relative size-7 shrink-0 cursor-pointer overflow-hidden rounded-full border-2 border-dashed border-line motion-safe:transition-transform hover:scale-110"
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
                value={/^#[0-9a-fA-F]{6}$/.test(hotColor) ? hotColor : '#ffff00'}
                onChange={(e) => {
                  setHotColor(e.target.value)
                  setHotColorState(e.target.value)
                }}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
                aria-label={t('atlas.highlightColorCustom')}
              />
            </label>
          </span>
        </div>
      </section>

      {/* ——— model library — the bundled open-source source, the in-viewport
          public-domain NIH 3D specimens, and curated NIH 3D deep links ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <BookMarked className="size-3.5" />
          {t('settings.modelLibrary.title')}
        </p>
        <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/50 p-3">
          <div className="grid gap-1 rounded-xl border border-primary/30 bg-primary/10 p-2.5">
            <span className="text-[0.625rem] font-bold text-primary">{t('settings.modelLibrary.inAppLabel')}</span>
            <span className="text-[0.6875rem] leading-relaxed text-ink-soft">{t('settings.modelLibrary.inAppValue')}</span>
          </div>
          <div className="grid gap-1 rounded-xl border border-line bg-surface p-2.5">
            <span className="text-[0.625rem] font-bold text-ink-faint">{t('settings.modelLibrary.bundledLabel')}</span>
            <span className="text-xs font-bold">{t('settings.modelLibrary.bundledValue')}</span>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {NIH_MODELS.map(({ labelKey, url }) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer"
                title={t('settings.modelLibrary.note')}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-2.5 py-2 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
              >
                <span className="min-w-0 truncate">{t(labelKey)}</span>
                <ExternalLink className="size-3.5 shrink-0 text-ink-faint" aria-hidden />
              </a>
            ))}
          </div>
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">
            {t('settings.modelLibrary.note')}
          </p>
        </div>
      </section>
    </div>
  )
}
