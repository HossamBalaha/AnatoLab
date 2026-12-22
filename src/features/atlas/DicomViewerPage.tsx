import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  ArrowLeft, ArrowRight, Boxes, Contrast, Crosshair, Download, FileArchive, FileWarning, FlaskConical, FlipVertical2, Layers, MapPin, Minus, Pause, Play,
  Plus, RotateCcw, Upload,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Tip } from '@/components/ui/tooltip'
import { SkeletonCard } from '@/components/common/skeleton/SkeletonLoader'
import { sliceRange, DicomError, type DicomSlice } from '@/lib/dicom'
import { ParseDicomAsync, CancelAllDicomParses } from '@/lib/dicomWorkerClient'
import { BuildBidsExport, type DicomSampleInfo } from '@/lib/bidsExport'
import { downloadBinaryFile } from '@/lib/apkgExport'
import {
  buildMprVolume, datasetKeyOf, dominantAxis, pinMatchesSlice, sampleCoronalRow, sampleSagittalCol,
  serializePins, type DicomPin,
} from '@/lib/dicom-mpr'
import {
  formatPercent, fractionOfIndex, fractionOfLevel, indexOfFraction, levelOfFraction, structuresNearLevel, type LevelSpan,
} from '@/lib/dicomCorrelation'
import { loadAnatomyOnly } from '@/content/loader'
import { buildSystem } from '@/three/registry'
import { assignClipPlane } from '@/three/materials'
import { pascalLabel } from '@/lib/utils'
import { toast } from 'sonner'
import { asset, cn } from '@/lib/utils'

/**
 * DicomViewerPage — the DICOM slice viewer (DICOM-01 + Task 7): drop a
 * stack of .dcm slices and read them like a radiology workstation — a
 * canvas rendering with real window/level controls (the CT presets
 * included), slice-to-slice stepping, a frame scrubber with ~10fps cine
 * for multi-frame files, a "Stack + MPR" mode building coronal and
 * sagittal reformats with synced crosshairs from the slice stack, and
 * click-to-place numbered annotation pins with a JSON export. The parser
 * (lib/dicom.ts) handles the classic uncompressed encodings, RLE Lossless
 * and JPEG Baseline/Extended — and says so plainly when a transfer syntax
 * has no browser codec.
 *
 * Everything stays on this device: the files are read with FileReader and
 * rendered to canvases; pins live in an in-memory Map and never touch
 * other features' storage.
 */

/** The CT window presets — (label center, width). */
const CT_PRESETS: { id: string; wc: number; ww: number }[] = [
  { id: 'soft', wc: 40, ww: 400 },
  { id: 'lung', wc: -600, ww: 1500 },
  { id: 'bone', wc: 300, ww: 1500 },
  { id: 'brain', wc: 40, ww: 80 },
]

/** One loaded file and every frame it parsed into. */
interface LoadedFile {
  name: string
  slices: DicomSlice[]
}

/** A pin awaiting its optional note, positioned over the axial canvas. */
interface PendingPin extends Omit<DicomPin, 'id' | 'note' | 'createdAt'> {
  studyDescription: string
  /** the note input's position, in percent of the canvas box */
  leftPct: number
  topPct: number
}

/** A pin paired with its dataset-wide number for drawing and listing. */
interface LabeledPin {
  pin: DicomPin
  n: number
}

/** Map rescaled pixel values into a greyscale ImageData under the window. */
function mapToBytes(pixels: Float32Array, img: ImageData, wc: number, ww: number, invert: boolean) {
  const lo = wc - ww / 2
  const scale = 255 / Math.max(1, ww)
  for (let i = 0; i < pixels.length; i++) {
    let v = (pixels[i]! - lo) * scale
    v = v < 0 ? 0 : v > 255 ? 255 : v
    if (invert) v = 255 - v
    const o = i * 4
    img.data[o] = v
    img.data[o + 1] = v
    img.data[o + 2] = v
    img.data[o + 3] = 255
  }
}

/** Draw the MPR crosshair lines through (x, y) in pixel coordinates. */
function drawCrosshair(ctx: CanvasRenderingContext2D, w: number, h: number, x: number, y: number) {
  ctx.save()
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.9)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x + 0.5, 0)
  ctx.lineTo(x + 0.5, h)
  ctx.moveTo(0, y + 0.5)
  ctx.lineTo(w, y + 0.5)
  ctx.stroke()
  ctx.restore()
}

