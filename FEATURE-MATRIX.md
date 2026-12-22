# Feature Matrix

Every user-facing feature mapped to the file that implements it — the
code-first inventory. A row with a dead path is a defect, not a typo; the
CI content validation does not walk this list, so pull requests that move
a file update this page in the same commit.

## The atlas & 3D engine

| Feature | Implementation |
| --- | --- |
| Whole-body 3D atlas (real meshes per system) | `src/three/loaders/bodyparts.ts`, `public/data/models.json` |
| Procedural system builds (all 11 systems) | `src/three/builders/*.ts`, `src/three/registry.ts` |
| NIH 3D Human Reference Atlas specimens on demand | `src/three/loaders/nih.ts`, `public/data/nih-models.json`, `src/stores/nihModel.ts` |
| Depth ladder (skin → visceral) + per-layer hiding | `src/stores/viewer.ts`, `src/three/layers.ts` |
| Cross-section clip planes (axial/coronal/sagittal) | `src/three/scene/SceneManager.ts`, `src/features/atlas/components/AtlasControls.tsx` |
| X-ray mode, isolation, view presets, screenshots | `src/three/scene/SceneManager.ts` |
| The living atlas (heartbeat + pulse wave) | `src/three/scene/SceneManager.ts` (`armLiving`) |
| Pathology overlays (atheroma, hypertrophy) | `src/three/scene/SceneManager.ts` (`applyPathology`) |
| Fascial-plane explorer (surgical corridors) | `src/three/extensions/fascialPlanes.ts` |
| Fetal circulation shunt animator (live particle flow) | `src/three/extensions/fetalShunts.ts` |
| Lymphatic macro-view (drainage mapping to 11 systems) | `src/three/extensions/lymphMapping.ts` |
| Anatomical variations toggle (13 staged variants incl. Circle of Willis set) | `src/three/extensions/variations.ts` |
| Extension host layer (arm/disarm/re-arm on scene swaps) | `src/components/common/AtlasExtensionLayer.tsx` |
| Cranial-nerve pathway tracer (all 12, course stepper) | `src/features/atlas/cranialNerves.ts`, `src/features/atlas/components/CranialNerveTracer.tsx` |
| Historical medical instruments 3D archive | `src/three/builders/instruments.ts`, `src/features/atlas/MuseumPage.tsx` |
| Micro-CT / histology block-face viewer | `src/features/atlas/BlockFacePage.tsx` |
| Explorer studio (build-the-body tree, per-part eyes) | `src/features/explorer/ExplorerPage.tsx` |
| Embryology timeline, dermatome map, kinesiology lab | `src/features/atlas/components/EmbryologyTimeline.tsx`, `src/features/atlas/components/DermatomeMap.tsx`, `src/features/atlas/components/KinesiologyPanel.tsx` |
| Per-mesh position API (world anchors + screen projections) | `src/three/scene/SceneManager.ts` (`worldPositionOfSid`, `screenProjectionOfSid`) |
| Custom persistent 3D labels (saved per profile) | `src/stores/customLabels.ts`, `src/three/scene/SceneManager.ts` (`setCustomLabels`) |
| Staged pathology progression (0–1 stage slider) | `src/three/scene/SceneManager.ts` (`setPathology(kind, stage)`), `src/stores/viewer.ts` |
| Trauma overlay library (fracture + ligament healing timelines) | `src/three/extensions/traumaOverlays.ts`, `src/stores/viewer.ts` |
| Palpable surface landmarks overlay (14 clinical points) | `src/three/extensions/palpableLandmarks.ts` |
| Natural asymmetry toggle (bilateral variance) | `src/three/extensions/naturalAsymmetry.ts` |
| Micro-lymphatic capillary networks | `src/three/extensions/lymphMapping.ts` (`MicroNetworkOf`) |
| Radiodensity-aligned tissue shading | `src/three/materials.ts` (`setRadiodensityShading`) |
| Demographic profiles (adult / child / infant proportions) | `src/three/demographics.ts`, `src/three/scene/SceneManager.ts` (`setDemographicProfile`) |
| Real-time mesh collision report + debug overlay | `src/three/collision.ts`, `src/three/scene/SceneManager.ts` (`getCollisionReport`) |
| WebGPU GTAO ambient-occlusion pass (parity with WebGL SSAO) | `src/three/webgpu.ts`, `src/three/scene/SceneManager.ts` (`WebgpuPostEnabled`) |
| Fascial corridor check (documented tolerances vs measured mm) | `src/three/extensions/fascialPlanes.ts`, `src/features/atlas/components/FascialPlaneExplorer.tsx` |
| Cranial-nerve branching patterns + variants + anastomoses | `src/features/atlas/cranialNerves.ts` |
| Kinesiology ROM constraints + lever arms + pull vectors | `src/features/atlas/components/KinesiologyPanel.tsx` |
| Historically scaled instruments (true museum dimensions) | `src/three/builders/instruments.ts` |
| Embryology 4D continuous timeline (interpolated growth) | `src/features/atlas/components/EmbryologyTimeline.tsx` |
| Radiology correlation viewer (DICOM slice ↔ 3D cross-section) | `src/features/atlas/DicomViewerPage.tsx`, `src/lib/dicomCorrelation.ts` |
| Offline histology plate pack (12 original schematic plates) | `src/lib/histologyPlates.ts`, `public/assets/plates/`, `tools/gen-histology-plates.py` |
| Comparative anatomy module (human vs canine/feline/porcine) | `src/features/atlas/ComparativePanel.tsx`, `public/data/comparative-anatomy.json` |
| Surgical procedure step-through guides (7 procedures) | `src/features/atlas/components/SurgicalGuidesPanel.tsx`, `public/data/surgical-guides.json` |
| Community anatomy errata tool (mesh-tied reports) | `src/lib/errata.ts`, `src/features/atlas/components/ErrataReport.tsx` |
| Structure search index (707 structures) | `src/content/loader.ts` (`ensureSearchIndex`) |
| DICOM slice viewer + MPR | `src/features/atlas/DicomViewerPage.tsx`, `src/lib/dicom.ts`, `src/lib/dicom-mpr.ts` |
| WebWorker DICOM parsing (2-worker pool) | `src/workers/dicom.worker.ts`, `src/lib/dicomWorkerClient.ts` |
| WebGPU renderer (beta) + PMREM environment pipeline | `src/three/webgpu.ts`, `src/three/scene/SceneManager.ts`, `src/components/common/Viewer3D.tsx` |
| SharedArrayBuffer multi-threaded compute | `src/lib/sharedCompute.ts`, `src/workers/compute.worker.ts` |
| Audio-haptic 3D structure explorer | `src/components/common/StructureExplorer.tsx`, `src/lib/audioHaptics.ts` |
| Multi-monitor detach (scoped desktop bridge) | `desktop/main/index.mjs`, `desktop/preload.mjs`, `src/lib/desktopBridge.ts` |

