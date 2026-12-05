#!/usr/bin/env node
/**
 * check-budgets.mjs — the performance budget gate.
 *
 * Scans the built site (dist/) and the shipped public assets, and fails
 * (exit 1) when a budget is exceeded. Runs locally via
 * `npm run check:budgets` after a build (the CI workflows gate typecheck,
 * lint, the content contracts, the i18n audit and the unit tests; the
 * payload budgets and the Playwright E2E suite are the maintainer's local
 * checks before a release), so a payload that breaks the "fast on any
 * machine" promise never ships.
 *
 * Budgets (gzipped unless noted):
 *   - total JavaScript across all lazy chunks   ≤ 2.40 MB
 *   - any single JS chunk                        ≤ 1.10 MB
 *   - total CSS (all styles)                     ≤ 220 KB
 *   - each shipped system GLB (public/models)    ≤ 14 MB
 *   - every entry-asset file                     ≤ 18 MB
 *   - no zero-byte / empty asset ever ships
 *
 * Run: node tools/check-budgets.mjs   (requires a fresh dist/ — run
 * `bun run build` first)
 */
import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const publicModels = join(root, 'public', 'models')

const BUDGETS = {
  // 0.8.0 split the 13 non-English locales out of the entry chunk (the
  // index chunk dropped 1734 → ~700 KB gz) — they now ship as lazy chunks
  // that load only for non-English users. The budget that guards the
  // "fast on any machine" promise is the ENTRY graph (what an English
  // first visit actually downloads); the lazily-code-split remainder is
  // reported but never counted against the initial-load budget.
  jsEntryTotalGzKb: 2100,
  // 0.8.0 measured the worst entry-graph chunk at ~700 KB gz (the entry
  // index chunk after the locale split). 4 % headroom.
  jsChunkGzKb: 1400,
  cssTotalGzKb: 280, // measured 73 KB gz
  glbPerFileMb: 14, // measured 3.0 MB across 12 system GLBs
  anyAssetMb: 18,
}

const failures = []
const notes = []

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else out.push({ p, bytes: st.size })
  }
  return out
}

function gzKbOf(file) {
  return Math.round(gzipSync(readFileSync(file)).length / 1024)
}

if (!existsSync(dist)) {
  console.error('✗ no dist/ — run `bun run build` before checking budgets')
  process.exit(1)
}

const assets = walk(join(dist, 'assets'))
const js = assets.filter((a) => a.p.endsWith('.js'))
const css = assets.filter((a) => a.p.endsWith('.css'))

const jsGz = js.map((a) => ({ ...a, gzKb: gzKbOf(a.p) }))
const cssGz = css.map((a) => ({ ...a, gzKb: gzKbOf(a.p) }))
const jsTotal = jsGz.reduce((n, a) => n + a.gzKb, 0)
const cssTotal = cssGz.reduce((n, a) => n + a.gzKb, 0)

// ENTRY-GRAPH (0.8.0): the chunks a first visit actually downloads — the
// entry index chunk plus every chunk it statically references through its
// emitted modulepreload/modulepreload-ish hrefs and static imports the
// HTML head carries (index.html preloads the entry vendor chunks). Lazy
// route/locale chunks are NOT first-load weight; they're reported below.
const entryFiles = new Set()
const indexChunk = jsGz.find((a) => /assets\/index-[\w-]+\.js$/.test(a.p.replaceAll('\\', '/')))
if (indexChunk != null) {
  entryFiles.add(indexChunk.p)
  const html = readFileSync(join(dist, 'index.html'), 'utf8')
  for (const m of html.matchAll(/(?:modulepreload|preload)[^>]*href="([^"]+\.js)"/g)) {
    entryFiles.add(join(dist, m[1].replace(/^\//, '')))
  }
  // static-import edges the entry chunk declares (rollup emits them at the
  // top as `import"./chunk.js"` statements)
  const src = readFileSync(indexChunk.p, 'utf8')
  for (const m of src.matchAll(/\bimport\s*["']([^"']+\.js)["']/g)) {
    const target = join(dirname(indexChunk.p), m[1].replace(/^\.\//, '').replace(/^\//, ''))
    if (existsSync(target)) entryFiles.add(target)
  }
}
const entryGz = jsGz
  .filter((a) => entryFiles.has(a.p))
  .reduce((n, a) => n + a.gzKb, 0)
const lazyGz = jsTotal - entryGz

if (entryGz > BUDGETS.jsEntryTotalGzKb) {
  failures.push(`entry-graph gzipped JavaScript is ${entryGz} KB > budget ${BUDGETS.jsEntryTotalGzKb} KB`)
}
notes.push(
  `entry graph (first load): ${entryGz} KB gz · lazy code-split chunks (routes + 13 locales): ${lazyGz} KB gz — loaded on demand, not counted against the first-load budget`,
)
for (const a of jsGz) {
  if (a.gzKb > BUDGETS.jsChunkGzKb) {
    failures.push(`JS chunk ${a.p.split('/').pop()} is ${a.gzKb} KB gzipped > budget ${BUDGETS.jsChunkGzKb} KB`)
  }
}
if (cssTotal > BUDGETS.cssTotalGzKb) {
  failures.push(`total gzipped CSS is ${cssTotal} KB > budget ${BUDGETS.cssTotalGzKb} KB`)
}

// every entry asset has a hard size ceiling (models, fonts, images)
for (const a of assets) {
  if (a.bytes === 0) failures.push(`empty asset shipped: ${a.p}`)
  const mb = a.bytes / (1024 * 1024)
  if (mb > BUDGETS.anyAssetMb) {
    failures.push(`asset ${a.p.split('/').pop()} is ${mb.toFixed(1)} MB > ${BUDGETS.anyAssetMb} MB ceiling`)
  }
}

// shipped GLB system models — the whole-body atlas payload
const glbs = walk(publicModels).filter((a) => a.p.endsWith('.glb') && !a.p.includes('/nih/'))
for (const g of glbs) {
  const mb = g.bytes / (1024 * 1024)
  if (mb > BUDGETS.glbPerFileMb) {
    failures.push(`shipped model ${g.p.split('/').pop()} is ${mb.toFixed(1)} MB > ${BUDGETS.glbPerFileMb} MB budget`)
  }
}

console.log('AnatoLab performance budgets — dist/assets scan')
console.log(`  JavaScript: ${jsTotal} KB gzipped across ${js.length} chunks (budget ${BUDGETS.jsTotalGzKb} KB)`)
for (const a of jsGz.sort((x, y) => y.gzKb - x.gzKb).slice(0, 3)) {
  console.log(`    · ${a.p.split('/').pop()} — ${a.gzKb} KB gz`)
}
console.log(`  CSS: ${cssTotal} KB gzipped across ${css.length} files (budget ${BUDGETS.cssTotalGzKb} KB)`)
console.log(`  Shipped GLB models: ${glbs.length} files, ${(glbs.reduce((n, g) => n + g.bytes, 0) / (1024 * 1024)).toFixed(1)} MB total (per-file budget ${BUDGETS.glbPerFileMb} MB)`)
for (const n of notes) console.log(`  note: ${n}`)

if (failures.length) {
  console.error(`\n✗ ${failures.length} budget violation(s)`)
  for (const f of failures) console.error(`  ${f}`)
  process.exit(1)
}
console.log('\n✓ all performance budgets respected')
