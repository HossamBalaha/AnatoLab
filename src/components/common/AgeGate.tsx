import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ShieldCheck, UserRound } from "lucide-react"
import { ACCESS_MIN_AGE, ageAllowsAccess, useAgeGateStore } from "@/stores/ageGate"
/**
 * AgeGate — the entry interview, asked ONCE before the app's content shows.
 * Two thresholds are enforced here:
 *
 *  - the ACCESS threshold (13+): a younger visitor is politely refused and
 *    the app never opens (the old gate accepted "1" and let a small child
 *    straight in — a stored under-age confirmation now re-opens the door
 *    interview instead of unlocking the app);
 *  - the CONTENT threshold (18+): confirmed 13–17 visitors enter normally,
 *    while the age-sensitive regions (the reproductive system, the breast /
 *    mammary region and their labs) stay hidden everywhere in the app until
 *    an adult age is confirmed.
 *
 * The overlay owns the whole viewport until an age is confirmed; the answer
 * persists on the device (`al-age-gate`) and can be re-asked from Settings →
 * General.
 */
export function AgeGate() {
  const { t } = useTranslation()
  const age = useAgeGateStore((s) => s.age)
  const confirm = useAgeGateStore((s) => s.confirm)
  const [value, setValue] = useState("")
  const [error, setError] = useState<string | null>(null)

  // the gate only owns the viewport until an age is confirmed — a stored
  // confirmation BELOW the access threshold is treated as unconfirmed
  if (age != null && ageAllowsAccess(age)) {
    return null
  }

  /** Validate the entered age and confirm it (access minimum–120, whole years). */
  const submit = () => {
    const parsed = Number.parseInt(value, 10)
    if (!Number.isFinite(parsed) || String(parsed) !== value.trim()) {
      setError(t("ageGate.errorNotANumber"))
      return
    }
    if (parsed < ACCESS_MIN_AGE) {
      setError(t("ageGate.errorAccess", { count: ACCESS_MIN_AGE }))
      return
    }
    if (parsed > 120) {
      setError(t("ageGate.errorRange", { min: ACCESS_MIN_AGE }))
      return
    }
    setError(null)
    confirm(parsed)
  }

  return (
    <div className="al-agegate" role="dialog" aria-modal="true" aria-labelledby="al-agegate-title">
      <div className="al-agegate-card">
        <div className="flex items-center gap-2.5">
          <span className="al-agegate-badge" aria-hidden>
            <UserRound className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 id="al-agegate-title" className="text-base font-black leading-tight text-ink">
              {t("ageGate.title")}
            </h2>
            <p className="mb-0 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
              {t("ageGate.subtitle")}
            </p>
          </div>
        </div>

        <p className="mb-0 text-[0.8125rem] leading-relaxed text-ink-soft">{t("ageGate.body")}</p>

        <div className="grid gap-1.5">
          <label htmlFor="al-agegate-input" className="text-xs font-bold text-ink">
            {t("ageGate.inputLabel")}
          </label>
          <input
            id="al-agegate-input"
            className="al-agegate-input"
            type="number"
            inputMode="numeric"
            min={ACCESS_MIN_AGE}
            max={120}
            step={1}
            placeholder={t("ageGate.placeholder")}
            value={value}
            autoFocus
            aria-invalid={error != null}
            aria-describedby={error != null ? "al-agegate-error" : undefined}
            onChange={(e) => {
              setValue(e.target.value)
              setError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                submit()
              }
            }}
          />
          {error != null ? (
            <p id="al-agegate-error" role="alert" className="mb-0 text-xs font-bold text-danger">
              {error}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm justify-self-stretch d-inline-flex align-items-center justify-content-center gap-1.5 font-bold"
          onClick={submit}
        >
          <ShieldCheck className="size-4" aria-hidden />
          {t("ageGate.confirm")}
        </button>

        <p className="mb-0 text-[0.6875rem] leading-relaxed text-ink-faint">
          {t("ageGate.privacy")}
        </p>
      </div>
    </div>
  )
}
