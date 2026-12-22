import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { makeFetchStub, type FetchCall } from "./helpers/fetchStub"

/**
 * state-sync.spec.ts — the end-to-end encrypted state sync (SYNC-E2E): the
 * PBKDF2 + AES-GCM round trip with its ALS1 payload envelope, the honest
 * wrong-passphrase and wrong-format failures, the fresh-salt/fresh-IV
 * guarantee, the profile persistence, and a full headless push → pull
 * round trip through a stubbed WebDAV server.
 */

/** The freshly imported module type (each test re-imports after resetModules). */
type SyncModule = typeof import("@/lib/stateSync")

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

const STATE_JSON = JSON.stringify({
  app: "anatolab",
  exportedAt: "2025-06-01T10:00:00.000Z",
  data: { "al-progress": '{"streak":7}', "al-language": "en" },
})

describe("the crypto core (ALS1 payload)", () => {
  let sync: SyncModule

  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
    sync = await import("@/lib/stateSync")
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("round-trips a state export through PBKDF2 + AES-GCM", async () => {
    const bytes = await sync.EncryptStateExport(STATE_JSON, "correct horse battery staple")
    expect(bytes.length).toBeGreaterThan(sync.SYNC_MAGIC.length + sync.SYNC_SALT_BYTES + sync.SYNC_IV_BYTES + STATE_JSON.length)
    expect(new TextDecoder().decode(bytes.slice(0, sync.SYNC_MAGIC.length))).toBe(sync.SYNC_MAGIC)
    const back = await sync.DecryptStateExport(bytes, "correct horse battery staple")
    expect(back).toBe(STATE_JSON)
  })

  it("answers the clear wrong-passphrase error on decryption failure", async () => {
    const bytes = await sync.EncryptStateExport(STATE_JSON, "the right one")
    await expect(sync.DecryptStateExport(bytes, "the wrong one")).rejects.toMatchObject({
      kind: "passphrase",
      message: expect.stringContaining("wrong passphrase") as unknown,
    })
  })

  it("refuses foreign or truncated payloads with the format error", async () => {
    await expect(sync.DecryptStateExport(new Uint8Array([1, 2, 3, 4]), "pw")).rejects.toMatchObject({ kind: "format" })
    const foreign = new TextEncoder().encode("NOPE" + "x".repeat(64))
    await expect(sync.DecryptStateExport(foreign, "pw")).rejects.toMatchObject({ kind: "format" })
  })

  it("derives fresh salt and IV per call (the same input never repeats bytes)", async () => {
    const one = await sync.EncryptStateExport(STATE_JSON, "pw")
    const two = await sync.EncryptStateExport(STATE_JSON, "pw")
    expect([...one]).not.toEqual([...two])
    expect([...one.slice(sync.SYNC_MAGIC.length, sync.SYNC_MAGIC.length + sync.SYNC_SALT_BYTES)]).not.toEqual([
      ...two.slice(sync.SYNC_MAGIC.length, sync.SYNC_MAGIC.length + sync.SYNC_SALT_BYTES),
    ])
    // both still decrypt to the same state
    expect(await sync.DecryptStateExport(one, "pw")).toBe(STATE_JSON)
    expect(await sync.DecryptStateExport(two, "pw")).toBe(STATE_JSON)
  })
})

