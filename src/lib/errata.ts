/**
 * errata.ts — the community anatomy-errata drafts (ERRATA-01).
 *
 * A local-first correction queue: any structure card or 3D mesh that reads
 * wrong can be drafted here (structure id, the live mesh's world position
 * when it is on stage, and the note), kept under the `al-` localStorage
 * namespace (capped at the newest 50), exported as JSON, and turned into a
 * prefilled GitHub issue URL that matches the repository's own content-issue
 * form (.github/ISSUE_TEMPLATE/ContentIssue.yml: what / expected / context).
 * There is no telemetry and no account — nothing leaves the device until
 * the user presses the button that opens the issue in a new tab.
 */

/** The drafts' persistence key (the shared `al-` localStorage namespace). */
const ERRATA_KEY = "al-errata"

/** How many drafts the queue keeps (the newest win; older drop off). */
export const ERRATA_CAP = 50

/** The note's honest length window (characters). */
export const ERRATA_NOTE_MIN = 20
export const ERRATA_NOTE_MAX = 2000

/** The window event the 3D layer answers with the selected mesh's position:
 * the dialog dispatches it, AtlasExtensionLayer listens, queries
 * mgr.worldPositionOfSid for the currently selected sid and hands the
 * world position to the module singleton below. */
export const ERRATA_CAPTURE_EVENT = "al-errata-capture"

/** The repository's content-issue base (labels preset) — the prefilled form
 * rides on top of it. */
export const CONTENT_ISSUE_URL = "https://github.com/HossamBalaha/AnatoLab/issues/new?labels=content"

/** One locally-drafted correction. */
export interface ErrataEntry {
  /** the draft's own id (generated on save) */
  id: string
  /** the structure the note names (null = a note without a live structure) */
  structureId: string | null
  /** the structure mesh's captured world position, in the atlas's measured
   *  millimetres (null when the structure was not on stage at capture) */
  meshCoordinates: { x: number; y: number; z: number } | null
  /** what is wrong (20–2000 characters) */
  note: string
  /** the save time (ISO string) */
  at: string
  /** "draft" while local; "submitted" once the user opened the issue */
  status: "draft" | "submitted"
}

/** The captured mesh position singleton — the 3D layer writes it, the
 * dialog reads it (a plain module store; no React state involved). */
let capturedPosition: { x: number; y: number; z: number } | null = null

/** The 3D layer's capture answer — store the selected mesh's world position
 * (null clears it). */
export function SetCapturedMeshPosition(pos: { x: number; y: number; z: number } | null): void {
  capturedPosition = pos
}

/** The dialog's read — the most recent capture (null when none). */
export function GetCapturedMeshPosition(): { x: number; y: number; z: number } | null {
  return capturedPosition
}

/** Read the queue (oldest first). Never throws — a corrupt or missing
 * store reads as empty. */
export function ListDrafts(): ErrataEntry[] {
  if (typeof localStorage === "undefined") return []
  try {
    const raw = localStorage.getItem(ERRATA_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (e) => e && typeof e.id === "string" && typeof e.note === "string",
    ) as ErrataEntry[]
  } catch {
    return []
  }
}

/** Persist the queue. Private — the public API goes through SaveDraft /
 * RemoveDraft so the cap and the id generation cannot be skipped. */
function persist(list: ErrataEntry[]): void {
  if (typeof localStorage === "undefined") return
  try {
    // the cap keeps the newest ERRATA_CAP drafts (the oldest drop off)
    localStorage.setItem(ERRATA_KEY, JSON.stringify(list.slice(-ERRATA_CAP)))
  } catch {
    /* private mode or the quota — the session simply does not persist */
  }
}

/** The input shape SaveDraft takes — everything but the generated fields. */
export type ErrataDraftInput = Pick<ErrataEntry, "structureId" | "note"> & {
  meshCoordinates?: ErrataEntry["meshCoordinates"]
}

/** Save one draft (id + timestamp generated here; the note is validated
 * against the 20–2000 window). Returns the saved entry. */
export function SaveDraft(input: ErrataDraftInput): ErrataEntry {
  const note = input.note.trim()
  if (note.length < ERRATA_NOTE_MIN) throw new Error("errata note too short")
  if (note.length > ERRATA_NOTE_MAX) throw new Error("errata note too long")
  const entry: ErrataEntry = {
    id: `err-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    structureId: input.structureId ?? null,
    meshCoordinates: input.meshCoordinates ?? null,
    note,
    at: new Date().toISOString(),
    status: "draft",
  }
  const list = ListDrafts()
  list.push(entry)
  persist(list)
  return entry
}

/** Remove one draft by id. */
export function RemoveDraft(id: string): void {
  persist(ListDrafts().filter((e) => e.id !== id))
}

/** Mark one draft as submitted (the user opened its GitHub issue). */
export function MarkSubmitted(id: string): void {
  persist(ListDrafts().map((e) => (e.id === id ? { ...e, status: "submitted" as const } : e)))
}

/** The whole queue as an exportable JSON document. */
export function ExportJson(): string {
  return JSON.stringify(ListDrafts(), null, 2)
}

/** Build the prefilled GitHub issue URL for one draft — the template params
 * match ContentIssue.yml's own field ids (what / expected / context), with
 * the structure id and the captured mesh coordinates folded into "what". */
export function BuildIssueUrl(entry: ErrataEntry, repoUrl = CONTENT_ISSUE_URL): string {
  const what = [
    entry.structureId ? `Structure: ${entry.structureId}` : null,
    entry.meshCoordinates
      ? `Mesh position (atlas millimetres): x≈${entry.meshCoordinates.x.toFixed(1)}, y≈${entry.meshCoordinates.y.toFixed(1)}, z≈${entry.meshCoordinates.z.toFixed(1)}`
      : null,
    "",
    entry.note,
  ]
    .filter((line) => line !== null)
    .join("\n")
  const params = new URLSearchParams({
    template: "content_issue.yml",
    title: entry.structureId ? `Anatomy content issue: ${entry.structureId}` : "Anatomy content issue",
    what,
    // the form asks for the correction with a source — the prefilled line
    // hands the hint forward instead of leaving the field blank
    expected: "(To be completed) Suggest the correct fact, ideally with a source.",
    context: `Filed from the AnatoLab errata tool on ${entry.at}.`,
  })
  const joiner = repoUrl.includes("?") ? "&" : "?"
  return `${repoUrl}${joiner}${params.toString()}`
}
