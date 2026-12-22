import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * tests/a11y-signlanguage.spec.ts — the bring-your-own sign-language video
 * registry's unit cover: term-id sanitization, the import gate (MP4/WebM
 * only, 60 MB per file, 80 clips), overwrite semantics, removal, the
 * cached + revoked object URLs, registry-corruption resilience and the
 * honest no-op mode where OPFS is unavailable — through the minimal
 * in-memory OPFS mock the ledger tests established.
 */

/** The freshly imported module type (each test re-imports after resetModules). */
type SignLanguageModule = typeof import("@/lib/a11y/signLanguage")

/** A minimal in-memory Storage for the node test environment. */
function makeLocalStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

/** One in-memory OPFS "file" — the last write wins, File values pass
 *  through untouched (that is what the video clips are). */
interface MockFile {
  value: unknown
}

/** A minimal in-memory OPFS root: getDirectory → dir.getFileHandle →
 *  getFile().text() / createWritable().write()/close() / removeEntry —
 *  exactly the surface signLanguage.ts touches. */
function makeOpfs() {
  const dirs = new Map<string, Map<string, MockFile>>()
  const dirOf = (name: string) => {
    if (!dirs.has(name)) dirs.set(name, new Map())
    return dirs.get(name)!
  }
  const dirHandle = (dir: Map<string, MockFile>) => ({
    async getFileHandle(fileName: string, opts?: { create?: boolean }) {
      if (!dir.has(fileName) && !opts?.create) throw new Error("NotFoundError")
      if (!dir.has(fileName)) dir.set(fileName, { value: null })
      const entry = dir.get(fileName)!
      return {
        name: fileName,
        async getFile() {
          // real File objects (the clips) pass through; the index is a string
          if (entry.value instanceof File) return entry.value
          return {
            name: fileName,
            size: 0,
            lastModified: 0,
            text: async () => (typeof entry.value === "string" ? entry.value : ""),
          } as unknown as File
        },
        async createWritable() {
          return {
            async write(data: unknown) {
              entry.value = data
            },
            async close() {
              /* the mock keeps the last write */
            },
          }
        },
      }
    },
    async removeEntry(fileName: string) {
      dir.delete(fileName)
    },
  })
  return {
    dirs,
    root: {
      async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
        if (!dirs.has(name) && !opts?.create) throw new Error("NotFoundError")
        return dirHandle(dirOf(name))
      },
    },
  }
}

/** Stub URL.createObjectURL / revokeObjectURL (node's URL lacks them). */
function stubObjectUrls() {
  let counter = 0
  const revoked: string[] = []
  const FakeURL = class extends URL {
    static createObjectURL() {
      counter += 1
      return `blob:mock-${counter}`
    }
    static revokeObjectURL(url: string) {
      revoked.push(url)
    }
  }
  vi.stubGlobal("URL", FakeURL)
  return { revoked, count: () => counter }
}

/** One importable clip File. */
function clip(name: string, type = "video/mp4"): File {
  return new File(["clip-bytes"], name, { type, lastModified: 1 })
}

/** A clip-shaped object with an impossible size (no allocation). */
function hugeClip(name: string): File {
  return { name, type: "video/mp4", size: 61 * 1024 * 1024 } as unknown as File
}

describe("term-id sanitization", () => {
  it("folds file base names into safe registry keys", async () => {
    const sl: SignLanguageModule = await import("@/lib/a11y/signLanguage")
    expect(sl.SanitizeTermId("Heart Muscle")).toBe("heart-muscle")
    expect(sl.SanitizeTermId("Left--Ventricle__wall")).toBe("left-ventricle-wall")
    expect(sl.SanitizeTermId("  Aorta  ")).toBe("aorta")
    // a name of nothing usable must refuse, not register an empty key
    expect(sl.SanitizeTermId("///___")).toBe("")
    // the 64-character cap never ends on a dangling dash
    expect(sl.SanitizeTermId("a".repeat(80)).length).toBe(64)
    expect(sl.SanitizeTermId("a".repeat(80)).endsWith("-")).toBe(false)
  })
})

