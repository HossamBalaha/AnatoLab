/**
 * webgpuGtao.ts — the three r170 GTAONode, vendored with one import fix.
 *
 * WHY VENDORED: three r170 ships its TSL display addons (GTAONode among
 * them) importing `PostProcessingUtils` from bare "three" — but the core
 * build the "three" specifier resolves to (three.module.js under Vite) does
 * NOT export that WebGPU-only helper, so the stock addon file throws
 * "does not provide an export named 'PostProcessingUtils'" at import time
 * (verified in this sandbox through vitest's Vite resolution). The fix is
 * exactly one line: the class import set moves to "three/webgpu", the same
 * build "three/tsl" resolves to — no dual instance, no behavior change.
 *
 * This is a faithful TypeScript transcription of
 * node_modules/three/examples/jsm/tsl/display/GTAONode.js (three.js r170,
 * MIT © three.js authors) down to the magic-square noise generator; only
 * the import specifiers and type annotations differ. It is dynamically
 * imported (from src/three/webgpu.ts) behind the WebGPU backend, so the
 * heavy three/webgpu chunk still never rides a page without the opt-in
 * renderer, exactly like the rest of the backend module.
 *
 * Headless verification is honest: the node's construction signature and
 * the PostProcessing composition were wired against the r170 source read in
 * this sandbox; live GTAO pixel output needs a real WebGPU device and was
 * not exercised here.
 */
import { DataTexture, RenderTarget, RepeatWrapping, Vector2, Vector3, PostProcessingUtils, type Camera, type NodeFrame, type Renderer } from "three/webgpu"
import {
  getNormalFromDepth,
  getScreenPosition,
  getViewPosition,
  QuadMesh,
  TempNode,
  nodeObject,
  Fn,
  float,
  NodeUpdateType,
  uv,
  uniform,
  Loop,
  vec2,
  vec3,
  vec4,
  int,
  dot,
  max,
  pow,
  abs,
  If,
  textureSize,
  sin,
  cos,
  PI,
  texture,
  passTexture,
  mat3,
  add,
  normalize,
  mul,
  cross,
  div,
  mix,
  sqrt,
  sub,
  acos,
  clamp,
  NodeMaterial,
  type Matrix4,
  type Node,
  type NodeRepresentation,
  type ShaderNodeObject,
  type TextureNode,
  type UniformNode,
} from "three/tsl"

const _quadMesh = /*@__PURE__*/ new QuadMesh()
const _size = /*@__PURE__*/ new Vector2()

let _rendererState: ReturnType<typeof PostProcessingUtils.resetRendererState> | undefined

/** The runtime renderer surface updateBefore touches — the generated d.ts of
 *  r170 types setClearColor as (Color) while the runtime accepts a hex number
 *  (it routes through Color.set), and the quad-render + render-target calls
 *  are shared with the stock addon's exact spelling. */
type LooseRenderer = Renderer & {
  setClearColor: (color: number, alpha: number) => void
}

/**
 * GTAONode — ground-truth ambient occlusion (TSL). Renders the occlusion of
 * the scene's depth+normal buffers into its own render target and exposes it
 * as a texture node; the composite pass subtracts it from the scene color.
 */
class GTAONode extends TempNode {
  depthNode: ShaderNodeObject<TextureNode>
  normalNode: ShaderNodeObject<TextureNode> | null

  radius: ShaderNodeObject<UniformNode<number>>
  resolution: ShaderNodeObject<UniformNode<Vector2>>
  thickness: ShaderNodeObject<UniformNode<number>>
  distanceExponent: ShaderNodeObject<UniformNode<number>>
  distanceFallOff: ShaderNodeObject<UniformNode<number>>
  scale: ShaderNodeObject<UniformNode<number>>
  noiseNode: ShaderNodeObject<TextureNode>

  cameraProjectionMatrix: ShaderNodeObject<UniformNode<Matrix4>>
  cameraProjectionMatrixInverse: ShaderNodeObject<UniformNode<Matrix4>>

