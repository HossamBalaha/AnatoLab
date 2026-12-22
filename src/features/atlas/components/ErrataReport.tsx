import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Download, Flag, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useViewerStore } from "@/stores/viewer"
import { FOCUS_ANNOUNCE_EVENT } from "@/lib/a11y/focusAnnouncer"
import {
  BuildIssueUrl,
  ERRATA_CAPTURE_EVENT,
  ERRATA_NOTE_MAX,
  ERRATA_NOTE_MIN,
  ExportJson,
  GetCapturedMeshPosition,
  ListDrafts,
  MarkSubmitted,
  RemoveDraft,
  SaveDraft,
  type ErrataEntry,
} from "@/lib/errata"
import type { SceneManager } from "@/three/scene/SceneManager"
import { cn } from "@/lib/utils"

/**
 * ErrataReport — the community anatomy-errata dialog (ERRATA-01): draft a
 * correction for the CURRENT structure (prefilled from the live selection
 * and the focus-announce feed), keep drafts on the device (capped queue),
 * and open the prefilled GitHub content issue only when the user asks.
 * The mesh position comes from the 3D layer's synchronous capture answer:
 * the dialog dispatches the al-errata-capture event, the extension layer
 * answers with the selected mesh's world position, and the draft stores it.
 */

export function ErrataReport({ manager }: { manager: SceneManager | null }) {
  const { t } = useTranslation()
  const selected = useViewerStore((s) => s.selected)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState("")
  const [name, setName] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<ErrataEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const noteLen = note.trim().length

  // the live structure name — from the manager's resolver, refreshed by the
  // app-wide focus announcements (the same feed the sign-language overlay rides)
  useEffect(() => {
    if (selected) setName(manager?.nameOf(selected) ?? selected)
    else setName(null)
  }, [selected, manager])

  /** Capture the selected mesh's world position through the 3D layer's
   *  synchronous answer (dispatch → the layer queries worldPositionOfSid →
   *  the module singleton) and refresh the draft list. */
  const refreshCapture = () => {
    window.dispatchEvent(new CustomEvent(ERRATA_CAPTURE_EVENT))
    setDrafts(ListDrafts())
  }

  useEffect(() => {
    if (!open) return
    refreshCapture()
    const onAnnounce = () => {
      if (useViewerStore.getState().selected) refreshCapture()
    }
    window.addEventListener(FOCUS_ANNOUNCE_EVENT, onAnnounce)
    return () => window.removeEventListener(FOCUS_ANNOUNCE_EVENT, onAnnounce)
     
  }, [open])

  const saveDraft = () => {
    try {
      SaveDraft({
        structureId: selected,
        note,
        meshCoordinates: GetCapturedMeshPosition(),
      })
      setNote("")
      setError(null)
      setDrafts(ListDrafts())
    } catch {
      setError(t("atlas.errata.noteLength", { min: ERRATA_NOTE_MIN, max: ERRATA_NOTE_MAX }))
    }
  }

  const openIssue = (entry: ErrataEntry) => {
    window.open(BuildIssueUrl(entry), "_blank", "noopener,noreferrer")
    MarkSubmitted(entry.id)
    setDrafts(ListDrafts())
  }

  const exportJson = () => {
    const blob = new Blob([ExportJson()], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "anatolab-errata.json"
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) refreshCapture() }}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <div className="al-ctl flex cursor-pointer items-center gap-1.5" data-testid="errata-cell" role="group" aria-label={t("atlas.errata.title")}>
              <Flag className="size-4 shrink-0 text-primary" aria-hidden />
              <span className="al-ctl-caption">{t("atlas.errata.title")}</span>
            </div>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-bold">{t("atlas.errata.title")}</p>
          <p className="text-[0.6875rem] opacity-80">{t("atlas.errata.hint")}</p>
        </TooltipContent>
      </Tooltip>
      <PopoverContent className="w-80 p-2" align="start" data-testid="errata-panel">
        <p className="px-1 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
          {t("atlas.errata.title")}
        </p>
        {/* the prefilled structure line — the live selection, or the honest
            "name it in the note" when nothing is picked */}
        <p className="px-1 pb-1.5 text-[0.6875rem] leading-snug text-ink-soft">
          <span className="font-bold">{t("atlas.errata.structure")}: </span>
          {selected && name ? name : t("atlas.errata.structureNone")}
        </p>
        <textarea
          value={note}
          onChange={(e) => { setNote(e.target.value); setError(null) }}
          placeholder={t("atlas.errata.notePlaceholder")}
          aria-label={t("atlas.errata.note")}
          rows={3}
          maxLength={ERRATA_NOTE_MAX}
          className="w-full resize-y rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[0.6875rem] leading-snug text-ink placeholder:text-ink-faint/70 focus:border-primary focus:outline-none"
        />
        <div className="flex items-center justify-between px-1 pb-1.5">
          <span className={cn("text-[0.5625rem] font-bold tabular-nums", noteLen >= ERRATA_NOTE_MIN ? "text-ink-faint" : "text-amber")} dir="ltr">
            {noteLen}/{ERRATA_NOTE_MAX}
          </span>
          {error && <span className="text-[0.5625rem] font-bold text-accent">{error}</span>}
        </div>
        <Button
          variant="soft"
          className="h-8 w-full text-xs"
          disabled={noteLen < ERRATA_NOTE_MIN}
          onClick={saveDraft}
          data-testid="errata-save"
        >
          {t("atlas.errata.saveDraft")}
        </Button>
        {/* the local drafts — one row each, with the one-tap remove and the
            external-issue handoff */}
        <div className="grid gap-1 pt-1.5" data-testid="errata-drafts">
          <p className="px-1 text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
            {t("atlas.errata.drafts")}
          </p>
          {drafts.length === 0 ? (
            <p className="px-1 text-[0.6875rem] text-ink-faint">{t("atlas.errata.draftsEmpty")}</p>
          ) : (
            drafts
              .slice()
              .reverse()
              .map((entry) => (
                <div key={entry.id} className="grid gap-0.5 rounded-lg border border-line bg-surface-2/50 px-2 py-1.5">
                  <p className="m-0 text-[0.625rem] font-bold text-ink-soft">
                    {entry.structureId ? (manager?.nameOf(entry.structureId) ?? entry.structureId) : "—"}
                    {entry.status === "submitted" && (
                      <span className="ms-1 rounded-full bg-primary-soft px-1.5 py-0.5 text-[0.5rem] font-black uppercase text-primary">
                        {entry.status}
                      </span>
                    )}
                  </p>
                  <p className="m-0 line-clamp-2 text-[0.625rem] leading-snug text-ink-faint">{entry.note}</p>
                  <div className="flex items-center gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => openIssue(entry)}
                      className="rounded-full bg-primary px-2 py-0.5 text-[0.5625rem] font-black text-primary-ink transition-transform hover:scale-105"
                    >
                      {t("atlas.errata.openIssue")}
                    </button>
                    <button
                      type="button"
                      onClick={() => { RemoveDraft(entry.id); setDrafts(ListDrafts()) }}
                      aria-label={t("atlas.errata.remove")}
                      className="grid size-5 place-items-center rounded-full text-ink-faint transition-colors hover:bg-accent-soft hover:text-accent"
                    >
                      <Trash2 className="size-3" aria-hidden />
                    </button>
                  </div>
                </div>
              ))
          )}
        </div>
        {drafts.length > 0 && (
          <button
            type="button"
            onClick={exportJson}
            className="mt-1 flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[0.5625rem] font-bold uppercase tracking-wide text-ink-faint transition-colors hover:border-primary hover:text-primary"
          >
            <Download className="size-3" aria-hidden />
            {t("atlas.errata.export")}
          </button>
        )}
        <p className="m-0 px-1 pt-1.5 text-[0.5625rem] leading-snug text-ink-faint">
          {t("atlas.errata.privacy")}
        </p>
      </PopoverContent>
    </Popover>
  )
}
