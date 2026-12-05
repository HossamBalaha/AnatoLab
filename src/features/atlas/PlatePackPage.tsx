import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PagePrintButton } from '@/components/common/PagePrint'
import { SkeletonCard } from '@/components/common/skeleton/SkeletonLoader'
import { loadFigures } from '@/content/loader'
import type { FigureMeta } from '@/components/common/FigureViewer'
import { loadDiagramManifest, diagramsForSystem, diagramFileUrl, type RealDiagram } from '@/lib/diagrams'
import { ageAllowsSensitive, useAgeGateStore } from '@/stores/ageGate'
import { SYSTEMS, isSystemId, type SystemId } from '@/lib/utils'
import { useThemeStore } from '@/stores/theme'

/**
 * PlatePackPage — the printable atlas plate pack (PLATE-PACK-01): a
 * print-optimized, one-plate-per-page document of a system's real study
 * plates — the photographic figures plus the medical illustrations — every
 * plate carrying its title, full credit, license and the original source
 * URL, exactly like a dissection-guide plate pack. The plates hot-link
 * from their original websites (nothing is stored in the repo — the same
 * IMG-HL contract every figure surface honors); the browser's own
 * print-to-PDF renders the final artifact through the print stylesheet
 * (page breaks between plates, app chrome hidden, URLs kept visible so a
 * printed pack stays attributable).
 */