  SAMPLES: ShaderNodeObject<UniformNode<number>>

  private _aoRenderTarget: RenderTarget
  private _material: NodeMaterial | null
  private _textureNode: ShaderNodeObject<TextureNode>

  constructor(depthNode: NodeRepresentation, normalNode: NodeRepresentation | null, camera: Camera) {
    super(null)

    this.depthNode = nodeObject(depthNode) as unknown as ShaderNodeObject<TextureNode>
    this.normalNode = normalNode != null ? (nodeObject(normalNode) as unknown as ShaderNodeObject<TextureNode>) : null

    this.radius = uniform(0.25)
    this.resolution = uniform(new Vector2())
    this.thickness = uniform(1)
    this.distanceExponent = uniform(1)
    this.distanceFallOff = uniform(1)
    this.scale = uniform(1)
    this.noiseNode = texture(generateMagicSquareNoise()) as unknown as ShaderNodeObject<TextureNode>

    this.cameraProjectionMatrix = uniform(camera.projectionMatrix)
    this.cameraProjectionMatrixInverse = uniform(camera.projectionMatrixInverse)

    this.SAMPLES = uniform(16)

    this._aoRenderTarget = new RenderTarget(1, 1, { depthBuffer: false })
    this._aoRenderTarget.texture.name = "GTAONode.AO"

    this._material = null
    // passTexture's generated d.ts narrows the node side to PassNode; the
    // stock addon hands the GTAONode itself (it owns the render target)
    this._textureNode = (passTexture as unknown as (node: unknown, texture: unknown) => ShaderNodeObject<TextureNode>)(this, this._aoRenderTarget.texture)

    this.updateBeforeType = NodeUpdateType.FRAME
  }

  getTextureNode(): ShaderNodeObject<TextureNode> {
    return this._textureNode
  }

  setSize(width: number, height: number): void {
    this.resolution.value.set(width, height)
    this._aoRenderTarget.setSize(width, height)
  }

  updateBefore(frame: NodeFrame): void {
    const { renderer } = frame
    // the frame always carries its renderer in practice; the null-typed slot
    // is a defensive d.ts union the stock addon ignores
    if (renderer == null) return
    const looseRenderer = renderer as unknown as LooseRenderer

    _rendererState = PostProcessingUtils.resetRendererState(renderer, _rendererState)
    const size = renderer.getDrawingBufferSize(_size)
    this.setSize(size.width, size.height)

    _quadMesh.material = this._material as NodeMaterial

    // clear

    looseRenderer.setClearColor(0xffffff, 1)

    // ao

    renderer.setRenderTarget(this._aoRenderTarget)
    _quadMesh.render(renderer)

    // restore

    PostProcessingUtils.restoreRendererState(renderer, _rendererState)
  }

