/**
 * signLanguage.ts — the bring-your-own sign-language video registry.
 *
 * Key anatomical terms can carry a short sign-language interpretation clip
 * (a Deaf/HoH accessibility aid): the user imports their own videos (none
 * ship with the app — sign-language content is licensed material) and the
 * atlas's picture-in-picture overlay plays the clip for whichever structure
 * is in focus.
 *
 * Storage is the Origin Private File System (the same device-local store
 * src/lib/ledger.ts uses): one directory "sign-language" holding an
 * index.json registry plus the clips themselves, keyed by the sanitized
 * structure id (the sid the atlas announces). Everything stays on the
 * device; nothing uploads anywhere. Where OPFS is missing the module
 * degrades to honest no-ops (empty registry, no imports, no URLs).
 */

/** The OPFS directory the pack lives in. */
export const SL_PACK_DIR = "sign-language"

/** The registry file inside the pack directory. */
const SL_INDEX_FILE = "index.json"

/** Accepted clip containers (the Vibration-style strict allowlist — no
 *  arbitrary video types, no executables hiding behind an extension). */
export const SL_ACCEPTED_TYPES = ["video/mp4", "video/webm"] as const

/** Hard cap per clip: 60 MB. */
export const SL_MAX_FILE_BYTES = 60 * 1024 * 1024

/** Hard cap for the whole pack: 80 clips. */
export const SL_MAX_COUNT = 80

/** The window event fired after any registry change (imports, removals). */
export const SIGN_LANGUAGE_UPDATE_EVENT = "al-sign-language-changed"

/** One registry row — the stored file plus a human label. */
export interface SignLanguagePackEntry {
  /** the clip's file name inside the pack directory. */
  file: string
  /** the display label (the original file's base name). */
  label: string
}

/** The pack registry: structure id → its clip. */
export type SignLanguagePackIndex = Record<string, SignLanguagePackEntry>

/** Why an import attempt was refused (machine-readable for the UI). */
export type SignLanguageSkipReason = "unsupported-type" | "too-large" | "bad-name" | "pack-full" | "storage"

/** The outcome of one import batch. */
export interface SignLanguageImportResult {
  /** how many clips landed in the pack. */
  imported: number
  /** the refused files and why. */
  skipped: { name: string; reason: SignLanguageSkipReason }[]
}

// ——— module state (one pack per tab) ———————————————————————————————

/** The in-memory registry copy (null until the first async access). */
let index: SignLanguagePackIndex | null = null
/** The pack directory handle (null on OPFS-less engines). */
let packDir: FileSystemDirectoryHandle | null = null
/** The single init gate — every public async API enters through here. */
let initPromise: Promise<boolean> | null = null
/** Serialised read-modify-write chain — concurrent imports never interleave. */
let writeChain: Promise<unknown> = Promise.resolve()
/** Live object URLs by structure id ({url, stamp} — revocation bookkeeping). */
const urlCache = new Map<string, { url: string; stamp: string }>()

// ——— small guards ———————————————————————————————————————————————

/** True when this engine exposes the OPFS root at all. */
function opfsAvailable(): boolean {
  try {
    return (
      typeof navigator !== "undefined" &&
      navigator.storage != null &&
      typeof (navigator.storage as { getDirectory?: unknown }).getDirectory === "function"
    )
  } catch {
    return false
  }
}

/**
 * SanitizeTermId — fold a file base name into a safe registry key: lower
 * case, every non-alphanumeric run collapsed to one dash, dashes trimmed,
 * capped at 64 characters. An empty result means the name carries nothing
 * usable and the caller refuses the file.
 */
export function SanitizeTermId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "")
}

