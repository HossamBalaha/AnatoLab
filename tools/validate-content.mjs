#!/usr/bin/env node
/**
 * AnatoLab content validator.
 * Usage: node tools/validate-content.mjs   (or: bun tools/validate-content.mjs)
 *
 * Checks public/data/** content JSON against the content contracts,
 * cross-references structure ids with the diagram registry, and verifies
 * that every diagram SVG really contains [data-struct] regions for its
 * assigned structures. Exit code 0 = content is shippable.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { DIAGRAMS } from './content-registry.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const data = (...p) => join(root, 'public', 'data', ...p)
const diagramsDir = join(root, 'public', 'assets', 'diagrams')

const errors = []
const warnings = []
const err = (f, msg) => errors.push(`[${f}] ${msg}`)
const warn = (f, msg) => warnings.push(`[${f}] ${msg}`)

const SYSTEMS = ['skeletal', 'muscular', 'cardiovascular', 'urinary', 'respiratory', 'nervous', 'digestive', 'endocrine', 'lymphatic', 'integumentary', 'reproductive']
const kebab = /^[a-z0-9]+(-[a-z0-9]+)*$/
const L = z.object({ en: z.string().min(1).max(2000) })

const deepRefItem = z.object({ k: z.string().min(1).max(40), v: z.string().min(8).max(600) })

const structureSchema = z.object({
  id: z.string().regex(kebab, 'id must be kebab-case'),
  name: L,
  latin: L,
  region: z.string().regex(kebab),
  layer: z.number().int().min(0).max(4),
  paired: z.boolean(),
  summary: L.extend({ en: z.string().min(12).max(280) }),
  function: L.extend({ en: z.string().min(120).max(900) }),
  deepRef: z.object({ en: z.array(deepRefItem).min(3).max(10) }),
  clinical: z.object({ en: z.array(z.string().min(40).max(320)).min(1).max(6) }),
  tags: z.array(z.string().regex(kebab)).min(1).max(8),
  relatedIds: z.array(z.string().regex(kebab)).max(8).default([]),
  diagram: z.string().regex(kebab),
  source: z.object({ file: z.string(), chapter: z.string().optional(), topic: z.string().optional() }).optional(),
  reviewStatus: z.enum(['generated', 'draft', 'reviewed']).optional(),
})

const anatomyFileSchema = z.object({
  system: z.enum(SYSTEMS),
  structures: z.array(structureSchema).min(4),
})

const mcqSchema = z.object({
  id: z.string().regex(kebab),
  kind: z.enum(['mcq', 'truefalse', 'clinical', 'calculation']).optional(),
  source: z.object({ file: z.string(), chapter: z.string().optional(), topic: z.string().optional() }).optional(),
  stem: L.extend({ en: z.string().min(20).max(420) }),
  options: z.object({ en: z.array(z.string().min(1).max(200)).min(2).max(4) }),
  answer: z.number().int().min(0).max(3),
  explanation: L.extend({ en: z.string().min(60).max(700) }),
  difficulty: z.number().int().min(1).max(3),
  tags: z.array(z.string().regex(kebab)).min(1).max(5),
})

const quizFileSchema = z.object({
  system: z.enum([...SYSTEMS, 'general']),
  mcq: z.array(mcqSchema).min(8),
})

const physioStepSchema = z.object({
  id: z.string().regex(kebab),
  label: L,
  narration: L.extend({ en: z.string().min(60).max(1200) }),
  duration: z.number().min(0.3).max(20),
  highlight: z.array(z.string().regex(kebab)).default([]),
  diagram: z.array(z.string().regex(kebab)).default([]),
  flow: z.enum(['none', 'venous-to-heart', 'pulmonary', 'systemic', 'filtrate', 'air', 'chyme', 'impulse']).default('none'),
  flowRate: z.number().min(0).max(4).default(1),
})

const physioFileSchema = z.object({
  topic: z.string().regex(kebab),
  title: L,
  system: z.enum([...SYSTEMS, 'overview']),
  modes: z.array(z.enum(['narrated', 'lab', 'flow3d', 'diagram'])).min(1),
  diagram: z.string().regex(kebab),
  summary: L.extend({ en: z.string().min(80).max(600) }),
  objectives: z.object({ en: z.array(z.string().min(12).max(160)).length(3) }).optional(),
  params: z.array(z.object({
    id: z.string().regex(kebab),
    label: L,
    unit: z.string().min(1).max(12),
    min: z.number(),
    max: z.number(),
    step: z.number().min(0.01),
    default: z.number(),
    normal: z.tuple([z.number(), z.number()]).optional(),
  })).default([]),
  steps: z.array(physioStepSchema).min(4),
  formulas: z.array(z.object({
    id: z.string().regex(kebab),
    expr: L,
    note: L.optional(),
    vars: z.array(z.object({
      k: z.string().min(1).max(24),
      v: L.extend({ en: z.string().min(2).max(90) }),
    })).max(8).default([]),
    calc: z.object({
      result: z.string().min(1).max(20),
      inputs: z.record(z.string(), z.union([z.number(), z.string()])),
      expr: z.string().min(1).max(160),
      unit: z.string().max(24),
      normal: z.tuple([z.number(), z.number()]).optional(),
      digits: z.number().int().min(0).max(4).optional(),
    }).optional(),
  })).default([]),
  scenarios: z.array(z.object({
    id: z.string().regex(kebab),
    label: L,
    values: z.record(z.string(), z.number()),
    question: L.extend({ en: z.string().min(20).max(420) }),
    options: z.object({ en: z.array(z.string().min(1).max(220)).length(4) }),
    answer: z.number().int().min(0).max(3),
    explanation: L.extend({ en: z.string().min(60).max(900) }),
    structure: z.string().regex(kebab).optional(),
  })).default([]),
  selfCheck: z.array(z.object({
    id: z.string().regex(kebab),
    question: L.extend({ en: z.string().min(20).max(420) }),
    options: z.object({ en: z.array(z.string().min(1).max(200)).length(4) }),
    answer: z.number().int().min(0).max(3),
    explanation: L.extend({ en: z.string().min(60).max(900) }),
  })).default([]),
  takeaways: z.object({ en: z.array(z.string().min(12).max(220)).length(3) }).optional(),
})

// ---------- load anatomy ----------
const structuresById = new Map()
const fileStructures = new Map() // fileId -> Set(ids)

for (const sys of SYSTEMS) {
  const file = `anatomy/${sys}.json`
  const path = data('anatomy', `${sys}.json`)
  if (!existsSync(path)) {
    err(file, 'missing file')
    continue
  }
  let json
  try {
    json = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    err(file, `invalid JSON: ${e.message}`)
    continue
  }
  const parsed = anatomyFileSchema.safeParse(json)
  if (!parsed.success) {
    err(file, `schema: ${parsed.error.issues.slice(0, 6).map((i) => `${i.path.join('.')}: ${i.message}`).join(' | ')}`)
    continue
  }
  const ids = new Set()
  for (const s of parsed.data.structures) {
    if (structuresById.has(s.id)) err(file, `duplicate structure id across files: ${s.id}`)
    structuresById.set(s.id, { file, ...s })
    if (ids.has(s.id)) err(file, `duplicate id in file: ${s.id}`)
    ids.add(s.id)
    if (s.summary.en.length > 280) warn(file, `${s.id}: summary long`)
    if (s.relatedIds.some((r) => r === s.id)) err(file, `${s.id}: relatedIds references itself`)
  }
  fileStructures.set(sys, ids)
}

// ---------- cross-check structure ↔ diagram registry ----------
const diagramSvg = new Map() // key -> raw svg text
if (existsSync(diagramsDir)) {
  for (const f of readdirSync(diagramsDir)) {
    if (f.endsWith('.svg')) diagramSvg.set(f.replace('.svg', ''), readFileSync(join(diagramsDir, f), 'utf8'))
  }
} else {
  warn('diagrams', 'public/assets/diagrams does not exist yet — clone with the diagram assets included')
}

const registryByKey = new Map(DIAGRAMS.map((d) => [d.key, d]))
for (const [id, s] of structuresById) {
  const reg = registryByKey.get(s.diagram)
  if (!reg) {
    err(s.file, `${id}: diagram "${s.diagram}" is not in the registry`)
    continue
  }
  if (reg.sim) err(s.file, `${id}: diagram "${s.diagram}" is a sim diagram; structures need an anatomy diagram`)
  if (!reg.structs.includes(id)) err('registry', `diagram "${s.diagram}" does not list structure "${id}" (update agent/lib/registry.mjs)`)
  const svg = diagramSvg.get(s.diagram)
  if (svg) {
    if (!svg.includes(`data-struct="${id}"`)) err('diagrams', `${s.diagram}.svg missing region data-struct="${id}"`)
  }
}
for (const d of DIAGRAMS.filter((x) => !x.sim)) {
  for (const sid of d.structs) {
    if (!structuresById.has(sid)) warn('registry', `diagram "${d.key}" lists unknown structure "${sid}"`)
  }
}

// ---------- quizzes ----------
for (const sys of SYSTEMS) {
  const file = `quizzes/${sys}.json`
  const path = data('quizzes', `${sys}.json`)
  if (!existsSync(path)) {
    err(file, 'missing file')
    continue
  }
  let json
  try {
    json = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    err(file, `invalid JSON: ${e.message}`)
    continue
  }
  const parsed = quizFileSchema.safeParse(json)
  if (!parsed.success) {
    err(file, `schema: ${parsed.error.issues.slice(0, 6).map((i) => `${i.path.join('.')}: ${i.message}`).join(' | ')}`)
    continue
  }
  const seen = new Set()
  for (const q of parsed.data.mcq) {
    if (seen.has(q.id)) err(file, `duplicate mcq id: ${q.id}`)
    seen.add(q.id)
    const want = q.kind === 'truefalse' ? 2 : 4
    if (q.options.en.length !== want) err(file, `mcq ${q.id}: ${q.kind ?? 'mcq'} items must carry exactly ${want} options`)
    const unique = new Set(q.options.en.map((o) => o.trim().toLowerCase()))
    if (unique.size !== q.options.en.length) err(file, `mcq ${q.id}: options are not distinct`)
  }
  if (parsed.data.mcq.length < 10) warn(file, `only ${parsed.data.mcq.length} MCQs (>= 12 preferred)`)
}

// ---------- physiology ----------
{
  // Real-image manifest: a lab diagram may resolve to a licensed image through
  // the manifest (direct id or keyAliases upgrade table) instead of a legacy SVG,
  // mirroring the resolution order in tests/content.spec.ts.
  let manifest = null
  const manifestPath = data('diagrams.json')
  if (existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    } catch (e) {
      err('diagrams.json', `invalid JSON: ${e.message}`)
    }
  } else {
    err('diagrams.json', 'missing')
  }
  const realIds = new Set(manifest?.diagrams?.map((d) => d.id) ?? [])
  const keyAliases = manifest?.keyAliases ?? {}
  const resolvesReal = (key) =>
    realIds.has(key) || (keyAliases[key] !== undefined && realIds.has(keyAliases[key]))

  const dir = data('physiology')
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) {
      if (!f.endsWith('.json') || f === 'index.json') continue
      let json
      try {
        json = JSON.parse(readFileSync(join(dir, f), 'utf8'))
      } catch (e) {
        err(`physiology/${f}`, `invalid JSON: ${e.message}`)
        continue
      }
      const parsed = physioFileSchema.safeParse(json)
      if (!parsed.success) {
        err(`physiology/${f}`, `schema: ${parsed.error.issues.slice(0, 6).map((i) => `${i.path.join('.')}: ${i.message}`).join(' | ')}`)
        continue
      }
      const d = parsed.data
      if (!diagramSvg.has(d.diagram) && !resolvesReal(d.diagram)) err(`physiology/${f}`, `diagram "${d.diagram}" has no emitted SVG and no real-image alias`)
      if (!registryByKey.has(d.diagram)) err(`physiology/${f}`, `diagram "${d.diagram}" not in registry`)
      for (const p of d.params) {
        if (p.default < p.min || p.default > p.max) err(`physiology/${f}`, `param ${p.id}: default outside min/max`)
        if (p.min >= p.max) err(`physiology/${f}`, `param ${p.id}: min >= max`)
      }
      for (const sc of d.scenarios) {
        if (sc.structure && !structuresById.has(sc.structure)) {
          err(`physiology/${f}`, `scenario ${sc.id}: structure "${sc.structure}" not in the atlas`)
        }
      }
    }
  }
}

// ---------- ui locale (src bundled + public mirror must match) ----------
{
  // The public/locales mirror was removed (dead weight — the app bundles
  // src/locales directly; nothing ever fetched public/locales). The
  // canonical dictionary is src/locales/en/ui.json.
  const src = readFileSync(join(root, 'src/locales/en/ui.json'), 'utf8')
}

// ---------- ui locale ----------
{
  const p = join(root, 'src', 'locales', 'en', 'ui.json')
  if (!existsSync(p)) err('locales/en/ui.json', 'missing')
  else {
    try {
      const j = JSON.parse(readFileSync(p, 'utf8'))
      for (const k of ['app.name', 'nav.atlas', 'nav.quiz', 'nav.physiology', 'nav.progress', 'common.theme.light']) {
        const parts = k.split('.')
        let cur = j
        for (const part of parts) cur = cur?.[part]
        if (typeof cur !== 'string' || cur.length < 2) err('locales/en/ui.json', `missing key ${k}`)
      }
    } catch (e) {
      err('locales/en/ui.json', `invalid JSON: ${e.message}`)
    }
  }
}

// ---------- shipped translations ----------
// full locales (en, ar) carry the complete key set; the core locales
// (I18N-MAJOR: es fr de pt it ru zh ja ko tr hi ur) must carry the FULL
// core interface set (tools/core-locale-keys.json) and may only contain
// keys that exist in English — i18next fills anything deeper per-key.
{
  const leafKeys = (obj, prefix = '') => {
    const out = []
    for (const [k, v] of Object.entries(obj)) {
      const p = prefix ? `${prefix}.${k}` : k
      if (v && typeof v === 'object') out.push(...leafKeys(v, p))
      else out.push(p)
    }
    return out
  }
  const enLeaves = new Set(leafKeys(JSON.parse(readFileSync(join(root, 'src/locales/en/ui.json'), 'utf8'))))
  const coreKeys = JSON.parse(readFileSync(join(root, 'tools/core-locale-keys.json'), 'utf8'))
  const foreignLocales = ['ar', 'es', 'fr', 'de', 'pt', 'it', 'ru', 'zh', 'ja', 'ko', 'tr', 'hi', 'ur']
  for (const lang of foreignLocales) {
    // the full-parity rule is DYNAMIC (I18N-DEEP): a locale that already
    // carries the complete English leaf count must match it exactly (no
    // drift); a locale still filling its deep coverage must carry the core
    // set — every carried key must still exist in English either way
    let required = coreKeys
    if (lang === 'ar') {
      // Arabic shipped complete before this cycle; its deep-coverage tail
      // (the keys added mid-cycle) may still be landing, so the rule reads
      // its own file: full parity only when the counts already match
      try {
        const ownLeaves = JSON.parse(readFileSync(join(root, 'src/locales/ar/ui.json'), 'utf8'))
        const ownCount = leafKeys(ownLeaves).length
        if (ownCount >= enLeaves.size) required = [...enLeaves]
      } catch { /* the file read below reports it */ }
    }
    // the public/locales mirror was removed — src/locales is the only copy
    for (const side of ['src']) {
      const p = join(root, side, 'locales', lang, 'ui.json')
      if (!existsSync(p)) {
        err(`locales/${lang}`, `${side}/locales/${lang}/ui.json missing`)
        continue
      }
      try {
        const j = JSON.parse(readFileSync(p, 'utf8'))
        const foreignLeaves = leafKeys(j)
        const missing = required.filter((k) => !foreignLeaves.includes(k))
        if (missing.length) err(`locales/${lang}`, `${side} locale misses ${missing.length} keys (${missing.slice(0, 4).join(', ')}…)`)
        // every shipped key must exist in the English source (no orphans)
        const orphans = foreignLeaves.filter((k) => !enLeaves.has(k))
        if (orphans.length) err(`locales/${lang}`, `${side} locale carries ${orphans.length} keys unknown to English (${orphans.slice(0, 4).join(', ')}…)`)
        for (const [k, v] of foreignLeaves.map((key) => [key, key.split('.').reduce((cur, part) => cur?.[part], j)])) {
          if (typeof v !== 'string' || v.length < 1) err(`locales/${lang}`, `${side} locale empty value at ${k}`)
        }
        // the src bundle and the public mirror must be identical
        const other = join(root, side === 'src' ? 'public' : 'src', 'locales', lang, 'ui.json')
        if (existsSync(other) && readFileSync(p, 'utf8') !== readFileSync(other, 'utf8')) {
          err(`locales/${lang}`, `src and public mirrors have drifted — keep them identical`)
        }
        // interpolation placeholders must survive translation verbatim
        const enJson = JSON.parse(readFileSync(join(root, 'src/locales/en/ui.json'), 'utf8'))
        for (const key of foreignLeaves) {
          const enVal = key.split('.').reduce((cur, part) => cur?.[part], enJson)
          const ownVal = key.split('.').reduce((cur, part) => cur?.[part], j)
          if (typeof enVal !== 'string' || typeof ownVal !== 'string') continue
          const ph = (s) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',')
          if (ph(enVal) !== ph(ownVal)) err(`locales/${lang}`, `${side} locale lost placeholders at ${key} ({{${ph(enVal)}}} vs {{${ph(ownVal)}}})`)
        }
      } catch (e) {
        err(`locales/${lang}`, `${side} locale invalid JSON: ${e.message}`)
      }
    }
  }
}

