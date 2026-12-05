/**
 * printQuiz.ts — QUIZ-PAPER: purpose-built paper worksheets for the
 * interactive quiz modes (PRINT-V2's quiz tier).
 *
 * The old quiz print path cloned the LIVE page through the print portal:
 * the microanatomy round printed a bare column of unlettered option text
 * under an oversized plate, the 3D-ID page printed a blank canvas box next
 * to its answer card, and the MCQ run printed stripped button rows without
 * their A/B/C/D letters — "not good shaped", exactly as reported. A quiz
 * page is an INTERACTIVE instrument; its paper twin is a WORKSHEET, so this
 * module builds one from the quiz's own data instead of cloning the DOM:
 *
 *  - numbered stems, each with an optional bounded plate image,
 *  - lettered options in bordered rows (the paper circle-the-letter idiom,
 *    the same language the printed-exam PDF rides),
 *  - a fill-in answer line for modes with no text options (the 3D-ID hunt),
 *  - an answer-key section that always starts a fresh page,
 *  - a print-friendly instruction strip the caller pre-translates.
 *
 * The builder returns a detached HTMLElement the caller hands to
 * `usePrintScope`'s builder form — the print portal stamps its letterhead
 * above it and the global print CSS hides the whole app.
 */

/** One worksheet question. */
export interface PaperQuizItem {
  /** the question stem as printed */
  stem: string
  /** a small right-aligned meta note on the stem line (e.g. "H&E · low power") */
  meta?: string
  /** an optional plate image printed under the stem (hot-linked; prints
   *  when the browser loads remote images) */
  image?: { url: string; alt: string; credit?: string }
  /** the lettered options; letters are stamped A, B, C, … */
  options?: string[]
  /** the answer-key entry for this item ("B — Hyaline cartilage"); items
   *  without an entry are skipped in the key (teacher-graded modes) */
  answer?: string
}

/** The whole worksheet. */
export interface PaperQuizSpec {
  /** the instruction strip under the letterhead (pre-translated by caller) */
  instructions?: string
  /** the worksheet's items in print order */
  items: PaperQuizItem[]
  /** the answer-key section's heading (pre-translated) */
  keyLabel?: string
  /** print the answer key page (default true) */
  includeKey?: boolean
}

/** The option letters the paper prints (A, B, C, …). */
const PAPER_LETTERS = "ABCDEFGH".split("")

/** The worksheet's own copy of the shared <p> helper. */
function para(text: string, className?: string): HTMLParagraphElement {
  const el = document.createElement("p")
  if (className != null) el.className = className
  el.textContent = text
  return el
}

/** Build the paper worksheet as a detached element (for the print portal). */
export function buildPaperQuizElement(spec: PaperQuizSpec): HTMLElement {
  const root = document.createElement("div")
  root.className = "al-paper-quiz"

  // the instruction strip — a bordered, italic note the student reads first
  if (spec.instructions != null && spec.instructions.length > 0) {
    root.appendChild(para(spec.instructions, "al-paper-instructions"))
  }

  // the questions — one numbered item per stem
  const list = document.createElement("ol")
  list.className = "al-paper-items"
  for (const item of spec.items) {
    list.appendChild(buildPaperItem(item))
  }
  root.appendChild(list)

  // the answer key — always a fresh page, numbered to match the items
  const includeKey = spec.includeKey !== false
  if (includeKey && spec.items.some((i) => i.answer != null)) {
    const key = document.createElement("section")
    key.className = "al-paper-key"
    const heading = document.createElement("h2")
    heading.textContent = spec.keyLabel != null && spec.keyLabel.length > 0 ? spec.keyLabel : "Answer key"
    key.appendChild(heading)
    const keyList = document.createElement("ol")
    keyList.className = "al-paper-key-list"
    for (const item of spec.items) {
      const li = document.createElement("li")
      li.textContent = item.answer ?? "—"
      keyList.appendChild(li)
    }
    key.appendChild(keyList)
    root.appendChild(key)
  }
  return root
}

/** Build one numbered worksheet item. */
function buildPaperItem(item: PaperQuizItem): HTMLLIElement {
  const li = document.createElement("li")
  li.className = "al-paper-item"

  // the stem line (+ its small meta note)
  const stem = document.createElement("p")
  stem.className = "al-paper-stem"
  stem.textContent = item.stem
  if (item.meta != null && item.meta.length > 0) {
    const meta = document.createElement("span")
    meta.className = "al-paper-meta"
    meta.textContent = item.meta
    stem.appendChild(meta)
  }
  li.appendChild(stem)

  // the optional plate — bounded, credited, kept whole on one page
  if (item.image != null) {
    const figure = document.createElement("figure")
    figure.className = "al-paper-plate"
    const img = document.createElement("img")
    img.src = item.image.url
    img.alt = item.image.alt
    figure.appendChild(img)
    if (item.image.credit != null && item.image.credit.length > 0) {
      const cap = document.createElement("figcaption")
      cap.textContent = item.image.credit
      figure.appendChild(cap)
    }
    li.appendChild(figure)
  }

  // the lettered options — the circle-the-letter paper idiom
  if (item.options != null && item.options.length > 0) {
    const options = document.createElement("ul")
    options.className = "al-paper-options"
    item.options.forEach((text, i) => {
      const row = document.createElement("li")
      const letter = document.createElement("span")
      letter.className = "al-paper-letter"
      letter.textContent = PAPER_LETTERS[i] ?? "?"
      const label = document.createElement("span")
      label.className = "al-paper-option-text"
      label.textContent = text
      row.appendChild(letter)
      row.appendChild(label)
      options.appendChild(row)
    })
    li.appendChild(options)
  } else {
    // no text options (a find-it-on-the-model hunt): a fill-in answer line
    li.appendChild(para("· · · · · · · · · · · · · · · · · · · · · · · · · · · · · · · · ·", "al-paper-blank"))
  }
  return li
}
