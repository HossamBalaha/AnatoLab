#!/usr/bin/env node
/**
 * generate-seo-pages.mjs — the per-structure SEO surface.
 *
 * The 707 structure cards live behind hash routing, which crawlers ignore —
 * so this script emits a real, crawlable HTML page per structure under
 * public/seo/<system>/<sid>.html (title + description + canonical to the
 * app's deep link + Open Graph/Twitter cards + JSON-LD structured data + a
 * visible card that links into the app, including a camera-preset deep
 * link). Zero-JS by design: a crawler needs no bundle, a human lands in
 * the full app in one click.
 *
 * Run:  node tools/generate-seo-pages.mjs
 * (The deploy workflow rewrites the placeholder host at deploy time.)
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const anatomyDir = join(root, 'public', 'data', 'anatomy')
const outDir = join(root, 'public', 'seo')

/** Deployment root placeholder — the GitHub Pages deploy workflow rewrites
 *  this to the real base at deploy time (the same pattern sitemap.xml uses). */
const SITE = 'https://hossambalaha.github.io/AnatoLab'

const pages = []

/** Escape a string for a text context in HTML. */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

for (const file of readdirSync(anatomyDir).filter((f) => f.endsWith('.json')).sort()) {
  const data = JSON.parse(readFileSync(join(anatomyDir, file), 'utf8'))
  const system = data.system
  for (const s of data.structures) {
    const name = s.name?.en ?? s.id
    const latin = s.latin?.en ?? ''
    const summary = (s.summary?.en ?? '').slice(0, 280)
    const func = (s.function?.en ?? '').slice(0, 400)
    const title = latin ? `${name} (${latin}) — ${system} anatomy` : `${name} — ${system} anatomy`
    const appUrl = `${SITE}/index.html#/atlas/${system}/${s.id}`
    const canonical = `${SITE}/seo/${system}/${s.id}.html`
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(summary)}">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="AnatoLab">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(summary)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${SITE}/assets/brand/og-image.png">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(summary)}">
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"MedicalWebPage","name":"${esc(name)}","description":"${esc(summary)}","about":{"@type":"AnatomicalStructure","name":"${esc(name)}","latinName":"${esc(latin)}","bodySystem":"${esc(system)}","associatedFunction":"${esc(func)}"},"isPartOf":{"@type":"WebSite","name":"AnatoLab","url":"${SITE}"},"url":"${canonical}"}
</script>
</head>
<body>
<main>
<h1>${esc(name)}${latin ? ` <small>— ${esc(latin)}</small>` : ''}</h1>
<p>${esc(summary)}</p>
<h2>Function</h2>
<p>${esc(func)}</p>
<h2>Study it in 3D</h2>
<p>Open the AnatoLab atlas: the <a href="${appUrl}">${esc(name)} in the interactive 3D body</a>${' '}— region ${esc((s.region ?? '').replace(/-/g, ' '))}, ${esc(system)} system.</p>
<p><a href="${SITE}/index.html#/atlas/${system}">Browse the whole ${esc(system)} system</a> · <a href="${SITE}/index.html#/atlas/body">Open the whole-body atlas</a></p>
</main>
</body>
</html>
`
    const dir = join(outDir, system)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${s.id}.html`), html)
    pages.push({ system, sid: s.id })
  }
}

// refresh the sitemap with every SEO page URL — idempotently
const sitemapPath = join(root, 'public', 'sitemap.xml')
const sitemap = readFileSync(sitemapPath, 'utf8')
// keep the hand-maintained route list only: everything before the generated
// marker (or the whole file on a fresh sitemap), trimmed of any closing
// tag/whitespace so the file can be rebuilt deterministically on EVERY run
const routes = sitemap
  .split('<!-- GENERATED: structure pages -->')[0]
  .replace(/<\/urlset>\s*$/, '')
  .replace(/\s+$/, '') + '\n'
const urls = pages
  .map((p) => `  <url><loc>${SITE}/seo/${p.system}/${p.sid}.html</loc><changefreq>monthly</changefreq><priority>0.6</priority></url>`)
  .join('\n')
writeFileSync(sitemapPath, routes + `<!-- GENERATED: structure pages -->\n${urls}\n</urlset>\n`)

console.log(`AnatoLab SEO pages — ${pages.length} structure pages under public/seo/, sitemap refreshed`)
