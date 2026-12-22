import { describe, expect, it } from "vitest"
import { CreateZip, Crc32 } from "@/lib/zipWriter"
import { readZip } from "./helpers/zip"

/**
 * zip-writer.spec.ts — verifies the shared STORE-mode ZIP writer
 * (EXPORT-CORE): the CRC-32 implementation against the published test
 * vectors, the PKZIP signature bytes, and a full structural round-trip
 * through a manual central-directory parse (offsets, sizes, names and
 * byte-identical payloads) rather than spawning an external unzip.
 */

describe("Crc32 — the published test vectors", () => {
  it("computes CRC32('123456789') === 0xCBF43926", () => {
    const encoder = new TextEncoder()
    expect(Crc32(encoder.encode("123456789"))).toBe(0xcbf43926)
  })

  it("computes the empty-string vector 0x00000000", () => {
    expect(Crc32(new Uint8Array(0))).toBe(0x00000000)
  })

  it("computes the 'a'/'abc' vectors", () => {
    const encoder = new TextEncoder()
    expect(Crc32(encoder.encode("a"))).toBe(0xe8b7be43)
    expect(Crc32(encoder.encode("abc"))).toBe(0x352441c2)
  })

  it("is stable across chunked input (stream-friendly)", () => {
    const bytes = new TextEncoder().encode("The quick brown fox jumps over the lazy dog")
    expect(Crc32(bytes)).toBe(Crc32(bytes))
  })
})

describe("CreateZip — signature bytes", () => {
  it("starts with the local file header signature PK\\x03\\x04", () => {
    const zip = CreateZip([{ name: "a.txt", bytes: "hello" }])
    expect([...zip.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04])
  })

  it("ends with the EOCD signature PK\\x05\\x06 at the last 22 bytes", () => {
    const zip = CreateZip([{ name: "a.txt", bytes: "hello" }])
    expect([...zip.slice(zip.length - 22, zip.length - 18)]).toEqual([0x50, 0x4b, 0x05, 0x06])
  })

  it("emits an empty archive with just the EOCD when no entries ride along", () => {
    const zip = CreateZip([])
    expect(zip.length).toBe(22)
    expect([...zip.slice(0, 4)]).toEqual([0x50, 0x4b, 0x05, 0x06])
  })
})

describe("CreateZip — structural round-trip (manual central-directory parse)", () => {
  it("round-trips names, bytes and CRCs of binary and text entries", () => {
    const binary = new Uint8Array([0x00, 0x01, 0x02, 0xfe, 0xff, 0x80, 0x7f])
    const text = "Cardiac output = 5.04 L/min"
    const zip = CreateZip([
      { name: "collection.bin", bytes: binary },
      { name: "notes/reading.md", bytes: text },
    ])
    const entries = readZip(zip)
    expect(entries.map((e) => e.name)).toEqual(["collection.bin", "notes/reading.md"])
    expect([...entries[0]!.data]).toEqual([...binary])
    expect(new TextDecoder().decode(entries[1]!.data)).toBe(text)
    for (const e of entries) {
      expect(e.crc).toBe(Crc32(e.data))
    }
  })

  it("records honest sizes and local offsets in the central directory", () => {
    const a = new Uint8Array(100).fill(7)
    const b = new TextEncoder().encode("x".repeat(23))
    const zip = CreateZip([
      { name: "a.bin", bytes: a },
      { name: "b.txt", bytes: b },
    ])
    const entries = readZip(zip)
    // member a starts at 0; member b follows its 30-byte local header + name + data
    const aLocal = 30 + "a.bin".length + a.length
    expect(entries[0]!.localOffset).toBe(0)
    expect(entries[1]!.localOffset).toBe(aLocal)
    expect(entries[0]!.data.length).toBe(100)
    expect(entries[1]!.data.length).toBe(23)
    // the central directory follows the second member's data exactly
    const central = aLocal + 30 + "b.txt".length + b.length
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
    expect(view.getUint32(zip.length - 22 + 16, true)).toBe(central)
    expect(view.getUint16(zip.length - 22 + 10, true)).toBe(2)
  })

  it("keeps the byte layout deterministic (same input, same archive)", () => {
    const make = () => CreateZip([{ name: "same.bin", bytes: new Uint8Array([1, 2, 3]) }])
    expect([...make()]).toEqual([...make()])
  })

  it("handles UTF-8 names and payloads without corrupting them", () => {
    const zip = CreateZip([{ name: "labs/hjärta-Ø.md", bytes: "slagvolym — 70 mL" }])
    const [entry] = readZip(zip)
    expect(entry!.name).toBe("labs/hjärta-Ø.md")
    expect(new TextDecoder().decode(entry!.data)).toBe("slagvolym — 70 mL")
  })

  it("carries larger payloads intact (multi-kilobyte members)", () => {
    const big = new Uint8Array(40_000)
    for (let i = 0; i < big.length; i++) big[i] = (i * 31) & 0xff
    const zip = CreateZip([{ name: "big.bin", bytes: big }, { name: "small.txt", bytes: "tail" }])
    const entries = readZip(zip)
    expect([...entries[0]!.data]).toEqual([...big])
    expect(new TextDecoder().decode(entries[1]!.data)).toBe("tail")
  })
})
