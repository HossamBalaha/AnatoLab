import { describe, expect, it } from "vitest"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { builtinModules } from "node:module"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * desktop-package.spec.ts — the packaged-app import-graph contract.
 *
 * WHY THIS EXISTS: the 0.2.0 Windows portable shipped a startup crash
 * (ERR_MODULE_NOT_FOUND — tools/ltiTool.mjs missing from the asar) because
 * desktop/server.mjs had gained a vendored import that never made it into
 * electron-builder.yml's `files:` list. ESM imports resolve EAGERLY when the
 * Electron main process boots, so one missing file kills the packaged app —
 * portable and installer alike — before the first window opens, while dev
 * mode (running from the repo tree) keeps working and hides the gap.
 *
 * The contract, enforced against the EXACT file set electron-builder will
 * pack (the `files:` patterns + the always-included package.json):
 *   1. every relative import (static or dynamic) of every packaged JS
 *      module resolves to a file INSIDE the package;
 *   2. no packaged desktop-side module imports a bare specifier other than
 *      `electron` and Node builtins — the "zero runtime npm dependencies"
 *      claim the "!node_modules" exclusion makes;
 *   3. the entry named by package.json "main" is itself in the package.
 *
 * It reads electron-builder.yml with a minimal line scanner (the `files:`
 * block is a flat `- pattern` list in this repo — no YAML dependency
 * needed), so the test cannot drift from the real configuration.
 */

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")

/** The `files:` patterns from electron-builder.yml — a scanner honest to
 * this repo's flat list shape: patterns are the `- x` items between
 * `files:` and the next top-level key, comments skipped. */
function readFilesPatterns(): { include: string[]; exclude: string[] } {
  const lines = readFileSync(join(REPO_ROOT, "electron-builder.yml"), "utf8").split(/\r?\n/)
  const include: string[] = []
  const exclude: string[] = []
  let inFiles = false
  for (const raw of lines) {
    if (raw.trim() === "" || raw.trim().startsWith("#")) continue
    if (/^\S/.test(raw)) {
      inFiles = /^files:\s*$/.test(raw)
      continue
    }
    if (!inFiles) continue
    const item = raw.match(/^\s+-\s+(.+)$/)
    if (item == null) continue
    const pattern = item[1].trim()
    if (pattern.startsWith("!")) exclude.push(pattern.slice(1))
    else include.push(pattern)
  }
  return { include, exclude }
}

/** glob → RegExp for the pattern subset electron-builder's files list uses:
 * a double star is any depth (the following slash may match zero
 * directories) and a single star stays within one path segment. */
function globToRegExp(pattern: string): RegExp {
  let re = ""
  let i = 0
  while (i < pattern.length) {
    const ch = pattern[i]
    if (ch === "*") {
      if (pattern[i + 1] === "*") {
        if (pattern[i + 2] === "/") {
          re += "(?:.*/)?"
          i += 3
        } else {
          re += ".*"
          i += 2
        }
      } else {
        re += "[^/]*"
        i += 1
      }
    } else {
      re += ch.replace(/[.+^${}()|[\]\\?]/g, "\\$&")
      i += 1
    }
  }
  return new RegExp(`^${re}$`)
}

/** Every file under `root`, relative POSIX paths, with the named top-level
 * entries pruned during the walk (node_modules, .git, build outputs). */
function walkFiles(root: string, skip: Set<string> = new Set()): string[] {
  const out: string[] = []
  const walk = (rel: string): void => {
    const abs = join(root, rel)
    let entries: string[]
    try {
      entries = readdirSync(abs)
    } catch {
      return // a pattern may point at a directory that does not exist (no build yet)
    }
    for (const entry of entries) {
      const relEntry = rel === "" ? entry : `${rel}/${entry}`
      if (skip.has(relEntry)) continue // a pruned top-level entry (never descended)
      if (statSync(join(root, relEntry)).isDirectory()) walk(relEntry)
      else out.push(relEntry)
    }
  }
  walk("")
  return out
}

/** Resolve the packaged file set exactly the way electron-builder collects
 * it: every `files:` pattern is matched against the project tree (paths
 * relative to the project root — a pattern naming a directory packs
 * everything under it, paths rooted back at the project root), exclusions
 * apply after, and package.json is always included (it carries "main"). */
