import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookUp, ClipboardCheck, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import type { Structure } from '@/types/content'
import { loadSystem } from '@/content/loader'
import {
  AutoRubric, RUBRIC_ITEMS, appendPeerReview, averageReviewScore, loadAuthoredCaseRecords,
  publishStudentCase, submitForPeerReview, type AuthoredCaseRecord, type RubricCheck,
  ReviewScore,
} from '@/features/atlas/authoredCases'
import type { RoomRole } from '@/lib/classroomTransport'
import { cn } from '@/lib/utils'

/**
 * PeerReviewPanel — AUTH-PEER-REVIEW: student-authored cases reviewed by
 * peers against a fixed five-item rubric. The machine pre-marks the
 * rubric (AutoRubric — pure: the localization sid must exist in the
 * anatomy pool, exactly 4 plausible options, a valid answer index, an
 * explanation that actually teaches, a circuit that resolves), the
 * reviewer adjusts the toggles, adds a comment and submits; the record's
 * average score (ReviewScore — pure) shows beside it. The presenter sees
 * the averages and can publish a case into the instructor deck.
 *
 * Honest scope: the authored deck is device-local (same-browser tabs
 * share it through the same store); across devices a case travels through
 * the atlas's own export/import JSON — stated in the panel.
 */

export function PeerReviewPanel({ role, mySeat }: { role: RoomRole; mySeat: string }) {
  const { t } = useTranslation()
  const [version, setVersion] = useState(0)
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [comment, setComment] = useState('')
  const [structures, setStructures] = useState<Structure[]>([])
  // the pre-fill latch: the machine's pre-marking lands exactly once per
  // opened sheet (the anatomy pool loads asynchronously AFTER the sheet
  // opens — the toggles must not pre-fill from an empty pool)
  const preFilledRef = useRef<string | null>(null)

  const records = useMemo(
    () => loadAuthoredCaseRecords(),
    // reload on every mutation through the version counter
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  )
  const studentCases = useMemo(
    () => records.filter((r) => r.authorKind === 'student'),
    [records],
  )
  const reviewCase = useMemo(
    () => records.find((r) => r.id === reviewId) ?? null,
    [records, reviewId],
  )

  // the review form's anatomy pool: the selected case's own system
  useEffect(() => {
    if (reviewCase == null) return
    let alive = true
    void loadSystem(reviewCase.system)
      .then((b) => {
        if (alive) setStructures(b?.anatomy.structures ?? [])
      })
      .catch(() => {
        if (alive) setStructures([])
      })
    return () => {
      alive = false
    }
  }, [reviewCase])

  // the machine's pre-marking: once the case's anatomy pool has loaded,
  // the auto-rubric fills the toggles (the reviewer adjusts from there)
  useEffect(() => {
    if (reviewCase == null || structures.length === 0) return
    if (preFilledRef.current === reviewCase.id) return
    preFilledRef.current = reviewCase.id
    const pre = AutoRubric(reviewCase, structures)
    setChecks(Object.fromEntries(pre.map((c) => [c.item, c.ok])))
  }, [reviewCase, structures])

  // open a review sheet (the pre-marking lands when the pool loads)
  const openReview = (rec: AuthoredCaseRecord) => {
    setReviewId(rec.id)
    preFilledRef.current = null
    setChecks({})
    setComment('')
  }

  const submitReview = () => {
    if (reviewCase == null) return
    const rubric: RubricCheck[] = RUBRIC_ITEMS.map((item) => ({ item, ok: checks[item] === true }))
    const avg = appendPeerReview(reviewCase.id, {
      reviewer: mySeat.length > 0 ? mySeat : 'peer',
      rubric,
      score: ReviewScore(rubric),
      comment: comment.trim(),
    })
    if (avg == null) {
      toast.error(t('classroom.reviewGone'))
      return
    }
    toast.success(t('classroom.reviewSaved', { score: avg }))
    setReviewId(null)
    setVersion((v) => v + 1)
  }

  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="classroom-peer-review">
      <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
        <ClipboardCheck className="size-3.5 text-primary" aria-hidden />
        {t('classroom.peerReviewTitle')}
      </p>

      {/* ——— the student's submissions ——— */}
      {role === 'follower' && (
        <div className="grid gap-1.5">
          <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
            {t('classroom.reviewSubmitHint')}
          </p>
          {records.filter((r) => r.authorKind !== 'student').length === 0 ? (
            <p className="m-0 text-[0.6875rem] text-ink-faint">{t('classroom.reviewNoDrafts')}</p>
          ) : (
            records
              .filter((r) => r.authorKind !== 'student')
              .map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-left text-xs font-bold text-ink transition-colors hover:border-primary"
                  onClick={() => {
                    submitForPeerReview(r.id)
                    setVersion((v) => v + 1)
                    toast.success(t('classroom.reviewSubmitted'))
                  }}
                >
                  <Send className="size-3.5 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{r.title}</span>
                  <span className="shrink-0 text-[0.625rem] font-semibold text-ink-faint">
                    {t('classroom.reviewSubmit')}
                  </span>
                </button>
              ))
          )}
        </div>
      )}

      {/* ——— the shared review sheet ——— */}
      {studentCases.length === 0 ? (
        <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
          {t('classroom.reviewEmpty')}
        </p>
      ) : reviewCase != null ? (
        <div className="grid gap-2 rounded-xl border border-primary/40 bg-surface px-3 py-2.5">
          <p className="m-0 text-xs font-black text-primary">{reviewCase.title}</p>
          {RUBRIC_ITEMS.map((item) => (
            <label key={item} className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
              <input
                type="checkbox"
                checked={checks[item] === true}
                onChange={(e) => setChecks((c) => ({ ...c, [item]: e.target.checked }))}
                className="accent-[color:var(--primary)]"
              />
              {t(`classroom.reviewRubric.${item}`)}
            </label>
          ))}
          <textarea
            className="al-in min-h-16 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs"
            placeholder={t('classroom.reviewCommentPlaceholder')}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            aria-label={t('classroom.reviewCommentLabel')}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setReviewId(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="soft" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={submitReview}>
              <Send className="size-3.5" aria-hidden />
              {t('classroom.reviewSend')}
            </Button>
          </div>
        </div>
      ) : (
        <ul className="m-0 grid list-none gap-1.5 p-0">
          {studentCases.map((r) => {
            const avg = averageReviewScore(r)
            return (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5"
              >
                <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{r.title}</span>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-[0.625rem] font-black',
                    avg == null
                      ? 'bg-surface-2 text-ink-faint'
                      : avg >= 60
                        ? 'bg-primary-soft text-primary'
                        : 'bg-amber-soft text-amber',
                  )}
                >
                  {avg == null ? t('classroom.reviewNoReviews') : t('classroom.reviewAvg', { score: avg })}
                </span>
                {role === 'presenter' ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 shrink-0 gap-1 px-2 text-xs"
                    onClick={() => {
                      publishStudentCase(r.id)
                      setVersion((v) => v + 1)
                      toast.success(t('classroom.reviewPublished'))
                    }}
                    title={t('classroom.reviewPublishHint')}
                  >
                    <BookUp className="size-3.5" aria-hidden />
                    {t('classroom.reviewPublish')}
                  </Button>
                ) : (
                  <Button
                    variant="soft"
                    size="sm"
                    className="h-7 shrink-0 px-2 text-xs"
                    onClick={() => openReview(r)}
                  >
                    {t('classroom.reviewOpen')}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">{t('classroom.reviewNote')}</p>
    </div>
  )
}