## Physiology labs

| Feature | Implementation |
| --- | --- |
| 81 data-driven labs (steps, params, formulas, scenarios) | `public/data/physiology/*.json`, `src/features/physiology/SimPage.tsx` |
| The lab runner (play, speed, coupling to live params) | `src/physiology-engine/runner.ts` |
| Particle flow trains (8 kinds, cardiac modulation) | `src/physiology-engine/flows.ts` |
| 3D body overlays (renal dial, sarcomere, GI motility, circadian, surfactant, Einthoven, synaptic, thermoregulation, PK ADME) | `src/physiology-engine/bodyOverlays.ts`, `src/features/physiology/components/Lab3DOverlay.tsx` |
| Mammalian neuron ODE model + species comparison | `src/physiology-engine/mammalianNeuron.ts`, `src/features/physiology/components/SpeciesCompare.tsx` |
| Interactive Davenport nomogram | `src/features/physiology/components/DavenportNomogram.tsx` |
| uPlot graph builder (22 dedicated builders + generic) | `src/physiology-engine/graphs.ts` |
| The calculators engine (safe math, live substitution) | `src/features/physiology/calc.ts` |
| Lab authoring (instructor editor, authored labs) | `src/features/physiology/LabEditorPage.tsx`, `src/features/physiology/labAuthoring.ts` |
| Lab notebook (log readings, markdown export) | `src/stores/notebook.ts`, `src/features/physiology/components/NotebookDrawer.tsx` |
| Process-graph diagrams (React Flow + dagre) | `src/physiology-engine/diagrams/*`, `src/components/common/FlowDiagram.tsx` |
| Pharmacokinetic drug-interaction simulator (inhibition + induction) | `src/physiology-engine/pkInteractions.ts`, `public/data/physiology/ans-pharmacology.json` |
| Multi-organ integration lab (resp ↔ acid-base ↔ hemodynamics) | `src/physiology-engine/multiOrgan.ts`, `public/data/physiology/multi-system-integration.json` |
| Local biometric import (Apple Health / Google Fit / CSV) | `src/lib/biometrics.ts` |
| Student lab cloning ("My labs") | `src/features/physiology/labAuthoring.ts`, `src/features/physiology/LabEditorPage.tsx` |
| Randomized stress-scenario trainer (8 scenarios) | `src/physiology-engine/scenarioRandomizer.ts`, `src/features/physiology/SimPage.tsx` |

