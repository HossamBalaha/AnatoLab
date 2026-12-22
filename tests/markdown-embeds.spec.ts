import { describe, expect, it } from "vitest"
import { BuildEmbedBlock, BuildVaultExport, type VaultSection } from "@/lib/markdownExport"
import { readZip } from "./helpers/zip"

/**
 * markdown-embeds.spec.ts — the vault export's 3D embed blocks
 * (EXPORT-VAULT / VAULT-EMBED): every structure page (bookmarks, cases,
 * quiz rationales) carries an anatolab-embed block under its title — the
 * documented parameter comment, the lazy iframe into the app's embed
 * mode and the plain-markdown deep link — gated by the includeEmbeds
 * export option (default on).
 */

const BASE = "https://study.example.org"

/** Read one vault file's markdown back out of the ZIP. */
function readVaultFile(sections: VaultSection[], name: string, opts?: { includeEmbeds?: boolean; baseUrl?: string }): string {
  const bytes = BuildVaultExport(sections, { generatedAt: Date.parse("2025-06-01T12:00:00Z"), includeEmbeds: opts?.includeEmbeds, baseUrl: opts?.baseUrl ?? BASE })
  const byName = new Map(readZip(bytes).map((e) => [e.name, new TextDecoder().decode(e.data)]))
  const found = byName.get(name)
  if (found == null) throw new Error(`no vault file: ${name}`)
  return found
}

describe("BuildEmbedBlock — the anatolab-embed snippet", () => {
  it("renders the iframe into the app's embed mode with a lazy, titled frame", () => {
    const block = BuildEmbedBlock({ system: "skeletal", sid: "femur", name: "Femur" }, BASE)
    expect(block).toContain(`<iframe src="${BASE}#/atlas/skeletal/femur?embed=1"`)
    expect(block).toContain('loading="lazy"')
    expect(block).toContain('title="AnatoLab 3D view — Femur"')
    expect(block).toContain("border-radius:12px")
  })

  it("documents its parameters in the anatolab-embed comment (structure, view, theme)", () => {
    const block = BuildEmbedBlock({ system: "cardiovascular", sid: "left-ventricle", name: "Left ventricle" }, BASE)
    expect(block).toContain("<!-- anatolab-embed")
    expect(block).toContain("structure: left-ventricle (cardiovascular)")
    expect(block).toContain("view: focus")
    expect(block).toContain("theme: follow")
    expect(block).toContain("src: ")
  })

  it("carries the plain-markdown deep link beside the iframe", () => {
    const block = BuildEmbedBlock({ system: "skeletal", sid: "femur", name: "Femur" }, BASE)
    expect(block).toContain("[Open the interactive 3D view — Femur](https://study.example.org#/atlas/skeletal/femur)")
    // the deep link rides the plain route — only the iframe carries the embed flag
    expect(block).not.toContain("](https://study.example.org#/atlas/skeletal/femur?embed=1)")
  })

  it("escapes a structure name that tries to break the attribute", () => {
    const block = BuildEmbedBlock({ system: "nervous", sid: "x", name: 'Evil" <script>' }, BASE)
    expect(block).not.toContain('Evil"')
  })
})

describe("BuildVaultExport — the embed blocks in the archive", () => {
  const EMBEDS = [{ system: "skeletal", sid: "femur", name: "Femur" }]

  it("places the embed under the title, before the body (the frontmatter area)", () => {
    const md = readVaultFile([
      { folder: "Bookmarks", files: [{ name: "Femur", markdown: "Saved atlas structure.", embeds: EMBEDS }] },
    ], "Bookmarks/femur.md")
    const titleAt = md.indexOf("# Femur")
    const embedAt = md.indexOf("anatolab-embed")
    const bodyAt = md.indexOf("Saved atlas structure.")
    expect(titleAt).toBeGreaterThanOrEqual(0)
    expect(embedAt).toBeGreaterThan(titleAt)
    expect(bodyAt).toBeGreaterThan(embedAt)
    expect(md).toContain(`${BASE}#/atlas/skeletal/femur?embed=1`)
  })

  it("renders every embed of a multi-embed page (the weakest-structures page)", () => {
    const md = readVaultFile([
      {
        folder: "Quiz rationales",
        files: [
          {
            name: "Quiz history and mastery",
            markdown: "## Exam history",
            embeds: [
              { system: "skeletal", sid: "femur", name: "Femur" },
              { system: "cardiovascular", sid: "aorta", name: "Aorta" },
            ],
          },
        ],
      },
    ], "Quiz rationales/quiz-history-and-mastery.md")
    expect(md).toContain("#/atlas/skeletal/femur?embed=1")
    expect(md).toContain("#/atlas/cardiovascular/aorta?embed=1")
    expect(md).toContain("## Exam history")
  })

  it("respects the includeEmbeds=false option: no iframe, no block", () => {
    const md = readVaultFile([
      { folder: "Cases", files: [{ name: "The calf pain", markdown: "**System** — cardiovascular", embeds: EMBEDS }] },
    ], "Cases/the-calf-pain.md", { includeEmbeds: false })
    expect(md).not.toContain("anatolab-embed")
    expect(md).not.toContain("iframe")
    expect(md).toContain("**System** — cardiovascular")
  })

  it("renders embeds by default (includeEmbeds defaults on for structure pages)", () => {
    const md = readVaultFile([
      { folder: "Bookmarks", files: [{ name: "Femur", markdown: "body", embeds: EMBEDS }] },
    ], "Bookmarks/femur.md")
    expect(md).toContain("anatolab-embed")
    expect(md).toContain("<iframe")
  })

  it("leaves plain pages (no embeds) byte-for-byte as before", () => {
    // the renderer writes the page heading from the file's name — the body
    // carries only its own prose, exactly like the pre-embed export did
    const md = readVaultFile([
      { folder: "Labs", files: [{ name: "The cardiac pump", markdown: "- reading" }] },
    ], "Labs/the-cardiac-pump.md")
    expect(md).toBe("# The cardiac pump\n\n- reading\n")
  })
})