/** The file-name stamp used to invalidate a cached object URL. */
function stampOf(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`
}

/** The extension a clip keeps inside the pack (from its MIME type). */
function extensionOf(file: File): string {
  if (/\.webm$/i.test(file.name)) return "webm"
  return "mp4"
}

// ——— OPFS primitives ————————————————————————————————————————————————

/** Read the whole pack index (an unreadable or missing file reads as {}). */
async function readIndex(dir: FileSystemDirectoryHandle): Promise<SignLanguagePackIndex> {
  try {
    const handle = await dir.getFileHandle(SL_INDEX_FILE)
    const file = await handle.getFile()
    return sanitizeIndex(JSON.parse(await file.text()))
  } catch {
    return {}
  }
}

/** Keep only well-shaped registry rows — a corrupt file must never crash. */
function sanitizeIndex(parsed: unknown): SignLanguagePackIndex {
  const out: SignLanguagePackIndex = {}
  if (parsed == null || typeof parsed !== "object") return out
  for (const [termId, row] of Object.entries(parsed as Record<string, unknown>)) {
    if (!/^[a-z0-9-]{1,64}$/.test(termId)) continue
    if (row == null || typeof row !== "object") continue
    const entry = row as { file?: unknown; label?: unknown }
    if (typeof entry.file !== "string" || entry.file.length === 0) continue
    out[termId] = { file: entry.file, label: typeof entry.label === "string" ? entry.label : termId }
  }
  return out
}

/** Overwrite the whole registry file with one JSON object. */
async function writeIndex(dir: FileSystemDirectoryHandle, next: SignLanguagePackIndex): Promise<void> {
  const handle = await dir.getFileHandle(SL_INDEX_FILE, { create: true })
  const writable = await handle.createWritable()
  await writable.write(JSON.stringify(next))
  await writable.close()
}

/** Resolve the pack directory (null where OPFS is unavailable). */
async function ensurePack(): Promise<FileSystemDirectoryHandle | null> {
  if (!opfsAvailable()) return null
  try {
    const root = await navigator.storage.getDirectory()
    return await root.getDirectoryHandle(SL_PACK_DIR, { create: true })
  } catch {
    return null
  }
}

/**
 * The single init gate — loads (or lazily creates) the pack and its index.
 * Resolves false when storage is unavailable (the honest no-op mode).
 */
async function init(): Promise<boolean> {
  if (initPromise == null) {
    initPromise = (async () => {
      packDir = await ensurePack()
      index = packDir ? await readIndex(packDir) : {}
      return packDir != null
    })()
  }
  return initPromise
}

/** Fire the registry-change signal every mounted surface listens to. */
function signalUpdate(): void {
  if (typeof window === "undefined") return
  try {
    window.dispatchEvent(new CustomEvent(SIGN_LANGUAGE_UPDATE_EVENT))
  } catch {
    /* an engine without CustomEvent — the surfaces re-read on next mount */
  }
}

// ——— the public registry API ———————————————————————————————————————————

/**
 * ListSignLanguageVideos — the whole registry, term ids → stored clips.
 * Reads resolve after the (one-time) pack initialization.
 */
export async function ListSignLanguageVideos(): Promise<SignLanguagePackIndex> {
  await init()
  return { ...(index ?? {}) }
}

/**
 * SignLanguageStorageAvailable — whether this engine can store the pack at
 * all (the honest gate the settings surface reads: import stays disabled
 * where OPFS is missing instead of silently dropping every file).
 */
export async function SignLanguageStorageAvailable(): Promise<boolean> {
  return init()
}

/**
 * ImportSignLanguageVideos — store user-picked clips into the local pack.
 * Each file name (minus its extension) becomes the structure id it plays
 * for ("heart.mp4" → "heart"); only MP4/WebM up to 60 MB are accepted and
 * the pack never grows past 80 clips. Overwriting an existing structure's
 * clip replaces it. Every change fires the al-sign-language-changed event.
 */
export async function ImportSignLanguageVideos(fileList: File[]): Promise<SignLanguageImportResult> {
  const result: SignLanguageImportResult = { imported: 0, skipped: [] }
  const ok = await init()
  if (!ok || !packDir || !index) {
    for (const f of fileList) result.skipped.push({ name: f.name, reason: "storage" })
    return result
  }
  // serialise the whole batch — the registry file is one read-modify-write
  const task = async () => {
    const current = index as SignLanguagePackIndex
    for (const file of fileList) {
      if (!SL_ACCEPTED_TYPES.includes(file.type as (typeof SL_ACCEPTED_TYPES)[number])) {
        result.skipped.push({ name: file.name, reason: "unsupported-type" })
        continue
      }
      if (file.size > SL_MAX_FILE_BYTES) {
        result.skipped.push({ name: file.name, reason: "too-large" })
        continue
      }
      const base = file.name.replace(/\.[a-z0-9]+$/i, "")
      const termId = SanitizeTermId(base)
      if (!termId) {
        result.skipped.push({ name: file.name, reason: "bad-name" })
        continue
      }
      // the count cap admits overwrites of existing terms freely — only NEW
      // terms consume one of the pack's slots
      if (current[termId] == null && Object.keys(current).length >= SL_MAX_COUNT) {
        result.skipped.push({ name: file.name, reason: "pack-full" })
        continue
      }
      const stored = `${termId}.${extensionOf(file)}`
      try {
        const handle = await (packDir as FileSystemDirectoryHandle).getFileHandle(stored, { create: true })
        const writable = await handle.createWritable()
        await writable.write(file)
        await writable.close()
      } catch {
        result.skipped.push({ name: file.name, reason: "storage" })
        continue
      }
      // a replaced clip releases its stale object URL immediately
      const cached = urlCache.get(termId)
      if (cached) {
        urlCache.delete(termId)
        try {
          URL.revokeObjectURL(cached.url)
        } catch {
          /* the engine may not implement revokeObjectURL */
        }
      }
      current[termId] = { file: stored, label: base }
      result.imported += 1
    }
    await writeIndex(packDir as FileSystemDirectoryHandle, current)
  }
  writeChain = writeChain.then(task, task)
  await writeChain
  if (result.imported > 0) signalUpdate()
  return result
}

/**
 * RemoveSignLanguageVideo — drop one structure's clip (registry row and
 * stored file together) and revoke any live object URL it owned.
 */
export async function RemoveSignLanguageVideo(termId: string): Promise<void> {
  const ok = await init()
  if (!ok || !packDir || !index) return
  const task = async () => {
    const current = index as SignLanguagePackIndex
    const entry = current[termId]
    if (!entry) return
    delete current[termId]
    try {
      await (packDir as FileSystemDirectoryHandle).removeEntry(entry.file)
    } catch {
      /* the file may already be gone — the registry row is the truth */
    }
    await writeIndex(packDir as FileSystemDirectoryHandle, current)
  }
  writeChain = writeChain.then(task, task)
  await writeChain
  const cached = urlCache.get(termId)
  if (cached) {
    urlCache.delete(termId)
    try {
      URL.revokeObjectURL(cached.url)
    } catch {
      /* see above */
    }
  }
  signalUpdate()
}

/**
 * SignLanguageUrlFor — a playable object URL for one structure's clip, or
 * null when the term has no clip (or storage is unavailable). URLs are
 * cached per term and revoked when superseded or removed; callers never
 * revoke them.
 */
export async function SignLanguageUrlFor(termId: string): Promise<string | null> {
  const ok = await init()
  if (!ok || !packDir || !index) return null
  const entry = (index as SignLanguagePackIndex)[termId]
  if (!entry) return null
  try {
    const handle = await (packDir as FileSystemDirectoryHandle).getFileHandle(entry.file)
    const file = await handle.getFile()
    const stamp = stampOf(file)
    const cached = urlCache.get(termId)
    if (cached && cached.stamp === stamp) return cached.url
    if (cached) {
      try {
        URL.revokeObjectURL(cached.url)
      } catch {
        /* see above */
      }
    }
    const createObjectURL = (URL as unknown as { createObjectURL?: (file: File) => string }).createObjectURL
    if (typeof createObjectURL !== "function") return null
    const url = createObjectURL(file)
    urlCache.set(termId, { url, stamp })
    return url
  } catch {
    /* a missing file behind a live registry row — reads as "no clip" */
    return null
  }
}