## Quiz & study

| Feature | Implementation |
| --- | --- |
| 3D identification quiz (find/name) | `src/features/quiz/IdIn3DPage.tsx` |
| MCQ engine (kinds, difficulty, mastery loop) | `src/features/quiz/McqPage.tsx`, `src/quiz-engine/scoring.ts` |
| SM-2 flashcards (structure/fact/lab decks) | `src/features/quiz/FlashcardsPage.tsx`, `src/quiz-engine/sm2.ts` |
| Microanatomy rounds (histology plates) | `src/features/quiz/MicroanatomyPage.tsx` |
| Timed mock exams (authored + custom blueprints) | `src/features/quiz/ExamPage.tsx`, `src/quiz-engine/scoring.ts` |
| Daily challenge + weakest-systems drill | `src/features/quiz/DailyChallengePage.tsx` |
| Cross-sectional anatomy quiz (2D slice ↔ 3D plane) | `src/features/quiz/CrossSectionPage.tsx` |
| Teach-back voice mode (speech recognition + term check) | `src/features/quiz/TeachBackPage.tsx` |
| Spaced-repetition 3D model recall | `src/features/quiz/Recall3DPage.tsx` |
| Flashcard image occlusion (diagram regions) | `src/features/quiz/OcclusionPage.tsx` |
| Anki `.apkg` export (with live schedules) + image occlusion | `src/lib/apkgExport.ts`, `src/lib/ankiOcclusion.ts` |
| Anki import (.apkg + TSV) | `src/lib/apkgImport.ts` |
| Quiz studio (composition + printed exams with stored keys) | `src/features/quiz/QuizStudio.tsx`, `src/features/quiz/PrintExamDialog.tsx`, `src/features/quiz/PrintSheetsPanel.tsx`, `src/lib/printExam.ts` |
| Concept map auto-generator (mastery + anatomy links) | `src/lib/conceptGraph.ts`, `src/features/study/ConceptMapPage.tsx` |
| AI study desk (local vignettes + RAG over 707 cards) | `src/lib/localAi.ts`, `src/features/study/AiStudyPage.tsx` |
| Predictive failure analytics | `src/lib/predictiveAnalytics.ts` |
| Competency milestone tracking (ACGME / CanMEDS) | `src/lib/competencyMap.ts`, `src/features/progress/AnalyticsPage.tsx` |
| Study plan generator + sessions | `src/features/study/StudyPlanPage.tsx`, `src/stores/progress.ts` |
| Lessons & lectures layer | `src/features/lessons/LessonsPage.tsx` |
| Curriculum coverage & gap analysis | `src/features/progress/CurriculumPage.tsx`, `src/lib/curriculum.ts`, `src/lib/curriculumGap.ts` |
| Per-question event log + concept-map weakness edges | `src/stores/progress.ts` (`questionEvents`), `src/lib/conceptGraph.ts`, `src/features/study/ConceptMapPage.tsx` |
| Dynamic difficulty adjustment (adaptive MCQ band) | `src/quiz-engine/scoring.ts` (`NextAdaptiveBand`, `SelectAdaptiveMcqs`) |
| Socratic hint ladder (3 card-grounded rungs) | `src/lib/localAi.ts` (`SocraticHints`), `src/features/quiz/McqPage.tsx` |
| Local achievements + study streaks (12 medals) | `src/lib/achievements.ts`, `src/features/progress/AchievementsPanel.tsx` |
| Anki export with review history (revlog) | `src/lib/apkgExport.ts` |
| Vignette difficulty tiers (board-style framing) | `src/lib/localAi.ts` (`VignetteTier`), `src/features/study/AiStudyPage.tsx` |
| Voice navigation extensions (structures, labs, parameters) | `src/lib/voiceNav.ts` |

