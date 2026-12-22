import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight, Download, RefreshCw, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { CASES } from '@/features/atlas/cases'
import { loadAuthoredCases } from '@/features/atlas/authoredCases'
import { downloadTextFile } from '@/lib/srsExport'
import { listLedger, subscribeLedger, type LedgerRow } from '@/lib/ledger'
import { structureByIdGlobal } from '@/content/loader'
import { useProgressStore } from '@/stores/progress'
import type { RoomRole } from '@/lib/classroomTransport'
import { TutoringMatch, type TutoringPair } from '@/lib/tutoringMatch'

/**
 * TutoringPanel — CLASS-TUTOR: the anonymous peer-tutoring matchmaker over
 * the shared grade ledger (+ this device's own mastery store). The pure
 * matcher (src/lib/tutoringMatch.ts) pairs seats with COMPLEMENTARY gaps
 * — A strong exactly where B is weak — maximizing mutual gain; the panel
 * renders anonymous handles ("Tutor 1", "Tutor 2"), the teach/learn topic
 * areas, a shuffle, and a CSV export for the presenter. Everything is
 * computed locally on this device — stated honestly in the panel.
 */

export function TutoringPanel({ role, mySeat }: { role: RoomRole; mySeat: string }) {
  const { t } = useTranslation()
  const [rows, setRows] = useState<LedgerRow[]>([])
  const [seed, setSeed] = useState(0)

  useEffect(() => {
    const stop = subscribeLedger((next) => setRows(next))
    void listLedger().then(setRows).catch(() => undefined)
    return stop
  }, [])

  /** caseId → system, from the case bank (staged + authored bundles). */
  const systemOf = useMemo(() => {
    const byId = new Map<string, string>()
    for (const c of [...CASES, ...loadAuthoredCases()]) byId.set(c.id, c.system)
    return (caseId: string) => byId.get(caseId) ?? null
  }, [])

  /** This device's own mastery, folded into the matcher as extra answers
   *  for THIS seat (the progress store is per-structure; the global
   *  structure index resolves each sid's system). */
  const masteryInput = useMemo(() => {
    const mastery = useProgressStore.getState().mastery
    const bySystem: Record<string, { correct: number; answered: number }> = {}
    for (const [sid, entry] of Object.entries(mastery)) {
      const system = structureByIdGlobal(sid)?.system
      if (system == null) continue
      const agg = bySystem[system] ?? { correct: 0, answered: 0 }
      agg.answered += entry.seen
      agg.correct += entry.correct
      bySystem[system] = agg
    }
    return { [mySeat.length > 0 ? mySeat : 'me']: bySystem }
  }, [mySeat])

  const pairs = useMemo(
    () => TutoringMatch(rows, masteryInput, seed, systemOf),
    [rows, masteryInput, seed, systemOf],
  )
  // a follower only ever sees THEIR OWN matches, anonymously
  const myPairs = useMemo(
    () => pairs.filter((p) => p.a.seat === mySeat || p.b.seat === mySeat),
    [pairs, mySeat],
  )
  const shown = role === 'presenter' ? pairs : myPairs

  const exportCsv = () => {
    const esc = (v: string) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
    const lines = ['Handle,Teaches,Learns,Gain']
    for (const p of pairs) {
      lines.push(
        [
          esc(`${p.a.handle} + ${p.b.handle}`),
          esc(p.a.teach.join('; ')),
          esc(p.b.teach.join('; ')),
          p.gain.toFixed(3),
        ].join(','),
      )
    }
    downloadTextFile('tutoring-matches.csv', `${lines.join('\n')}\n`)
    toast.success(t('classroom.tutoringExported', { count: pairs.length }))
  }

  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="classroom-tutoring">
      <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
        <ArrowLeftRight className="size-3.5 text-primary" aria-hidden />
        {t('classroom.tutoringTitle')}
      </p>
      {shown.length === 0 ? (
        <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
          {role === 'presenter' ? t('classroom.tutoringEmpty') : t('classroom.tutoringFindEmpty')}
        </p>
      ) : (
        <ul className="m-0 grid list-none gap-1.5 p-0">
          {shown.map((p) => (
            <li
              key={`${p.a.handle}-${p.b.handle}`}
              className="grid gap-1 rounded-xl border border-line bg-surface px-2.5 py-2"
            >
              <PairRow pair={p} mySeat={mySeat} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => setSeed(Date.now() & 0xffff)}>
          <RefreshCw className="size-3.5" aria-hidden />
          {t('classroom.tutoringShuffle')}
        </Button>
        {role === 'presenter' && (
          <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={exportCsv}>
            <Download className="size-3.5" aria-hidden />
            {t('classroom.tutoringExport')}
          </Button>
        )}
      </div>
      <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
        {t('classroom.tutoringNote')}
      </p>
    </div>
  )
}

/** One anonymous pair row: the handles, the teach/learn topics, the gain. */
function PairRow({ pair, mySeat }: { pair: TutoringPair; mySeat: string }) {
  const { t } = useTranslation()
  const side = (s: { handle: string; teach: string[]; learn: string[]; seat: string }) => {
    const mine = s.seat === mySeat
    return (
      <div className="grid gap-0.5">
        <p className="m-0 flex items-center gap-1.5 text-xs font-black text-ink">
          <Users className="size-3 text-ink-faint" aria-hidden />
          {s.handle}
          {mine && (
            <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[0.5625rem] font-black text-primary">
              {t('classroom.tutoringYou')}
            </span>
          )}
        </p>
        {s.teach.length > 0 && (
          <p className="m-0 text-[0.625rem] leading-relaxed text-ink-soft">
            <span className="font-bold text-primary">{t('classroom.tutoringTeaches')}:</span> {s.teach.join(' · ')}
          </p>
        )}
        {s.learn.length > 0 && (
          <p className="m-0 text-[0.625rem] leading-relaxed text-ink-soft">
            <span className="font-bold text-accent">{t('classroom.tutoringLearns')}:</span> {s.learn.join(' · ')}
          </p>
        )}
      </div>
    )
  }
  return (
    <>
      {side(pair.a)}
      <p className="m-0 text-[0.5625rem] font-black uppercase tracking-widest text-ink-faint">
        {t('classroom.tutoringPairGain', { gain: pair.gain.toFixed(2) })}
      </p>
      {side(pair.b)}
    </>
  )
}
