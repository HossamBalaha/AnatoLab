/**
 * markdownExport.ts — the Obsidian / Notion vault export (EXPORT-VAULT).
 *
 * Study data leaves the app as a plain Markdown folder tree inside one
 * ZIP: one lab report per physiology topic (built by the same
 * notebookToMarkdown the in-app export uses), the bookmarked atlas
 * structures with links back into the running app, the persisted quiz
 * history and per-structure mastery, and every authored clinical case.
 * Images stay hot-linked to their original sources — the vault ships no
 * binary copies, and the README says so plainly. Pure builders + browser
 * download helpers; file content is English like every other exported
 * report in the app.
 */

import { CreateZip } from "@/lib/zipWriter"
import { downloadBinaryFile } from "@/lib/apkgExport"
import { notebookToMarkdown, useNotebookStore, type NoteEntry } from "@/stores/notebook"
import { useProgressStore, masteryPct } from "@/stores/progress"
import { loadFigures, loadPhysio, loadSystem } from "@/content/loader"
import { loadAuthoredCases } from "@/features/atlas/authoredCases"
import { SYSTEMS } from "@/lib/utils"

/** The fixed folders of the vault. */
export type VaultFolder = "Labs" | "Bookmarks" | "Quiz rationales" | "Cases"

/** A remote image referenced by a vault file (never fetched at export). */
export interface VaultImage {
  name: string
  url: string
}

/** One Markdown file of the vault. */
export interface VaultFile {
  name: string
  markdown: string
  images?: VaultImage[]
  /** 3D embed blocks rendered under the title — one per structure this
   *  page is about (the bookmarks / cases / quiz-rationale pages). */
  embeds?: VaultEmbed[]
}

/** A 3D atlas embed riding in a vault page: the iframe back into the
 *  running app's embed mode plus the plain-markdown deep link. */
export interface VaultEmbed {
  system: string
  sid: string
  name: string
}

/** The options of one vault build. */
export interface VaultExportOptions {
  generatedAt?: number
  /** render the embed blocks (default true — the vault ships interactive
   *  3D views back into the running app when it is reachable). */
  includeEmbeds?: boolean
  /** the app's externally reachable base (origin + deploy base); derived
   *  from the running page at export time when omitted. */
  baseUrl?: string
}

/** The app's base URL for vault links — location.origin plus the deploy
 *  base at export time (empty outside a browser — a pure build then
 *  renders the deep-link lines with no origin prefix). */
export function VaultBaseUrl(): string {
  if (typeof window === "undefined" || window.location == null) return ""
  const base = import.meta.env.BASE_URL || "/"
  return `${window.location.origin}${base}`
}

/** Build one anatolab-embed block: the documented parameter header (the
 *  `anatolab-embed` snippet vocabulary: structure, view=focus, theme
 *  follow), the lazy iframe into the app's embed mode, and the plain
 *  markdown deep link for vault tools that strip HTML. */
