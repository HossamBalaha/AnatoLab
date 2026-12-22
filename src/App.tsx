import { Suspense, lazy, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { MotionConfig } from 'framer-motion'
import { AppShell } from '@/components/layout/AppShell'
import { RouteSeo } from '@/components/common/RouteSeo'
import { AgeGate } from '@/components/common/AgeGate'
import { HomePage } from '@/features/home/HomePage'
import { NotFound } from '@/components/common/NotFound'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { useThemeStore } from '@/stores/theme'
import { SkeletonBlock, SkeletonCard } from '@/components/common/skeleton/SkeletonLoader'

// Route-level code splitting: the atlas, quiz and lab pages pull three.js,
// uPlot and their content pipelines — loading them lazily keeps the first
// paint (the Home hero) small and fast on slow connections.
const AtlasPage = lazy(() =>
  import('@/features/atlas/AtlasPage').then((m) => ({ default: m.AtlasPage })),
)
// the historical-instruments 3D archive — early tools (speculums,
// stethoscopes, trephines) modeled procedurally and mapped to the anatomy
// they interact with (static "museum" segment — outranks /atlas/:system)
const MuseumPage = lazy(() =>
  import('@/features/atlas/MuseumPage').then((m) => ({ default: m.MuseumPage })),
)
// the micro-CT / histology block-face viewer — the bridge between the
// macro 3D atlas and the virtual microscopy stage (stacked block-face
// reconstruction with a sweep slider)
const BlockFacePage = lazy(() =>
  import('@/features/atlas/BlockFacePage').then((m) => ({ default: m.BlockFacePage })),
)
const PlatePackPage = lazy(() =>
  import('@/features/atlas/PlatePackPage').then((m) => ({ default: m.PlatePackPage })),
)
const DicomViewerPage = lazy(() =>
  import('@/features/atlas/DicomViewerPage').then((m) => ({ default: m.DicomViewerPage })),
)
const CurriculumPage = lazy(() =>
  import('@/features/progress/CurriculumPage').then((m) => ({ default: m.CurriculumPage })),
)
const ExplorerPage = lazy(() =>
  import('@/features/explorer/ExplorerPage').then((m) => ({ default: m.ExplorerPage })),
)
// OVERVIEW-PAGE: the whole-body overview's own tab — the depth ladder, live
// stats, quick jumps and the study-tool launch line (the old atlas Details
// tab's reading, collected on one dedicated surface)
const OverviewPage = lazy(() =>
  import('@/features/overview/OverviewPage').then((m) => ({ default: m.OverviewPage })),
)
// CLINICAL-PAGE: the applied reading's own tab — the bedside reader for any
// structure, the walk-the-patient case desk and the authoring entry (the old
// atlas Clinical tab's content, collected and redesigned)
const ClinicalPage = lazy(() =>
  import('@/features/clinical/ClinicalPage').then((m) => ({ default: m.ClinicalPage })),
)
const QuizHubPage = lazy(() =>
  import('@/features/quiz/QuizHubPage').then((m) => ({ default: m.QuizHubPage })),
)
// QUIZ-STUDIO-PAGE: the studio + printed-exam bridge's own page (#/quiz/studio)
const QuizStudioPage = lazy(() =>
  import('@/features/quiz/QuizStudioPage').then((m) => ({ default: m.QuizStudioPage })),
)
// DAILY-01 + WEAK-01: the daily challenge quest (#/quiz/daily) and its
// adaptive ?mode=weak drill over the three weakest systems
const DailyChallengePage = lazy(() =>
  import('@/features/quiz/DailyChallengePage').then((m) => ({ default: m.DailyChallengePage })),
)
const IdIn3DPage = lazy(() =>
  import('@/features/quiz/IdIn3DPage').then((m) => ({ default: m.IdIn3DPage })),
)
const McqPage = lazy(() =>
  import('@/features/quiz/McqPage').then((m) => ({ default: m.McqPage })),
)
const FlashcardsPage = lazy(() =>
  import('@/features/quiz/FlashcardsPage').then((m) => ({ default: m.FlashcardsPage })),
)
const MicroanatomyPage = lazy(() =>
  import('@/features/quiz/MicroanatomyPage').then((m) => ({ default: m.MicroanatomyPage })),
)
// the cross-sectional anatomy quiz — match 2D MRI/CT slices to their 3D
// plane and identify the sectioned structure
const CrossSectionPage = lazy(() =>
  import('@/features/quiz/CrossSectionPage').then((m) => ({ default: m.CrossSectionPage })),
)
// the teach-back voice mode — record an explanation of a structure and
// local speech recognition checks the key anatomical terms
const TeachBackPage = lazy(() =>
  import('@/features/quiz/TeachBackPage').then((m) => ({ default: m.TeachBackPage })),
)
// spaced-repetition 3D model recall — the 3D model rests at a random
// angle and the card asks for the named structure from memory
const Recall3DPage = lazy(() =>
  import('@/features/quiz/Recall3DPage').then((m) => ({ default: m.Recall3DPage })),
)
// flashcard image occlusion — hide regions of the 2D diagrams and
// historical plates for active recall
const OcclusionPage = lazy(() =>
  import('@/features/quiz/OcclusionPage').then((m) => ({ default: m.OcclusionPage })),
)
const ExamPage = lazy(() =>
  import('@/features/quiz/ExamPage').then((m) => ({ default: m.ExamPage })),
)
const PhysiologyHubPage = lazy(() =>
  import('@/features/physiology/PhysiologyHubPage').then((m) => ({ default: m.PhysiologyHubPage })),
)
// the lessons & lectures hub (LESSON-01) — the theory layer alongside the labs
const LessonsPage = lazy(() =>
  import('@/features/lessons/LessonsPage').then((m) => ({ default: m.LessonsPage })),
)
// the study plan generator (STUDY-01) — options-driven personal plan
const StudyPlanPage = lazy(() =>
  import('@/features/study/StudyPlanPage').then((m) => ({ default: m.StudyPlanPage })),
)
// the concept-map auto-generator — a visual graph linking the studied
// structures, built from the user's own quiz history
const ConceptMapPage = lazy(() =>
  import('@/features/study/ConceptMapPage').then((m) => ({ default: m.ConceptMapPage })),
)
// the local-AI study desk — generated clinical vignettes and natural
// language queries over the structure cards, both through the optional
// local model endpoint (privacy-preserving; works offline with the
// built-in template retrieval)
const AiStudyPage = lazy(() =>
  import('@/features/study/AiStudyPage').then((m) => ({ default: m.AiStudyPage })),
)
const ClassroomPage = lazy(() =>
  import('@/features/classroom/ClassroomPage').then((m) => ({ default: m.ClassroomPage })),
)
const SimPage = lazy(() =>
  import('@/features/physiology/SimPage').then((m) => ({ default: m.SimPage })),
)
// the instructor's lab-authoring editor (Tasks 8 + 12): /physiology/editor
// starts a fresh draft, /physiology/editor/:labId edits one authored lab —
// the static 'editor' segment outranks the /physiology/:topic lab route.
const LabEditorPage = lazy(() =>
  import('@/features/physiology/LabEditorPage').then((m) => ({ default: m.LabEditorPage })),
)
const ProgressPage = lazy(() =>
  import('@/features/progress/ProgressPage').then((m) => ({ default: m.ProgressPage })),
)
// the learning-analytics desk — predictive failure risk over SRS decay
// and quiz velocity, plus the competency-based milestone tracking that
// maps every activity to ACGME / CanMEDS milestones
const AnalyticsPage = lazy(() =>
  import('@/features/progress/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
)
// the reference documentation tab — the full how-to-use guide (DOCS-01)
const DocsPage = lazy(() =>
  import('@/features/docs/DocsPage').then((m) => ({ default: m.DocsPage })),
)
const AboutPage = lazy(() =>
  import('@/features/about/AboutPage').then((m) => ({ default: m.AboutPage })),
)

/** RouteFallback — the code-split route placeholder (SKL-06): a real
 *  page-shaped skeleton (header strip, hero blocks, a row of content cards)
 *  built from the shared skeleton atoms instead of one bare line of text.
 *  The real top bar already paints above the Suspense boundary, so the
 *  skeleton starts at the page header. Live-region semantics announce the
 *  busy state to assistive tech. */
function RouteFallback() {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6"
    >
      {/* the only readable text — every shimmer shape below is decorative */}
      <span className="sr-only">{t("common.loading")}</span>
      {/* header strip: page title + subtitle */}
      <SkeletonBlock className="h-8 w-64 max-w-full rounded-lg" />
      <SkeletonBlock className="mt-3 h-4 w-96 max-w-full rounded-full" delay={80} />
      {/* hero block — the two-column intro the home and atlas pages open with */}
      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <SkeletonCard rows={4} media mediaHeight={220} />
        <SkeletonCard rows={4} media mediaHeight={220} />
      </div>
      {/* a row of content cards — the systems / stats grids beneath */}
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonCard key={i} rows={2} />
        ))}
      </div>
    </div>
  )
}