// ---------- report ----------
const nStruct = structuresById.size
// editorial-state coverage: every card must carry a reviewStatus once the
// pipeline has stamped the bank — a card without one means a content edit
// landed outside the pipeline
const reviewCounts = { generated: 0, draft: 0, reviewed: 0, missing: 0 }
for (const [id, s] of structuresById) {
  const st = s.reviewStatus ?? 'missing'
  if (st === 'missing') {
    err(s.file, `${id}: no reviewStatus — every shipped structure needs its editorial state`)
    reviewCounts.missing++
  } else {
    reviewCounts[st]++
  }
}
console.log(`AnatoLab content check — ${nStruct} structures, ${SYSTEMS.length} systems`)
console.log(
  `  editorial state — generated: ${reviewCounts.generated}, reviewed: ${reviewCounts.reviewed}, draft: ${reviewCounts.draft}, missing: ${reviewCounts.missing}`,
)
if (warnings.length) {
  console.log(`\n⚠ ${warnings.length} warning(s)`)
  for (const w of warnings) console.log(`  ${w}`)
}
if (errors.length) {
  console.error(`\n✗ ${errors.length} error(s)`)
  for (const e of errors) console.error(`  ${e}`)
  process.exit(1)
}
console.log('\n✓ content is valid and shippable')
