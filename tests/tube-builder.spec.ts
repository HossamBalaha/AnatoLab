/**
 * tube-builder.spec.ts — the toolkit's parametric tube: the documented NaN
 * guard of the radius profile (a single-entry array reads as a constant
 * radius, an empty array as radius zero) and the degenerate curve shapes that
 * once produced NaN position buffers — the single-radius coil, the length-1
 * radius array, zero-length consecutive duplicate points, collinear control
 * points and the closed loop.
 *
 * profileAt itself is module-private; its contract is exercised through
 * tube(), its only caller. tube() DOES compute vertex normals
 * (geo.computeVertexNormals), so the normal buffers are asserted too.
 * Run: npx vitest run tests/tube-builder.spec.ts
 */
import { describe, expect, it } from "vitest"
import * as THREE from "three"
import { tube } from "@/three/toolkit"

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** The default sampling: (tubular + 1) rings × radial sides + 2 cap centers. */
const DEFAULT_RADIAL = 10
const DEFAULT_TUBULAR = 64
const DEFAULT_VERTICES = (DEFAULT_TUBULAR + 1) * DEFAULT_RADIAL + 2

/** Assert the mesh's position AND computed-normal buffers are fully finite. */
function expectFiniteTubeMesh(mesh: THREE.Mesh, label: string): number {
  const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute
  expect(pos, `${label}: position attribute`).toBeDefined()
  const posArr = pos.array as Float32Array
  for (let i = 0; i < posArr.length; i++) {
    expect(Number.isFinite(posArr[i]), `${label}: non-finite position at ${i}`).toBe(true)
  }
  expect(pos.count, `${label}: vertex count`).toBeGreaterThan(0)
  // tube() computes its normals (computeVertexNormals) — they must be finite too
  const nor = mesh.geometry.getAttribute("normal") as THREE.BufferAttribute
  expect(nor, `${label}: normal attribute`).toBeDefined()
  const norArr = nor.array as Float32Array
  for (let i = 0; i < norArr.length; i++) {
    expect(Number.isFinite(norArr[i]), `${label}: non-finite normal at ${i}`).toBe(true)
  }
  expect(nor.count).toBe(pos.count)
  return pos.count
}

/** Every vertex's distance from a straight Y-axis spine. */
function offAxisDistances(mesh: THREE.Mesh): number[] {
  const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute
  const arr = pos.array as Float32Array
  const out: number[] = []
  for (let i = 0; i < pos.count; i++) {
    out.push(Math.hypot(arr[i * 3]!, arr[i * 3 + 2]!))
  }
  return out
}

describe("toolkit.tube — the radius-profile NaN guard", () => {
  it("a length-1 radius array reads as the CONSTANT radius (the old i = -1 floor read radii[-1] into NaN)", () => {
    const spine = [V(0, 0, 0), V(0, 10, 0), V(0, 20, 0), V(0, 30, 0)]
    const mesh = tube(spine, [2.5], "artery")
    const vertices = expectFiniteTubeMesh(mesh, "radii [2.5]")
    expect(vertices).toBe(DEFAULT_VERTICES)
    // every ring vertex sits exactly at the authored radius from the spine
    const distances = offAxisDistances(mesh)
    let atRadius = 0
    for (const d of distances) {
      expect(d).toBeLessThanOrEqual(2.5 + 1e-4)
      if (d > 2.5 - 1e-4) atRadius += 1
    }
    expect(atRadius).toBe(DEFAULT_VERTICES - 2)
  })

  it("a bare number and its one-element array build the identical mesh", () => {
    const spine = [V(0, 0, 0), V(3, 10, 0), V(6, 20, 2)]
    const byNumber = tube(spine, 4, "vein")
    const byArray = tube(spine, [4], "vein")
    const a = byNumber.geometry.getAttribute("position").array as Float32Array
    const b = byArray.geometry.getAttribute("position").array as Float32Array
    expect(a.length).toBe(b.length)
    for (let i = 0; i < a.length; i++) {
      expect(a[i]).toBe(b[i])
    }
  })

  it("an empty radius array degenerates to radius zero — never NaN (radii[0] ?? 0)", () => {
    const spine = [V(0, 0, 0), V(0, 10, 0), V(0, 20, 0), V(0, 30, 0)]
    const mesh = tube(spine, [], "artery")
    const vertices = expectFiniteTubeMesh(mesh, "radii []")
    expect(vertices).toBe(DEFAULT_VERTICES)
    // every vertex collapses onto the spine itself: zero radius, no NaN
    for (const d of offAxisDistances(mesh)) {
      expect(d).toBeLessThanOrEqual(1e-6)
    }
  })
})

describe("toolkit.tube — the degenerate curve shapes", () => {
  it("(a) a single-radius coil of 44 close CatmullRom points stays fully finite (the small-intestine case)", () => {
    const coil: THREE.Vector3[] = []
    for (let i = 0; i < 44; i++) {
      const t = (i / 43) * Math.PI * 4
      coil.push(V(Math.cos(t) * 30, (i / 43) * 200, Math.sin(t) * 30))
    }
    const mesh = tube(coil, 5, "organ", {})
    const vertices = expectFiniteTubeMesh(mesh, "coil")
    expect(vertices).toBe(DEFAULT_VERTICES)
  })

  it("(c) zero-length consecutive duplicate points stay fully finite", () => {
    const pts = [V(0, 0, 0), V(5, 10, 0), V(5, 10, 0), V(9, 20, 0), V(12, 30, 0)]
    const mesh = tube(pts, 3, "vein")
    const vertices = expectFiniteTubeMesh(mesh, "duplicate points")
    expect(vertices).toBe(DEFAULT_VERTICES)
  })

  it("(d) collinear control points stay fully finite (the degenerate frame falls back, never NaN)", () => {
    const pts = [V(0, 0, 0), V(0, 10, 0), V(0, 20, 0), V(0, 30, 0)]
    const mesh = tube(pts, 2, "nerve")
    const vertices = expectFiniteTubeMesh(mesh, "collinear")
    expect(vertices).toBe(DEFAULT_VERTICES)
  })

  it("(e) a closed loop drops both end caps and stays fully finite", () => {
    const loop: THREE.Vector3[] = []
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * Math.PI * 2
      loop.push(V(Math.cos(t) * 20, Math.sin(t) * 20, 0))
    }
    const open = expectFiniteTubeMesh(tube(loop, 3, "artery"), "open")
    const closed = expectFiniteTubeMesh(tube(loop, 3, "artery", { closed: true }), "closed")
    // a closed curve needs no cap fans: exactly the two center vertices fewer
    expect(closed).toBe(open - 2)
  })

  it("honours custom tubular/radial resolutions with the documented vertex counts", () => {
    const pts = [V(0, 0, 0), V(2, 8, 1), V(4, 16, 0), V(6, 24, -1)]
    const open = tube(pts, 1.5, "tendon", { tubular: 8, radial: 6 })
    expect(expectFiniteTubeMesh(open, "custom open")).toBe((8 + 1) * 6 + 2)
    const closed = tube(pts, 1.5, "tendon", { tubular: 8, radial: 6, closed: true })
    expect(expectFiniteTubeMesh(closed, "custom closed")).toBe((8 + 1) * 6)
  })

  it("returns an indexed, materialized mesh (capped ends are triangle fans, not holes)", () => {
    const mesh = tube([V(0, 0, 0), V(0, 5, 2), V(0, 10, 0)], 1, "artery")
    expect(mesh.geometry.index).not.toBeNull()
    expect(mesh.geometry.index!.count).toBeGreaterThan(0)
    expect(mesh.material).toBeDefined()
  })
})
