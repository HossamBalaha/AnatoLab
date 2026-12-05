import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import qrcode from 'qrcode-generator'
import {
  ArrowLeft, BookOpen, CheckCircle2, Copy, GraduationCap, Link2, LogOut, Play, QrCode,
  Radio, RefreshCw, Trash2, Upload, UserPlus, Users, XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { LedgerPanel } from '@/components/common/LedgerPanel'
import { PagePrintButton } from '@/components/common/PagePrint'
import { CASES, type ClinicalCase } from '@/features/atlas/cases'
import { loadAuthoredCases } from '@/features/atlas/authoredCases'
import {
  appendLedgerRow, clearRoster, loadRoster, parseRosterCsv,
  saveRoster, type LedgerRow, type RosterEntry,
} from '@/lib/classRoster'
import { appendLedgerRowAsync } from '@/lib/ledger'
import {
  buildJoinLink, detectClassroomServer, joinLinkOrigin, normalizeRelayUrl, openRoomChannel,
  readRelayUrl, resolveRoomRelay, saveRelayUrl, type ClassroomServerInfo,
  type RoomMessage, type RoomPhase, type RoomRole, type RoomTransport,
} from '@/lib/classroomTransport'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

/**
 * ClassroomPage — CLASS-01 + CLASS-WS-01: "present-this-case" live sessions
 * with a class code, built on the existing case engine (cases.ts + the
 * authored bundles) and the instructor affordances.
 *
 * The presenter opens a room (a six-letter class code) and drives ONE case
 * through its phases — brief → localize → reveal → trace → diagnose →
 * done; every follower joined to the same code receives the case and the
 * phase changes live. Students answer the diagnosis in the room; the
 * presenter's tally counts the picks live.
 *
 * Transport (see src/lib/classroomTransport.ts): same-browser rooms ride
 * the BroadcastChannel under the code's own channel name; REAL
 * multi-device rooms ride a WebSocket relay (`node tools/classroom-relay.mjs`,
 * URL pasted into the relay field and remembered). The transport stamps
 * the room code on every outgoing message itself, so the old join bug —
 * a follower's `hello` posted with the stale empty code and silently
 * dropped by the presenter's code filter, leaving the roster frozen at 0
 * and the follower on "waiting for the presenter" forever — is
 * structurally impossible. The presenter now also answers every `hello`
 * with a full `welcome` state sync (even from the lobby, before any case
 * is staged), broadcasts a presence beacon every 12 s and re-syncs the
 * roster to late joiners, and `bye`/`close` keep the roster honest when
 * seats leave. Nothing is stored anywhere except the local grade ledger.
 */

/** The phase machine the live session walks (the case engine's own moves). */
type Phase = RoomPhase
const PHASES: readonly Phase[] = ['lobby', 'brief', 'localize', 'reveal', 'trace', 'diagnose', 'done']

/** A six-letter class code (confusable glyphs removed). */
function makeCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)]
  return out
}

