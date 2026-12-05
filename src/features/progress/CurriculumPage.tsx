import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, ClipboardList, Compass, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { SkeletonCard } from '@/components/common/skeleton/SkeletonLoader'
import { Tip } from '@/components/ui/tooltip'
import { toast } from 'sonner'
import { ensureSearchIndex } from '@/content/loader'
import { loadPhysioIndex } from '@/features/physiology/labCards'
import {
  clearCurriculum, coverageOf, coverageToCsv, loadCurriculum,
  parseCurriculum, saveCurriculum, type CurriculumCoverage, type CurriculumItem,
} from '@/lib/curriculum'
import { buildGapReport, type GapLab, type GapStructure } from '@/lib/curriculumGap'
import { downloadTextFile } from '@/lib/srsExport'
import { useProgressStore } from '@/stores/progress'
import { cn, pascalLabel } from '@/lib/utils'
import { PagePrintButton } from '@/components/common/PagePrint'

/**
 * CurriculumPage — the AAMC-style curriculum import + coverage report
 * (CURR-01). Instructors import their competency mapping (CSV or JSON);
 * every row resolves against the app's own content index (structures and
 * lab topics), and the report shows each competency's COVERAGE from the
 * student's own mastery and lab history — the honest "how much of the
 * curriculum has this student actually touched" ledger. The coverage
 * table exports as CSV for the instructor's records, and the gap
 * analyzer card (CURR-09) recommends the labs and structures that close
 * every uncovered competency.
 */
