import { create } from "zustand"
import { persist } from "zustand/middleware"

/**
 * customLabels — the student's own persistent 3D pins (CUST-LBL). Each label
 * marks one structure with free-form text and a color; the SceneManager
 * renders them as pin-style CSS2D pills at the structure's world anchor
 * (the same anchors worldPositionOfSid resolves). Persisted under its own
 * key so the study markup survives reloads like bookmarks do; the cap keeps
 * a trigger-happy session from turning the atlas into a sticky-note wall.
 */

/** The on-screen + persisted budget for user labels. */
export const CUSTOM_LABEL_CAP = 40

/** The default label colors — the same readable app-palette hues the
 *  highlight picker offers, one of which anchors a fresh label's dot. */
export const LABEL_COLOR_SWATCHES = [
  "#e8604c",
  "#0e8f86",
  "#f97316",
  "#22c55e",
  "#a855f7",
  "#2563eb",
] as const

/** The default color a label gets when the caller passes none. */
export const DEFAULT_LABEL_COLOR: string = LABEL_COLOR_SWATCHES[0]

/** One pinned user label. */
export interface CustomLabel {
  text: string
  color: string
}

interface CustomLabelsState {
  /** structure sid → its label (one label per structure — re-adding a sid
   *  rewrites its text/color instead of stacking a second pin) */
  labels: Record<string, CustomLabel>
  /** the master switch — off hides every pin without dropping them */
  enabled: boolean
  /** pin (or rewrite) a label on one structure; past the cap a NEW sid is
   *  ignored (an existing sid always rewrites, never blocked) */
  add: (sid: string, text: string, color?: string) => void
  remove: (sid: string) => void
  /** drop every label */
  clear: () => void
  /** flip the master visibility switch */
  toggleEnabled: () => void
}

export const useCustomLabelStore = create<CustomLabelsState>()(
  persist(
    (set) => ({
      labels: {},
      enabled: true,
      add: (sid, text, color) =>
        set((s) => {
          const trimmed = text.trim()
          if (trimmed.length === 0) return s
          if (s.labels[sid] == null && Object.keys(s.labels).length >= CUSTOM_LABEL_CAP) return s
          return {
            labels: { ...s.labels, [sid]: { text: trimmed, color: color ?? DEFAULT_LABEL_COLOR } },
          }
        }),
      remove: (sid) =>
        set((s) => {
          const next = { ...s.labels }
          delete next[sid]
          return { labels: next }
        }),
      clear: () => set({ labels: {} }),
      toggleEnabled: () => set((s) => ({ enabled: !s.enabled })),
    }),
    { name: "al-custom-labels", version: 1 },
  ),
)

/** The label entries as the SceneManager's setCustomLabels wants them —
 *  a flat, insertion-ordered list (Record key order is insertion order). */
export function customLabelEntries(labels: Record<string, CustomLabel>): { sid: string; text: string; color: string }[] {
  return Object.entries(labels).map(([sid, label]) => ({ sid, text: label.text, color: label.color }))
}