## Classroom & collaboration

| Feature | Implementation |
| --- | --- |
| Zero-config multi-device rooms (same-origin relay) | `tools/classroomRelayCore.mjs`, `tools/viteClassroom.mjs`, `desktop/server.mjs` |
| The room transport (BroadcastChannel ↔ WebSocket + fallback) | `src/lib/classroomTransport.ts` |
| Staged case walkthroughs on a shared clock | `src/features/classroom/ClassroomPage.tsx`, `src/features/atlas/cases.ts` |
| Roster import + the OPFS grade ledger | `src/lib/classRoster.ts`, `src/lib/ledger.ts` |
| Peer analytics (seats, hardest cases, percentiles) | `src/lib/peerAnalytics.ts` |
| Live 3D laser pointer | `src/features/classroom/components/LaserPointer.tsx` |
| Real-time shared 3D pinning | `src/features/classroom/components/SharedPins.tsx` |
| Breakout rooms (sub-room codes + broadcast + recall) | `src/lib/breakoutRooms.ts`, `src/features/classroom/components/BreakoutPanel.tsx` |
| Multiplayer anatomy relay race | `src/features/classroom/components/RelayRace.tsx` |
| Session recording & replay (camera + quiz overlay) | `src/lib/sessionRecorder.ts`, `src/features/classroom/components/ReplayPlayer.tsx` |
| TURN server integration + WebRTC data channels | `src/lib/webrtcTurn.ts`, `src/lib/classroomTransport.ts` |
| Anonymous peer tutoring matching | `src/lib/tutoringMatch.ts`, `src/features/classroom/components/TutoringPanel.tsx` |
| Student case peer review (auto-rubric) | `src/features/atlas/authoredCases.ts`, `src/features/classroom/components/PeerReviewPanel.tsx` |
| Offline outbox (queued answers + background sync) | `src/lib/offlineQueue.ts`, `public/sw.js` |
| Instructor case authoring | `src/features/atlas/components/CaseEditor.tsx` |
| Threaded classroom discussions (structure/scenario-anchored) | `src/features/classroom/components/DiscussionBoard.tsx`, `src/lib/classroomTransport.ts` |
| Instructor dashboard (heatmaps, completion, at-risk) | `src/features/classroom/components/InstructorDashboard.tsx`, `src/lib/peerAnalytics.ts` |
| Instructor ghost mode (invisible observation) | `src/lib/classroomTransport.ts` (ghost role), `src/features/classroom/ClassroomPage.tsx` |
| Cross-institution guest links (relay + token in the join link) | `src/lib/classroomTransport.ts` (`buildJoinLink`) |
| Direct P2P classroom transport (no TURN required) | `src/lib/webrtcTurn.ts` (`P2pIceServers`) |
| Collaborative concept map board | `src/features/classroom/components/SharedConceptMap.tsx` |
| Geometric projected shared pins | `src/features/classroom/ClassroomPage.tsx` (`dropPin`), `src/features/classroom/components/SharedPins.tsx` |

## Platform, accessibility & exports