  setup(builder: Parameters<TempNode["setup"]>[0]): unknown {
    const uvNode = uv()

    const sampleDepth = (uv: NodeRepresentation) => this.depthNode.uv(uv).x
    const sampleNoise = (uv: NodeRepresentation) => this.noiseNode.uv(uv)
    const sampleNormal = (uv: NodeRepresentation) =>
      this.normalNode !== null ? this.normalNode.uv(uv).rgb.normalize() : getNormalFromDepth(uv, this.depthNode.value as unknown as NodeRepresentation, this.cameraProjectionMatrixInverse)

    const ao = Fn(() => {
      const depth = sampleDepth(uvNode).toVar()

      depth.greaterThanEqual(1.0).discard()

      const viewPosition = getViewPosition(uvNode, depth, this.cameraProjectionMatrixInverse).toVar()
      const viewNormal = sampleNormal(uvNode).toVar()

      const radiusToUse = this.radius

      const noiseResolution = textureSize(this.noiseNode, 0)
      let noiseUv = vec2(uvNode.x, uvNode.y.oneMinus())
      noiseUv = noiseUv.mul(this.resolution.div(noiseResolution))
      const noiseTexel = sampleNoise(noiseUv)
      const randomVec = noiseTexel.xyz.mul(2.0).sub(1.0)
      const tangent = vec3(randomVec.xy, 0.0).normalize()
      const bitangent = vec3(tangent.y.mul(-1.0), tangent.x, 0.0)
      const kernelMatrix = mat3(tangent, bitangent, vec3(0.0, 0.0, 1.0))

      const DIRECTIONS = this.SAMPLES.lessThan(30).select(3, 5).toVar()
      const STEPS = add(this.SAMPLES, DIRECTIONS.sub(1)).div(DIRECTIONS).toVar()

      const ao = float(0).toVar()

      Loop({ start: int(0), end: DIRECTIONS, type: "int", condition: "<" }, ({ i }: { i: ShaderNodeObject<Node> }) => {
        const angle = float(i).div(float(DIRECTIONS)).mul(PI).toVar()
        const sampleDir = vec4(cos(angle), sin(angle), 0.0, add(0.5, mul(0.5, noiseTexel.w)))
        sampleDir.xyz = normalize(kernelMatrix.mul(sampleDir.xyz))

        const viewDir = normalize(viewPosition.xyz.negate()).toVar()
        const sliceBitangent = normalize(cross(sampleDir.xyz, viewDir)).toVar()
        const sliceTangent = cross(sliceBitangent, viewDir)
        const normalInSlice = normalize(viewNormal.sub(sliceBitangent.mul(dot(viewNormal, sliceBitangent))))

        const tangentToNormalInSlice = cross(normalInSlice, sliceBitangent).toVar()
        const cosHorizons = vec2(dot(viewDir, tangentToNormalInSlice), dot(viewDir, tangentToNormalInSlice.negate())).toVar()

        Loop({ end: STEPS, type: "int", name: "j", condition: "<" }, ({ j }: { j: ShaderNodeObject<Node> }) => {
          const sampleViewOffset = sampleDir.xyz
            .mul(radiusToUse)
            .mul(sampleDir.w)
            .mul(pow(div(float(j).add(1.0), float(STEPS)), this.distanceExponent))

          // x

          const sampleScreenPositionX = getScreenPosition(viewPosition.add(sampleViewOffset), this.cameraProjectionMatrix).toVar()
          const sampleDepthX = sampleDepth(sampleScreenPositionX).toVar()
          const sampleSceneViewPositionX = getViewPosition(sampleScreenPositionX, sampleDepthX, this.cameraProjectionMatrixInverse).toVar()
          const viewDeltaX = sampleSceneViewPositionX.sub(viewPosition).toVar()

          If(abs(viewDeltaX.z).lessThan(this.thickness), () => {
            const sampleCosHorizon = dot(viewDir, normalize(viewDeltaX))
            cosHorizons.x.addAssign(max(0, mul(sampleCosHorizon.sub(cosHorizons.x), mix(1.0, float(2.0).div(float(j).add(2)), this.distanceFallOff))))
          })

          // y

          const sampleScreenPositionY = getScreenPosition(viewPosition.sub(sampleViewOffset), this.cameraProjectionMatrix).toVar()
          const sampleDepthY = sampleDepth(sampleScreenPositionY).toVar()
          const sampleSceneViewPositionY = getViewPosition(sampleScreenPositionY, sampleDepthY, this.cameraProjectionMatrixInverse).toVar()
          const viewDeltaY = sampleSceneViewPositionY.sub(viewPosition).toVar()

          If(abs(viewDeltaY.z).lessThan(this.thickness), () => {
            const sampleCosHorizon = dot(viewDir, normalize(viewDeltaY))
            cosHorizons.y.addAssign(max(0, mul(sampleCosHorizon.sub(cosHorizons.y), mix(1.0, float(2.0).div(float(j).add(2)), this.distanceFallOff))))
          })
        })

        const sinHorizons = sqrt(sub(1.0, cosHorizons.mul(cosHorizons))).toVar()
        const nx = dot(normalInSlice, sliceTangent)
        const ny = dot(normalInSlice, viewDir)
        const nxb = mul(0.5, acos(cosHorizons.y).sub(acos(cosHorizons.x)).add(sinHorizons.x.mul(cosHorizons.x).sub(sinHorizons.y.mul(cosHorizons.y))))
        const nyb = mul(0.5, sub(2.0, cosHorizons.x.mul(cosHorizons.x)).sub(cosHorizons.y.mul(cosHorizons.y)))
        const occlusion = nx.mul(nxb).add(ny.mul(nyb))
        ao.addAssign(occlusion)
      })

      ao.assign(clamp(ao.div(DIRECTIONS), 0, 1))
      ao.assign(pow(ao, this.scale))

      return vec4(vec3(ao), 1.0)
    })

    const material = this._material || (this._material = new NodeMaterial())
    // NodeBuilder.getSharedContext exists at runtime (r170) but the generated
    // d.ts omits it — the stock addon's exact call, read through a loose shape
    material.fragmentNode = ao().context(
      (builder as unknown as { getSharedContext: () => { [key: string]: unknown } }).getSharedContext(),
    ) as typeof material.fragmentNode
    material.name = "GTAO"
    material.needsUpdate = true

    return this._textureNode
  }