export function BuildEmbedBlock(embed: VaultEmbed, baseUrl: string): string {
  const route = `${baseUrl}#/atlas/${embed.system}/${embed.sid}?embed=1`
  const deepLink = `${baseUrl}#/atlas/${embed.system}/${embed.sid}`
  const safeName = embed.name.replace(/["<>]/g, "")
  const lines: string[] = []
  lines.push(`<!-- anatolab-embed — the interactive 3D view this page is about.`)
  lines.push(`     structure: ${embed.sid} (${embed.system.replace(/-/g, " ")}) — the atlas opens focused on it`)
  lines.push(`     view: focus — the embed mode hides the app chrome and shows the structure view`)
  lines.push(`     theme: follow — the embed follows the saved AnatoLab theme of the browser that opens it`)
  lines.push(`     src: ${route} -->`)
  lines.push(`<iframe src="${route}" style="width:100%;aspect-ratio:16/10;border:0;border-radius:12px" loading="lazy" title="AnatoLab 3D view — ${safeName}"></iframe>`)
  lines.push(``)
  lines.push(`[Open the interactive 3D view — ${safeName}](${deepLink})`)
  return lines.join("\n")
}

/** One folder of the vault. */
export interface VaultSection {
  folder: VaultFolder
  files: VaultFile[]
}

/** Build the vault ZIP: a README at the root plus one slugged .md per file
 *  under its folder. Deterministic — same sections, same bytes. */
export function BuildVaultExport(sections: VaultSection[], opts: VaultExportOptions = {}): Uint8Array {
  const stamp = new Date(opts.generatedAt ?? Date.now())
  const includeEmbeds = opts.includeEmbeds ?? true
  const baseUrl = opts.baseUrl ?? VaultBaseUrl()
  const used = new Map<string, string>()
  const entries: { name: string; bytes: string }[] = []
  const presentFolders: string[] = []
  for (const section of sections) {
    if (section.files.length === 0) continue
    presentFolders.push(section.folder)
    for (const file of section.files) {
      const base = Slugify(file.name)
      // keep names unique inside a folder — a second "cardiac-pump" becomes "cardiac-pump-2"
      let name = base
      let n = 2
      while (used.has(`${section.folder}/${name}`)) name = `${base}-${n++}`
      used.set(`${section.folder}/${name}`, name)
      entries.push({ name: `${section.folder}/${name}.md`, bytes: RenderVaultFile(file, { includeEmbeds, baseUrl }) })
    }
  }
  entries.unshift({ name: "README.md", bytes: vaultReadme(stamp, presentFolders) })
  return CreateZip(entries)
}

/** Render one vault file to Markdown (title from the name, embed blocks
 *  under the title, body, images). */
function RenderVaultFile(file: VaultFile, opts: { includeEmbeds: boolean; baseUrl: string }): string {
  const lines: string[] = []
  lines.push(`# ${file.name}`)
  lines.push("")
  // the 3D embeds ride under the title — the page's frontmatter area — so
  // the interactive view is the first thing a vault reader meets
  if (opts.includeEmbeds && file.embeds != null && file.embeds.length > 0) {
    for (const embed of file.embeds) {
      lines.push(BuildEmbedBlock(embed, opts.baseUrl))
      lines.push("")
    }
  }
  lines.push(file.markdown.trim())
  lines.push("")
  if (file.images != null && file.images.length > 0) {
    lines.push("---")
    lines.push("")
    lines.push("## Images")
    lines.push("")
    for (const img of file.images) {
      lines.push(`![${img.name}](${img.url})`)
      lines.push(`- [${img.name}](${img.url})`)
    }
    lines.push("")
  }
  return lines.join("\n")
}

/** The vault README: what the export is, when it was made, what rides in. */
function vaultReadme(stamp: Date, folders: string[]): string {
  const lines: string[] = []
  lines.push("# AnatoLab vault export")
  lines.push("")
  lines.push(`Generated ${stamp.toLocaleString()} — study data exported from AnatoLab as plain Markdown, made for Obsidian / any Markdown tool.`)
  lines.push("")
  lines.push("## What's inside")
  lines.push("")
  if (folders.length === 0) {
    lines.push("_Nothing yet — study something in AnatoLab and export again._")
  } else {
    for (const folder of folders) {
      lines.push(`- \`${folder}/\` — ${folderBlurb(folder)}`)
    }
  }
  lines.push("")
  lines.push("## About the 3D views")
  lines.push("")
  lines.push("Structure pages carry an `anatolab-embed` block — an iframe into the running app's embed mode plus a plain link. They need the app to be reachable from this device (a local copy of the vault opened offline shows the links, not the views).")
  lines.push("")
  lines.push("## About images")
  lines.push("")
  lines.push("Figures stay linked to their original sources (Wikimedia Commons and friends); this vault contains no binary copies of them. A local copy would need a network fetch at export time.")
  lines.push("")
  lines.push("_Generated by AnatoLab — everything here was created on your device._")
  return lines.join("\n")
}

/** One line per folder explaining what lives in it. */
function folderBlurb(folder: string): string {
  switch (folder) {
    case "Labs":
      return "one lab report per physiology topic (auto-logged scenarios, parameters, readings, predictions, self-checks)"
    case "Bookmarks":
      return "the saved atlas structures — one page per structure, each with the interactive 3D view and a link back into the app"
    case "Quiz rationales":
      return "the persisted exam history and per-structure mastery (see the file's own note about session-scoped explanations)"
    case "Cases":
      return "the authored clinical cases: presentation, findings, localization, trace and diagnosis"
    default:
      return "exported notes"
  }
}

/** Slug a display name into a safe file stem: lowercase, dashes, trimmed. */
export function Slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
  return slug.length > 0 ? slug : "note"
}

// ——— the collectors (browser-side: read the stores, resolve content) ————

/** A structure lookup across every system's anatomy (built once per call). */
async function structureIndex(): Promise<Map<string, { name: string; system: string }>> {
  const index = new Map<string, { name: string; system: string }>()
  for (const system of SYSTEMS) {
    const bundle = await loadSystem(system).catch(() => null)
    for (const s of bundle?.anatomy.structures ?? []) {
      if (!index.has(s.id)) index.set(s.id, { name: s.name.en, system })
    }
  }
  return index
}

/** The Labs section: one notebookToMarkdown report per topic. */
async function collectLabs(books: Record<string, NoteEntry[]>): Promise<VaultSection> {
  const figures = await loadFigures().catch(() => null)
  const files: VaultFile[] = []
  for (const [topic, entries] of Object.entries(books)) {
    if (entries.length === 0) continue
    const file = await loadPhysio(topic).catch(() => null)
    const title = file?.title?.en ?? topic
    // the lab's system figures ride as hot-linked images (no binary fetch)
    const images =
      figures
        ?.filter((f) => f.url != null && f.systems?.includes(file?.system ?? ""))
        .slice(0, 2)
        .map((f) => ({ name: f.title, url: f.url! })) ?? []
    files.push({
      name: title,
      markdown: notebookToMarkdown(topic, title, entries),
      images,
    })
  }
  return { folder: "Labs", files }
}

/** The Bookmarks section: ONE PAGE PER bookmarked atlas structure —
 *  each with the 3D embed block and the deep link back into the running
 *  app. Composite keys without an atlas route (quiz picks, self-checks)
 *  honestly keep one shared list file and no embed. */
async function collectBookmarks(sids: string[]): Promise<VaultSection> {
  const index = await structureIndex()
  const files: VaultFile[] = []
  const others: string[] = []
  for (const sid of sids) {
    const found = index.get(sid)
    if (found == null) {
      // composite keys (quiz picks, self-checks) have no atlas route — keep the label honest
      const pretty = sid
        .replace(/^selfcheck:/, "Self-check: ")
        .replace(/[:_]/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase())
      others.push(`- ${pretty} _(${sid})_`)
      continue
    }
    files.push({
      name: found.name,
      markdown: `Saved atlas structure, exported from the AnatoLab bookmarks.`,
      embeds: [{ system: found.system, sid, name: found.name }],
    })
  }
  if (others.length > 0) {
    files.push({
      name: "Bookmarked items",
      markdown: ["Saved items without an atlas route (quiz picks, self-checks):", "", ...others].join("\n"),
    })
  }
  if (files.length === 0) {
    files.push({ name: "Bookmarked structures", markdown: "_No bookmarks yet._" })
  }
  return { folder: "Bookmarks", files }
}

/** The Quiz rationales section: exam history + mastery, honestly framed —
 *  plus the 3D embeds of the three weakest structures so the vault reader
 *  can jump straight into revising them. */
async function collectQuizRationales(): Promise<VaultSection> {
  const { exams, mastery } = useProgressStore.getState()
  const lines: string[] = []
  lines.push("> Per-question explanations live only inside a running quiz session — they are not persisted between sessions. This file carries what AnatoLab keeps: the exam history and the per-structure mastery ledger. Open a quiz and use its report export for the session-level rationales.")
  lines.push("")
  lines.push("## Exam history")
  lines.push("")
  if (exams.length === 0) {
    lines.push("_No exams recorded yet._")
  } else {
    for (const exam of exams) {
      lines.push(`- **${exam.date}** — ${exam.blueprint}: ${exam.correct}/${exam.total} (${Math.round(exam.scorePct)}%)`)
    }
  }
  lines.push("")
  lines.push("## Weakest structures (most misses first)")
  lines.push("")
  const index = await structureIndex()
  const ranked = Object.entries(mastery)
    .filter(([, m]) => m.wrong > 0)
    .sort((a, b) => b[1].wrong - a[1].wrong || b[1].seen - a[1].seen)
    .slice(0, 25)
  if (ranked.length === 0) {
    lines.push("_No misses recorded yet._")
  } else {
    for (const [sid, m] of ranked) {
      const name = index.get(sid)?.name ?? sid
      lines.push(`- ${name} — ${m.correct}/${m.seen} correct (${Math.round(masteryPct(m) * 100)}%), ${m.wrong} misses`)
    }
  }
  lines.push("")
  // the 3D views of the weakest structures ride as embeds on this page —
  // the vault reader opens the exact views worth revising
  const embeds: VaultEmbed[] = ranked
    .map(([sid]) => {
      const found = index.get(sid)
      return found != null ? { system: found.system, sid, name: found.name } : null
    })
    .filter((e): e is VaultEmbed => e != null)
    .slice(0, 3)
  return { folder: "Quiz rationales", files: [{ name: "Quiz history and mastery", markdown: lines.join("\n"), embeds }] }
}

/** The Cases section: one file per authored clinical case — each carrying
 *  the 3D embed of its localization structure. */
async function collectCases(): Promise<VaultSection> {
  const index = await structureIndex()
  const files: VaultFile[] = loadAuthoredCases().map((c) => {
    const lines: string[] = []
    lines.push(`**System** — ${c.system}`)
    lines.push("")
    lines.push("## Presentation")
    lines.push("")
    lines.push(c.presentation)
    lines.push("")
    lines.push("## Findings")
    lines.push("")
    lines.push(c.findings)
    lines.push("")
    lines.push("## Localization")
    lines.push("")
    lines.push(`Target structure: \`${c.localizationSid}\``)
    lines.push("")
    lines.push(c.localizationWhy)
    lines.push("")
    lines.push("## Trace")
    lines.push("")
    lines.push(`Circuit \`${c.circuitId}\` — ${c.traceNote}`)
    lines.push("")
    lines.push("## Diagnosis")
    lines.push("")
    lines.push(c.question)
    lines.push("")
    c.options.forEach((opt, i) => {
      lines.push(`${i + 1}. ${i === c.answer ? `**${opt}** ← correct` : opt}`)
    })
    lines.push("")
    lines.push(`**Mechanism** — ${c.explanation}`)
    lines.push("")
    lines.push(`**Bioengineering lens** — ${c.lens}`)
    lines.push("")
    const localized = index.get(c.localizationSid)
    return {
      name: c.title,
      markdown: lines.join("\n"),
      embeds: localized != null ? [{ system: localized.system, sid: c.localizationSid, name: localized.name }] : undefined,
    }
  })
  return { folder: "Cases", files }
}

/** Collect every section of the full study vault. */
export async function CollectVaultSections(): Promise<VaultSection[]> {
  const books = useNotebookStore.getState().books
  const bookmarks = useProgressStore.getState().bookmarks
  const sections: VaultSection[] = []
  sections.push(await collectLabs(books))
  if (bookmarks.length > 0) sections.push(await collectBookmarks(bookmarks))
  sections.push(await collectQuizRationales())
  const cases = await collectCases()
  if (cases.files.length > 0) sections.push(cases)
  return sections
}

// ——— the download helpers ——————————————————————————————————————————————

/** Dated vault filename — anatolab-vault-2025-01-31.zip. */
function vaultFilename(suffix: string): string {
  return `anatolab-vault-${suffix}-${new Date().toISOString().slice(0, 10)}.zip`
}

/** Export one lab notebook as a scoped vault (the drawer's button).
 *  Returns the file count inside the ZIP (README included). */
export function exportNotebookVault(topic: string, title: string, entries: NoteEntry[]): number {
  const sections: VaultSection[] = [
    { folder: "Labs", files: [{ name: title, markdown: notebookToMarkdown(topic, title, entries) }] },
  ]
  const bytes = BuildVaultExport(sections)
  downloadBinaryFile(vaultFilename(topic), bytes, "application/zip")
  return sections.reduce((n, s) => n + s.files.length, 0) + 1
}

/** Export the WHOLE study vault (labs + bookmarks + quiz history + cases).
 *  Returns the file count inside the ZIP (README included). */
export async function exportFullVault(): Promise<number> {
  const sections = await CollectVaultSections()
  const bytes = BuildVaultExport(sections)
  downloadBinaryFile(vaultFilename("all"), bytes, "application/zip")
  return sections.reduce((n, s) => n + s.files.length, 0) + 1
}
