/**
 * webgpuNodeShim.ts — three's WebGPU build reads the browser `self` global
 * once at module evaluation (`const GPUShaderStage = self.GPUShaderStage`).
 * The node test runner has no `self`, so this shim aliases globalThis
 * BEFORE three/webgpu evaluates; GPUShaderStage then reads undefined and
 * three's own numeric fallback (vertex 1 / fragment 2 / compute 4) applies.
 * Import this module FIRST from any spec that imports src/three/webgpu.
 */
const g = globalThis as unknown as Record<string, unknown>
if (!g.self) g.self = globalThis
