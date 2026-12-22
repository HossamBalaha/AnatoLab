import * as THREE from 'three'

/**
 * AnatoLab tissue palette — original, coded by tissue class so every system
 * reads consistently. Veins/arteries keep the medical convention (blue/red);
 * the UI chrome never uses blue.
 */
export const TISSUE = {
  bone: '#e8dcc3',
  cartilage: '#b8d6c8',
  muscle: '#c9564f',
  tendon: '#d9d2c2',
  artery: '#d9484f',
  vein: '#6f8fd8',
  nerve: '#e3c34d',
  organ: '#d98a99',
  // the working heart muscle — deeper and redder than the pale 'organ'
  // pink the atria keep, so the ventricular mass reads below the atria
  // and the atrioventricular plane reads as a real step in the silhouette
  myocardium: '#b04e55',
  lung: '#e6bcc6',
  liver: '#96605a',
  brain: '#e0c9b8',
  kidney: '#b56576',
  soft: '#ece7db',
  skin: '#f0d9c8',
  // pigmented skin — the darker, brown-pink tone of naturally pigmented
  // cutaneous regions (the areola, the nipple, the labia minora): reads as
  // SKIN next to the base tone instead of the pink organ/gland tissue these
  // regions used to carry (the "breast and genital look like organ tissue,
  // not skin" defect)
  skinDark: '#d3a68b',
  lymph: '#c9d3c2',
  gland: '#e8b8c2',
  hair: '#7a6a53',
} as const

export type TissueKey = keyof typeof TISSUE

/**
 * Deuteranopia-safe overrides (paired with the .al-cb-deutan CSS variables
 * that retint the 2D diagrams). Arteries red→orange, muscles red→tan,
 * veins pushed to a stronger azure — the red/green axis is avoided.
 */
const TISSUE_CB: Partial<Record<TissueKey, string>> = {
  muscle: '#b3906a',
  artery: '#f28c1f',
  myocardium: '#c98d6e',
  organ: '#d3a3c2',
  lung: '#e0bcd0',
  liver: '#9d84b5',
  kidney: '#c77fa1',
  gland: '#e0b0a0',
  // pigmented skin keeps its natural brown tone under the colorblind
  // palette — it is a neutral skin-family shade with no red/green axis
  skinDark: '#c9a68b',
}

let colorblindOn = false

/** True while the radiodensity (CT-gray) shading mode owns the tissue
 *  colors — tissueMaterial and setColorblind both consult it so the two
 *  modes compose instead of fighting over the shared cache. */
let radiodensityOn = false

/** The palette colors captured the first time the mode switches on, so the
 *  OFF switch can restore each material's authored color verbatim (the
 *  colorblind flip refreshes the capture — see setColorblind). */
const radiodensityOriginals = new Map<string, THREE.Color>()

/* ——— live-scene invalidation ————————————————————————————————————
 * The SceneManager renders on demand: a frame is drawn only when something
 * marks it dirty. Recoloring a SHARED material from outside the manager
 * (the toolbar highlight picker, the colorblind setting) mutates the GPU
 * program inputs without any manager knowing — the canvas then keeps the
 * stale colors until the next pointer move happens to dirty the frame (the
 * "I pick a new color and must wave the mouse over the 3D to see it"
 * defect). Every live SceneManager registers an invalidate callback here,
 * and the shared-material mutators below fire them all, so a color change
 * repaints every mounted viewer on the same tick. */
const sceneInvalidators = new Set<() => void>()

/** Register a live scene's invalidate callback — returns its unregister fn. */
export function registerSceneInvalidator(fn: () => void): () => void {
  sceneInvalidators.add(fn)
  return () => {
    sceneInvalidators.delete(fn)
  }
}

/** Repaint every live scene — called after a shared material mutates. */
function invalidateLiveScenes(): void {
  for (const fn of sceneInvalidators) {
    fn()
  }
}

