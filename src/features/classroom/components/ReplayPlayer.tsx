import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as THREE from 'three'
import {
  CheckCircle2, CircleDot, Download, FileUp, Pause, Play, Trash2, XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SceneManager } from '@/three/scene/SceneManager'
import type { ClinicalCase } from '@/features/atlas/cases'
import type { RoomRole } from '@/lib/classroomTransport'
import {
  type RecordedSession, type SessionEvent, sessionDurationMs, sessionEventsBetween, sessionStateAt,
} from '@/lib/sessionRecorder'
import { cn } from '@/lib/utils'

/**
 * ReplayPlayer — CLASS-REPLAY: the asynchronous classroom mode. The
 * presenter records a live session (phase changes, the staged case,
 * structure focuses, laser pointers, shared pins, periodic camera
 * snapshots — see src/lib/sessionRecorder.ts); the recording is one
 * portable JSON file the teacher distributes. This player scrubs its
 * timeline (play/pause, 0.5–2×), re-renders the phase banner, restores
 * the camera poses (mgr.restoreView) and pulses the focused structures
 * on the shared 3D stage — and the optional overlay quiz pauses at every
 * diagnose phase and asks the SAME MCQ, grading SM-2 + the local ledger
 * (never broadcast).
 */

/** The playback tick (ms of wall clock per interval beat). */
const TICK_MS = 120

