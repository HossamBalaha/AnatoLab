import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

/**
 * strip-bootstrap-charset.mjs — build hygiene for the Tailwind v4 pipeline.
 *
 * Bootstrap ships `@charset "UTF-8";` as the first line of its stylesheets —
 * valid as a standalone file. But this app inlines Bootstrap through
 * `@import "bootstrap/dist/css/bootstrap.min.css" layer(bootstrap)` in
 * src/styles/globals.css, and the Tailwind v4 compiler splices the imported
 * sheet into the middle of the compiled output. Per the CSS spec an
 * `@charset` rule must precede every other rule, so the inlined directive is
 * invalid at that position and Lightning CSS (Tailwind's optimizer) flags
 * "Unknown at rule: @charset" on every production build.
 *
 * The directive is redundant once inlined (the compiled bundle is UTF-8 and
 * served with an explicit charset header), so this script strips it from the
 * two Bootstrap dist files right after `npm install` (postinstall hook). The
 * strip is idempotent and tolerates a missing node_modules (CI pruning).
 */

/** The Bootstrap dist stylesheets that carry the directive. */
const TARGETS = [
  "node_modules/bootstrap/dist/css/bootstrap.css",
  "node_modules/bootstrap/dist/css/bootstrap.min.css",
]

for (const rel of TARGETS) {
  // Resolve each target against the project root.
  const file = resolve(process.cwd(), rel)
  let css
  try {
    css = readFileSync(file, "utf8")
  } catch {
    // node_modules pruned or already normalized — nothing to do here.
    continue
  }
  // Remove a leading @charset directive (case-insensitive, tolerant spacing).
  const stripped = css.replace(/^@charset\s+["']UTF-8["'];?\s*/i, "")
  if (stripped === css) {
    // Already clean — the strip stays idempotent across reinstalls.
    continue
  }
  writeFileSync(file, stripped)
  console.log(`[anatolab] stripped redundant @charset from ${rel}`)
}
