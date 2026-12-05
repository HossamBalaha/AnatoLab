import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, PencilLine, Search, Stethoscope } from 'lucide-react'
import { FadeIn } from '@/components/common/Transitions'
import { ClinicalPanel } from '@/features/atlas/components/ClinicalPanel'
import { CASES } from '@/features/atlas/cases'
import { loadAuthoredCases } from '@/features/atlas/authoredCases'
import { ensureSearchIndex, loadSystem } from '@/content/loader'
import { SYSTEM_ICONS } from '@/features/atlas/components/SystemNav'
import type { Structure } from '@/types/content'
import { cn } from '@/lib/utils'

/**
 * ClinicalPage — the applied reading's own home. The old atlas Clinical tab
 * carried three unrelated things inside a workspace tab; this page collects
 * them into one dedicated study surface:
 *
 *  - the clinical reader: every structure's bedside pearls (the viva
 *    self-test console, related chips, physiology deep links) — reachable
 *    for ANY structure through the search field or the classic starters,
 *    not only the one picked on a 3D canvas;
 *  - the walk-the-patient case desk: every case card deep-links straight
 *    into the live 3D atlas with that case already running
 *    (?study=case&case=…) — the localization still needs the canvas;
 *  - the instructor's authoring desk, one click away on the atlas.
 */

/** Six bedside-classic starter structures — the reading page's defaults. */
const CLINICAL_STARTERS: { sid: string; system: string }[] = [
  { sid: 'left-ventricle', system: 'cardiovascular' },
  { sid: 'lungs', system: 'respiratory' },
  { sid: 'liver', system: 'digestive' },
  { sid: 'kidney', system: 'urinary' },
  { sid: 'cerebrum', system: 'nervous' },
  { sid: 'stomach', system: 'digestive' },
]