export function ReplayPlayer({
  role,
  sessions,
  recording,
  onToggleRecord,
  onDelete,
  onExport,
  onImport,
  mgrRef,
  cases,
  onQuizGraded,
}: {
  role: RoomRole
  sessions: RecordedSession[]
  recording: boolean
  onToggleRecord: () => void
  onDelete: (at: number) => void
  onExport: (s: RecordedSession) => void
  onImport: (file: File) => void
  /** the shared 3D stage's manager (camera restores + pulses). */
  mgrRef: React.RefObject<SceneManager | null>
  cases: ClinicalCase[]
  /** grades one overlay-quiz answer: SM-2 + the local ledger (no
   *  broadcast). Returns whether the pick was correct. */
  onQuizGraded: (caseId: string, pick: number) => boolean
}) {
  const { t } = useTranslation()
  const [selAt, setSelAt] = useState<number | null>(null)
  const [playhead, setPlayhead] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [bannerPhase, setBannerPhase] = useState<string>('')
  const [overlayQuiz, setOverlayQuiz] = useState(true)
  const [quiz, setQuiz] = useState<{ caseId: string; pick: number | null; correct: boolean } | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const playheadRef = useRef(0)
  playheadRef.current = playhead

  const session = useMemo(
    () => sessions.find((s) => s.meta.at === selAt) ?? sessions[0] ?? null,
    [sessions, selAt],
  )
  const duration = useMemo(() => (session != null ? sessionDurationMs(session) : 0), [session])
  const quizCase = useMemo(
    () => (quiz != null ? cases.find((c) => c.id === quiz.caseId) ?? null : null),
    [quiz, cases],
  )

  /** Apply one timeline event to the stage + the banner. */
  const applyEvent = useCallback(
    (e: SessionEvent, allowQuiz: boolean) => {
      if (e.t === 'phase') {
        setBannerPhase(e.phase)
        // the overlay quiz: the diagnose pause asks the same MCQ the room
        // asked at that moment (the timeline's current case)
        if (e.phase === 'diagnose' && allowQuiz && session != null) {
          const state = sessionStateAt(session, e.at - session.meta.at)
          if (state.caseId.length > 0) {
            setQuiz({ caseId: state.caseId, pick: null, correct: false })
            setPlaying(false)
          }
        }
      } else if (e.t === 'camera') {
        const m = mgrRef.current
        if (m != null) {
          m.restoreView({
            position: new THREE.Vector3(e.view.position[0], e.view.position[1], e.view.position[2]),
            target: new THREE.Vector3(e.view.target[0], e.view.target[1], e.view.target[2]),
          })
        }
      } else if (e.t === 'focus' || e.t === 'laser' || e.t === 'pin') {
        mgrRef.current?.pulse(e.sid, 900)
      }
    },
     
    [session, mgrRef],
  )

  // the playback loop: advance the playhead, apply the events it crosses
  useEffect(() => {
    if (!playing || session == null || quiz != null) return
    const id = setInterval(() => {
      const prev = playheadRef.current
      const next = Math.min(duration, prev + TICK_MS * speed)
      const due = sessionEventsBetween(session, prev, next)
      for (const e of due) applyEvent(e, overlayQuiz)
      setPlayhead(next)
      if (next >= duration) setPlaying(false)
    }, TICK_MS)
    return () => clearInterval(id)
  }, [playing, session, speed, duration, overlayQuiz, quiz, applyEvent])

  /** Seek the scrub bar: restore the state at the offset (banner +
   *  camera) without pulsing or re-quizzing. */
  const seek = (ms: number) => {
    if (session == null) return
    setPlayhead(ms)
    playheadRef.current = ms
    const state = sessionStateAt(session, ms)
    setBannerPhase(state.phase)
    const m = mgrRef.current
    if (m != null && state.view != null) {
      m.restoreView({
        position: new THREE.Vector3(...state.view.position),
        target: new THREE.Vector3(...state.view.target),
      })
    }
  }

  const answerQuiz = (pick: number) => {
    if (quiz == null || quizCase == null || quiz.pick != null) return
    const correct = onQuizGraded(quiz.caseId, pick)
    setQuiz({ ...quiz, pick, correct })
  }

  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="classroom-replay">
      <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
        <CircleDot className={cn('size-3.5', recording ? 'animate-pulse text-accent' : 'text-primary')} aria-hidden />
        {t('classroom.replayTitle')}
      </p>

      {/* the presenter's recorder */}
      {role === 'presenter' && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={recording ? 'default' : 'outline'}
            size="sm"
            className="gap-1.5"
            onClick={onToggleRecord}
            title={t('classroom.replayRecordHint')}
          >
            <CircleDot className="size-3.5" aria-hidden />
            {recording ? t('classroom.replayStop') : t('classroom.replayRecord')}
          </Button>
          <span className="text-[0.6875rem] leading-relaxed text-ink-faint">
            {recording ? t('classroom.replayRecordingHint') : t('classroom.replayRecordHint')}
          </span>
        </div>
      )}

      {/* the session library */}
      {sessions.length === 0 ? (
        <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t('classroom.replayEmpty')}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="rounded-lg border border-line bg-surface px-2 py-1.5 text-xs font-semibold"
            value={session?.meta.at ?? ''}
            aria-label={t('classroom.replayPick')}
            onChange={(e) => {
              setPlaying(false)
              setQuiz(null)
              setSelAt(Number(e.target.value))
              seek(0)
            }}
          >
            {sessions.map((s) => (
              <option key={s.meta.at} value={s.meta.at}>
                {s.meta.title.length > 0 ? s.meta.title : t('classroom.replayUntitled')} ·{' '}
                {new Date(s.meta.at).toLocaleDateString()} · {Math.round(s.meta.durationMs / 1000)}s
              </option>
            ))}
          </select>
          {session != null && (
            <>
              <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => onExport(session)}>
                <Download className="size-3.5" aria-hidden />
                {t('classroom.replayExport')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => {
                  setPlaying(false)
                  setQuiz(null)
                  setSelAt(null)
                  onDelete(session.meta.at)
                }}
              >
                <Trash2 className="size-3.5" aria-hidden />
                {t('classroom.replayDelete')}
              </Button>
            </>
          )}
        </div>
      )}

      {/* the import (a shared file from the teacher) */}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file != null) onImport(file)
          e.target.value = ''
        }}
      />
      <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => fileRef.current?.click()}>
        <FileUp className="size-3.5" aria-hidden />
        {t('classroom.replayImport')}
      </Button>

      {/* the player */}
      {session != null && (
        <div className="grid gap-2 rounded-xl border border-line bg-surface px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="soft"
              size="sm"
              className="h-8 gap-1 px-2.5"
              disabled={quiz != null}
              onClick={() => setPlaying((p) => !p)}
              title={t('classroom.replayPlayHint')}
            >
              {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
              {playing ? t('classroom.replayPause') : t('classroom.replayPlay')}
            </Button>
            <select
              className="rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs font-bold"
              value={speed}
              aria-label={t('classroom.replaySpeed')}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              {[0.5, 1, 1.5, 2].map((s) => (
                <option key={s} value={s}>
                  {t('classroom.replaySpeedValue', { speed: s })}
                </option>
              ))}
            </select>
            <span className="ml-auto font-mono text-xs font-bold tabular-nums text-ink-soft">
              {t('classroom.replayClock', { now: Math.round(playhead / 1000), total: Math.ceil(duration / 1000) })}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            step={100}
            value={playhead}
            aria-label={t('classroom.replayScrub')}
            onChange={(e) => {
              setPlaying(false)
              seek(Number(e.target.value))
            }}
            className="h-1.5 w-full accent-[color:var(--primary)]"
          />
          {bannerPhase.length > 0 && (
            <p className="m-0 text-xs font-bold uppercase tracking-wider text-primary" data-testid="classroom-replay-phase">
              {t(`classroom.phase.${bannerPhase}`, { defaultValue: bannerPhase })}
            </p>
          )}
          <label className="flex items-center gap-1.5 text-[0.6875rem] font-semibold text-ink-soft">
            <input
              type="checkbox"
              checked={overlayQuiz}
              onChange={(e) => setOverlayQuiz(e.target.checked)}
              className="accent-[color:var(--primary)]"
            />
            {t('classroom.replayQuizToggle')}
          </label>

          {/* the overlay quiz — the same MCQ the room asked, graded
              locally (SM-2 + the ledger, never broadcast) */}
          {quiz != null && quizCase != null && (
            <div className="grid gap-2 rounded-xl border border-primary/40 bg-primary-soft/30 px-3 py-2.5">
              <p className="m-0 text-sm font-bold text-ink">{quizCase.question}</p>
              <div className="grid gap-1.5">
                {quizCase.options.map((o, i) => {
                  const picked = quiz.pick === i
                  const revealed = quiz.pick != null
                  const isAnswer = i === quizCase.answer
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={revealed}
                      onClick={() => answerQuiz(i)}
                      className={cn(
                        'flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition-colors',
                        revealed && isAnswer && 'border-primary bg-primary-soft/60 text-primary',
                        revealed && picked && !isAnswer && 'border-accent bg-amber-soft/50 text-amber',
                        !revealed && 'border-line bg-surface hover:border-primary',
                      )}
                    >
                      <span className="min-w-0 flex-1">{o}</span>
                      {revealed && isAnswer && <CheckCircle2 className="size-4 shrink-0" aria-hidden />}
                      {revealed && picked && !isAnswer && <XCircle className="size-4 shrink-0" aria-hidden />}
                    </button>
                  )
                })}
              </div>
              {quiz.pick != null && (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="m-0 text-xs font-bold text-ink-soft">
                    {quiz.correct ? t('classroom.replayQuizCorrect') : t('classroom.replayQuizWrong')}
                  </p>
                  <Button variant="soft" size="sm" className="h-7 px-2 text-xs" onClick={() => setQuiz(null)}>
                    {t('classroom.replayQuizContinue')}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">{t('classroom.replayNote')}</p>
    </div>
  )
}
