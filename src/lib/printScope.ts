/**
 * printScope.ts — PRINT-V2: the advanced, per-content print pipeline.
 *
 * The old print story was one global `window.print()` with a thin CSS layer:
 * whatever the DOM looked like on screen is what printed — scroll rails were
 * clipped mid-list, rounded cards broke across pages, the 3D viewport and
 * control racks printed as blank boxes, and the Lessons page printed the
 * whole hub (rail + every section) instead of the one lesson being read.
 *
 * This engine gives every deep content page a *print scope* — the single
 * subtree that IS the printable document:
 *
 *  - a page registers its scope (a DOM element or a builder) through
 *    `usePrintScope`; Ctrl+P / the Print button both flow through the
 *    browser's `beforeprint` event, so the special treatment is not
 *    opt-in per button — the keyboard shortcut gets it too;
 *  - on `beforeprint` the scope subtree is cloned into a dedicated
 *    `#al-print-root` portal (appended to <body>), cleaned of controls
 *    (`[data-noprint]`, `[data-print-hide]`, `print:hidden`), and stamped
 *    with a print header (title · system · date · AnatoLab);
 *  - the `@media print` layer then hides the whole app (`#root`) and
 *    prints ONLY the portal — unwrapped from every scroll container,
 *    grid collapsed to one readable column, page-break rules per block;
 *  - on `afterprint` the portal is removed again (nothing leaks).
 *
 * Pages without a registered scope keep the default path: the app prints
 * as before, but the base print CSS now also expands clipped scroll areas
 * so nothing is cut off at a container edge.
 */
import { useEffect, useRef } from "react"
import { collectImageUrls, inlinePrintImages, preloadPrintImages } from "@/lib/printImages"

/** What a page registers: either the live element (cloned at print time) or
 *  a builder returning a fresh element (pages that want to compose). */
export type PrintScopeSource = HTMLElement | null | (() => HTMLElement | null)

/** The registration a page currently holds (the LAST registered scope on the
 *  page wins — the deepest content view, e.g. the open lesson). */
interface PrintScopeRegistration {
  source: PrintScopeSource
  title: string
  subtitle?: string
}

/** The live stack of registrations (mount order). The most recent one is the
 *  active scope — a page-level scope is replaced by the deeper lesson-level
 *  scope mounted inside it. */
const registrations: PrintScopeRegistration[] = []

/** The portal element id — one per document, created lazily. */
const PRINT_ROOT_ID = "al-print-root"

/** The <html> class flipped while a scoped print is live. */
const PRINTING_CLASS = "al-printing"

/** Create (or fetch) the hidden print portal container. */
function ensurePrintRoot(): HTMLElement {
  let root = document.getElementById(PRINT_ROOT_ID)
  if (root == null) {
    root = document.createElement("div")
    root.id = PRINT_ROOT_ID
    // screen-invisible (display: none) — the print layer flips it to block
    root.style.display = "none"
    document.body.appendChild(root)
  }
  return root
}

/** Whether a scoped print is currently armed (tests + diagnostics). */
export function hasActivePrintScope(): boolean {
  return registrations.length > 0
}

/** Register a print scope — returns the unregister function. Pages should
 *  prefer the `usePrintScope` hook; this imperative form is for non-React
 *  call sites (dialogs that own their own printable document). */
export function registerPrintScope(reg: PrintScopeRegistration): () => void {
  registrations.push(reg)
  return () => {
    const idx = registrations.indexOf(reg)
    if (idx >= 0) registrations.splice(idx, 1)
  }
}

/** The hook form — registers for the component's lifetime. `source` may be a
 *  ref-current read at print time (pass a getter) so late-rendering content
 *  is picked up. StrictMode-safe (double mount registers/unregisters).
 *
 *  PRINT-SCOPE-STALE (the fix this pass): a builder closure that reads
 *  component state (the quiz paper specs read `rounds`/`items`) used to be
 *  captured ONCE — the registration froze at the FIRST render's state (the
 *  empty, still-loading one) and the print armed as nothing. The latest
 *  source now rides a ref the wrapper resolves at print time, so every
 *  re-render's builder — and every element source — stays live. */