export function CurriculumPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<CurriculumItem[]>(() => loadCurriculum())
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [index, setIndex] = useState<{
    rows: { sid: string; system: string; name: string }[]
    labs: string[]
    bySystem: Record<string, string[]>
  } | null>(null)
  const mastery = useProgressStore((s) => s.mastery)
  const completedLabs = useProgressStore((s) => s.completedLabs)

  // the content index (structures) + the lab topic registry — one shared
  // cached fetch each; the coverage resolution needs both
  useEffect(() => {
    let alive = true
    void ensureSearchIndex().then(async (rows) => {
      const idx = await loadPhysioIndex()
      if (!alive) return
      setIndex({
        rows: rows.map((r) => ({ sid: r.sid, system: r.system, name: r.name })),
        labs: idx?.topics ?? [],
        bySystem: idx?.bySystem ?? {},
      })
    })
    return () => {
      alive = false
    }
  }, [])

  // every curriculum row's resolved coverage
  const coverage: CurriculumCoverage[] | null = useMemo(() => {
    if (index == null) return null
    return items.map((item) => coverageOf(item, index.rows, index.labs, mastery, completedLabs))
  }, [items, index, mastery, completedLabs])

  const totalMapped = useMemo(() => (coverage ?? []).reduce((a, c) => a + c.resolved.length, 0), [coverage])
  const totalCovered = useMemo(() => (coverage ?? []).reduce((a, c) => a + c.covered, 0), [coverage])
  const overallPct = totalMapped > 0 ? Math.round((totalCovered / totalMapped) * 100) : 0

  // the gap analyzer report — the same shared index reshaped into the
  // analyzer's lab/structure registries, so every competency not yet
  // fully covered carries its recommended next steps; recomputed as the
  // student's mastery closes gaps
  const gapReport = useMemo(() => {
    if (coverage == null || index == null) return null
    const labSystem = new Map<string, string>()
    for (const [system, topics] of Object.entries(index.bySystem)) {
      for (const topic of topics) labSystem.set(topic, system)
    }
    const labs: GapLab[] = index.labs.map((topic) => ({
      id: topic,
      title: pascalLabel(topic),
      system: labSystem.get(topic) ?? 'overview',
    }))
    const structures: GapStructure[] = index.rows.map((r) => ({
      sid: r.sid,
      name: r.name,
      system: r.system,
    }))
    return buildGapReport(coverage, labs, structures)
  }, [coverage, index])

  return (
    <section className="mx-auto max-w-4xl px-4 py-8 sm:px-6" data-testid="curriculum-page">
      {/* ——— the header ——— */}
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/progress" className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5">
          <ArrowLeft className="size-3.5" aria-hidden />
          {t('curriculum.backToProgress')}
        </Link>
        <h1 className="text-2xl font-black tracking-tight">{t('curriculum.title')}</h1>
        <span className="ml-auto flex items-center gap-1.5">
          {/* PAGE-PRINT-01: the curriculum report prints (→ Save as PDF) */}
          <PagePrintButton />
          <Tip label={t('curriculum.import')} hint={t('curriculum.importHint')}>
            <Button variant="soft" size="sm" className="gap-1.5" onClick={() => fileRef.current?.click()}>
              <Upload className="size-4" aria-hidden />
              {t('curriculum.import')}
            </Button>
          </Tip>
          {coverage != null && coverage.length > 0 && (
            <Tip label={t('curriculum.export')} hint={t('curriculum.exportHint')}>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  downloadTextFile(`anatolab-curriculum-${new Date().toISOString().slice(0, 10)}.csv`, coverageToCsv(coverage))
                  toast.success(t('curriculum.exported', { count: coverage.length }))
                }}
              >
                <ClipboardList className="size-4" aria-hidden />
                {t('curriculum.export')}
              </Button>
            </Tip>
          )}
        </span>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.json,text/csv,application/json"
          className="hidden"
          aria-hidden
          tabIndex={-1}
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (file == null) return
            try {
              const text = await file.text()
              const parsed = parseCurriculum(text)
              if (parsed.length === 0) {
                toast.error(t('curriculum.parseEmpty'))
                return
              }
              saveCurriculum(parsed)
              setItems(parsed)
              toast.success(t('curriculum.imported', { count: parsed.length }))
            } catch {
              toast.error(t('curriculum.parseFailed'))
            } finally {
              e.target.value = ''
            }
          }}
        />
      </div>
      <p className="max-w-2xl pt-2 text-sm text-ink-soft">{t('curriculum.blurb')}</p>

      {/* ——— the overall coverage medallion ——— */}
      {coverage != null && coverage.length > 0 && (
        <div className="mt-5 grid gap-3 rounded-2xl border border-primary/35 bg-surface p-4 shadow-card sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
          <div className="grid place-items-center">
            <div className="grid size-20 place-items-center rounded-full bg-primary-soft text-primary" aria-hidden>
              <span className="text-2xl font-black tabular-nums">{overallPct}%</span>
            </div>
          </div>
          <div className="grid gap-1.5">
            <p className="m-0 text-sm font-bold text-ink">
              {t('curriculum.overall', { competencies: coverage.length, covered: totalCovered, total: totalMapped })}
            </p>
            <Progress value={overallPct} aria-label={t('curriculum.overallA11y')} />
            <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">{t('curriculum.overallNote')}</p>
          </div>
        </div>
      )}

      {/* ——— the table ——— */}
      {items.length === 0 ? (
        <div className="mt-5 grid min-h-[280px] place-items-center rounded-2xl border border-dashed border-line bg-surface/60 text-center">
          <div className="grid justify-center gap-2 p-6">
            <ClipboardList className="mx-auto size-8 text-ink-faint" aria-hidden />
            <p className="text-sm font-bold text-ink-soft">{t('curriculum.emptyTitle')}</p>
            <p className="max-w-md text-xs leading-relaxed text-ink-faint">{t('curriculum.emptyBody')}</p>
            <code className="mx-auto mt-1 max-w-md rounded-lg border border-line bg-surface-2/60 px-2 py-1.5 text-left font-mono text-[0.625rem] text-ink-faint">
              code,competency,system,items<br />
              1.1.2,Explain the sliding-filament mechanism,muscular,sarcomere;muscle-contraction<br />
              2.4.1,Trace the cardiac cycle,cv,cycle
            </code>
          </div>
        </div>
      ) : coverage == null ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <SkeletonCard rows={3} />
          <SkeletonCard rows={3} />
        </div>
      ) : (
        <Card className="mt-5">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">{t('curriculum.tableTitle')}</CardTitle>
            <Tip label={t('curriculum.clear')} hint={t('curriculum.clearHint')}>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  clearCurriculum()
                  setItems([])
                  toast.success(t('curriculum.cleared'))
                }}
              >
                <Trash2 className="size-3.5" aria-hidden />
                {t('curriculum.clear')}
              </Button>
            </Tip>
          </CardHeader>
          <CardContent className="grid gap-2">
            {coverage.map((c) => {
              const pct = c.resolved.length > 0 ? Math.round((c.covered / c.resolved.length) * 100) : 0
              return (
                <div
                  key={c.item.code}
                  className="grid gap-1.5 rounded-xl border border-line-soft bg-surface-2/40 p-3"
                  data-testid="curriculum-row"
                >
                  <p className="m-0 flex flex-wrap items-baseline gap-2">
                    <span className="rounded-full bg-primary-soft px-2 py-0.5 font-mono text-[0.625rem] font-black text-primary">
                      {c.item.code}
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-semibold text-ink">{c.item.competency}</span>
                    <span
                      className={cn(
                        'font-mono text-[0.625rem] font-black tabular-nums',
                        pct >= 70 ? 'text-primary' : pct >= 30 ? 'text-amber' : 'text-ink-faint',
                      )}
                    >
                      {c.covered}/{c.resolved.length}
                    </span>
                  </p>
                  <Progress value={pct} aria-label={t('curriculum.rowA11y', { code: c.item.code })} />
                  <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
                    {t('curriculum.rowMapped', {
                      system: c.item.system ?? t('curriculum.systemAll'),
                      count: c.resolved.length,
                    })}
                    {c.item.items[0] === '*' ? ` · ${t('curriculum.rowWholeSystem')}` : ''}
                  </p>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}

      {/* ——— the gap analyzer ——— */}
      {items.length > 0 && (
        <Card className="mt-5" data-testid="curriculum-gap">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-1.5 text-base">
              <Compass className="size-4" aria-hidden />
              {t('curriculum.gapTitle')}
            </CardTitle>
            {gapReport != null && (
              <span className="font-mono text-[0.625rem] font-black tabular-nums text-ink-faint">
                {gapReport.coveragePercent}%
              </span>
            )}
          </CardHeader>
          <CardContent className="grid gap-3">
            {gapReport == null ? (
              <SkeletonCard rows={2} />
            ) : gapReport.uncoveredCompetencies.length === 0 ? (
              <div className="grid place-items-center gap-1 rounded-xl border border-dashed border-line bg-surface-2/40 p-4 text-center">
                <CheckCircle2 className="size-6 text-primary" aria-hidden />
                <p className="m-0 text-sm font-bold text-ink-soft">{t('curriculum.gapEmptyTitle')}</p>
                <p className="m-0 max-w-md text-xs leading-relaxed text-ink-faint">
                  {t('curriculum.gapEmptyBody')}
                </p>
              </div>
            ) : (
              <>
                <p className="m-0 text-sm font-bold text-ink">
                  {t('curriculum.gapSummary', {
                    pct: gapReport.coveragePercent,
                    count: gapReport.uncoveredCompetencies.length,
                    total: gapReport.totalCompetencies,
                  })}
                </p>
                {gapReport.uncoveredCompetencies.map((gap) => (
                  <div
                    key={gap.id}
                    className="grid gap-2 rounded-xl border border-line-soft bg-surface-2/40 p-3"
                    data-testid="curriculum-gap-row"
                  >
                    <p className="m-0 flex flex-wrap items-baseline gap-2">
                      <span className="rounded-full bg-primary-soft px-2 py-0.5 font-mono text-[0.625rem] font-black text-primary">
                        {gap.id}
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-semibold text-ink">{gap.title}</span>
                      <span className="font-mono text-[0.625rem] font-black tabular-nums text-amber">
                        {t('curriculum.gapMissing', { count: gap.missingCount })}
                      </span>
                    </p>
                    {gap.recommendedLabs.length > 0 && (
                      <div className="grid gap-1">
                        <p className="m-0 text-[0.625rem] font-bold uppercase tracking-wide text-ink-faint">
                          {t('curriculum.gapLabs')}
                        </p>
                        {gap.recommendedLabs.map((lab) => (
                          <Link
                            key={lab.id}
                            to={`/physiology/${lab.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 transition-colors hover:border-primary/60"
                            data-testid="curriculum-gap-lab"
                          >
                            <span className="text-xs font-bold text-ink">{lab.title}</span>
                            <span className="min-w-0 flex-1 text-[0.625rem] leading-relaxed text-ink-faint">
                              {lab.reason}
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                    {gap.recommendedStructures.length > 0 && (
                      <div className="grid gap-1">
                        <p className="m-0 text-[0.625rem] font-bold uppercase tracking-wide text-ink-faint">
                          {t('curriculum.gapStructures')}
                        </p>
                        {gap.recommendedStructures.map((st) => (
                          <Link
                            key={st.sid}
                            to={`/atlas/${st.system}/${st.sid}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 transition-colors hover:border-primary/60"
                            data-testid="curriculum-gap-structure"
                          >
                            <span className="text-xs font-bold text-ink">{st.name}</span>
                            <span className="min-w-0 flex-1 text-[0.625rem] leading-relaxed text-ink-faint">
                              {st.reason}
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                    {gap.recommendedLabs.length === 0 && gap.recommendedStructures.length === 0 && (
                      <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
                        {t('curriculum.gapNoRecs')}
                      </p>
                    )}
                  </div>
                ))}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </section>
  )
}
