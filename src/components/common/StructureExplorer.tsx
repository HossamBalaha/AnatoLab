import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import * as THREE from "three"
import { Ear, Grid3X3 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { SceneManager } from "@/three/scene/SceneManager"
import type { Part } from "@/three/toolkit"
import { HapticPulse, MobileHapticPulse, PingStructure } from "@/lib/audioHaptics"
import { cn } from "@/lib/utils"

/**
 * StructureExplorer — the screen-reader 3D surface (A11Y): an audio-haptic
 * spatial browser of the live 3D body. No raycasting, no mouse: a 7×7
 * "virtual tactile grid" over the body itself (rows = height bands,
 * columns = left-right, depth = front-back), walked with the arrow keys.
 * Every move pings a WebAudio sonar (pan = body side, pitch = height band,
 * volume = proximity), announces the structure under the probe through an
 * aria-live region, and Enter focuses + pulses the structure on the canvas
 * with a gamepad rumble and a phone vibration for the handheld feel.
 *
 * Mounted inside every Viewer3D (hidden until opened); the Accessibility
 * tab launches it with the `al-open-3d-explorer` window event, so the
 * explorer always drives the freshest live scene. The most recently mounted
 * viewer owns the launch (route changes hand it over automatically).
 */

/** The window event that opens the explorer (dispatched by A11yTab). */
export const OPEN_EXPLORER_EVENT = "al-open-3d-explorer"

/* ——— viewer liveness ———————————————————————————————————————————————
   A module counter: Viewer3D mounts call markViewerActive(true) and
   unmounts call markViewerActive(false), so the Accessibility tab can show
   its honest "open a 3D view first" note exactly when no viewer is live. */
let liveViewers = 0

export function markViewerActive(active: boolean): void {
  liveViewers = Math.max(0, liveViewers + (active ? 1 : -1))
}

export function isViewerActive(): boolean {
  return liveViewers > 0
}

/* the launch ownership: only the most recently mounted explorer answers
   the window event (several viewers can share a page) */
let launchOwner = 0
let launchTicket = 0

/** The body bands of the virtual tactile grid. */
const GRID = 7

/** One cell of the virtual tactile grid. */
interface Cell {
  /** the parts in this band, front-most first */
  parts: Part[]
  /** the probe's normalized proximity 0…1 (1 = front surface), 0 when empty */
  depth: number
}

/** The world-position readout of one part. */
interface PartPos {
  part: Part
  x: number
  y: number
  z: number
}

/** Read every part's world position once (the body's own layout — the grid
 *  is over the BODY, not the screen). */
function partPositions(parts: Part[]): PartPos[] {
  const out: PartPos[] = []
  const v = new THREE.Vector3()
  for (const p of parts) {
    try {
      if (!p.mesh.visible) continue
      p.mesh.getWorldPosition(v)
      out.push({ part: p, x: v.x, y: v.y, z: v.z })
    } catch {
      /* an unmounted mesh — it cannot be probed */
    }
  }
  return out
}

/** Build the 7×7 tactile grid from the parts' world positions: rows = body
 *  height bands (0 = crown), columns = left-right; each cell holds its
 *  structures front-most first with the probe's depth normalized across
 *  the body's front-back span. */
export function buildGrid(parts: Part[]): Cell[][] {
  const empty = () => Array.from({ length: GRID }, (): Cell => ({ parts: [], depth: 0 }))
  const pos = partPositions(parts)
  if (pos.length === 0) return Array.from({ length: GRID }, empty)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const p of pos) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z)
  }
  const spanX = maxX - minX || 1
  const spanY = maxY - minY || 1
  const spanZ = maxZ - minZ || 1
  // per-cell z-tracked buckets so the depth math survives the sort
  const buckets: { part: Part; z: number }[][][] = Array.from({ length: GRID }, () =>
    Array.from({ length: GRID }, () => []),
  )
  for (const p of pos) {
    const col = Math.min(GRID - 1, Math.max(0, Math.floor(((p.x - minX) / spanX) * GRID)))
    // row 0 is the crown: the top of the normalized body height
    const row = Math.min(GRID - 1, Math.max(0, GRID - 1 - Math.floor(((p.y - minY) / spanY) * GRID)))
    buckets[row]![col]!.push({ part: p.part, z: p.z })
  }
  return buckets.map((rowCells) =>
    rowCells.map((bucket): Cell => {
      if (bucket.length === 0) return { parts: [], depth: 0 }
      // front-most first — the probe is the surface a finger would meet
      bucket.sort((a, b) => b.z - a.z)
      return {
        parts: bucket.map((b) => b.part),
        depth: (bucket[0]!.z - minZ) / spanZ,
      }
    }),
  )
}