/** Draw the slice's numbered pins over the rendered axial image. */
function drawPins(ctx: CanvasRenderingContext2D, pins: LabeledPin[]) {
  if (pins.length === 0) return
  const r = Math.max(7, Math.round(Math.min(ctx.canvas.width, ctx.canvas.height) / 50))
  for (const { pin, n } of pins) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(pin.col, pin.row, r, 0, Math.PI * 2)
    ctx.fillStyle = '#f59e0b'
    ctx.strokeStyle = '#0b0e13'
    ctx.lineWidth = 2
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#0b0e13'
    ctx.font = `bold ${Math.round(r * 1.1)}px ui-monospace, monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(n), pin.col, pin.row + 0.5)
    ctx.restore()
  }
}

/** Round a click coordinate into a clamped image index. */
const clampInt = (v: number, size: number) => Math.max(0, Math.min(size - 1, Math.round(v)))

/** The private correlate stage (rebuilt per mount) — BlockFacePage's own
 *  pattern: a dedicated renderer/scene/camera pair this page never shares
 *  with the atlas canvas (Viewer3D is not imported here). */
interface CorrelateStage {
  renderer: THREE.WebGLRenderer
  controls: OrbitControls
  camera: THREE.PerspectiveCamera
  clipPlane: THREE.Plane
  /** every built part's measured y-extent — the level scan's geography */
  spans: LevelSpan[]
  lo: number
  hi: number
  raf: number
  ro: ResizeObserver | null
}

/**
 * CorrelateStage — CORRELATE-01's second panel: the procedural atlas thorax
 * (cardiovascular + respiratory builds) clipped at the SAME fraction as the
 * DICOM stack, following BlockFacePage's private-stage pattern instead of
 * the shared Viewer3D. The clip setup replicates the atlas cross-section's
 * minimal contract (renderer.localClippingEnabled + one Plane through
 * assignClipPlane — the same call the live SceneManager makes); the y-band
 * level scan re-implements the sliceContents idea locally against the
 * built parts' measured boxes, and the honest scope note stays on screen:
 * the procedural model is not patient-specific.
 */
function CorrelateStage({
  fraction,
  sliceReadout,
  onFraction,
}: {
  /** the shared 0..1 level — 0 is the stack's first end, 1 its last */
  fraction: number
  /** the parent's own slice readout ("3/10") — both fractions ride it */
  sliceReadout: string
  onFraction: (fraction: number) => void
}) {
  const { t } = useTranslation()
  const hostRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<CorrelateStage | null>(null)
  const [building, setBuilding] = useState(true)
  const [names, setNames] = useState<Record<string, string>>({})
  const [levelPct, setLevelPct] = useState(0)
  const [modelPct, setModelPct] = useState(0)
  const [nearest, setNearest] = useState<string[]>([])

  // build the procedural thorax once — cardiovascular + respiratory on one
  // stage; the shared tissue materials pick the clip plane up at birth
  useEffect(() => {
    const host = hostRef.current
    if (host == null) return
    const w = host.clientWidth || 480
    const h = host.clientHeight || 420
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(w, h)
    renderer.localClippingEnabled = true
    renderer.domElement.className = "rounded-2xl"
    renderer.domElement.setAttribute("role", "img")
    renderer.domElement.setAttribute("aria-label", t("correlate.stageA11y"))
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x0e1512)
    const camera = new THREE.PerspectiveCamera(42, w / h, 1, 2000)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    scene.add(new THREE.AmbientLight(0xffffff, 1.1))
    const key = new THREE.DirectionalLight(0xffffff, 0.7)
    key.position.set(120, 320, 260)
    scene.add(key)

    // the procedural thorax — the registry builds both systems fresh; every
    // part's world box becomes one level-scan span
    const built = [buildSystem("cardiovascular"), buildSystem("respiratory")]
    const box = new THREE.Box3()
    const spans: LevelSpan[] = []
    const partBox = new THREE.Box3()
    for (const b of built) {
      scene.add(b.group)
      for (const p of b.parts) {
        partBox.makeEmpty()
        partBox.expandByObject(p.mesh)
        if (partBox.isEmpty()) continue
        box.union(partBox)
        spans.push({ sid: p.sid, lo: partBox.min.y, hi: partBox.max.y })
      }
    }
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    const dist = Math.max(size.y * 0.95, size.x * 1.7)
    camera.position.set(center.x + size.x * 0.15, center.y, center.z + dist)
    camera.near = 1
    camera.far = dist * 4
    camera.updateProjectionMatrix()
    controls.target.copy(center)

    // the clip plane — normal (0, -1, 0) keeps everything at or below the
    // constant, so the constant IS the cross-section's own level
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), box.max.y)
    assignClipPlane(clipPlane)

    const stage: CorrelateStage = { renderer, controls, camera, clipPlane, spans, lo: box.min.y, hi: box.max.y, raf: 0, ro: null }
    stageRef.current = stage

    const tick = () => {
      if (!document.hidden) {
        stage.controls.update()
        renderer.render(scene, camera)
      }
      stage.raf = requestAnimationFrame(tick)
    }
    stage.raf = requestAnimationFrame(tick)

    const ro = new ResizeObserver(() => {
      const nw = host.clientWidth || w
      const nh = host.clientHeight || h
      renderer.setSize(nw, nh)
      camera.aspect = nw / nh
      camera.updateProjectionMatrix()
    })
    ro.observe(host)
    stage.ro = ro

    setBuilding(false)

    return () => {
      cancelAnimationFrame(stage.raf)
      ro.disconnect()
      controls.dispose()
      // geometries are per-build; materials are the SHARED tissue cache and
      // must survive for every other viewer
      for (const b of built) b.group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      // park the plane where it clips nothing — the shared materials keep
      // referencing it until the next SceneManager re-assigns its own
      clipPlane.constant = 1e9
      renderer.dispose()
      host.removeChild(renderer.domElement)
      stageRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // structure names for the level readout — the loader's shared anatomy
  // cache for the two built systems, with the humanized sid as fallback
  useEffect(() => {
    let alive = true
    Promise.all([loadAnatomyOnly("cardiovascular"), loadAnatomyOnly("respiratory")].map((p) => p.catch(() => null))).then(
      (files) => {
        if (!alive) return
        const map: Record<string, string> = {}
        for (const file of files) {
          if (!file) continue
          for (const s of file.structures) map[s.id] = s.name.en
        }
        setNames(map)
      },
    )
    return () => {
      alive = false
    }
  }, [])

  // the shared level — the clip plane, the readout and the scan ride it
  useEffect(() => {
    const stage = stageRef.current
    const f = Math.min(1, Math.max(0, fraction))
    setLevelPct(Math.round(f * 100))
    if (stage == null) return
    const level = levelOfFraction(f, stage.lo, stage.hi)
    stage.clipPlane.constant = level
    setModelPct(Math.round(fractionOfLevel(level, stage.lo, stage.hi) * 100))
    const sids = structuresNearLevel(stage.spans, level, (stage.hi - stage.lo) * 0.01, 6)
    setNearest(sids.map((sid) => names[sid] ?? pascalLabel(sid)))
     
  }, [fraction, names])

  return (
    <div className="grid min-w-0 content-start gap-2 rounded-xl border border-white/10 bg-black/40 p-2" data-testid="correlate-stage">
      <div className="relative min-h-[300px] overflow-hidden rounded-lg bg-[#0e1512] sm:min-h-[380px]">
        <div ref={hostRef} className="h-[300px] w-full sm:h-[380px]" />
        {building && (
          <div className="absolute inset-0 grid place-items-center bg-[#0e1512]/85" role="status" aria-live="polite">
            <SkeletonCard media mediaHeight={280} rows={2} />
          </div>
        )}
        {/* the floating level chip over the stage */}
        <span className="pointer-events-none absolute left-2 top-2 rounded-full border border-white/15 bg-black/60 px-2.5 py-1 font-mono text-[0.625rem] font-bold text-white/85 backdrop-blur-sm">
          {t("correlate.levelLabel")} {formatPercent(fraction)}
        </span>
      </div>
      {/* the shared level slider — moving it moves the DICOM slice too */}
      <Slider
        value={[Math.round(Math.min(1, Math.max(0, fraction)) * 1000)]}
        min={0}
        max={1000}
        step={1}
        className="[&_[data-slot=slider-range]]:bg-primary"
        onValueChange={(v) => onFraction((v[0] ?? 0) / 1000)}
        ariaLabel={t("correlate.sliderA11y")}
      />
      {/* the level readout — both fractions + the nearest structures */}
      <div className="grid gap-1 text-[0.6875rem] text-white/80">
        <p className="m-0 flex items-center justify-between gap-2">
          <span className="font-bold uppercase tracking-wider text-white/50">{t("correlate.sliceLabel")}</span>
          <span className="font-mono tabular-nums">{levelPct}% · {sliceReadout}</span>
        </p>
        <p className="m-0 flex items-center justify-between gap-2">
          <span className="font-bold uppercase tracking-wider text-white/50">{t("correlate.modelLabel")}</span>
          <span className="font-mono tabular-nums">{modelPct}%</span>
        </p>
        <p className="m-0 flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="font-bold uppercase tracking-wider text-white/50">{t("correlate.nearestLabel")}:</span>
          {nearest.length === 0 ? (
            <span className="text-white/60">{t("correlate.nearestNone")}</span>
          ) : (
            nearest.map((name) => (
              <span key={name} className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[0.625rem] font-semibold text-white/85">
                {name}
              </span>
            ))
          )}
        </p>
      </div>
    </div>
  )
}

export function DicomViewerPage() {
  const { t } = useTranslation()
  const [files, setFiles] = useState<LoadedFile[] | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [idx, setIdx] = useState(0)
  const [parsing, setParsing] = useState(false)
  // the window/level state — initialized from the file's own suggestion
  const [wc, setWc] = useState(40)
  const [ww, setWw] = useState(400)
  const [invert, setInvert] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  // the multi-frame cine: ~10fps playback of the current file's frames
  const [playing, setPlaying] = useState(false)
  // the MPR state: mode flag + the shared crosshair position (col, row)
  const [mpr, setMpr] = useState(false)
  // CORRELATE-01: the correlate mode flag + the stack-direction flip — series
  // ordering conventions differ, so the fraction's head end is user-set
  const [correlate, setCorrelate] = useState(false)
  const [inverted, setInverted] = useState(false)
  const [crossRow, setCrossRow] = useState(0)
  const [crossCol, setCrossCol] = useState(0)
  // the annotation pins: an in-memory Map per dataset + a pending note input
  const pinsRef = useRef<Map<string, DicomPin[]>>(new Map())
  const [pinsVersion, setPinsVersion] = useState(0)
  const [pendingPin, setPendingPin] = useState<PendingPin | null>(null)
  const pendingPinRef = useRef<PendingPin | null>(null)
  const pinSeq = useRef(0)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const coronalRef = useRef<HTMLCanvasElement | null>(null)
  const sagittalRef = useRef<HTMLCanvasElement | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  // the flat slice list — every frame of every file, in stack order
  const slices = useMemo<DicomSlice[]>(() => (files ?? []).flatMap((f) => f.slices), [files])
  const current = slices.length > 0 ? (slices[idx] ?? null) : null
  const range = useMemo(() => (current ? sliceRange(current) : null), [current])

  // per-file groups in the flat list — the frame scrubber's address space
  const groups = useMemo(() => {
    const out: { start: number; count: number }[] = []
    let start = 0
    for (const f of files ?? []) {
      out.push({ start, count: f.slices.length })
      start += f.slices.length
    }
    return out
  }, [files])
  const currentGroup = useMemo(
    () => groups.find((g) => idx >= g.start && idx < g.start + g.count) ?? null,
    [groups, idx],
  )
  const frameIdx = currentGroup != null ? idx - currentGroup.start : 0

  // the reformat volume — null (MPR honestly unavailable) unless the stack
  // is ≥ 2 slices of one consistent in-plane geometry
  const volume = useMemo(() => (slices.length >= 2 ? buildMprVolume(slices) : null), [slices])

  // this dataset's pins (in-memory, per patient|study|series)
  const datasetKey = current != null ? datasetKeyOf(current) : null
  const datasetPins = useMemo(
    () => (datasetKey != null ? (pinsRef.current.get(datasetKey) ?? []) : []),
    // pinsVersion is the re-render trigger — the Map itself is a ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [datasetKey, pinsVersion],
  )
  const visiblePins = useMemo<LabeledPin[]>(() => {
    if (current == null) return []
    return datasetPins
      .map((pin, i) => ({ pin, n: i + 1 }))
      .filter(({ pin }) => pinMatchesSlice(pin, current))
  }, [datasetPins, current])

  // CORRELATE-01: the shared level — the stack's own fraction, optionally
  // flipped because series ordering conventions differ (the honest invert
  // button owns which end maps to the model's head)
  const correlateFraction = inverted
    ? 1 - fractionOfIndex(idx, slices.length)
    : fractionOfIndex(idx, slices.length)
  /** the correlate slider's write-back: fraction → slice index (both ends). */
  const onCorrelateFraction = (fraction: number) => {
    setPlaying(false)
    const base = inverted ? 1 - fraction : fraction
    setIdx(indexOfFraction(base, slices.length))
  }


  /** Load + parse a file list, replacing the current stack. Parsing runs in
   *  the DICOM worker pool (DICOM-WORKER) so the UI stays interactive; a
   *  newer load cancels the previous one's pending parses and supersedes
   *  its state writes via the generation guard. */
  const loadGen = useRef(0)
  const loadFiles = useCallback(async (list: File[]) => {
    if (list.length === 0) return
    const gen = ++loadGen.current
    // a fresh stack owns the viewer — the superseded load's parses cancel
    CancelAllDicomParses()
    setParsing(true)
    setErrors([])
    setPlaying(false)
    pendingPinRef.current = null
    setPendingPin(null)
    try {
      const ok: LoadedFile[] = []
      const bad: string[] = []
      for (const file of list) {
        try {
          const buffer = await file.arrayBuffer()
          const parsed = await ParseDicomAsync(buffer)
          if (gen !== loadGen.current) return // superseded by a newer load
          ok.push({ name: file.name, slices: parsed })
        } catch (e) {
          if (gen !== loadGen.current) return // superseded — stop silently
          bad.push(`${file.name}: ${e instanceof DicomError || e instanceof Error ? e.message : 'unreadable'}`)
        }
      }
      // the stack order: ImagePositionPatient along the dominant axis when
      // every file carries it (the MPR-true order); instance order otherwise
      const positioned = ok.length > 1 && ok.every((f) => f.slices[0]?.imagePositionPatient != null)
      if (positioned) {
        const axis = dominantAxis(ok.map((f) => f.slices[0]!))
        ok.sort(
          (a, b) =>
            (a.slices[0]!.imagePositionPatient![axis]!) - (b.slices[0]!.imagePositionPatient![axis]!),
        )
      } else {
        ok.sort((a, b) => (a.slices[0]?.instanceNumber ?? 0) - (b.slices[0]?.instanceNumber ?? 0))
      }
      if (gen !== loadGen.current) return // superseded — never overwrite the newer stack
      setFiles(ok.length > 0 ? ok : null)
      setIdx(0)
      setErrors(bad)
      const total = ok.reduce((n, f) => n + f.slices.length, 0)
      if (total > 0) {
        const first = ok[0]!.slices[0]!
        const baseWc = first.wc ?? 40
        const baseWw = first.ww ?? 400
        setWc(baseWc)
        setWw(Math.max(1, baseWw))
        setInvert(false)
        setCrossRow(Math.floor(first.rows / 2))
        setCrossCol(Math.floor(first.cols / 2))
        toast.success(t('dicom.loaded', { count: total }))
      } else {
        toast.error(t('dicom.noneLoaded'))
      }
    } finally {
      // only the newest load may clear the parsing flag
      if (gen === loadGen.current) setParsing(false)
    }
  }, [t])

  /** DICOM-SAMPLES: the bundled synthetic phantom series — three explicit-VR
   *  LE chest slices generated by scripts/make-dicom-samples.py, fetched
   *  from the app's own data folder and fed through the exact same loader
   *  as user files (a real File object, so the whole downstream path —
   *  parsing, ordering, windowing, pins, MPR — runs identically). */
  const loadSamples = useCallback(async () => {
    if (parsing) return
    setParsing(true)
    try {
      const names = [1, 2, 3].map((n) => `anato-phantom-chest-${String(n).padStart(2, "0")}.dcm`)
      const files: File[] = []
      for (const name of names) {
        const res = await fetch(asset(`data/dicom-samples/${name}`))
        if (!res.ok) throw new Error(`sample fetch failed (${res.status})`)
        files.push(new File([await res.blob()], name, { type: "application/dicom" }))
      }
      setParsing(false)
      await loadFiles(files)
    } catch (e) {
      setParsing(false)
      console.error("[anatolab] DICOM sample load failed:", e)
      toast.error(t('dicom.sampleFail'))
    }
  }, [parsing, loadFiles, t])

  /** EXPORT-BIDS: the bundled phantom series re-fetched from the app's
   *  own data folder and wrapped as a BIDS-style dataset — the original
   *  .dcm payloads copied verbatim under sub-/ses-/anat/ folders with the
   *  metadata tables BIDS tools expect. Runs through the same worker-based
   *  parser as the viewer itself, so the exported metadata mirrors exactly
   *  what the screen shows. */
  const exportBids = useCallback(async () => {
    if (parsing) return
    // a file load started during the export bumps the generation — its own
    // loop then owns the parsing flag, so this one never clears it
    const gen = loadGen.current
    setParsing(true)
    try {
      const names = [1, 2, 3].map((n) => `anato-phantom-chest-${String(n).padStart(2, "0")}.dcm`)
      const samples: DicomSampleInfo[] = []
      for (const name of names) {
        const res = await fetch(asset(`data/dicom-samples/${name}`))
        if (!res.ok) throw new Error(`sample fetch failed (${res.status})`)
        const bytes = new Uint8Array(await res.arrayBuffer())
        const [slice] = await ParseDicomAsync(bytes.buffer)
        samples.push({
          fileName: name,
          bytes,
          subject: slice?.patientName || 'anatolab phantom',
          session: slice?.studyDescription || slice?.seriesDescription || '01',
          patientName: slice?.patientName,
          modality: slice?.modality,
          seriesDescription: slice?.seriesDescription,
          studyDescription: slice?.studyDescription,
          instanceNumber: slice?.instanceNumber,
        })
      }
      const { bytes, manifest } = BuildBidsExport(samples)
      const stamp = new Date().toISOString().slice(0, 10)
      downloadBinaryFile(`AnatoLab-BIDS-${stamp}.zip`, bytes, 'application/zip')
      toast.success(t('dicom.bidsDone', { count: manifest.length }))
    } catch (e) {
      console.error('[anatolab] DICOM BIDS export failed:', e)
      toast.error(t('dicom.bidsFail'))
    } finally {
      // only clear the flag when no newer file load owns it
      if (gen === loadGen.current) setParsing(false)
    }
  }, [parsing, t])

  // ——— the ~10fps frame cine: loops the current file's frames —————————
  useEffect(() => {
    if (!playing || currentGroup == null || currentGroup.count <= 1) return
    const start = currentGroup.start
    const count = currentGroup.count
    const id = setInterval(() => {
      setIdx((i) => (i >= start && i < start + count ? start + ((i - start + 1) % count) : i))
    }, 100)
    return () => clearInterval(id)
  }, [playing, currentGroup])

  /** Render the axial slice with the live window/level onto the canvas. */
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas == null || current == null) return
    const ctx = canvas.getContext('2d')
    if (ctx == null) return
    canvas.width = current.cols
    canvas.height = current.rows
    const img = ctx.createImageData(current.cols, current.rows)
    mapToBytes(current.pixels, img, wc, ww, invert)
    ctx.putImageData(img, 0, 0)
    // the MPR crosshair + this slice's annotation pins ride on top
    if (mpr) drawCrosshair(ctx, current.cols, current.rows, crossCol, crossRow)
    drawPins(ctx, visiblePins)
  }, [current, wc, ww, invert, mpr, crossRow, crossCol, visiblePins])

  /** Render the coronal + sagittal reformats, crosshair-synced to idx. */
  useEffect(() => {
    if (!mpr || volume == null || current == null) return
    const coronal = coronalRef.current
    if (coronal != null) {
      const ctx = coronal.getContext('2d')
      if (ctx != null) {
        coronal.width = volume.cols
        coronal.height = volume.depth
        const img = ctx.createImageData(volume.cols, volume.depth)
        mapToBytes(sampleCoronalRow(volume, crossRow), img, wc, ww, invert)
        ctx.putImageData(img, 0, 0)
        drawCrosshair(ctx, volume.cols, volume.depth, crossCol, Math.min(idx, volume.depth - 1))
      }
    }
    const sagittal = sagittalRef.current
    if (sagittal != null) {
      const ctx = sagittal.getContext('2d')
      if (ctx != null) {
        sagittal.width = volume.depth
        sagittal.height = volume.rows
        const img = ctx.createImageData(volume.depth, volume.rows)
        mapToBytes(sampleSagittalCol(volume, crossCol), img, wc, ww, invert)
        ctx.putImageData(img, 0, 0)
        drawCrosshair(ctx, volume.depth, volume.rows, Math.min(idx, volume.depth - 1), crossRow)
      }
    }
  }, [mpr, volume, current, crossRow, crossCol, idx, wc, ww, invert])

  /** Keyboard: ← / → step slices. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if (e.key === 'ArrowLeft' && slices.length > 0) setIdx((i) => Math.max(0, i - 1))
      if (e.key === 'ArrowRight' && slices.length > 0) setIdx((i) => Math.min(slices.length - 1, i + 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slices])

  /** Enter the MPR mode (or step back to the plain stack view). */
  const toggleMpr = (on: boolean) => {
    if (on && volume == null) {
      toast.error(t('dicom.mprUnavailable'))
      return
    }
    if (on) {
      // the crosshair starts centered on the current grid
      setCrossRow(Math.floor((current?.rows ?? 1) / 2))
      setCrossCol(Math.floor((current?.cols ?? 1) / 2))
    }
    setMpr(on)
  }

  /** A coronal click: sets the shared column + moves the axial index. */
  const onCoronalClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const canvas = coronalRef.current
    if (canvas == null || volume == null) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    setCrossCol(clampInt(((e.clientX - rect.left) / rect.width) * volume.cols, volume.cols))
    setIdx(clampInt(((e.clientY - rect.top) / rect.height) * volume.depth, volume.depth))
    setPlaying(false)
  }

  /** A sagittal click: sets the shared row + moves the axial index. */
  const onSagittalClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const canvas = sagittalRef.current
    if (canvas == null || volume == null) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    setIdx(clampInt(((e.clientX - rect.left) / rect.width) * volume.depth, volume.depth))
    setCrossRow(clampInt(((e.clientY - rect.top) / rect.height) * volume.rows, volume.rows))
    setPlaying(false)
  }

  /** An axial click starts a pin: snap to the image grid, then the note. */
  const onAxialClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (canvas == null || current == null) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const col = clampInt(((e.clientX - rect.left) / rect.width) * current.cols, current.cols)
    const row = clampInt(((e.clientY - rect.top) / rect.height) * current.rows, current.rows)
    const pending: PendingPin = {
      patientName: current.patientName,
      seriesDescription: current.seriesDescription,
      studyDescription: current.studyDescription,
      instanceNumber: current.instanceNumber,
      frameIndex: current.frameIndex ?? 0,
      col,
      row,
      leftPct: (col / current.cols) * 100,
      topPct: (row / current.rows) * 100,
    }
    pendingPinRef.current = pending
    setPendingPin(pending)
  }

  /** Commit the pending pin (Enter or blur) — an empty note is allowed. */
  const commitPin = (note: string) => {
    const pending = pendingPinRef.current
    pendingPinRef.current = null
    setPendingPin(null)
    if (pending == null) return
    const pin: DicomPin = {
      id: `pin-${Date.now()}-${pinSeq.current++}`,
      patientName: pending.patientName,
      seriesDescription: pending.seriesDescription,
      instanceNumber: pending.instanceNumber,
      frameIndex: pending.frameIndex,
      col: pending.col,
      row: pending.row,
      note: note.trim(),
      createdAt: new Date().toISOString(),
    }
    const key = `${pending.patientName}|${pending.studyDescription}|${pending.seriesDescription}`
    const list = pinsRef.current.get(key) ?? []
    pinsRef.current.set(key, [...list, pin])
    setPinsVersion((v) => v + 1)
    toast.success(t('dicom.pinsPlaced', { n: list.length + 1 }))
  }

  /** Discard the pending pin (Escape) — nothing is stored. */
  const discardPin = () => {
    pendingPinRef.current = null
    setPendingPin(null)
  }

  /** Export the current dataset's pins as a JSON download. */
  const exportPins = () => {
    if (datasetKey == null) return
    const list = pinsRef.current.get(datasetKey) ?? []
    if (list.length === 0) {
      toast.error(t('dicom.pinsExportNone'))
      return
    }
    try {
      const blob = new Blob([serializePins(datasetKey, list)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'anatolab-dicom-pins.json'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success(t('dicom.pinsExported', { count: list.length }))
    } catch {
      toast.error(t('dicom.pinsExportFailed'))
    }
  }

  /** The drop target contract. */
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragOver(false)
    void loadFiles([...e.dataTransfer.files])
  }
  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragOver(true)
  }

  const resetWindow = () => {
    if (current == null) return
    setWc(current.wc ?? 40)
    setWw(Math.max(1, current.ww ?? 400))
    setInvert(false)
  }

  /** The axial canvas + its floating pin-note input. */
  const axialStage = (
    <div className="relative">
      <canvas
        ref={canvasRef}
        onClick={onAxialClick}
        className={cn('w-auto max-w-full cursor-crosshair rounded-lg', mpr || correlate ? 'max-h-[52vh]' : 'max-h-[70vh]')}
        style={{ imageRendering: 'auto' }}
        aria-label={t('dicom.canvasA11y', { n: idx + 1, total: slices.length || 1 })}
      />
      {/* the inline note input after a placement click — Enter saves, Esc skips */}
      {pendingPin != null && (
        <div
          className="absolute z-20 w-48"
          style={{ left: `calc(${pendingPin.leftPct}% + 14px)`, top: `calc(${pendingPin.topPct}% - 2.75rem)` }}
        >
          <input
            autoFocus
            className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-xs text-ink shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            placeholder={t('dicom.pinsNotePlaceholder')}
            aria-label={t('dicom.pinsNoteA11y', { n: datasetPins.length + 1 })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitPin(e.currentTarget.value)
              else if (e.key === 'Escape') discardPin()
            }}
            onBlur={(e) => commitPin(e.currentTarget.value)}
          />
        </div>
      )}
    </div>
  )

  return (
    <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6" data-testid="dicom-viewer">
      {/* ——— the header — back, title, the stack/MPR mode, the load affordance ——— */}
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/atlas/body" className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5">
          <ArrowLeft className="size-3.5" aria-hidden />
          {t('dicom.backToAtlas')}
        </Link>
        <h1 className="text-2xl font-black tracking-tight">{t('dicom.title')}</h1>
        <span className="ml-auto font-mono text-xs font-bold text-ink-faint">
          {slices.length > 0 ? t('dicom.sliceOf', { n: idx + 1, total: slices.length }) : ''}
        </span>
        {/* CORRELATE-01: the correlate-3D mode toggle — the procedural atlas
            cross-section beside the stack, sliced at the shared level */}
        {current != null && (
          <Tip label={t("correlate.toggle")} hint={correlate ? t("correlate.toggleOffHint") : t("correlate.toggleOnHint")}>
            <Button
              variant={correlate ? "soft" : "outline"}
              size="sm"
              className="gap-1.5"
              aria-pressed={correlate}
              onClick={() => setCorrelate((c) => !c)}
              data-testid="correlate-toggle"
            >
              <Boxes className="size-4" aria-hidden />
              {t("correlate.toggle")}
            </Button>
          </Tip>
        )}
        {/* the stack / stack+MPR mode toggle (only when a volume is possible) */}
        {volume != null && current != null && (
          <div className="flex items-center gap-1 rounded-full border border-line bg-surface p-0.5 shadow-card">
            <Button
              variant={mpr ? 'soft' : 'ghost'}
              size="sm"
              className="h-7 gap-1.5 rounded-full px-2.5"
              aria-pressed={!mpr}
              onClick={() => toggleMpr(false)}
            >
              <Layers className="size-3.5" aria-hidden />
              {t('dicom.mprOff')}
            </Button>
            <Button
              variant={mpr ? 'soft' : 'ghost'}
              size="sm"
              className="h-7 gap-1.5 rounded-full px-2.5"
              aria-pressed={mpr}
              onClick={() => toggleMpr(true)}
            >
              <Crosshair className="size-3.5" aria-hidden />
              {t('dicom.mprOn')}
            </Button>
          </div>
        )}
        {/* DICOM-SAMPLES: the bundled synthetic phantom series — one tap and
            the workstation has a real stack to read (window/level, pins and
            MPR all run on it like on any imported scan) */}
        <Tip label={t('dicom.loadSamples')} hint={t('dicom.loadSamplesHint')}>
          <Button variant="outline" size="sm" className="gap-1.5" disabled={parsing} onClick={() => void loadSamples()}>
            <FlaskConical className="size-4" aria-hidden />
            {t('dicom.loadSamples')}
          </Button>
        </Tip>
        {/* EXPORT-BIDS — the bundled series out as a BIDS-style dataset ZIP */}
        <Tip label={t('dicom.bidsExport')} hint={t('dicom.bidsExportHint')}>
          <Button variant="outline" size="sm" className="gap-1.5" disabled={parsing} onClick={() => void exportBids()}>
            <FileArchive className="size-4" aria-hidden />
            {t('dicom.bidsExport')}
          </Button>
        </Tip>
        <Tip label={t('dicom.openFiles')} hint={t('dicom.openFilesHintV2')}>
          <Button variant="soft" size="sm" className="gap-1.5" onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" aria-hidden />
            {t('dicom.openFiles')}
          </Button>
        </Tip>
        <input
          ref={fileRef}
          type="file"
          accept=".dcm,.dicom,application/dicom"
          multiple
          className="hidden"
          aria-hidden
          tabIndex={-1}
          onChange={(e) => {
            void loadFiles([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
      </div>
      <p className="max-w-3xl pt-2 text-sm text-ink-soft">{t('dicom.blurb')}</p>

      {/* ——— the stage + console ——— */}
      <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div
          className={cn(
            'relative grid min-h-[380px] place-items-center overflow-hidden rounded-2xl border bg-[#0b0e13] p-2',
            dragOver ? 'border-primary' : 'border-line',
          )}
          onDrop={onDrop}
          onDragOver={onDragOver}
          onDragLeave={() => setDragOver(false)}
        >
          {parsing ? (
            <SkeletonCard media mediaHeight={360} rows={1} />
          ) : current != null ? (
            // ——— the stage row: the correlate panel rides beside the stack
            // when CORRELATE-01 is on, sharing the level fraction both ways —
            <div className={cn("grid w-full gap-2", correlate && "lg:grid-cols-2")}>
              {correlate && (
                <div className="grid min-w-0 content-start gap-1.5">
                  <Badge variant="outline" className="justify-self-start border-white/15 bg-black/40 text-white/80">
                    {t("correlate.honestNote")}
                  </Badge>
                  <CorrelateStage
                    fraction={correlateFraction}
                    sliceReadout={t("dicom.sliceOf", { n: idx + 1, total: slices.length })}
                    onFraction={onCorrelateFraction}
                  />
                  <Tip label={t("correlate.invertLabel")} hint={t("correlate.invertHint")}>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 self-start text-white/70 hover:bg-white/10 hover:text-white"
                      aria-pressed={inverted}
                      onClick={() => setInverted((v) => !v)}
                    >
                      <FlipVertical2 className="size-3.5" aria-hidden />
                      {t("correlate.invertLabel")}
                    </Button>
                  </Tip>
                </div>
              )}
              <div className="grid min-w-0 justify-items-center gap-1.5">
                {mpr && volume != null ? (
                  // ——— the MPR triptych: axial + coronal + sagittal ———
                  <div className="grid w-full gap-2 md:grid-cols-3">
                    <div className="grid justify-items-center gap-1.5">
                      <Badge variant="outline" className="border-white/15 bg-black/40 text-white/80">
                        {t('dicom.mprAxial')}
                      </Badge>
                      {axialStage}
                    </div>
                    <div className="grid justify-items-center gap-1.5">
                      <Badge variant="outline" className="border-white/15 bg-black/40 text-white/80">
                        {t('dicom.mprCoronal')}
                      </Badge>
                      <canvas
                        ref={coronalRef}
                        onClick={onCoronalClick}
                        className="max-h-[52vh] w-auto max-w-full cursor-crosshair rounded-lg"
                        aria-label={t('dicom.mprCoronal')}
                      />
                    </div>
                    <div className="grid justify-items-center gap-1.5">
                      <Badge variant="outline" className="border-white/15 bg-black/40 text-white/80">
                        {t('dicom.mprSagittal')}
                      </Badge>
                      <canvas
                        ref={sagittalRef}
                        onClick={onSagittalClick}
                        className="max-h-[52vh] w-auto max-w-full cursor-crosshair rounded-lg"
                        aria-label={t('dicom.mprSagittal')}
                      />
                    </div>
                    {/* the honest geometry note when no positions order the stack */}
                    {!volume.orderedByPosition && (
                      <p className="col-span-full m-0 text-center text-[0.625rem] text-white/60">
                        {t('dicom.mprNoPositions')}
                      </p>
                    )}
                  </div>
                ) : (
                  axialStage
                )}
              </div>
            </div>
          ) : (
            <div className="grid place-items-center gap-2 p-8 text-center text-ink-faint">
              <Layers className="size-10 opacity-60" aria-hidden />
              <p className="text-sm font-bold text-ink-soft">{t('dicom.dropTitle')}</p>
              <p className="max-w-sm text-xs leading-relaxed">{t('dicom.dropBody')}</p>
            </div>
          )}
          {/* the frame scrubber (multi-frame files) or the classic slice stepper */}
          {current != null && currentGroup != null && currentGroup.count > 1 ? (
            <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-3 py-1.5 backdrop-blur-sm">
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-white/80"
                aria-label={t('dicom.prevSlice')}
                disabled={frameIdx === 0}
                onClick={() => setIdx(currentGroup.start + Math.max(0, frameIdx - 1))}
              >
                <ArrowLeft className="size-4" aria-hidden />
              </Button>
              {/* the ~10fps cine toggle — the frames loop while playing */}
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-white/80"
                aria-label={playing ? t('dicom.pause') : t('dicom.play')}
                onClick={() => setPlaying((p) => !p)}
              >
                {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
              </Button>
              <Slider
                value={[frameIdx + 1]}
                min={1}
                max={currentGroup.count}
                step={1}
                className="min-w-0 flex-1 [&_[data-slot=slider-range]]:bg-primary"
                onValueChange={(n) => {
                  setPlaying(false)
                  setIdx(currentGroup.start + (n[0] ?? 1) - 1)
                }}
                aria-label={t('dicom.frameSlider')}
              />
              <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-white/80">
                {t('dicom.frameOf', { n: frameIdx + 1, total: currentGroup.count })}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-white/80"
                aria-label={t('dicom.nextSlice')}
                disabled={frameIdx >= currentGroup.count - 1}
                onClick={() =>
                  setIdx(currentGroup.start + Math.min(currentGroup.count - 1, frameIdx + 1))
                }
              >
                <ArrowRight className="size-4" aria-hidden />
              </Button>
            </div>
          ) : current != null && slices.length > 1 ? (
            <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-3 py-1.5 backdrop-blur-sm">
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-white/80"
                aria-label={t('dicom.prevSlice')}
                disabled={idx === 0}
                onClick={() => setIdx((i) => Math.max(0, i - 1))}
              >
                <ArrowLeft className="size-4" aria-hidden />
              </Button>
              <Slider
                value={[idx + 1]}
                min={1}
                max={slices.length}
                step={1}
                className="min-w-0 flex-1 [&_[data-slot=slider-range]]:bg-primary"
                onValueChange={(n) => setIdx((n[0] ?? 1) - 1)}
                aria-label={t('dicom.sliceSlider')}
              />
              <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-white/80">
                {idx + 1}/{slices.length}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-white/80"
                aria-label={t('dicom.nextSlice')}
                disabled={idx >= slices.length - 1}
                onClick={() => setIdx((i) => Math.min(slices.length - 1, i + 1))}
              >
                <ArrowRight className="size-4" aria-hidden />
              </Button>
            </div>
          ) : null}
        </div>

        {/* ——— the console: window/level + presets + metadata + pins ——— */}
        <div className="grid content-start gap-3">
          <div className="grid gap-2 rounded-2xl border border-line bg-surface p-3 shadow-card">
            <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
              <Contrast className="size-3.5 text-primary" aria-hidden />
              {t('dicom.windowTitle')}
            </p>
            {/* window center */}
            <div className="grid gap-1">
              <div className="flex items-center justify-between text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                <span>{t('dicom.wc')}</span>
                <span className="font-mono tabular-nums text-ink">{Math.round(wc)}</span>
              </div>
              <Slider
                value={[Math.round(wc)]}
                min={range ? Math.round(range.min) : -1200}
                max={range ? Math.round(range.max) : 1200}
                step={1}
                disabled={current == null}
                onValueChange={(n) => setWc(n[0] ?? wc)}
                aria-label={t('dicom.wc')}
              />
            </div>
            {/* window width */}
            <div className="grid gap-1">
              <div className="flex items-center justify-between text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                <span>{t('dicom.ww')}</span>
                <span className="font-mono tabular-nums text-ink">{Math.round(ww)}</span>
              </div>
              <Slider
                value={[Math.round(ww)]}
                min={1}
                max={Math.max(4000, range ? Math.round(range.max - range.min) : 4000)}
                step={1}
                disabled={current == null}
                onValueChange={(n) => setWw(Math.max(1, n[0] ?? ww))}
                aria-label={t('dicom.ww')}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {CT_PRESETS.map((p) => (
                <Tip key={p.id} label={t(`dicom.preset_${p.id}`)} hint={t(`dicom.preset_${p.id}Hint`)}>
                  <button
                    type="button"
                    disabled={current == null}
                    onClick={() => {
                      setWc(p.wc)
                      setWw(p.ww)
                      setInvert(false)
                    }}
                    className="btn btn-soft btn-sm"
                  >
                    {t(`dicom.preset_${p.id}`)}
                  </button>
                </Tip>
              ))}
              <Tip label={t('common.reset')} hint={t('dicom.resetHint')}>
                <button type="button" className="btn btn-soft btn-sm" disabled={current == null} onClick={resetWindow}>
                  <RotateCcw className="size-3.5" aria-hidden />
                </button>
              </Tip>
              <Tip label={invert ? t('dicom.uninvert') : t('dicom.invert')} hint={t('dicom.invertHint')}>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={current == null}
                  aria-pressed={invert}
                  onClick={() => setInvert((v) => !v)}
                >
                  <Minus className="size-3.5" aria-hidden />
                </button>
              </Tip>
              <Tip label={t('dicom.widen')} hint={t('dicom.widenHint')}>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={current == null}
                  onClick={() => setWw((w) => Math.max(1, w * 1.25))}
                >
                  <Plus className="size-3.5" aria-hidden />
                </button>
              </Tip>
            </div>
          </div>

          {/* the metadata readout */}
          {current != null && (
            <div className="grid gap-1.5 rounded-2xl border border-line bg-surface p-3 text-xs shadow-card">
              <p className="m-0 text-xs font-bold uppercase tracking-wider text-ink-faint">
                {t('dicom.metaTitle')}
              </p>
              {(
                [
                  [t('dicom.metaPatient'), current.patientName || '—'],
                  [t('dicom.metaModality'), current.modality || '—'],
                  [t('dicom.metaSeries'), current.seriesDescription || '—'],
                  [t('dicom.metaStudy'), current.studyDescription || '—'],
                  [t('dicom.metaInstance'), String(current.instanceNumber || idx + 1)],
                  [t('dicom.metaFrames'), String(current.numberOfFrames)],
                  [t('dicom.metaGeometry'), `${current.cols} × ${current.rows} · ${current.bitsAllocated} bit ${current.signed ? 'signed' : 'unsigned'}`],
                  [t('dicom.metaRescale'), `y = ${current.slope}·x + ${current.intercept}`],
                ] as [string, string][]
              ).map(([k, v]) => (
                <p key={k} className="m-0 flex items-baseline justify-between gap-3">
                  <span className="shrink-0 font-bold text-ink-faint">{k}</span>
                  <span className="min-w-0 truncate text-right text-ink-soft" title={v}>{v}</span>
                </p>
              ))}
            </div>
          )}

          {/* the annotation pins: place, note, export — all in memory */}
          {current != null && (
            <div className="grid gap-2 rounded-2xl border border-line bg-surface p-3 shadow-card">
              <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
                <MapPin className="size-3.5 text-primary" aria-hidden />
                {t('dicom.pinsTitle')}
                <Badge variant="amber" className="ml-auto tabular-nums">{datasetPins.length}</Badge>
              </p>
              <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">{t('dicom.pinsHint')}</p>
              {datasetPins.length === 0 ? (
                <p className="m-0 text-xs text-ink-soft">{t('dicom.pinsNone')}</p>
              ) : (
                <ul className="m-0 grid list-none gap-1 p-0">
                  {datasetPins.slice(0, 5).map((pin, i) => (
                    <li
                      key={pin.id}
                      className="flex items-baseline gap-2 text-[0.6875rem] leading-snug text-ink-soft"
                    >
                      <span className="shrink-0 font-mono font-bold text-primary">{i + 1}</span>
                      <span className="min-w-0 truncate" title={pin.note}>
                        {pin.note || t('dicom.pinsNoNote')}
                      </span>
                      <span className="ml-auto shrink-0 font-mono text-ink-faint">
                        #{pin.instanceNumber}·f{pin.frameIndex}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <Tip label={t('dicom.pinsExport')} hint={t('dicom.pinsExportHint')}>
                <Button
                  variant="soft"
                  size="sm"
                  className="w-full gap-1.5"
                  disabled={datasetPins.length === 0}
                  onClick={exportPins}
                >
                  <Download className="size-3.5" aria-hidden />
                  {t('dicom.pinsExport')}
                </Button>
              </Tip>
            </div>
          )}

          {/* the honest scope + privacy note */}
          <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">{t('dicom.scopeNoteV2')}</p>

          {/* per-file parse failures — readable, never silent */}
          {errors.length > 0 && (
            <div className="grid gap-1.5 rounded-2xl border border-amber/40 bg-amber-soft/40 p-3" role="alert">
              <p className="m-0 flex items-center gap-1.5 text-xs font-bold text-amber">
                <FileWarning className="size-3.5" aria-hidden />
                {t('dicom.errorsTitle', { count: errors.length })}
              </p>
              {errors.slice(0, 5).map((e) => (
                <p key={e} className="m-0 text-[0.6875rem] leading-snug text-ink-soft">{e}</p>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