/** Toggle the colorblind-safe tissue palette (updates live materials). */
export function setColorblind(on: boolean) {
  colorblindOn = on
  for (const [key, mat] of cache.entries()) {
    if (key.startsWith('__')) continue
    const tissue = key as TissueKey
    const base = colorblindOn ? TISSUE_CB[tissue] ?? TISSUE[tissue] : TISSUE[tissue]
    if (radiodensityOn) {
      // the radiodensity view stays authoritative — its captured originals
      // follow the palette change so a later radiodensity OFF restores the
      // freshly chosen palette, and the live color re-blends toward the CT tint
      radiodensityOriginals.set(key, new THREE.Color(base))
      mat.color.set(base).lerp(RadiodensityTintOf(tissue), 0.85)
    } else {
      mat.color.set(base)
    }
    mat.needsUpdate = true
  }
  // the palette change must reach every mounted canvas on this same tick —
  // without the repaint the scene keeps the old tissue colors until the
  // next pointer interaction dirties a frame.
  invalidateLiveScenes()
}

export function isColorblind() {
  return colorblindOn
}

/** The per-tissue luminance of the radiodensity ramp — an HU-informed gray
 *  ladder over the same tissue vocabulary the shared cache keys on: dense
 *  bone near-white (+700 HU and up), tendon and cartilage in the bright
 *  dense-collagen band, muscle and working myocardium mid, parenchymal
 *  organs just below it, blood-bearing vessels slightly darker than the
 *  organs they feed, fat-bearing skin and soft tissue darker still,
 *  air-filled lung near-black. Illustrative CT alignment, not a diagnostic
 *  windowing — the UI labels it exactly that way. */
const RADIOENSITY_LUMA: Record<TissueKey, number> = {
  bone: 0.93,
  cartilage: 0.66,
  muscle: 0.55,
  tendon: 0.7,
  artery: 0.45,
  vein: 0.45,
  nerve: 0.55,
  organ: 0.52,
  myocardium: 0.58,
  lung: 0.2,
  liver: 0.62,
  brain: 0.55,
  kidney: 0.55,
  soft: 0.45,
  skin: 0.42,
  skinDark: 0.4,
  lymph: 0.5,
  gland: 0.52,
  hair: 0.3,
}

/** The CT-gray tint of one tissue class — the HU-informed luminance with a
 *  subtle cool blue-gray cast (CT windows read cool), returned as a fresh
 *  color so callers can blend without mutating the shared table. */
export function RadiodensityTintOf(tissue: string): THREE.Color {
  const luma = RADIOENSITY_LUMA[tissue as TissueKey] ?? 0.5
  return new THREE.Color(luma * 0.95, luma, Math.min(1, luma * 1.08))
}

/** True while the radiodensity shading mode owns the live tissue colors. */
export function isRadiodensityShading(): boolean {
  return radiodensityOn
}

/** Toggle the radiodensity (CT-gray) tissue shading (RADIO-3D): the shared
 *  tissue cache re-tints toward each tissue's HU-informed gray (85% toward
 *  the CT tint — a whisper of the authored hue survives so adjacent
 *  structures stay separable), and the OFF switch restores the captured
 *  authored colors. Only .color mutates — the clip-plane registration and
 *  every other material state ride the existing shared-material mutation
 *  path untouched, and the live-scene invalidator repaints every mounted
 *  canvas on the same tick. */
export function setRadiodensityShading(on: boolean) {
  radiodensityOn = on
  for (const [key, mat] of cache.entries()) {
    if (key.startsWith('__')) continue
    const tissue = key as TissueKey
    if (on) {
      if (!radiodensityOriginals.has(key)) {
        radiodensityOriginals.set(key, mat.color.clone())
      }
      mat.color.copy(radiodensityOriginals.get(key)!).lerp(RadiodensityTintOf(tissue), 0.85)
    } else {
      const original = radiodensityOriginals.get(key)
      if (original) mat.color.copy(original)
      radiodensityOriginals.delete(key)
    }
    mat.needsUpdate = true
  }
  invalidateLiveScenes()
}

