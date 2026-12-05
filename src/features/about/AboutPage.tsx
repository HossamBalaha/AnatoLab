import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { LinkNewTab } from '@/components/common/LinkNewTab'
import {
  BookOpen, Boxes, Brain, Coffee, ExternalLink, FileText, GraduationCap, Image,
  Info, LineChart, PenTool, ShieldCheck, Sparkles, TriangleAlert,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BrandMark } from '@/components/layout/BrandMark'
import { PagePrintButton } from '@/components/common/PagePrint'
import type { FigureMeta } from '@/components/common/FigureViewer'
import { loadFigures } from '@/content/loader'
import { asset } from '@/lib/utils'

const AUTHOR = {
  name: 'Hossam Magdy Balaha',
  url: 'https://hossambalaha.github.io/',
  repo: 'https://github.com/HossamBalaha',
  coffee: 'https://www.buymeacoffee.com/hossammbalaha',
}

const BODY_PARTS3D_URL = 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html'

/** One attribution card — the scannable source unit: name, description,
 *  license badge and the external link, for the Sources & Attribution tab. */
function AttributionCard({
  title,
  children,
  license,
  url,
  urlLabel,
  icon,
}: {
  title: string
  children: React.ReactNode
  license: string
  url: string
  urlLabel: string
  icon: React.ReactNode
}) {
  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-primary/50">
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-black tracking-tight text-ink">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary" aria-hidden>
            {icon}
          </span>
          <span className="min-w-0">{title}</span>
        </span>
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary-soft/60 px-2 py-0.5 text-[0.625rem] font-black uppercase tracking-wide text-primary"
          title={`${title} — ${license}`}
        >
          <ShieldCheck className="size-3" aria-hidden />
          {license}
        </span>
      </div>
      <p className="m-0 text-sm leading-relaxed text-ink-soft">{children}</p>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex w-fit items-center gap-1 text-xs font-bold text-primary transition-colors hover:text-accent"
      >
        {urlLabel}
        <ExternalLink className="size-3" aria-hidden />
      </a>
    </div>
  )
}

/** One numbered section of the full disclaimer — the scannable legal unit
 *  the footer's "Read the full disclaimer" link lands on. */
function DisclaimerSection({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5 rounded-2xl border border-line bg-surface p-4">
      <h3 className="m-0 flex items-baseline gap-2 text-sm font-black tracking-tight text-ink">
        <span className="grid size-6 shrink-0 translate-y-0.5 place-items-center rounded-full bg-primary-soft text-[0.6875rem] font-black text-primary">
          {n}
        </span>
        {title}
      </h3>
      <p className="m-0 text-[13px] leading-relaxed text-ink-soft">{children}</p>
    </div>
  )
}

