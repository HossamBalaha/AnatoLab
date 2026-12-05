import { useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { create } from "zustand"
import { persist } from "zustand/middleware"

/**
 * AgeGateStore — the confirmed-age interview asked once before entering the
 * app (the entry overlay in AgeGate.tsx). The gate enforces TWO thresholds:
 *
 *  - the ACCESS threshold (13+): the minimum age to use AnatoLab at all —
 *    a younger age is politely refused at the door and the app never opens;
 *  - the CONTENT threshold (18+): the age that unlocks the age-sensitive
 *    anatomy (the reproductive system, the breast/mammary region, and their
 *    labs). Below it those specific regions are automatically hidden in
 *    EVERY 3D and 2D view — the whole-body real mesh builds without them,
 *    the supplements never attach, the female body model stays locked, and
 *    the sensitive 2D diagrams never resolve.
 *
 * The confirmation persists on the device (`al-age-gate`) and can be
 * re-asked from Settings → General.
 */

/** The minimum age required to access AnatoLab at all (the access gate). */
export const ACCESS_MIN_AGE = 13

/** The minimum age that unlocks the age-sensitive organ content. */
export const SENSITIVE_MIN_AGE = 18

/** Atlas systems whose content requires an adult age confirmation. */
export const AGE_SENSITIVE_SYSTEMS: readonly string[] = ["reproductive"]

/** Physiology lab topics whose content requires an adult age confirmation. */
export const AGE_SENSITIVE_LABS: readonly string[] = [
  "spermatogenesis-axis",
  "ovarian-cycle",
  "pregnancy-hcg",
  // the reproductive expansion lab — same gate as its siblings
  "lactation-milk-letdown",
]

/** Structure ids that belong to the age-sensitive systems — used to drop
 *  their meshes from any whole-body scene (the merged Core Atlas, the NIH
 *  reference bodies, the procedural hero composite) under a non-adult age.
 *  Includes the breast/mammary region the content threshold hides. */
export const AGE_SENSITIVE_SIDS: readonly string[] = [
  "testes", "testis", "epididymis", "vas-deferens", "ejaculatory-duct",
  "bulbourethral-glands", "seminal-vesicles", "scrotum", "prostate", "penis",
  "uterus", "fallopian-tubes", "ovaries", "ovary", "vagina", "vulva",
  "mammary-glands", "breast", "breasts", "nipple", "areola",
  "bartholin-glands", "spermatic-cord", "prostatic-urethra",
]

/** Real-diagram ids whose artwork is age-sensitive (the breast plate and
 *  the reproductive system plates) — hidden from every 2D resolution path
 *  under a non-adult confirmed age. */
export const AGE_SENSITIVE_DIAGRAMS: readonly string[] = [
  "breast", "repro-female", "repro-male", "uterus",
]

export interface AgeGateState {
  /** the confirmed age in years (null until the interview is answered) */
  age: number | null
  /** when the confirmation was recorded (ISO timestamp) */
  confirmedAt: string | null
  /** Record a confirmed age and close the gate. */
  confirm: (age: number) => void
  /** Re-open the interview (Settings → General → change age). */
  reset: () => void
}

export const useAgeGateStore = create<AgeGateState>()(
  persist(
    (set) => ({
      age: null,
      confirmedAt: null,
      confirm: (age) => set({ age, confirmedAt: new Date().toISOString() }),
      reset: () => set({ age: null, confirmedAt: null }),
    }),
    { name: "al-age-gate" },
  ),
)

/** Whether the confirmed age is old enough to enter the app at all. */
export function ageAllowsAccess(age: number | null): boolean {
  return age != null && Number.isFinite(age) && age >= ACCESS_MIN_AGE
}

/** Whether the confirmed age unlocks the age-sensitive content. */
export function ageAllowsSensitive(age: number | null): boolean {
  return age != null && Number.isFinite(age) && age >= SENSITIVE_MIN_AGE
}

/** Whether a real-diagram id is age-sensitive (gated until 18+). */
export function isAgeSensitiveDiagram(id: string | null | undefined): boolean {
  return id != null && AGE_SENSITIVE_DIAGRAMS.includes(id)
}

/** Whether an atlas system id is age-sensitive (gated until 18+). */
export function isAgeSensitiveSystem(system: string | null | undefined): boolean {
  return system != null && AGE_SENSITIVE_SYSTEMS.includes(system)
}

/** Whether a physiology lab topic is age-sensitive (gated until 18+). */
export function isAgeSensitiveLab(topic: string | null | undefined): boolean {
  return topic != null && AGE_SENSITIVE_LABS.includes(topic)
}

/** Whether the atlas system's content may show under the confirmed age. */
export function systemAllowedByAge(system: string | null | undefined, age: number | null): boolean {
  return !isAgeSensitiveSystem(system) || ageAllowsSensitive(age)
}

/** Whether the physiology lab's content may show under the confirmed age. */
export function labAllowedByAge(topic: string | null | undefined, age: number | null): boolean {
  return !isAgeSensitiveLab(topic) || ageAllowsSensitive(age)
}

/** React guard: while `allowed` is false, the route redirects to the
 *  fallback path (deep links and browser history can land on gated
 *  system / lab routes even though the visible navigation filters them). */
export function useAgeGateRedirect(allowed: boolean, fallback: string): void {
  const navigate = useNavigate()
  useEffect(() => {
    if (!allowed) {
      navigate(fallback, { replace: true })
    }
  }, [allowed, fallback, navigate])
}
