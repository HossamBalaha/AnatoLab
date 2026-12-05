import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const SYSTEMS = [
  'skeletal', 'muscular', 'cardiovascular', 'urinary', 'respiratory', 'nervous',
  'digestive', 'endocrine', 'lymphatic', 'integumentary', 'reproductive',
] as const

/** Contract test: mirrors tools/validate-content.mjs without the zod dep. */
describe('content contracts', () => {
  it('all 11 anatomy files exist, parse, and hold unique kebab ids', () => {
    const seen = new Set<string>()
    for (const sys of SYSTEMS) {
      const path = join('public/data/anatomy', `${sys}.json`)
      expect(existsSync(path), path).toBe(true)
      const file = JSON.parse(readFileSync(path, 'utf8'))
      expect(file.system).toBe(sys)
      expect(file.structures.length).toBeGreaterThanOrEqual(4)
      for (const s of file.structures) {
        expect(s.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
        expect(seen.has(s.id), `duplicate id: ${s.id}`).toBe(false)
        seen.add(s.id)
        expect(s.name.en.length).toBeGreaterThan(0)
        expect(s.summary.en.length).toBeLessThanOrEqual(280)
        expect(s.function.en.length).toBeGreaterThanOrEqual(120)
        expect(s.deepRef.en.length).toBeGreaterThanOrEqual(3)
        expect(s.clinical.en.length).toBeGreaterThanOrEqual(1)
        expect(typeof s.layer).toBe('number')
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(200)
  })
  it('every structure resolves to a real anatomical diagram (or a legacy SVG)', () => {
    const diagramsDir = 'public/assets/diagrams'
    expect(existsSync(diagramsDir)).toBe(true)
    // IMG-HL: the real plates are never stored in the repo — they hot-link
    // from their original websites, so every catalogue entry must carry a
    // remote URL and its `file` stays a provenance record only.
    expect(existsSync('public/assets/diagrams-real')).toBe(false)
    expect(existsSync('public/figures')).toBe(false)
    const manifest = JSON.parse(readFileSync('public/data/diagrams.json', 'utf8'))
    const realIds = new Set(manifest.diagrams.map((d: { id: string; url?: string }) => {
      expect(d.url, `diagram without a hotlink URL: ${d.id}`).toMatch(/^https:\/\//)
      return d.id
    }))
    const structureMap: Record<string, string> = manifest.structureMap
    const keyAliases: Record<string, string> = manifest.keyAliases
    const systemMap: Record<string, string> = manifest.systemMap
    let mappedToReal = 0
    let viaSystem = 0
    for (const sys of SYSTEMS) {
      const file = JSON.parse(readFileSync(join('public/data/anatomy', `${sys}.json`), 'utf8'))
      // every system must have a default real diagram
      expect(realIds.has(systemMap[sys]), `system default diagram missing: ${sys}`).toBe(true)
      for (const s of file.structures) {
        // resolution order: structure mapping -> system default -> legacy key
        if (structureMap[s.id]) {
          expect(realIds.has(structureMap[s.id]), `structureMap points nowhere: ${s.id}`).toBe(true)
          mappedToReal += 1
        } else {
          viaSystem += 1
        }
        // a legacy key must either alias to a real diagram or remain an SVG
        const alias = keyAliases[s.diagram]
        if (alias) {
          expect(realIds.has(alias), `keyAlias points nowhere: ${s.diagram}`).toBe(true)
        } else {
          expect(
            existsSync(join(diagramsDir, `${s.diagram}.svg`)),
            `legacy diagram missing: ${s.diagram}`,
          ).toBe(true)
        }
      }
    }
    // the overwhelming majority of structures map to their own real image
    expect(mappedToReal).toBeGreaterThan(300)
    expect(viaSystem).toBeLessThan(220)
  })

  it('quiz banks: 4 distinct options, exactly one indexed answer, ids unique', () => {
    for (const sys of SYSTEMS) {
      const file = JSON.parse(readFileSync(join('public/data/quizzes', `${sys}.json`), 'utf8'))
      expect(file.system).toBe(sys)
      expect(file.mcq.length).toBeGreaterThanOrEqual(8)
      const ids = new Set<string>()
      for (const q of file.mcq) {
        expect(ids.has(q.id), `dup ${q.id}`).toBe(false)
        ids.add(q.id)
        // true/false items carry exactly two options; every other kind four
        const want = q.kind === 'truefalse' ? 2 : 4
        expect(q.options.en).toHaveLength(want)
        expect(new Set(q.options.en.map((o: string) => o.trim().toLowerCase())).size).toBe(want)
        expect(q.answer).toBeGreaterThanOrEqual(0)
        expect(q.answer).toBeLessThanOrEqual(want - 1)
        expect(q.explanation.en.length).toBeGreaterThanOrEqual(60)
        // authored items are full questions (must end in '?'); imported
        // completion-style stems (which carry source provenance) may end in
        // ':' or '.' as exam-format sentence completions
        if (q.kind !== 'truefalse' && !q.source) {
          expect(q.stem.en.endsWith('?')).toBe(true)
        }
        expect(/all of the above|none of the above/i.test(q.stem.en)).toBe(false)
      }
    }
  })

  it('physiology scripts: params in range, steps well-formed, diagrams emitted', () => {
    const dir = 'public/data/physiology'
    const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json')
    expect(files.length).toBeGreaterThanOrEqual(39)
    for (const f of files) {
      const d = JSON.parse(readFileSync(join(dir, f), 'utf8'))
      expect(d.steps.length).toBeGreaterThanOrEqual(4)
      expect(d.modes.length).toBeGreaterThanOrEqual(1)
      // a lab diagram is either a real image (via the manifest alias table)
      // or one of the remaining interactive physiology process SVGs
      const manifest = JSON.parse(readFileSync('public/data/diagrams.json', 'utf8'))
      const realIds = new Set(manifest.diagrams.map((x: { id: string }) => x.id))
      const alias = manifest.keyAliases[d.diagram]
      const resolvesReal = (alias && realIds.has(alias)) || realIds.has(d.diagram)
      const existsSvg = existsSync(join('public/assets/diagrams', `${d.diagram}.svg`))
      expect(resolvesReal || existsSvg, `diagram resolves nowhere: ${d.diagram}`).toBe(true)
      for (const p of d.params) {
        expect(p.min).toBeLessThan(p.max)
        expect(p.default).toBeGreaterThanOrEqual(p.min)
        expect(p.default).toBeLessThanOrEqual(p.max)
        expect(p.step).toBeGreaterThanOrEqual(0.01)
      }
      for (const step of d.steps) {
        expect(step.narration.en.length).toBeGreaterThanOrEqual(60)
        expect(step.duration).toBeGreaterThan(0.3)
      }
    }
  })

  it('ui locale carries the required keys', () => {
    const ui = JSON.parse(readFileSync('src/locales/en/ui.json', 'utf8'))
    for (const key of ['app.name', 'nav.atlas', 'quiz.title', 'physio.title', 'progress.title', 'about.title']) {
      let cur: unknown = ui
      for (const part of key.split('.')) cur = (cur as Record<string, unknown>)?.[part]
      expect(typeof cur, key).toBe('string')
    }
  })
})
