/**
 * scene-anchors.spec.ts — POS-API: the public per-mesh position accessors of
 * SceneManager — the pure anchor math (the family bbox center) and the pure
 * screen projection the classroom shared pins consume, plus the live manager
 * through the headless harness: memoized per scene epoch, cleared by
 * invalidate(), null for unknown sids, frustum/clip/visibility-aware screen
 * projections. Run:
 *   npx vitest run tests/scene-anchors.spec.ts
 */
import { describe, expect, it } from "vitest"
import * as THREE from "three"
// the harness import installs the window/document shims before anything else
import { MakeSceneManager } from "./helpers/sceneManagerHarness"
import {
  ProjectAnchorToScreen,
  WorldAnchorOfParts,
  type SceneManager as SceneManagerType,
} from "@/three/scene/SceneManager"
import { buildUrinary } from "@/three/builders/urinary"
import type { BuiltScene } from "@/three/builders/base"

/* ——— the pure anchor core (the exported headless half of worldPositionOfSid) ——— */

describe("WorldAnchorOfParts (the family bbox center)", () => {
  it("returns the world-space bbox center of the part family, transforms included", () => {
    const group = new THREE.Group()
    group.position.set(100, 0, 0)
    group.rotation.y = Math.PI / 2
    const left = new THREE.Mesh(new THREE.BoxGeometry(20, 4, 4))
    left.position.set(0, 10, 0)
    const right = new THREE.Mesh(new THREE.BoxGeometry(20, 4, 4))
    right.position.set(0, -10, 0)
    group.add(left, right)
    group.updateMatrixWorld(true)
    const anchor = WorldAnchorOfParts([{ mesh: left, sid: "a", layer: 1 }, { mesh: right, sid: "a", layer: 1 }])
    expect(anchor).toBeInstanceOf(THREE.Vector3)
    // the two boxes span y -12..12 → center at group origin (x 100, y 0, z 0)
    expect(anchor!.x).toBeCloseTo(100, 5)
    expect(anchor!.y).toBeCloseTo(0, 5)
    expect(anchor!.z).toBeCloseTo(0, 5)
  })

  it("answers null for empty or missing part families", () => {
    expect(WorldAnchorOfParts([])).toBeNull()
    expect(WorldAnchorOfParts(undefined)).toBeNull()
  })
})

/* ——— the pure projection core (the exported headless half of screenProjectionOfSid) ——— */

describe("ProjectAnchorToScreen (CSS-pixel projection, the frustum half)", () => {
  // a camera 10 units back from the origin with a 90° fov and a 4:3 viewport
  const width = 800
  const height = 600
  function makeCamera(): THREE.PerspectiveCamera {
    const camera = new THREE.PerspectiveCamera(90, width / height, 1, 100)
    camera.position.set(0, 0, 10)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld(true)
    return camera
  }

  it("maps the look-at point to the viewport center, visible", () => {
    const shot = ProjectAnchorToScreen(new THREE.Vector3(0, 0, 0), makeCamera(), width, height)
    expect(shot.x).toBeCloseTo(400, 5)
    expect(shot.y).toBeCloseTo(300, 5)
    expect(shot.visible).toBe(true)
  })

  it("flips the y axis — a point near the top of the frustum lands near the top of the viewport", () => {
    // y 9 at distance 10 with a 90° fov → NDC y 0.9 → 30 px from the top edge
    const shot = ProjectAnchorToScreen(new THREE.Vector3(0, 9, 0), makeCamera(), width, height)
    expect(shot.x).toBeCloseTo(400, 5)
    expect(shot.y).toBeCloseTo(30, 5)
    expect(shot.visible).toBe(true)
  })

  it("reports visible=false past the far plane and behind the camera", () => {
    const camera = makeCamera()
    // 105 units out vs the far plane at 100 → clipped
    const far = ProjectAnchorToScreen(new THREE.Vector3(0, 0, -95), camera, width, height)
    expect(far.visible).toBe(false)
    // behind the eye — the pin pool's behind-camera convention
    const behind = ProjectAnchorToScreen(new THREE.Vector3(0, 0, 25), camera, width, height)
    expect(behind.visible).toBe(false)
  })

  it("reads visibility from the frustum half only — an off-viewport point stays visible", () => {
    // NDC y 1.1 projects ABOVE the viewport, but its depth is inside -1..1 —
    // the documented z-only visibility contract (decluttering is the caller's)
    const shot = ProjectAnchorToScreen(new THREE.Vector3(0, 11, 0), makeCamera(), width, height)
    expect(shot.x).toBeCloseTo(400, 5)
    expect(shot.y).toBeCloseTo(-30, 5)
    expect(shot.visible).toBe(true)
  })
})

/* ——— the live manager (the headless harness: real anchors, real memoization) ——— */

