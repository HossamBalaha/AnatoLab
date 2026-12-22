/**
 * webgpuNodeShim.ts — three's WebGPU build reads browser globals once at
 * module evaluation: `self` (`const GPUShaderStage = self.GPUShaderStage`)
 * and `navigator.userAgent` (the WGSL pow()/diagnostic polyfill gates at
 * the file's tail). node ships no `self` global at all and no `navigator`
 * below 21 — CI pins Node 20 — so this shim defines them BEFORE
 * three/webgpu evaluates: GPUShaderStage then reads undefined and three's
 * own numeric fallback (vertex 1 / fragment 2 / compute 4) applies, and
 * the stub navigator carries `userAgent` but no `gpu`, so the capability
 * probe keeps answering the honest unsupported verdict. Import this module
 * FIRST from any spec that imports src/three/webgpu.
 */
const g = globalThis as unknown as Record<string, unknown>
if (!g.self) g.self = globalThis
// the Node 20 CI runner died at three.webgpu.js module scope with
// `ReferenceError: navigator is not defined` before any test could run —
// Node 21+ hosts ship the global and masked the gap locally
if (!g.navigator) {
  g.navigator = { userAgent: `Node.js/${process.version}` }
}