export function StructureExplorer({
  getManager,
  getParts,
  nameOf,
}: {
  getManager: () => SceneManager | null
  getParts: () => Part[]
  nameOf: (sid: string) => string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [row, setRow] = useState(3)
  const [col, setCol] = useState(3)
  const [slot, setSlot] = useState(0)
  const [announce, setAnnounce] = useState("")
  const triggerRef = useRef<HTMLElement | null>(null)
  const focusRef = useRef<HTMLDivElement>(null)
  // the launch ticket — this instance answers the event only while it owns
  // the most recent mount
  const ticket = useMemo(() => ++launchTicket, [])

  // claim the launch on mount, release on unmount (the newest viewer wins)
  useEffect(() => {
    launchOwner = ticket
    return () => {
      if (launchOwner === ticket) launchOwner = 0
    }
  }, [ticket])

  // the grid over the LIVE scene's parts, rebuilt on open
  const [grid, setGrid] = useState<Cell[][] | null>(null)
  useEffect(() => {
    if (open) setGrid(buildGrid(getParts()))
    // the parts snapshot is taken once per open — the body's own layout
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const cell = grid?.[row]?.[col] ?? null
  const probe = cell?.parts[slot % Math.max(1, cell.parts.length)] ?? null

  /** The audio + screen-reader announcement of the current cell. */
  const speakCell = useCallback(
    (r: number, c: number, part: Part | null, depth: number) => {
      // sonar: pan by column, pitch by height band, volume by proximity
      PingStructure({ x: c / (GRID - 1), y: 1 - r / (GRID - 1) }, depth)
      setAnnounce(
        part
          ? t("atlas.explorer.cell", { row: r + 1, col: c + 1, name: nameOf(part.sid) })
          : t("atlas.explorer.cellEmpty", { row: r + 1, col: c + 1 }),
      )
    },
    [nameOf, t],
  )

  // re-announce when the in-cell slot cycles without a grid move
  useEffect(() => {
    if (open && cell) speakCell(row, col, probe, cell.depth)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot, row, col, grid])

  const onOpen = useCallback((e: Event) => {
    if (launchOwner !== ticket) return
    triggerRef.current = e.target instanceof HTMLElement ? e.target : null
    setRow(3)
    setCol(3)
    setSlot(0)
    setOpen(true)
  }, [ticket])

  useEffect(() => {
    window.addEventListener(OPEN_EXPLORER_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_EXPLORER_EVENT, onOpen)
  }, [onOpen])

  // focus the probe surface when the dialog opens (the key surface)
  useEffect(() => {
    if (open) {
      const id = window.setTimeout(() => focusRef.current?.focus(), 60)
      return () => window.clearTimeout(id)
    }
    // ESC / close returns the focus to the trigger that launched us
    triggerRef.current?.focus?.()
    triggerRef.current = null
    return undefined
  }, [open])

  /** Activate the probed structure: camera focus + pulse + haptics. */
  const activate = useCallback(() => {
    if (!probe) return
    const mgr = getManager()
    try {
      mgr?.focusOn(probe.sid)
      mgr?.pulse(probe.sid)
    } catch {
      /* the manager may be mid-swap — the announcement still lands */
    }
    HapticPulse(0.8)
    // the pocket-sized sibling of the gamepad rumble — a short [30] beat
    // on phones; a silent no-op on desktops and iOS
    MobileHapticPulse([30])
  }, [getManager, probe])

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const move = (dr: number, dc: number) => {
      const r = Math.min(GRID - 1, Math.max(0, row + dr))
      const c = Math.min(GRID - 1, Math.max(0, col + dc))
      if (r !== row || c !== col) {
        setRow(r)
        setCol(c)
        setSlot(0)
      }
      e.preventDefault()
    }
    switch (e.key) {
      case "ArrowUp":
        move(-1, 0)
        break
      case "ArrowDown":
        move(1, 0)
        break
      case "ArrowLeft":
        move(0, -1)
        break
      case "ArrowRight":
        move(0, 1)
        break
      case ",":
      case "<":
        // the in-cell cycle rides the sonar re-announce below; the phone
        // gets a tiny 12 ms confirmation tap alongside the audio beep
        if (slot > 0) {
          setSlot((s) => Math.max(0, s - 1))
          MobileHapticPulse(12)
        }
        e.preventDefault()
        break
      case ".":
      case ">":
        setSlot((s) => s + 1)
        MobileHapticPulse(12)
        e.preventDefault()
        break
      case "Enter":
      case " ":
        activate()
        e.preventDefault()
        break
      default:
        return
    }
  }

  const cellCount = cell?.parts.length ?? 0

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Ear className="size-4 text-primary" />
            {t("atlas.explorer.title")}
          </DialogTitle>
          <DialogDescription>{t("atlas.explorer.hint")}</DialogDescription>
        </DialogHeader>

        {/* the probe surface — arrow keys sweep the body, Enter focuses */}
        <div
          ref={focusRef}
          role="group"
          tabIndex={0}
          aria-label={t("atlas.explorer.title")}
          onKeyDown={onKeyDown}
          className="al-focus-lg rounded-2xl border border-line bg-surface-2/60 p-3 outline-none"
        >
          {/* the tactile map — a 7×7 dot lattice with the probe highlighted
              (the sighted-helper view of the same audio space) */}
          <div className="flex justify-center pb-3" aria-hidden>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: GRID * GRID }, (_, i) => {
                const r = Math.floor(i / GRID)
                const c = i % GRID
                const filled = (grid?.[r]?.[c]?.parts.length ?? 0) > 0
                return (
                  <span
                    key={i}
                    className={cn(
                      "size-3 rounded-[3px] border",
                      r === row && c === col
                        ? "border-primary bg-primary"
                        : filled
                          ? "border-ink-faint/60 bg-ink-faint/30"
                          : "border-line bg-transparent",
                    )}
                  />
                )
              })}
            </div>
          </div>

          <p className="mb-0 text-center text-sm font-bold" aria-live="polite" data-testid="explorer-announce">
            {announce || t("atlas.explorer.start")}
          </p>
          <p className="mb-0 pt-1 text-center text-xs text-ink-faint">
            {cellCount > 1
              ? t("atlas.explorer.count", { count: cellCount, current: (slot % cellCount) + 1 })
              : t("atlas.explorer.arrows")}
          </p>

          {/* the key legend */}
          <div className="grid gap-1 pt-3 text-[0.625rem] leading-relaxed text-ink-faint">
            <p className="mb-0 flex items-center gap-1.5">
              <Grid3X3 className="size-3" aria-hidden />
              {t("atlas.explorer.legend")}
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
