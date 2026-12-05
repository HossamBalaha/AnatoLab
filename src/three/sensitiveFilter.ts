import type { BuiltScene } from "./builders/base"
import { cloneBuiltScene } from "./loaders/bodyparts"
import { AGE_SENSITIVE_SIDS } from "@/stores/ageGate"

/**
 * sensitiveFilter — the one shared content-threshold filter for procedural
 * 3D scenes. Under a non-adult confirmed age the age-sensitive structures
 * (the reproductive system's meshes and the breast/mammary region) leave
 * the scene: their meshes unmount from the group and their pickable parts
 * drop from the registry, so no 3D view — the atlas body mode, the explorer
 * whole body, the NIH specimen — can ever render them. The SOURCE built
 * scene is never mutated; a gated CLONE carries the filtered geometry so
 * the pristine build stays reusable the moment an adult age is confirmed.
 */

/** The shared blocked-sid set, built once. */
const BLOCKED: ReadonlySet<string> = new Set(AGE_SENSITIVE_SIDS)

/**
 * Drop the age-sensitive structures from a freshly built procedural scene
 * (the body-mode hero composite and the whole-body explorer fallback must
 * mirror the age-filtered real-body merge under a non-adult confirmed
 * age, so no fallback template ever leaks the gated geometry).
 */
export function dropAgeSensitiveSids(built: BuiltScene): BuiltScene {
  const removed = built.parts.filter((p) => BLOCKED.has(p.sid))
  if (removed.length === 0) {
    return built
  }
  for (const p of removed) {
    if (p.mesh.parent != null) {
      p.mesh.parent.remove(p.mesh)
    }
  }
  built.parts = built.parts.filter((p) => !BLOCKED.has(p.sid))
  return built
}

/**
 * The age-aware scene gate: adults get the scene untouched, a minor gets a
 * CLONE whose age-sensitive meshes and pickable parts are dropped (the
 * cache itself stays pristine, so a later adult confirmation shows the full
 * scene again).
 */
export function sceneGatedByAge(
  built: BuiltScene,
  adult: boolean,
): BuiltScene {
  if (adult) {
    return built
  }
  if (!built.parts.some((p) => BLOCKED.has(p.sid))) {
    return built
  }
  const gated = cloneBuiltScene(built)
  return dropAgeSensitiveSids(gated)
}
