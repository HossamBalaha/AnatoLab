import * as THREE from "three"
import { PMREMGenerator, PostProcessing, WebGPURenderer, mrt, normalView, pass } from "three/webgpu"
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js"

/**
 * The WebGPU backend (A11Y/3D): the capability probe, the renderer factory
 * SceneManager accepts, the PMREM environment-map pipeline that the
 * WebGL path always had — scene.environment from a RoomEnvironment — built
 * here with three/webgpu's own PMREMGenerator (the pipeline the WebGL
 * SceneManager skips on this backend; the WebGL-only PMREMGenerator from
 * the core cannot run on a WebGPU device context), and the GTAO
 * post-processing pipeline (AO-PARITY) that restores the ambient-occlusion
 * half of the WebGL composer on this backend.
 *
 * This module is the ONLY importer of `three/webgpu` and its vendored GTAONode
 * companion is always loaded behind a dynamic import (Viewer3D / SceneManager),
 * so the ~1 MB WebGPU bundle never enters a page unless the opt-in renderer is
 * actually in use. Live GPU execution cannot be exercised in a headless
 * sandbox — the probe reports honestly and every failure falls back to WebGL.
 */

/** The renderer union SceneManager's factory hook accepts. */
export type SceneRenderer = THREE.WebGLRenderer | WebGPURenderer
export type RendererFactory = (host: HTMLElement) => SceneRenderer

/** The cached async probe verdict: undefined = not yet resolved. */
let probeState: { supported: boolean; vendor?: string } | null = null
let probePromise: Promise<{ supported: boolean; vendor?: string }> | null = null
/** set when a WebGPU renderer actually failed to initialize — every later
 *  viewer then mounts on WebGL without retrying a dead device. */
let failedHard = false

/**
 * ProbeWebgpu — the async capability probe: navigator.gpu.requestAdapter().
 * Cached: the first caller's result (including the vendor string from the
 * adapter's info) answers every later caller.
 */
export function ProbeWebgpu(): Promise<{ supported: boolean; vendor?: string }> {
  probePromise ??= new Promise((resolve) => {
    const gpu = typeof navigator !== "undefined" ? (navigator as Navigator & { gpu?: GPU }).gpu : undefined
    if (!gpu) {
      probeState = { supported: false }
      resolve(probeState)
      return
    }
    gpu
      .requestAdapter()
      .then((adapter) => {
        const info = (adapter as (GPUAdapter & { info?: { vendor?: string } }) | null)?.info
        probeState = { supported: adapter != null, vendor: info?.vendor }
        resolve(probeState)
      })
      .catch(() => {
        probeState = { supported: false }
        resolve(probeState)
      })
  })
  return probePromise
}

/**
 * WebgpuSupported — the synchronous verdict for code that must decide
 * before an await lands: true when the async probe already confirmed an
 * adapter, or optimistically when navigator.gpu exists and the probe is
 * still in flight (construction stays cheap; init failures are handled by
 * the renderer itself below). Always false after a hard init failure.
 */
export function WebgpuSupported(): boolean {
  if (failedHard) return false
  if (probeState) return probeState.supported
  // kick the verification probe (its answer supersedes this one later) but
  // answer NOW from the platform presence check
  void ProbeWebgpu()
  return typeof navigator !== "undefined" && "gpu" in navigator
}

/**
 * CreateWebgpuRenderer — construct the WebGPU renderer (r170 constructs
 * synchronously and initializes its device lazily) and kick `init()`:
 * the SceneManager render path tolerates the in-flight init (three's
 * render() awaits it internally), and a failed init marks the module
 * failed-hard + tells the app — every viewer then falls back to WebGL.
 */
export function CreateWebgpuRenderer(_host: HTMLElement): WebGPURenderer {
  const renderer = new WebGPURenderer({ antialias: true })
  void renderer
    .init()
    .then(() => {
      probeState = { supported: true, vendor: probeState?.vendor }
    })
    .catch((err: unknown) => {
      failedHard = true
      probeState = { supported: false }
      console.info("[anatolab] WebGPU renderer init failed — falling back to WebGL:", err)
      // the live viewer remounts itself on WebGL (the same fresh-context
      // recovery the context-loss path uses)
      window.dispatchEvent(new CustomEvent("al-webgpu-fallback"))
    })
  return renderer
}

