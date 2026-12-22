/**
 * validate-anatomy.spec.ts — the CI anatomy-data validation tool: the real
 * repository tree audits clean (exit 0 with the one-line census), and a
 * corrupted temp fixture tree (a wrong stats.json census + a structure with an
 * unknown relatedId) fails by name (exit 1). Both runs spawn the SAME node
 * executable against tools/validate-anatomy.mjs.
 * Run: npx vitest run tests/validate-anatomy.spec.ts
 */
import { describe, expect, it } from "vitest"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const ROOT = process.cwd()
const TOOL = join(ROOT, "tools", "validate-anatomy.mjs")

describe("validate-anatomy.mjs", () => {
  it("audits the repository tree clean (exit 0, the census line)", () => {
    const res = spawnSync(process.execPath, [TOOL], { cwd: ROOT, encoding: "utf8" })
    expect(res.error).toBeUndefined()
    expect(res.status).toBe(0)
    expect(res.stdout).toContain("validate-anatomy: OK")
    expect(res.stdout).toContain("structures across")
  }, 30000)

  it("reports the census mismatch and the unknown relatedId on a corrupted fixture (exit 1)", () => {
    // the fixture tree: one otherwise-valid structure referencing a ghost id,
    // plus a stats.json census that no longer matches the recount
    const fixtureRoot = mkdtempSync(join(tmpdir(), "anatolab-validate-"))
    try {
      const anatomyDir = join(fixtureRoot, "public", "data", "anatomy")
      mkdirSync(anatomyDir, { recursive: true })
      writeFileSync(
        join(anatomyDir, "test.json"),
        JSON.stringify(
          {
            system: "test",
            structures: [
              {
                id: "ghost-heart",
                name: { en: "Ghost heart" },
                region: "thorax",
                layer: 2,
                paired: false,
                tags: ["test"],
                relatedIds: ["totally-unknown-organ"],
              },
            ],
          },
          null,
          2,
        ),
      )
      writeFileSync(
        join(fixtureRoot, "public", "data", "stats.json"),
        JSON.stringify({ structures: 99, systems: 1 }, null, 2),
      )

      // the tool's documented --root argument audits a different tree
      const res = spawnSync(process.execPath, [TOOL, "--root", fixtureRoot], {
        cwd: ROOT,
        encoding: "utf8",
      })
      expect(res.error).toBeUndefined()
      expect(res.status).toBe(1)
      const out = `${res.stdout}\n${res.stderr}`
      expect(out).toContain('"ghost-heart" references unknown structure "totally-unknown-organ"')
      expect(out).toContain("structures census is 99 but the tree recounts 1")
      expect(out).toContain("2 issue(s) found")
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true })
    }
  }, 30000)
})