function packagedFileSet(): { files: Set<string>; include: string[]; exclude: string[] } {
  const { include, exclude } = readFilesPatterns()
  const repoFiles = walkFiles(REPO_ROOT, new Set(["node_modules", ".git", "dist-desktop", "test-results"]))
  const packed = new Set<string>()
  for (const pattern of include) {
    const clean = pattern.replace(/\\/g, "/")
    // a bare directory literal (no wildcards) → everything under it
    if (!clean.includes("*") && existsSync(join(REPO_ROOT, clean)) && statSync(join(REPO_ROOT, clean)).isDirectory()) {
      const walked = walkFiles(join(REPO_ROOT, clean)).map((rel) => `${clean.replace(/\/+$/, "")}/${rel}`)
      for (const rel of walked) packed.add(rel)
      continue
    }
    const re = globToRegExp(clean.endsWith("/") ? `${clean}**` : clean)
    for (const rel of repoFiles) {
      if (re.test(rel)) packed.add(rel)
    }
  }
  for (const pattern of exclude) {
    const re = globToRegExp(pattern.replace(/\\/g, "/"))
    for (const rel of [...packed]) if (re.test(rel)) packed.delete(rel)
  }
  packed.add("package.json")
  return { files: packed, include, exclude }
}

/** Is `specifier` a Node builtin (with or without the node: prefix)? */
function isBuiltin(specifier: string): boolean {
  const bare = specifier.startsWith("node:") ? specifier.slice(5) : specifier
  return builtinModules.includes(bare)
}

/** All import specifiers (static + dynamic + export-from) of a JS source. */
function importSpecifiers(source: string): string[] {
  const out: string[] = []
  const re = /(?:^|\n)\s*(?:import\s+[^'"()]*?from\s*|import\s*\(\s*|export\s+[^'"()]*?from\s*)['"]([^'"]+)['"]/g
  for (const match of source.matchAll(re)) out.push(match[1])
  return out
}

describe("the packaged desktop app's import graph (electron-builder files:)", () => {
  const { files } = packagedFileSet()

  it("packs the vendored modules desktop/server.mjs imports", () => {
    // the 0.2.0 regression, verbatim: server.mjs's vendored imports must be
    // in the packed set or the main process dies at startup
    expect(files.has("desktop/server.mjs")).toBe(true)
    expect(files.has("tools/classroomRelayCore.mjs")).toBe(true)
    expect(files.has("tools/ltiTool.mjs")).toBe(true)
    expect(files.has("desktop/preload.mjs")).toBe(true)
  })

  it("packs the entry named by package.json main", () => {
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"))
    const main = pkg.main as string
    expect(typeof main).toBe("string")
    expect(files.has(main)).toBe(true)
  })

  it("resolves every relative import of every packaged module inside the package", () => {
    const problems: string[] = []
    for (const rel of files) {
      if (!/\.(mjs|cjs|js)$/.test(rel)) continue
      const source = readFileSync(join(REPO_ROOT, rel), "utf8")
      for (const spec of importSpecifiers(source)) {
        if (!spec.startsWith(".")) continue
        const baseDir = dirname(join(REPO_ROOT, rel))
        const resolved = resolve(baseDir, spec)
        const inside = relative(REPO_ROOT, resolved)
        const candidates =
          spec.endsWith(".js") || spec.endsWith(".mjs")
            ? [resolved]
            : [resolved, `${resolved}.mjs`, `${resolved}.js`, join(resolved, "index.mjs")]
        if (!candidates.some((c) => files.has(relative(REPO_ROOT, c)))) {
          problems.push(`${rel} imports '${spec}' (→ ${inside}) which is NOT in the packaged file set`)
        }
      }
    }
    expect(problems, problems.join("\n")).toEqual([])
  })

  it("keeps the desktop side free of bare imports beyond electron and Node builtins", () => {
    // the zero-runtime-npm-dependencies contract: node_modules never ships
    // (the "!node_modules" files-exclusion), so a bare import in packaged
    // desktop-side code would be a guaranteed ERR_MODULE_NOT_FOUND at startup
    const problems: string[] = []
    for (const rel of files) {
      if (!/^(desktop|tools)\//.test(rel) || !/\.(mjs|cjs|js)$/.test(rel)) continue
      for (const spec of importSpecifiers(readFileSync(join(REPO_ROOT, rel), "utf8"))) {
        if (spec.startsWith(".") || spec === "electron" || isBuiltin(spec)) continue
        problems.push(`${rel} bare-imports '${spec}'`)
      }
    }
    expect(problems, problems.join("\n")).toEqual([])
  })

  it("excludes node_modules from the package", () => {
    for (const rel of files) expect(rel.startsWith("node_modules/")).toBe(false)
  })
})
