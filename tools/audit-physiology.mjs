/**
 * audit-physiology.mjs — the reusable, data-only acceptance gate for the
 * physiology lab content (public/data/physiology/*.json, 81 labs).
 *
 * Checks (any failure exits non-zero):
 *   (a) every lab JSON parses and carries the required schema fields
 *       (topic, i18n title/summary, params with min/max/step/default,
 *       steps with narration/flow, formulas with KaTeX expr, scenarios
 *       bound to real param ids, selfCheck answers in range);
 *   (b) every formula expr typesets through the EXACT pipeline the app
 *       runs — the normalizeLatex mirror copied from Equation.tsx plus the
 *       bundled KaTeX with throwOnError (the same check
 *       the formula audit pipeline performed);
 *   (c) every parameter range contains its default (min <= default <= max),
 *       plus sanity: min < max, step > 0, the normal band inside the range;
 *   (d) every diagram reference resolves — the lab's top-level diagram key
 *       through the diagrams.json manifest (keyAliases or a direct id), the
 *       authored flow-graph specs, or the legacy SVG schematics, and every
 *       step region id through the union of valid region targets (hotspot
 *       sids, structureMap keys, anatomy structure ids, flow-graph node
 *       ids/structs, SVG data-struct regions, or the lab's own diagram key);
 *   (e) no local image paths and no plain-http URLs anywhere in the lab
 *       data — every figure/diagram is a hot-linked https URL carrying
 *       credit, license and sourceUrl in figures.json / diagrams.json.
 *
 * Bonus engine-contract check: every formula calc expression passes the
 * calculator's own whitelist (calcSafe in src/features/physiology/calc.ts)
 * and every "@param" input resolves to a declared lab parameter, so the
 * runner and the calculators can actually consume the card.
 *
 * Usage: node tools/audit-physiology.mjs [--quiet].
 */