export function PlatePackPage() {
  const { system } = useParams()
  const { t } = useTranslation()
  const adultAge = ageAllowsSensitive(useAgeGateStore((s) => s.age))
  const theme = useThemeStore((s) => s.theme)
  const [figures, setFigures] = useState<FigureMeta[] | null>(null)
  const [diagrams, setDiagrams] = useState<RealDiagram[] | null>(null)

  const all = system === 'all' || system == null
  const valid: SystemId | 'all' = all ? 'all' : isSystemId(system) ? (system as SystemId) : 'skeletal'

  useEffect(() => {
    let alive = true
    void loadFigures().then((list) => {
      if (alive) setFigures(list ?? [])
    })
    void loadDiagramManifest()
      .then(() => {
        if (alive) setDiagrams(all ? [] : diagramsForSystem(valid as string))
      })
      .catch(() => {
        if (alive) setDiagrams([])
      })
    return () => {
      alive = false
    }
  }, [valid, all])

  // the pack's plates — the system's photographic figures (age-gated),
  // then its medical illustrations; whole-body packs carry every system's
  // figures in canonical order with section pages between them
  const sections = useMemo(() => {
    if (figures == null) return null
    const figs = figures.filter((f) => (all ? true : f.systems?.includes(valid as string)))
      .filter((f) => adultAge || !f.systems?.includes('reproductive'))
    if (!all) {
      return [{ system: valid as string, figures: figs, diagrams: diagrams ?? [] }]
    }
    const bySystem = new Map<string, { figures: FigureMeta[]; diagrams: RealDiagram[] }>()
    for (const f of figs) {
      for (const s of f.systems ?? []) {
        const cur = bySystem.get(s) ?? { figures: [], diagrams: [] }
        cur.figures.push(f)
        bySystem.set(s, cur)
      }
    }
    return SYSTEMS.filter((s) => bySystem.has(s)).map((s) => ({ system: s, ...bySystem.get(s)! }))
  }, [figures, diagrams, valid, all, adultAge])

  // auto-fire the print dialog once everything is staged? No — the explicit
  // Print button keeps the student in control (the header explains the pack)
  const plateCount = useMemo(
    () => (sections ?? []).reduce((a, s) => a + s.figures.length + s.diagrams.length, 0),
    [sections],
  )
  const packDate = useMemo(() => new Date().toISOString().slice(0, 10), [])

  return (
    <section className="mx-auto max-w-4xl px-4 py-8 print:max-w-none print:p-0 sm:px-6">
      {/* ——— the pack header — hidden when printing (the printed pack has its
          own title block) ——— */}
      <div className="flex flex-wrap items-center gap-2 print:hidden" data-testid="plate-pack">
        <Link to={all ? '/atlas/body' : `/atlas/${valid}`} className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5">
          <ArrowLeft className="size-3.5" aria-hidden />
          {t('atlas.plates.backToAtlas')}
        </Link>
        <h1 className="text-2xl font-black tracking-tight">{t('atlas.plates.title')}</h1>
        <span className="font-mono text-sm font-bold tabular-nums text-ink-faint">
          {plateCount > 0 ? t('atlas.plates.plateCount', { count: plateCount }) : ''}
        </span>
        {/* PAGE-PRINT-01: the universal print affordance joins the pack's
            own plate print — the page header prints (→ Save as PDF) too */}
        <span className="ml-auto flex items-center gap-2">
          <PagePrintButton disabled={sections == null || plateCount === 0} />
        </span>
        <Button
          variant="soft"
          size="sm"
          className="gap-1.5"
          disabled={sections == null || plateCount === 0}
          onClick={() => window.print()}
          aria-label={t('atlas.plates.printA11y')}
          title={t('atlas.plates.printHint')}
        >
          <Printer className="size-4" aria-hidden />
          {t('atlas.plates.print')}
        </Button>
      </div>
      <p className="max-w-2xl pt-2 text-sm text-ink-soft print:hidden">
        {t('atlas.plates.blurb', { system: all ? t('atlas.plates.wholeBody') : (valid as string).replace(/-/g, ' ') })}
      </p>

      {/* ——— the pack itself — the printed document ——— */}
      {sections == null ? (
        <div className="grid gap-3 pt-6 sm:grid-cols-2 print:hidden">
          <SkeletonCard media mediaHeight={320} rows={2} />
          <SkeletonCard media mediaHeight={320} rows={2} />
        </div>
      ) : plateCount === 0 ? (
        <div className="grid min-h-[300px] place-items-center rounded-2xl border border-dashed border-line bg-surface/60 text-center print:hidden">
          <p className="text-sm font-semibold text-ink-soft">{t('figures.none')}</p>
        </div>
      ) : (
        <article
          className="al-platepack grid gap-6 pt-6 print:gap-0"
          data-plates={plateCount}
          data-theme={theme}
        >
          {/* the printed title block — page 1 of the pack */}
          <header className="al-platepack-cover border-b-2 border-ink pb-4 text-center print:break-after-page">
            <h2 className="m-0 text-3xl font-black uppercase tracking-wide">AnatoLab</h2>
            <p className="m-0 pt-1 text-lg font-bold">
              {t('atlas.plates.coverTitle', {
                system: all ? t('atlas.plates.wholeBody') : (valid as string).replace(/-/g, ' '),
              })}
            </p>
            <p className="m-0 pt-2 text-xs font-semibold uppercase tracking-widest text-ink-faint">
              {packDate} · {t('atlas.plates.coverCount', { count: plateCount })} · {t('atlas.plates.coverNote')}
            </p>
          </header>

          {sections.map((sec) => (
            <div key={sec.system} className="contents">
              {sections.length > 1 && (
                <h3 className="border-b border-ink/40 pb-1 pt-4 text-sm font-black uppercase tracking-widest print:break-after-page">
                  {sec.system.replace(/-/g, ' ')}
                </h3>
              )}
              {sec.figures.map((f) => (
                <figure key={`fig-${f.id}`} className="al-plate m-0 grid gap-2 print:break-after-page">
                  <figcaption className="text-base font-bold leading-tight">{f.title}</figcaption>
                  <img
                    src={f.url}
                    alt={f.title}
                    crossOrigin="anonymous"
                    className="mx-auto max-h-[60vh] w-auto max-w-full rounded-lg border border-line bg-surface object-contain print:max-h-[62vh] print:rounded-none"
                  />
                  <figcaption className="text-[0.625rem] leading-relaxed text-ink-faint">
                    {t('figures.credit')}: {f.credit} · {f.license} · {f.sourceName} ·{' '}
                    <span className="break-all font-mono">{f.sourceUrl}</span>
                  </figcaption>
                </figure>
              ))}
              {sec.diagrams.map((d) => (
                <figure key={`dia-${d.id}`} className="al-plate m-0 grid gap-2 print:break-after-page">
                  <figcaption className="text-base font-bold leading-tight">{d.title}</figcaption>
                  <img
                    src={diagramFileUrl(d)}
                    alt={d.title}
                    crossOrigin="anonymous"
                    className="mx-auto max-h-[60vh] w-auto max-w-full rounded-lg border border-line bg-surface object-contain print:max-h-[62vh] print:rounded-none"
                  />
                  <figcaption className="text-[0.625rem] leading-relaxed text-ink-faint">
                    {t('figures.credit')}: {d.credit} · {d.license} · {d.sourceName} ·{' '}
                    <span className="break-all font-mono">{d.sourceUrl}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          ))}
        </article>
      )}
    </section>
  )
}