describe("SceneManager worldPositionOfSid / screenProjectionOfSid", () => {
  function setup(): { mgr: SceneManagerType; built: BuiltScene; host: ReturnType<typeof MakeSceneManager>["host"] } {
    const { mgr, host } = MakeSceneManager()
    const built = buildUrinary()
    mgr.setScene(built)
    return { mgr, built, host }
  }

  it("returns the live part family's bbox center as a THREE.Vector3", () => {
    const { mgr, built } = setup()
    const anchor = mgr.worldPositionOfSid("kidney")
    expect(anchor).toBeInstanceOf(THREE.Vector3)
    expect(Number.isFinite(anchor!.x)).toBe(true)
    expect(Number.isFinite(anchor!.y)).toBe(true)
    expect(Number.isFinite(anchor!.z)).toBe(true)
    // the independently-computed family bbox center must agree exactly
    const expected = new THREE.Box3().setFromObject(built.parts.find((p) => p.sid === "kidney")!.mesh)
    expect(anchor!.x).toBeCloseTo(expected.getCenter(new THREE.Vector3()).x, 5)
    expect(anchor!.y).toBeCloseTo(expected.getCenter(new THREE.Vector3()).y, 5)
    expect(anchor!.z).toBeCloseTo(expected.getCenter(new THREE.Vector3()).z, 5)
    mgr.dispose()
  })

  it("answers null for a sid the scene does not carry", () => {
    const { mgr } = setup()
    expect(mgr.worldPositionOfSid("no-such-structure")).toBeNull()
    expect(mgr.screenProjectionOfSid("no-such-structure")).toBeNull()
    mgr.dispose()
  })

  it("memoizes per scene epoch — a moved part keeps answering the cached anchor until invalidate()", () => {
    const { mgr, built } = setup()
    const before = mgr.worldPositionOfSid("kidney")!
    const kidney = built.parts.find((p) => p.sid === "kidney")!
    kidney.mesh.position.y += 900
    // the cache still describes the pre-move scene state
    const cached = mgr.worldPositionOfSid("kidney")!
    expect(cached.y).toBeCloseTo(before.y, 5)
    // invalidate() drops the memo — the next read recomputes
    mgr.invalidate()
    const fresh = mgr.worldPositionOfSid("kidney")!
    expect(fresh.y).toBeCloseTo(before.y + 900, 3)
    mgr.dispose()
  })

  it("hands out private clones — mutating a returned anchor never poisons the cache", () => {
    const { mgr } = setup()
    const first = mgr.worldPositionOfSid("urinary-bladder")!
    const sanity = first.clone()
    first.set(1e6, 1e6, 1e6)
    const second = mgr.worldPositionOfSid("urinary-bladder")!
    expect(second.x).toBeCloseTo(sanity.x, 5)
    expect(second.y).toBeCloseTo(sanity.y, 5)
    expect(second.z).toBeCloseTo(sanity.z, 5)
    mgr.dispose()
  })

  it("projects a known part inside the host rect and reports it visible", () => {
    const { mgr, host } = setup()
    const shot = mgr.screenProjectionOfSid("kidney")!
    expect(shot).not.toBeNull()
    expect(shot.visible).toBe(true)
    expect(shot.x).toBeGreaterThanOrEqual(0)
    expect(shot.x).toBeLessThanOrEqual(host.clientWidth)
    expect(shot.y).toBeGreaterThanOrEqual(0)
    expect(shot.y).toBeLessThanOrEqual(host.clientHeight)
    mgr.dispose()
  })

  it("reports visible=false while the cross-section plane cut the structure away", () => {
    const { mgr } = setup()
    // the axial plane sweeps from the crown down: the kidneys sit above the
    // bladder, so a mid-body fraction cuts them and leaves the bladder whole
    expect(mgr.screenProjectionOfSid("kidney")!.visible).toBe(true)
    mgr.setClip(0.72)
    expect(mgr.screenProjectionOfSid("kidney")!.visible).toBe(false)
    expect(mgr.screenProjectionOfSid("urinary-bladder")!.visible).toBe(true)
    // fraction 1 restores the uncut body
    mgr.setClip(1)
    expect(mgr.screenProjectionOfSid("kidney")!.visible).toBe(true)
    mgr.dispose()
  })

  it("reports visible=false when the anchor sits behind the camera", () => {
    const { mgr } = setup()
    const anchor = mgr.worldPositionOfSid("kidney")!
    // park the camera on the far -z side of the body, looking AWAY from it
    mgr.restoreView({
      position: new THREE.Vector3(anchor.x, anchor.y, anchor.z - 900),
      target: new THREE.Vector3(anchor.x, anchor.y, anchor.z - 2000),
    })
    const shot = mgr.screenProjectionOfSid("kidney")!
    expect(shot.visible).toBe(false)
    mgr.dispose()
  })

  it("re-anchors on a scene swap — a fresh scene bumps the epoch and recomputes", () => {
    const { mgr } = setup()
    const first = mgr.worldPositionOfSid("kidney")!
    const rebuilt = buildUrinary()
    mgr.setScene(rebuilt)
    const second = mgr.worldPositionOfSid("kidney")!
    expect(second.y).toBeCloseTo(first.y, 5)
    // a moved incoming part yields its own fresh anchor, never the old cache
    const moved = buildUrinary()
    moved.parts.find((p) => p.sid === "kidney")!.mesh.position.y += 250
    mgr.setScene(moved)
    const third = mgr.worldPositionOfSid("kidney")!
    expect(third.y).toBeCloseTo(first.y + 250, 3)
    mgr.dispose()
  })
})
