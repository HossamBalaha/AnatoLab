import * as THREE from 'three'
import type { Part } from '../toolkit'
import { canonicalLayerOf } from '../layers'

export interface BuiltScene {
  group: THREE.Group
  parts: Part[]
  /** camera framing hint */
  bounds: THREE.Box3
}

export function emptyScene(): BuiltScene {
  return { group: new THREE.Group(), parts: [], bounds: new THREE.Box3() }
}

export function finishScene(group: THREE.Group, parts: Part[]): BuiltScene {
  group.updateMatrixWorld(true)
  const bounds = new THREE.Box3()
  for (const p of parts) bounds.expandByObject(p.mesh)
  if (parts.length === 0) bounds.set(new THREE.Vector3(-80, 40, -40), new THREE.Vector3(80, 460, 40))
  return { group, parts, bounds }
}

export function part(mesh: THREE.Object3D, sid: string, layer: number): Part {
  // the canonical taxonomy resolver has the final word on the depth class —
  // every part source lands in the same tier the explorer tree reads
  const canonical = canonicalLayerOf(sid, layer)
  mesh.userData.sid = sid
  mesh.userData.layer = canonical
  return { mesh: mesh as THREE.Mesh, sid, layer: canonical }
}
