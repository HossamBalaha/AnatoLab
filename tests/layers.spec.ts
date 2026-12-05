import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { LAYER_BY_SID } from '../src/three/layerMap'
import { canonicalLayerOf } from '../src/three/layers'

/** The canonical layer taxonomy — one well-defined home per depth class:
 *  0 Skin (integument), 1 Surface (subcutaneous soft tissue), 2 Muscles
 *  (skeletal muscle only), 3 Deep (bones, vessels, nerves), 4 Organs. */
describe('the canonical body-layer taxonomy', () => {
  it('every anatomy structure carries a layer the table agrees with', () => {
    const dir = join('public', 'data', 'anatomy')
    let checked = 0
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.json')) continue
      const data = JSON.parse(readFileSync(join(dir, file), 'utf8'))
      for (const structure of data.structures) {
        expect(LAYER_BY_SID[structure.id], `${file}:${structure.id}`).toBe(structure.layer)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(600)
  })

  it('every real-mesh meta layer in models.json agrees with the table', () => {
    const data = JSON.parse(readFileSync(join('public', 'data', 'models.json'), 'utf8'))
    let checked = 0
    for (const entry of Object.values<{ meta: Record<string, { layer: number }> }>(data.systems)) {
      for (const [sid, meta] of Object.entries(entry.meta)) {
        expect(LAYER_BY_SID[sid], `models.json:${sid}`).toBe(meta.layer)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(150)
  })

  it('Muscles holds ONLY skeletal muscle tissue — no lymph nodes, meninges or palates', () => {
    for (const [sid, layer] of Object.entries(LAYER_BY_SID)) {
      if (layer !== 2) continue
      expect(
        /lymph|meninx|meninges|mater|palate|follicle|periosteum|spermatic/i.test(sid),
        `${sid} is not muscle tissue but sits in the Muscles tier`,
      ).toBe(false)
    }
  })

  it('every named muscle lands in the Muscles tier — superficial AND deep', () => {
    // the classic superficial muscles the old Surface tier used to hold
    for (const sid of [
      'biceps-brachii', 'trapezius', 'deltoid', 'pectoralis-major', 'platysma',
      'sternocleidomastoid', 'gastrocnemius', 'gluteus-maximus', 'sartorius',
      // the deep muscles the old Deep tier used to hold
      'iliopsoas', 'erector-spinae', 'coracobrachialis', 'gluteus-minimus',
      'subscapularis', 'transversus-abdominis',
      // the non-muscular-system muscles that used to be scattered
      'diaphragm', 'buccinator', 'masseter', 'levator-ani',
    ]) {
      expect(LAYER_BY_SID[sid], `${sid}`).toBe(2)
    }
  })

  it('bones, teeth and vessels land in Deep; viscera and brain land in Organs', () => {
    for (const [sid, want] of [
      ['femur', 3], ['teeth', 3], ['aorta', 3], ['superior-vena-cava', 3],
      ['sciatic-nerve', 3], ['dura-mater', 3], ['dura-mater' in LAYER_BY_SID ? 'dura-mater' : 'meninges', 3],
      ['heart' in LAYER_BY_SID ? 'left-ventricle' : 'left-ventricle', 4], ['lungs', 4],
      ['cerebrum', 4], ['frontal-lobe', 4], ['eye', 4], ['kidney', 4], ['uterus', 4],
      ['lymph-nodes', 4], ['tongue', 4], ['spinal-cord', 4],
      ['skin', 0], ['scrotum', 0], ['nails', 0],
      ['great-saphenous-vein', 1], ['mammary-glands', 1], ['adipose-tissue', 1],
    ] as [string, number][]) {
      expect(LAYER_BY_SID[sid], `${sid}`).toBe(want)
    }
  })

  it('the keyword resolver classifies unknown sids by the same taxonomy', () => {
    expect(canonicalLayerOf('hra-artery-some-branch')).toBe(3)
    expect(canonicalLayerOf('hra-nerve-of-thing')).toBe(3)
    expect(canonicalLayerOf('hra-bone-fragment')).toBe(3)
    expect(canonicalLayerOf('some-muscle-thing')).toBe(2)
    expect(canonicalLayerOf('the-liver-ish', 4)).toBe(4)
    expect(canonicalLayerOf('unknown-thing', 2)).toBe(2)
    expect(canonicalLayerOf('unknown-thing', 9)).toBe(4)
    expect(canonicalLayerOf('unknown-thing')).toBe(4)
  })

  it('known sids win over the keyword chain and the caller hint', () => {
    // great-saphenous-vein contains "vein" (keyword 3) but the table pins
    // it to the subcutaneous Surface tier
    expect(canonicalLayerOf('great-saphenous-vein', 3)).toBe(1)
    expect(canonicalLayerOf('diaphragm', 4)).toBe(2)
  })
})

describe('the viewer store layer persistence', () => {

  it('INIT-01: the session opens with the skin layer toggled off and the genitalia gated', async () => {
    const { useViewerStore } = await import('../src/stores/viewer')
    const s = useViewerStore.getState()
    // the initial whole-body view behaves exactly like the Skin chip and
    // the Genitals chip were toggled OFF — everything else is on stage
    expect(s.hiddenLayers).toEqual([0])
    expect(s.genitalsHidden).toBe(true)
    expect(s.layersTouched).toBe(false)
    expect(s.genitalsTouched).toBe(false)
    // the view defaults lift both gates for a system-focused study view
    // WITHOUT marking either user-touched
    s.applySkinDefault(false)
    s.applyGenitalsDefault(false)
    expect(useViewerStore.getState().hiddenLayers).toEqual([])
    expect(useViewerStore.getState().genitalsHidden).toBe(false)
    expect(useViewerStore.getState().layersTouched).toBe(false)
    expect(useViewerStore.getState().genitalsTouched).toBe(false)
    // a whole-body view re-applies the modest defaults (still untouched)
    s.applySkinDefault(true)
    s.applyGenitalsDefault(true)
    expect(useViewerStore.getState().hiddenLayers).toEqual([0])
    expect(useViewerStore.getState().genitalsHidden).toBe(true)
    // an explicit chip gesture locks the choice for the session — the
    // per-view defaults stop overriding it from then on
    useViewerStore.getState().toggleLayer(0)
    useViewerStore.getState().toggleGenitals()
    expect(useViewerStore.getState().layersTouched).toBe(true)
    expect(useViewerStore.getState().genitalsTouched).toBe(true)
    useViewerStore.getState().applySkinDefault(false)
    useViewerStore.getState().applyGenitalsDefault(false)
    expect(useViewerStore.getState().hiddenLayers).toEqual([])
    expect(useViewerStore.getState().genitalsHidden).toBe(false)
  })

  it('reset() preserves the hidden layer overrides across route switches', async () => {
    const { useViewerStore } = await import('../src/stores/viewer')
    // lift the INIT-01 session default (the initial whole-body view opens
    // with the skin toggled off) so the test starts from the clean slate
    useViewerStore.getState().clearHiddenLayers()
    const store = useViewerStore.getState()
    store.toggleLayer(2)
    expect(useViewerStore.getState().hiddenLayers).toEqual([2])
    useViewerStore.getState().reset()
    // the chips are a sticky study preference — a system switch must not
    // silently un-hide a depth class (the bidirectional layer contract)
    expect(useViewerStore.getState().hiddenLayers).toEqual([2])
    useViewerStore.getState().clearHiddenLayers()
    expect(useViewerStore.getState().hiddenLayers).toEqual([])
  })

})
