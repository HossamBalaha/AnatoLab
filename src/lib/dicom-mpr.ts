import type { DicomSlice } from "@/lib/dicom";

/**
 * dicom-mpr.ts — the dependency-free multiplanar reformat and annotation
 * layer of the DICOM viewer (Task 7). It builds a voxel stack from the
 * parsed slice list (sorted by ImagePositionPatient when the files carry
 * it), samples the two orthogonal reformats with plain nearest-neighbor
 * lookups (pure canvas + ImageData on the page side — no WebGL, no
 * libraries), and defines the annotation-pin record the viewer stores per
 * dataset in memory. Everything is synchronous math on Float32Arrays.
 */

/** The uniform voxel stack the three orthographic views sample from. */
export interface MprVolume {
  /** the slice stack in display order (position-sorted when possible) */
  slices: DicomSlice[];
  rows: number;
  cols: number;
  /** the slice count — the reformats' slice axis size */
  depth: number;
  /** the estimated distance between slices in mm (honest fallback chain) */
  spacing: number;
  /** true when every slice carries ImagePositionPatient (true geometry) */
  orderedByPosition: boolean;
}

/** Clamp a value into [lo, hi]. */
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** The position axis with the largest spread across the slices — the
 *  stack direction (z for axial series, y for coronal, x for sagittal).
 *  Falls back to the conventional z axis when positions are sparse. */
export function dominantAxis(slices: DicomSlice[]): number {
  const positions = slices
    .map((s) => s.imagePositionPatient)
    .filter((p): p is number[] => p != null && p.length >= 3);
  if (positions.length < 2) return 2;
  let best = 2;
  let bestSpread = -1;
  for (let axis = 0; axis < 3; axis++) {
    let min = Infinity;
    let max = -Infinity;
    for (const p of positions) {
      const v = p[axis]!;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const spread = max - min;
    if (spread > bestSpread) {
      bestSpread = spread;
      best = axis;
    }
  }
  return best;
}

/** Build the reformat volume: needs ≥ 2 slices of identical geometry.
 *  Returns null (the caller degrades honestly) when the stack cannot
 *  form a uniform volume. Slice spacing uses the honest chain: measured
 *  ImagePositionPatient deltas → SpacingBetweenSlices → SliceThickness → 1. */
export function buildMprVolume(slices: DicomSlice[]): MprVolume | null {
  if (slices.length < 2) return null;
  const rows = slices[0]!.rows;
  const cols = slices[0]!.cols;
  // a volume needs one consistent in-plane grid across every slice
  if (!slices.every((s) => s.rows === rows && s.cols === cols)) return null;
  const positioned = slices.every(
    (s) => s.imagePositionPatient != null && s.imagePositionPatient.length >= 3,
  );
  let spacing: number | null = null;
  if (positioned) {
    // median of the non-degenerate deltas along the stack axis
    const axis = dominantAxis(slices);
    const coords = slices.map((s) => s.imagePositionPatient![axis]!);
    const deltas: number[] = [];
    for (let i = 1; i < coords.length; i++) {
      const d = Math.abs(coords[i]! - coords[i - 1]!);
      if (d > 1e-6) deltas.push(d);
    }
    deltas.sort((a, b) => a - b);
    spacing = deltas.length > 0 ? deltas[Math.floor(deltas.length / 2)]! : null;
  }
  if (spacing == null) {
    const tagged = slices.map((s) => s.spacingBetweenSlices ?? s.sliceThickness ?? null);
    spacing = tagged.find((v) => v != null && v > 0) ?? 1;
  }
  return { slices, rows, cols, depth: slices.length, spacing, orderedByPosition: positioned };
}

/** Sample the coronal reformat at in-plane row `row`: one pixel per
 *  (slice, column) — output index = slice * cols + column. */
export function sampleCoronalRow(volume: MprVolume, row: number): Float32Array {
  const r = clamp(Math.round(row), 0, volume.rows - 1);
  const out = new Float32Array(volume.cols * volume.depth);
  for (let s = 0; s < volume.depth; s++) {
    const pixels = volume.slices[s]!.pixels;
    for (let c = 0; c < volume.cols; c++) {
      out[s * volume.cols + c] = pixels[r * volume.cols + c]!;
    }
  }
  return out;
}

/** Sample the sagittal reformat at in-plane column `col`: one pixel per
 *  (row, slice) — output index = row * depth + slice. */
export function sampleSagittalCol(volume: MprVolume, col: number): Float32Array {
  const c = clamp(Math.round(col), 0, volume.cols - 1);
  const out = new Float32Array(volume.depth * volume.rows);
  for (let s = 0; s < volume.depth; s++) {
    const pixels = volume.slices[s]!.pixels;
    for (let r = 0; r < volume.rows; r++) {
      out[r * volume.depth + s] = pixels[r * volume.cols + c]!;
    }
  }
  return out;
}

/** One annotation pin: placed on the axial canvas, mapped to image
 *  coordinates, tied to its frame and file identity, kept in memory. */
export interface DicomPin {
  id: string;
  patientName: string;
  seriesDescription: string;
  instanceNumber: number;
  frameIndex: number;
  /** the image column the pin sits on (x in the DICOM pixel grid) */
  col: number;
  /** the image row the pin sits on (y in the DICOM pixel grid) */
  row: number;
  note: string;
  /** ISO timestamp of the placement click */
  createdAt: string;
}

/** The in-memory dataset key pins hang under: patient | study | series. */
export function datasetKeyOf(slice: DicomSlice): string {
  return `${slice.patientName}|${slice.studyDescription}|${slice.seriesDescription}`;
}

/** A pin renders on the slice it was placed on — same file identity and
 *  the same frame of a multi-frame file. */
export function pinMatchesSlice(pin: DicomPin, slice: DicomSlice): boolean {
  return (
    pin.patientName === slice.patientName &&
    pin.seriesDescription === slice.seriesDescription &&
    pin.instanceNumber === slice.instanceNumber &&
    pin.frameIndex === (slice.frameIndex ?? 0)
  );
}

/** The export payload: one JSON document per dataset. */
export function serializePins(datasetKey: string, pins: DicomPin[]): string {
  return JSON.stringify(
    {
      dataset: datasetKey,
      exportedAt: new Date().toISOString(),
      count: pins.length,
      pins,
    },
    null,
    2,
  );
}
