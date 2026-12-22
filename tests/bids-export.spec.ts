import { describe, expect, it } from "vitest"
import { BuildBidsExport, type DicomSampleInfo } from "@/lib/bidsExport"
import { readZip } from "./helpers/zip"

/**
 * bids-export.spec.ts — verifies the BIDS-style DICOM dataset export
 * (EXPORT-BIDS): the manifest holds unique, BIDS-compliant paths
 * (sub-/ses- prefixes, the root metadata files), dataset_description.json
 * carries the required fields, and the .dcm payloads round-trip verbatim
 * through the ZIP.
 */

/** A synthetic sample with deterministic bytes. */
const sample = (n: number, over: Partial<DicomSampleInfo> = {}): DicomSampleInfo => {
  const bytes = new Uint8Array(64 + n)
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7 + n) & 0xff
  return {
    fileName: `slice-${String(n).padStart(2, "0")}.dcm`,
    bytes,
    subject: "AnatoLab^Phantom",
    session: "AnatoLab Synthetic",
    patientName: "AnatoLab^Phantom",
    modality: "CT",
    seriesDescription: "Phantom Mk I",
    studyDescription: "AnatoLab Synthetic",
    instanceNumber: n,
    ...over,
  }
}

describe("BuildBidsExport — the manifest", () => {
  it("answers unique paths (no collisions even for shared subject/session files)", () => {
    const { manifest } = BuildBidsExport([sample(1), sample(2), sample(3)])
    const unique = new Set(manifest)
    expect(unique.size).toBe(manifest.length)
  })

  it("lays out the BIDS root metadata files", () => {
    const { manifest } = BuildBidsExport([sample(1)])
    for (const root of ["dataset_description.json", "README.md", "participants.tsv", "participants.json"]) {
      expect(manifest).toContain(root)
    }
  })

  it("builds sub-/ses-/anat/ paths with the acq-dicom run labels", () => {
    const { manifest } = BuildBidsExport([sample(1), sample(2), sample(3)])
    const dcm = manifest.filter((p) => p.endsWith(".dcm"))
    expect(dcm).toHaveLength(3)
    for (const path of dcm) {
      expect(path).toMatch(/^sub-[a-z0-9]+\/ses-[a-z0-9]+\/anat\/sub-[a-z0-9]+_ses-[a-z0-9]+_acq-dicom_run-\d+\.dcm$/)
    }
    // the three slices of one subject/session share the folder, run-1..3
    expect(dcm[0]).toContain("_run-1.dcm")
    expect(dcm[1]).toContain("_run-2.dcm")
    expect(dcm[2]).toContain("_run-3.dcm")
  })

  it("writes the per-subject sessions table and per-session scans table", () => {
    const { manifest } = BuildBidsExport([sample(1), sample(2)])
    expect(manifest).toContain("sub-anatolabphantom/sub-anatolabphantom_sessions.tsv")
    expect(manifest).toContain(
      "sub-anatolabphantom/ses-anatolabsynthetic/sub-anatolabphantom_ses-anatolabsynthetic_scans.tsv",
    )
  })

  it("separates different subjects and sessions into their own folders", () => {
    const { manifest } = BuildBidsExport([
      sample(1),
      sample(2, { subject: "Second Patient", session: "Follow up" }),
    ])
    expect(manifest.some((p) => p.startsWith("sub-secondpatient/"))).toBe(true)
    expect(manifest.some((p) => p.includes("ses-followup/"))).toBe(true)
    expect(manifest.some((p) => p.startsWith("sub-anatolabphantom/"))).toBe(true)
  })

  it("falls back to safe entity labels when the metadata is empty", () => {
    const { manifest } = BuildBidsExport([sample(1, { subject: "??? --", session: "" })])
    expect(manifest.some((p) => p.startsWith("sub-subject/ses-01/"))).toBe(true)
  })
})

describe("BuildBidsExport — the archive contents", () => {
  it("parses back through the ZIP reader with the manifest intact", () => {
    const { bytes, manifest } = BuildBidsExport([sample(1), sample(2), sample(3)])
    const names = readZip(bytes).map((e) => e.name)
    for (const path of manifest) expect(names).toContain(path)
  })

  it("carries dataset_description.json with the required BIDS fields", () => {
    const { bytes } = BuildBidsExport([sample(1)])
    const raw = readZip(bytes).find((e) => e.name === "dataset_description.json")!
    const desc = JSON.parse(new TextDecoder().decode(raw.data)) as Record<string, unknown>
    expect(desc.BIDSVersion).toBe("1.10.0")
    expect(desc.DatasetType).toBe("raw")
    expect(Array.isArray(desc.Authors)).toBe(true)
    expect((desc.GeneratedBy as { Name: string; Version: string }[])[0]!.Name).toBe("AnatoLab")
    expect((desc.GeneratedBy as { Name: string; Version: string }[])[0]!.Version).toBe("0.2.0")
    expect(typeof desc.Name).toBe("string")
  })

  it("copies every .dcm payload byte-for-byte verbatim", () => {
    const samples = [sample(1), sample(2), sample(3)]
    const { bytes } = BuildBidsExport(samples)
    const dcmEntries = readZip(bytes).filter((e) => e.name.endsWith(".dcm"))
    expect(dcmEntries).toHaveLength(3)
    for (const entry of dcmEntries) {
      const source = samples.find((s) => [...entry.data].length === s.bytes.length)!
      expect([...entry.data]).toEqual([...source.bytes])
    }
  })

  it("writes one participants.tsv row per subject with the patient name", () => {
    const { bytes } = BuildBidsExport([
      sample(1),
      sample(2, { subject: "Second Patient", patientName: "Second^Patient" }),
    ])
    const tsv = new TextDecoder().decode(readZip(bytes).find((e) => e.name === "participants.tsv")!.data)
    const lines = tsv.trim().split("\n")
    expect(lines[0]).toBe("participant_id\tpatient_name\tmodality")
    expect(lines[1]).toBe("sub-anatolabphantom\tAnatoLab^Phantom\tCT")
    expect(lines[2]).toBe("sub-secondpatient\tSecond^Patient\tCT")
  })

  it("lists every scan row in the session's scans table", () => {
    const { bytes } = BuildBidsExport([sample(1), sample(2)])
    const scans = new TextDecoder().decode(
      readZip(bytes).find((e) => e.name.endsWith("_scans.tsv"))!.data,
    )
    const lines = scans.trim().split("\n")
    expect(lines[0]).toBe("filename\tmodality\tseries_description\tinstance_number")
    expect(lines).toHaveLength(3)
    expect(lines[1]).toContain("anat/sub-anatolabphantom_ses-anatolabsynthetic_acq-dicom_run-1.dcm")
    expect(lines[1]).toContain("Phantom Mk I")
  })

  it("states the honest scope in the README (native DICOM, not NIfTI)", () => {
    const { bytes } = BuildBidsExport([sample(1)])
    const readme = new TextDecoder().decode(readZip(bytes).find((e) => e.name === "README.md")!.data)
    expect(readme).toContain("native DICOM encoding")
    expect(readme).toContain("not a NIfTI conversion")
  })
})
