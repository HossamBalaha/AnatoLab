import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { GripVertical, Hand, X } from "lucide-react"
import { useThemeStore } from "@/stores/theme"
import { FOCUS_ANNOUNCE_EVENT, type FocusAnnouncement } from "@/lib/a11y/focusAnnouncer"
import { SIGN_LANGUAGE_UPDATE_EVENT, SignLanguageUrlFor } from "@/lib/a11y/signLanguage"
import { cn } from "@/lib/utils"

/**
 * SignLanguageOverlay — the picture-in-picture sign-language interpreter.
 *
 * When the preference is on and the structure in focus carries an imported
 * interpretation clip (see src/lib/a11y/signLanguage.ts — nothing ships
 * with the app, every clip is user-imported and device-local), a small
 * draggable video rides the bottom-right corner and follows the atlas
 * selection through the al-focus-announce event (with a fallback prop for
 * the selection that was live before this overlay mounted). The seat
 * survives remounts through a module variable; Escape or the close button
 * hides it until a DIFFERENT structure takes the focus.
 */

/** The persisted PiP seat (top-left px) — a module variable so remounts
 *  (route changes under the shell) never snap the window back. */
let pipPos: { x: number; y: number } | null = null

export function SignLanguageOverlay({ fallback }: { fallback?: FocusAnnouncement | null }) {
  const { t } = useTranslation()
  const overlayOn = useThemeStore((s) => s.signLanguageOverlay)
  // the live focus: the newest announcement, or the selection the parent
  // knew about before any announcement fired (the fallback prop)
  const [term, setTerm] = useState<FocusAnnouncement | null>(fallback ?? null)
  const [url, setUrl] = useState<string | null>(null)
  // the sid the user dismissed — reopens only when a different term arrives
  const [closedFor, setClosedFor] = useState<string | null>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(pipPos)
  const [dragging, setDragging] = useState(false)
  // bumped on every registry change so a removed clip folds the overlay
  const [updateTick, setUpdateTick] = useState(0)
  const shellRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null)

  const active = term ?? null

  // the atlas focus feed — the same event the FocusAnnouncer live region
  // reads; a different structure always re-opens a dismissed window
  useEffect(() => {
    const onAnnounce = (e: Event) => {
      const detail = (e as CustomEvent<FocusAnnouncement>).detail
      if (!detail) return
      setTerm(detail)
      setClosedFor((c) => (c === detail.sid ? c : null))
    }
    window.addEventListener(FOCUS_ANNOUNCE_EVENT, onAnnounce)
    return () => {
      window.removeEventListener(FOCUS_ANNOUNCE_EVENT, onAnnounce)
    }
  }, [])

  // registry changes (imports, removals) re-resolve the current clip
  useEffect(() => {
    const onUpdate = () => {
      setUpdateTick((n) => n + 1)
    }
    window.addEventListener(SIGN_LANGUAGE_UPDATE_EVENT, onUpdate)
    return () => {
      window.removeEventListener(SIGN_LANGUAGE_UPDATE_EVENT, onUpdate)
    }
  }, [])

  // resolve the current term's clip (object URL, cached by the registry)
  useEffect(() => {
    let alive = true
    const sid = active?.sid
    if (!overlayOn || !sid || closedFor === sid) {
      setUrl(null)
      return undefined
    }
    void SignLanguageUrlFor(sid).then((u) => {
      if (alive) setUrl(u)
    })
    return () => {
      alive = false
    }
  }, [overlayOn, active?.sid, active?.name, closedFor, updateTick])

  // Escape folds the window until a different structure takes the focus
  useEffect(() => {
    if (!overlayOn || !active || closedFor === active.sid || !url) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setClosedFor(active.sid)
      setUrl(null)
    }
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
    }
  }, [overlayOn, active, closedFor, url])

  // the drag seat — pointer events on the title bar, clamped to the viewport
  const onDragStart = (e: React.PointerEvent) => {
    const el = shellRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    dragRef.current = { px: e.clientX, py: e.clientY, ox: rect.left, oy: rect.top }
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {
      /* a detached handle — the move/end pair still works */
    }
    setDragging(true)
  }

  const onDragMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    const el = shellRef.current
    if (!d || !el) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const vw = typeof window === "undefined" ? 0 : window.innerWidth
    const vh = typeof window === "undefined" ? 0 : window.innerHeight
    const x = Math.max(8, Math.min(d.ox + e.clientX - d.px, vw - w - 8))
    const y = Math.max(8, Math.min(d.oy + e.clientY - d.py, vh - h - 8))
    const next = { x, y }
    setPos(next)
    // commit continuously — a route change mid-drag keeps the seat anyway
    pipPos = next
  }

  const onDragEnd = () => {
    if (!dragRef.current) return
    dragRef.current = null
    setDragging(false)
  }

  if (!overlayOn || !active || closedFor === active.sid || !url) return null

  return (
    <div
      ref={shellRef}
      role="dialog"
      aria-label={t("signLanguage.dialogLabel")}
      data-testid="sign-language-overlay"
      className={cn(
        "fixed z-40 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-card",
        !pos && "bottom-6 right-6",
        dragging && "select-none",
      )}
      style={pos ? { left: `${pos.x}px`, top: `${pos.y}px` } : undefined}
    >
      {/* the title bar doubles as the drag handle */}
      <div
        className={cn(
          "flex items-center gap-1.5 border-b border-line bg-surface-2 px-2 py-1.5",
          dragging ? "cursor-grabbing" : "cursor-grab",
        )}
        onPointerDown={onDragStart}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
        style={{ touchAction: "none" }}
      >
        <GripVertical className="size-3.5 shrink-0 text-ink-faint" aria-hidden />
        <Hand className="size-3.5 shrink-0 text-primary" aria-hidden />
        <p className="mb-0 min-w-0 flex-1 truncate text-[0.6875rem] font-bold leading-tight">
          {t("signLanguage.title", { label: active.name })}
        </p>
        <button
          type="button"
          aria-label={t("signLanguage.close")}
          onClick={() => {
            setClosedFor(active.sid)
            setUrl(null)
          }}
          className="grid size-6 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
      <video
        src={url}
        controls
        muted
        playsInline
        autoPlay
        loop
        className="block aspect-video w-full bg-black"
        aria-label={t("signLanguage.videoLabel", { label: active.name })}
      />
    </div>
  )
}
