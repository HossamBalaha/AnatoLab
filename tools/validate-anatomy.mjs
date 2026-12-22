#!/usr/bin/env node
/**
 * validate-anatomy.mjs — the automated anatomy-data validation tool (CI-able).
 *
 * A zero-dependency Node script that audits the whole anatomy data tree in
 * one pass (<2 s on this repository): every public/data/anatomy/*.json bundle
 * is checked for unique structure ids, a non-empty region, a 0–4 depth
 * class, an explicit paired flag, non-empty tags, relatedIds and partOf
 * references that resolve (against the structures themselves or the known
 * group parents generated in src/three/partGroups.ts), the stats.json
 * census is recounted, and every quiz question's tags are non-empty
 * strings. Exit 1 with one clearly-named line per issue; exit 0 with the
 * one-line census. `--root <dir>` audits a different tree (the test's
 * corrupted-fixture run).
 */
import { readFileSync, readdirSync, existsSync } from "node:fs"
import { join } from "node:path"

/* ——— the root (overridable for the fixture run) ——————————————— */
function readRoot() {
  const i = process.argv.indexOf("--root")
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1]
  return new URL("..", import.meta.url).pathname
}
const ROOT = readRoot()
const ANATOMY_DIR = join(ROOT, "public/data/anatomy")
const QUIZ_DIR = join(ROOT, "public/data/quizzes")
const STATS_FILE = join(ROOT, "public/data/stats.json")
const PART_GROUPS_FILE = join(ROOT, "src/three/partGroups.ts")

const issues = []

/** Read + parse a JSON file (null when unreadable — the issue is logged). */
function readJson(file, label) {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch (err) {
    issues.push(`${label}: unreadable JSON — ${err && err.message ? err.message : err}`)
    return null
  }
}

/* ——— pass 1: read every bundle, index the ids, check the local fields —— */
const systemFiles = existsSync(ANATOMY_DIR)
  ? readdirSync(ANATOMY_DIR).filter((f) => f.endsWith(".json")).sort()
  : []

/** every structure, id → system bundle (uniqueness is itself a check). */
const allStructures = new Map()
const perSystem = new Map()
const loaded = []
for (const file of systemFiles) {
  const system = file.replace(/\.json$/, "")
  const data = readJson(join(ANATOMY_DIR, file), `anatomy/${file}`)
  if (!data || !Array.isArray(data.structures)) {
    issues.push(`anatomy/${file}: missing the structures array`)
    continue
  }
  loaded.push({ file, system, structures: data.structures })
  perSystem.set(system, data.structures.length)
  for (const s of data.structures) {
    if (!s || typeof s.id !== "string" || s.id.length === 0) {
      issues.push(`anatomy/${file}: a structure carries no id`)
      continue
    }
    if (allStructures.has(s.id)) {
      issues.push(
        `anatomy/${file}: duplicate structure id "${s.id}" (also in ${allStructures.get(s.id)})`,
      )
      continue
    }
    allStructures.set(s.id, system)
    // region — a non-empty string
    if (typeof s.region !== "string" || s.region.trim().length === 0) {
      issues.push(`anatomy/${file}: "${s.id}" carries an empty region`)
    }
    // layer — the documented 0..4 depth ladder
    if (!Number.isInteger(s.layer) || s.layer < 0 || s.layer > 4) {
      issues.push(`anatomy/${file}: "${s.id}" carries a layer outside 0..4 (${s.layer})`)
    }
    // paired — an explicit boolean
    if (typeof s.paired !== "boolean") {
      issues.push(`anatomy/${file}: "${s.id}" carries no explicit paired boolean`)
    }
    // tags — non-empty strings
    if (!Array.isArray(s.tags) || s.tags.length === 0) {
      issues.push(`anatomy/${file}: "${s.id}" carries no tags`)
    } else {
      for (const tag of s.tags) {
        if (typeof tag !== "string" || tag.trim().length === 0) {
          issues.push(`anatomy/${file}: "${s.id}" carries an empty tag`)
        }
      }
    }
  }
}