export function usePrintScope(
  source: PrintScopeSource,
  title: string,
  subtitle?: string,
): void {
  const latest = useRef(source)
  // keep the newest source without re-registering (the wrapper reads it
  // lazily, at print time)
  useEffect(() => {
    latest.current = source
  })
  useEffect(() => {
    const registration: PrintScopeRegistration = {
      source: () => {
        const now = latest.current
        return typeof now === 'function' ? now() : now
      },
      title,
      subtitle,
    }
    const unregister = registerPrintScope(registration)
    return unregister
    // the scope object identity is intentionally NOT a dependency — the
    // wrapper resolves the latest source lazily, so stale closures are
    // impossible.
  }, [title, subtitle])
}

/** Resolve a source to an element at print time. */
function resolveSource(source: PrintScopeSource): HTMLElement | null {
  if (source == null) return null
  if (typeof source !== "function") return source
  try {
    return source()
  } catch {
    return null
  }
}

/** Deep-clone a scope element and clean it for paper:
 *  - interactive chrome (`[data-noprint]`, `[data-print-hide]`, the Tailwind
 *    `print:hidden` survivors) is removed;
 *  - inline opacity/transform leftovers from framer-motion entrances are
 *    reset (entrance states could freeze content half-faded on paper);
 *  - element ids are de-duplicated (the app keeps its anchors — the clone
 *    must not shadow them) by suffixing `-print`.
 */
function buildPrintClone(scope: HTMLElement): HTMLElement {
  const clone = scope.cloneNode(true) as HTMLElement
  // strip the never-print controls from the clone
  const drop = clone.querySelectorAll("[data-noprint], [data-print-hide], .print\\:hidden")
  drop.forEach((el) => el.remove())
  // neutralize motion leftovers WITHOUT touching KaTeX (KaTeX positions its
  // glyph stacks with transforms — those must survive)
  const movers = clone.querySelectorAll<HTMLElement>("[style]")
  for (const el of movers) {
    if (el.classList.contains("katex") || el.closest(".katex") != null) continue
    const style = el.getAttribute("style") ?? ""
    if (style.includes("opacity") || style.includes("transform")) {
      if (/opacity:\s*0/.test(style)) {
        el.style.opacity = "1"
      }
      el.style.transform = ""
    }
  }
  // re-key the clone's ids so the live document keeps its unique anchors
  const withId = clone.querySelectorAll("[id]")
  withId.forEach((el) => {
    el.id = `${el.id}-print`
  })
  return clone
}

/** Build the print header band — the paper document's own letterhead
 *  (PDF-ADV: the branded band — logo mark, wordmark, meta chips and the
 *  two-tone rule — matching the jsPDF artifacts' executive band). */
function buildPrintHead(title: string, subtitle?: string): HTMLElement {
  const head = document.createElement("header")
  head.className = "al-print-head"

  // the brand row — the mark square + the wordmark column
  const brand = document.createElement("div")
  brand.className = "al-print-brand"
  const mark = document.createElement("span")
  mark.className = "al-print-mark"
  mark.setAttribute("aria-hidden", "true")
  mark.textContent = "A"
  brand.appendChild(mark)
  const brandText = document.createElement("div")
  brandText.className = "al-print-brand-text"
  const brandName = document.createElement("p")
  brandName.className = "al-print-brand-name"
  brandName.textContent = "AnatoLab"
  const brandTag = document.createElement("p")
  brandTag.className = "al-print-brand-tag"
  brandTag.textContent = "3D anatomy & physiology study lab"
  brandText.appendChild(brandName)
  brandText.appendChild(brandTag)
  brand.appendChild(brandText)

  // the document's own title + stamped meta (subtitle · date · brand)
  const titleLine = document.createElement("h1")
  titleLine.textContent = title
  const meta = document.createElement("p")
  meta.className = "al-print-meta"
  const date = new Date().toLocaleDateString()
  meta.textContent =
    subtitle != null && subtitle.length > 0 ? `${subtitle} · ${date}` : date
  brand.appendChild(titleLine)
  brand.appendChild(meta)
  head.appendChild(brand)
  return head
}

/** Arm the scoped print: clone the active scope into the portal. Returns
 *  whether a scope was actually rendered (false → default print path).
 *  PRINT-IMG-READY: every <img> in the clone whose URL sits in the session
 *  preload cache is swapped to its data URL — synchronously, at arm time —
 *  so plates print from memory instead of racing the print snapshot. */
