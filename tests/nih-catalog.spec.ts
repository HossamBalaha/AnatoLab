import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  MODEL_SOURCES,
  nihModelById,
  isWholeBodySpecimen,
  nihTitleOf,
  nihSourceUrlOf,
} from '../src/three/loaders/nih'
import { NIH_SYSTEM_BY_GROUP } from '../src/features/atlas/components/ModelSourceSwitcher'

/** The NIH 3D / HRA runtime-download model catalog — nothing is stored in
 *  the repo, every specimen streams from the CORS-enabled HRA library host
 *  and the browser caches it. */
describe('the NIH 3D / HRA runtime model catalog', () => {
  it('carries the two whole-body defaults the atlas opens on', () => {
    const male = nihModelById('3DPX-021022')
    const female = nihModelById('3DPX-020992')
    expect(male?.role).toBe('body')
    expect(male?.sex).toBe('male')
    expect(female?.role).toBe('body')
    expect(female?.sex).toBe('female')
    expect(isWholeBodySpecimen('3DPX-021022')).toBe(true)
    expect(isWholeBodySpecimen('3DPX-020992')).toBe(true)
    expect(isWholeBodySpecimen('hra-m-heart')).toBe(false)
    expect(isWholeBodySpecimen(null)).toBe(false)
  })

  it('the female body merges its reproductive set at runtime', () => {
    const female = nihModelById('3DPX-020992')
    const sids = new Set(female?.attach?.map((a) => a.sid) ?? [])
    expect(sids.has('uterus')).toBe(true)
    expect(sids.has('ovaries')).toBe(true)
    expect(sids.has('fallopian-tubes')).toBe(true)
    expect(sids.has('vagina')).toBe(true)
  })

  it('every specimen streams from the CORS-enabled HRA library host — no local GLB paths', () => {
    for (const m of MODEL_SOURCES) {
      expect(m.url.startsWith('https://raw.githubusercontent.com/hubmapconsortium/ccf-3d-reference-object-library/'), m.id).toBe(true)
      expect(m.url.endsWith('.glb'), m.id).toBe(true)
      expect(m.bytes, m.id).toBeGreaterThan(0)
      expect(m.license, m.id).toMatch(/CC-BY/)
    }
  })

  it('no NIH GLB ships inside the repository anymore', () => {
    const dir = join('public', 'models', 'nih')
    expect(existsSync(dir)).toBe(true)
    const glbs = readdirSync(dir).filter((f) => f.endsWith('.glb'))
    expect(glbs, `stored GLBs found: ${glbs.join(', ')}`).toEqual([])
  })

  it('the manifest mirror matches the bundled catalog', () => {
    const manifest = JSON.parse(readFileSync(join('public', 'data', 'nih-models.json'), 'utf8'))
    expect(manifest.models.length).toBe(MODEL_SOURCES.length)
    const byId = new Map(manifest.models.map((m: { id: string }) => [m.id, m]))
    for (const m of MODEL_SOURCES) {
      expect(byId.has(m.id), m.id).toBe(true)
    }
    const male = manifest.models.find((m: { id: string }) => m.id === '3DPX-021022')
    // the male body merges the reproductive + organ-system completion set
    // (prostate, the digestive/urinary/nervous organs, the vertebrae column
    // and both eyes)
    expect(male.attach.length).toBe(12)
    const female = manifest.models.find((m: { id: string }) => m.id === '3DPX-020992')
    // the female body merges her reproductive set + the same completion set
    // plus the uterine/ovarian ligaments
    expect(female.attach.length).toBe(17)
    // the completion sets carry node-level mapping for the multi-organ GLBs
    expect(male.attach.filter((a: { mapNodes?: boolean }) => a.mapNodes).length).toBe(11)
    expect(female.attach.filter((a: { mapNodes?: boolean }) => a.mapNodes).length).toBe(11)
  })

  it('specimen sids resolve to human titles', () => {
    expect(nihTitleOf('nih-3DPX-021022')).toContain('Body, Male')
    expect(nihTitleOf('nih-3DPX-020992')).toContain('Body, Female')
    expect(nihTitleOf('hra-sigmoid-artery-a')).toBe('Sigmoid Artery A')
    expect(nihTitleOf('heart')).toBe('Heart')
    expect(nihTitleOf('femur')).toBeNull()
  })

  it('the whole bodies cite their NIH entry pages, organs cite the collection', () => {
    expect(nihSourceUrlOf(nihModelById('3DPX-021022')!)).toBe('https://3d.nih.gov/entries/3DPX-021022')
    expect(nihSourceUrlOf(nihModelById('hra-m-heart')!)).toBe('https://3d.nih.gov/collections/hra')
  })

  it('every switcher group maps onto a real anatomical system (or Whole body)', () => {
    for (const m of MODEL_SOURCES) {
      if (m.group === 'Whole body') continue
      expect(NIH_SYSTEM_BY_GROUP[m.group], m.group).toBeTruthy()
    }
  })
})