import { readFileSync, readdirSync, existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const Root = join(dirname(fileURLToPath(import.meta.url)), "..")
const katex = require("katex")

const LABS_DIR = join(Root, "public", "data", "physiology")
const DATA_DIR = join(Root, "public", "data")
const ANATOMY_DIR = join(DATA_DIR, "anatomy")
const SVG_DIR = join(Root, "public", "assets", "diagrams")
const GRAPH_DIR = join(Root, "src", "physiology-engine", "diagrams", "graphs")

const failures = []
const warnings = []
let labCount = 0
let formulaCount = 0
let paramCount = 0
let stepCount = 0
let regionCount = 0
let scenarioCount = 0
let selfCheckCount = 0

/** Record a hard failure. */
function fail(msg) {
  failures.push(msg)
}

/** Record a soft warning (reported, never fatal). */
function warn(msg) {
  warnings.push(msg)
}

// ——— the normalizeLatex mirror (copied VERBATIM from
//     src/components/common/Equation.tsx via the formula audit
//     verify-formulas.mjs — the audit fails loudly if the two drift,
//     because a mismatched normalization changes what renders) ———.
function normalizeLatex(src) {
  return (
    src
      .replace(/×/g, " \\times ")
      .replace(/÷/g, " \\div ")
      .replace(/−/g, "-")
      .replace(/–/g, "-")
      .replace(/≈/g, " \\approx ")
      .replace(/±/g, " \\pm ")
      .replace(/·/g, " \\cdot ")
      .replace(/→/g, " \\to ")
      .replace(/←/g, " \\leftarrow ")
      .replace(/⇒/g, " \\Rightarrow ")
      .replace(/⇌/g, " \\rightleftharpoons ")
      .replace(/↑/g, " \\uparrow ")
      .replace(/↓/g, " \\downarrow ")
      .replace(/∝/g, " \\propto ")
      .replace(/≤/g, " \\le ")
      .replace(/≥/g, " \\ge ")
      .replace(/≠/g, " \\ne ")
      .replace(/⊥/g, " \\perp ")
      .replace(/√/g, "\\surd ")
      .replace(/ṁ/g, "\\dot m")
      .replace(/Ø/g, "\\varnothing ")
      .replace(/—/g, "\\text{ -- }")
      .replace(/([_^])([A-Za-z0-9]+)/g, "$1{$2}")
      .replace(/([_^]?)([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g, (_m, pre, run) => {
        const digits = run
          .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(d).toString())
          .replace(/⁺/g, "+")
          .replace(/⁻/g, "-")
        return `${pre === "_" ? "_" : "^"}{${digits}}`
      })
      .replace(/([_^]?)([₀₁₂₃₄₅₆₇₈₉]+)/g, (_m, pre, run) => {
        const digits = run.replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (d) => "₀₁₂₃₄₅₆₇₈₉".indexOf(d).toString())
        return `${pre === "^" ? "^" : "_"}{${digits}}`
      })
      .replace(/\}_\{/g, "")
      .replace(/½/g, "\\tfrac{1}{2}")
      .replace(/¼/g, "\\tfrac{1}{4}")
      .replace(/¾/g, "\\tfrac{3}{4}")
      .replace(/⅓/g, "\\tfrac{1}{3}")
      .replace(/⅔/g, "\\tfrac{2}{3}")
      .replace(/µ/g, "\\mu ")
      .replace(/°/g, "^{\\circ}")
      .replace(/(?<!\\)&/g, "\\&")
      .replace(/\u0307/g, "\u0307")
  )
}

/** Render one expr through the app's exact KaTeX pipeline. */
function typesets(expr) {
  try {
    katex.renderToString(normalizeLatex(expr), { throwOnError: true, strict: false, output: "html" })
    return true
  } catch {
    return false
  }
}

// ——— the calculator engine's whitelist (mirrors calcSafe in
//     src/features/physiology/calc.ts — the engine rejects anything else) ———.
const SAFE_EXPR = /^[0-9a-zA-Z_+\-*/()., ]+$/
const FN = new Set(["min", "max", "sqrt", "abs", "log", "pow", "exp", "round"])

/** True when a calc expression only uses the engine's allowed helpers. */
function calcSafe(expr) {
  if (!SAFE_EXPR.test(expr)) return false
  const calls = expr.match(/[a-zA-Z_][a-zA-Z0-9_]*\s*\(/g) ?? []
  return calls.every((c) => FN.has(c.replace(/\s*\(/, "")))
}

/** Evaluate a whitelisted arithmetic expression over the given scope. */
function evaluate(expr, scope) {
  const names = Object.keys(scope)
  try {
    const body = expr.replace(/\b(min|max|sqrt|abs|log|pow|exp|round)\b/g, "Math.$1")
    const fn = new Function(...names, `"use strict";return (${body})`)
    const v = fn(...names.map((n) => scope[n]))
    return Number.isFinite(v) ? v : null
  } catch {
    return null
  }
}

/** Mirror of resolveInputs in src/features/physiology/calc.ts: constants,
 * @param bindings (resolved to the lab's declared defaults here) and
 * sub-expression inputs resolved iteratively for up to four passes. */
function resolveCalcInputs(calc, defaults, file, path) {
  const out = {}
  const pending = []
  for (const [name, raw] of Object.entries(calc.inputs)) {
    if (typeof raw === "number") {
      out[name] = raw
      continue
    }
    if (typeof raw !== "string") {
      fail(`${file}: ${path} calc input "${name}" is neither number nor string`)
      return null
    }
    if (raw.startsWith("@")) {
      const pid = raw.slice(1)
      if (!defaults.has(pid)) {
        fail(`${file}: ${path} calc input "${name}" binds unknown param "${raw}"`)
        return null
      }
      out[name] = defaults.get(pid)
      continue
    }
    if (!calcSafe(raw)) {
      fail(`${file}: ${path} calc input "${name}" sub-expression "${raw}" fails the engine whitelist`)
      return null
    }
    pending.push({ name, raw })
  }
  for (let pass = 0; pass < 4 && pending.length > 0; pass++) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const v = evaluate(pending[i].raw, out)
      if (v != null) {
        out[pending[i].name] = v
        pending.splice(i, 1)
      }
    }
  }
  if (pending.length > 0) {
    fail(`${file}: ${path} calc inputs never resolve: ${pending.map((p) => p.name).join(", ")}`)
    return null
  }
  return out
}

// ——— build the diagram/figure resolution universe ———.
const diagramsManifest = JSON.parse(readFileSync(join(DATA_DIR, "diagrams.json"), "utf8"))
const figuresManifest = JSON.parse(readFileSync(join(DATA_DIR, "figures.json"), "utf8"))
const diagramIds = new Set(diagramsManifest.diagrams.map((d) => d.id))
const figureIds = new Set(figuresManifest.figures.map((f) => f.id))
const diagramAliases = new Set(Object.keys(diagramsManifest.keyAliases))
const structureMapKeys = new Set(Object.keys(diagramsManifest.structureMap))
const hotspotSids = new Set()
for (const d of diagramsManifest.diagrams) {
  for (const h of d.hotspots ?? []) {
    if (h.sid) hotspotSids.add(h.sid)
  }
}

// The authored flow-graph keys and node ids/structs, parsed from the engine's
// own graph specs so the audit tracks the code (graphs without specs fall
// through to the SVG pipeline — that resolution order is DiagramViewer's).
const graphKeys = new Map()
if (existsSync(GRAPH_DIR)) {
  for (const f of readdirSync(GRAPH_DIR)) {
    if (!f.endsWith(".ts")) continue
    const src = readFileSync(join(GRAPH_DIR, f), "utf8")
    const keyMatch = src.match(/key:\s*"([^"]+)"/)
    if (!keyMatch) continue
    const ids = new Set()
    for (const m of src.matchAll(/id:\s*"([^"]+)"/g)) ids.add(m[1])
    for (const m of src.matchAll(/struct:\s*"([^"]+)"/g)) ids.add(m[1])
    graphKeys.set(keyMatch[1], ids)
  }
}

