import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Boxes, Check, ExternalLink, Loader2, ShieldCheck } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { SkeletonSettingsPanel } from '@/components/common/skeleton/SkeletonVariants'
import { useNihModelStore } from '@/stores/nihModel'
import { useThemeStore } from '@/stores/theme'
import { useLoadGate } from '@/components/common/skeleton/SkeletonLoader'
import { LoadingKeys } from '@/stores/LoadingStore'
import { loadNihManifest, MODEL_SOURCES, isWholeBodySpecimen, nihSourceUrlOf, type NihModelMeta } from '@/three/loaders/nih'
import { ageAllowsSensitive, useAgeGateStore } from '@/stores/ageGate'
import type { SystemId } from '@/lib/utils'
import { cn } from '@/lib/utils'

/**
 * ModelSourceSwitcher — the 3D viewport's mesh-source catalog. Only sources
 * that actually LOAD in the viewer are listed: the lightweight in-app rig
 * (the AnatoLab Core Atlas, offline and instant) plus the NIH 3D · Human
 * Reference Atlas library — the whole-body reference bodies (3d.nih.gov
 * entries 3DPX-021022 "Body, Male" and 3DPX-020992 "Body, Female") and the
 * per-organ male/female reference specimens of the HRA collection — every
 * one DOWNLOADED ON THE RUN from the HRA library's CORS-enabled host and
 * cached by the browser, so no GLB ships inside the repo.
 *
 * Context-aware availability: while a specific anatomical system is active
 * (Skeletal, Muscular, Cardiovascular…), every specimen that carries no
 * meshes for THAT system renders disabled; the whole-body specimens live on
 * the whole-body atlas view.
 */

/** NIH specimen group → the anatomical system whose meshes it carries.
 *  Exported so the atlas route can reset a specimen that no longer meshes
 *  the active view (the "switch back to the general atlas" behaviour). */
export const NIH_SYSTEM_BY_GROUP: Record<string, SystemId> = {
  Cardiovascular: 'cardiovascular',
  Respiratory: 'respiratory',
  Nervous: 'nervous',
  Skeletal: 'skeletal',
  Urinary: 'urinary',
  Digestive: 'digestive',
  Lymphatic: 'lymphatic',
  Endocrine: 'endocrine',
  Reproductive: 'reproductive',
  Integumentary: 'integumentary',
}

/** Tiny inline anatomy glyphs — the specimen thumbnails. */
function TissueGlyph({ group, className }: { group: string; className?: string }) {
  const common = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (group) {
    case 'Whole body':
      return (
        <svg {...common} className={className} aria-hidden>
          <circle cx="12" cy="5" r="2.4" />
          <path d="M12 7.5v6M12 13.5l-3 7M12 13.5l3 7M7 10.5l5-2 5 2" />
        </svg>
      )
    case 'Cardiovascular':
      return (
        <svg {...common} className={className} aria-hidden>
          <path d="M12 20s-7-4.4-7-9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7 3.5C19 15.6 12 20 12 20z" />
          <path d="M12 7V3" /><path d="M9 4.5 12 7l3-2.5" />
        </svg>
      )
    case 'Respiratory':
      return (
        <svg {...common} className={className} aria-hidden>
          <path d="M9 21c-2 0-3-1.4-3-4V9c0-3 1-5 3-5s3 2 3 5v8c0 2.6-1 4-3 4z" />
          <path d="M15 21c2 0 3-1.4 3-4V9c0-3-1-5-3-5s-3 2-3 5v8c0 2.6 1 4 3 4z" />
        </svg>
      )
    case 'Nervous':
      return (
        <svg {...common} className={className} aria-hidden>
          <path d="M12 4a4 4 0 0 1 4 4c0 3-2 4-2 6s-1 4-2 4-2-2-2-4-2-3-2-6a4 4 0 0 1 4-4z" />
          <path d="M12 3v1M8.5 6l1 1M15.5 6l-1 1M9 20l1-1M15 20l-1-1" />
        </svg>
      )
    case 'Urinary':
      return (
        <svg {...common} className={className} aria-hidden>
          <path d="M14 4h-4c0 3-1.5 5-3 7a6 6 0 0 0 8 8c-1-2-.5-6 1-8s1-4-2-7z" transform="translate(1 1)" />
        </svg>
      )
    default:
      return (
        <svg {...common} className={className} aria-hidden>
          <path d="M12 3c1.8 0 3 1.6 3 3.5S14 10 14 12s-1 4-2 4-2-2-2-4-1-3.6-1-5.5S10.2 3 12 3z" />
          <path d="M12 16v4" /><path d="M8.6 5.2 6 3M15.4 5.2 18 3M12 20l-2 1.5M12 20l2 1.5" />
        </svg>
      )
  }
}