export function armPrintScope(): boolean {
  const active = registrations[registrations.length - 1]
  if (active == null) return false
  const scope = resolveSource(active.source)
  if (scope == null) return false
  const root = ensurePrintRoot()
  // a fresh arm clears any stale content first (idempotent)
  root.replaceChildren()
  root.appendChild(buildPrintHead(active.title, active.subtitle))
  const clone = buildPrintClone(scope)
  inlinePrintImages(clone)
  root.appendChild(clone)
  document.documentElement.classList.add(PRINTING_CLASS)
  return true
}

/** Tear the scoped print down (afterprint / abort). */
export function disarmPrintScope(): void {
  document.documentElement.classList.remove(PRINTING_CLASS)
  const root = document.getElementById(PRINT_ROOT_ID)
  if (root != null) root.replaceChildren()
}

/** The image URLs the ACTIVE print scope references (null when no scope
 *  is registered) — the preload set the async print path fetches BEFORE
 *  the dialog opens. Building the scope element twice is safe: the
 *  builders are pure document builders. */
export function activeScopeImageUrls(): string[] | null {
  const active = registrations[registrations.length - 1]
  if (active == null) return null
  const scope = resolveSource(active.source)
  if (scope == null) return null
  return collectImageUrls(scope)
}

/** PRINT-IMG-READY: prepare, then print. Intercepts the print trigger,
 *  preloads every plate the active scope references (progress reported
 *  through the callback), and only THEN calls back — the caller opens
 *  `window.print()`, whose synchronous `beforeprint` now arms a clone
 *  whose plates are already in memory. Single-flight: a second trigger
 *  while a preparation runs rides the running one. */
export async function preparePrintScope(
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  if (prepareInFlight != null) return prepareInFlight
  const run = (async () => {
    try {
      const urls = activeScopeImageUrls()
      if (urls != null && urls.length > 0) {
        await preloadPrintImages(urls, (p) => onProgress?.(p.done, p.total))
      }
    } catch {
      /* a failed preload never blocks the print — the clone keeps remote srcs */
    } finally {
      prepareInFlight = null
    }
  })()
  prepareInFlight = run
  return run
}
let prepareInFlight: Promise<void> | null = null

/** Wire the global listeners ONCE per document (imported from main.tsx).
 *  Both the keyboard shortcut and window.print() fire `beforeprint`, so the
 *  per-lesson treatment cannot be bypassed by pressing Ctrl+P.
 *  PRINT-IMG-READY: the Ctrl+P keydown itself is intercepted so the plates
 *  preload BEFORE the dialog opens — `beforeprint` cannot await, so the
 *  synchronous arm could otherwise only use what was already cached. The
 *  interceptor routes the shortcut through the same async prepare path
 *  the Print button rides (a suppressed native path, then window.print()). */
export function installPrintScopeListeners(): void {
  window.addEventListener("beforeprint", () => {
    armPrintScope()
  })
  window.addEventListener("afterprint", () => {
    disarmPrintScope()
  })
  document.addEventListener("keydown", (ev) => {
    const key = ev.key ?? ""
    if (!(ev.ctrlKey || ev.metaKey) || key.toLowerCase() !== "p") return
    // the browser's own accelerator would open the dialog before any image
    // could load — suppress it and run the prepared path instead
    ev.preventDefault()
    ev.stopImmediatePropagation()
    void onPreparePrintKeyboard()
  })
}

/** The keyboard path's progress: one honest toast while the plates load,
 *  then the dialog. Failures still print (the arm keeps remote srcs). */
async function onPreparePrintKeyboard(): Promise<void> {
  const urls = activeScopeImageUrls()
  if (urls == null || urls.length === 0) {
    window.print()
    return
  }
  const [{ toast }, i18nModule] = await Promise.all([
    import("sonner"),
    import("@/i18n"),
  ])
  const t = i18nModule.default.t.bind(i18nModule.default)
  let last = -1
  const onProgress = (done: number, total: number) => {
    if (done === last) return
    last = done
    if (done < total) {
      toast.loading(t("common.printPrep", { done, total }), {
        id: "al-print-prep",
        description: t("common.printPrepHint"),
      })
    }
  }
  try {
    const result = await preparePrintScope(onProgress)
    void result
    toast.dismiss("al-print-prep")
  } catch {
    toast.dismiss("al-print-prep")
  }
  window.print()
}