/** ScrollToTopOnRoute — every route transition opens the new page at the
 *  top (NAV-SCROLL): in-app links (About in the footer, hub cards, revisit
 *  lists) used to inherit the old page's scroll offset, landing the user
 *  mid-page on the destination. Scroll restoration only happens for real
 *  pathname changes — in-page anchors and search-param updates keep their
 *  position. */
function ScrollToTopOnRoute() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })
  }, [pathname])
  return null
}

/** The shared route table — the marketing shell and the embed shell render
 *  the SAME routes (EMBED-MODE): an embedded view (a hash carrying ?embed=1)
 *  must resolve every route the full app does, or a deep link opened inside
 *  an <iframe> 404s while the same link works in a tab. */
function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/overview" element={<OverviewPage />} />
      <Route path="/clinical" element={<ClinicalPage />} />
      <Route path="/explorer" element={<ExplorerPage />} />
      <Route path="/atlas" element={<Navigate to="/atlas/body" replace />} />
      <Route path="/atlas/body" element={<AtlasPage />} />
      <Route path="/atlas/body/:structure" element={<AtlasPage />} />
      <Route path="/atlas/museum" element={<MuseumPage />} />
      <Route path="/atlas/blockface" element={<BlockFacePage />} />
      <Route path="/atlas/:system" element={<AtlasPage />} />
      <Route path="/atlas/:system/:structure" element={<AtlasPage />} />
      <Route path="/plates/:system" element={<PlatePackPage />} />
      <Route path="/dicom" element={<DicomViewerPage />} />
      <Route path="/curriculum" element={<CurriculumPage />} />
      <Route path="/quiz" element={<QuizHubPage />} />
      <Route path="/quiz/studio" element={<QuizStudioPage />} />
      <Route path="/quiz/daily" element={<DailyChallengePage />} />
      <Route path="/quiz/id3d/:system" element={<IdIn3DPage />} />
      <Route path="/quiz/mcq/:system" element={<McqPage />} />
      <Route path="/quiz/flashcards/:system" element={<FlashcardsPage />} />
      <Route path="/quiz/microanatomy/:system" element={<MicroanatomyPage />} />
      <Route path="/quiz/crosssection" element={<CrossSectionPage />} />
      <Route path="/quiz/teachback" element={<TeachBackPage />} />
      <Route path="/quiz/recall3d/:system" element={<Recall3DPage />} />
      <Route path="/quiz/occlusion/:system" element={<OcclusionPage />} />
      <Route path="/quiz/exam/:blueprint" element={<ExamPage />} />
      <Route path="/classroom" element={<ClassroomPage />} />
      <Route path="/lessons" element={<LessonsPage />} />
      <Route path="/study" element={<StudyPlanPage />} />
      <Route path="/study/conceptmap" element={<ConceptMapPage />} />
      <Route path="/study/ai" element={<AiStudyPage />} />
      <Route path="/physiology" element={<PhysiologyHubPage />} />
      <Route path="/physiology/:topic" element={<SimPage />} />
      <Route path="/physiology/editor" element={<LabEditorPage />} />
      <Route path="/physiology/editor/:labId" element={<LabEditorPage />} />
      <Route path="/progress" element={<ProgressPage />} />
      <Route path="/progress/analytics" element={<AnalyticsPage />} />
      <Route path="/docs" element={<DocsPage />} />
      <Route path="/docs/:section" element={<DocsPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

export function App() {
  // Manual reduce-motion toggle drives framer-motion too ('always' = no
  // transform/layout animations app-wide); otherwise respect the OS setting.
  // The interface-transitions preference (SET-07) now lands here as well: off
  // means instant swaps for every framer surface, not just the atlas ones.
  const reduceMotion = useThemeStore((s) => s.reduceMotion)
  const pageTransitions = useThemeStore((s) => s.pageTransitions)

  // Mirror the interface-transitions preference onto <html> (SET-07) so the
  // al-no-transitions CSS reset reaches every page — home, quiz, physiology
  // and progress included — not just the atlas surfaces that import the
  // gated hooks from Transitions.tsx.
  useEffect(() => {
    document.documentElement.classList.toggle('al-no-transitions', !pageTransitions)
  }, [pageTransitions])

  // SYNC-SWITCH (the async twin): when a language flip's content merge
  // lands a microtask after the language re-render (the cold path — a
  // dictionary nobody warmed), the content layer dispatches
  // 'al-content-relocalized'; one state bump here re-renders the page
  // subtree so the freshly-merged names (atlas structures, histology
  // titles) actually appear without a reload.
  const [, setRelocalizedTick] = useState(0)
  useEffect(() => {
    const bump = () => setRelocalizedTick((n) => n + 1)
    window.addEventListener('al-content-relocalized', bump)
    return () => window.removeEventListener('al-content-relocalized', bump)
  }, [])

  // EMBED-MODE (the vault export's 3D embed blocks): a route hash carrying
  // ?embed=1 renders the page content WITHOUT the marketing shell (no top
  // bar, footer, floating docks) so an <iframe> embed shows just the study
  // view — the age gate still protects sensitive content inside embeds.
  const [embed, setEmbed] = useState(() => window.location.hash.includes('embed=1'))
  useEffect(() => {
    const onHash = () => setEmbed(window.location.hash.includes('embed=1'))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <MotionConfig reducedMotion={reduceMotion || !pageTransitions ? 'always' : 'user'}>
    <ErrorBoundary>
      <HashRouter>
        <RouteSeo />
        <ScrollToTopOnRoute />
        {/* the entry age interview — asked once before the app's content
            shows (some organ systems require a specific age); it owns the
            whole viewport until an age is confirmed and then unmounts */}
        <AgeGate />
        {embed ? (
          /* the embed shell: content only, full viewport, no chrome */
          <main id="main" className="min-h-screen bg-bg text-ink">
            <Suspense fallback={<RouteFallback />}>
            <AppRoutes />
          </Suspense>
          </main>
        ) : (
          <AppShell>
            <Suspense fallback={<RouteFallback />}>
              <AppRoutes />
            </Suspense>
          </AppShell>
        )}
        {/* TOAST-RIGHT: every toast rides the BOTTOM-RIGHT corner — a
            top-center toast stack sat over the page title on narrow viewports
            and read as a modal interruption; the corner stack is the
            standard non-blocking notification position. */}
        <Toaster position="bottom-right" richColors closeButton offset={16} />
      </HashRouter>
    </ErrorBoundary>
    </MotionConfig>
  )
}