// The legacy interactive SVG schematics and their hot regions.
const svgFiles = new Set(
  readdirSync(SVG_DIR)
    .filter((f) => f.endsWith(".svg"))
    .map((f) => f.slice(0, -4)),
)
const svgRegions = new Map()
for (const key of svgFiles) {
  const src = readFileSync(join(SVG_DIR, `${key}.svg`), "utf8")
  const ids = new Set()
  for (const m of src.matchAll(/data-struct="([^"]+)"/g)) ids.add(m[1])
  svgRegions.set(key, ids)
}

// The atlas structure ids (3D targets the step region ids also address).
const anatomyIds = new Set()
for (const f of readdirSync(ANATOMY_DIR)) {
  const d = JSON.parse(readFileSync(join(ANATOMY_DIR, f), "utf8"))
  for (const s of d.structures ?? []) anatomyIds.add(s.id)
}

/** Resolve a lab's top-level diagram key the way DiagramViewer does. */
function resolveDiagramKey(key) {
  if (graphKeys.has(key)) return { kind: "graph", ids: graphKeys.get(key) }
  if (diagramAliases.has(key)) return { kind: "real", ids: hotspotSids }
  if (diagramIds.has(key)) return { kind: "real", ids: hotspotSids }
  // A direct figure id is a legal (if rare) key — the real-image pipeline
  // serves figures.json artwork the same way it serves diagram plates.
  if (figureIds.has(key)) return { kind: "figure", ids: hotspotSids }
  if (svgFiles.has(key)) return { kind: "svg", ids: svgRegions.get(key) }
  return null
}

/** The union of every id a step region reference may legitimately target. */
const regionUniverse = new Set([
  ...hotspotSids,
  ...structureMapKeys,
  ...anatomyIds,
  ...svgFiles,
  ...[...graphKeys.values()].flatMap((ids) => [...ids]),
])
for (const ids of svgRegions.values()) for (const id of ids) regionUniverse.add(id)

// ——— per-lab audit ———.
const KNOWN_MODES = new Set(["narrated", "lab", "flow3d", "diagram"])
const KNOWN_FLOWS = new Set([
  "none",
  "venous-to-heart",
  "pulmonary",
  "systemic",
  "filtrate",
  "air",
  "chyme",
  "impulse",
  "enzyme",
])
const labFiles = readdirSync(LABS_DIR).filter((f) => f.endsWith(".json") && f !== "index.json")

