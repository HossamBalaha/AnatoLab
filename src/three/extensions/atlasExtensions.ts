import * as THREE from 'three'
import type { SceneManager } from '../scene/SceneManager'

/**
 * atlasExtensions.ts — the shared contract every atlas 3D overlay extension
 * implements (SURG-01 / FETAL-3D / VAR-01 / LYMPH-MAP).
 *
 * An extension owns one THREE.Object3d it hands to its React host
 * (AtlasExtensionLayer), which attaches it to the SceneManager's extra group
 * (mgr.attach). The manager keeps extra-group objects ACROSS scene swaps, so
 * every extension exposes a rearm(): the host calls it whenever the live
 * scene changed (a system switch, a real-mesh upgrade), letting each
 * extension re-pulse its structures or rebuild whatever the swap made stale.
 */

/** One mounted 3D overlay extension. */
export interface AtlasExtension {
  /** the overlay's root object — attach via SceneManager.attach() */
  object3d: THREE.Object3D
  /** re-arm after a scene swap: re-pulse structures, refresh anything the
   *  outgoing scene owned. The manager may be null on early teardown. */
  rearm(mgr: SceneManager | null): void
  /** per-frame tick (seconds) — driven by the host's rAF loop only while
   *  the extension is attached. Optional (static overlays skip it). */
  update?(dt: number): void
  /** release geometry and step aside — the host detaches the object and
   *  drops the extension right after. */
  dispose(): void
}

/** Dispose every geometry under an object while leaving shared materials
 *  alone (the module-cached overlay materials outlive any single arm). */
export function disposeGeometries(root: THREE.Object3D): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose()
  })
}

/** Detach an object from its parent without disposing anything — the host
 *  calls this before dispose() so a mid-animation teardown cannot leave a
 *  dead object in the scene graph. */
export function detachFromScene(obj: THREE.Object3D): void {
  obj.parent?.remove(obj)
}

/* ——— the fascial-plane selection bus ————————————————————————————
 * The toolbar's plane picker and the mounted overlay live in different
 * components; this tiny module store carries the selection between them
 * with useSyncExternalStore-compatible subscribe/getSnapshot hooks. */
interface ExtensionBusState {
  /** the selected fascial plane id (null = every sheet resting) */
  plane: string | null
}

let busState: ExtensionBusState = { plane: null }
const busListeners = new Set<() => void>()

/** Select one fascial plane (or null) from anywhere in the UI. */
export function selectExtensionPlane(id: string | null): void {
  if (busState.plane === id) return
  busState = { plane: id }
  for (const fn of busListeners) fn()
}

/** The bus snapshot — stable between changes. */
export function getExtensionBusSnapshot(): ExtensionBusState {
  return busState
}

/** Subscribe to bus changes — returns the unsubscribe function. */
export function subscribeExtensionBus(fn: () => void): () => void {
  busListeners.add(fn)
  return () => {
    busListeners.delete(fn)
  }
}