let organOpacity = 1

/** X-ray glass opacity derived from the organ-shell slider — the slider keeps
 *  working under X-ray instead of freezing at a fixed translucency (3D-10). */
function xrayOpacityFor(opacity: number): number {
  return THREE.MathUtils.clamp(0.08 + 0.22 * opacity, 0.08, 0.3)
}
/**
 * Global tissue translucency for the 3D atlas: 1 = solid, lower values make
 * every organ shell translucent so buried structures become visible. The
 * shared material cache means one pass re-skins the entire scene.
 */
export function setOrganOpacity(opacity: number) {
  organOpacity = Math.min(1, Math.max(0.08, opacity))
  for (const [key, mat] of cache.entries()) {
    if (key.startsWith('__')) continue
    if (organOpacity >= 0.999) {
      mat.transparent = false
      mat.opacity = 1
      mat.depthWrite = true
    } else {
      mat.transparent = true
      mat.opacity = organOpacity
      mat.depthWrite = false
    }
    mat.needsUpdate = true
  }
  // the X-ray material shares the slider: its glass scales with the organ
  // shell so translucency stays adjustable while X-ray is on too (3D-10)
  const xray = cache.get('__xray')
  if (xray) {
    xray.opacity = xrayOpacityFor(organOpacity)
  }
}

/** Current global organ opacity (1 = opaque). */
export function getOrganOpacity() {
  return organOpacity
}

export interface TaggedMaterial extends THREE.MeshStandardMaterial {
  userData: { tissue: TissueKey }
}

const cache = new Map<string, THREE.MeshStandardMaterial>()

/** The cross-section plane registered by the live SceneManager — materials
 *  created AFTER registration bind it at birth so the cut works on cold
 *  start too (3D-01). */
let activeClipPlane: THREE.Plane | null = null

/** Bind the active cross-section plane to a material at creation time (3D-01). */
function applyActiveClip(mat: THREE.Material): void {
  mat.clippingPlanes = activeClipPlane ? [activeClipPlane] : []
  mat.clipShadows = true
  mat.side = THREE.DoubleSide
}

/**
 * Shared tissue materials are MeshPhysicalMaterial so organs get a soft
 * sheen and a whisper of clearcoat — the waxy look of anatomical models —
 * while staying cheap (no transmission; opacity stays the old pipeline).
 */
export function tissueMaterial(tissue: TissueKey): THREE.MeshStandardMaterial {
  const m = cache.get(tissue)
  if (m) return m
  const color = new THREE.Color(colorblindOn ? TISSUE_CB[tissue] ?? TISSUE[tissue] : TISSUE[tissue])
  if (radiodensityOn) {
    // a material born under the radiodensity view carries the same CT-gray
    // blend the live toggle applies, and captures its authored base so the
    // OFF switch restores it exactly like the pre-existing materials
    radiodensityOriginals.set(tissue, color.clone())
    color.lerp(RadiodensityTintOf(tissue), 0.85)
  }
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.58,
    metalness: 0.02,
    sheen: 0.35,
    sheenColor: new THREE.Color(0xfff3e6),
    clearcoat: 0.06,
    clearcoatRoughness: 0.6,
    specularIntensity: 0.7,
  })
  if (organOpacity < 0.999) {
    mat.transparent = true
    mat.opacity = organOpacity
    mat.depthWrite = false
  }
  // bind the registered cross-section plane at creation — the cut must work
  // even when the material is first built long after the manager started (3D-01)
  applyActiveClip(mat)
  mat.userData = { tissue }
  cache.set(tissue, mat)
  return mat
}