describe("sign-language registry", () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("stores accepted clips under their sanitized term ids and lists them", async () => {
    const opfs = makeOpfs()
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => opfs.root } })
    vi.stubGlobal("localStorage", makeLocalStorage())
    const sl: SignLanguageModule = await import("@/lib/a11y/signLanguage")
    const result = await sl.ImportSignLanguageVideos([clip("heart.mp4"), clip("Lung--Pair.webm", "video/webm")])
    expect(result.imported).toBe(2)
    expect(result.skipped).toEqual([])
    const idx = await sl.ListSignLanguageVideos()
    expect(idx["heart"]).toEqual({ file: "heart.mp4", label: "heart" })
    expect(idx["lung-pair"]).toEqual({ file: "lung-pair.webm", label: "Lung--Pair" })
    // the registry file really lives in the pack directory
    expect(opfs.dirs.get(sl.SL_PACK_DIR)!.has("index.json")).toBe(true)
    const stored = JSON.parse(
      (opfs.dirs.get(sl.SL_PACK_DIR)!.get("index.json")!.value as string),
    ) as Record<string, unknown>
    expect(Object.keys(stored).length).toBe(2)
  })

  it("refuses wrong types, oversized files and unusable names — with reasons", async () => {
    const opfs = makeOpfs()
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => opfs.root } })
    const sl: SignLanguageModule = await import("@/lib/a11y/signLanguage")
    const result = await sl.ImportSignLanguageVideos([
      clip("movie.avi", "video/x-msvideo"),
      clip("text.txt", "text/plain"),
      hugeClip("big.mp4"),
      clip("###.mp4"),
    ])
    expect(result.imported).toBe(0)
    expect(result.skipped.map((s) => s.reason)).toEqual([
      "unsupported-type",
      "unsupported-type",
      "too-large",
      "bad-name",
    ])
    expect(Object.keys(await sl.ListSignLanguageVideos())).toHaveLength(0)
  })

  it("caps the pack at 80 clips; overwriting an existing term is always free", async () => {
    const opfs = makeOpfs()
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => opfs.root } })
    const sl: SignLanguageModule = await import("@/lib/a11y/signLanguage")
    // 80 fresh clips fill the pack exactly
    const batch = Array.from({ length: sl.SL_MAX_COUNT }, (_, i) => clip(`term-${i}.mp4`))
    const first = await sl.ImportSignLanguageVideos(batch)
    expect(first.imported).toBe(sl.SL_MAX_COUNT)
    // one more NEW term is refused with the pack-full reason
    const over = await sl.ImportSignLanguageVideos([clip("term-extra.mp4")])
    expect(over.imported).toBe(0)
    expect(over.skipped[0]!.reason).toBe("pack-full")
    // overwriting an EXISTING term stays allowed at the cap
    const overwrite = await sl.ImportSignLanguageVideos([clip("term-3.mp4")])
    expect(overwrite.imported).toBe(1)
    expect(Object.keys(await sl.ListSignLanguageVideos())).toHaveLength(sl.SL_MAX_COUNT)
  })

  it("removes one clip: registry row, stored file and live object URL together", async () => {
    const opfs = makeOpfs()
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => opfs.root } })
    const { revoked, count } = stubObjectUrls()
    const sl: SignLanguageModule = await import("@/lib/a11y/signLanguage")
    await sl.ImportSignLanguageVideos([clip("heart.mp4")])
    const url = await sl.SignLanguageUrlFor("heart")
    expect(url).toBe("blob:mock-1")
    expect(count()).toBe(1)
    // a second resolve reads the cache — one URL per term
    expect(await sl.SignLanguageUrlFor("heart")).toBe("blob:mock-1")
    expect(count()).toBe(1)
    await sl.RemoveSignLanguageVideo("heart")
    expect((await sl.ListSignLanguageVideos())["heart"]).toBeUndefined()
    // the stored file went with the registry row
    expect(opfs.dirs.get(sl.SL_PACK_DIR)!.has("heart.mp4")).toBe(false)
    // the object URL was revoked and further reads find nothing
    expect(revoked).toContain("blob:mock-1")
    expect(await sl.SignLanguageUrlFor("heart")).toBeNull()
    // removing an unknown term is a calm no-op
    await expect(sl.RemoveSignLanguageVideo("nobody")).resolves.toBeUndefined()
  })

  it("answers null for a term with no clip and caches fresh URLs on overwrite", async () => {
    const opfs = makeOpfs()
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => opfs.root } })
    stubObjectUrls()
    const sl: SignLanguageModule = await import("@/lib/a11y/signLanguage")
    expect(await sl.SignLanguageUrlFor("heart")).toBeNull()
    await sl.ImportSignLanguageVideos([clip("heart.mp4")])
    const first = await sl.SignLanguageUrlFor("heart")
    expect(first).toBe("blob:mock-1")
    // a replaced clip mints a FRESH url and revokes the stale one
    await sl.ImportSignLanguageVideos([clip("heart.mp4")])
    expect(await sl.SignLanguageUrlFor("heart")).toBe("blob:mock-2")
  })

  it("survives a corrupt registry file and drops malformed rows", async () => {
    const opfs = makeOpfs()
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => opfs.root } })
    const sl: SignLanguageModule = await import("@/lib/a11y/signLanguage")
    // pre-seed a corrupt index straight into the pack directory
    await opfs.root.getDirectoryHandle(sl.SL_PACK_DIR, { create: true })
    const dir = opfs.dirs.get(sl.SL_PACK_DIR)!
    dir.set("index.json", { value: "{ not json at all" })
    const idx = await sl.ListSignLanguageVideos()
    expect(Object.keys(idx)).toHaveLength(0)
    // a garbage row inside a valid file is dropped too — the registry reads
    // ONCE per session (the init gate), so a fresh module sees the seed
    dir.set("index.json", {
      value: JSON.stringify({
        heart: { file: "heart.mp4", label: "Heart" },
        "BAD KEY!": { file: "x.mp4", label: "x" },
        "no-file-row": { label: "label only" },
      }),
    })
    vi.resetModules()
    const sl2: SignLanguageModule = await import("@/lib/a11y/signLanguage")
    const next = await sl2.ListSignLanguageVideos()
    expect(Object.keys(next)).toEqual(["heart"])
  })

  it("degrades to honest no-ops where OPFS is unavailable", async () => {
    vi.stubGlobal("navigator", {})
    const sl: SignLanguageModule = await import("@/lib/a11y/signLanguage")
    expect(await sl.SignLanguageStorageAvailable()).toBe(false)
    const result = await sl.ImportSignLanguageVideos([clip("heart.mp4")])
    expect(result.imported).toBe(0)
    expect(result.skipped[0]!.reason).toBe("storage")
    expect(Object.keys(await sl.ListSignLanguageVideos())).toHaveLength(0)
    expect(await sl.SignLanguageUrlFor("heart")).toBeNull()
    // removal stays a calm no-op as well
    await expect(sl.RemoveSignLanguageVideo("heart")).resolves.toBeUndefined()
  })
})
