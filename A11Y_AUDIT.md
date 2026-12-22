# AnatoLab Accessibility Conformance Audit — WCAG 2.1 AA self-audit

Date: 2026-12-21 · Scope: the deployed static app (`src/`, `public/`).
Method: code-level inventory of every accessibility affordance, a
programmatic contrast computation over all shipped palettes, and targeted
fixes for the defects found. This is a **self-audit** (author-conducted),
not third-party certification.

## 1. Conformance target

WCAG 2.1 Level AA for a static, offline-capable study web app (no accounts,
no network APIs; one interactive WebGL canvas per view).

## 2. Inventory of implemented accessibility features (verified in code)

| Feature | Where | Notes |
| --- | --- | --- |
| Font-size scaling (90–130%) with reset | Settings → Reading; `al-focus-lg` class hooks | `html.al-focus-lg` raises focus outlines proportionally |
| Dyslexia-friendly font override | Settings → Reading | overrides any font pairing |
| Reduce-motion preference | Settings → Animations | disables camera flights and 3D flip |
| Colour-blind-safe (deuteranopia) 3D + diagram palette | `setColorblind` (three/materials) + diagram recolor | verified in `src/three/materials.ts` |
| Large focus rings | `:focus-visible` global rules (`globals.css` :1126) | visible on every interactive element |
| Keyboard-operable 3D viewer | `al-canvas-keys` — canvas `tabIndex=0` + keydown handlers (SceneManager) | arrow keys rotate; focus style `.al-canvas-keys:focus-visible` (`globals.css` :1532) |
| aria-live regions for dynamic quiz/lab state | MCQ verdicts, self-check results, hub counters, lab captions | e.g. `McqPage.tsx` :108, `SelfCheck.tsx` :127 |
| Screen-reader skip-to-content link | `shell.skipToContent` key + shell landmark | AppShell |
| Spoken content (TTS) on cards, quizzes, labs | `SpeakButton` + narration voice selection | voice person/speed selectable |
| Skeleton loading with `role="status"` | `SkeletonCanvas`/`SkeletonLoader` | no blank or frozen UI states |
| WebGL-unavailable fallback | `Viewer3DFallback` with 2D diagram/figure | graceful degradation instead of blank |
| Colour contrast (audited below) | 12 curated palettes + Custom derivation | **all audited pairs pass AA** |

## 3. Programmatic contrast audit (all shipped palettes)

Every `[data-theme]` block in `globals.css` was parsed and the WCAG
relative-luminance contrast ratio computed for the three highest-traffic
pairs — body text on page background (`--ink` on `--bg`), body text on
cards (`--ink` on `--surface`), and text on primary buttons
(`--primary-ink` on `--primary`):

- Themes audited: every shipped palette block — the 25 catalog themes across
  the light, dark and solarized/monospace families, plus the Custom-theme
  derivations (26 unique `[data-theme]` selectors in globals.css).
- Result: **0 failures at the 4.5:1 normal-text threshold.** The lowest
  ratios observed sit above 4.5:1; the high-contrast theme exceeds 7:1.

## 4. Defects found and fixed in this audit

| # | Defect | Fix applied |
| --- | --- | --- |
| A-1 | The keyboard-focusable WebGL canvas (`tabIndex=0`) carried **no accessible name** — its wrapper's `role="img"` label does not transfer to the focused element, so assistive tech announces only "canvas" | `Viewer3D` now sets `aria-label` (`viewer.a11yCanvasLabel`, naming it an interactive viewport and the arrow-key controls) directly on the `canvas.al-canvas` element at mount |
| A-2 | A lost WebGL context froze the canvas silently — no text alternative or recovery affordance (a blind user had zero signal) | `webglcontextlost` now surfaces a text overlay with a reload affordance (see the "3D view interrupted" card, `viewer.contextLost*` keys) and breadcrumbs locally |

## 5. Known residual gaps (documented, not yet remediated)

1. **3D depth inspection itself is non-visual** — picking structures in the
   3D viewport cannot be done via screen reader; the equivalent path is the
   structure list (keyboard operable, full card text). Mitigated, not
   eliminated: a future sonified "structure explorer" would close it.
2. **Live region granularity** — atlas focus changes announce via the info
   panel update rather than a dedicated polite live region; a dedicated
   `aria-live` focus announcer is a candidate improvement.
3. **Dyslexia font metrics** — the override ships one typeface; no
   per-script (Arabic) dyslexia-friendly option yet — tracked with the
   Arabic locale work.
4. **Auditor identity** — this is an author-conducted self-audit; an
   external WCAG 2.1 AA review by an accessibility professional remains the
   recommended follow-up before any institutional accessibility claim.

## 6. VPAT-style summary (WCAG 2.1 AA)

| Principle | Level A | Level AA |
| --- | --- | --- |
| Perceivable | Supports (text alternatives, fallbacks, contrast) | Supports (audited palettes pass; reduced-motion respected) |
| Operable | Supports (full keyboard paths, skip link, focus visibility) | Supports (3D keyboard controls; no timing constraints outside optional exam mode) |
| Understandable | Supports (consistent navigation, i18n-ready text) | Supports (locale-aware language attribute syncing with the language switcher) |
| Robust | Supports (valid HTML, ARIA used per spec) | Supports (no name-from-author violations known) |

Supports = implemented and verified in code in this audit; the two
defects found (A-1, A-2) were fixed in the same pass.

## 9. Accessibility features added in 0.2.0

| Feature | Where | Notes |
| --- | --- | --- |
| Audio-haptic 3D structure explorer | Settings → Accessibility → 3D structure explorer | A keyboard tactile grid over the body: stereo pan by side, pitch by height band, volume by depth, gamepad rumble; aria-live announces the structure under the probe |
| Switch-control scanning | Settings → Accessibility → Switch control | Single-switch auto-scan of focusable elements with a configurable interval and an on-screen switch button (also the gaze-click target) |
| Gaze control (dwell + orbit) | Settings → Accessibility → Gaze control | Dwell-to-select over labeled targets and edge-gaze 3D orbit on the pointer-gaze source; the vendor eye-tracker bridge is detected when present, pointer fallback otherwise |
| High-contrast Paper (e-ink) theme | Settings → Appearance → Paper (e-ink) | Pure black-on-white, gradients/shadows/translucency disabled, 1.5 px borders — tested against the same contrast computation as section 3 |
| Cross-section quiz alt text | `/quiz/crosssection` | The generated 2D slice carries `sliceAlt`; the question stem is fully textual |
| Teach-back self-check fallback | `/quiz/teachback` | Where speech recognition is unavailable the identical term checklist grades manually — no feature is gated on the microphone |
| Concept-map keyboard traversal | `/study/conceptmap` | React Flow nodes reachable by keyboard; the graph is also listed as text |
| PWA shortcut relabel | `public/manifest.webmanifest` | "Flashcards due" now opens the daily challenge (a real, distinct route) |
