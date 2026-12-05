import * as THREE from "three"
import { tissueMaterial } from "../materials"
import type { Part } from "../toolkit"

/**
 * KidneyInterior.ts — the procedural interior of the kidney: renal pyramids,
 * minor calyces, major calyces and the renal pelvis, built to fit the real
 * kidney mesh's bounding box. These parts sit INSIDE the opaque kidney mesh
 * (invisible until X-ray mode makes the organ wall translucent), which is
 * how "inside the organ" anatomy becomes visible in 3D.
 *
 * Anatomy modeled per the coronal-section layout: 5-6 pyramids whose bases
 * face the cortex and whose papillae point inward, each cupped by a minor
 * calyx; minor calyces drain into 2-3 major calyces, which funnel into the
 * renal pelvis at the hilum, continuing toward the ureter.
 */

/** One pyramid + its cupping minor calyx, aimed from base to papilla. */
function AddPyramid(
  group: THREE.Group,
  parts: Part[],
  sid: string,
  base: THREE.Vector3,
  papilla: THREE.Vector3,
  radius: number,
) {
  const direction = papilla.clone().sub(base)
  const length = direction.length()
  const pyramid = new THREE.Mesh(
    new THREE.ConeGeometry(radius, length, 7),
    tissueMaterial("soft"),
  )
  // ConeGeometry points +y by default — aim it from base toward papilla.
  pyramid.position.copy(base.clone().add(papilla).multiplyScalar(0.5))
  pyramid.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize())
  pyramid.userData = { sid, layer: 4, interior: true }
  group.add(pyramid)
  parts.push({ mesh: pyramid, sid, layer: 4 })
  // The minor calyx cups the papilla.
  const calyx = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.55, 12, 8), tissueMaterial("lymph"))
  calyx.position.copy(papilla.clone().lerp(base, 0.08))
  calyx.scale.set(1, 1.15, 1)
  calyx.userData = { sid: "minor-calyx", layer: 4, interior: true }
  group.add(calyx)
  parts.push({ mesh: calyx, sid: "minor-calyx", layer: 4 })
}

/**
 * Build the kidney interior fitted to `box` (the real kidney mesh's bounds).
 * Returns the group (positioned in world space) and pickable parts.
 */
export function buildKidneyInterior(box: THREE.Box3): { group: THREE.Group; parts: Part[] } {
  const group = new THREE.Group()
  const parts: Part[] = []
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  // The BodyParts3D kidney hangs roughly vertical: height = longest axis.
  const height = Math.max(size.y, size.x, size.z)
  const pelvisCenter = center.clone()
  // Papillae converge toward the pelvis; bases fan outward in the plane of
  // the coronal section (x-y when the bean stands upright).
  const up = new THREE.Vector3(0, 1, 0)
  const right = new THREE.Vector3(1, 0, 0)
  if (size.x > size.y) {
    // The mesh lies on its side — fan in the x-z plane instead.
    up.set(0, 0, 1)
    right.set(1, 0, 0)
  }
  const fanAngles = [-68, -34, 0, 34, 68]
  for (const angleDeg of fanAngles) {
    const angle = THREE.MathUtils.degToRad(angleDeg)
    const offset = right.clone().multiplyScalar(Math.sin(angle) * height * 0.24)
    const lift = up.clone().multiplyScalar(Math.cos(angle) * height * 0.3)
    const base = center.clone().add(offset).add(lift)
    const papilla = pelvisCenter.clone().add(offset.clone().multiplyScalar(0.14)).add(up.clone().multiplyScalar(Math.cos(angle) * height * 0.04))
    AddPyramid(group, parts, "renal-pyramids", base, papilla, height * 0.13)
  }
  // Two major calyces gather the upper and lower minor calyces.
  for (const sign of [-1, 1]) {
    const major = new THREE.Mesh(new THREE.SphereGeometry(height * 0.12, 12, 8), tissueMaterial("lymph"))
    major.position.copy(pelvisCenter).add(up.clone().multiplyScalar(sign * height * 0.18))
    major.scale.set(1, 1.35, 1)
    major.userData = { sid: "major-calyx", layer: 4, interior: true }
    group.add(major)
    parts.push({ mesh: major, sid: "major-calyx", layer: 4 })
  }
  // The renal pelvis: flattened funnel at the hilum.
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(height * 0.13, 14, 10), tissueMaterial("lymph"))
  pelvis.position.copy(pelvisCenter)
  pelvis.scale.set(1, 1.25, 0.8)
  pelvis.userData = { sid: "renal-pelvis", layer: 4, interior: true }
  group.add(pelvis)
  parts.push({ mesh: pelvis, sid: "renal-pelvis", layer: 4 })
  return { group, parts }
}
