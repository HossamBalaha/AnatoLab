import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useParams } from "react-router-dom"
import { LinkNewTab } from "@/components/common/LinkNewTab"
import {
  ArrowUp, BookOpen, Compass, Expand, FlaskConical, GraduationCap, Keyboard,
  LifeBuoy, LineChart, Mic, PersonStanding, Radio, Route, ShieldCheck,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { PagePrintButton } from "@/components/common/PagePrint"
import { usePrintScope } from "@/lib/printScope"

/**
 * DocsPage — the reference documentation tab (DOCS-01): the complete
 * in-app guide. A sticky section nav (lg+) mirrors the /docs/:section
 * routes onto anchored content blocks — Getting started, the 3D Atlas,
 * the Explorer, the Quiz Center, the physiology labs, classroom live
 * mode, progress & curriculum, voice control, the keyboard shortcuts,
 * the tutor workflows, data & privacy, and troubleshooting. Every string
 * rides the "docs" i18n namespace; every interactive element carries a
 * tooltip; every "Where to find it" chip links a real app route.
 */

/** DocSectionMeta — one row of the section catalog: the /docs/:section
 *  anchor (also the scroll target id), the shared glyph, and the i18n key
 *  of the section heading the nav link and the content block share. */
interface DocSectionMeta {
  id: string
  icon: LucideIcon
  titleKey: string
}

/** SECTIONS — the reading order of the guide; one entry per /docs/:section
 *  route anchor (the nav ladder and the content headings share it). */
const SECTIONS: DocSectionMeta[] = [
  { id: "getting-started", icon: Compass, titleKey: "docs.secGettingStarted" },
  { id: "atlas", icon: PersonStanding, titleKey: "docs.secAtlas" },
  { id: "explorer", icon: Expand, titleKey: "docs.secExplorer" },
  { id: "quiz", icon: GraduationCap, titleKey: "docs.secQuiz" },
  { id: "physiology", icon: FlaskConical, titleKey: "docs.secPhysiology" },
  { id: "lessons", icon: BookOpen, titleKey: "docs.secLessons" },
  { id: "classroom", icon: Radio, titleKey: "docs.secClassroom" },
  { id: "progress", icon: LineChart, titleKey: "docs.secProgress" },
  { id: "voice", icon: Mic, titleKey: "docs.secVoice" },
  { id: "shortcuts", icon: Keyboard, titleKey: "docs.secShortcuts" },
  { id: "workflows", icon: Route, titleKey: "docs.secWorkflows" },
  { id: "data", icon: ShieldCheck, titleKey: "docs.secData" },
  { id: "troubleshooting", icon: LifeBuoy, titleKey: "docs.secTroubleshooting" },
]

/** RouteChip — one "Where to find it" navigation chip: a real app route and
 *  the i18n key of its label. */
interface RouteChip {
  to: string
  labelKey: string
}

/** CHIPS — the per-section route chips, keyed by section id; each chip is a
 *  react-router Link into the feature the section documents. */
const CHIPS: Record<string, RouteChip[]> = {
  "getting-started": [{ to: "/", labelKey: "docs.routeHome" }],
  atlas: [
    { to: "/overview", labelKey: "nav.overview" },
    { to: "/atlas/body", labelKey: "docs.routeAtlas" },
    { to: "/clinical", labelKey: "nav.clinical" },
    { to: "/plates/skeletal", labelKey: "docs.routePlates" },
    { to: "/dicom", labelKey: "docs.routeDicom" },
  ],
  explorer: [{ to: "/explorer", labelKey: "docs.routeExplorer" }],
  quiz: [
    { to: "/quiz", labelKey: "docs.routeQuiz" },
    { to: "/quiz/studio", labelKey: "docs.routeStudio" },
    { to: "/quiz/exam/custom", labelKey: "docs.routeExam" },
  ],
  physiology: [
    { to: "/physiology", labelKey: "docs.routePhysiology" },
    { to: "/physiology/editor", labelKey: "docs.routeEditor" },
  ],
  lessons: [
    { to: "/lessons", labelKey: "docs.routeLessons" },
    { to: "/study", labelKey: "docs.routeStudy" },
  ],
  classroom: [{ to: "/classroom", labelKey: "docs.routeClassroom" }],
  progress: [
    { to: "/progress", labelKey: "docs.routeProgress" },
    { to: "/curriculum", labelKey: "docs.routeCurriculum" },
  ],
  voice: [{ to: "/", labelKey: "docs.routeHome" }],
  shortcuts: [
    { to: "/atlas/body", labelKey: "docs.routeAtlas" },
    { to: "/physiology", labelKey: "docs.routePhysiology" },
  ],
  workflows: [
    { to: "/progress", labelKey: "docs.routeProgress" },
    { to: "/curriculum", labelKey: "docs.routeCurriculum" },
    { to: "/classroom", labelKey: "docs.routeClassroom" },
  ],
  data: [{ to: "/about", labelKey: "docs.routeAbout" }],
  troubleshooting: [
    { to: "/dicom", labelKey: "docs.routeDicom" },
    { to: "/about", labelKey: "docs.routeAbout" },
  ],
}

/** RecipeGroup — one labelled sub-recipe inside a workflow card (the
 *  classroom session carries one list for the instructor and one for the
 *  student). */
interface RecipeGroup {
  labelKey: string
  stepKeys: readonly string[]
}

/** KEY_GROUPS — the real shortcut table. The key combinations are literal
 *  keyboard glyphs (the same convention the ? cheatsheet overlay uses);
 *  every action label rides the docs namespace. */
const KEY_GROUPS: { titleKey: string; rows: [string, string][] }[] = [
  {
    titleKey: "docs.keysEverywhereTitle",
    rows: [
      ["Ctrl / ⌘ + K", "docs.keysPalette"],
      ["/", "docs.keysFilter"],
      ["?", "docs.keysCheats"],
      ["Shift + V", "docs.keysMic"],
      ["Tab", "docs.keysTab"],
    ],
  },
  {
    titleKey: "docs.keysViewerTitle",
    rows: [
      ["← → ↑ ↓", "docs.keysOrbit"],
      ["Shift + ← → ↑ ↓", "docs.keysPan"],
      ["+ / −", "docs.keysZoom"],
      ["0", "docs.keysReframe"],
    ],
  },
  {
    titleKey: "docs.keysTreeTitle",
    rows: [
      ["↑ / ↓", "docs.keysWalk"],
      ["Enter", "docs.keysOpenRow"],
    ],
  },
  {
    titleKey: "docs.keysLabTitle",
    rows: [
      ["Space", "docs.keysPlayPause"],
      ["← / →", "docs.keysStep"],
      [", / .", "docs.keysFrameStep"],
      ["N", "docs.keysNarrate"],
    ],
  },
  {
    titleKey: "docs.keysCardsTitle",
    rows: [
      ["Space", "docs.keysFlip"],
      ["← / →", "docs.keysBrowse"],
    ],
  },
  {
    titleKey: "docs.keysDicomTitle",
    rows: [["← / →", "docs.keysDicomStep"]],
  },
]

/** sectionMeta — look up one section's catalog row by id; the content
 *  blocks below reference their section explicitly so the reading order
 *  stays owned by the SECTIONS table alone. */
function sectionMeta(id: string): DocSectionMeta {
  const meta = SECTIONS.find((s) => s.id === id)
  if (meta == null) throw new Error(`Unknown docs section: ${id}`)
  return meta
}

/** FeatureCard — one titled reference card: a body paragraph and an
 *  optional list of one-line items, in the Card idiom the About page
 *  uses. */
function FeatureCard({
  titleKey,
  bodyKey,
  itemKeys,
}: {
  titleKey: string
  bodyKey: string
  itemKeys?: readonly string[]
}) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="text-base">{t(titleKey)}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 p-4 pt-0 text-sm leading-relaxed text-ink-soft">
        <p className="m-0">{t(bodyKey)}</p>
        {itemKeys != null && itemKeys.length > 0 && (
          <ul className="m-0 grid list-disc gap-1 pl-5">
            {itemKeys.map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/** RecipeCard — one tutor recipe from the workflows section: an optional
 *  intro paragraph, numbered steps, and optional labelled sub-recipes. */
function RecipeCard({
  titleKey,
  bodyKey,
  stepKeys,
  groups,
}: {
  titleKey: string
  bodyKey?: string
  stepKeys?: readonly string[]
  groups?: readonly RecipeGroup[]
}) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="text-base">{t(titleKey)}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2.5 p-4 pt-0 text-sm leading-relaxed text-ink-soft">
        {bodyKey != null && <p className="m-0">{t(bodyKey)}</p>}
        {stepKeys != null && (
          <ol className="m-0 grid list-decimal gap-1.5 pl-5">
            {stepKeys.map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ol>
        )}
        {groups?.map((group) => (
          <div key={group.labelKey} className="grid gap-1.5">
            <p className="m-0 text-xs font-black uppercase tracking-wider text-ink-faint">
              {t(group.labelKey)}
            </p>
            <ol className="m-0 grid list-decimal gap-1.5 pl-5">
              {group.stepKeys.map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ol>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

/** SectionShell — the per-section scaffold: the anchored heading (h2, the
 *  /docs/:section scroll target), the intro paragraph, the content cards,
 *  and the "Where to find it" chips linking the real feature routes. */
function SectionShell({
  meta,
  introKey,
  children,
}: {
  meta: DocSectionMeta
  introKey: string
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const Icon = meta.icon
  const chips = CHIPS[meta.id] ?? []
  return (
    <section id={meta.id} aria-labelledby={`docs-sec-${meta.id}`} className="grid scroll-mt-24 gap-3">
      <h2
        id={`docs-sec-${meta.id}`}
        className="m-0 flex items-center gap-2.5 text-xl font-black tracking-tight text-ink"
      >
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
          <Icon className="size-5" />
        </span>
        {t(meta.titleKey)}
      </h2>
      <p className="m-0 max-w-3xl text-sm leading-relaxed text-ink-soft">{t(introKey)}</p>
      <div className="grid gap-2.5">{children}</div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span className="text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">
          {t("docs.whereToFind")}
        </span>
        {chips.map((chip) => (
          <Tip key={chip.to} label={t(chip.labelKey)} hint={t("docs.chipHint")}>
            {/* NEW-TAB-01: the "Where to find it" chips jump to the feature
                in a NEW tab so the guide's reading place survives the visit */}
            <LinkNewTab
              to={chip.to}
              className="inline-flex items-center rounded-full border border-line bg-surface-2/70 px-2.5 py-1 text-xs font-bold text-ink-soft transition-colors hover:border-primary/50 hover:text-primary"
            >
              {t(chip.labelKey)}
            </LinkNewTab>
          </Tip>
        ))}
      </div>
    </section>
  )
}

/** DocNav — the sticky section navigation: a vertical ladder on lg+ and a
 *  horizontally scrollable chip row below it. Every link is a real
 *  /docs/:section route wrapped in a tooltip; the active row follows the
 *  URL parameter or the section currently in view. */
function DocNav({ current }: { current: string }) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t("docs.toc")}>
      <ul className="hidden gap-1 lg:grid">
        {SECTIONS.map(({ id, icon: Icon, titleKey }) => {
          const active = current === id
          return (
            <li key={id}>
              <Tip label={t(titleKey)} hint={t("docs.openSectionHint")}>
                <Link
                  to={`/docs/${id}`}
                  aria-current={active ? "location" : undefined}
                  className={cn(
                    "flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-1 text-sm font-semibold transition-colors",
                    active
                      ? "bg-primary-soft text-primary"
                      : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <Icon className={cn("size-4 shrink-0", active && "text-primary")} aria-hidden />
                  {/* DOCS-WRAP: the label WRAPS instead of truncating — the
                      old truncate + missing min-w-0/flex-1 pushed long translated
                      titles (de/ar) past the 15rem column into the content
                      column; wrapping rows grow in height and stay inside. */}
                  <span className="min-w-0 flex-1 break-words leading-tight">{t(titleKey)}</span>
                </Link>
              </Tip>
            </li>
          )
        })}
      </ul>
      <ul className="al-scroll-soft m-0 grid list-none grid-flow-col auto-cols-max gap-1.5 overflow-x-auto p-0 pb-1 lg:hidden">
        {SECTIONS.map(({ id, icon: Icon, titleKey }) => {
          const active = current === id
          return (
            <li key={id}>
              <Tip label={t(titleKey)} hint={t("docs.openSectionHint")}>
                <Link
                  to={`/docs/${id}`}
                  aria-current={active ? "location" : undefined}
                  className={cn(
                    "flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors",
                    active
                      ? "border-primary/50 bg-primary-soft text-primary"
                      : "border-line bg-surface text-ink-soft hover:border-primary/50 hover:text-primary",
                  )}
                >
                  <Icon className={cn("size-3.5 shrink-0", active && "text-primary")} aria-hidden />
                  <span className="whitespace-nowrap">{t(titleKey)}</span>
                </Link>
              </Tip>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export function DocsPage() {
  const { t } = useTranslation()
  const { section } = useParams<{ section?: string }>()
  const [activeId, setActiveId] = useState<string>("getting-started")

  // /docs/:section deep link: scroll the anchor into view once the lazy
  // route has mounted. The app-level scroll-to-top fires first; this effect
  // wins because it runs after the route content paints.
  useEffect(() => {
    if (!section) return
    document
      .getElementById(section)
      ?.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" })
  }, [section])

  // Track the section currently in view so the nav highlights as the guide
  // is read (a deep-linked URL parameter still wins while it is present).
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => el != null,
    )
    if (els.length === 0) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveId(entry.target.id)
        }
      },
      { rootMargin: "-96px 0px -55% 0px", threshold: 0 },
    )
    els.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  const current = section ?? activeId

  // PRINT-V2: the guide's own print scope — Ctrl+P prints the guide's
  // reading column (every section's cards), not the sidebar nav or the
  // page furniture
  const articleRef = useRef<HTMLDivElement | null>(null)
  usePrintScope(() => articleRef.current, t("docs.title"), t("docs.subtitle"))

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* the editorial header — the guide's identity, in the page-header idiom. */}
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
          <BookOpen className="size-6" aria-hidden />
        </span>
        <div className="min-w-0">
          <h1 className="m-0 text-2xl font-black tracking-tight">{t("docs.title")}</h1>
          <p className="m-0 text-sm text-ink-soft">{t("docs.subtitle")}</p>
        </div>
        {/* PAGE-PRINT-01: the full guide prints (→ Save as PDF) */}
        <div className="ml-auto">
          <PagePrintButton />
        </div>
      </div>

      {/* DOCS-MARGIN: the sidebar↔content split carries a clear margin —
          gap-12 on lg+ plus a vertical divider on the sidebar's right edge
          so the two areas read as separate typographic columns, never one
          merged sheet; the sidebar column itself shrinks safely (min-w-0)
          so a long label can never again push it into the content column. */}
      <div className="mt-6 grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-14">
        <div className="min-w-0 lg:sticky lg:top-24 lg:self-start lg:border-r lg:border-line lg:pr-8" data-print-hide>
          <DocNav current={current} />
        </div>
        <div ref={articleRef} className="grid min-w-0 gap-10">
          {/* —————————— Getting started —————————— */}
          <SectionShell meta={sectionMeta("getting-started")} introKey="docs.gsIntro">
            <FeatureCard
              titleKey="docs.gsAgeTitle"
              bodyKey="docs.gsAgeBody"
              itemKeys={["docs.gsAgeLi1", "docs.gsAgeLi2"]}
            />
            <FeatureCard titleKey="docs.gsLangTitle" bodyKey="docs.gsLangBody" />
            <FeatureCard titleKey="docs.gsThemeTitle" bodyKey="docs.gsThemeBody" />
            <FeatureCard titleKey="docs.gsA11yTitle" bodyKey="docs.gsA11yBody" />
            <FeatureCard
              titleKey="docs.gsSearchTitle"
              bodyKey="docs.gsSearchBody"
              itemKeys={["docs.gsSearchLi1", "docs.gsSearchLi2", "docs.gsSearchLi3"]}
            />
            {/* DOCS-GAP: the settings dialog itself — all seven tabs, one tour */}
            <FeatureCard
              titleKey="docs.gsSettingsTitle"
              bodyKey="docs.gsSettingsBody"
              itemKeys={["docs.gsSettingsLi1", "docs.gsSettingsLi2", "docs.gsSettingsLi3", "docs.gsSettingsLi4"]}
            />
            {/* DOCS-GAP: the About page — Sources & Methodology, and its navbar
                More-menu home (PIN-MORE) — previously undocumented */}
            <FeatureCard titleKey="docs.gsAboutTitle" bodyKey="docs.gsAboutBody" />
          </SectionShell>

          {/* —————————— The 3D Atlas —————————— */}
          <SectionShell meta={sectionMeta("atlas")} introKey="docs.atlasIntro">
            <FeatureCard titleKey="docs.atlasSystemsTitle" bodyKey="docs.atlasSystemsBody" />
            <FeatureCard
              titleKey="docs.atlasLayersTitle"
              bodyKey="docs.atlasLayersBody"
              itemKeys={[
                "docs.atlasLayersLi1",
                "docs.atlasLayersLi2",
                "docs.atlasLayersLi3",
                "docs.atlasLayersLi4",
                "docs.atlasLayersLi5",
              ]}
            />
            <FeatureCard titleKey="docs.atlasFocusTitle" bodyKey="docs.atlasFocusBody" />
            <FeatureCard titleKey="docs.atlasBookmarksTitle" bodyKey="docs.atlasBookmarksBody" />
            <FeatureCard titleKey="docs.atlasFiguresTitle" bodyKey="docs.atlasFiguresBody" />
            <FeatureCard titleKey="docs.atlasClinicalTitle" bodyKey="docs.atlasClinicalBody" />
            {/* DOCS-GAP: the kinesiology lab — the muscle-movement analyzer */}
            <FeatureCard titleKey="docs.atlasKinesTitle" bodyKey="docs.atlasKinesBody" />
            {/* DOCS-GAP: the dermatome map — the interactive sensory overlay */}
            <FeatureCard titleKey="docs.atlasDermaTitle" bodyKey="docs.atlasDermaBody" />
            {/* DOCS-NEW: the clinical console's viva self-test — the header
                research cluster, the case filter and the hide-and-reveal
                viva mode this round added */}
            <FeatureCard titleKey="docs.atlasVivaTitle" bodyKey="docs.atlasVivaBody" />
            <FeatureCard titleKey="docs.atlasToursTitle" bodyKey="docs.atlasToursBody" />
            <FeatureCard titleKey="docs.atlasPathoTitle" bodyKey="docs.atlasPathoBody" />
            <FeatureCard titleKey="docs.atlasPlatesTitle" bodyKey="docs.atlasPlatesBody" />
            {/* DOCS-GAP-FILL: the model-source picker finally has its own
                card — the NIH/BodyParts3D specimen switch the atlas toolbar
                and Settings → Model library carry */}
            <FeatureCard titleKey="docs.atlasModelTitle" bodyKey="docs.atlasModelBody" />
            {/* DOCS-GAP-FILL: the DICOM slice viewer's own dedicated card —
                it used to hide inside the plate-pack paragraph */}
            <FeatureCard titleKey="docs.dicomTitle" bodyKey="docs.dicomBody" />
          </SectionShell>

          {/* —————————— The Explorer —————————— */}
          <SectionShell meta={sectionMeta("explorer")} introKey="docs.expIntro">
            <FeatureCard titleKey="docs.expLadderTitle" bodyKey="docs.expLadderBody" />
            <FeatureCard titleKey="docs.expEyesTitle" bodyKey="docs.expEyesBody" />
            <FeatureCard titleKey="docs.expDeckTitle" bodyKey="docs.expDeckBody" />
          </SectionShell>

          {/* —————————— Quiz Center —————————— */}
          <SectionShell meta={sectionMeta("quiz")} introKey="docs.quizIntro">
            <FeatureCard titleKey="docs.quizMcqTitle" bodyKey="docs.quizMcqBody" />
            <FeatureCard titleKey="docs.quizId3dTitle" bodyKey="docs.quizId3dBody" />
            <FeatureCard titleKey="docs.quizCardsTitle" bodyKey="docs.quizCardsBody" />
            <FeatureCard titleKey="docs.quizMicroTitle" bodyKey="docs.quizMicroBody" />
            <FeatureCard titleKey="docs.quizExamTitle" bodyKey="docs.quizExamBody" />
            <FeatureCard titleKey="docs.quizAnkiTitle" bodyKey="docs.quizAnkiBody" />
            <FeatureCard titleKey="docs.quizStudioTitle" bodyKey="docs.quizStudioBody" />
            {/* DOCS-GAP: the daily challenge quest + the weak drill — the
                DAILY-01 surface the hub rides, previously only in workflows */}
            <FeatureCard titleKey="docs.quizDailyTitle" bodyKey="docs.quizDailyBody" />
            {/* DOCS-GAP: the printable cut-out card sheets (FC-CUTOUT-01) —
                previously undocumented */}
            <FeatureCard titleKey="docs.quizCutoutTitle" bodyKey="docs.quizCutoutBody" />
            <FeatureCard titleKey="docs.quizPrintTitle" bodyKey="docs.quizPrintBody" />
            {/* DOCS-GAP: the per-mode paper worksheets (QUIZ-PAPER) — every
                quiz mode prints its own worksheet with an answer key */}
            <FeatureCard titleKey="docs.quizPaperTitle" bodyKey="docs.quizPaperBody" />
          </SectionShell>

          {/* —————————— Physiology labs —————————— */}
          <SectionShell meta={sectionMeta("physiology")} introKey="docs.physIntro">
            <FeatureCard titleKey="docs.physLabsTitle" bodyKey="docs.physLabsBody" />
            <FeatureCard titleKey="docs.physSimTitle" bodyKey="docs.physSimBody" />
            {/* DOCS-NEW: the long-page timeline — the lab page's floating
                section navigator this round added */}
            <FeatureCard titleKey="docs.physTimelineTitle" bodyKey="docs.physTimelineBody" />
            <FeatureCard titleKey="docs.physFormulasTitle" bodyKey="docs.physFormulasBody" />
            <FeatureCard titleKey="docs.physNotebookTitle" bodyKey="docs.physNotebookBody" />
            <FeatureCard titleKey="docs.physSchedulerTitle" bodyKey="docs.physSchedulerBody" />
            <FeatureCard titleKey="docs.physSyllabusTitle" bodyKey="docs.physSyllabusBody" />
            <FeatureCard titleKey="docs.physEditorTitle" bodyKey="docs.physEditorBody" />
            <FeatureCard titleKey="docs.physWorksheetTitle" bodyKey="docs.physWorksheetBody" />
          </SectionShell>

          {/* —————————— Lessons & the study plan —————————— */}
          <SectionShell meta={sectionMeta("lessons")} introKey="docs.lessIntro">
            <FeatureCard titleKey="docs.lessLessonsTitle" bodyKey="docs.lessLessonsBody" />
            {/* DOCS-GAP: the lesson's own narrated playlist (LESSON-AUDIO)
                — previously undocumented */}
            <FeatureCard titleKey="docs.lessAudioTitle" bodyKey="docs.lessAudioBody" />
            <FeatureCard titleKey="docs.lessStudyTitle" bodyKey="docs.lessStudyBody" />
            {/* DOCS-NEW: the study-plan history — every generated plan is kept
                as a returnable, completable archive this round added */}
            <FeatureCard titleKey="docs.lessHistTitle" bodyKey="docs.lessHistBody" />
            <FeatureCard titleKey="docs.lessPrintTitle" bodyKey="docs.lessPrintBody" />
          </SectionShell>

          {/* —————————— Classroom live mode —————————— */}
          <SectionShell meta={sectionMeta("classroom")} introKey="docs.classIntro">
            <FeatureCard titleKey="docs.classHostTitle" bodyKey="docs.classHostBody" />
            {/* CLASS-RELAY-AUTO: the zero-config multi-device story — the
                site's own classroom server, detected automatically; the
                join link + QR plate replace the typed relay URL */}
            <FeatureCard titleKey="docs.classServerTitle" bodyKey="docs.classServerBody" />
            <FeatureCard titleKey="docs.classShareTitle" bodyKey="docs.classShareBody" />
            <Card>
              <CardHeader className="p-4">
                <CardTitle className="text-base">{t("docs.classRelayTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 p-4 pt-0 text-sm leading-relaxed text-ink-soft">
                <p className="m-0">{t("docs.classRelayBody")}</p>
                <code className="al-scroll-soft block overflow-x-auto rounded-lg border border-line bg-surface-2/70 px-3 py-1.5 font-mono text-xs text-ink">
                  node tools/classroom-relay.mjs --port 9000 --token s3cr3t
                </code>
              </CardContent>
            </Card>
            <FeatureCard titleKey="docs.classRosterTitle" bodyKey="docs.classRosterBody" />
            <FeatureCard titleKey="docs.classLedgerTitle" bodyKey="docs.classLedgerBody" />
            {/* DOCS-NEW: the instructor-account gate is gone — the ledger's
                export/clear tools ride the card directly; this card documents
                the new (simpler) contract instead of the removed accounts. */}
            <FeatureCard titleKey="docs.classToolsTitle" bodyKey="docs.classToolsBody" />
          </SectionShell>

          {/* —————————— Progress & curriculum —————————— */}
          <SectionShell meta={sectionMeta("progress")} introKey="docs.progIntro">
            <FeatureCard titleKey="docs.progMasteryTitle" bodyKey="docs.progMasteryBody" />
            <FeatureCard titleKey="docs.progRoundsTitle" bodyKey="docs.progRoundsBody" />
            <FeatureCard titleKey="docs.progCurrTitle" bodyKey="docs.progCurrBody" />
          </SectionShell>

          {/* —————————— Voice control —————————— */}
          <SectionShell meta={sectionMeta("voice")} introKey="docs.voiceIntro">
            <FeatureCard titleKey="docs.voiceMicTitle" bodyKey="docs.voiceMicBody" />
            <FeatureCard
              titleKey="docs.voiceGrammarTitle"
              bodyKey="docs.voiceGrammarBody"
              itemKeys={["docs.voiceGrammarLi1", "docs.voiceGrammarLi2", "docs.voiceGrammarLi3"]}
            />
            <FeatureCard titleKey="docs.voiceChromiumTitle" bodyKey="docs.voiceChromiumBody" />
          </SectionShell>

          {/* —————————— Keyboard shortcuts —————————— */}
          <SectionShell meta={sectionMeta("shortcuts")} introKey="docs.keysIntro">
            <div className="grid gap-2.5 sm:grid-cols-2">
              {KEY_GROUPS.map((group) => (
                <Card key={group.titleKey}>
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-base">{t(group.titleKey)}</CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-1 p-4 pt-0">
                    {group.rows.map(([keys, labelKey]) => (
                      <div key={`${keys}-${labelKey}`} className="flex items-center justify-between gap-3">
                        <span className="text-xs text-ink-soft">{t(labelKey)}</span>
                        <Badge variant="outline" className="shrink-0 font-mono text-[0.6875rem]">
                          {keys}
                        </Badge>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ))}
            </div>
          </SectionShell>

          {/* —————————— Study workflows (the tutor guide) —————————— */}
          <SectionShell meta={sectionMeta("workflows")} introKey="docs.flowIntro">
            <RecipeCard
              titleKey="docs.flowDailyTitle"
              bodyKey="docs.flowDailyBody"
              stepKeys={["docs.flowDailyStep1", "docs.flowDailyStep2", "docs.flowDailyStep3"]}
            />
            <RecipeCard
              titleKey="docs.flowExamTitle"
              bodyKey="docs.flowExamBody"
              stepKeys={["docs.flowExamStep1", "docs.flowExamStep2", "docs.flowExamStep3"]}
            />
            <RecipeCard
              titleKey="docs.flowClassTitle"
              groups={[
                {
                  labelKey: "docs.flowClassInstructor",
                  stepKeys: [
                    "docs.flowClassInstructorStep1",
                    "docs.flowClassInstructorStep2",
                    "docs.flowClassInstructorStep3",
                    "docs.flowClassInstructorStep4",
                  ],
                },
                {
                  labelKey: "docs.flowClassStudent",
                  stepKeys: [
                    "docs.flowClassStudentStep1",
                    "docs.flowClassStudentStep2",
                    "docs.flowClassStudentStep3",
                  ],
                },
              ]}
            />
          </SectionShell>

          {/* —————————— Data & privacy —————————— */}
          <SectionShell meta={sectionMeta("data")} introKey="docs.dataIntro">
            <FeatureCard titleKey="docs.dataLocalTitle" bodyKey="docs.dataLocalBody" />
            {/* DOCS-GAP: installing the app as a PWA + what works offline */}
            <FeatureCard titleKey="docs.dataInstallTitle" bodyKey="docs.dataInstallBody" />
            <FeatureCard titleKey="docs.dataLedgerTitle" bodyKey="docs.dataLedgerBody" />
            <FeatureCard titleKey="docs.dataExportTitle" bodyKey="docs.dataExportBody" />
            {/* DOCS-NEW: the SR deck hub — deck browsing and the all-decks .apkg
                export moved from the Progress tab into Settings → Data */}
            <FeatureCard titleKey="docs.dataSrsTitle" bodyKey="docs.dataSrsBody" />
          </SectionShell>

          {/* —————————— Troubleshooting —————————— */}
          <SectionShell meta={sectionMeta("troubleshooting")} introKey="docs.tsIntro">
            <FeatureCard titleKey="docs.tsModelTitle" bodyKey="docs.tsModelBody" />
            <FeatureCard titleKey="docs.tsMicTitle" bodyKey="docs.tsMicBody" />
            <FeatureCard titleKey="docs.tsDicomTitle" bodyKey="docs.tsDicomBody" />
            <FeatureCard titleKey="docs.tsPrivateTitle" bodyKey="docs.tsPrivateBody" />
          </SectionShell>

          {/* the closing card — the guide's exit and the back-to-top control
              (interactive, so it carries its own tooltip). */}
          <Card>
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="m-0 max-w-xl text-sm leading-relaxed text-ink-soft">{t("docs.outro")}</p>
              <Tip label={t("docs.backTop")} hint={t("docs.backTopHint")}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior })
                  }
                >
                  <ArrowUp className="size-4" aria-hidden />
                  {t("docs.backTop")}
                </Button>
              </Tip>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  )
}
