import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import * as THREE from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import { ArrowLeft, Layers, Microscope, Search, SquareArrowOutUpRight } from "lucide-react"
import { Slider } from "@/components/ui/slider"
import { ageAllowsSensitive, useAgeGateStore } from "@/stores/ageGate"
import { loadHistology } from "@/content/loader"
import { PlateForSlide } from "@/lib/histologyPlates"
import type { HistologySlide } from "@/components/common/HistologyViewer"
import { SYSTEMS, isSystemId, type SystemId } from "@/lib/utils"
import { cn } from "@/lib/utils"

/**
 * BlockFacePage — the block-face viewer (/atlas/blockface): a micro-CT-style
 * reconstruction bridging the 3D atlas and the microscopy stage.
 *
 * Pick a structure (search + system filter over the histology slide
 * library); its plates stack as equal-spaced textured planes in a private
 * three.js stage — the depth slider sweeps a highlight plane through the
 * block, the plates ahead of it fading away exactly like a microtome
 * shaving a block-face series. The read card carries the plate under the
 * cursor (title · stain · magnification), and the two bridges run out to
 * the macro atlas and the microanatomy quiz.
 */

/** how many plates one block stacks */
const BLOCK_MAX = 8
/** the spacing between stacked plates (world units) */
const PLATE_SPACING = 3.2

/** The per-plate placeholder hues while a texture streams (or failed). */
const PLACEHOLDER_HUES = [0x3d5a56, 0x514741, 0x44584c, 0x584b57, 0x4a5a63, 0x5d5344, 0x43585a, 0x5a4a48]

/** Humanize a sid for the picker rows. */
const humanSid = (sid: string) =>
  sid.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())

/** The private three.js stage (rebuilt per block). */
interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  planes: { mesh: THREE.Mesh; z: number }[]
  cut: THREE.Mesh
  raf: number
  ro: ResizeObserver | null
}