| Feature | Implementation |
| --- | --- |
| 14-language interface + content dictionaries | `src/i18n/*`, `src/locales/*`, `public/data/i18n/*` |
| Command palette (structures, labs, tools, actions) | `src/components/common/SearchPalette.tsx` |
| Settings console (vertical rail, 7 tabs) | `src/components/common/SettingsDialog.tsx`, `src/components/common/settings/*` |
| Switch-control scanning profile | `src/lib/switchAccess.ts` |
| Eye tracking (pointer-gaze + vendor bridge + dwell) | `src/lib/eyeTracking.ts` |
| E-ink Paper theme | `src/stores/theme.ts`, `src/styles/globals.css` |
| Theme system (26 themes, font pairs, text scale) | `src/stores/theme.ts`, `src/components/common/ThemePopover.tsx` |
| PWA (installable, version-stamped caches, background sync) | `public/sw.js`, `public/manifest.webmanifest`, `src/lib/swUpdate.ts` |
| Offline system packs / plate packs | `src/lib/systemPackCache.ts`, `src/lib/plateCache.ts` |
| Printable plate packs + worksheets + reports | `src/features/atlas/PlatePackPage.tsx`, `src/lib/printExam.ts`, `src/lib/reportPdf.ts` |
| FHIR R4 export (lab data) | `src/lib/fhirExport.ts` |
| Obsidian / Notion vault export | `src/lib/markdownExport.ts` |
| BIDS dataset export (DICOM samples) | `src/lib/bidsExport.ts` |
| Shared ZIP writer | `src/lib/zipWriter.ts` |
| Desktop shell (state persistence, single instance, deep links, splash) | `desktop/main/index.mjs` |
| SEO (707 crawlable pages, sitemap, robots, per-route meta) | `tools/generate-seo-pages.mjs`, `src/components/common/RouteSeo.tsx`, `public/sitemap.xml` |
| Electron packaging (portable + installer, all OSes) | `electron-builder.yml`, `build/installer.nsh`, `build/postinst-deb.sh` |
| LTI 1.3 tool (OIDC login, launch validation, deep linking, AGS scores) | `tools/ltiTool.mjs`, `desktop/server.mjs`, `public/data/lti-platform.json` |
| FHIR R4 push (user-authorized server) | `src/lib/fhirExport.ts` (`PushFhirBundle`) |
| End-to-end encrypted state sync (user's own WebDAV) | `src/lib/stateSync.ts`, `src/lib/webDav.ts` |
| Markdown 3D embeds + the app's embed mode (`?embed=1`) | `src/lib/markdownExport.ts` (`BuildEmbedBlock`), `src/App.tsx` |
| Natural-language command palette (Ask mode) | `src/components/common/SearchPalette.tsx` |
| Keyboard shortcut profiles (default / left-handed / vim) | `src/lib/shortcuts.ts`, `src/components/common/ShortcutsOverlay.tsx` |
| Outbox exponential backoff + dead-letter | `src/lib/offlineQueue.ts` |
| Anatomy data validation tool (CI-able) | `tools/validate-anatomy.mjs` |
| Per-script dyslexia-friendly fonts | `src/styles/globals.css` (`html.font-readable:lang(...)`) |
| Dedicated focus announcer (polite live region) | `src/lib/a11y/focusAnnouncer.ts`, `src/components/common/FocusAnnouncer.tsx` |
| Sign-language video overlay (local import, PiP) | `src/lib/a11y/signLanguage.ts`, `src/components/common/SignLanguageOverlay.tsx` |
| Cognitive load reduction mode (focus mode) | `src/stores/theme.ts` (`focusMode`), `src/styles/globals.css` |
| Mobile haptics in the 3D explorer (Vibration API) | `src/lib/audioHaptics.ts` (`MobileHapticPulse`) |
| Automated accessibility sweep (axe-core in CI) | `tests/e2e/accessibility-axe.spec.ts`, `.github/workflows/ci.yml` |
| Icon chain (one brand mark → full teal-tile suite) | `scripts/gen-favicons.py`, `public/assets/brand/favicon.svg` |