export function ClinicalPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  // the structure the reader carries — the ?structure= param (deep-linkable),
  // defaulting to the first starter
  const activeSid = searchParams.get('structure') ?? CLINICAL_STARTERS[0]!.sid

  const [structure, setStructure] = useState<Structure | null>(null)
  const [structureSystem, setStructureSystem] = useState<string | null>(null)
  const [structureLoading, setStructureLoading] = useState(true)
  // the search field over the full structure index (loads every bundle once,
  // cached — the same index the global search palette rides)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState<{ sid: string; system: string; name: string; latin: string }[] | null>(null)

  // the full search index — loaded lazily on first focus (best-effort)
  useEffect(() => {
    let alive = true
    void ensureSearchIndex().then((rows) => {
      if (!alive) return
      setIndex(rows.map((r) => ({ sid: r.sid, system: r.system, name: r.name, latin: r.latin })))
    })
    return () => {
      alive = false
    }
  }, [])

  // the active structure resolves through its system bundle (cached loads)
  useEffect(() => {
    let alive = true
    setStructureLoading(true)
    const row = (index ?? []).find((r) => r.sid === activeSid)
    const system = row?.system ?? CLINICAL_STARTERS.find((s) => s.sid === activeSid)?.system
    void loadSystem((system ?? 'cardiovascular') as never)
      .then((b) => {
        if (!alive) return
        const found = b?.anatomy.structures.find((s) => s.id === activeSid) ?? null
        setStructure(found)
        setStructureSystem(b?.system ?? system ?? null)
      })
      .catch(() => {
        if (alive) setStructure(null)
      })
      .finally(() => {
        if (alive) setStructureLoading(false)
      })
    return () => {
      alive = false
    }
  }, [activeSid, index])

  const pickStructure = (sid: string) => {
    setQuery('')
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('structure', sid)
        return next
      },
      { replace: true },
    )
  }

  // the search results — capped at 8, name/latin substring match
  const results = useMemo(() => {
    if (index == null) return []
    const q = query.trim().toLowerCase()
    if (q.length < 2) return []
    return index
      .filter((r) => r.name.toLowerCase().includes(q) || r.latin.toLowerCase().includes(q))
      .slice(0, 8)
  }, [index, query])

  // the case deck — the shipped bank + the instructor's local bundles
  const deck = useMemo(() => [...CASES, ...loadAuthoredCases()], [])

  return (
    <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* ——— hero ——— */}
      <FadeIn className="grid gap-2">
        <h1 className="flex flex-wrap items-center gap-3 text-3xl font-black tracking-tight">
          <span className="grid size-11 place-items-center rounded-2xl bg-primary-soft text-primary" aria-hidden>
            <Stethoscope className="size-6" />
          </span>
          {t('clinical.pageTitle')}
        </h1>
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-ink-soft sm:text-base">
          {t('clinical.pageHint')}
        </p>
      </FadeIn>

      {/* ——— the clinical reader ——— */}
      <div className="grid gap-3 pt-8">
        <h2 className="text-xs font-black uppercase tracking-wider text-ink-faint">
          {t('clinical.readTitle')}
        </h2>

        {/* the structure finder — the classic starters + a search field */}
        <div className="grid gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('clinical.findStructure')}
              aria-label={t('clinical.findStructure')}
              className="al-in h-11 w-full rounded-2xl border border-line bg-surface pl-10 pr-4 text-sm text-ink placeholder:text-ink-faint/80"
            />
            {results.length > 0 && (
              <ul className="absolute inset-x-0 top-full z-20 mt-1.5 grid max-h-72 gap-0.5 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-card">
                {results.map((r) => (
                  <li key={r.sid}>
                    <button
                      type="button"
                      onClick={() => pickStructure(r.sid)}
                      className="flex w-full items-baseline gap-2 rounded-xl px-3 py-2 text-start transition-colors hover:bg-surface-2"
                    >
                      <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">{r.name}</span>
                      <span className="shrink-0 truncate text-xs italic text-ink-faint">{r.latin}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {query.trim().length >= 2 && results.length === 0 && index != null && (
              <p className="absolute inset-x-0 top-full z-20 m-0 mt-1.5 rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-xs text-ink-faint shadow-card">
                {t('clinical.findEmpty')}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {CLINICAL_STARTERS.map(({ sid }) => {
              const on = activeSid === sid
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => pickStructure(sid)}
                  aria-pressed={on}
                  className={cn(
                    'rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors',
                    on
                      ? 'border-primary/50 bg-primary-soft text-primary'
                      : 'border-line bg-surface text-ink-soft hover:border-primary hover:text-primary',
                  )}
                >
                  {t(`atlas.clinicalStarters.items.${sid}.label`)}
                </button>
              )
            })}
          </div>
        </div>

        {/* the reading panel — the same clinical console the atlas carried */}
        {structure != null && structureSystem != null ? (
          <FadeIn className="grid">
            <ClinicalPanel
              key={structure.id}
              structure={structure}
              system={structureSystem as never}
              onJump={(sid) => pickStructure(sid)}
              allowCrossSystem
            />
          </FadeIn>
        ) : structureLoading ? (
          <p className="m-0 p-4 text-sm text-ink-faint">{t('common.loading')}</p>
        ) : (
          <p className="m-0 p-4 text-sm text-ink-faint">{t('clinical.readerEmpty')}</p>
        )}
      </div>

      {/* ——— the walk-the-patient case desk ——— */}
      <div className="grid gap-3 pt-10">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="grid gap-1">
            <h2 className="text-xs font-black uppercase tracking-wider text-ink-faint">
              {t('clinical.casesTitle')}
            </h2>
            <p className="m-0 text-xs text-ink-faint">{t('clinical.casesHint')}</p>
          </div>
          {/* the instructor's desk — authoring opens on the Overview tab
              where the case's circuit and structures live beside the 3D body */}
          <Link
            to="/overview?study=author"
            className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
          >
            <PencilLine className="size-3.5" aria-hidden />
            {t('atlas.caseEditorStart')}
          </Link>
        </div>
        <FadeIn className="grid gap-2.5 sm:grid-cols-2">
          {deck.map((c) => {
            const Icon = SYSTEM_ICONS[c.system as keyof typeof SYSTEM_ICONS] ?? Stethoscope
            return (
              <Link
                key={c.id}
                to={`/overview?study=case&case=${c.id}`}
                onClick={(e) => {
                  // same-tab navigation keeps the reading context; new-tab
                  // stays available through the browser's own affordance
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return
                  e.preventDefault()
                  navigate(`/overview?study=case&case=${c.id}`)
                }}
                className="group grid content-start gap-2 rounded-2xl border border-line bg-surface p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-card"
                data-testid={`clinical-case-${c.id}`}
              >
                <span className="flex items-center gap-2 text-[0.625rem] font-black uppercase tracking-wide text-ink-faint">
                  <Icon className="size-3.5 text-primary" aria-hidden />
                  {c.system.replace(/-/g, ' ')}
                </span>
                <span className="text-sm font-black leading-snug text-ink">{c.title}</span>
                <span className="line-clamp-3 text-xs leading-relaxed text-ink-soft">{c.presentation}</span>
                <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-primary transition-colors group-hover:text-accent">
                  {t('clinical.walkCase')}
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </span>
              </Link>
            )
          })}
        </FadeIn>
      </div>
    </section>
  )
}
