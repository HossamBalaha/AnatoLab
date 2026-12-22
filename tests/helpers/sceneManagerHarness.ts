/**
 * sceneManagerHarness.ts — the headless SceneManager rig.
 *
 * A real SceneManager constructor eagerly builds a WebGL context, a
 * CSS2DRenderer label layer, OrbitControls, a MutationObserver host watch
 * and a requestAnimationFrame loop — none of which exist in the node test
 * runner. This harness installs the MINIMAL shims those constructor paths
 * touch (a fake document/window, a no-op MutationObserver, a never-firing
 * rAF) and hands the manager a fake host plus a renderer STUB through the
 * rendererFactory hook, so the scene-graph behavior under test (anchors,
 * projections, collision reports, demographics, pathology staging) runs the
 * REAL manager code with no GPU and no DOM. Never import a real renderer.
 */
import * as THREE from "three"
import { SceneManager } from "@/three/scene/SceneManager"

/** One inert DOM-ish element — only the surface three.js and the manager touch. */
export class FakeElement {
  tagName: string
  style: Record<string, string | number> = {}
  className = ""
  textContent = ""
  tabIndex = 0
  parentNode: FakeElement | null = null
  children: FakeElement[] = []
  /** CSS2DObject removal probes element.ownerDocument.defaultView.Element — a
   * stub class keeps the probe false (never a real-DOM instanceof) so the
   * removal listener degrades to a plain element.remove() call. */
  ownerDocument = { defaultView: { Element: class Stub {} } }

  constructor(tag: string) {
    this.tagName = tag
  }

  classList = {
    add: (..._cls: string[]) => {},
    remove: (..._cls: string[]) => {},
    contains: (_cls: string) => false,
  }

  appendChild(child: FakeElement) {
    this.children.push(child)
    child.parentNode = this
    return child
  }

  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter((c) => c !== this)
      this.parentNode = null
    }
  }

  addEventListener(_type: string, _fn: unknown, _opts?: unknown) {}
  removeEventListener(_type: string, _fn?: unknown, _opts?: unknown) {}
  /** OrbitControls pulls the keydown document off the canvas root node. */
  getRootNode() {
    return (globalThis as unknown as { document: unknown }).document
  }
  setAttribute(_key: string, _value: unknown) {}
  getBoundingClientRect() {
    return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }
  }
  contains(_other: unknown) {
    return false
  }
}

/** A canvas whose 2D context answers every call the eye-model painters make. */
function fakeCanvasElement(): FakeElement & { width: number; height: number; getContext: () => unknown } {
  const el = new FakeElement("canvas") as FakeElement & { width: number; height: number; getContext: () => unknown }
  el.width = 512
  el.height = 512
  const gradient = { addColorStop() {} }
  el.getContext = () => ({
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {},
    quadraticCurveTo() {}, bezierCurveTo() {}, rect() {}, clip() {}, translate() {},
    rotate() {}, scale() {}, save() {}, restore() {}, stroke() {}, fill() {}, fillRect() {},
    strokeRect() {}, clearRect() {}, drawImage() {}, setLineDash() {}, isPointInPath: () => false,
    getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    putImageData() {}, measureText: () => ({ width: 8 }),
    createPattern: () => ({}), fillStyle: "", strokeStyle: "", lineWidth: 1,
    globalAlpha: 1, globalCompositeOperation: "source-over", shadowBlur: 0, shadowColor: "",
    filter: "none", canvas: el,
  })
  return el
}

const g = globalThis as unknown as Record<string, unknown>

/** The renderer stub handed through the factory hook — exactly the surface the
 * manager touches during construction, scene setup and the stubbed render. */
export interface FakeRenderer {
  domElement: FakeElement
  debug: { checkShaderErrors: boolean }
  localClippingEnabled: boolean
  shadowMap: { enabled: boolean; type: number }
  toneMapping: number
  toneMappingExposure: number
  setPixelRatio(_ratio: number): void
  setSize(_w: number, _h: number): void
  render(_scene: THREE.Scene, _camera: THREE.Camera): void
  dispose(): void
  setAnimationLoop(_cb: unknown): void
  xr: { enabled: boolean }
}

/** The fake host element the manager measures and mounts into. */
export interface FakeHost extends FakeElement {
  clientWidth: number
  clientHeight: number
}

/** Install the shims once (idempotent — every spec imports this module first). */
function installShims() {
  if (g.__alHeadlessShims) return
  g.__alHeadlessShims = true
  g.window = {
    devicePixelRatio: 1,
    clearTimeout: () => {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  }
  g.document = {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvasElement() : new FakeElement(tag)),
    documentElement: new FakeElement("html"),
    addEventListener() {},
    removeEventListener() {},
    elementFromPoint: () => null,
  }
  g.MutationObserver = class {
    observe() {}
    disconnect() {}
  }
  // the render loop never fires — every manager assertion is synchronous
  g.requestAnimationFrame = () => 0
  g.cancelAnimationFrame = () => {}
  g.getComputedStyle = () => ({ pointerEvents: "auto" })
  g.innerWidth = 1024
  g.innerHeight = 768
}

installShims()

/** A fresh manager over a fresh fake host + renderer stub, with instant focus
 * flights (setFocusFlight(false)) so every reframe snaps deterministically. */
export function MakeSceneManager(): { mgr: SceneManager; host: FakeHost; renderer: FakeRenderer } {
  const host = new FakeElement("div") as FakeHost
  host.clientWidth = 800
  host.clientHeight = 600
  const renderer: FakeRenderer = {
    domElement: new FakeElement("canvas"),
    debug: { checkShaderErrors: true },
    localClippingEnabled: false,
    shadowMap: { enabled: false, type: 0 },
    toneMapping: 0,
    toneMappingExposure: 1,
    setPixelRatio() {},
    setSize() {},
    render() {},
    dispose() {},
    setAnimationLoop() {},
    xr: { enabled: false },
  }
  const mgr = new SceneManager(
    host as unknown as HTMLElement,
    {},
    () => renderer as unknown as THREE.WebGLRenderer,
  )
  mgr.setFocusFlight(false)
  return { mgr, host, renderer }
}