export function BlockFacePage() {
  const { t } = useTranslation()
  const confirmedAge = useAgeGateStore((s) => s.age)
  const adult = ageAllowsSensitive(confirmedAge)
  const [slides, setSlides] = useState<HistologySlide[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [query, setQuery] = useState("")
  const [systemFilter, setSystemFilter] = useState<SystemId | "all">("all")
  const [selectedSid, setSelectedSid] = useState<string | null>(null)
  const [depth, setDepth] = useState(1)

  // the slide library — one shared cached fetch; null until it resolves
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    setSlides(null)
    setLoadFailed(false)
    loadHistology().then((list) => {
      if (!alive) return
      if (list == null) setLoadFailed(true)
      else setSlides(list)
    })
    return () => {
      alive = false
    }
  }, [attempt])

  /** the age-gated, system-filtered pool. */
  const pool = useMemo(() => {
    const all = slides ?? []
    return all.filter(
      (s) => (adult || !s.ageSensitive) && (systemFilter === "all" || s.systems.includes(systemFilter)),
    )
  }, [slides, adult, systemFilter])

  /** the structure rows — every sid the filtered pool carries, with its
   *  plate count, matched against the search query. */
  const rows = useMemo(() => {
    const bySid = new Map<string, number>()
    for (const s of pool) {
      for (const sid of s.structures) bySid.set(sid, (bySid.get(sid) ?? 0) + 1)
    }
    const q = query.trim().toLowerCase()
    return [...bySid.entries()]
      .filter(([sid]) => q.length === 0 || sid.includes(q) || humanSid(sid).toLowerCase().includes(q))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([sid, count]) => ({ sid, count }))
  }, [pool, query])

  /** the selected structure's block — up to eight plates. */
  const stack = useMemo(() => {
    if (selectedSid == null) return []
    return pool.filter((s) => s.structures.includes(selectedSid)).slice(0, BLOCK_MAX)
  }, [pool, selectedSid])

  /** the system the block's atlas link runs into — the first plate's own
   *  first system (the same attribution the quiz deck uses). */
  const stackSystem: SystemId | null = useMemo(() => {
    if (stack.length === 0 || selectedSid == null) return null
    const own = stack[0]!.systems.find((s) => isSystemId(s))
    return own ?? null
  }, [stack, selectedSid])

  /* ——— the private three.js stage ————————————————————————————
   * A dedicated scene/renderer/camera pair (this page never shares the
   * atlas canvas): the plates stack along z, each textured from its own
   * hot-linked plate (a colored placeholder material stands in until the
   * texture lands — and stays when the remote image is gone). */
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Stage | null>(null)

  // build / rebuild the stage on a new block
  useEffect(() => {
    const host = hostRef.current
    if (!host || stack.length === 0) return

    const w = host.clientWidth || 640
    const h = host.clientHeight || 480
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(w, h)
    renderer.domElement.className = "rounded-2xl"
    renderer.domElement.setAttribute("role", "img")
    renderer.domElement.setAttribute("aria-label", t("atlas.blockfaceStageA11y"))
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x0e1512)
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 500)
    camera.position.set(2, 7, 46)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.target.set(0, 0, 0)
    scene.add(new THREE.AmbientLight(0xffffff, 1.15))

    // the stacked plates — aspect-true, equal-spaced along z
    const planes: { mesh: THREE.Mesh; z: number }[] = []
    const loader = new THREE.TextureLoader()
    loader.setCrossOrigin("anonymous")
    stack.forEach((slide, i) => {
      const z = (i - (stack.length - 1) / 2) * PLATE_SPACING
      const aspect = slide.height > 0 && slide.width > 0 ? slide.height / slide.width : 0.72
      const mat = new THREE.MeshBasicMaterial({
        color: PLACEHOLDER_HUES[i % PLACEHOLDER_HUES.length]!,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 24 * aspect), mat)
      mesh.position.z = z
      mesh.userData.slideIndex = i
      scene.add(mesh)
      planes.push({ mesh, z })
      // the plate's own hot-linked image — SRGB, cross-origin, with the
      // placeholder hue standing in until it lands (or forever, when the
      // remote is gone — the read card keeps the slide's metadata honest)
      loader.load(
        slide.url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace
          mat.map = tex
          mat.color.set(0xffffff)
          mat.needsUpdate = true
        },
        undefined,
        () => {
          /* the remote is gone (offline, or the source moved) — the vendored
             schematic plate takes the block's place so the viewer stays
             fully functional offline (HISTO-PACK); the placeholder hue keeps
             the seat when even the pack does not cover this slide */
          const plate = PlateForSlide(slide.id)
          if (plate == null) return
          loader.load(
            plate.url,
            (tex) => {
              tex.colorSpace = THREE.SRGBColorSpace
              mat.map = tex
              mat.color.set(0xffffff)
              mat.needsUpdate = true
            },
            undefined,
            () => {
              /* the placeholder hue keeps the plate's place in the block */
            },
          )
        },
      )
    })

    // the sweep plane — the microtome's own highlight riding the depth
    const cut = new THREE.Mesh(
      new THREE.PlaneGeometry(25.2, 25.2 * 0.74),
      new THREE.MeshBasicMaterial({
        color: 0x62d0c6,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    scene.add(cut)

    const stage: Stage = { renderer, scene, camera, controls, planes, cut, raf: 0, ro: null }
    stageRef.current = stage

    // the render loop — damping needs the tick; a hidden document pauses
    const tick = () => {
      if (!document.hidden) {
        controls.update()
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

    return () => {
      cancelAnimationFrame(stage.raf)
      ro.disconnect()
      controls.dispose()
      renderer.dispose()
      for (const { mesh } of planes) {
        const mat = mesh.material as THREE.MeshBasicMaterial
        mat.map?.dispose()
        mat.dispose()
        mesh.geometry.dispose()
      }
      ;(cut.material as THREE.Material).dispose()
      cut.geometry.dispose()
      host.removeChild(renderer.domElement)
      stageRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stack])

  // the depth sweep — the cut plane rides the slider; every plate ahead of
  // it fades toward the block's far face (the microtome shave)
  useEffect(() => {
    const stage = stageRef.current
    if (!stage || stack.length === 0) return
    const cutZ = (depth - 0.5) * (stack.length - 1) * PLATE_SPACING
    stage.cut.position.z = cutZ
    stage.cut.visible = depth < 0.995
    for (const { mesh, z } of stage.planes) {
      const mat = mesh.material as THREE.MeshBasicMaterial
      if (depth >= 0.995) {
        mat.opacity = 1
      } else {
        // plates the sweep has NOT reached stay solid; the ones beyond it
        // fade with distance so the block reads as a progressive cut
        const beyond = (z - cutZ) / PLATE_SPACING
        mat.opacity = beyond <= 0 ? 1 : Math.max(0.08, 1 - beyond * 0.34)
      }
    }
  }, [depth, stack])

  // the plate under the cursor — the read card's own selection
  const cursorIndex = stack.length > 0 ? Math.min(stack.length - 1, Math.round(depth * (stack.length - 1))) : -1
  const cursorSlide = cursorIndex >= 0 ? stack[cursorIndex] : null

  return (
    <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6" data-testid="blockface-page">
      {/* ——— the header — back, title, the one-line card ——— */}
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/atlas/body" className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5">
          <ArrowLeft className="size-3.5" aria-hidden />
          {t("atlas.blockfaceBack")}
        </Link>
        <h1 className="flex items-center gap-2.5 text-2xl font-black tracking-tight">
          <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary" aria-hidden>
            <Layers className="size-5" />
          </span>
          {t("atlas.blockfaceTitle")}
        </h1>
      </div>
      <p className="m-0 max-w-3xl pt-2 text-sm leading-relaxed text-ink-soft">
        {t("atlas.blockfaceDesc")}
      </p>

      <div className="grid items-start gap-3 pt-6 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        {/* ——— the structure picker — search + system filter + rows ——— */}
        <div className="grid content-start gap-2 rounded-2xl border border-line bg-surface p-3 shadow-card">
          <div className="grid gap-1.5">
            <label htmlFor="blockface-search" className="text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
              {t("atlas.blockfaceSearch")}
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" aria-hidden />
              <input
                id="blockface-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("atlas.blockfaceSearchPlaceholder")}
                className="h-9 w-full rounded-lg border border-line bg-surface-2/60 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-faint/70 focus:border-primary focus:outline-none"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="blockface-system" className="text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
              {t("atlas.blockfaceSystem")}
            </label>
            <select
              id="blockface-system"
              value={systemFilter}
              onChange={(e) => setSystemFilter(e.target.value === "all" ? "all" : (e.target.value as SystemId))}
              className="h-9 w-full rounded-lg border border-line bg-surface-2/60 px-2 text-xs font-semibold text-ink focus:border-primary focus:outline-none"
            >
              <option value="all">{t("atlas.blockfaceAllSystems")}</option>
              {SYSTEMS.map((s) => (
                <option key={s} value={s}>
                  {t(`atlas.systems.${s}`)}
                </option>
              ))}
            </select>
          </div>
          {/* the structure rows — count-badged, the picked one highlighted */}
          <div
            role="listbox"
            aria-label={t("atlas.blockfaceStructures")}
            aria-activedescendant={selectedSid ?? undefined}
            className="al-scroll-soft grid max-h-72 content-start gap-0.5 overflow-y-auto"
          >
            {loadFailed ? (
              <div className="grid gap-2 p-2" role="alert">
                <p className="m-0 text-xs text-ink-soft">{t("atlas.blockfaceLoadFailed")}</p>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setAttempt((n) => n + 1)}>
                  {t("common.retry")}
                </button>
              </div>
            ) : slides == null ? (
              <p className="p-2 text-xs text-ink-faint" role="status">
                {t("common.loading")}
              </p>
            ) : rows.length === 0 ? (
              <p className="p-2 text-xs text-ink-faint">{t("atlas.blockfaceEmpty")}</p>
            ) : (
              rows.map(({ sid, count }) => (
                <button
                  key={sid}
                  id={`blockface-row-${sid}`}
                  type="button"
                  role="option"
                  aria-selected={selectedSid === sid}
                  onClick={() => {
                    setSelectedSid(sid)
                    setDepth(1)
                  }}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs transition-colors",
                    selectedSid === sid ? "bg-primary-soft font-bold text-ink" : "hover:bg-bg-soft text-ink-soft",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{humanSid(sid)}</span>
                  <span className="shrink-0 rounded-full bg-surface-2/80 px-1.5 py-0.5 text-[0.625rem] font-black text-ink-faint">
                    {count}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* ——— the block — the private 3D stage + the depth sweep ——— */}
        <div className="grid min-w-0 gap-3">
          <div className="relative min-h-[420px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card sm:min-h-[480px]">
            {stack.length > 0 ? (
              <div ref={hostRef} className="h-full w-full" />
            ) : (
              /* the honest pre-pick state — the block waits for a structure */
              <div className="grid h-full place-items-center p-6 text-center">
                <div className="grid justify-center gap-2">
                  <Microscope className="mx-auto size-8 text-ink-faint" aria-hidden />
                  <p className="m-0 text-sm text-ink-soft">
                    {selectedSid == null ? t("atlas.blockfacePickHint") : t("atlas.blockfaceNoSlides")}
                  </p>
                </div>
              </div>
            )}
            {/* the live count chip over the stage */}
            {stack.length > 0 && (
              <span className="pointer-events-none absolute left-3 top-3 rounded-full border border-line bg-surface/85 px-3 py-1 text-[0.6875rem] font-bold text-ink-soft backdrop-blur-sm">
                {t("atlas.blockfacePlaneOf", { n: cursorIndex + 1, m: stack.length })}
              </span>
            )}
          </div>

          {/* the depth sweep + the plate's read card */}
          {stack.length > 0 && cursorSlide != null && (
            <div className="grid gap-2 rounded-2xl border border-line bg-surface p-3 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
                  {t("atlas.blockfaceDepth")}
                </span>
                <span className="font-mono text-[0.625rem] font-black text-primary">
                  {Math.round(depth * 100)}%
                </span>
              </div>
              <Slider
                value={[Math.round(depth * 100)]}
                min={0}
                max={100}
                step={1}
                onValueChange={(n) => setDepth((n[0] ?? 100) / 100)}
                ariaLabel={t("atlas.blockfaceDepth")}
              />
              <div className="grid gap-0.5 pt-1">
                <p className="m-0 text-sm font-bold text-ink">{cursorSlide.title}</p>
                <p className="m-0 text-xs text-ink-faint" dir="ltr">
                  {[cursorSlide.stain, cursorSlide.magnification].filter(Boolean).join(" · ")}
                </p>
              </div>
              {/* the two bridges — into the macro atlas and the quiz deck */}
              {selectedSid != null && stackSystem != null && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <Link
                    to={`/atlas/${stackSystem}/${selectedSid}`}
                    className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
                  >
                    <SquareArrowOutUpRight className="size-3.5" aria-hidden />
                    {t("atlas.blockfaceOpenAtlas")}
                  </Link>
                  <Link
                    to={`/quiz/microanatomy/${stackSystem}`}
                    className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
                  >
                    <Microscope className="size-3.5" aria-hidden />
                    {t("atlas.blockfaceQuiz")}
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