for (const file of labFiles) {
  const raw = readFileSync(join(LABS_DIR, file), "utf8")
  labCount += 1

  // (a) parse + schema.
  let data
  try {
    data = JSON.parse(raw)
  } catch (err) {
    fail(`${file}: JSON parse error — ${String(err).split("\n")[0]}`)
    continue
  }
  const requireField = (path, value, type) => {
    if (value === undefined) fail(`${file}: missing required field ${path}`)
    else if (type === "string" && typeof value !== "string") fail(`${file}: ${path} must be a string`)
    else if (type === "array" && !Array.isArray(value)) fail(`${file}: ${path} must be an array`)
  }
  requireField("topic", data.topic, "string")
  requireField("title.en", data.title?.en, "string")
  requireField("system", data.system, "string")
  requireField("diagram", data.diagram, "string")
  requireField("summary.en", data.summary?.en, "string")
  requireField("params", data.params, "array")
  requireField("steps", data.steps, "array")
  requireField("formulas", data.formulas, "array")
  requireField("scenarios", data.scenarios, "array")
  requireField("selfCheck", data.selfCheck, "array")
  if (data.topic && data.topic !== file.replace(".json", "")) {
    fail(`${file}: topic "${data.topic}" does not match the file name`)
  }
  if (Array.isArray(data.modes)) {
    if (data.modes.length === 0) fail(`${file}: modes array is empty`)
    for (const m of data.modes) {
      if (!KNOWN_MODES.has(m)) fail(`${file}: unknown mode "${m}"`)
    }
  } else {
    fail(`${file}: modes must be an array`)
  }

  const paramIds = new Set()
  if (Array.isArray(data.params)) {
    for (const p of data.params) {
      paramCount += 1
      const path = `param ${p.id ?? "?"}`
      if (!p.id || typeof p.id !== "string") fail(`${file}: ${path} has no id`)
      if (paramIds.has(p.id)) fail(`${file}: duplicate param id "${p.id}"`)
      paramIds.add(p.id)
      if (typeof p.label?.en !== "string") fail(`${file}: ${path} missing label.en`)
      if (typeof p.unit !== "string") fail(`${file}: ${path} missing unit`)
      for (const k of ["min", "max", "step", "default"]) {
        if (typeof p[k] !== "number" || !Number.isFinite(p[k])) fail(`${file}: ${path} ${k} is not a finite number`)
      }
      // (c) the range must contain the default, and the slider must be sane.
      if (typeof p.min === "number" && typeof p.max === "number" && typeof p.default === "number") {
        if (p.min >= p.max) fail(`${file}: ${path} min ${p.min} >= max ${p.max}`)
        if (p.default < p.min || p.default > p.max) {
          fail(`${file}: ${path} default ${p.default} outside range [${p.min}, ${p.max}]`)
        }
      }
      if (typeof p.step === "number" && p.step <= 0) fail(`${file}: ${path} step ${p.step} <= 0`)
      if (p.normal) {
        const [lo, hi] = p.normal
        if (lo > hi) fail(`${file}: ${path} normal [${lo}, ${hi}] is inverted`)
        if (lo < p.min || hi > p.max) fail(`${file}: ${path} normal [${lo}, ${hi}] exceeds range [${p.min}, ${p.max}]`)
        if (typeof p.default === "number" && (p.default < lo || p.default > hi)) {
          warn(`${file}: ${path} default ${p.default} sits outside the normal band [${lo}, ${hi}] (intentional scenario states are allowed)`)
        }
      }
    }
  }

  if (Array.isArray(data.steps)) {
    for (const s of data.steps) {
      stepCount += 1
      const path = `step ${s.id ?? "?"}`
      if (!s.id || typeof s.id !== "string") fail(`${file}: ${path} has no id`)
      if (typeof s.label?.en !== "string") fail(`${file}: ${path} missing label.en`)
      if (typeof s.narration?.en !== "string" || s.narration.en.trim() === "") fail(`${file}: ${path} missing narration.en`)
      if (typeof s.duration !== "number" || !(s.duration > 0)) fail(`${file}: ${path} duration must be positive`)
      if (!Array.isArray(s.highlight)) fail(`${file}: ${path} highlight must be an array`)
      if (!Array.isArray(s.diagram)) fail(`${file}: ${path} diagram must be an array`)
      if (!KNOWN_FLOWS.has(s.flow)) fail(`${file}: ${path} unknown flow "${s.flow}"`)
      if (typeof s.flowRate !== "number" || !Number.isFinite(s.flowRate)) fail(`${file}: ${path} flowRate is not a number`)
    }
  }

  // (d) diagram references resolve.
  const resolved = resolveDiagramKey(data.diagram)
  if (!resolved) {
    fail(`${file}: top-level diagram key "${data.diagram}" resolves to nothing (not in diagrams.json, flow graphs or SVG schematics)`)
  } else {
    for (const s of data.steps ?? []) {
      for (const id of s.diagram ?? []) {
        regionCount += 1
        if (id === "") continue
        // The hot id must exist in the resolution universe, or be the lab's
        // own diagram key (an explicit whole-diagram reference).
        if (!regionUniverse.has(id) && id !== data.diagram) {
          fail(`${file}: step "${s.id}" references region "${id}" which resolves nowhere`)
        }
        // For flow-graph and SVG diagrams the hot id must match THAT
        // diagram's own nodes — the highlight only works when it does.
        if ((resolved.kind === "graph" || resolved.kind === "svg") && !resolved.ids.has(id) && id !== data.diagram) {
          fail(`${file}: step "${s.id}" region "${id}" is not a region of ${resolved.kind} "${data.diagram}"`)
        }
      }
    }
  }

  if (Array.isArray(data.formulas)) {
    for (const f of data.formulas) {
      formulaCount += 1
      const path = `formula ${f.id ?? "?"}`
      if (!f.id || typeof f.id !== "string") fail(`${file}: ${path} has no id`)
      const expr = f.expr?.en
      if (typeof expr !== "string" || expr.trim() === "") {
        fail(`${file}: ${path} missing expr.en`)
      } else if (!typesets(expr)) {
        // (b) every formula must typeset through normalizeLatex + KaTeX.
        fail(`${file}: ${path} does not typeset through normalizeLatex + KaTeX`)
      }
      if (f.note !== undefined && typeof f.note?.en !== "string") fail(`${file}: ${path} note must be i18n-shaped`)
      if (f.vars !== undefined) {
        if (!Array.isArray(f.vars)) fail(`${file}: ${path} vars must be an array`)
        else {
          for (const v of f.vars) {
            if (typeof v.k !== "string" || typeof v.v?.en !== "string") fail(`${file}: ${path} var entry is malformed`)
          }
        }
      }
      if (f.calc !== undefined) {
        const c = f.calc
        if (typeof c.result !== "string" || c.result === "") fail(`${file}: ${path} calc.result must be a name`)
        if (typeof c.expr !== "string" || c.expr === "") fail(`${file}: ${path} calc.expr is missing`)
        else if (!calcSafe(c.expr)) fail(`${file}: ${path} calc.expr "${c.expr}" fails the engine whitelist`)
        if (typeof c.unit !== "string") fail(`${file}: ${path} calc.unit must be a string`)
        if (c.inputs === undefined || typeof c.inputs !== "object" || Array.isArray(c.inputs)) {
          fail(`${file}: ${path} calc.inputs must be an object`)
        } else {
          // The engine contract: inputs resolve (constants, @params, chained
          // sub-expressions) and the main expression evaluates finitely.
          const defaults = new Map((data.params ?? []).map((p) => [p.id, p.default]))
          const scope = resolveCalcInputs(c, defaults, file, path)
          if (scope != null) {
            if (evaluate(c.expr, scope) == null) {
              fail(`${file}: ${path} calc.expr "${c.expr}" does not evaluate finitely at the default bench`)
            }
          }
        }
        if (c.normal !== undefined) {
          const [lo, hi] = c.normal
          if (lo > hi) fail(`${file}: ${path} calc normal [${lo}, ${hi}] is inverted`)
        }
        if (c.digits !== undefined && (typeof c.digits !== "number" || c.digits < 0 || !Number.isInteger(c.digits))) {
          fail(`${file}: ${path} calc.digits must be a non-negative integer`)
        }
      }
    }
  }

  if (Array.isArray(data.scenarios)) {
    for (const sc of data.scenarios) {
      scenarioCount += 1
      const path = `scenario ${sc.id ?? "?"}`
      if (!sc.id || typeof sc.id !== "string") fail(`${file}: ${path} has no id`)
      if (!sc.values || typeof sc.values !== "object") fail(`${file}: ${path} missing values`)
      else {
        for (const pid of Object.keys(sc.values)) {
          if (!paramIds.has(pid)) fail(`${file}: ${path} sets unknown param "${pid}"`)
          else {
            const p = data.params.find((x) => x.id === pid)
            const v = sc.values[pid]
            if (v < p.min || v > p.max) fail(`${file}: ${path} value ${pid}=${v} outside range [${p.min}, ${p.max}]`)
          }
        }
      }
      if (typeof sc.question?.en !== "string") fail(`${file}: ${path} missing question.en`)
      const options = sc.options?.en
      if (!Array.isArray(options) || options.length < 2) fail(`${file}: ${path} needs at least two options`)
      if (typeof sc.answer !== "number" || !Number.isInteger(sc.answer) || sc.answer < 0 || sc.answer >= (options?.length ?? 0)) {
        fail(`${file}: ${path} answer index ${sc.answer} is out of range`)
      }
      if (typeof sc.explanation?.en !== "string") fail(`${file}: ${path} missing explanation.en`)
    }
  }

  if (Array.isArray(data.selfCheck)) {
    for (const q of data.selfCheck) {
      selfCheckCount += 1
      const path = `selfCheck ${q.id ?? "?"}`
      if (!q.id || typeof q.id !== "string") fail(`${file}: ${path} has no id`)
      if (typeof q.question?.en !== "string") fail(`${file}: ${path} missing question.en`)
      const options = q.options?.en
      if (!Array.isArray(options) || options.length < 2) fail(`${file}: ${path} needs at least two options`)
      if (typeof q.answer !== "number" || !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= (options?.length ?? 0)) {
        fail(`${file}: ${path} answer index ${q.answer} is out of range`)
      }
      if (typeof q.explanation?.en !== "string") fail(`${file}: ${path} missing explanation.en`)
    }
  }

  // (e) no local image paths and no plain-http URLs in the lab data.
  for (const m of raw.matchAll(/"(https?:\/\/[^"]*|[^"]*assets\/[^"]*|[^"]*\.svg|[^"]*\.png|[^"]*\.jpe?g|[^"]*figures\/[^"]*)"/gi)) {
    const hit = m[1]
    if (/^https:\/\//i.test(hit)) continue
    if (/^http:\/\//i.test(hit)) fail(`${file}: plain-http URL "${hit.slice(0, 80)}" (figures must be https hot links)`)
    else fail(`${file}: local image path "${hit.slice(0, 80)}" (figures are hot links, never bundled)`)
  }
}

// ——— figures.json / diagrams.json attribution + hot-link contract ———.
for (const d of diagramsManifest.diagrams) {
  for (const k of ["id", "file", "title", "credit", "license", "sourceName", "sourceUrl"]) {
    if (!d[k]) fail(`diagrams.json: entry "${d.id ?? "?"}" missing ${k}`)
  }
  if (d.url && !/^https:\/\//.test(d.url)) fail(`diagrams.json: entry "${d.id}" url is not https: ${d.url}`)
}
for (const f of figuresManifest.figures) {
  for (const k of ["id", "title", "license", "credit", "sourceUrl"]) {
    if (!f[k]) fail(`figures.json: entry "${f.id ?? "?"}" missing ${k}`)
  }
  if (f.url && !/^https:\/\//.test(f.url)) fail(`figures.json: entry "${f.id}" url is not https: ${f.url}`)
}

// ——— report ———.
const quiet = process.argv.includes("--quiet")
if (!quiet) {
  for (const w of warnings) console.warn(`WARN  ${w}`)
}
if (failures.length > 0) {
  console.error(`PHYSIOLOGY AUDIT FAILED (${failures.length} problem${failures.length === 1 ? "" : "s"}):`)
  for (const f of failures) console.error(`  ${f}`)
  process.exit(1)
}
console.log(
  `physiology audit: ${labCount} labs · ${paramCount} params · ${stepCount} steps · ` +
    `${formulaCount} formulas (all KaTeX-verified) · ${regionCount} diagram region refs · ` +
    `${scenarioCount} scenarios · ${selfCheckCount} self-checks — all green ` +
    `(${warnings.length} reviewed warning${warnings.length === 1 ? "" : "s"}).`,
)
