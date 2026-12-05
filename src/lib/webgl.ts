/**
 * One-time WebGL capability probe.
 *
 * AnatoLab treats the 3D viewport as an enhancement, never a requirement:
 * when the browser or GPU driver cannot provide a WebGL context (old
 * drivers, blocked GPUs, Remote Desktop sessions…), every page degrades to
 * the 2D diagrams plus all non-3D study features instead of crashing.
 */
let cached: boolean | null = null

export function webglSupported(): boolean {
  if (cached === null) {
    try {
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      cached = Boolean(gl)
      // release the probe context — browsers cap the number of live WebGL
      // contexts per page and this throwaway canvas must not hold one
      // forever (3D-03)
      if (gl) {
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      }
    } catch {
      cached = false
    }
  }
  return cached
}
