import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ClipboardCheck, X } from 'lucide-react'
import { SpeakButton } from '@/components/common/SpeakButton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { swalScore } from '@/lib/swal'
import type { SimSelfCheck } from '@/types/content'
import { useProgressStore } from '@/stores/progress'
import { cn } from '@/lib/utils'

/**
 * SelfCheck — the 2–3 parameter-linked questions that close a lab. Answers
 * reveal a teaching explanation, feed the notebook and nudge mastery — on
 * the engraved al-lab-card instrument chrome at compact 16px padding.
 */
export function SelfCheck({
  topic,
  questions,
  onAnswer,
}: {
  topic: string
  questions: SimSelfCheck[]
  onAnswer?: (q: SimSelfCheck, chosen: number, correct: boolean) => void
}) {
  const { t } = useTranslation()
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const addResult = useProgressStore((s) => s.addResult)

  const answered = questions?.filter((q) => answers[q.id] != null).length ?? 0
  const correct = questions?.filter((q) => answers[q.id] === q.answer).length ?? 0

  // the closing score — one themed SweetAlert the moment the last question
  // commits (fires once; the inline summary stays for later re-reads)
  useEffect(() => {
    if (!questions || questions.length === 0 || answered !== questions.length) return
    void swalScore(
      correct === questions.length ? t('physio.selfCheckPerfect') : t('physio.selfCheckDone'),
      `<b>${correct} / ${questions.length}</b>`,
      // SWAL-I18N: the closing button reads the live UI dictionary too
      t('common.ok'),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered])

  if (!questions || questions.length === 0) return null

  return (
    <section
      className="al-lab-card rounded-2xl p-4"
      aria-label={t('physio.selfCheck')}
    >
      <h3 className="flex items-center gap-2 text-[0.8125rem] font-bold uppercase tracking-wider text-ink-faint">
        <ClipboardCheck className="size-4 text-primary" />
        {t('physio.selfCheck')}
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="ml-auto cursor-help font-mono text-[0.8125rem] normal-case text-primary">
              {correct}/{questions.length}
            </span>
          </TooltipTrigger>
          <TooltipContent>{t('physio.selfCheckScoreHint')}</TooltipContent>
        </Tooltip>
      </h3>
      <p className="pt-1 text-[0.75rem] text-ink-faint">{t('physio.selfCheckHint')}</p>

      <div className="grid gap-3 pt-2.5">
        {questions.map((q, qi) => {
          const picked = answers[q.id]
          const revealed = picked != null
          return (
            <div key={q.id} className="grid gap-2">
              <p className="flex items-start gap-2 text-sm font-semibold leading-snug text-ink">
                <span className="grid size-5 shrink-0 place-items-center rounded-lg bg-primary-soft text-[0.6875rem] font-black text-primary">
                  {qi + 1}
                </span>
                {q.question.en}
                <SpeakButton
                  id={`selfcheck-${topic}-${q.id}`}
                  text={q.question.en}
                  size="sm"
                  className="ml-auto"
                />
              </p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {q.options.en.map((opt, i) => {
                  const isCorrect = i === q.answer
                  const isPicked = picked === i
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={revealed}
                      onClick={() => {
                        setAnswers((a) => ({ ...a, [q.id]: i }))
                        // QUIZ-07: one consistent composite grammar —
                        // selfcheck:<topic>:<qid> — which the progress page's
                        // resolver splits on exactly this shape (legacy
                        // hyphen keys still prettify gracefully there)
                        addResult(`selfcheck:${topic}:${q.id}`, i === q.answer)
                        onAnswer?.(q, i, i === q.answer)
                      }}
                      className={cn(
                        'flex items-start gap-2 rounded-xl border px-3 py-2 text-left text-[0.8125rem] font-semibold leading-snug transition-colors',
                        !revealed && 'border-line hover:border-primary hover:bg-primary-soft/40',
                        revealed && isCorrect && 'border-primary bg-primary-soft text-primary',
                        revealed && !isCorrect && isPicked && 'border-danger/60 bg-accent-soft text-accent',
                        revealed && !isCorrect && !isPicked && 'border-line opacity-55',
                      )}
                    >
                      {revealed && isCorrect && <Check className="mt-0.5 size-3.5 shrink-0" />}
                      {revealed && !isCorrect && isPicked && <X className="mt-0.5 size-3.5 shrink-0" />}
                      <span className="min-w-0">{opt}</span>
                    </button>
                  )
                })}
              </div>
              {revealed && (
                <p className="rounded-xl bg-bg-soft/70 p-3 text-[0.8125rem] leading-relaxed text-ink-soft">
                  <span className="font-bold text-ink">{t('quiz.why')} </span>
                  {q.explanation.en}
                </p>
              )}
            </div>
          )
        })}
      </div>
      {answered === questions.length && (
        <p className="pt-3 text-center text-[0.8125rem] font-bold text-primary" aria-live="polite">
          {correct === questions.length ? t('physio.selfCheckPerfect') : t('physio.selfCheckDone')}
        </p>
      )}
    </section>
  )
}