/* ——— the known group parents (src/three/partGroups.ts) —————————— */
const groupIds = new Set()
if (existsSync(PART_GROUPS_FILE)) {
  const src = readFileSync(PART_GROUPS_FILE, "utf8")
  const bodyStart = src.indexOf("export const PART_CHILDREN")
  const bodyEnd = src.indexOf("export const PART_PARENTS")
  if (bodyStart >= 0) {
    const body = src.slice(bodyStart, bodyEnd > bodyStart ? bodyEnd : undefined)
    for (const m of body.matchAll(/^\s*"([a-z0-9-]+)":\s*\[/gm)) groupIds.add(m[1])
  }
  // the child → parent side names the same groups
  if (bodyEnd > 0) {
    for (const m of src.slice(bodyEnd).matchAll(/^\s*"([a-z0-9-]+)":\s*"([a-z0-9-]+)"/gm)) {
      groupIds.add(m[2])
    }
  }
}

/* ——— the physiology-lab ids ———————————————————————————————————— */
const physiologyIds = new Set()
const PHYSIOLOGY_DIR = join(ROOT, "public/data/physiology")
if (existsSync(PHYSIOLOGY_DIR)) {
  for (const f of readdirSync(PHYSIOLOGY_DIR)) {
    if (f.endsWith(".json")) physiologyIds.add(f.replace(/\.json$/, ""))
  }
}

/* ——— the quiz banks — every question's tags are checked here too, and the
 *  tags double as the topic vocabulary a relatedId may target (the content
 *  tree cross-links cards to lab topics and quiz/flashcard topics by the
 *  same slugs, e.g. "thermoregulation" or "fractures") ————————— */
const topicTags = new Set()
const quizFiles = existsSync(QUIZ_DIR)
  ? readdirSync(QUIZ_DIR).filter((f) => f.endsWith(".json")).sort()
  : []
let questionsAudited = 0
for (const file of quizFiles) {
  const data = readJson(join(QUIZ_DIR, file), `quizzes/${file}`)
  if (!data) continue
  for (const [section, list] of Object.entries(data)) {
    if (!Array.isArray(list)) continue
    for (const q of list) {
      questionsAudited++
      if (!q || !Array.isArray(q.tags) || q.tags.length === 0) {
        issues.push(`quizzes/${file}: [${section}] "${q && q.id}" carries no tags`)
      } else {
        for (const tag of q.tags) {
          if (typeof tag !== "string" || tag.trim().length === 0) {
            issues.push(`quizzes/${file}: [${section}] "${q.id}" carries an empty tag`)
          } else {
            topicTags.add(tag)
          }
        }
      }
    }
  }
}

/* ——— pass 2: the cross-references (ids and vocabulary all known now) ————— */
for (const { file, structures } of loaded) {
  for (const s of structures) {
    if (!s || typeof s.id !== "string") continue
    // relatedIds — a structure of any system, a generated group parent, a
    // physiology-lab topic or a quiz/flashcard topic tag (the cross-link
    // vocabulary the content tree itself carries)
    if (!Array.isArray(s.relatedIds) || s.relatedIds.length === 0) {
      issues.push(`anatomy/${file}: "${s.id}" carries no relatedIds`)
    } else {
      for (const rel of s.relatedIds) {
        const known =
          (typeof rel === "string") &&
          (allStructures.has(rel) || groupIds.has(rel) || physiologyIds.has(rel) || topicTags.has(rel))
        if (!known) {
          issues.push(`anatomy/${file}: "${s.id}" references unknown structure "${rel}"`)
        }
      }
    }
    // partOf — a structure id or a known generated group parent
    if (s.partOf != null && !allStructures.has(s.partOf) && !groupIds.has(s.partOf)) {
      issues.push(`anatomy/${file}: "${s.id}" partOf references unknown target "${s.partOf}"`)
    }
  }
}

/* ——— the stats census ————————————————————————————————————— */
const stats = existsSync(STATS_FILE) ? readJson(STATS_FILE, "public/data/stats.json") : null
if (stats) {
  if (typeof stats.structures === "number" && stats.structures !== allStructures.size) {
    issues.push(
      `public/data/stats.json: structures census is ${stats.structures} but the tree recounts ${allStructures.size}`,
    )
  }
  if (typeof stats.systems === "number" && stats.systems !== perSystem.size) {
    issues.push(
      `public/data/stats.json: systems census is ${stats.systems} but the tree carries ${perSystem.size} system bundles`,
    )
  }
  // a per-system breakdown (when a stats file carries one) is compared too
  if (stats.systems != null && typeof stats.systems === "object") {
    for (const [system, count] of Object.entries(stats.systems)) {
      if (perSystem.get(system) !== count) {
        issues.push(
          `public/data/stats.json: systems.${system} is ${count} but the bundle recounts ${perSystem.get(system) ?? 0}`,
        )
      }
    }
  }
}

/* ——— the report ——————————————————————————————————————————— */
if (issues.length > 0) {
  console.log(`validate-anatomy: ${issues.length} issue(s) found`)
  for (const line of issues) console.log(`  - ${line}`)
  process.exit(1)
}

const systemsLine = [...perSystem.entries()].map(([s, n]) => `${s}:${n}`).join(" ")
console.log(
  `validate-anatomy: OK — ${allStructures.size} structures across ${perSystem.size} systems (${systemsLine}); ${questionsAudited} quiz questions audited`,
)
process.exit(0)
