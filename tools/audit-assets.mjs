#!/usr/bin/env node
/**
 * audit-assets.mjs — the shipped-asset audit (IMG-HL enforcement):
 *
 *   1. every image/icon/SVG under public/assets is REFERENCED (by exact
 *      name, by GenIcon id, by manifest/index.html route, or through the
 *      content data's diagram keys) — an orphan file fails the audit;
 *   2. every anatomy plate manifest (figures, diagrams, histology) hot-links
 *      from its ORIGINAL website — an entry without an https:// url fails,
 *      because the repo must never ship a bundled copy of a remote plate;
 *   3. every shipped GLB maps to a system the loaders actually mount;
 *   4. the root favicon/SEO bundle stays complete (index.html + manifest
 *      references resolve to real files).
 *
 * Run with: node tools/audit-assets.mjs
 */

import { readFileSync, existsSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

const root = join(import.meta.dirname, "..")
const errors = []
const notes = []

const read = (p) => readFileSync(join(root, p), "utf8")

// ——— 1. the source corpus (src + index.html + manifest + data + tools) ———
const corpusFiles = ["index.html", "public/manifest.webmanifest", "public/sw.js"]
const walk = (dir, out = []) => {
  for (const fn of readdirSync(join(root, dir))) {
    const rel = `${dir}/${fn}`
    if (statSync(join(root, rel)).isDirectory()) {
      walk(rel, out)
    } else if (/\.(ts|tsx|js|mjs|json|css|html)$/.test(fn)) {
      out.push(rel)
    }
  }
  return out
}
corpusFiles.push(...walk("src"), ...walk("public/data"))
let corpus = ""
for (const p of corpusFiles) {
  if (existsSync(join(root, p))) corpus += read(p) + "\n"
}

// ——— asset folders: every file must be referenced somewhere ————————————
const assetDirs = ["public/assets/brand", "public/assets/icons", "public/assets/diagrams"]
for (const dir of assetDirs) {
  for (const fn of readdirSync(join(root, dir))) {
    const id = fn.replace(/\.[a-z0-9]+$/i, "")
    if (fn.endsWith(".svg") && (dir.endsWith("icons") || dir.endsWith("diagrams"))) {
      // fetched at runtime by id: GenIcon id=… / DiagramCard diagram key
      if (!corpus.includes(`"${ id }"`) && !corpus.includes(`'${id}'`) && !corpus.includes(id)) {
        errors.push(`unreferenced asset: ${dir}/${fn}`)
      }
    } else if (!corpus.includes(fn)) {
      errors.push(`unreferenced asset: ${dir}/${fn}`)
    }
  }
}

// ——— 2. the plate manifests hot-link everything ————————————————————————
for (const manifest of ["public/data/figures.json", "public/data/diagrams.json", "public/data/histology.json"]) {
  const data = JSON.parse(read(manifest))
  const entries = data.figures ?? data.diagrams ?? data.slides ?? []
  let hotlinked = 0
  for (const e of entries) {
    if (typeof e.url === "string" && e.url.startsWith("https://")) {
      hotlinked++
    } else {
      errors.push(`${manifest}: entry "${e.id}" has no https:// hotlink (would need a bundled copy)`)
    }
    if (!e.credit || !e.license || !e.sourceUrl) {
      errors.push(`${manifest}: entry "${e.id}" is missing credit/license/source attribution`)
    }
  }
  notes.push(`${manifest}: ${entries.length} plates, ${hotlinked} hot-linked from their original websites`)
}

// ——— 3. the GLB system bundles the loaders mount ———————————————————————
const modelsJson = JSON.parse(read("public/data/models.json"))
const declaredSystems = new Set(Object.keys(modelsJson.systems ?? {}))
for (const fn of readdirSync(join(root, "public/models"))) {
  if (!fn.endsWith(".glb")) continue
  const system = fn.replace(".glb", "")
  if (system === "female-real") continue // the female real-body supplement
  if (!declaredSystems.has(system)) errors.push(`public/models/${fn} matches no declared system`)
}
for (const system of declaredSystems) {
  if (!existsSync(join(root, `public/models/${system}.glb`))) {
    errors.push(`system "${system}" has no GLB bundle`)
  }
}

// ——— 4. the root favicon/SEO bundle resolves ———————————————————————————
const indexHtml = read("index.html")
const manifest = read("public/manifest.webmanifest")
for (const ref of [...indexHtml.matchAll(/(?:href|content)="\/?([^"]+\.(?:png|svg|ico|webmanifest|xml))"/g)].map((m) => m[1])) {
  if (ref.startsWith("http")) continue // absolute URLs are runtime-resolved
  const clean = ref.replace(/^\//, "")
  if (!existsSync(join(root, "public", clean))) errors.push(`index.html references missing file: ${clean}`)
}
for (const ref of [...manifest.matchAll(/"(?:src|start_url)"\s*:\s*"?\.?\/?([^"]+)"/g)].map((m) => m[1])) {
  const clean = ref.replace(/^\.\//, "").replace(/^\//, "")
  if (clean.startsWith("http")) continue
  if (!existsSync(join(root, "public", clean))) errors.push(`manifest references missing file: ${clean}`)
}

// ——— report ————————————————————————————————————————————————————————————
for (const n of notes) console.log(`  · ${n}`)
if (errors.length > 0) {
  console.error(`\n✗ asset audit FAILED (${errors.length} problem${errors.length === 1 ? "" : "s"}):`)
  for (const e of errors) console.error(`  × ${e}`)
  process.exit(1)
}
console.log("\n✓ asset audit passed — every shipped file is used, every plate hot-links from its original website")