export function AboutPage() {
  const { t } = useTranslation()
  // the tab is the ?tab= param (about | sources | disclaimer) so the footer's
  // "Read the full disclaimer" link deep-links straight to the disclaimer
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const activeTab = tabParam === 'sources' || tabParam === 'disclaimer' ? tabParam : 'about'
  const [figures, setFigures] = useState<FigureMeta[]>([])
  // true when the shared manifest fetch failed — the sources table says so
  // instead of showing "Loading…" forever
  const [figuresFailed, setFiguresFailed] = useState(false)
  // live content counters so the prose never drifts from the shipped data
  const [structures, setStructures] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    // the figures table rides the ONE shared cached manifest fetch (loader.ts)
    // — no second direct hit on data/figures.json from this page
    loadFigures().then((list) => {
      if (!alive) return
      if (list == null) {
        setFiguresFailed(true)
        return
      }
      setFigures(list)
    })
    fetch(asset('data/stats.json'))
      .then((r) => r.json())
      .then((s: { structures?: number }) => {
        if (alive && typeof s.structures === 'number') setStructures(s.structures)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  /** the platform capabilities grid — the four pillars the app ships. */
  const capabilities = [
    { Icon: Boxes, key: 'capAtlas' },
    { Icon: LineChart, key: 'capLabs' },
    { Icon: Brain, key: 'capCards' },
    { Icon: FileText, key: 'capReports' },
  ] as const

  return (
    <section className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-black tracking-tight">{t('about.title')}</h1>
        {/* PAGE-PRINT-01: the about & credits sheet prints (→ Save as PDF) */}
        <PagePrintButton />
      </div>

      {/* ——— the editorial header — the brand mark, mission and identity —— */}
      <div className="mt-4 grid gap-4 rounded-2xl border border-line bg-surface shadow-card sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:p-5 p-4">
        <div className="mx-auto grid place-items-center sm:mx-0">
          <BrandMark className="size-24 text-primary" />
        </div>
        <div className="grid gap-1.5">
          <p className="m-0 text-base font-black leading-snug tracking-tight text-ink">
            {t('about.mission')}
          </p>
          <p className="m-0 text-sm leading-relaxed text-ink-soft">{t('about.missionBody')}</p>
          <div className="flex flex-wrap items-center gap-2 pt-1.5 text-[0.6875rem] font-bold text-ink-faint">
            <span className="rounded-full border border-primary/30 bg-primary-soft/60 px-2 py-0.5 text-primary">
              {t('about.localFirst')}
            </span>
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setSearchParams(v === 'about' ? {} : { tab: v }, { replace: true })} className="pt-6">
        {/* the tab bar redesigned in the app's own instrument language (the
            al-lab-switch bed the physiology view switcher rides): a centered
            segmented switch of icon-led triggers — the active pill carries the
            primary fill, the sources trigger its live count chip — instead of
            the plain grey default tabs */}
        <TabsList
          aria-label={t('about.title')}
          className="h-auto w-auto justify-center gap-1.5 rounded-2xl border border-line/70 bg-bg-soft p-1.5"
        >
          <TabsTrigger
            value="about"
            className="group h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold capitalize shadow-none transition-all data-[state=active]:bg-primary-soft data-[state=active]:text-primary"
          >
            <span
              aria-hidden
              className="grid size-6 place-items-center rounded-lg bg-surface-2 text-ink-faint transition-colors group-data-[state=active]:bg-primary group-data-[state=active]:text-primary-ink"
            >
              <Info className="size-3.5" />
            </span>
            {t('about.tabAbout')}
          </TabsTrigger>
          <TabsTrigger
            value="sources"
            className="group h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold capitalize shadow-none transition-all data-[state=active]:bg-primary-soft data-[state=active]:text-primary"
          >
            <span
              aria-hidden
              className="grid size-6 place-items-center rounded-lg bg-surface-2 text-ink-faint transition-colors group-data-[state=active]:bg-primary group-data-[state=active]:text-primary-ink"
            >
              <ShieldCheck className="size-3.5" />
            </span>
            {t('about.tabSources')}
            {figures.length > 0 && (
              <span
                className={
                  'rounded-full px-1.5 py-0.5 font-mono text-[0.625rem] font-black tabular-nums ' +
                  (figuresFailed ? 'bg-accent-soft text-accent' : 'bg-primary-soft text-primary')
                }
                title={figuresFailed ? t('common.error') : t('about.srcFiguresTitle')}
              >
                {figures.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger
            value="disclaimer"
            className="group h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold capitalize shadow-none transition-all data-[state=active]:bg-primary-soft data-[state=active]:text-primary"
          >
            <span
              aria-hidden
              className="grid size-6 place-items-center rounded-lg bg-surface-2 text-ink-faint transition-colors group-data-[state=active]:bg-primary group-data-[state=active]:text-primary-ink"
            >
              <TriangleAlert className="size-3.5" />
            </span>
            {t('about.tabDisclaimer')}
          </TabsTrigger>
        </TabsList>

        {/* —————————— About tab —————————— */}
        <TabsContent value="about" className="grid gap-3 pt-4">
          {/* the capabilities grid — the four shipped pillars */}
          <Card className="overflow-hidden">
            <CardHeader className="p-4">
              <CardTitle>{t('about.capabilitiesTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2.5 p-4 pt-0 sm:grid-cols-2">
              {capabilities.map(({ Icon, key }) => (
                <div key={key} className="grid gap-1.5 rounded-xl border border-line bg-surface-2/40 p-3">
                  <span className="flex items-center gap-2 text-sm font-bold text-ink">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary" aria-hidden>
                      <Icon className="size-4" />
                    </span>
                    {t(`about.${key}`)}
                  </span>
                  <p className="m-0 text-xs leading-relaxed text-ink-soft">{t(`about.${key}Desc`)}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4">
              <CardTitle>{t('about.uniqueTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 p-4 pt-0 text-sm leading-relaxed text-ink-soft">
              <p>{t('about.unique1')}</p>
              <ul className="grid list-disc gap-1 pl-5">
                <li>{t('about.uniqueLi1')}</li>
                <li>{t('about.uniqueLi2')}</li>
                <li>{t('about.uniqueLi3')}</li>
                <li>{t('about.uniqueLi4')}</li>
              </ul>
              <p>{t('about.uniqueOutro')}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4">
              <CardTitle>{t('about.coverageTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 text-sm leading-relaxed text-ink-soft">
              <p>{t('about.what2', { count: structures ?? 630 })}</p>
              <p className="pt-2">{t('about.coverage1')}</p>
              <p className="pt-2">{t('about.coverage2')}</p>
              <p className="pt-2 rounded-xl bg-surface-2/60 px-3 py-2 text-xs leading-relaxed">
                {t('about.editorialState')}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4">
              <CardTitle>{t('about.licenseTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 text-sm leading-relaxed text-ink-soft">
              <p>{t('about.license1')}</p>
              <p className="pt-2">
                {t('about.dataTitle')} — <Link to="/about" className="font-bold text-primary transition-colors hover:text-accent">{t('about.tabSources')}</Link>
              </p>
              <Separator className="my-3" />
              <p className="flex flex-wrap items-center gap-2">
                {t('about.repoPrompt')}
                <a
                  href={AUTHOR.repo}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 font-bold text-primary transition-colors hover:text-accent"
                >
                  GitHub
                  <ExternalLink className="size-3.5" />
                </a>
              </p>
              {/* the support line — an open-source project lives on its
                  community: the coffee link mirrors the repository's Sponsor
                  button (FUNDING.yml) so both paths lead to the same place */}
              <p className="flex flex-wrap items-center gap-2 pt-2">
                <Coffee className="size-4 shrink-0 text-amber" aria-hidden />
                {t('about.support')}
                <a
                  href={AUTHOR.coffee}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 font-bold text-primary transition-colors hover:text-accent"
                >
                  {t('about.supportLink')}
                  <ExternalLink className="size-3.5" />
                </a>
              </p>
              <p className="pt-2">
                {/* NEW-TAB-01: the tour into Progress opens in a new tab so
                    the reader keeps their place on this page */}
                <LinkNewTab to="/progress" className="font-bold text-primary transition-colors hover:text-accent">
                  {t('nav.progress')} →
                </LinkNewTab>
              </p>
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
              <div
                aria-hidden
                className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary text-xl font-black text-primary-ink"
              >
                HB
              </div>
              <div className="grid gap-1">
                <p className="text-lg font-black tracking-tight">{AUTHOR.name}</p>
                <p className="flex items-start gap-1.5 text-sm font-semibold text-ink-soft">
                  <GraduationCap className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{t('about.authorRole')}</span>
                </p>
                <p className="text-xs leading-relaxed text-ink-faint">{t('about.authorBio')}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1.5 text-sm">
                  <a
                    href={AUTHOR.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 font-bold text-primary transition-colors hover:text-accent"
                  >
                    {t('about.authorCv')}
                    <ExternalLink className="size-3.5" />
                  </a>
                  <a
                    href={AUTHOR.repo}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 font-bold text-primary transition-colors hover:text-accent"
                  >
                    GitHub
                    <ExternalLink className="size-3.5" />
                  </a>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* —————————— Sources & attribution tab —————————— */}
        <TabsContent value="sources" className="grid gap-3 pt-4">
          <Card>
            <CardHeader className="p-4">
              <CardTitle>{t('about.sourcesTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 text-sm leading-relaxed text-ink-soft">
              {t('about.sourcesIntro')}
            </CardContent>
          </Card>

          {/* the attribution cards — 3D datasets */}
          <p className="m-0 pt-2 text-xs font-black uppercase tracking-wider text-ink-faint">
            {t('about.srcModelsTitle')}
          </p>
          <div className="grid gap-2.5">
            <AttributionCard
              title="Z-Anatomy"
              license="CC BY-SA 4.0"
              url="https://www.z-anatomy.com/"
              urlLabel="z-anatomy.com"
              icon={<Sparkles className="size-4" aria-hidden />}
            >
              {t('about.attrZAnatomy')}
            </AttributionCard>
            <AttributionCard
              title="BodyParts3D / Anatomography (DBCLS)"
              license="CC BY-SA 2.1 JP"
              url={BODY_PARTS3D_URL}
              urlLabel="dbarchive.biosciencedbc.jp"
              icon={<Boxes className="size-4" aria-hidden />}
            >
              {t('about.attrBodyparts3d')}
            </AttributionCard>
            <AttributionCard
              title="Svitylo 3D Anatomy Atlas"
              license="CPAL-1.0 · data pending"
              url="https://svitylo.com/3d-anatomy-atlas"
              urlLabel="svitylo.com"
              icon={<Brain className="size-4" aria-hidden />}
            >
              {t('about.attrSvitylo')}
            </AttributionCard>
            <AttributionCard
              title="NIH 3D (3d.nih.gov)"
              license="Public Domain / CC BY"
              url="https://3d.nih.gov/"
              urlLabel="3d.nih.gov"
              icon={<ShieldCheck className="size-4" aria-hidden />}
            >
              {t('about.attrNih')}
            </AttributionCard>
            <AttributionCard
              title="OpenAnatomy & Sketchfab Medical"
              license="CC BY / CC0"
              url="https://openanatomy.hms.harvard.edu/"
              urlLabel="openanatomy.hms.harvard.edu"
              icon={<FileText className="size-4" aria-hidden />}
            >
              {t('about.attrOpenanatomy')}
            </AttributionCard>
          </div>

          {/* the attribution cards — texts, figures, diagrams */}
          <p className="m-0 pt-2 text-xs font-black uppercase tracking-wider text-ink-faint">
            {t('about.srcTextsTitle')}
          </p>
          <div className="grid gap-2.5">
            <AttributionCard
              title="OpenStax Anatomy & Physiology"
              license="CC BY 4.0"
              url="https://openstax.org/details/books/anatomy-and-physiology"
              urlLabel="openstax.org"
              icon={<BookOpen className="size-4" aria-hidden />}
            >
              {t('about.srcRefsOpenstax')}
            </AttributionCard>
            <AttributionCard
              title="Wikimedia Commons"
              license="CC BY-SA / Public Domain"
              url="https://commons.wikimedia.org/"
              urlLabel="commons.wikimedia.org"
              icon={<Image className="size-4" aria-hidden />}
            >
              {t('about.attrWikimedia')}
            </AttributionCard>
            <AttributionCard
              title="Caon — Examination Q&A in Basic A&P (Springer)"
              license="© Springer (excerpted)"
              url="https://link.springer.com/book/10.1007/978-3-030-41788-4"
              urlLabel="link.springer.com"
              icon={<GraduationCap className="size-4" aria-hidden />}
            >
              {t('about.srcRefsCaon')}
            </AttributionCard>
            <AttributionCard
              title="Course lecture slides (UofL)"
              license="Educational use"
              url="https://louisville.edu/"
              urlLabel="louisville.edu"
              icon={<PenTool className="size-4" aria-hidden />}
            >
              {t('about.srcRefsSlides')}
            </AttributionCard>
          </div>

          {/* reference figures */}
          <Card>
            <CardHeader className="p-4">
              <CardTitle className="flex items-center gap-2">
                <Image className="size-5 text-primary" />
                {t('about.srcFiguresTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 p-4 pt-0 text-sm leading-relaxed text-ink-soft">
              <p>{t('about.srcFiguresBody')}</p>
              <div className="al-scroll-soft overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-[0.6875rem] uppercase tracking-wider text-ink-faint">
                      <th className="py-2 pr-3 font-bold">{t('figures.title')}</th>
                      <th className="py-2 pr-3 font-bold">{t('figures.credit')}</th>
                      <th className="py-2 pr-3 font-bold">{t('figures.license')}</th>
                      <th className="py-2 font-bold">{t('figures.source')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {figures.map((f) => (
                      <tr key={f.id} className="border-b border-line/60 align-top">
                        <td className="py-2 pr-3 font-semibold text-ink">{f.title}</td>
                        <td className="py-2 pr-3 text-ink-soft">{f.credit}</td>
                        <td className="py-2 pr-3 text-ink-soft">{f.license}</td>
                        <td className="py-2">
                          <a
                            href={f.sourceUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1 font-bold text-primary transition-colors hover:text-accent"
                          >
                            Wikimedia
                            <ExternalLink className="size-3" />
                          </a>
                        </td>
                      </tr>
                    ))}
                    {figures.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-3 text-ink-faint">
                          {/* honest empty state — "Loading…" only while a load is live */}
                          {figuresFailed ? t('common.error') : t('common.loading')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* original diagrams */}
          <Card>
            <CardHeader className="p-4">
              <CardTitle className="flex items-center gap-2">
                <PenTool className="size-5 text-primary" />
                {t('about.srcDiagramsTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 text-sm leading-relaxed text-ink-soft">
              <p>{t('about.srcDiagramsBody')}</p>
            </CardContent>
          </Card>

          {/* software */}
          <Card>
            <CardHeader className="p-4">
              <CardTitle className="flex items-center gap-2">
                <Boxes className="size-5 text-primary" />
                {t('about.srcLibsTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 text-sm leading-relaxed text-ink-soft">
              <p>{t('about.srcLibsBody')}</p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* —————————— Disclaimer tab — the full study-use disclaimer the
              footer's "Read the full disclaimer" link lands on. The same
              eight sections DISCLAIMER.md carries, in the reader's own
              language (the footer one-liner summarizes them). —————————— */}
        <TabsContent value="disclaimer" className="grid gap-2.5 pt-4" data-testid="about-disclaimer">
          <div className="grid gap-1.5 rounded-2xl border border-accent/40 bg-accent-soft/40 p-4">
            <p className="m-0 flex items-center gap-2 text-sm font-black text-ink">
              <TriangleAlert className="size-4 shrink-0 text-accent" aria-hidden />
              {t('about.disclaimerTitle')}
            </p>
            <p className="m-0 text-[13px] leading-relaxed text-ink-soft">{t('about.disclaimerIntro')}</p>
          </div>
          <DisclaimerSection n={1} title={t('about.disclaimer1Title')}>
            {t('about.disclaimer1Body')}
          </DisclaimerSection>
          <DisclaimerSection n={2} title={t('about.disclaimer2Title')}>
            {t('about.disclaimer2Body')}
          </DisclaimerSection>
          <DisclaimerSection n={3} title={t('about.disclaimer3Title')}>
            {t('about.disclaimer3Body')}
          </DisclaimerSection>
          <DisclaimerSection n={4} title={t('about.disclaimer4Title')}>
            {t('about.disclaimer4Body')}
          </DisclaimerSection>
          <DisclaimerSection n={5} title={t('about.disclaimer5Title')}>
            {t('about.disclaimer5Body')}
          </DisclaimerSection>
          <DisclaimerSection n={6} title={t('about.disclaimer6Title')}>
            {t('about.disclaimer6Body')}
          </DisclaimerSection>
          <DisclaimerSection n={7} title={t('about.disclaimer7Title')}>
            {t('about.disclaimer7Body')}
          </DisclaimerSection>
          <DisclaimerSection n={8} title={t('about.disclaimer8Title')}>
            {t('about.disclaimer8Body')}
          </DisclaimerSection>
          <p className="m-0 pt-1 text-center text-[0.6875rem] leading-relaxed text-ink-faint">
            {t('about.disclaimerOutro')}
          </p>
        </TabsContent>
      </Tabs>
    </section>
  )
}