describe("the profile + the last-sync stamp", () => {
  let sync: SyncModule

  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
    sync = await import("@/lib/stateSync")
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("persists the profile under al-state-sync and reads it back", () => {
    expect(sync.LoadSyncProfile()).toBeNull()
    sync.SaveSyncProfile({ serverUrl: "https://dav.example.org/me/", username: "u", password: "p", passphrase: "phrase" })
    expect(sync.LoadSyncProfile()).toEqual({ serverUrl: "https://dav.example.org/me/", username: "u", password: "p", passphrase: "phrase" })
    // corrupted or URL-less stores read as nothing configured
    localStorage.setItem(sync.SYNC_PROFILE_KEY, "{nope")
    expect(sync.LoadSyncProfile()).toBeNull()
    localStorage.setItem(sync.SYNC_PROFILE_KEY, JSON.stringify({ username: "u" }))
    expect(sync.LoadSyncProfile()).toBeNull()
  })

  it("stamps and reads the last-sync marker, excluding it from the sweep", () => {
    expect(sync.ReadSyncLast()).toBeNull()
    const stamp = sync.MarkSyncLast(Date.parse("2025-06-01T10:00:00Z"))
    expect(stamp).toBe("2025-06-01T10:00:00.000Z")
    expect(sync.ReadSyncLast()).toBe(stamp)
    localStorage.setItem("al-progress", '{"streak":3}')
    const dump = JSON.parse(sync.DumpLocalStateJson(Date.parse("2025-06-01T10:00:00Z"))) as { data: Record<string, string> }
    expect(dump.data["al-progress"]).toBe('{"streak":3}')
    // the stamp itself never rides inside a pushed snapshot
    expect(dump.data[sync.SYNC_LAST_KEY]).toBeUndefined()
  })

  it("builds the snapshot URL off the folder, slashes and all", () => {
    expect(sync.SyncFileUrl({ serverUrl: "https://dav.example.org/me/", username: "", password: "", passphrase: "" })).toBe(
      `https://dav.example.org/me/${sync.SYNC_FILE_NAME}`,
    )
    expect(sync.SyncFileUrl({ serverUrl: "https://dav.example.org/me", username: "", password: "", passphrase: "" })).toBe(
      `https://dav.example.org/me/${sync.SYNC_FILE_NAME}`,
    )
  })
})

describe("the push → pull round trip through a stubbed WebDAV server", () => {
  let calls: FetchCall[]
  let sync: SyncModule

  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
    localStorage.setItem("al-progress", '{"streak":9}')
    sync = await import("@/lib/stateSync")
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("pushes an encrypted snapshot and pulls it back to the same state", async () => {
    // the stub stores whatever the PUT writes and serves it to the GET
    let stored: Uint8Array | null = null
    calls = []
    vi.stubGlobal(
      "fetch",
      makeFetchStub(calls, {}, (_url, init) => {
        if (init.method === "MKCOL") return { status: 201 }
        if (init.method === "PUT") {
          stored = new Uint8Array(init.body as unknown as Uint8Array)
          return { status: 201 }
        }
        if (init.method === "GET") {
          return stored != null ? { status: 200, bytes: stored } : { status: 404 }
        }
        return undefined
      }),
    )
    const profile = { serverUrl: "https://dav.example.org/me/", username: "u", password: "p", passphrase: "my-secret" }
    // nothing on the server yet — an honest empty answer
    await expect(sync.PullStateSync(profile)).rejects.toMatchObject({ kind: "empty" })
    // push: MKCOL (folder) + PUT (the encrypted snapshot)
    const stamp = await sync.PushStateSync(profile)
    expect(stamp).toBe(sync.ReadSyncLast())
    const methods = calls.map((c) => c.init.method)
    expect(methods).toContain("MKCOL")
    expect(methods).toContain("PUT")
    expect(methods).toContain("GET")
    // the PUT body is opaque: magic + salt + iv + ciphertext, never plaintext
    const putBody = new Uint8Array(calls.find((c) => c.init.method === "PUT")!.init.body as unknown as Uint8Array)
    expect(new TextDecoder().decode(putBody.slice(0, 4))).toBe("ALS1")
    expect(new TextDecoder().decode(putBody)).not.toContain("streak")
    // pull: decrypts back to the exact same state JSON
    const pulled = await sync.PullStateSync(profile)
    expect(JSON.parse(pulled).data["al-progress"]).toBe('{"streak":9}')
  })

  it("refuses to push or pull without a saved profile", async () => {
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 201 }))
    await expect(sync.PushStateSync()).rejects.toMatchObject({ kind: "profile" })
    await expect(sync.PullStateSync()).rejects.toMatchObject({ kind: "profile" })
  })

  it("maps a wrong-passphrase pull to the honest sync error", async () => {
    let stored: Uint8Array | null = null
    vi.stubGlobal(
      "fetch",
      makeFetchStub(calls, {}, (_url, init) => {
        if (init.method === "PUT") {
          stored = new Uint8Array(init.body as unknown as Uint8Array)
          return { status: 201 }
        }
        return stored != null ? { status: 200, bytes: stored } : { status: 404 }
      }),
    )
    await sync.PushStateSync({ serverUrl: "https://dav.example.org/me/", username: "u", password: "p", passphrase: "right" })
    await expect(sync.PullStateSync({ serverUrl: "https://dav.example.org/me/", username: "u", password: "p", passphrase: "wrong" })).rejects.toMatchObject({
      kind: "passphrase",
    })
  })
})