/** One selectable source row. */
function SourceRow({
  active,
  loading,
  disabled,
  title,
  note,
  meta,
  license,
  url,
  urlLabel,
  onPick,
  disabledReason,
}: {
  active: boolean
  loading?: boolean
  disabled?: boolean
  title: string
  note: string
  meta: string
  license: string
  url?: string
  urlLabel?: string
  onPick: () => void
  disabledReason?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      title={disabled ? disabledReason : undefined}
      onClick={onPick}
      className={cn(
        'group grid w-full gap-0.5 rounded-xl border p-2.5 text-left transition-colors',
        disabled && 'cursor-not-allowed opacity-45',
        !disabled && 'cursor-pointer',
        active
          ? 'border-primary bg-primary-soft'
          : disabled
            ? 'border-line bg-surface-2/30'
            : 'border-line bg-surface-2/50 hover:border-primary/50',
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span className={cn('min-w-0 truncate text-xs font-bold', disabled && 'text-ink-faint')}>{title}</span>
        {active && <Check className="size-3.5 shrink-0 text-primary" aria-hidden />}
        {loading && <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden />}
        {url && !disabled && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[0.625rem] font-bold text-ink-faint transition-colors hover:text-primary"
            aria-label={`${title} — ${urlLabel ?? 'external'}`}
          >
            {urlLabel ?? 'external'}
            <ExternalLink className="size-3" aria-hidden />
          </a>
        )}
      </span>
      <span className="text-[0.625rem] leading-snug text-ink-faint">{note}</span>
      <span className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[0.625rem] font-semibold text-ink-faint">
        <span className="rounded-full border border-line bg-surface px-1.5 py-px">{meta}</span>
        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-1.5 py-px">
          <ShieldCheck className="size-3 text-primary" aria-hidden />
          {license}
        </span>
      </span>
    </button>
  )
}

/** Format a byte count as a human download size. */
function sizeOf(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} kB`
}

/** One specimen section header — glyph + label + the not-available chip. */
function SectionHeader({ group, usable, systemName }: { group: string; usable: boolean; systemName: string | null }) {
  const { t } = useTranslation()
  return (
    <p className="flex flex-wrap items-center gap-1.5 border-b border-line/70 pb-1.5 text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
      <TissueGlyph group={group} className={cn('size-3.5 shrink-0', usable ? 'text-primary' : 'text-ink-faint/70')} />
      {group}
      {!usable && systemName && (
        <span className="rounded-full border border-line bg-surface-2/60 px-1.5 py-px text-[0.5625rem] font-semibold text-ink-faint">
          {t('atlas.source.notAvailableFor', { system: systemName })}
        </span>
      )}
    </p>
  )
}

export function ModelSourceSwitcher({ system }: { system?: SystemId | null }) {
  const { t } = useTranslation()
  const active = useNihModelStore((s) => s.active)
  const setActive = useNihModelStore((s) => s.setActive)
  const setBodySourcePref = useThemeStore((s) => s.setPref)
  const nihOptIn = useThemeStore((s) => s.nihSpecimensOptIn)
  const [open, setOpen] = useState(false)
  const [models, setModels] = useState<NihModelMeta[] | null>(null)

  /** pick a source and fold the popover — the canvas badge + toolbar chip
   *  carry the live state from here (loading, active model). Picking the
   *  core atlas or a whole-body body also records the sticky source
   *  preference so the atlas auto-activation follows the user's choice. */
  const pick = (id: string | null) => {
    setActive(id)
    if (id == null) {
      setBodySourcePref('atlasBodySource', 'core')
    } else if (isWholeBodySpecimen(id)) {
      setBodySourcePref('atlasBodySource', 'hra')
    }
    setOpen(false)
  }

  // the runtime manifest refines the bundled catalog (same pipeline emits
  // both); the catalog keeps the picker alive offline — fetched only after
  // the opt-in confirmation, so the default picker costs zero network
  useEffect(() => {
    if (!nihOptIn) return
    let alive = true
    loadNihManifest().then((m) => {
      if (alive && m.models?.length) setModels(m.models)
    })
    return () => {
      alive = false
    }
  }, [nihOptIn])

  /** the live specimen catalog, split into the whole bodies and the two
   *  sex-specific organ sections (the user's "all male / all female
   *  models" from the HRA collection). Under a non-adult confirmed age
   *  the content threshold prunes the catalog: the reproductive group,
   *  the female reference body and the female skin (all of which carry
   *  the age-sensitive regions) never appear in the picker. */
  const catalog = useMemo(() => {
    const adult = ageAllowsSensitive(useAgeGateStore.getState().age)
    const list = models ?? MODEL_SOURCES
    const visible = adult
      ? list
      : list.filter((m) => m.group !== 'Reproductive' && !(m.sex === 'female' && (m.role === 'body' || /skin/i.test(m.title))))
    const bodies = visible.filter((m) => m.role === 'body')
    const maleOrgans = visible.filter((m) => m.role === 'organ' && m.sex === 'male')
    const femaleOrgans = visible.filter((m) => m.role === 'organ' && m.sex === 'female')
    const byGroup = (items: NihModelMeta[]) => {
      const map = new Map<string, NihModelMeta[]>()
      for (const m of items) {
        const g = map.get(m.group) ?? []
        g.push(m)
        map.set(m.group, g)
      }
      return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
    }
    return { bodies, maleGroups: byGroup(maleOrgans), femaleGroups: byGroup(femaleOrgans) }
  }, [models])

  // the live loading phase of the active NIH model (spinner on its row)
  const gate = useLoadGate(active ? LoadingKeys.model3d(`nih-${active}`) : 'none')
  const loadingNih = active != null && gate.phase === 'loading'

  const atlasActive = active == null
  /** the display name of the active system for the disabled tooltips. */
  const systemName = system ? system.replace(/-/g, ' ') : null

  /** context availability — a group meshes the active system or the view is
   *  the whole-body atlas (every group is inspectable there). */
  const groupUsable = (group: string) => {
    if (system == null) return true
    return NIH_SYSTEM_BY_GROUP[group] === system
  }
  /** the whole-body specimens live on the whole-body atlas view only. */
  const bodyUsable = system == null

  const renderRows = (list: NihModelMeta[], usable: boolean, disabledReason?: string) =>
    list.map((m) => (
      <SourceRow
        key={m.id}
        active={active === m.id}
        loading={active === m.id && loadingNih}
        disabled={!usable}
        disabledReason={usable ? undefined : disabledReason}
        title={m.title}
        note={m.note}
        meta={`${m.id} · ${sizeOf(m.bytes)} · ${t('atlas.source.onDemand')}`}
        license={m.license}
        url={nihSourceUrlOf(m)}
        urlLabel="3d.nih.gov"
        onPick={() => pick(m.id)}
      />
    ))

  return (
    <div className="al-ctl" role="group" aria-label={t('atlas.source.title')}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`${t('atlas.source.title')} — ${atlasActive ? t('atlas.source.atlas') : t('atlas.source.nihActive')}`}
            aria-expanded={open}
            title={t('atlas.source.hint')}
            className={cn(
              'flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[0.6875rem] font-bold transition-all',
              atlasActive
                ? 'border-primary/40 bg-primary-soft text-primary'
                : 'border-primary bg-primary text-primary-ink',
            )}
          >
            {loadingNih ? (
              <Loader2 className="size-3 animate-spin" aria-hidden />
            ) : (
              <Boxes className="size-3" aria-hidden />
            )}
            {atlasActive ? t('atlas.source.atlas') : t('atlas.source.nihActive')}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="al-scroll-soft max-h-[min(32rem,75vh)] w-[22rem] overflow-y-auto">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">
            {t('atlas.source.catalog')}
          </p>
          <p className="pb-2 text-[0.6875rem] leading-relaxed text-ink-faint">
            {system
              ? t('atlas.source.blurbSystem', { system: systemName ?? system })
              : t('atlas.source.blurb')}
          </p>
          <div className="grid gap-1.5">
            {/* the in-app rig — the one source that meshes every system and
                loads instantly, offline */}
            <SourceRow
              active={atlasActive}
              title={t('atlas.source.atlasTitle')}
              note={t('atlas.source.atlasNote2')}
              meta={t('atlas.source.coversAll')}
              license="CC BY-SA 4.0 · CC BY-SA 2.1 JP"
              onPick={() => pick(null)}
            />
          </div>

          {/* the NIH 3D · HRA specimens — opt-in: they are runtime downloads
              from 3d.nih.gov, so the picker gates them behind an informed
              confirmation instead of advertising them by default */}
          <p className="pt-4 pb-1 text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('atlas.source.specimens')}
          </p>
          {!nihOptIn ? (
            <div
              className="grid gap-2 rounded-xl border border-line bg-surface-2/50 p-3"
              data-testid="nih-opt-in"
            >
              <p className="mb-0 text-[0.6875rem] font-bold text-ink-soft">
                {t('atlas.source.nihOptInTitle')}
              </p>
              <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">
                {t('atlas.source.nihOptInHint')}
              </p>
              <Button
                variant="soft"
                className="h-8 w-fit text-[0.6875rem]"
                onClick={() => setBodySourcePref('nihSpecimensOptIn', true)}
              >
                <ExternalLink className="size-3.5" aria-hidden />
                {t('atlas.source.nihOptInAccept')}
              </Button>
              <p className="mb-0 text-[0.5625rem] leading-relaxed text-ink-faint">
                {t('atlas.source.nihOptInNote')}
              </p>
            </div>
          ) : (
            <>
          {models === null && (
            <div className="py-1" role="status" aria-label={t('common.loading')}>
              <SkeletonSettingsPanel groups={3} />
            </div>
          )}
          <div className="grid gap-1.5 pt-3">
            <SectionHeader
              group="Whole body"
              usable={bodyUsable}
              systemName={systemName}
            />
            {renderRows(
              catalog.bodies,
              bodyUsable,
              systemName
                ? t('atlas.source.notAvailableFor', { system: systemName })
                : undefined,
            )}
          </div>

          {/* the male organ specimens of the HRA collection */}
          <div className="grid gap-1.5 pt-4">
            <SectionHeader group={t('atlas.source.maleOrgans')} usable systemName={null} />
            {catalog.maleGroups.map(([group, list]) => (
              <div key={`m-${group}`} className="grid gap-1.5 pt-2">
                <p className="flex items-center gap-1.5 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint/80">
                  <TissueGlyph group={group} className={cn('size-3 shrink-0', groupUsable(group) ? 'text-primary/70' : 'text-ink-faint/60')} />
                  {group}
                </p>
                {renderRows(
                  list,
                  groupUsable(group),
                  systemName
                    ? t('atlas.source.notAvailableFor', { system: systemName })
                    : undefined,
                )}
              </div>
            ))}
          </div>

          {/* the female organ specimens of the HRA collection */}
          <div className="grid gap-1.5 pt-4">
            <SectionHeader group={t('atlas.source.femaleOrgans')} usable systemName={null} />
            {catalog.femaleGroups.map(([group, list]) => (
              <div key={`f-${group}`} className="grid gap-1.5 pt-2">
                <p className="flex items-center gap-1.5 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint/80">
                  <TissueGlyph group={group} className={cn('size-3 shrink-0', groupUsable(group) ? 'text-primary/70' : 'text-ink-faint/60')} />
                  {group}
                </p>
                {renderRows(
                  list,
                  groupUsable(group),
                  systemName
                    ? t('atlas.source.notAvailableFor', { system: systemName })
                    : undefined,
                )}
              </div>
            ))}
          </div>
          <p className="pt-2 text-[0.625rem] leading-relaxed text-ink-faint">
            {t('atlas.source.footnote')}
          </p>
            </>
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}
