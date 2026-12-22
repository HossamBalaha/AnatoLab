import { describe, expect, it } from "vitest"
import { BuildVaultExport, Slugify, type VaultSection } from "@/lib/markdownExport"
import { readZip } from "./helpers/zip"

/**
 * markdown-export.spec.ts — verifies the Obsidian/Notion vault export
 * (EXPORT-VAULT): the ZIP parses back through the shared reader, the
 * README rides at the root, folders get slugged and de-duplicated file
 * names, markdown bodies survive byte-for-byte, and referenced images
 * stay hot-linked (no binary copies ride along).
 */

const SECTIONS: VaultSection[] = [
  {
    folder: "Labs",
    files: [
      { name: "The cardiac pump", markdown: "# The cardiac pump\n\n- **10:00 · Reading** — Cardiac output = 5.04 L/min" },
      { name: "Renal filtration", markdown: "## 2025-06-01\n\n- bench set", images: [{ name: "Kidney", url: "https://commons.wikimedia.org/x.png" }] },
    ],
  },
  {
    folder: "Bookmarks",
    files: [
      {
        name: "Bookmarked structures",
        markdown: "- [Femur](https://anatolab.example/atlas/skeletal/femur)",
      },
    ],
  },
  { folder: "Cases", files: [{ name: "The calf pain that became breathlessness", markdown: "**System** — cardiovascular" }] },
  { folder: "Quiz rationales", files: [] },
]

describe("BuildVaultExport — the archive layout", () => {
  it("produces a ZIP that parses back with a README at the root", () => {
    const bytes = BuildVaultExport(SECTIONS, { generatedAt: Date.parse("2025-06-01T12:00:00Z") })
    const entries = readZip(bytes)
    const names = entries.map((e) => e.name)
    expect(names[0]).toBe("README.md")
    expect(names).toContain("Labs/the-cardiac-pump.md")
    expect(names).toContain("Labs/renal-filtration.md")
    expect(names).toContain("Bookmarks/bookmarked-structures.md")
    expect(names).toContain("Cases/the-calf-pain-that-became-breathlessness.md")
  })

  it("keeps every markdown body byte-for-byte (plus the file header)", () => {
    const bytes = BuildVaultExport(SECTIONS, { generatedAt: Date.parse("2025-06-01T12:00:00Z") })
    const byName = new Map(readZip(bytes).map((e) => [e.name, new TextDecoder().decode(e.data)]))
    const lab = byName.get("Labs/the-cardiac-pump.md")!
    expect(lab).toContain("# The cardiac pump")
    expect(lab).toContain("- **10:00 · Reading** — Cardiac output = 5.04 L/min")
    expect(byName.get("Cases/the-calf-pain-that-became-breathlessness.md")).toContain("**System** — cardiovascular")
  })

  it("renders referenced images as hot-links, never embedded binaries", () => {
    const bytes = BuildVaultExport(SECTIONS, { generatedAt: 0 })
    const byName = new Map(readZip(bytes).map((e) => [e.name, new TextDecoder().decode(e.data)]))
    const renal = byName.get("Labs/renal-filtration.md")!
    expect(renal).toContain("![Kidney](https://commons.wikimedia.org/x.png)")
    expect(renal).toContain("- [Kidney](https://commons.wikimedia.org/x.png)")
    // no image entry lands as its own archive member
    expect(readZip(bytes).some((e) => e.name.endsWith(".png"))).toBe(false)
  })

  it("skips empty sections entirely (no empty folders in the manifest)", () => {
    const bytes = BuildVaultExport(SECTIONS, { generatedAt: 0 })
    const names = readZip(bytes).map((e) => e.name)
    expect(names.some((n) => n.startsWith("Quiz rationales/"))).toBe(false)
  })

  it("de-duplicates colliding slugs inside a folder", () => {
    const dupes: VaultSection = {
      folder: "Labs",
      files: [
        { name: "Cardiac pump!", markdown: "first" },
        { name: "cardiac PUMP?", markdown: "second" },
        { name: "Cardiac Pump", markdown: "third" },
      ],
    }
    const names = readZip(BuildVaultExport([dupes])).map((e) => e.name)
    expect(names).toContain("Labs/cardiac-pump.md")
    expect(names).toContain("Labs/cardiac-pump-2.md")
    expect(names).toContain("Labs/cardiac-pump-3.md")
  })

  it("writes the README with the vault's purpose and image honesty note", () => {
    const bytes = BuildVaultExport(SECTIONS, { generatedAt: Date.parse("2025-06-01T12:00:00Z") })
    const readme = new TextDecoder().decode(readZip(bytes).find((e) => e.name === "README.md")!.data)
    expect(readme).toContain("# AnatoLab vault export")
    expect(readme).toContain("Obsidian / any Markdown tool")
    expect(readme).toContain("`Labs/`")
    expect(readme).toContain("`Bookmarks/`")
    expect(readme).toContain("`Cases/`")
    expect(readme).toContain("no binary copies")
  })

  it("is deterministic — the same sections and timestamp yield the same bytes", () => {
    const a = BuildVaultExport(SECTIONS, { generatedAt: 1000 })
    const b = BuildVaultExport(SECTIONS, { generatedAt: 1000 })
    expect([...a]).toEqual([...b])
  })
})

describe("Slugify", () => {
  it("lowercases, strips punctuation and collapses separators", () => {
    expect(Slugify("The cardiac pump")).toBe("the-cardiac-pump")
    expect(Slugify("Blood typing — ABO & Rh!")).toBe("blood-typing-abo-rh")
  })

  it("folds diacritics and drops apostrophes", () => {
    // NFKD folds combining marks (ä → a); undecomposable letters (Ø) drop
    expect(Slugify("Hjärta")).toBe("hjarta")
    expect(Slugify("Corti's organ")).toBe("cortis-organ")
  })

  it("answers a safe stem for inputs with nothing slugifiable", () => {
    expect(Slugify("??")).toBe("note")
    expect(Slugify("")).toBe("note")
  })

  it("caps runaway names at 80 characters", () => {
    expect(Slugify("x".repeat(120)).length).toBe(80)
  })
})
