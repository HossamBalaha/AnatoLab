/**
 * webgpu-post-gating.spec.ts — AO-PARITY's headless half: the WebGPU post-
 * processing gating table (WebgpuPostEnabled — the exact mirror of the WebGL
 * composer table in SceneManager.setRenderQuality: post from ultra upward
 * always, at high everywhere except Firefox, never below) plus the platform
 * probe degrading honestly to false in node (no navigator.gpu, no throw).
 * Run:
 *   npx vitest run tests/webgpu-post-gating.spec.ts
 */
import { describe, expect, it, vi } from "vitest"
// three's WebGPU build reads the browser `self` (GPUShaderStage) and
// `navigator` (userAgent) globals at evaluation — the shim must land before
// src/three/webgpu (and its three/webgpu import) loads
import "./helpers/webgpuNodeShim"
import {
  ProbeWebgpu,
  WebgpuPostEnabled,
  WebgpuSupported,
} from "@/three/webgpu"

/* ——— the gating table (mirror of the WebGL postOn logic) ——— */

describe("WebgpuPostEnabled", () => {
  const postTiers = ["ultra", "extreme", "cinematic", "hyper"]
  const noPostTiers = ["medium", "low"]

  it("always runs the AO post from ultra upward, whatever the browser", () => {
    for (const tier of postTiers) {
      expect(WebgpuPostEnabled(tier, false)).toBe(true)
      expect(WebgpuPostEnabled(tier, true)).toBe(true)
    }
  })

  it("runs at the high (default) tier everywhere except Firefox", () => {
    expect(WebgpuPostEnabled("high", false)).toBe(true)
    expect(WebgpuPostEnabled("high", true)).toBe(false)
  })

  it("never runs below high — and an unknown tier never enables it", () => {
    for (const tier of noPostTiers) {
      expect(WebgpuPostEnabled(tier, false)).toBe(false)
      expect(WebgpuPostEnabled(tier, true)).toBe(false)
    }
    expect(WebgpuPostEnabled("bogus", false)).toBe(false)
  })

  it("answers every fixed quality tier for both browsers (the lockstep sweep)", () => {
    // the WebGL table in SceneManager.setRenderQuality: post on
    //   ultra/extreme/cinematic/hyper, or high when not Firefox — the pure
    // helper must reproduce that table tier by tier, browser by browser
    const table: Record<string, [boolean, boolean]> = {
      low: [false, false],
      medium: [false, false],
      high: [true, false],
      ultra: [true, true],
      extreme: [true, true],
      cinematic: [true, true],
      hyper: [true, true],
    }
    for (const [tier, [notFirefox, firefox]] of Object.entries(table)) {
      expect(WebgpuPostEnabled(tier, false)).toBe(notFirefox)
      expect(WebgpuPostEnabled(tier, true)).toBe(firefox)
    }
  })

  it("is pure — no platform access: the same tier answers identically twice", () => {
    expect(WebgpuPostEnabled("high", false)).toBe(WebgpuPostEnabled("high", false))
    expect(WebgpuPostEnabled("high", true)).toBe(WebgpuPostEnabled("high", true))
  })
})

/* ——— the platform probe in node (no navigator.gpu) ——— */

describe("ProbeWebgpu / WebgpuSupported (the node fallback)", () => {
  it("resolves unsupported without throwing when no WebGPU adapter exists", async () => {
    const verdict = await ProbeWebgpu()
    expect(verdict.supported).toBe(false)
  })

  it("caches the probe — every caller shares the first promise", async () => {
    const first = ProbeWebgpu()
    const second = ProbeWebgpu()
    expect(second).toBe(first)
    await first
    expect((await ProbeWebgpu()).supported).toBe(false)
  })

  it("answers the synchronous verdict as false in node and never throws", async () => {
    expect(WebgpuSupported()).toBe(false)
    await ProbeWebgpu()
    // after the probe settles, the synchronous verdict stays the honest false
    expect(WebgpuSupported()).toBe(false)
  })
})

/* ——— the node shim itself (the CI Node 20 contract) ——— */

describe("webgpuNodeShim (the CI Node 20 parity)", () => {
  it("lands the globals three/webgpu reads at evaluation, so the suite runs on a Node without them", async () => {
    // CI pins Node 20, which ships no `navigator` global (Node 21 added
    // it): three r170's webgpu build evaluates `navigator.userAgent` at
    // module scope (the WGSL pow()/diagnostic polyfill gates), so the
    // import dies with ReferenceError before a single test can run — and
    // a Node >= 21 dev host never sees it. Simulate the missing global
    // here and hold the shim to its contract, so the gap fails a local
    // run on any Node instead of hiding until CI (three.webgpu.js is
    // native ESM: its first evaluation under the stub is exactly what the
    // CI Node 20 runner does through the static import at the top).
    const desc = Object.getOwnPropertyDescriptor(globalThis, "navigator")
    if (desc && desc.configurable === false) {
      // a host that pins a non-deletable navigator cannot simulate Node 20;
      // the CI runner exercises the shim natively, and every host with a
      // deletable navigator (all Node versions to date) takes the path below
      return
    }
    if (desc) Reflect.deleteProperty(globalThis, "navigator")
    try {
      vi.resetModules()
      await import("./helpers/webgpuNodeShim")
      const fresh = await import("@/three/webgpu")
      const stub = globalThis.navigator as unknown as { userAgent?: string; gpu?: unknown }
      expect(typeof stub).toBe("object")
      expect(typeof stub.userAgent).toBe("string")
      // the stub must stay gpu-less: the probe keeps its honest node verdict
      expect(stub.gpu).toBeUndefined()
      expect(fresh.WebgpuSupported()).toBe(false)
      expect((await fresh.ProbeWebgpu()).supported).toBe(false)
    } finally {
      // put the host's real navigator back (a no-op on Node 20)
      if (desc) Object.defineProperty(globalThis, "navigator", desc)
    }
  })
})
