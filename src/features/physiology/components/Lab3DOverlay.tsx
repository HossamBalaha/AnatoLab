import { useEffect, useRef } from "react"
import { loadAnatomyOnly } from "@/content/loader"
import { LoadingKeys, useLoadingStore } from "@/stores/LoadingStore"
import { overlayForTopic, reduceMotionActive, type LabOverlay } from "@/physiology-engine/bodyOverlays"
import type { SceneManager } from "@/three/scene/SceneManager"
import type { Structure } from "@/types/content"

/**
 * Lab3DOverlay — the per-topic 3D lab overlay host. Resolves the topic
 * against the bodyOverlays registry, attaches the built overlay's object3d
 * through the SceneManager (the SAME extra-group channel the particle flows
 * ride), then drives update(dt, t) from its own frame clock and forwards
 * every slider move through applyValues().
 *
 * Two rebuild triggers: the manager identity (topic navigation / stage
 * remount, surfaced by SimPage's mgrVersion) and the procedural → real-mesh
 * upgrade — the loading store's model3d:<system> entry flips to "loaded"
 * the moment the GLB takes the stage, and the overlay rebuilds in the
 * real-mesh body frame. The verdict is latched per system so a later
 * entry-prune of the loading board can never misreport the live mesh.
 */
export function Lab3DOverlay({
  mgr,
  mgrVersion,
  topic,
  values,
  system,
}: {
  mgr: SceneManager | null
  /** bumped when the SceneManager attaches — forces a rebuild */
  mgrVersion?: number
  topic: string
  values: Record<string, number>
  system: string
}) {
  // the real-mesh verdict per system, latched once seen
  const realLatch = useRef<Record<string, boolean>>({})
  const loadedPhase = useLoadingStore(
    (s) => s.entries[LoadingKeys.model3d(system)]?.phase,
  )
  if (loadedPhase === "loaded") realLatch.current[system] = true
  const realSpace = realLatch.current[system] === true

  // the resolved structures of the scene's own system (cached by the
  // content loader; empty until the bundle lands — overlays treat an empty
  // list as "unknown", never as "absent")
  const structuresRef = useRef<Structure[]>([])
  useEffect(() => {
    let alive = true
    structuresRef.current = []
    loadAnatomyOnly(system)
      .then((f) => {
        if (alive && f) structuresRef.current = f.structures
      })
      .catch(() => {
        /* offline content — the overlays degrade to the diorama pattern */
      })
    return () => {
      alive = false
    }
  }, [system])

  const overlayRef = useRef<LabOverlay | null>(null)
  const rafRef = useRef(0)
  const lastRef = useRef(performance.now())
  const settleRef = useRef(0)
  // the live values at build time (slider moves flow through applyValues
  // afterwards — the build effect must NOT re-run on every slider tick)
  const valuesAtBuild = useRef(values)
  valuesAtBuild.current = values

  useEffect(() => {
    if (!mgr) return
    const spec = overlayForTopic(topic)
    if (!spec) return
    const overlay = spec.build({
      mgr,
      topic,
      values: valuesAtBuild.current,
      getStructures: () => structuresRef.current,
      realSpace,
    })
    if (!overlay) return
    overlayRef.current = overlay
    mgr.attach(overlay.object3d)
    // ——— the overlay's own frame clock (the same driver pattern the
    // particle flows' FlowClock uses) — under reduced motion the clock
    // settles at ~2 fps so jump-cut state changes still land cheaply
    const reduced = reduceMotionActive()
    const tick = () => {
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastRef.current) / 1000)
      lastRef.current = now
      if (!reduced || now - settleRef.current >= 450) {
        if (reduced) settleRef.current = now
        overlay.update(dt, now / 1000)
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(rafRef.current)
      overlay.object3d.parent?.remove(overlay.object3d)
      overlay.dispose()
      if (overlayRef.current === overlay) overlayRef.current = null
    }
     
  }, [mgr, mgrVersion, topic, realSpace])

  // forward every slider move to the live overlay
  useEffect(() => {
    overlayRef.current?.applyValues(values)
  }, [values])

  return null
}