/** Shared dim material used when isolating a structure. */
export function ghostMaterial(): THREE.MeshStandardMaterial {
  const m = cache.get('__ghost')
  if (m) return m
  const mat = new THREE.MeshStandardMaterial({
    color: 0x8b958c,
    roughness: 0.9,
    metalness: 0,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  })
  // bind the registered cross-section plane at creation (3D-01)
  applyActiveClip(mat)
  cache.set('__ghost', mat)
  return mat
}

/** The persisted preference key for the selection highlight color (the
 *  theme store owns the write side; reading it here keeps materials.ts free
 *  of a store import cycle). */
const HOT_COLOR_KEY = "al-hot-color"

/** Read the persisted highlight color (any CSS hex string, or the classic
 *  pure yellow when nothing valid is stored). */
function readStoredHotColor(): string {
  try {
    const raw = localStorage.getItem(HOT_COLOR_KEY)
    if (raw && /^#[0-9a-fA-F]{6}$/.test(raw)) return raw
  } catch {
    /* private mode — the classic highlight applies */
  }
  return "#ffff00"
}

/** Selection highlight material (emissive, colored by the user's persisted
 *  highlight preference — the atlas toolbar and Settings → Model both pick
 *  it live through setHotColor). */
export function hotMaterial(): THREE.MeshStandardMaterial {
  const m = cache.get("__hot")
  if (m) return m
  const mat = new THREE.MeshStandardMaterial({
    // strong emissive glow so highlights on small structures
    // (facial muscles, eye subparts) stay unmissable even at body-scale zoom
    color: new THREE.Color(readStoredHotColor()),
    emissive: new THREE.Color(readStoredHotColor()),
    emissiveIntensity: 0.6,
    roughness: 0.35,
  })
  // bind the registered cross-section plane at creation (3D-01)
  applyActiveClip(mat)
  cache.set("__hot", mat)
  return mat
}

/** Recolor the shared selection-highlight material live (the atlas bottom
 *  control panel + Settings → Model both call this). Any material created
 *  later picks the same color up at birth, and the choice persists under
 *  its own localStorage key so a reload keeps the user's highlight. The
 *  live repaint fires every mounted scene's invalidation so the new color
 *  shows IMMEDIATELY — no pointer move over the canvas needed. */
export function setHotColor(hex: string): void {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return
  try {
    localStorage.setItem(HOT_COLOR_KEY, hex)
  } catch {
    /* private mode — the choice still applies for this session */
  }
  const m = cache.get("__hot")
  if (m) {
    m.color.set(hex)
    m.emissive.set(hex)
    m.needsUpdate = true
  }
  // repaint every live viewer on this tick — the on-demand render loop
  // otherwise keeps the old highlight until a pointer move dirties a frame.
  invalidateLiveScenes()
}

/** The currently persisted highlight color (for the pickers' swatch states). */
export function getHotColor(): string {
  return readStoredHotColor()
}

/** X-ray material: translucent tissue glass that keeps a hint of the body's
 *  tone. Used by the viewer's X-ray mode so organs behind organ walls
 *  (and the procedural kidney interior) become visible. Stays cheap —
 *  transmission is forced off, the glow comes from the emissive tint. */
export function xrayMaterial(): THREE.MeshStandardMaterial {
  const m = cache.get('__xray')
  if (m) return m
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x88ccff,
    roughness: 0.3,
    metalness: 0,
    transparent: true,
    // the glass translucency follows the organ-shell slider (3D-10)
    opacity: xrayOpacityFor(organOpacity),
    depthWrite: false,
    transmission: 0,
    ior: 1.4,
    side: THREE.DoubleSide,
    emissive: 0x0a2233,
    emissiveIntensity: 0.25,
  })
  // bind the registered cross-section plane at creation (3D-01)
  applyActiveClip(mat)
  cache.set('__xray', mat)
  return mat
}

/** The left-ventricular hypertrophy myocardium material (PATHOLOGY-01) — a
 *  darker, more saturated working-myocardium red than the shared organ
 *  tone, registered with the cross-section clip plane so the disease state
 *  cuts with the atlas. Cached once — every viewer reuses it. */