  dispose(): void {
    this._aoRenderTarget.dispose()
  }
}

export default GTAONode

function generateMagicSquareNoise(size = 5): DataTexture {
  const noiseSize = Math.floor(size) % 2 === 0 ? Math.floor(size) + 1 : Math.floor(size)
  const magicSquare = generateMagicSquare(noiseSize)
  const noiseSquareSize = magicSquare.length
  const data = new Uint8Array(noiseSquareSize * 4)

  for (let inx = 0; inx < noiseSquareSize; inx += 1) {
    const iAng = magicSquare[inx] as number
    const angle = (2 * Math.PI * iAng) / noiseSquareSize
    const randomVec = new Vector3(Math.cos(angle), Math.sin(angle), 0).normalize()
    data[inx * 4] = (randomVec.x * 0.5 + 0.5) * 255
    data[inx * 4 + 1] = (randomVec.y * 0.5 + 0.5) * 255
    data[inx * 4 + 2] = 127
    data[inx * 4 + 3] = 255
  }

  const noiseTexture = new DataTexture(data, noiseSize, noiseSize)
  noiseTexture.wrapS = RepeatWrapping
  noiseTexture.wrapT = RepeatWrapping
  noiseTexture.needsUpdate = true

  return noiseTexture
}

function generateMagicSquare(size: number): number[] {
  const noiseSize = Math.floor(size) % 2 === 0 ? Math.floor(size) + 1 : Math.floor(size)
  const noiseSquareSize = noiseSize * noiseSize
  const magicSquare: number[] = Array(noiseSquareSize).fill(0)
  let i = Math.floor(noiseSize / 2)
  let j = noiseSize - 1

  for (let num = 1; num <= noiseSquareSize; ) {
    if (i === -1 && j === noiseSize) {
      j = noiseSize - 2
      i = 0
    } else {
      if (j === noiseSize) {
        j = 0
      }

      if (i < 0) {
        i = noiseSize - 1
      }
    }

    if (magicSquare[i * noiseSize + j] !== 0) {
      j -= 2
      i += 1
      continue
    } else {
      magicSquare[i * noiseSize + j] = num
      num += 1
    }

    j += 1
    i -= 1
  }

  return magicSquare
}

/** The TSL-facing helper mirroring the stock addon's `ao` export — one call
 *  builds the node over the scene pass's depth + normal texture nodes. */
export const ao = (depthNode: NodeRepresentation, normalNode: NodeRepresentation | null, camera: Camera): ShaderNodeObject<GTAONode> =>
  nodeObject(new GTAONode(depthNode, normalNode, camera)) as unknown as ShaderNodeObject<GTAONode>