/**
 * ApplyWebgpuEnvironment — the PMREM room-environment pipeline for the
 * WebGPU backend (the environment-map work the WebGL SceneManager performs
 * itself): a small studio room rendered through three/webgpu's
 * PMREMGenerator becomes scene.environment, so organs keep their believable
 * soft reflections on the WebGPU path too.
 */
export async function ApplyWebgpuEnvironment(renderer: WebGPURenderer, scene: THREE.Scene): Promise<void> {
  // the generator renders through the device — wait for the lazy init
  if (!renderer._initialized) {
    try {
      await renderer.init()
    } catch {
      return
    }
  }
  let pmrem: PMREMGenerator | null = null
  try {
    pmrem = new PMREMGenerator(renderer)
    // the same studio room and sigma the WebGL environment uses
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04)
    scene.environment = env.texture
  } catch (err) {
    // no environment is fatal-safe: the analytic lights carry the scene
    console.warn("[anatolab] WebGPU environment lighting unavailable:", err)
  } finally {
    pmrem?.dispose()
  }
}

/**
 * CreateRendererFactory — the factory handed to SceneManager when the
 * WebGPU preference is on: the WebGPU renderer when supported, a plain
 * WebGL renderer otherwise (mirroring SceneManager's top context tier so
 * the fallback stays the familiar WebGL behavior).
 */
export function CreateRendererFactory(): RendererFactory {
  return (host: HTMLElement): SceneRenderer => {
    if (WebgpuSupported()) {
      try {
        return CreateWebgpuRenderer(host)
      } catch (err) {
        console.info("[anatolab] WebGPU renderer unavailable — using WebGL:", err)
      }
    }
    return new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  }
}

/**
 * WebgpuPostEnabled — the WebGPU AO-post gating table (AO-PARITY). Mirrors
 * the WebGL composer table in SceneManager.setRenderQuality exactly: post
 * from ultra upward, and at high everywhere EXCEPT Firefox (its WebGPU
 * pipeline carries the same per-frame cost concern the MSAA composer path
 * does). Pure so the headless gating test can assert the table without a
 * GPU — keep it in lockstep with the WebGL half when a tier changes.
 */
export function WebgpuPostEnabled(tier: string, isFirefox: boolean): boolean {
  if (tier === "ultra" || tier === "extreme" || tier === "cinematic" || tier === "hyper") return true
  if (tier === "high") return !isFirefox
  return false
}

/**
 * CreateWebgpuPostAO — the WebGPU-native ambient-occlusion pipeline
 * (AO-PARITY, the Known-Issue 16 resolution): three/webgpu's PostProcessing
 * with the GTAO TSL node subtracted from the scene pass's color, MRT-wired
 * for view normals exactly the way the r170 addon's own signature demands
 * (a depth texture node + a normal texture node + the live camera). The
 * vendored GTAONode (src/three/webgpuGtao.ts) loads here dynamically — the
 * AO shader code never enters a WebGL-only or sub-tier session. Body-scale
 * tuning: the addon's defaults target meter-scale demo scenes; the atlas
 * body spans ~1750 units, so the radius/thickness ride in the same world
 * units the WebGL SSAOPass's kernelRadius=10 does.
 */
export async function CreateWebgpuPostAO(
  renderer: WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
): Promise<PostProcessing> {
  const { ao } = await import("./webgpuGtao")
  const scenePass = pass(scene, camera)
  scenePass.setMRT(mrt({ normal: normalView }))
  const texturePassNode = scenePass.getTextureNode()
  const normalPassNode = scenePass.getTextureNode("normal")
  const depthPassNode = scenePass.getTextureNode("depth")
  const gtaoNode = ao(depthPassNode, normalPassNode, camera)
  // the body-scale AO tuning — the stock defaults are meter-scene values and
  // would read as zero occlusion at ~1750-unit atlas scale
  gtaoNode.radius.value = 12
  gtaoNode.thickness.value = 90
  const compositionNode = texturePassNode.add(gtaoNode.getTextureNode().mul(-1.0))
  const postProcessing = new PostProcessing(renderer)
  // raw color node + the default outputColorTransform: PostProcessing itself
  // applies the renderer's tone mapping + output color space at the final
  // quad — the same contract the WebGL composer's OutputPass carries.
  postProcessing.outputNode = compositionNode
  postProcessing.needsUpdate = true
  return postProcessing
}