const HYPERTROPHY_MAT_KEY = '__hypertrophy'
export function hypertrophyMaterial(): THREE.MeshStandardMaterial {
  const m = cache.get(HYPERTROPHY_MAT_KEY)
  if (m) return m
  const mat = new THREE.MeshStandardMaterial({
    color: 0x8f2b2b,
    roughness: 0.5,
    metalness: 0.02,
    emissive: 0x1c0808,
    emissiveIntensity: 0.2,
  })
  registerClipMaterial(mat)
  cache.set(HYPERTROPHY_MAT_KEY, mat)
  return mat
}

/** Materials that can be clipped need the plane list assigned once. */
export function assignClipPlane(plane: THREE.Plane) {
  // remember the plane so every material created LATER binds it at birth —
  // factories used to ignore it entirely, leaving the cross-section dead on
  // cold start (3D-01)
  activeClipPlane = plane
  for (const mat of cache.values()) {
    mat.clippingPlanes = [plane]
    mat.clipShadows = true
    mat.side = THREE.DoubleSide
  }
  // authored materials registered from custom builders follow the same plane
  for (const mat of customClipped) {
    mat.clippingPlanes = [plane]
    mat.clipShadows = true
  }
}

/** Custom-authored materials (the detailed eye, supplements) that must clip
 *  with the shared cross-section plane — kept so every viewer rebinds them. */
const customClipped: THREE.Material[] = []

/** Register an authored material so assignClipPlane keeps it in sync with the
 *  active cross-section plane. Returns the material for chaining. */
export function registerClipMaterial(mat: THREE.Material): THREE.Material {
  mat.side = THREE.DoubleSide
  customClipped.push(mat)
  return mat
}

/* ---------- authored glass materials (cornea, lens, humors) ---------- */

/** Authored transmissive materials — the scene environment would wash their
 *  transmitted view out to a flat veil, so they get a private black env. */
const glassMaterials: THREE.MeshPhysicalMaterial[] = []

/** The shared black environment (PMREM), built once per renderer. */
let blackEnvMap: THREE.Texture | null = null

/** The renderer that built the current black env map — a texture baked on a
 *  disposed context must never be reused by a different one (3D-21). */
let blackEnvOwner: WeakRef<THREE.WebGLRenderer> | null = null

/** Register an authored glass material: it clips with the cross-section
 *  plane like any custom material and swaps the scene's bright room
 *  environment for a black one, so transmission shows the tissue behind it
 *  instead of a washed-out veil. Returns the material for chaining. */
export function registerGlassMaterial(mat: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  registerClipMaterial(mat)
  glassMaterials.push(mat)
  if (blackEnvMap) {
    mat.envMap = blackEnvMap
    mat.needsUpdate = true
  }
  return mat
}

/** Build the shared black environment on a live renderer and hand it to every
 *  registered glass material — called from every viewer setup. A map baked by
 *  a DIFFERENT renderer is disposed and rebuilt so no cross-context texture
 *  is ever reused (3D-21). */
export function bindGlassEnvironment(renderer: THREE.WebGLRenderer): void {
  // a healthy map from THIS renderer is reused as-is
  if (blackEnvMap && blackEnvOwner?.deref() === renderer) return
  // a map from another (likely lost) renderer is released before rebuilding
  if (blackEnvMap) {
    blackEnvMap.dispose()
    blackEnvMap = null
  }
  // an empty scene renders pure black — exactly the env glass wants
  const pmrem = new THREE.PMREMGenerator(renderer)
  blackEnvMap = pmrem.fromScene(new THREE.Scene(), 0.04).texture
  pmrem.dispose()
  blackEnvOwner = new WeakRef(renderer)
  for (const mat of glassMaterials) {
    mat.envMap = blackEnvMap
    mat.needsUpdate = true
  }
}
