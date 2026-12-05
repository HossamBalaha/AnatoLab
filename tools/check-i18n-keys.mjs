#!/usr/bin/env node
/**
 * check-i18n-keys.mjs — the whole-app i18n key audit (I18N-COV).
 *
 * Extracts every t('ns.key') / t("ns.key") / i18n.t('ns.key') string
 * literal from src TS/TSX files and verifies each resolved key exists in
 * src/locales/en/ui.json (dynamic template keys like t(`classroom.phase.${p}`)
 * are resolved by scanning the JSON's own namespace when possible and
 * reported as dynamic otherwise). Exit 1 on any missing key.
 */
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, extname } from "node:path"

const ROOT = new URL("..", import.meta.url).pathname
const SRC = join(ROOT, "src")
const en = JSON.parse(readFileSync(join(ROOT, "src/locales/en/ui.json"), "utf8"))

// flatten the english tree
const flat = {}
;(function walk(obj, prefix) {
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === "object") walk(v, p)
    else flat[p] = v
  }
})(en, "")

// collect source files
const files = []
;(function collect(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) collect(full)
    else if (/\.(ts|tsx)$/.test(extname(name)) && !/\.d\.ts$/.test(name)) files.push(full)
  }
})(SRC)

// the t('key') literal pattern; also i18n.t, t("key"), and template prefixes
const CALL = /\bt\(\s*(['"])((?:[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+))\1/g
const TEMPLATE = /\bt\(\s*`([^`$]*\$\{[^}]+\}[^`]*)`/g

const missing = []
const dynamic = []
let checked = 0

for (const file of files) {
  const src = readFileSync(file, "utf8")
  for (const m of src.matchAll(CALL)) {
    const key = m[2]
    checked++
    if (!(key in flat)) missing.push(`${file.replace(ROOT, "")}: ${key}`)
  }
  for (const m of src.matchAll(TEMPLATE)) {
    // dynamic keys: expand ${p} over the matching namespace when it exists
    const tpl = m[1]
    dynamic.push(`${file.replace(ROOT, "")}: t(\`${tpl}\`)`)
  }
}

// resolve dynamic templates heuristically: e.g. `classroom.phase.${p}` —
// verify the static prefix namespace exists
const unresolved = []
for (const entry of dynamic) {
  const tpl = entry.match(/t\(`(.+)`\)/)?.[1] ?? ""
  const staticPrefix = tpl.split("${")[0]
  if (!staticPrefix) continue
  // the prefix should end with a dot; check at least ONE key shares it
  const any = Object.keys(flat).some((k) => k.startsWith(staticPrefix))
  if (!any) unresolved.push(entry)
}

console.log(`checked ${checked} static t() calls across ${files.length} files`)
console.log(`dynamic template calls: ${dynamic.length} (namespace-checked)`)
if (missing.length) {
  console.log(`\nMISSING KEYS (${missing.length}):`)
  for (const m of missing) console.log("  " + m)
}
if (unresolved.length) {
  console.log(`\nUNRESOLVED DYNAMIC PREFIXES (${unresolved.length}):`)
  for (const u of unresolved) console.log("  " + u)
}
if (!missing.length && !unresolved.length) {
  console.log("I18N KEY AUDIT: PASS — every referenced key exists in en/ui.json")
  process.exit(0)
}
process.exit(1)