export function ClassroomPage() {
  const { t } = useTranslation()

  // the session state — role + code
  const [role, setRole] = useState<'none' | RoomRole>('none')
  const [code, setCode] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [seat, setSeat] = useState<string>('')
  const [phase, setPhase] = useState<Phase>('lobby')
  const [caseId, setCaseId] = useState<string | null>(null)
  const [students, setStudents] = useState<string[]>([])
  const [tally, setTally] = useState<Record<number, number>>({})
  const [myPick, setMyPick] = useState<number | null>(null)
  const [closed, setClosed] = useState(false)
  // which transport carries this room (local BroadcastChannel / remote relay)
  const [transportKind, setTransportKind] = useState<'local' | 'remote'>('local')
  // the follower's live presence verdict: has ANY presenter message arrived?
  const [presenterFound, setPresenterFound] = useState(false)
  // how long the follower has been waiting for the presenter (CLASS-TUTOR)
  const [waitSeconds, setWaitSeconds] = useState(0)
  // the relay URL for real multi-device rooms (persisted; '' = local mode)
  const [relayUrl, setRelayUrl] = useState(() => readRelayUrl())
  // CLASS-RELAY-AUTO: the site's own classroom server — undefined while
  // the detection probe runs, null when this origin carries none (a static
  // deploy), the discovery payload when it does (the dev/preview/desktop
  // servers all mount it, so multi-device rooms need nothing typed by
  // anyone: no relay URL, no IP, no port)
  const [serverInfo, setServerInfo] = useState<ClassroomServerInfo | null | undefined>(undefined)
  // which relay carries the open room: 'auto' (this site's own classroom
  // server), 'manual' (an advanced custom relay) or 'none' (same-browser)
  const [relaySource, setRelaySource] = useState<'auto' | 'manual' | 'none'>('none')
  // the QR join-link dialog (the presenter projects it; the class scans)
  const [qrOpen, setQrOpen] = useState(false)
  // the join link pre-filled from a shared ?join=CODE URL (students open
  // the presenter's link; the code arrives pre-typed)
  const [searchParams, setSearchParams] = useSearchParams()
  const joinParam = (searchParams.get('join') ?? '').trim().toUpperCase().replace(/\s+/g, '')

  // ROSTER-01: the instructor's imported roster — read from the device so
  // BOTH tabs of the room (same browser) resolve the same name list; in
  // remote rooms the presenter's roster broadcast keeps every device in sync
  const [roster, setRoster] = useState<RosterEntry[]>(() => loadRoster())
  const rosterFileRef = useRef<HTMLInputElement | null>(null)
  // ROSTER-MANUAL-ADD: the Add Student dialog — the instructor without a CSV
  // types names straight into the roster (the requested popup modal)
  const [addOpen, setAddOpen] = useState(false)
  const [addName, setAddName] = useState('')
  const [addId, setAddId] = useState('')
  const [addEmail, setAddEmail] = useState('')
  // the follower's chosen identity from the roster (free names still work)
  const [myName, setMyName] = useState('')

  const transportRef = useRef<RoomTransport | null>(null)
  // T-FRESH: the room handler reads translations through this ref, so a
  // mid-room language switch still toasts in the CURRENT language (the
  // open-time closure used to freeze the first render's locale forever).
  const tRef = useRef(t)
  tRef.current = t
  // the late-joiner catch-up and the welcome beacon read these through
  // fresh refs — a handler closure must never see stale React state
  const caseIdRef = useRef<string | null>(null)
  const phaseRef = useRef<Phase>('lobby')
  const studentsRef = useRef<string[]>([])
  const rosterRef = useRef<RosterEntry[]>([])
  const roleRef = useRef<'none' | RoomRole>('none')
  const seatRef = useRef<string>('')
  // JOIN-ROBUST: the follower's presenter-liveness clock — every presenter
  // message (beacon welcome, case, phase) refreshes it; the watchdog below
  // flips presenterFound back OFF when it goes silent, so a presenter tab
  // that dies WITHOUT clicking "Close room" still ends the wait honestly
  const lastBeaconRef = useRef<number>(0)
  // JOIN-ROBUST: the presenter's per-seat liveness — hello heartbeats refresh
  // it and the TTL sweep prunes seats that went silent (a crashed follower
  // tab no longer freezes its seat on the roster forever)
  const seatSeenRef = useRef<Map<string, number>>(new Map())
  // TALLY-DEDUPE: seat → the pick it already cast for the CURRENT case —
  // a follower that leaves and rejoins (or a duplicated tab) must never
  // inflate the room's live tally; reset whenever a new case is staged.
  const pickersRef = useRef<Map<string, number>>(new Map())
  caseIdRef.current = caseId
  phaseRef.current = phase
  studentsRef.current = students
  rosterRef.current = roster
  roleRef.current = role
  seatRef.current = seat
  const allCases = useMemo(() => [...CASES, ...loadAuthoredCases()], [])
  const liveCase = caseId != null ? allCases.find((c) => c.id === caseId) ?? null : null

  // CLASS-RELAY-AUTO: probe this origin's own classroom server once per
  // mount (short timeout; cached per origin by the transport module, so
  // navigation back and forth never re-probes)
  useEffect(() => {
    let alive = true
    void detectClassroomServer().then((info) => {
      if (alive) setServerInfo(info)
    })
    return () => {
      alive = false
    }
  }, [])

  // the shareable join link — the room code riding the app URL, so a
  // student opens it, picks their name and presses Join. A presenter
  // browsing at localhost shares the host's LAN address (from the server
  // discovery) instead — localhost would only reach the presenter's own
  // machine. Rebuilt live: the link follows the room code and the LAN
  // addresses whenever either changes.
  const joinLink = useMemo(() => {
    if (code.length === 0) return ''
    const origin = joinLinkOrigin(
      typeof location !== 'undefined' ? location.origin : '',
      typeof location !== 'undefined' ? location.hostname : '',
      serverInfo?.addresses ?? [],
    )
    return buildJoinLink(origin, code)
  }, [code, serverInfo])

  // the QR join-link plate (SVG from the qrcode-generator engine; white
  // quiet zone comes from the card around it)
  const qrSvg = useMemo(() => {
    if (joinLink.length === 0) return ''
    try {
      const qr = qrcode(0, 'M')
      qr.addData(joinLink)
      qr.make()
      return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true })
    } catch {
      return ''
    }
  }, [joinLink])

  // CLASS-RELAY-AUTO: a shared join link pre-fills the code field (the
  // pre-fill is a local nicety — the Join button stays manual so the
  // student picks their seat name first)
  useEffect(() => {
    if (joinParam.length === 6) setJoinCode(joinParam)
  }, [joinParam])

  /** CLASS-RELAY-AUTO: re-probe this origin's classroom server (the Check
   *  again button) — a fresh detection with the probe cache busted. */
  const recheckServer = () => {
    setServerInfo(undefined)
    void detectClassroomServer({ bust: true }).then((info) => {
      setServerInfo(info)
      if (info != null) toast.success(t('classroom.serverOn'))
      else toast.info(t('classroom.serverOff'))
    })
  }

  /** Post a message on the room's channel — the TRANSPORT stamps the room
   *  code (never React state), so no caller can ever ship a stale code. */
  const post = (msg: Omit<RoomMessage, 'code' | 'role'>) => {
    transportRef.current?.post(msg)
  }

  /** The full-state welcome a presenter answers every hello with — and the
   *  presence beacon it repeats while the room is open, so any follower
   *  (late joiner, reconnect, relay restart) syncs without a round trip. */
  const postWelcome = () => {
    post({
      kind: 'welcome',
      phase: phaseRef.current,
      caseId: caseIdRef.current,
      students: studentsRef.current,
      roster: rosterRef.current,
    })
  }

  /** Read the relay field's CURRENT value at open/join time — a typed but
   *  not-yet-applied URL used to be silently ignored for the room being
   *  opened (the stale `relayUrl` state decided), so the room opened local
   *  even with a relay showing in the field. The field is normalized,
   *  persisted and applied to the room being opened, synchronously. */
  const syncRelayField = (): string => {
    const input = document.getElementById('al-class-relay') as HTMLInputElement | null
    const raw = input ? input.value : relayUrl
    if (raw.trim() === relayUrl) return normalizeRelayUrl(relayUrl)
    const normalized = normalizeRelayUrl(raw)
    if (raw.trim().length > 0 && normalized.length === 0) {
      toast.error(tRef.current('classroom.relayBadUrl'))
      return ''
    }
    saveRelayUrl(normalized)
    setRelayUrl(normalized)
    return normalized
  }

  /** Open the room's channel and wire the protocol handlers. CLASS-RELAY-AUTO:
   *  the relay a room rides is RESOLVED, not typed: the manual field wins
   *  when set (the advanced path), then this site's own classroom server
   *  (auto-detected — the zero-config multi-device default), then the
   *  same-browser channel. */
  const openChannel = async (as: RoomRole, roomCode: string, mySeat?: string) => {
    transportRef.current?.close()
    const manual = syncRelayField()
    const choice = await resolveRoomRelay(manual)
    const source: 'auto' | 'manual' | 'none' =
      choice.mode === 'manual' ? 'manual' : choice.mode === 'auto' ? 'auto' : 'none'
    const transport = openRoomChannel(roomCode, as, {
      relayUrl: choice.mode === 'local' ? '' : choice.url,
      onFallback: () => {
        // the relay never answered — the transport itself swapped to the
        // local same-browser channel; the badge + the toast tell the truth
        // (the auto server failing to answer reads as the site scope, not
        // a config error — a softer, honest message)
        setTransportKind('local')
        setRelaySource('none')
        toast.warning(tRef.current(source === 'auto' ? 'classroom.serverFallback' : 'classroom.relayFallback'))
      },
    })
    transportRef.current = transport
    setTransportKind(transport.kind)
    setRelaySource(source)
    transport.onMessage(handleRoomMessage)
    if (as === 'follower' && mySeat) {
      // the join beat: hello goes out immediately (the transport owns the
      // code, so this can never ship the stale empty code again)
      transport.post({ kind: 'hello', seat: mySeat })
    }
  }

  /** The room protocol — role-aware. Registered once per open channel. */
  const handleRoomMessage = (m: RoomMessage) => {
    if (roleRef.current === 'presenter') {
      // JOIN-ROBUST: a second presenter on the same code is surfaced
      // honestly instead of both silently answering hellos with competing
      // welcomes (the room must have exactly ONE driver)
      if (m.role === 'presenter' && (m.kind === 'welcome' || m.kind === 'case' || m.kind === 'phase')) {
        if (!dualWarnedRef.current) {
          dualWarnedRef.current = true
          toast.warning(t('classroom.dualPresenter'))
        }
        return
      }
      // the presenter collects seats and student picks
      if (m.kind === 'hello' && m.seat) {
        const seatName = m.seat
        // JOIN-ROBUST: every hello refreshes the seat's liveness stamp
        seatSeenRef.current.set(seatName, Date.now())
        setStudents((s) => (s.includes(seatName) ? s : [...s, seatName]))
        studentsRef.current = studentsRef.current.includes(seatName)
          ? studentsRef.current
          : [...studentsRef.current, seatName]
        // the late joiner catches up to the running case + phase + roster
        postWelcome()
      }
      if (m.kind === 'bye' && m.seat) {
        setStudents((s) => s.filter((name) => name !== m.seat))
        studentsRef.current = studentsRef.current.filter((name) => name !== m.seat)
        seatSeenRef.current.delete(m.seat ?? '')
      }
      if (m.kind === 'pick' && m.pick != null && m.seat != null) {
        // TALLY-DEDUPE: the first pick a seat casts for this case counts;
        // duplicates (a leave + rejoin, a duplicated tab) never inflate it
        if (pickersRef.current.has(m.seat)) return
        pickersRef.current.set(m.seat, m.pick)
        setTally((old) => ({ ...old, [m.pick!]: (old[m.pick!] ?? 0) + 1 }))
      }
      if (m.kind === 'roster' && m.roster) {
        // ROSTER-SYNC (the dead 'roster' message finally lands): the
        // imported class list reaches every follower the moment it changes
        // — not 12 s later on the next welcome beacon
        const incoming = m.roster
        setRoster(incoming)
        rosterRef.current = incoming
        if (roleRef.current === 'presenter') saveRoster(incoming)
      }
      if (m.kind === 'close') setClosed(true)
    } else if (roleRef.current === 'follower') {
      // the follower follows the presenter's clock strictly
      if (m.kind === 'welcome') {
        // the presenter answered — the room is alive (and the liveness
        // clock restarts for the watchdog below)
        lastBeaconRef.current = Date.now()
        setPresenterFound(true)
        setPresenterLost(false)
        if (m.phase) setPhase(m.phase)
        if (m.caseId !== undefined) setCaseId(m.caseId)
        if (m.students) setStudents(m.students)
        // the roster rides the welcome so remote followers see the class
        // list too (and same-browser tabs stay in step)
        if (m.roster && m.roster.length > 0) {
          const incoming = m.roster
          const same =
            rosterRef.current.length === incoming.length &&
            rosterRef.current.every((r, i) => r.id === incoming[i].id && r.name === incoming[i].name)
          // PURE-SETTER: the save side-effect moved out of the updater —
          // StrictMode double-invocation must never write twice
          if (!same) {
            saveRoster(incoming)
            setRoster(incoming)
            rosterRef.current = incoming
          }
        }
      }
      if (m.kind === 'case' && m.caseId) {
        lastBeaconRef.current = Date.now()
        setPresenterFound(true)
        setPresenterLost(false)
        setCaseId(m.caseId)
        // PICK-RESET: a follower's pick belongs to ONE case — every newly
        // staged case re-opens the diagnose buttons (the old flow locked
        // every student out of every case after the first one)
        setMyPick(null)
      }
      if (m.kind === 'phase' && m.phase) {
        lastBeaconRef.current = Date.now()
        setPresenterFound(true)
        setPresenterLost(false)
        setPhase(m.phase)
      }
      // CLOSE-ROOM-GUESTS: the presenter ended the session — every guest is
      // closed OUT of the room entirely (the channel drops, the state resets
      // to the create-or-join landing), with one honest toast, instead of
      // parking them on a dead "room closed" banner they must escape. The
      // guest's graded ledger rows stay behind on the device, as authored.
      if (m.kind === 'close') {
        setClosed(true)
        toast.info(tRef.current('classroom.roomClosedToast', { code: m.code }))
        leave(false)
      }
    }
    // LEDGER-01 + LEDGER-OPFS: every tab in the room — presenter and
    // followers alike — appends the broadcast row to BOTH stores (the
    // classic localStorage copy the legacy grade book reads, and the OPFS
    // shared ledger that syncs across tabs and carries the peer
    // analytics), so the grade book is identical whichever tab reads it
    if (m.kind === 'ledger' && m.row) {
      const row = m.row as LedgerRow
      // both stores take the row; the LedgerPanel (the OPFS view) refreshes
      // itself through its own subscription — no local table state remains
      if (appendLedgerRow(row)) void appendLedgerRowAsync(row)
    }
  }

  // the presenter's presence beacon: a welcome every 12 s keeps late
  // joiners, reconnects and relay restarts self-healing; the follower's
  // hello heartbeat every 15 s keeps the presenter's roster honest when a
  // tab dies mid-room (its seat stops beating and the bye/close path takes it)
  useEffect(() => {
    if (role === 'none') return
    const id = setInterval(() => {
      if (roleRef.current === 'presenter') postWelcome()
      else if (roleRef.current === 'follower' && seat) post({ kind: 'hello', seat, at: Date.now() })
    }, role === 'presenter' ? 12000 : 15000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, seat])

  // JOIN-CATCHUP: a follower that joined BEFORE the presenter opened the
  // room (or while the relay was still connecting) re-announces itself
  // aggressively for the first 12 s — hello every 1.5 s — so the roster
  // updates within seconds instead of waiting for the 15 s heartbeat.
  // The moment the presenter answers (presenterFound), the fast lane stops.
  useEffect(() => {
    if (role !== 'follower' || presenterFound) return
    const fast = setInterval(() => {
      if (roleRef.current === 'follower' && seatRef.current) {
        transportRef.current?.post({ kind: 'hello', seat: seatRef.current, at: Date.now() })
      }
    }, 1500)
    return () => clearInterval(fast)
  }, [role, presenterFound])

  // CLASS-TUTOR: the wait clock — how long the follower has been waiting
  // for the first presenter message (drives the tutored waiting card).
  useEffect(() => {
    if (role !== 'follower' || presenterFound) {
      setWaitSeconds(0)
      return
    }
    setWaitSeconds(0)
    const id = setInterval(() => setWaitSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [role, presenterFound])

  // JOIN-FEEDBACK: the first presenter answer flips presenterFound — a
  // success toast lands the exact moment the room becomes real for the
  // follower (and the study plan's coverage reads the room as joined).
  const wasFoundRef = useRef(false)
  useEffect(() => {
    if (presenterFound && !wasFoundRef.current && role === 'follower') {
      toast.success(t('classroom.joinedToast'))
    }
    wasFoundRef.current = presenterFound
  }, [presenterFound, role, t])

  // TRANSPORT-BADGE-LIVE: the kind is re-read from the live transport
  // every 5 s (the badge used to freeze at open time — a relay that later
  // dropped or fell back to local still claimed 'Relay room')
  useEffect(() => {
    if (role === 'none') return
    const id = setInterval(() => {
      setTransportKind(transportRef.current?.kind ?? 'local')
    }, 5000)
    return () => clearInterval(id)
  }, [role])

  // JOIN-ROBUST (the one-shot dual-presenter warning latch)
  const dualWarnedRef = useRef(false)

  // JOIN-ROBUST: the presenter-loss watchdog — a connected follower that
  // stops hearing the presenter (beacons arrive every 12 s; a relay restart
  // or a presenter crash stops them) flips back to the waiting state with
  // a tutored "presenter lost" card after 40 s of silence instead of
  // pretending the room is still live. Any later beacon re-joins silently.
  const [presenterLost, setPresenterLost] = useState(false)
  const presenterLostRef = useRef(false)
  presenterLostRef.current = presenterLost
  useEffect(() => {
    if (role !== 'follower' || !presenterFound) {
      setPresenterLost(false)
      return
    }
    const id = setInterval(() => {
      // 40 s without ANY presenter message = the presenter is gone (beacons
      // run every 12 s; three missed beats): fall back to the waiting lane
      // (the 1.5 s re-announce fast lane resumes) with the tutored lost card
      if (Date.now() - lastBeaconRef.current > 40000) {
        if (presenterLostRef.current) return
        setPresenterLost(true)
        setPresenterFound(false)
        toast.warning(t('classroom.presenterLost'))
      }
    }, 5000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, presenterFound])

  // JOIN-ROBUST: the presenter's seat-TTL sweep — seats silent for 45 s
  // (their hello heartbeat runs every 15 s; three missed beats) leave the
  // roster, and the survivors re-sync through the next welcome beacon so
  // every remaining tab reads the honest count
  useEffect(() => {
    if (role !== 'presenter') return
    const id = setInterval(() => {
      const now = Date.now()
      const stale: string[] = []
      for (const [seatName, seen] of seatSeenRef.current) {
        if (now - seen > 45000) stale.push(seatName)
      }
      if (stale.length === 0) return
      seatSeenRef.current.forEach((_, seatName) => {
        if (stale.includes(seatName)) seatSeenRef.current.delete(seatName)
      })
      setStudents((s) => s.filter((name) => !stale.includes(name)))
      studentsRef.current = studentsRef.current.filter((name) => !stale.includes(name))
      // the pruned roster rides the next beacon (immediate re-sync)
      postWelcome()
    }, 15000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role])

  // JOIN-ROBUST: page close is honest — a presenter tab that dies (close,
  // reload, crash) broadcasts `close` on pagehide/beforeunload so every
  // follower lands on the room-closed card instead of waiting forever;
  // a follower broadcasts `bye` so the roster updates immediately
  useEffect(() => {
    const farewell = () => {
      if (roleRef.current === 'presenter') transportRef.current?.post({ kind: 'close' })
      else if (roleRef.current === 'follower' && seatRef.current) {
        transportRef.current?.post({ kind: 'bye', seat: seatRef.current })
      }
    }
    window.addEventListener('pagehide', farewell)
    window.addEventListener('beforeunload', farewell)
    return () => {
      window.removeEventListener('pagehide', farewell)
      window.removeEventListener('beforeunload', farewell)
    }
  }, [])

  // close the channel on unmount (followers say bye so the roster updates)
  useEffect(
    () => () => {
      // UNMOUNT-BYE: reads the LIVE seat through the ref — the [] closure
      // used to capture the first render's empty seat, so the bye never
      // fired and the presenter's roster hung on the seat for 45 s
      if (roleRef.current === 'follower' && seatRef.current) {
        transportRef.current?.post({ kind: 'bye', seat: seatRef.current })
      }
      transportRef.current?.close()
    },
    [],
  )

  /** Presenter: create the room. */
  const createRoom = () => {
    const c = makeCode()
    setCode(c)
    setRole('presenter')
    setPhase('lobby')
    setStudents([])
    setTally({})
    setPresenterFound(true)
    void openChannel('presenter', c)
  }

  /** Follower: join an existing room by code. With an imported roster the
   *  follower's seat is their roster name (a select of the class); free
   *  names still work for un-rostered visitors. The code is normalized
   *  (trimmed, upper-cased, spaces stripped) before the 6-glyph check so
   *  pasted codes with stray characters still join. */
  const joinRoom = () => {
    const c = joinCode.trim().toUpperCase().replace(/\s+/g, '')
    if (c.length !== 6) {
      toast.error(t('classroom.codeBad'))
      return
    }
    const chosen = myName.trim()
    const mySeat = chosen.length > 0 ? chosen : `s${Math.floor(Math.random() * 90 + 10)}`
    setCode(c)
    setSeat(mySeat)
    setRole('follower')
    setMyPick(null)
    setPresenterFound(false)
    setWaitSeconds(0)
    // the shared join URL served its purpose (the code is in the field) —
    // clean it so a refresh starts a fresh visit instead of re-joining
    if (searchParams.size > 0) setSearchParams({}, { replace: true })
    void openChannel('follower', c, mySeat)
  }

  /** Remember (or clear) the relay URL for real multi-device rooms. */
  const applyRelay = (raw: string) => {
    const normalized = normalizeRelayUrl(raw)
    if (raw.trim().length > 0 && normalized.length === 0) {
      toast.error(t('classroom.relayBadUrl'))
      return
    }
    saveRelayUrl(normalized)
    setRelayUrl(normalized)
    if (normalized.length > 0) toast.success(t('classroom.relaySaved'))
    else toast.success(t('classroom.relayCleared'))
  }

  /** Presenter: stage a case and open the brief. */
  const startCase = (c: ClinicalCase) => {
    setCaseId(c.id)
    setPhase('brief')
    setTally({})
    // TALLY-DEDUPE: the per-seat pick ledger belongs to ONE case
    pickersRef.current.clear()
    setMyPick(null)
    post({ kind: 'case', caseId: c.id })
    post({ kind: 'phase', phase: 'brief' })
  }

  /** Presenter: advance the room one phase. */
  const nextPhase = () => {
    const i = PHASES.indexOf(phase)
    const next = PHASES[Math.min(PHASES.length - 1, i + 1)] as Phase
    setPhase(next)
    post({ kind: 'phase', phase: next })
    if (next === 'diagnose') setTally({})
  }

  /** Follower: submit the diagnosis pick into the room — and LEDGER-01:
   *  the graded row lands in EVERY tab's ledger (the local append plus the
   *  'ledger' broadcast the recipients append identically), and the OPFS
   *  shared ledger carries it to the peer analytics + instructor export. */
  const submitPick = (i: number) => {
    if (myPick != null || liveCase == null) return
    setMyPick(i)
    post({ kind: 'pick', pick: i, seat })
    const row: LedgerRow = {
      room: code,
      seat,
      caseId: liveCase.id,
      caseTitle: liveCase.title,
      pick: i,
      correct: i === liveCase.answer,
      at: new Date().toISOString(),
    }
    if (appendLedgerRow(row)) void appendLedgerRowAsync(row)
    post({ kind: 'ledger', row })
  }

  /** Leave / close the room. */
  const leave = (asPresenter: boolean) => {
    if (asPresenter) post({ kind: 'close' })
    else if (seat) post({ kind: 'bye', seat })
    transportRef.current?.close()
    transportRef.current = null
    setRole('none')
    setCode('')
    setJoinCode('')
    setPhase('lobby')
    setCaseId(null)
    setStudents([])
    setTally({})
    setMyPick(null)
    setClosed(false)
    setPresenterFound(false)
    setPresenterLost(false)
    // the one-shot dual-presenter warning re-arms for the next room
    dualWarnedRef.current = false
    pickersRef.current.clear()
  }

  const totalPicks = Object.values(tally).reduce((a, b) => a + b, 0)

  // ——— the landing: create or join ———
  if (role === 'none') {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="grid gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
              <Radio className="size-6" aria-hidden />
            </span>
            <div>
              <h1 className="text-2xl font-black tracking-tight">{t('classroom.title')}</h1>
              <p className="text-sm text-ink-soft">{t('classroom.subtitle')}</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-base">
                  <GraduationCap className="size-4 text-primary" aria-hidden />
                  {t('classroom.host')}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                <p className="text-xs leading-relaxed text-ink-soft">{t('classroom.hostDesc')}</p>
                <Button onClick={createRoom} title={t('classroom.openRoomHint')}>{t('classroom.openRoom')}</Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-base">
                  <Users className="size-4 text-primary" aria-hidden />
                  {t('classroom.join')}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                <p className="text-xs leading-relaxed text-ink-soft">{t('classroom.joinDesc')}</p>
                {/* ROSTER-01: the follower's seat is their roster name when the
                    instructor imported a class list — a select of the class */}
                {roster.length > 0 && (
                  <div className="grid gap-1">
                    <label
                      htmlFor="al-class-seat"
                      className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint"
                    >
                      {t('classroom.rosterSeatLabel', { count: roster.length })}
                    </label>
                    <select
                      id="al-class-seat"
                      className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm font-semibold"
                      value={myName}
                      title={t('classroom.rosterSeatHint')}
                      onChange={(e) => setMyName(e.target.value)}
                    >
                      <option value="">{t('classroom.rosterSeatFree')}</option>
                      {roster.map((r) => (
                        <option key={r.id + r.name} value={r.name}>
                          {r.name}
                          {r.email ? ` — ${r.email}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {/* CLASS-RELAY-AUTO: a shared join link (the presenter's Copy
                    link / QR plate) pre-fills the code — the student picks
                    their name and presses Join */}
                {joinParam.length === 6 && (
                  <div className="flex items-start gap-1.5 rounded-xl border border-primary/30 bg-primary-soft/40 px-2.5 py-1.5 text-[0.6875rem] leading-relaxed text-primary">
                    <Link2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <p className="m-0 font-semibold">{t('classroom.joinPrefilled')}</p>
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-sm font-bold uppercase tracking-widest"
                    value={joinCode}
                    maxLength={6}
                    placeholder="••••••"
                    aria-label={t('classroom.codeLabel')}
                    title={t('classroom.codeLabelHint')}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  />
                  <Button onClick={joinRoom} disabled={joinCode.trim().length !== 6} title={t('classroom.joinGoHint')}>
                    {t('classroom.joinGo')}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* CLASS-TUTOR: the how-it-works strip — three numbered steps per
              side (presenter / follower), so a first-time instructor or
              student knows EXACTLY what to do before touching a button. It
              reads like a 30-second orientation, not a manual. */}
          <Card data-testid="classroom-tutor">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5 text-base">
                <GraduationCap className="size-4 text-primary" aria-hidden />
                {t('classroom.tutorTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3">
                <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
                  <GraduationCap className="size-3.5 text-primary" aria-hidden />
                  {t('classroom.tutorHostTitle')}
                </p>
                <ol className="m-0 grid list-decimal gap-1.5 pl-4 text-xs leading-relaxed text-ink-soft">
                  <li>{t('classroom.tutorHost1')}</li>
                  <li>{t('classroom.tutorHost2')}</li>
                  <li>{t('classroom.tutorHost3')}</li>
                </ol>
              </div>
              <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3">
                <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
                  <Users className="size-3.5 text-primary" aria-hidden />
                  {t('classroom.tutorJoinTitle')}
                </p>
                <ol className="m-0 grid list-decimal gap-1.5 pl-4 text-xs leading-relaxed text-ink-soft">
                  <li>{t('classroom.tutorJoin1')}</li>
                  <li>{t('classroom.tutorJoin2')}</li>
                  <li>{t('classroom.tutorJoin3')}</li>
                </ol>
              </div>
              <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint sm:col-span-2">
                {t('classroom.tutorNote')}
              </p>
            </CardContent>
          </Card>

          {/* CLASS-RELAY-AUTO: the multi-device card — the site's own
              classroom server, detected automatically. No relay URLs, no
              IPs, no ports for anyone to know: this site either carries
              the classroom server (dev / preview / desktop serve — every
              room opens multi-device by default, on this origin) or it is
              a static deploy and rooms run same-browser. The manual relay
              survives as the Advanced row for standalone/VPS relays. */}
          <Card data-testid="classroom-server-card">
            <CardContent className="grid gap-2 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {t('classroom.serverTitle')}
                </span>
                <span className="ml-auto flex items-center gap-2">
                  <span
                    data-testid="classroom-server-status"
                    className={cn(
                      'd-inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[0.6875rem] font-bold',
                      serverInfo != null
                        ? 'border-primary/40 bg-primary-soft/60 text-primary'
                        : 'border-line bg-surface-2/60 text-ink-soft',
                    )}
                  >
                    {serverInfo == null ? (
                      <>
                        <RefreshCw className="size-3 animate-spin" aria-hidden />
                        {t('classroom.serverChecking')}
                      </>
                    ) : (
                      <>
                        <span
                          aria-hidden
                          className={cn(
                            'size-2 rounded-full',
                            serverInfo ? 'bg-primary' : 'bg-amber-500',
                          )}
                        />
                        {serverInfo ? t('classroom.serverOn') : t('classroom.serverOff')}
                      </>
                    )}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 px-2"
                    onClick={recheckServer}
                    title={t('classroom.serverCheckHint')}
                  >
                    <RefreshCw className="size-3.5" aria-hidden />
                    <span className="text-xs font-bold">{t('classroom.serverCheck')}</span>
                  </Button>
                </span>
              </div>
              <p className="m-0 text-xs leading-relaxed text-ink-soft">
                {serverInfo != null ? t('classroom.serverOnBody') : t('classroom.serverOffBody')}
              </p>
              <p className="m-0 text-xs leading-relaxed text-ink-faint">{t('classroom.scopeNote')}</p>
              <details className="group rounded-xl border border-line bg-surface/60">
                <summary className="cursor-pointer select-none list-none px-3 py-2 text-xs font-bold text-ink-soft transition-colors hover:text-primary">
                  <span className="d-inline-flex items-center gap-1.5">
                    <Radio className="size-3.5 text-ink-faint" aria-hidden />
                    {t('classroom.advancedTitle')}
                  </span>
                </summary>
                <div className="grid gap-2 border-t border-line px-3 py-3">
                  <label
                    htmlFor="al-class-relay"
                    className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint"
                  >
                    {t('classroom.relayLabel')}
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="al-class-relay"
                      className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
                      placeholder="ws://192.168.1.20:8787"
                      defaultValue={relayUrl}
                      aria-label={t('classroom.relayLabel')}
                      title={t('classroom.relayHint')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') applyRelay((e.target as HTMLInputElement).value)
                      }}
                      onBlur={(e) => {
                        const v = e.target.value
                        if (v.trim() !== relayUrl) applyRelay(v)
                      }}
                    />
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const input = document.getElementById('al-class-relay') as HTMLInputElement | null
                            if (input) applyRelay(input.value)
                          }}
                        >
                          {t('classroom.relayApply')}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p className="font-bold">{t('classroom.relayApply')}</p>
                        <p className="text-[0.6875rem] opacity-80">{t('classroom.relayHint')}</p>
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
                    {t('classroom.relayNote')}
                  </p>
                </div>
              </details>
            </CardContent>
          </Card>
        </div>
      </section>
    )
  }

  // ——— the room ———
  const isPresenter = role === 'presenter'
  const phaseIdx = PHASES.indexOf(phase)

  /** Follower: re-join the same code after the presenter closed the room
   *  (a re-opened room, or the presenter relaunching) — the closed banner
   *  is no longer a dead end that forces a full page reload. */
  const rejoinRoom = () => {
    setClosed(false)
    setPresenterFound(false)
    setPresenterLost(false)
    setWaitSeconds(0)
    setMyPick(null)
    void openChannel('follower', code, seat)
  }

  return (
    <section className="mx-auto max-w-4xl px-4 py-8 sm:px-6" data-testid="classroom-room">
      {/* the room header — a two-band stack (ROOM-HEADER-ROWS): the identity
          band (code, role, transport, presence) and the action band (back,
          print, close) each own their full row, so the six room instruments
          never crowd into one wrapped strip on any viewport. */}
      <div className="grid gap-2 pb-4" data-testid="classroom-room-header">
        {/* band 1 — identity + live status: the code, its copy/share cluster,
            the role badge, the transport badge and the live seat count */}
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-mono text-base tracking-widest">{code}</Badge>
        {/* JOIN-ROBUST: one tap copies the room code — the presenter reads it
            aloud and every student pastes it (no mis-typed glyphs) */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2"
              onClick={() => {
                void navigator.clipboard?.writeText(code).then(() => toast.success(t('classroom.codeCopied')))
              }}
              aria-label={t('classroom.copyCode')}
            >
              <Copy className="size-3.5" aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('classroom.copyCodeHint')}</TooltipContent>
        </Tooltip>
        {/* CLASS-RELAY-AUTO: the presenter's share cluster — one tap copies
            the JOIN LINK (the code riding the app URL, so a student opens
            it and the code arrives typed; the host is the machine's LAN
            address when the presenter browses at localhost), and the QR
            plate projects the same link for cameras. Followers never need
            the code by hand at all. */}
        {isPresenter && joinLink.length > 0 && (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2"
                  onClick={() => {
                    void navigator.clipboard?.writeText(joinLink).then(() =>
                      toast.success(t('classroom.joinLinkCopied')),
                    )
                  }}
                  aria-label={t('classroom.joinLinkCopy')}
                >
                  <Link2 className="size-3.5" aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p className="font-bold">{t('classroom.joinLinkCopy')}</p>
                <p className="max-w-64 break-all text-[0.6875rem] opacity-80">{joinLink}</p>
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2"
                  onClick={() => setQrOpen(true)}
                  aria-label={t('classroom.qrTitle')}
                >
                  <QrCode className="size-3.5" aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('classroom.qrHint')}</TooltipContent>
            </Tooltip>
          </>
        )}
        <Badge variant={isPresenter ? 'default' : 'amber'}>
          {isPresenter ? t('classroom.presenter') : t('classroom.follower')}
        </Badge>
        {/* the transport badge — same-browser rooms vs server rooms */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Badge variant="outline" className="gap-1 font-semibold">
              <Radio className="size-3" aria-hidden />
              {transportKind === 'remote'
                ? relaySource === 'auto'
                  ? t('classroom.transportServer')
                  : t('classroom.transportRemote')
                : t('classroom.transportLocal')}
            </Badge>
          </TooltipTrigger>
          <TooltipContent>
            <p className="font-bold">
              {transportKind === 'remote'
                ? relaySource === 'auto'
                  ? t('classroom.transportServer')
                  : t('classroom.transportRemote')
                : t('classroom.transportLocal')}
            </p>
            <p className="text-[0.6875rem] opacity-80">
              {transportKind === 'remote'
                ? relaySource === 'auto'
                  ? t('classroom.transportServerHint')
                  : t('classroom.transportRemoteHint')
                : t('classroom.transportLocalHint')}
            </p>
          </TooltipContent>
        </Tooltip>
        <span className="flex items-center gap-1 text-xs font-bold text-primary" data-testid="room-seat-count">
          <Users className="size-3.5" aria-hidden />
          {/* the live seat count — the presenter's roster (students) syncs to
              followers through every welcome, so both sides read the SAME
              number; a follower yet to sync shows its own seat only. */}
          {Math.max(students.length, isPresenter ? 0 : 1)} {t('classroom.seats')}
        </span>
        </div>

        {/* band 2 — the room's actions: back to the atlas, the paper record
            (PAGE-PRINT-01: the live room's ledger + phases print → Save as
            PDF), and Close room / Leave pushed to the row's trailing edge */}
        <div className="flex flex-wrap items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                to="/clinical"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
              >
                <ArrowLeft className="size-3.5" aria-hidden />
                {t('classroom.backToAtlas')}
              </Link>
            </TooltipTrigger>
            <TooltipContent>{t('classroom.backToAtlasHint')}</TooltipContent>
          </Tooltip>
          <span className="ml-auto flex flex-wrap items-center gap-2">
            <PagePrintButton />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="sm" onClick={() => leave(isPresenter)}>
                  <LogOut className="size-3.5" aria-hidden />
                  {isPresenter ? t('classroom.closeRoom') : t('classroom.leaveRoom')}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{isPresenter ? t('classroom.closeRoomHint') : t('classroom.leaveRoomHint')}</TooltipContent>
            </Tooltip>
          </span>
        </div>
      </div>

      {/* ——— the roster import (ROSTER-01) — the instructor's class list ——— */}
      {isPresenter && phase === 'lobby' && (
        <Card className="mt-3" data-testid="roster-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5 text-base">
              <BookOpen className="size-4 text-primary" aria-hidden />
              {t('classroom.rosterTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            <p className="text-xs leading-relaxed text-ink-soft">{t('classroom.rosterDesc')}</p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={rosterFileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                aria-hidden
                tabIndex={-1}
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (file == null) return
                  try {
                    const text = await file.text()
                    const entries = parseRosterCsv(text)
                    if (entries.length === 0) {
                      toast.error(t('classroom.rosterEmpty'))
                      return
                    }
                    saveRoster(entries)
                    setRoster(entries)
                    rosterRef.current = entries
                    // ROSTER-SYNC: broadcast the new list so remote followers
                    // can pick their real name too, and every welcome carries it
                    post({ kind: 'roster', roster: entries })
                    postWelcome()
                    toast.success(t('classroom.rosterImported', { count: entries.length }))
                  } catch {
                    toast.error(t('classroom.rosterBadFile'))
                  } finally {
                    e.target.value = ''
                  }
                }}
              />
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    title={t('classroom.rosterImportHint')}
                    onClick={() => rosterFileRef.current?.click()}
                  >
                    <Upload className="size-3.5" aria-hidden />
                    {t('classroom.rosterImport')}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-bold">{t('classroom.rosterImport')}</p>
                  <p className="text-[0.6875rem] opacity-80">{t('classroom.rosterImportHint')}</p>
                </TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    title={t('classroom.rosterAddHint')}
                    onClick={() => {
                      // fresh fields every time the dialog opens
                      setAddName('')
                      setAddId('')
                      setAddEmail('')
                      setAddOpen(true)
                    }}
                  >
                    <UserPlus className="size-3.5" aria-hidden />
                    {t('classroom.rosterAdd')}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-bold">{t('classroom.rosterAdd')}</p>
                  <p className="text-[0.6875rem] opacity-80">{t('classroom.rosterAddHint')}</p>
                </TooltipContent>
              </Tooltip>
              {roster.length > 0 && (
                <>
                  <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-bold text-primary">
                    {t('classroom.rosterCount', { count: roster.length })}
                  </span>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1.5"
                        onClick={() => {
                          clearRoster()
                          setRoster([])
                          rosterRef.current = []
                          setMyName('')
                          // the cleared list rides the room too
                          post({ kind: 'roster', roster: [] })
                          toast.success(t('classroom.rosterCleared'))
                        }}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                        {t('classroom.rosterClear')}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('classroom.rosterClearHint')}</TooltipContent>
                  </Tooltip>
                </>
              )}
            </div>
            {/* ROSTER-MANUAL-ADD: the add-student popup modal — the same
                roster contract the CSV import writes (save + broadcast +
                the room's welcome), one typed student at a time */}
            <Dialog open={addOpen} onOpenChange={setAddOpen}>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-1.5">
                    <UserPlus className="size-4 text-primary" aria-hidden />
                    {t('classroom.rosterAddTitle')}
                  </DialogTitle>
                </DialogHeader>
                <div className="grid gap-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor="al-roster-add-name">{t('classroom.rosterAddName')}</Label>
                    <Input
                      id="al-roster-add-name"
                      value={addName}
                      onChange={(e) => setAddName(e.target.value)}
                      placeholder={t('classroom.rosterAddNamePlaceholder')}
                      autoComplete="off"
                      autoFocus
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="al-roster-add-id">{t('classroom.rosterAddId')}</Label>
                    <Input
                      id="al-roster-add-id"
                      value={addId}
                      onChange={(e) => setAddId(e.target.value)}
                      placeholder={t('classroom.rosterAddIdPlaceholder')}
                      autoComplete="off"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="al-roster-add-email">{t('classroom.rosterAddEmail')}</Label>
                    <Input
                      id="al-roster-add-email"
                      type="email"
                      value={addEmail}
                      onChange={(e) => setAddEmail(e.target.value)}
                      placeholder={t('classroom.rosterAddEmailPlaceholder')}
                      autoComplete="off"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button
                    size="sm"
                    disabled={addName.trim().length === 0}
                    onClick={() => {
                      const name = addName.trim()
                      if (name.length === 0) return
                      // dedupe on the name — the same contract the CSV
                      // import holds (a roster never duplicates a student)
                      if (roster.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
                        toast.error(t('classroom.rosterAddDuplicate', { name }))
                        return
                      }
                      const entry: RosterEntry = {
                        id: addId.trim() || `s${Date.now().toString(36)}`,
                        name,
                        email: addEmail.trim() || undefined,
                      }
                      const next = [...roster, entry]
                      saveRoster(next)
                      setRoster(next)
                      rosterRef.current = next
                      // ROSTER-SYNC: the typed student rides the room like
                      // an import would
                      post({ kind: 'roster', roster: next })
                      postWelcome()
                      toast.success(t('classroom.rosterAddSaved', { name }))
                      setAddOpen(false)
                    }}
                  >
                    <UserPlus className="size-3.5" aria-hidden />
                    {t('classroom.rosterAddSave')}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
            {roster.length > 0 && (
              <p className="al-scroll-soft m-0 max-h-24 overflow-y-auto text-xs leading-relaxed text-ink-faint">
                {roster.slice(0, 40).map((r) => r.name).join(' · ')}
                {roster.length > 40 ? ` +${roster.length - 40}` : ''}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* ——— the shared grade book (LEDGER-01 + the OPFS ledger) moved BELOW
          the room's live flow (LEDGER-PLACE): it sat mid-room between the
          roster and the phase rail, tangling the lesson's running order —
          it now closes the room as its own labeled section. ——— */}

      {closed && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber/40 bg-amber-soft/40 px-3 py-2" role="status">
          <p className="m-0 text-sm font-bold text-amber">{t('classroom.roomClosed')}</p>
          {!isPresenter && (
            <Button variant="outline" size="sm" onClick={rejoinRoom}>
              {t('classroom.rejoin')}
            </Button>
          )}
        </div>
      )}

      {/* ——— the phase rail — the whole room's shared clock ———
          CLASS-STEPPER: the pills carry a real margin band (gap-2.5 +
          breathing padding), the ordinal step number rides inside each
          pill, and every pill is focusable (keyboard + tooltips, not a
          bare span), so the rail reads as the instrument it is. */}
      <div className="flex flex-wrap items-center gap-2.5 px-1 pb-4 pt-2" role="group" aria-label={t('classroom.phases')}>
        {PHASES.slice(1).map((p, i) => {
          const done = phaseIdx > i + 1
          const active = phase === p
          return (
            <Tooltip key={p}>
              <TooltipTrigger asChild>
                <span
                  tabIndex={0}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[0.6875rem] font-black uppercase tracking-wide transition-colors',
                    active && 'border-primary bg-primary-soft text-primary shadow-sm',
                    done && !active && 'border-primary/30 bg-primary-soft/40 text-primary/70',
                    !active && !done && 'border-line bg-surface text-ink-faint',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'grid size-4 place-items-center rounded-full text-[0.5625rem] font-black tabular-nums',
                      active ? 'bg-primary text-primary-ink' : done ? 'bg-primary/30 text-primary' : 'bg-surface-2 text-ink-faint',
                    )}
                  >
                    {i + 1}
                  </span>
                  {t(`classroom.phase.${p}`)}
                </span>
              </TooltipTrigger>
              <TooltipContent>{t(`classroom.phaseHint.${p}`)}</TooltipContent>
            </Tooltip>
          )
        })}
      </div>

      {/* ——— the lobby — the presenter stages a case ——— */}
      {phase === 'lobby' && isPresenter && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('classroom.pickCase')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            <p className="text-xs leading-relaxed text-ink-soft">
              {t('classroom.pickCaseDesc', { bank: allCases.length })}
            </p>
            <ul className="m-0 grid list-none gap-1.5 p-0">
              {allCases.map((c) => (
                <li key={c.id}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => startCase(c)}
                        className="grid w-full gap-0.5 rounded-xl border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary-soft/30"
                      >
                        <span className="text-sm font-bold text-ink">{t(`atlas.case.${c.id}.title`, { defaultValue: c.title })}</span>
                        <span className="flex items-center gap-1.5 text-[0.6875rem] text-ink-faint">
                          <span className="rounded-full bg-surface-2 px-1.5 py-0.5 font-black uppercase tracking-wide">
                            {c.system}
                          </span>
                          <span className="truncate">
                          {c.presentation.length > 90 ? `${c.presentation.slice(0, 90)}…` : c.presentation}
                        </span>
                        </span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>{t('classroom.stageCaseHint')}</TooltipContent>
                  </Tooltip>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {phase === 'lobby' && !isPresenter && (
        <Card data-testid="join-status-card">
          <CardContent className="grid gap-3 p-6 text-center">
            <Radio
              className={cn(
                'mx-auto size-8',
                closed ? 'text-amber' : presenterFound ? 'text-primary' : presenterLost ? 'text-amber' : 'animate-pulse text-primary',
              )}
              aria-hidden
            />
            {/* the follower's live presence verdict — the room closed (the
                rejoin button rides the banner), the presenter answered
                (connected, waiting for the case), went silent mid-room
                (presenter lost — the watchdog caught it), or has not yet
                answered (still looking) */}
            <p className="text-sm font-bold text-ink">
              {closed
                ? t('classroom.roomClosed')
                : presenterFound
                  ? t('classroom.connected')
                  : presenterLost
                    ? t('classroom.presenterLostTitle')
                    : t('classroom.waitingHost')}
            </p>
            <p className="text-xs text-ink-faint">
              {closed
                ? t('classroom.roomClosedDesc')
                : presenterFound
                  ? t('classroom.connectedDesc')
                  : presenterLost
                    ? t('classroom.presenterLostDesc')
                    : t('classroom.waitingHostDesc', { seconds: waitSeconds })}
            </p>

            {/* CLASS-TUTOR: the waiting state teaches itself — a live
                checklist of the three usual causes, each with its fix, so a
                stuck follower always knows WHAT to check next instead of a
                silent endless spinner. The presenter-lost variant swaps the
                list for the reconnect story (re-announcing + what happened). */}
            {!presenterFound && (
              <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/50 p-3 text-left" data-testid="join-help">
                <p className="m-0 text-xs font-black uppercase tracking-wider text-ink-faint">
                  {presenterLost ? t('classroom.lostTitle') : t('classroom.joinCheckTitle')}
                </p>
                {presenterLost ? (
                  <ol className="m-0 grid list-decimal gap-1.5 pl-4 text-xs leading-relaxed text-ink-soft">
                    <li>{t('classroom.lost1')}</li>
                    <li>{t('classroom.lost2')}</li>
                    <li>{t('classroom.lost3')}</li>
                  </ol>
                ) : (
                  <ol className="m-0 grid list-decimal gap-1.5 pl-4 text-xs leading-relaxed text-ink-soft">
                    <li>{t('classroom.joinCheck1', { code })}</li>
                    <li>{t('classroom.joinCheck2')}</li>
                    <li>
                      {transportKind === 'local'
                        ? t('classroom.joinCheck3Local')
                        : t('classroom.joinCheck3Remote')}
                    </li>
                  </ol>
                )}
                <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
                  {t('classroom.joinCheckNote')}
                </p>
              </div>
            )}

            {/* the connected state shows the live roster — how many seats the
                presenter currently counts, this one included */}
            {presenterFound && (
              <p className="m-0 text-xs text-ink-soft" data-testid="join-live-count">
                {t('classroom.joinedCount', { count: Math.max(students.length, 1) })}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* ——— the live case — every phase renders the shared card ——— */}
      {liveCase && phase !== 'lobby' && (
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-2 space-y-0">
            <div className="grid gap-1">
              <CardTitle className="text-lg leading-tight">{t(`atlas.case.${liveCase.id}.title`, { defaultValue: liveCase.title })}</CardTitle>
              <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">{liveCase.system}</p>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            {phase === 'brief' && (
              <div className="grid gap-2">
                <p className="text-sm leading-relaxed text-ink-soft">{liveCase.presentation}</p>
                <p className="rounded-lg border border-line bg-bg-soft/60 px-2.5 py-1.5 font-mono text-xs text-ink-soft">
                  {liveCase.findings}
                </p>
              </div>
            )}
            {phase === 'localize' && (
              <div className="grid gap-2">
                <p className="text-sm font-bold text-primary">{t('classroom.localPrompt')}</p>
                <p className="text-xs leading-relaxed text-ink-faint">{t('classroom.localHint')}</p>
              </div>
            )}
            {phase === 'reveal' && (
              <div className="grid gap-2">
                <p className="text-sm leading-relaxed text-ink-soft">{liveCase.localizationWhy}</p>
              </div>
            )}
            {phase === 'trace' && (
              <div className="grid gap-2">
                <p className="text-sm leading-relaxed text-ink-soft">{liveCase.traceNote}</p>
                <p className="text-xs text-ink-faint">
                  {t('classroom.circuit')}: <span className="font-mono font-bold">{liveCase.circuitId}</span>
                </p>
              </div>
            )}
            {phase === 'diagnose' && (
              <div className="grid gap-2">
                <p className="text-sm font-bold text-ink">{liveCase.question}</p>
                <div className="grid gap-1.5">
                  {liveCase.options.map((o, i) => {
                    const picked = myPick === i
                    const locked = closed || (!isPresenter && myPick != null)
                    return (
                      <button
                        key={i}
                        type="button"
                        disabled={locked}
                        onClick={() => (!isPresenter ? submitPick(i) : undefined)}
                        title={closed ? t('classroom.roomClosed') : isPresenter ? t('classroom.presenterDrives') : undefined}
                        className={cn(
                          'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition-colors',
                          // the picked diagnosis sits on the SOFT primary wash —
                          // dark primary ink, never white primary-ink (invisible)
                          picked ? 'border-primary bg-primary-soft/60 text-primary' : 'border-line bg-surface hover:border-primary',
                          locked && !picked && 'cursor-not-allowed opacity-70 hover:border-line',
                        )}
                      >
                        <span className="min-w-0 flex-1">{o}</span>
                        {picked && <CheckCircle2 className="size-4 shrink-0" aria-hidden />}
                      </button>
                    )
                  })}
                </div>
                {isPresenter && (
                  <p className="text-xs text-ink-faint">
                    {t('classroom.tallyLine', { picked: totalPicks, students: students.length })}
                  </p>
                )}
              </div>
            )}
            {phase === 'done' && (
              <div className="grid gap-2">
                <p className="text-sm font-bold text-primary">
                  {t('classroom.answerWas')}: {liveCase.options[liveCase.answer]}
                </p>
                <p className="text-sm leading-relaxed text-ink-soft">{liveCase.explanation}</p>
                <p className="rounded-lg border border-amber/30 bg-amber-soft/40 px-2.5 py-1.5 text-xs leading-relaxed text-ink-soft">
                  <span className="font-bold">{t('classroom.lens')}</span> {liveCase.lens}
                </p>
              </div>
            )}

            {/* the presenter's transport — advance the shared clock */}
            {isPresenter && phase !== 'done' && (
              <div className="flex items-center gap-2 pt-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button onClick={nextPhase}>
                      <Play className="size-3.5" aria-hidden />
                      {t('classroom.nextPhase')}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('classroom.nextPhaseHint')}</TooltipContent>
                </Tooltip>
                <span className="text-[0.6875rem] text-ink-faint">
                  {t('classroom.presenterDrives')}
                </span>
              </div>
            )}
            {isPresenter && phase === 'done' && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  variant="soft"
                  onClick={() => {
                    setPhase('lobby')
                    setCaseId(null)
                    pickersRef.current.clear()
                    post({ kind: 'phase', phase: 'lobby' })
                  }}
                >
                  {t('classroom.anotherCase')}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* the follower's own verdict — SAFE-REVEAL: the right/wrong echo
          waits for the DONE phase (revealing it during diagnose leaked the
          answer while the tally was still open); during diagnose the
          student sees an honest locked note instead. */}
      {!isPresenter && myPick != null && liveCase && phase === 'diagnose' && (
        <p className="pt-3 text-sm font-bold text-ink-soft" role="status">
          <CheckCircle2 className="mr-1.5 inline size-4 text-primary" aria-hidden />
          {t('classroom.pickLocked')}
        </p>
      )}
      {!isPresenter && myPick != null && liveCase && phase === 'done' && (
        <p className="pt-3 text-sm font-bold" role="status">
          {myPick === liveCase.answer ? (
            <span className="inline-flex items-center gap-1.5 text-primary">
              <CheckCircle2 className="size-4" aria-hidden /> {t('classroom.pickCorrect')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-accent">
              <XCircle className="size-4" aria-hidden /> {t('classroom.pickWrong')}
            </span>
          )}
        </p>
      )}

      {/* the presenter's live tally — the room's diagnosis meter */}
      {isPresenter && phase === 'diagnose' && (
        <Card className="mt-3">
          <CardHeader>
            <CardTitle className="text-sm">{t('classroom.tallyTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1.5">
            {Object.entries(tally).length === 0 && (
              <p className="text-xs text-ink-faint">{t('classroom.tallyEmpty')}</p>
            )}
            {Object.entries(tally).map(([pick, n]) => (
              <p key={pick} className="m-0 flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate font-semibold text-ink-soft">
                  {liveCase?.options[Number(pick)] ?? `#${pick}`}
                </span>
                <span className="font-mono font-black tabular-nums text-primary">{n}</span>
              </p>
            ))}
          </CardContent>
        </Card>
      )}

      {/* the syllabus export tie-in — the instructor's companion artifact */}
      {isPresenter && (
        <p className="pt-4 text-xs leading-relaxed text-ink-faint">
          {t('classroom.syllabusNote')}{' '}
          <Link
            to="/physiology"
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-primary hover:text-accent"
          >
            {t('classroom.syllabusLink')}
          </Link>
        </p>
      )}

      {/* ——— LEDGER-PLACE: the shared grade book now closes the room — a
          dedicated, labeled section after the live lesson flow instead of a
          mid-room card tangled between the roster and the phase rail. The
          whole room sees the analytics; the export/clear tools ride the card
          itself (no instructor account needed — the ledger never leaves the
          device, so the old username/password gate guarded nothing real). ——— */}
      {/* ——— LEDGER-PLACE + LEDGER-WHY: the class grade book closes the room
          as its own labeled section after the live lesson flow. The panel's
          own card title carries the heading (the old wrapper h2 printed the
          SAME title twice in a row); its copy now states the benefit itself
          — every graded diagnosis pick lands here automatically, feeds the
          per-seat comparison + per-case difficulty, and rides the room's
          Print (→ PDF) and Export CSV tools. ——— */}
      <section className="mt-6 pt-2" aria-label={t('ledger.title')} data-testid="ledger-card">
        <LedgerPanel readOnly={!isPresenter} />
      </section>

      {/* CLASS-RELAY-AUTO: the join-link QR plate — the presenter projects
          this dialog (or shares the printed plate); a camera opens the join
          link, the code arrives pre-filled and the student picks their name.
          The plate renders the LINK, not the code, so the joining device
          also lands on the presenter's reachable address. */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-black tracking-tight">
              <QrCode className="size-5 text-primary" aria-hidden />
              {t('classroom.qrTitle')}
            </DialogTitle>
          </DialogHeader>
          <div className="grid justify-items-center gap-3">
            {qrSvg.length > 0 ? (
              <div
                data-testid="classroom-qr-plate"
                // the QR engine's own SVG — a pure geometric plate (paths on
                // a viewBox), rendered on a white quiet zone card
                className="grid size-56 place-items-center rounded-2xl bg-white p-4 shadow-inner [&>svg]:size-full"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            ) : (
              <p className="m-0 py-10 text-sm text-ink-faint">{t('classroom.qrFail')}</p>
            )}
            <Badge variant="outline" className="font-mono text-base tracking-widest">{code}</Badge>
            <p className="m-0 text-center text-xs leading-relaxed text-ink-soft">{t('classroom.qrBody')}</p>
            <code className="w-full break-all rounded-lg border border-line bg-surface-2/70 px-2.5 py-1.5 text-center font-mono text-[0.6875rem] text-ink-soft">
              {joinLink}
            </code>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
