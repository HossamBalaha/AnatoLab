import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import qrcode from 'qrcode-generator'
import {
  ArrowLeft, BookOpen, CheckCircle2, Copy, Eye, EyeOff, GraduationCap, Link2, LogOut, MessageSquare,
  Network, Play, QrCode, Radio, RefreshCw, Trash2, Upload, UserPlus, Users, Wrench, XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { LedgerPanel } from '@/components/common/LedgerPanel'
import { PagePrintButton } from '@/components/common/PagePrint'
import { Viewer3D } from '@/components/common/Viewer3D'
import { CASES, type ClinicalCase } from '@/features/atlas/cases'
import { loadAuthoredCases } from '@/features/atlas/authoredCases'
import { LaserPointer } from '@/features/classroom/components/LaserPointer'
import { SharedPins, SharedPinMarkers, pinColorOf, type PinProjection } from '@/features/classroom/components/SharedPins'
import { BreakoutPanel } from '@/features/classroom/components/BreakoutPanel'
import {
  ApplyThreadVote, DiscussionBoard, RemoveThread, UpsertThread,
  loadThreads, saveThreads,
} from '@/features/classroom/components/DiscussionBoard'
import { SharedConceptMap, ApplyCmapEdge, ApplyCmapNode, EmptyCmap, RemoveCmapEdge, RemoveCmapNode } from '@/features/classroom/components/SharedConceptMap'
import { InstructorDashboard } from '@/features/classroom/components/InstructorDashboard'
import {
  AssignTeams, ReduceRace, RelayRace, buildRaceQueue, raceHash, raceLedgerRowOf, racePayloadOf,
  type RaceEvent, type RaceState,
} from '@/features/classroom/components/RelayRace'
import { ReplayPlayer } from '@/features/classroom/components/ReplayPlayer'
import { TutoringPanel } from '@/features/classroom/components/TutoringPanel'
import { PeerReviewPanel } from '@/features/classroom/components/PeerReviewPanel'
import {
  appendLedgerRow, clearRoster, loadRoster, parseRosterCsv, readLedger,
  saveRoster, type LedgerRow, type RosterEntry,
} from '@/lib/classRoster'
import { appendLedgerRowAsync } from '@/lib/ledger'
import {
  buildJoinLink, detectClassroomServer, joinLinkOrigin, normalizeRelayUrl, openRoomChannel,
  readRelayUrl, resolveRoomRelay, saveRelayUrl, FoldHelloIntoStudents, type BreakoutPayload,
  type ClassroomServerInfo, type CmapEdgePayload, type CmapNodePayload, type CmapPayload,
  type RacePayload, type RoomMessage, type RoomPhase, type RoomRole, type RoomTransport,
  type SeatActivity, type SharedPinPayload, type ThreadPayload,
} from '@/lib/classroomTransport'
import { TurnProfileOf, readTurnConfig, saveTurnConfig, webrtcAvailable, type TurnConfig } from '@/lib/webrtcTurn'
import { useInstructor } from '@/lib/instructorAccounts'
import { PlanBreakouts, stampBreakoutRooms } from '@/lib/breakoutRooms'
import {
  SessionRecorder, deleteRecordedSession, listRecordedSessions, parseSessionJson,
  saveRecordedSession, type RecordedSession,
} from '@/lib/sessionRecorder'
import { EnqueueOutbox, FlushOutbox, installOutboxAutoFlush, subscribeOutboxCount } from '@/lib/offlineQueue'
import { buildSystem } from '@/three/registry'
import type { SceneManager } from '@/three/scene/SceneManager'
import { loadSystem, structureByIdGlobal } from '@/content/loader'
import { downloadTextFile } from '@/lib/srsExport'
import { useProgressStore } from '@/stores/progress'
import { systemAllowedByAge, useAgeGateStore } from '@/stores/ageGate'
import { SYSTEMS, cn, type SystemId } from '@/lib/utils'
import { toast } from 'sonner'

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

/** The SceneManager's screen-projection contract (Known Issue 10, added in
 *  parallel): project one structure to the stage box. The accessor is
 *  GUARDED so this file compiles against a manager with or without the
 *  method — a missing/throwing projection reads as null and the pin falls
 *  back to the list-only rendering. */
function screenProjectionOf(
  mgr: SceneManager | null,
  sid: string,
): { x: number; y: number; visible?: boolean } | null {
  const fn = (
    mgr as unknown as {
      screenProjectionOfSid?: (sid: string) => { x: number; y: number; visible?: boolean } | null
    } | null
  )?.screenProjectionOfSid
  if (typeof fn !== 'function') return null
  try {
    const p = fn.call(mgr, sid)
    if (p == null || typeof p.x !== 'number' || typeof p.y !== 'number') return null
    return { x: p.x, y: p.y, visible: typeof p.visible === 'boolean' ? p.visible : undefined }
  } catch {
    return null
  }
}

/** The SceneManager's world-position contract (same parallel addition and
 *  the same guard): the mesh's world x/y/z for one structure, or null. */
function worldPositionOfSid(
  mgr: SceneManager | null,
  sid: string,
): { x: number; y: number; z: number } | null {
  const fn = (
    mgr as unknown as {
      worldPositionOfSid?: (sid: string) => { x: number; y: number; z: number } | null
    } | null
  )?.worldPositionOfSid
  if (typeof fn !== 'function') return null
  try {
    const p = fn.call(mgr, sid)
    if (p == null || typeof p.x !== 'number' || typeof p.y !== 'number' || typeof p.z !== 'number') {
      return null
    }
    return { x: p.x, y: p.y, z: p.z }
  } catch {
    return null
  }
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

  // ——— CLASS-TOOLS: the shared 3D stage + the tool panels' wiring ———
  // the shared stage: the same SceneManager the atlas runs, mounted in the
  // tools rail and shared by the laser, the pins, the relay race and the
  // replay player (one canvas, one manager — every tool drives it)
  const mgrRef = useRef<SceneManager | null>(null)
  const codeRef = useRef('')
  codeRef.current = code
  const mainCodeRef = useRef('')
  // the resolved relay URL of the open room ('' for local rooms — the
  // offline queue only exists for remote ones)
  const roomRelayRef = useRef('')
  // the tools rail's collapsible + the stage's pinned visibility (a laser
  // or a pin arriving with the rail closed still forces the stage up)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [stagePinned, setStagePinned] = useState(false)
  // the stage's system follows the live case (a picker can override)
  const [stageSystem, setStageSystem] = useState<SystemId>('skeletal')
  const [stageBundle, setStageBundle] = useState<Awaited<ReturnType<typeof loadSystem>>>(null)
  // CLASS-LASER: the presenter's arm + the room's live beam (3 s chip)
  const [laserArmed, setLaserArmed] = useState(false)
  const [laserLive, setLaserLive] = useState<{ sid: string; at: number } | null>(null)
  const lastLaserRef = useRef(0)
  // CLASS-PIN-3D: the shared pin board (any participant drops)
  const [pinsArmed, setPinsArmed] = useState(false)
  const [pins, setPins] = useState<SharedPinPayload[]>([])
  // CLASS-RACE: the presenter-authoritative snapshot the room renders
  const [race, setRace] = useState<RacePayload | null>(null)
  const raceRef = useRef<RaceState | null>(null)
  const myRaceItemRef = useRef(-1)
  // CLASS-BREAKOUT: the broadcast plan + this follower's active sub-room
  const [breakouts, setBreakouts] = useState<BreakoutPayload | null>(null)
  const breakoutsRef = useRef<BreakoutPayload | null>(null)
  breakoutsRef.current = breakouts
  const [activeBreakout, setActiveBreakout] = useState<string | null>(null)
  const activeBreakoutRef = useRef<string | null>(null)
  const subRoomsRef = useRef<Map<string, RoomTransport>>(new Map())
  // CLASS-REPLAY: the presenter's recorder + the local session library
  const recorderRef = useRef<SessionRecorder | null>(null)
  const [recording, setRecording] = useState(false)
  const [sessions, setSessions] = useState<RecordedSession[]>(() => listRecordedSessions())
  // CLASS-WEBRTC: the TURN/STUN configuration (opt-in) + the live sub-path
  const [turnCfg, setTurnCfg] = useState<TurnConfig>(() => readTurnConfig())
  const turnCfgRef = useRef(turnCfg)
  turnCfgRef.current = turnCfg
  const [turnUrls, setTurnUrls] = useState(() => readTurnConfig().urls.join('\n'))
  const [turnUser, setTurnUser] = useState(() => readTurnConfig().username ?? '')
  const [turnPass, setTurnPass] = useState(() => readTurnConfig().credential ?? '')
  const [webrtcLive, setWebrtcLive] = useState<'ws' | 'webrtc' | null>(null)
  // CLASS-OFFLINE: the queued-message depth (the header's chip)
  const [queued, setQueued] = useState(0)
  // CLASS-THREAD: the room's shared discussion board (session-lived — the
  // presenter's welcome carries the full list so late joiners see it)
  const [threads, setThreads] = useState<ThreadPayload[]>([])
  const threadsRef = useRef<ThreadPayload[]>([])
  threadsRef.current = threads
  // CLASS-CMAP: the shared concept map (presenter-canonical, welcome-synced)
  const [cmap, setCmap] = useState<CmapPayload | null>(null)
  const cmapRef = useRef<CmapPayload | null>(null)
  cmapRef.current = cmap
  // the slide-over discussion board + the concept map's rail toggle
  const [discussionOpen, setDiscussionOpen] = useState(false)
  const [cmapOpen, setCmapOpen] = useState(false)
  // CLASS-ACTIVITY: per-seat self-reports folded from every hello (the
  // dashboard's completion bars + at-risk signals read them)
  const [activity, setActivity] = useState<Record<string, SeatActivity>>({})
  const activityRef = useRef<Record<string, SeatActivity>>({})
  activityRef.current = activity
  // CLASS-PIN-3D (Known Issue 10): the live pins' screen projections onto
  // the stage box, recomputed on a throttled beat as the camera moves
  const [pinProjections, setPinProjections] = useState<Record<string, PinProjection>>({})
  const stageBoxRef = useRef<HTMLDivElement | null>(null)
  // the discussion composer's structure anchor (the last clicked structure)
  const [lastPickSid, setLastPickSid] = useState<string | null>(null)
  // CLASS-LINK: the token gating a token-gated relay (session-only, never
  // localStorage — it pairs with the relay URL on the server card)
  const [relayToken, setRelayToken] = useState('')
  // the join card's cross-institution row — pre-filled by a shared guest
  // link's ?relay=&token= params, editable before joining
  const [joinRelay, setJoinRelay] = useState(() => (searchParams.get('relay') ?? '').trim())
  const [joinToken, setJoinToken] = useState(() => (searchParams.get('token') ?? '').trim())
  // whether a guest link carried a relay at all (the cross-institution badge)
  const [linkedFromUrl] = useState(() => (searchParams.get('relay') ?? '').trim().length > 0)
  // the last join's override — a rejoin (or a sub-room hop) re-dials it
  const lastJoinOverrideRef = useRef<{ relay?: string; token?: string } | null>(null)
  // the OPEN room's resolved relay + token (the share link carries both)
  const [roomRelayUrl, setRoomRelayUrl] = useState('')
  const [roomToken, setRoomToken] = useState('')
  const roomTokenRef = useRef('')
  // CLASS-GHOST: the invisible-observation presenter privilege, gated by the
  // device-local instructor account session (instructorAccounts.ts)
  const { instructor } = useInstructor()
  // the ghost verdict reads everywhere the presenter tools gate
  const isGhost = role === 'ghost'

  // the shared stage's structure name resolver (the global content index)
  const nameOf = useCallback(
    (sid: string) => structureByIdGlobal(sid)?.structure.name.en ?? sid.replace(/-/g, ' '),
    [],
  )

  // the stage's system follows the staged case (a case change re-aims the
  // stage at its anatomy so the tools always talk about what's running)
  useEffect(() => {
    if (liveCase != null && SYSTEMS.includes(liveCase.system as SystemId)) {
      setStageSystem(liveCase.system as SystemId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveCase?.system])

  // the stage's anatomy pool (the relay race draws its queue from it)
  useEffect(() => {
    let alive = true
    setStageBundle(null)
    void loadSystem(stageSystem)
      .then((b) => {
        if (alive) setStageBundle(b)
      })
      .catch(() => {
        if (alive) setStageBundle(null)
      })
    return () => {
      alive = false
    }
  }, [stageSystem])

  // the laser's LIVE chip clears itself after 3 s
  useEffect(() => {
    if (laserLive == null) return
    const id = setTimeout(() => setLaserLive(null), 3000)
    return () => clearTimeout(id)
  }, [laserLive])

  // CLASS-OFFLINE: the queue's depth feeds the header chip, and the
  // online event + the Background Sync tag auto-flush it back out
  useEffect(() => {
    const stopCount = subscribeOutboxCount(setQueued)
    const stopFlush = installOutboxAutoFlush(async (row) => {
      const tr = transportRef.current
      if (tr == null || !tr.connected) return false
      // the queue's rows are complete RoomMessages — re-deliver them
      // through the live transport the moment it is back
      tr.post(JSON.parse(row.payload) as RoomMessage)
      return true
    })
    return () => {
      stopCount()
      stopFlush()
    }
     
  }, [])

  // CLASS-REPLAY: the recorder's periodic camera snapshots (every 5 s the
  // current pose lands on the tape — the replayer restores them)
  useEffect(() => {
    if (!recording) return
    const id = setInterval(() => {
      const m = mgrRef.current
      if (m == null) return
      const v = m.captureView()
      recorderRef.current?.record({
        t: 'camera',
        at: Date.now(),
        view: {
          position: [v.position.x, v.position.y, v.position.z],
          target: [v.target.x, v.target.y, v.target.z],
        },
      })
    }, 5000)
    return () => clearInterval(id)
  }, [recording])

  // CLASS-RACE: the presenter's authoritative clock — the item deadline
  // times out the current player, the race deadline ends the race
  useEffect(() => {
    if (race?.phase !== 'running') return
    const id = setInterval(() => {
      const st = raceRef.current
      if (st == null || st.phase !== 'running') return
      const now = Date.now()
      if (now >= st.endsAt) {
        applyRace({ t: 'end', at: now })
        return
      }
      if (st.turn != null && now >= st.itemEndsAt) applyRace({ t: 'timeout', at: now })
    }, 250)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [race?.phase])

  // the age gate: the stage refuses to mount an age-sensitive system
  const stageAllowed = systemAllowedByAge(stageSystem, useAgeGateStore.getState().age)
  // the stage mounts when the rail is open OR a 3D tool demands it
  const stageActive = toolsOpen || stagePinned || laserArmed || pinsArmed

  // CLASS-PIN-3D (Known Issue 10): project the pins carrying real world
  // coordinates onto the stage box — a throttled beat (~200 ms, matching
  // the pin throttle) re-reads the SceneManager's screen projection as the
  // camera moves. Pins with legacy zeros (or a manager without the
  // accessor) render no markers; the focus list stays the interface.
  // (Declared after stageActive — the effect reads the stage's verdict.)
  useEffect(() => {
    const live = pins.filter((p) => p.x !== 0 || p.y !== 0 || p.z !== 0)
    if (!stageActive || live.length === 0) {
      setPinProjections({})
      return
    }
    const project = () => {
      const mgr = mgrRef.current
      const rect = stageBoxRef.current?.getBoundingClientRect()
      const next: Record<string, PinProjection> = {}
      for (const pin of live) {
        const raw = screenProjectionOf(mgr, pin.sid)
        if (raw == null) continue
        // the contract carries fractions 0..1 from the top-left corner;
        // pixel coordinates (values beyond 1) normalize through the live box
        const x = Math.abs(raw.x) <= 1 ? raw.x : rect != null && rect.width > 0 ? raw.x / rect.width : raw.x
        const y = Math.abs(raw.y) <= 1 ? raw.y : rect != null && rect.height > 0 ? raw.y / rect.height : raw.y
        const visible = raw.visible === true || (raw.visible == null && x >= 0 && x <= 1 && y >= 0 && y <= 1)
        next[pin.id] = { screenX: x, screenY: y, visible }
      }
      setPinProjections(next)
    }
    project()
    const id = setInterval(project, 200)
    return () => clearInterval(id)
  }, [pins, stageActive])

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
  // CLASS-LINK: a room riding a MANUAL (cross-institution or standalone)
  // relay shares it in the link — plus the token when the relay gates on
  // one — so a guest from another institution opens it and dials the right
  // relay without typing anything. The same-origin auto server needs no
  // params (the student's own origin auto-detects it); the QR plate and
  // the copy button encode this exact link.
  const joinLink = useMemo(() => {
    if (code.length === 0) return ''
    const origin = joinLinkOrigin(
      typeof location !== 'undefined' ? location.origin : '',
      typeof location !== 'undefined' ? location.hostname : '',
      serverInfo?.addresses ?? [],
    )
    const shareRelay = relaySource === 'manual' ? roomRelayUrl : ''
    return buildJoinLink(origin, code, undefined, {
      relayUrl: shareRelay,
      token: shareRelay.length > 0 && roomToken.length > 0 ? roomToken : undefined,
    })
  }, [code, serverInfo, relaySource, roomRelayUrl, roomToken])

  // CLASS-LINK: does the join card's carried relay point at ANOTHER
  // origin? The honest badge shows only then (a same-origin relay is this
  // site's own classroom server — nothing foreign about it).
  const linkedCrossOrigin = useMemo(() => {
    if (!linkedFromUrl) return false
    const normalized = normalizeRelayUrl(joinRelay)
    if (normalized.length === 0) return false
    try {
      return new URL(normalized).host !== (typeof location !== 'undefined' ? location.host : '')
    } catch {
      return true
    }
  }, [linkedFromUrl, joinRelay])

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
   *  code (never React state), so no caller can ever ship a stale code.
   *  CLASS-OFFLINE: while the transport is disconnected (a remote room
   *  whose socket is down) the message parks in the offline queue
   *  instead — the 'online' event and the next reconnect flush it back
   *  out, and the room header's chip counts what is waiting. */
  const post = (msg: Omit<RoomMessage, 'code' | 'role'>) => {
    const tr = transportRef.current
    if (tr != null && tr.connected) {
      tr.post(msg)
      return
    }
    const target = roomRelayRef.current
      .replace(/^ws:/i, 'http:')
      .replace(/^wss:/i, 'https:')
    if (target.length > 0) {
      // the queue stores the COMPLETE message (code + role stamped here —
      // the transport is not there to stamp it)
      void EnqueueOutbox(
        { ...msg, code: codeRef.current, role: roleRef.current } as RoomMessage,
        target,
      )
      return
    }
    // a local room (or no relay at all): BroadcastChannel posts survive
    tr?.post(msg)
  }

  /** The full-state welcome a presenter answers every hello with — and the
   *  presence beacon it repeats while the room is open, so any follower
   *  (late joiner, reconnect, relay restart) syncs without a round trip.
   *  CLASS-THREAD + CLASS-CMAP: the board and the concept map ride every
   *  welcome too, so a late joiner lands on the CURRENT shared state. */
  const postWelcome = () => {
    post({
      kind: 'welcome',
      phase: phaseRef.current,
      caseId: caseIdRef.current,
      students: studentsRef.current,
      roster: rosterRef.current,
      threads: threadsRef.current,
      cmapState: cmapRef.current ?? { nodes: [], edges: [] },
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
   *  same-browser channel.
   *  CLASS-LINK: a join override (the join card's cross-institution row —
   *  pre-filled by a shared guest link) outranks the field, and a token rides
   *  the dial when the relay gates on one; a rejoin re-dials the last
   *  override so a guest link survives a closed-room rejoin.
   *  CLASS-WEBRTC: when the TURN panel enabled the WebRTC transport, a
   *  remote room opens through WebRtcTransport — the socket becomes the
   *  signaling + fallback channel and DTLS data channels carry the room
   *  end-to-end once every peer has paired. */
  const openChannel = async (
    as: RoomRole,
    roomCode: string,
    mySeat?: string,
    override?: { relay?: string; token?: string },
  ) => {
    transportRef.current?.close()
    if (override != null) lastJoinOverrideRef.current = override
    // the join row's typed override wins; then the server card's manual field
    const overrideUrl = normalizeRelayUrl(override?.relay ?? '')
    const manual = overrideUrl.length > 0 ? overrideUrl : syncRelayField()
    // the token sources, in order: the override, the server card's token
    // field, then the last join's override (a rejoin re-dials it)
    const token =
      override?.token != null && override.token.length > 0
        ? override.token
        : relayToken.trim().length > 0
          ? relayToken.trim()
          : lastJoinOverrideRef.current?.token != null && lastJoinOverrideRef.current.token.length > 0
            ? lastJoinOverrideRef.current.token
            : undefined
    const choice = await resolveRoomRelay(manual, {
      relay: lastJoinOverrideRef.current?.relay,
      token: lastJoinOverrideRef.current?.token,
    })
    const source: 'auto' | 'manual' | 'none' =
      choice.mode === 'manual' ? 'manual' : choice.mode === 'auto' ? 'auto' : 'none'
    const turn = turnCfgRef.current
    const wantWebrtc = choice.mode !== 'local' && turn.enabled === true && webrtcAvailable()
    roomRelayRef.current = choice.mode === 'local' ? '' : choice.url
    setRoomRelayUrl(choice.mode === 'local' ? '' : choice.url)
    setRoomToken(token ?? '')
    roomTokenRef.current = token ?? ''
    const transport = openRoomChannel(roomCode, as, {
      relayUrl: choice.mode === 'local' ? '' : choice.url,
      preferWebrtc: wantWebrtc,
      turn: wantWebrtc ? turn : undefined,
      seat: mySeat ?? 'presenter',
      token,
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
    // CLASS-LINK: state the cross-institution dial honestly when the room
    // rides the relay a shared guest link carried
    if (choice.mode === 'manual' && lastJoinOverrideRef.current?.relay != null) {
      const linked = normalizeRelayUrl(lastJoinOverrideRef.current.relay)
      if (linked.length > 0 && linked === choice.url) toast.info(tRef.current('classroom.link.toast'))
    }
    if (as === 'follower' && mySeat) {
      // the join beat: hello goes out immediately (the transport owns the
      // code, so this can never ship the stale empty code again) carrying
      // this device's honest activity self-report (CLASS-ACTIVITY)
      transport.post({ kind: 'hello', seat: mySeat, activity: myActivity(mySeat) })
    }
  }

  // ——— CLASS-TOOLS: the laser, the pins, the race, the breakouts, the
  // recorder — every helper the tool panels and the stage routing use ———

  /** CLASS-LASER: beam one structure to the room (rate-limited — one
   *  laser per 200 ms keeps a fast talker from flooding the channel). Ghosts
   *  never emit (the arm button is disabled; the guard is belt-and-braces). */
  const emitLaser = (sid: string) => {
    if (isGhost) return
    const now = Date.now()
    if (now - lastLaserRef.current < 200) return
    lastLaserRef.current = now
    post({ kind: 'laser', laserSid: sid, at: now })
    recorderRef.current?.record({ t: 'laser', at: now, sid })
    applyLaser(sid, now)
  }

  /** The laser landing on this tab: the stage pulses the structure and
   *  the LIVE chip carries its name for 3 s (used by the local beam and
   *  by every received 'laser' message alike). */
  const applyLaser = (sid: string, at: number) => {
    setLaserLive({ sid, at })
    setStagePinned(true)
    mgrRef.current?.pulse(sid, 1400)
  }

  /** CLASS-PIN-3D: the shared board's LRU insert (dedupe by id, cap 16). */
  const applyPin = (pin: SharedPinPayload) => {
    setPins((old) => [...old.filter((p) => p.id !== pin.id), pin].slice(-16))
  }

  /** Drop one pin AT a structure (an armed click in the stage): the pin
   *  rides the room and lands locally (the sender never receives its own
   *  broadcast back, so both paths apply it here). Known Issue 10: the pin
   *  carries the structure's WORLD position when the SceneManager exposes
   *  it — zeros keep the legacy focus-list rendering. Ghosts never emit. */
  const dropPin = (sid: string) => {
    if (isGhost) return
    const who = role === 'presenter' ? t('classroom.presenterSeat') : seat
    const pos = worldPositionOfSid(mgrRef.current, sid)
    const pin: SharedPinPayload = {
      id: `pin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      sid,
      x: pos?.x ?? 0,
      y: pos?.y ?? 0,
      z: pos?.z ?? 0,
      color: pinColorOf(who),
      seat: who,
      at: Date.now(),
    }
    post({ kind: 'pin3d', pin })
    recorderRef.current?.record({ t: 'pin', at: pin.at, sid, color: pin.color, seat: who })
    applyPin(pin)
    setStagePinned(true)
    mgrRef.current?.focusOn(sid)
  }

  /** The stage click router: the armed tool owns the click (the race
   *  answers first — a running turn beats the arm toggles), then the
   *  laser, then the pins; a plain presenter click is show-and-tell. Every
   *  click also refreshes the discussion composer's structure anchor. */
  const stagePick = (sid: string | null) => {
    if (sid == null) return
    setLastPickSid(sid)
    if (race?.phase === 'running' && race.turn?.seat === seat && !isGhost) {
      answerRace(sid)
      return
    }
    if (laserArmed && role === 'presenter') {
      emitLaser(sid)
      return
    }
    if (pinsArmed && !isGhost) {
      dropPin(sid)
      return
    }
    if (role === 'presenter') {
      recorderRef.current?.record({ t: 'focus', at: Date.now(), sid })
      mgrRef.current?.pulse(sid, 700)
    }
  }

  // ——— CLASS-THREAD: the shared board's fold, post, vote and remove ———

  /** Fold one arriving post/reply into the live board (dedupe by id,
   *  time-ordered, capped at THREAD_CAP); the presenter keeps its capped
   *  local copy in step for a mid-class reload. */
  const applyThread = (incoming: ThreadPayload) => {
    const next = UpsertThread(threadsRef.current, incoming)
    threadsRef.current = next
    setThreads(next)
    if (roleRef.current === 'presenter') saveThreads(next)
  }

  /** Fold one arriving vote (a toggle per seat — idempotent on the wire). */
  const applyThreadVoteLocally = (vote: { id: string; seat: string }) => {
    const next = ApplyThreadVote(threadsRef.current, vote)
    threadsRef.current = next
    setThreads(next)
    if (roleRef.current === 'presenter') saveThreads(next)
  }

  /** Fold one arriving removal — every client re-validates the
   *  author-or-presenter rule on arrival (a rogue remove from anyone else
   *  is ignored); the post's whole reply subtree goes with it. */
  const applyThreadRemoveLocally = (removal: { id: string; seat: string }, fromPresenter: boolean) => {
    const target = threadsRef.current.find((p) => p.id === removal.id)
    if (target == null) return
    if (!fromPresenter && target.seat !== removal.seat) return
    const next = RemoveThread(threadsRef.current, removal.id)
    threadsRef.current = next
    setThreads(next)
    if (roleRef.current === 'presenter') saveThreads(next)
  }

  /** Post a new thread or reply to the room and land it locally (ghosts
   *  never emit — a ghost is invisible by contract). */
  const postThread = (draft: { text: string; sid?: string; labTopic?: string; parentId?: string }) => {
    if (isGhost) return
    const who = role === 'presenter' ? t('classroom.presenterSeat') : seat
    const p: ThreadPayload = {
      id: `th-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      ...(draft.sid != null ? { sid: draft.sid } : {}),
      ...(draft.labTopic != null ? { labTopic: draft.labTopic } : {}),
      seat: who,
      name: who,
      text: draft.text,
      at: Date.now(),
      ...(draft.parentId != null ? { parentId: draft.parentId } : {}),
      votes: [],
    }
    post({ kind: 'thread', thread: p })
    applyThread(p)
  }

  /** Toggle this seat's vote on one post. */
  const voteThread = (id: string) => {
    if (isGhost) return
    const who = role === 'presenter' ? t('classroom.presenterSeat') : seat
    const vote = { id, seat: who }
    post({ kind: 'thread-vote', threadVote: vote })
    applyThreadVoteLocally(vote)
  }

  /** Remove one post (the author or the presenter only — CanRemoveThread
   *  gates the UI; the receivers re-validate the same rule on arrival). */
  const removeThread = (id: string) => {
    if (isGhost) return
    const who = role === 'presenter' ? t('classroom.presenterSeat') : seat
    const removal = { id, seat: who }
    post({ kind: 'thread-remove', threadRemove: removal })
    applyThreadRemoveLocally(removal, role === 'presenter')
  }

  // ——— CLASS-CMAP: the shared concept map's fold + broadcast helpers ———

  /** Fold the next graph state into the page (ref + state in one step). */
  const applyCmapDelta = (next: CmapPayload) => {
    cmapRef.current = next
    setCmap(next)
  }

  /** A new concept (or a drag's committed move) rides 'cmap-node'. */
  const postCmapNode = (node: CmapNodePayload) => {
    if (isGhost) return
    post({ kind: 'cmap-node', cmapNode: node })
    applyCmapDelta(ApplyCmapNode(cmapRef.current, node))
  }

  /** A new connection rides 'cmap-edge'. */
  const postCmapEdge = (edge: CmapEdgePayload) => {
    if (isGhost) return
    post({ kind: 'cmap-edge', cmapEdge: edge })
    applyCmapDelta(ApplyCmapEdge(cmapRef.current, edge))
  }

  /** A deletion is presenter-scoped by the wire contract (the delta kinds
   *  carry no removal): the presenter applies it locally and re-syncs the
   *  room through the welcome's full cmapState. */
  const removeCmapNode = (id: string) => {
    if (role !== 'presenter') return
    applyCmapDelta(RemoveCmapNode(cmapRef.current, id))
    postWelcome()
  }

  const removeCmapEdge = (id: string) => {
    if (role !== 'presenter') return
    applyCmapDelta(RemoveCmapEdge(cmapRef.current, id))
    postWelcome()
  }

  /** The presenter clears the whole map ('cmap-clear' + a local reset). */
  const clearCmap = () => {
    if (role !== 'presenter') return
    post({ kind: 'cmap-clear' })
    applyCmapDelta(EmptyCmap())
  }

  // ——— CLASS-ACTIVITY: the follower's honest local self-report ———

  /** This device's own aggregates, computed from ITS OWN stores (the
   *  progress store's lab log + mastery, the local ledger's case ids) —
   *  nothing is verified by anyone, and the panel says so. */
  const myActivity = (seatName: string): SeatActivity => {
    const prog = useProgressStore.getState()
    let seen = 0
    let correct = 0
    for (const m of Object.values(prog.mastery)) {
      seen += m.seen
      correct += m.correct
    }
    const mine = seatName.length > 0 ? readLedger().filter((r) => r.seat === seatName) : readLedger()
    return {
      labsCompleted: Object.keys(prog.completedLabs).length,
      casesSeen: new Set(mine.map((r) => r.caseId)).size,
      quizzesPct: seen > 0 ? Math.round((100 * correct) / seen) : 0,
      name: seatName.length > 0 ? seatName : 'me',
    }
  }

  /** CLASS-RACE: broadcast the authoritative snapshot (the secret queue
   *  never rides the wire — only the payload does). */
  const postRace = (st: RaceState) => {
    raceRef.current = st
    setRace(racePayloadOf(st))
    post({ kind: 'race', race: racePayloadOf(st) })
  }

  /** Apply one race event presenter-side: reduce, broadcast, and write
   *  the graded row into the ledger (answers, timeouts and skips all
   *  grade — the end screen reads the per-seat contribution from it). */
  const applyRace = (ev: RaceEvent) => {
    const st0 = raceRef.current
    if (st0 == null) return
    const draft = raceLedgerRowOf(st0, ev)
    const st1 = ReduceRace(st0, ev)
    // a null next state means the race ended (or the event does not apply)
    if (st1 == null || st1 === st0) return
    postRace(st1)
    if (draft != null) {
      const row: LedgerRow = {
        room: codeRef.current,
        seat: draft.seat,
        caseId: draft.caseId,
        caseTitle: draft.caseTitle,
        pick: draft.pick,
        correct: draft.correct,
        at: new Date().toISOString(),
      }
      if (appendLedgerRow(row)) void appendLedgerRowAsync(row)
      post({ kind: 'ledger', row })
    }
  }

  /** The presenter starts a relay race: teams from the live seats, the
   *  queue seeded from the race id (drawn from the stage's system pool). */
  const startRace = (cfg: { teams: number; items: number; seconds: number }) => {
    const pool = stageBundle?.anatomy.structures ?? []
    if (students.length < 2) {
      toast.error(t('classroom.raceNeedSeats'))
      return
    }
    if (pool.length < 4) {
      toast.error(t('classroom.raceNeedStage'))
      return
    }
    const id = `race-${Date.now().toString(36)}`
    const queue = buildRaceQueue(pool, cfg.items, raceHash(id))
    const teams = AssignTeams(students, cfg.teams)
    const prompts = queue.map((sid) => nameOf(sid))
    const st = ReduceRace(null, {
      t: 'start',
      at: Date.now(),
      id,
      teams,
      queue,
      prompts,
      limitMs: cfg.seconds * 1000,
      durationMs: queue.length * cfg.seconds * 1000,
    })
    if (st == null) {
      toast.error(t('classroom.raceNeedSeats'))
      return
    }
    postRace(st)
    setStagePinned(true)
    toast.success(t('classroom.raceStartedToast'))
  }

  /** The current player answers by clicking the structure in the stage
   *  (one answer per item — the guard ref swallows double clicks). */
  const answerRace = (sid: string) => {
    if (race == null || race.phase !== 'running' || race.turn?.seat !== seat) return
    if (myRaceItemRef.current === race.currentItem) return
    myRaceItemRef.current = race.currentItem
    post({ kind: 'race', seat, raceAnswer: { id: race.id, item: race.currentItem, sid } })
  }

  /** CLASS-BREAKOUT: the presenter joins one sub-room as the listening
   *  driver — its seats get a welcome carrying the main room's state, and
   *  the staged case + phase changes relay in through postToSubRooms.
   *  CLASS-LINK: the sub-rooms ride the SAME relay + token as the main
   *  room (they are the same room family, just other codes). */
  const openSubRoom = async (room: string) => {
    const relay = roomRelayRef.current
    const turn = turnCfgRef.current
    const wantWebrtc = relay.length > 0 && turn.enabled === true && webrtcAvailable()
    const transport = openRoomChannel(room, 'presenter', {
      relayUrl: relay,
      preferWebrtc: wantWebrtc,
      turn: wantWebrtc ? turn : undefined,
      seat: 'presenter',
      token: roomTokenRef.current.length > 0 ? roomTokenRef.current : undefined,
    })
    transport.onMessage((m) => {
      if (m.kind === 'hello' && m.seat) {
        transport.post({
          kind: 'welcome',
          phase: phaseRef.current,
          caseId: caseIdRef.current,
          students: [m.seat],
        })
      }
      if (m.kind === 'pick' && m.pick != null && m.seat != null) {
        // the sub-room's tally rides back to the presenter through this
        // listener (the main tally only counts the main room's picks)
        setTally((old) => ({ ...old, [m.pick!]: (old[m.pick!] ?? 0) + 1 }))
      }
    })
    subRoomsRef.current.set(room, transport)
  }

  /** Relay one message into every open sub-room. */
  const postToSubRooms = (msg: Omit<RoomMessage, 'code' | 'role'>) => {
    subRoomsRef.current.forEach((tr) => tr.post(msg))
  }

  /** The presenter opens the breakouts: plan, broadcast, join each
   *  sub-room as its listening driver. */
  const openBreakouts = (groups: number) => {
    const plan = stampBreakoutRooms(PlanBreakouts(students, groups), code)
    const payload: BreakoutPayload = {
      open: true,
      plan: plan.assignments.map((a) => ({ room: a.room, seats: a.seats })),
    }
    setBreakouts(payload)
    post({ kind: 'breakout', breakouts: payload })
    for (const a of plan.assignments) {
      if (!subRoomsRef.current.has(a.room)) void openSubRoom(a.room)
    }
    toast.success(t('classroom.breakoutOpenedToast', { count: plan.groups }))
  }

  /** Push the staged case (+ its phase) into every open sub-room. */
  const broadcastCaseToSubRooms = () => {
    if (caseIdRef.current == null) {
      toast.info(t('classroom.breakoutNoCase'))
      return
    }
    postToSubRooms({ kind: 'case', caseId: caseIdRef.current })
    postToSubRooms({ kind: 'phase', phase: phaseRef.current })
    toast.success(t('classroom.breakoutBroadcastToast'))
  }

  /** Recall everyone: a 'close' into each sub-room (every seated follower
   *  returns to the main room), then the main welcome re-syncs. */
  const recallBreakouts = () => {
    subRoomsRef.current.forEach((tr) => tr.post({ kind: 'close' }))
    subRoomsRef.current.forEach((tr) => tr.close())
    subRoomsRef.current.clear()
    const payload: BreakoutPayload = { open: false, plan: [] }
    setBreakouts(payload)
    post({ kind: 'breakout', breakouts: payload })
    postWelcome()
    toast.info(t('classroom.breakoutRecalledToast'))
  }

  /** A follower switches their channel to their assigned sub-room — the
   *  picks and ledger rows then flow through it (the row's room field
   *  carries the sub-room code). The sub-room dials the same relay + token
   *  the join used (the last join override). */
  const joinBreakoutRoom = (room: string) => {
    mainCodeRef.current = code
    if (seat) transportRef.current?.post({ kind: 'bye', seat })
    transportRef.current?.close()
    setActiveBreakout(room)
    activeBreakoutRef.current = room
    setCode(room)
    pickersRef.current.clear()
    void openChannel('follower', room, seat, lastJoinOverrideRef.current ?? undefined)
    toast.info(t('classroom.breakoutJoinedToast', { room }))
  }

  /** A follower returns to the main room (their own leave, or the
   *  presenter's recall — the close handler routes both through here). */
  const leaveBreakoutRoom = () => {
    const main = mainCodeRef.current.length > 0 ? mainCodeRef.current : code
    if (seat) transportRef.current?.post({ kind: 'bye', seat })
    transportRef.current?.close()
    setActiveBreakout(null)
    activeBreakoutRef.current = null
    setCode(main)
    pickersRef.current.clear()
    void openChannel('follower', main, seat, lastJoinOverrideRef.current ?? undefined)
  }

  /** CLASS-REPLAY: start/stop the presenter's session tape. */
  const toggleRecording = () => {
    if (!recording) {
      const rec = new SessionRecorder()
      rec.start({
        title: liveCase?.title ?? t('classroom.replayUntitled'),
        caseId: caseId ?? '',
      })
      recorderRef.current = rec
      setRecording(true)
      toast.success(t('classroom.replayStarted'))
      return
    }
    const session = recorderRef.current?.stop() ?? null
    recorderRef.current = null
    setRecording(false)
    if (session != null && session.events.length > 1) {
      saveRecordedSession(session)
      setSessions(listRecordedSessions())
      toast.success(t('classroom.replaySavedToast', { seconds: Math.round(session.meta.durationMs / 1000) }))
    }
  }

  /** Export one recorded session as its portable JSON file. */
  const exportSession = (s: RecordedSession) => {
    downloadTextFile(
      `anatolab-session-${new Date(s.meta.at).toISOString().slice(0, 10)}.json`,
      JSON.stringify(s, null, 2),
      'application/json',
    )
  }

  /** Import a shared session file (the teacher distributes the JSON). */
  const importSession = async (file: File) => {
    const session = parseSessionJson(await file.text())
    if (session == null) {
      toast.error(t('classroom.replayBadFile'))
      return
    }
    saveRecordedSession(session)
    setSessions(listRecordedSessions())
    toast.success(t('classroom.replayImportedToast'))
  }

  /** Drop one recorded session from the local library. */
  const removeSession = (at: number) => {
    deleteRecordedSession(at)
    setSessions(listRecordedSessions())
  }

  /** The overlay quiz's grading: SM-2 (the mastery pipeline) + the LOCAL
   *  ledger — a replay never broadcasts anything. */
  const gradeReplayQuiz = (caseId: string, pick: number): boolean => {
    const c = allCases.find((x) => x.id === caseId) ?? null
    if (c == null) return false
    const ok = pick === c.answer
    useProgressStore.getState().addResult(c.localizationSid, ok)
    const row: LedgerRow = {
      room: 'replay',
      seat: seat.length > 0 ? seat : 'self',
      caseId: c.id,
      caseTitle: c.title,
      pick,
      correct: ok,
      at: new Date().toISOString(),
    }
    if (appendLedgerRow(row)) void appendLedgerRowAsync(row)
    return ok
  }

  /** CLASS-WEBRTC: apply the TURN/STUN configuration (opt-in enable + the
   *  credentials; rooms opened after this ride the DTLS transport). */
  const applyTurn = () => {
    const urls = turnUrls
      .split(/[\n,;]+/)
      .map((u) => u.trim())
      .filter((u) => u.length > 0)
    if (urls.some((u) => !/^(turn|turns|stun|stuns):/.test(u))) {
      toast.error(t('classroom.turnBadUrl'))
      return
    }
    const cfg: TurnConfig = {
      urls,
      username: turnUser.trim().length > 0 ? turnUser.trim() : undefined,
      credential: turnPass.length > 0 ? turnPass : undefined,
      enabled: turnCfg.enabled,
    }
    saveTurnConfig(cfg)
    setTurnCfg(cfg)
    toast.success(t('classroom.turnSaved'))
  }

  /** Toggle the WebRTC transport itself (the TURN panel's opt-in). */
  const toggleTurnEnabled = (b: boolean) => {
    const cfg: TurnConfig = { ...turnCfg, enabled: b }
    saveTurnConfig(cfg)
    setTurnCfg(cfg)
  }

  /** CLASS-P2P: pick the WebRTC connectivity profile — "direct" (no ICE
   *  servers at all: LAN/offline-first host + mDNS candidates), "stun" (the
   *  public STUN default — most NATs), or "turn" (the user-hosted relay —
   *  the strict symmetric NAT answer). Persists with the config under the
   *  same key; rooms opened after this dial the picked profile. */
  const setTurnMode = (mode: 'direct' | 'stun' | 'turn') => {
    const cfg: TurnConfig = { ...turnCfg, mode }
    saveTurnConfig(cfg)
    setTurnCfg(cfg)
  }

  // the effective profile the settings radios render (legacy configs with
  // no mode derive from their urls/enabled — TurnProfileOf is the tested map)
  const turnMode = TurnProfileOf(turnCfg) === 'turn' ? 'turn' : TurnProfileOf(turnCfg) === 'direct' ? 'direct' : 'stun'

  /** CLASS-GHOST: flip this presenter tab into (or out of) invisible
   *  observation — a presenter privilege gated by the local instructor
   *  account session (a device-local identity gate, see instructorAccounts).
   *  Entering ghost mode announces a `ghost: true` hello so a co-presenter's
   * roster skips the seat; leaving re-asserts the presenter's presence with
   *  a full welcome. While a ghost this tab neither beacons nor heartbeats
   *  (the banner states the trade-off honestly). */
  const toggleGhost = (on: boolean) => {
    if (on && instructor == null) {
      toast.error(t('classroom.ghost.noInstructor'))
      return
    }
    if (role !== 'presenter' && role !== 'ghost') return
    const ghostName = instructor?.name ?? t('classroom.presenterSeat')
    roleRef.current = on ? 'ghost' : 'presenter'
    setRole(on ? 'ghost' : 'presenter')
    if (on) {
      post({ kind: 'hello', seat: ghostName, ghost: true, at: Date.now() })
      toast.info(t('classroom.ghost.onToast'))
      return
    }
    postWelcome()
    toast.info(t('classroom.ghost.offToast'))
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
        // CLASS-GHOST: a ghost's hello is roster-INVISIBLE — no liveness
        // stamp, no activity fold, no seat bump — but the welcome still
        // answers it with the FULL state so the ghost receives the room
        if (m.ghost === true) {
          postWelcome()
          if (raceRef.current != null && raceRef.current.phase === 'running') {
            post({ kind: 'race', race: racePayloadOf(raceRef.current) })
          }
          if (breakoutsRef.current?.open === true) {
            post({ kind: 'breakout', breakouts: breakoutsRef.current })
          }
          return
        }
        // CLASS-ACTIVITY: fold the seat's honest self-report (the
        // dashboard's bars + at-risk signals read it)
        if (m.activity != null) {
          const next = { ...activityRef.current, [seatName]: m.activity }
          activityRef.current = next
          setActivity(next)
        }
        // JOIN-ROBUST: every hello refreshes the seat's liveness stamp; the
        // pure fold keeps the ref + state in step (ghosts never land here)
        seatSeenRef.current.set(seatName, Date.now())
        const nextStudents = FoldHelloIntoStudents(studentsRef.current, { seat: seatName })
        studentsRef.current = nextStudents
        setStudents(nextStudents)
        // the late joiner catches up to the running case + phase + roster
        postWelcome()
        // CLASS-RACE + CLASS-BREAKOUT: the live race and the open breakout
        // plan ride the hello too, so a late joiner renders both at once
        if (raceRef.current != null && raceRef.current.phase === 'running') {
          post({ kind: 'race', race: racePayloadOf(raceRef.current) })
        }
        if (breakoutsRef.current?.open === true) {
          post({ kind: 'breakout', breakouts: breakoutsRef.current })
        }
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
    } else if (roleRef.current === 'follower' || roleRef.current === 'ghost') {
      // the follower — and the ghost, which observes by receiving every
      // broadcast — follows the presenter's clock strictly
      if (m.kind === 'welcome') {
        // the presenter answered — the room is alive (and the liveness
        // clock restarts for the watchdog below)
        lastBeaconRef.current = Date.now()
        setPresenterFound(true)
        setPresenterLost(false)
        if (m.phase) setPhase(m.phase)
        if (m.caseId !== undefined) setCaseId(m.caseId)
        if (m.students) setStudents(m.students)
        // CLASS-THREAD + CLASS-CMAP: the board and the concept map ride the
        // welcome (a late joiner lands on the CURRENT shared state)
        if (m.threads) {
          threadsRef.current = m.threads
          setThreads(m.threads)
        }
        if (m.cmapState) {
          cmapRef.current = m.cmapState
          setCmap(m.cmapState)
        }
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
      // CLASS-BREAKOUT: a close arriving on the SUB-ROOM's channel is a
      // recall, not an end — the follower returns to the main room.
      if (m.kind === 'close') {
        const sub = activeBreakoutRef.current
        if (sub != null && sub.length > 0) {
          toast.info(tRef.current('classroom.breakoutRecalledToast'))
          leaveBreakoutRoom()
          return
        }
        setClosed(true)
        // a ghost leaves silently — it was never on the roster to begin with
        if (roleRef.current !== 'ghost') {
          toast.info(tRef.current('classroom.roomClosedToast', { code: m.code }))
        }
        leave(false)
      }
    }
    // ——— CLASS-TOOLS: the shared message kinds (both roles react; the
    // sender never receives its own broadcast, so every handler below is
    // a genuine remote arrival) ———
    // CLASS-LASER: the presenter's beam lands — pulse the shared stage and
    // float the LIVE chip for 3 s
    if (m.kind === 'laser' && m.laserSid) {
      applyLaser(m.laserSid, m.at ?? Date.now())
    }
    // CLASS-PIN-3D: a pin lands on the shared board (any participant's);
    // followers' stages auto-focus + flash the pinned structure
    if (m.kind === 'pin3d' && m.pin) {
      applyPin(m.pin)
      setStagePinned(true)
      if (roleRef.current === 'follower') {
        mgrRef.current?.focusOn(m.pin.sid)
        mgrRef.current?.pulse(m.pin.sid, 900)
      }
      recorderRef.current?.record({ t: 'pin', at: m.pin.at, sid: m.pin.sid, color: m.pin.color, seat: m.pin.seat })
    }
    if (m.kind === 'pin3d-clear') setPins([])
    // CLASS-RACE: the presenter-authoritative snapshot — everyone renders
    // it; the current player's answers ride 'race' with raceAnswer back
    if (m.kind === 'race' && m.race) {
      setRace(m.race)
      if (m.race.phase === 'running') setStagePinned(true)
    }
    if (m.kind === 'race' && m.raceAnswer && roleRef.current === 'presenter') {
      const st = raceRef.current
      if (st == null || st.id !== m.raceAnswer.id || st.currentItem !== m.raceAnswer.item) return
      applyRace({ t: 'answer', at: Date.now(), seat: m.seat ?? '', sid: m.raceAnswer.sid })
    }
    // CLASS-BREAKOUT: the plan broadcast (assignments + the open flag)
    if (m.kind === 'breakout' && m.breakouts && roleRef.current === 'follower') {
      setBreakouts(m.breakouts)
    }
    // CLASS-THREAD: a post, vote or removal lands on every tab (each is a
    // genuine remote arrival — the sender never receives its own broadcast;
    // removals re-validate the author-or-presenter rule on arrival)
    if (m.kind === 'thread' && m.thread) {
      applyThread(m.thread)
    }
    if (m.kind === 'thread-vote' && m.threadVote) {
      applyThreadVoteLocally(m.threadVote)
    }
    if (m.kind === 'thread-remove' && m.threadRemove) {
      applyThreadRemoveLocally(m.threadRemove, m.role === 'presenter')
    }
    // CLASS-CMAP: the concept-map deltas apply on every tab (the presenter
    // stays canonical for the welcome's full-state rebroadcast)
    if (m.kind === 'cmap-node' && m.cmapNode) {
      applyCmapDelta(ApplyCmapNode(cmapRef.current, m.cmapNode))
    }
    if (m.kind === 'cmap-edge' && m.cmapEdge) {
      applyCmapDelta(ApplyCmapEdge(cmapRef.current, m.cmapEdge))
    }
    if (m.kind === 'cmap-clear') {
      applyCmapDelta(EmptyCmap())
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
  // CLASS-ACTIVITY: every heartbeat re-carries the honest self-report, so
  // the presenter's dashboard stays current; a ghost neither beacons nor
  // heartbeats (invisible by contract)
  useEffect(() => {
    if (role === 'none') return
    const id = setInterval(() => {
      if (roleRef.current === 'presenter') postWelcome()
      else if (roleRef.current === 'follower' && seat) {
        post({ kind: 'hello', seat, activity: myActivity(seat), at: Date.now() })
      }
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
        transportRef.current?.post({
          kind: 'hello',
          seat: seatRef.current,
          activity: myActivity(seatRef.current),
          at: Date.now(),
        })
      }
    }, 1500)
    return () => clearInterval(fast)
    // myActivity reads live stores through getState calls only (no reactive
    // closure values), so the interval re-reads it freshly every beat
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
  // dropped or fell back to local still claimed 'Relay room').
  // CLASS-WEBRTC + CLASS-OFFLINE ride the same beat: the live sub-path
  // (socket vs DTLS) refreshes, and a reconnected transport flushes the
  // offline queue back out through the live channel.
  useEffect(() => {
    if (role === 'none') return
    const id = setInterval(() => {
      const tr = transportRef.current
      setTransportKind(tr?.kind ?? 'local')
      setWebrtcLive(tr?.transport ?? null)
      if (tr != null && tr.connected) {
        void FlushOutbox(async (row) => {
          if (transportRef.current?.connected !== true) return false
          transportRef.current?.post(JSON.parse(row.payload) as RoomMessage)
          return true
        }).catch(() => undefined)
      }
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

  /** Presenter: create the room. CLASS-THREAD: the presenter's capped
   *  local board copy restores (a mid-class reload keeps the discussion; the
   *  welcome carries it onward to everyone). */
  const createRoom = () => {
    const c = makeCode()
    setCode(c)
    setRole('presenter')
    setPhase('lobby')
    setStudents([])
    setTally({})
    setPresenterFound(true)
    const restored = loadThreads()
    setThreads(restored)
    threadsRef.current = restored
    setCmap(null)
    cmapRef.current = null
    setActivity({})
    activityRef.current = {}
    void openChannel('presenter', c)
  }

  /** Follower: join an existing room by code. With an imported roster the
   *  follower's seat is their roster name (a select of the class); free
   *  names still work for un-rostered visitors. The code is normalized
   *  (trimmed, upper-cased, spaces stripped) before the 6-glyph check so
   *  pasted codes with stray characters still join. CLASS-LINK: the
   *  cross-institution row's relay + token ride the join as the override. */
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
    void openChannel('follower', c, mySeat, {
      relay: joinRelay.trim(),
      token: joinToken.trim(),
    })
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

  /** Presenter: stage a case and open the brief. CLASS-BREAKOUT relays
   *  the staged case into every open sub-room; CLASS-REPLAY tapes the
   *  case + phase events. */
  const startCase = (c: ClinicalCase) => {
    setCaseId(c.id)
    setPhase('brief')
    setTally({})
    // TALLY-DEDUPE: the per-seat pick ledger belongs to ONE case
    pickersRef.current.clear()
    setMyPick(null)
    post({ kind: 'case', caseId: c.id })
    post({ kind: 'phase', phase: 'brief' })
    postToSubRooms({ kind: 'case', caseId: c.id })
    postToSubRooms({ kind: 'phase', phase: 'brief' })
    recorderRef.current?.record({ t: 'case', at: Date.now(), caseId: c.id })
    recorderRef.current?.record({ t: 'phase', at: Date.now(), phase: 'brief' })
  }

  /** Presenter: advance the room one phase (the open sub-rooms and the
   *  session tape follow along). */
  const nextPhase = () => {
    const i = PHASES.indexOf(phase)
    const next = PHASES[Math.min(PHASES.length - 1, i + 1)] as Phase
    setPhase(next)
    post({ kind: 'phase', phase: next })
    postToSubRooms({ kind: 'phase', phase: next })
    recorderRef.current?.record({ t: 'phase', at: Date.now(), phase: next })
    if (next === 'diagnose') setTally({})
  }

  /** Follower: submit the diagnosis pick into the room — and LEDGER-01:
   *  the graded row lands in EVERY tab's ledger (the local append plus the
   *  'ledger' broadcast the recipients append identically), and the OPFS
   *  shared ledger carries it to the peer analytics + instructor export.
   *  A ghost never picks (invisible by contract). */
  const submitPick = (i: number) => {
    if (myPick != null || liveCase == null || role === 'ghost') return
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
    // CLASS-TOOLS: the whole tool rail resets with the room — the
    // sub-room channels close, the boards clear, an open tape closes
    subRoomsRef.current.forEach((tr) => tr.post({ kind: 'close' }))
    subRoomsRef.current.forEach((tr) => tr.close())
    subRoomsRef.current.clear()
    setBreakouts(null)
    breakoutsRef.current = null
    setActiveBreakout(null)
    activeBreakoutRef.current = null
    mainCodeRef.current = ''
    roomRelayRef.current = ''
    setRoomRelayUrl('')
    setRoomToken('')
    roomTokenRef.current = ''
    setPins([])
    setLaserLive(null)
    setLaserArmed(false)
    setPinsArmed(false)
    setStagePinned(false)
    setRace(null)
    raceRef.current = null
    myRaceItemRef.current = -1
    // CLASS-THREAD + CLASS-CMAP: the shared boards reset with the room (the
    // presenter's capped local thread copy persists for the next room)
    setThreads([])
    threadsRef.current = []
    setCmap(null)
    cmapRef.current = null
    setDiscussionOpen(false)
    setCmapOpen(false)
    setActivity({})
    activityRef.current = {}
    setLastPickSid(null)
    setPinProjections({})
    if (recorderRef.current != null) {
      const session = recorderRef.current.stop()
      recorderRef.current = null
      setRecording(false)
      if (session.events.length > 1) {
        saveRecordedSession(session)
        setSessions(listRecordedSessions())
      }
    }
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
                {/* CLASS-LINK: a shared guest link can carry ANOTHER
                    institution's relay (and its gate token) — the honest
                    badge states the cross-origin dial, and the advanced row
                    below lets anyone override both before joining */}
                {linkedCrossOrigin && (
                  <div
                    className="flex items-start gap-1.5 rounded-xl border border-primary/30 bg-primary-soft/40 px-2.5 py-1.5 text-[0.6875rem] leading-relaxed text-primary"
                    data-testid="classroom-linked-badge"
                  >
                    <Link2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <p className="m-0 font-semibold">{t('classroom.link.badge')}</p>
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
                {/* CLASS-LINK: the advanced row — a full relay URL override
                    plus its token (session-only, never localStorage). A
                    shared guest link pre-fills both; the typed values win
                    over anything the page remembered. */}
                <details className="group rounded-xl border border-line bg-surface/60">
                  <summary className="cursor-pointer select-none list-none px-3 py-2 text-xs font-bold text-ink-soft transition-colors hover:text-primary">
                    <span className="flex items-center gap-1.5">
                      <Radio className="size-3.5 text-ink-faint" aria-hidden />
                      {t('classroom.link.advanced')}
                    </span>
                  </summary>
                  <div className="grid gap-2 border-t border-line px-3 py-3">
                    <label
                      htmlFor="al-join-relay"
                      className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint"
                    >
                      {t('classroom.link.relayLabel')}
                    </label>
                    <input
                      id="al-join-relay"
                      className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
                      placeholder="ws://relay.institution.example:8787"
                      value={joinRelay}
                      aria-label={t('classroom.link.relayLabel')}
                      onChange={(e) => setJoinRelay(e.target.value)}
                    />
                    <label
                      htmlFor="al-join-token"
                      className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint"
                    >
                      {t('classroom.link.tokenLabel')}
                    </label>
                    <input
                      id="al-join-token"
                      className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
                      placeholder="…"
                      value={joinToken}
                      aria-label={t('classroom.link.tokenLabel')}
                      onChange={(e) => setJoinToken(e.target.value)}
                    />
                    <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
                      {t('classroom.link.note')}
                    </p>
                  </div>
                </details>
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
                  {/* CLASS-LINK: the token a token-gated relay expects (a
                      SHA1-handshake gate set on the server side) — paired
                      with the relay URL above, kept for this session only */}
                  <label
                    htmlFor="al-relay-token"
                    className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint"
                  >
                    {t('classroom.link.tokenLabel')}
                  </label>
                  <input
                    id="al-relay-token"
                    className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
                    placeholder="…"
                    aria-label={t('classroom.link.tokenLabel')}
                    value={relayToken}
                    onChange={(e) => setRelayToken(e.target.value)}
                  />
                  <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
                    {t('classroom.link.note')}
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
   *  is no longer a dead end that forces a full page reload. CLASS-LINK:
   *  the last join's override re-dials, so a guest link survives a rejoin. */
  const rejoinRoom = () => {
    setClosed(false)
    setPresenterFound(false)
    setPresenterLost(false)
    setWaitSeconds(0)
    setMyPick(null)
    void openChannel('follower', code, seat, lastJoinOverrideRef.current ?? undefined)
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
        <Badge variant={isGhost ? 'amber' : isPresenter ? 'default' : 'amber'}>
          {isGhost ? t('classroom.ghost.badge') : isPresenter ? t('classroom.presenter') : t('classroom.follower')}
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
              number; a follower yet to sync shows its own seat only. A ghost
              observes — it is never a seat in anyone's count. */}
          {Math.max(students.length, isPresenter || isGhost ? 0 : 1)} {t('classroom.seats')}
        </span>
        {/* CLASS-OFFLINE: the queued-messages chip — the transport is down
            and N outbound messages wait for the connection to come back */}
        {queued > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="outline" className="gap-1 font-semibold" data-testid="classroom-queued">
                <Radio className="size-3 animate-pulse" aria-hidden />
                {t('classroom.queuedChip', { count: queued })}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>{t('classroom.queuedChipHint')}</TooltipContent>
          </Tooltip>
        )}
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
            {/* CLASS-GHOST: the presenter-privilege invisible-observation
                toggle — gated by the local instructor account session (the
                button explains itself when the gate is closed) */}
            {(isPresenter || isGhost) && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5"
                    disabled={instructor == null && !isGhost}
                    onClick={() => toggleGhost(!isGhost)}
                    title={instructor == null ? t('classroom.ghost.noInstructor') : t('classroom.ghost.toggleHint')}
                  >
                    {isGhost ? <Eye className="size-3.5" aria-hidden /> : <EyeOff className="size-3.5" aria-hidden />}
                    {t('classroom.ghost.toggle')}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {instructor == null ? t('classroom.ghost.noInstructor') : t('classroom.ghost.toggleHint')}
                </TooltipContent>
              </Tooltip>
            )}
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

      {/* CLASS-GHOST: the honest ghost-mode banner — what being invisible
          means, and the one trade-off (the presence beacons stop while this
          tab is the ghost, so the room needs its presenter back for late
          joiners) */}
      {isGhost && (
        <div
          className="mt-2 flex items-start gap-2 rounded-xl border border-amber/40 bg-amber-soft/40 px-3 py-2"
          role="status"
          data-testid="classroom-ghost-banner"
        >
          <EyeOff className="mt-0.5 size-4 shrink-0 text-amber" aria-hidden />
          <p className="m-0 text-xs font-semibold leading-relaxed text-amber">{t('classroom.ghost.note')}</p>
        </div>
      )}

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
                        onClick={() => (!isPresenter && !isGhost ? submitPick(i) : undefined)}
                        title={closed ? t('classroom.roomClosed') : isPresenter || isGhost ? t('classroom.presenterDrives') : undefined}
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
                    postToSubRooms({ kind: 'phase', phase: 'lobby' })
                    recorderRef.current?.record({ t: 'phase', at: Date.now(), phase: 'lobby' })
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

      {/* ——— CLASS-TOOLS: the classroom's tool rail — the shared 3D stage
          plus the collapsible panel stack (laser, pins, race, breakouts,
          replay, tutoring, peer review, TURN, dashboard, concept map).
          One section, no page restructuring — every panel owns its own
          block. ——— */}
      <Card className="mt-3" data-testid="classroom-tools">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-1.5 text-base">
            <Wrench className="size-4 text-primary" aria-hidden />
            {t('classroom.toolsTitle')}
            {activeBreakout != null && (
              <Badge variant="outline" className="ml-1 font-mono text-xs">
                {activeBreakout}
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {/* the shared 3D stage — mounted when the rail is open or a 3D
              tool demands it (a laser, a pin, a running race); the system
              follows the live case and the picker can override. The
              projected shared-pin markers overlay the stage box (Known
              Issue 10) — pointer-events off, the list stays the interface */}
          {stageActive && (
            <div className="grid gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="al-stage-system"
                  className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint"
                >
                  {t('classroom.stageSystem')}
                </label>
                <select
                  id="al-stage-system"
                  className="rounded-lg border border-line bg-surface px-2 py-1 text-xs font-semibold"
                  value={stageSystem}
                  onChange={(e) => setStageSystem(e.target.value as SystemId)}
                >
                  {SYSTEMS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {/* a running race hides the labels — the target must be
                    hunted by name, not read off the mesh */}
                <span className="text-[0.625rem] text-ink-faint">
                  {race?.phase === 'running' ? t('classroom.stageLabelsOff') : t('classroom.stageHint')}
                </span>
              </div>
              {stageAllowed ? (
                <ClassroomStage
                  system={stageSystem}
                  mgrRef={mgrRef}
                  onPick={stagePick}
                  labels={race?.phase === 'running' ? false : undefined}
                  boxRef={stageBoxRef}
                  overlay={<SharedPinMarkers pins={pins} projections={pinProjections} />}
                />
              ) : (
                <p className="m-0 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink-soft">
                  {t('classroom.stageAgeGated')}
                </p>
              )}
            </div>
          )}
          <Collapsible open={toolsOpen} onOpenChange={setToolsOpen}>
            <div className="flex flex-wrap items-center gap-2">
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5">
                  <Wrench className="size-3.5" aria-hidden />
                  {toolsOpen ? t('classroom.toolsHide') : t('classroom.toolsShow')}
                </Button>
              </CollapsibleTrigger>
              {/* CLASS-THREAD: the discussion toggle opens the slide-over
                  board — it lives OUTSIDE the collapsible so both roles can
                  open the discussion without unfolding the whole rail */}
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => setDiscussionOpen(true)}
                title={t('classroom.discussion.hint')}
              >
                <MessageSquare className="size-3.5" aria-hidden />
                {t('classroom.discussion.title')}
                {threads.length > 0 && (
                  <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[0.5625rem] font-black text-primary">
                    {threads.length}
                  </span>
                )}
              </Button>
              <span className="text-[0.6875rem] leading-relaxed text-ink-faint">
                {t('classroom.toolsHint')}
              </span>
            </div>
            <CollapsibleContent className="grid gap-3 pt-3">
              {/* CLASS-WEBRTC: the TURN/STUN configuration (opt-in) */}
              <div
                className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3"
                data-testid="classroom-turn"
              >
                <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
                  <Radio className="size-3.5 text-primary" aria-hidden />
                  {t('classroom.turnTitle')}
                  {webrtcLive != null && (
                    <span
                      className={cn(
                        'ml-auto rounded-full px-2 py-0.5 text-[0.5625rem] font-black uppercase',
                        webrtcLive === 'webrtc'
                          ? 'bg-primary-soft text-primary'
                          : 'bg-surface-2 text-ink-faint',
                      )}
                    >
                      {webrtcLive === 'webrtc' ? t('classroom.turnLiveWebrtc') : t('classroom.turnLiveWs')}
                    </span>
                  )}
                </p>
                <label className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
                  <input
                    type="checkbox"
                    checked={turnCfg.enabled === true}
                    onChange={(e) => toggleTurnEnabled(e.target.checked)}
                    className="accent-[color:var(--primary)]"
                  />
                  {t('classroom.turnEnable')}
                </label>
                {/* CLASS-P2P: the connectivity profile radios — Direct P2P (no
                    ICE servers at all: LAN/offline-first host + mDNS), STUN
                    (the public default — most NATs), TURN (the user-hosted
                    relay — the strict symmetric NAT answer, where no direct
                    path exists at all). The honest copy states the limits. */}
                <div className="grid gap-1.5">
                  <span
                    className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint"
                    role="presentation"
                  >
                    {t('classroom.turn.modeLabel')}
                  </span>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('classroom.turn.modeLabel')}>
                    {([
                      ['direct', 'modeDirect', 'modeDirectNote'],
                      ['stun', 'modeStun', 'modeStunNote'],
                      ['turn', 'modeTurn', 'modeTurnNote'],
                    ] as const).map(([mode, labelKey, noteKey]) => (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={turnMode === mode}
                        className={cn(
                          'rounded-full border px-2.5 py-1 text-[0.6875rem] font-black transition-colors',
                          turnMode === mode
                            ? 'border-primary bg-primary-soft text-primary'
                            : 'border-line bg-surface text-ink-faint hover:border-primary',
                        )}
                        onClick={() => setTurnMode(mode)}
                        title={t(`classroom.turn.${noteKey}`)}
                      >
                        {t(`classroom.turn.${labelKey}`)}
                      </button>
                    ))}
                  </div>
                  <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
                    {t(`classroom.turn.${turnMode === 'direct' ? 'modeDirectNote' : turnMode === 'stun' ? 'modeStunNote' : 'modeTurnNote'}`)}
                  </p>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="al-turn-urls">{t('classroom.turnUrls')}</Label>
                  <textarea
                    id="al-turn-urls"
                    className="al-in min-h-14 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
                    placeholder={'turn:turn.example.org:3478\nstun:stun.example.org:3478'}
                    value={turnUrls}
                    onChange={(e) => setTurnUrls(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="al-turn-user">{t('classroom.turnUser')}</Label>
                    <Input
                      id="al-turn-user"
                      className="h-8 text-xs"
                      autoComplete="off"
                      value={turnUser}
                      onChange={(e) => setTurnUser(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="al-turn-pass">{t('classroom.turnPass')}</Label>
                    <Input
                      id="al-turn-pass"
                      type="password"
                      className="h-8 text-xs"
                      autoComplete="off"
                      value={turnPass}
                      onChange={(e) => setTurnPass(e.target.value)}
                    />
                  </div>
                </div>
                <Button variant="outline" size="sm" className="gap-1.5" onClick={applyTurn}>
                  {t('classroom.turnApply')}
                </Button>
                <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
                  {t('classroom.turnNote')}
                </p>
              </div>
              <LaserPointer
                role={role}
                armed={laserArmed}
                onArm={(b) => {
                  setLaserArmed(b)
                  if (b) setPinsArmed(false)
                }}
                live={laserLive}
                nameOf={nameOf}
              />
              <SharedPins
                role={role}
                armed={pinsArmed}
                onArm={(b) => {
                  setPinsArmed(b)
                  if (b) setLaserArmed(false)
                }}
                pins={pins}
                onClear={() => {
                  setPins([])
                  post({ kind: 'pin3d-clear' })
                }}
                onFocus={(sid) => {
                  mgrRef.current?.focusOn(sid)
                  mgrRef.current?.pulse(sid, 900)
                }}
                nameOf={nameOf}
                blocked={isGhost ? t('classroom.ghost.toolsOff') : undefined}
              />
              <RelayRace
                role={role}
                mySeat={seat}
                race={race}
                onStart={startRace}
                onSkip={() => {
                  const st = raceRef.current
                  if (st != null && st.turn != null) {
                    applyRace({ t: 'skip', at: Date.now(), seat: st.turn.seat })
                  }
                }}
                onAbort={() => {
                  const st = raceRef.current
                  if (st == null) {
                    setRace(null)
                    return
                  }
                  applyRace({ t: 'end', at: Date.now() })
                  raceRef.current = null
                }}
                stageReady={stageActive && stageAllowed && stageBundle != null}
              />
              <BreakoutPanel
                role={role}
                seats={students}
                mySeat={seat}
                plan={breakouts}
                activeBreakout={activeBreakout}
                onOpen={openBreakouts}
                onRecall={recallBreakouts}
                onBroadcastCase={broadcastCaseToSubRooms}
                onJoin={joinBreakoutRoom}
                onLeave={leaveBreakoutRoom}
                webrtcOn={turnCfg.enabled === true}
              />
              <ReplayPlayer
                role={role}
                sessions={sessions}
                recording={recording}
                onToggleRecord={toggleRecording}
                onDelete={removeSession}
                onExport={exportSession}
                onImport={(f) => void importSession(f)}
                mgrRef={mgrRef}
                cases={allCases}
                onQuizGraded={gradeReplayQuiz}
              />
              <TutoringPanel role={role} mySeat={seat} />
              <PeerReviewPanel role={role} mySeat={seat} />
              {/* CLASS-DASH: the presenter-only analytics panel — the
                  per-system heatmap, the lab-completion bars and the at-risk
                  table, all derived from the local ledger + the seats'
                  self-reported activity. A ghost is not the presenter: the
                  dashboard hides while observing. */}
              {isPresenter && <InstructorDashboard seats={students} activity={activity} />}
              {/* CLASS-CMAP: the shared concept map — a toggle button in the
                  rail (visible to both roles) reveals the spatial board; a
                  ghost reads but never edits */}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={cmapOpen ? 'default' : 'outline'}
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setCmapOpen(!cmapOpen)}
                  title={t('classroom.cmap.hint')}
                >
                  <Network className="size-3.5" aria-hidden />
                  {t('classroom.cmap.title')}
                </Button>
              </div>
              {cmapOpen && (
                <SharedConceptMap
                  role={role}
                  mySeat={role === 'presenter' || role === 'ghost' ? t('classroom.presenterSeat') : seat}
                  state={cmap}
                  onAddNode={postCmapNode}
                  onMoveNode={postCmapNode}
                  onAddEdge={postCmapEdge}
                  onRemoveNode={removeCmapNode}
                  onRemoveEdge={removeCmapEdge}
                  onClear={clearCmap}
                  blocked={isGhost ? t('classroom.ghost.toolsOff') : undefined}
                />
              )}
            </CollapsibleContent>
          </Collapsible>
        </CardContent>
      </Card>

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

      {/* CLASS-THREAD: the slide-over discussion board — both roles open it
          from the tools rail; posts, replies, votes and (author/presenter)
          removals ride the room's own channel */}
      <DiscussionBoard
        open={discussionOpen}
        onClose={() => setDiscussionOpen(false)}
        role={role}
        mySeat={role === 'presenter' || role === 'ghost' ? t('classroom.presenterSeat') : seat}
        threads={threads}
        onPost={postThread}
        onVote={voteThread}
        onRemove={removeThread}
        anchorSid={lastPickSid}
        caseId={caseId}
        caseLabel={liveCase?.title ?? null}
        nameOf={nameOf}
        blocked={isGhost ? t('classroom.ghost.toolsOff') : undefined}
      />
    </section>
  )
}

/**
 * ClassroomStage — CLASS-TOOLS: the room's shared compact 3D view. The
 * page already renders the case text; this stage is where the 3D tools
 * live — the laser's clicks, the pin drops, the relay race's answers and
 * the replay's camera restores all ride the SAME SceneManager (one
 * canvas, one manager). It is the atlas's own Viewer3D, sized for the
 * tools rail, with labels forced OFF while a race runs (the target must
 * be hunted by its name, not read off the mesh). The optional overlay
 * layers absolutely-positioned content (the projected pin markers)
 * INSIDE the stage box, pointer-events off.
 */
function ClassroomStage({
  system,
  mgrRef,
  onPick,
  labels,
  overlay,
  boxRef,
}: {
  system: SystemId
  mgrRef: React.RefObject<SceneManager | null>
  onPick: (sid: string | null) => void
  labels?: boolean
  /** an absolutely-positioned layer rendered inside the stage container. */
  overlay?: React.ReactNode
  /** the stage container ref (the pin projection measures through it). */
  boxRef?: React.Ref<HTMLDivElement>
}) {
  const build = useMemo(() => () => buildSystem(system), [system])
  const nameOf = useCallback(
    (sid: string) => structureByIdGlobal(sid)?.structure.name.en ?? sid,
    [],
  )
  return (
    <div
      ref={boxRef}
      className="relative h-72 w-full overflow-hidden rounded-2xl border border-line bg-surface sm:h-80"
      data-testid="classroom-stage"
    >
      <Viewer3D
        build={build}
        nameOf={nameOf}
        onPick={onPick}
        onReady={(m) => {
          mgrRef.current = m
        }}
        realFor={system}
        labels={labels}
        className="h-full w-full"
      />
      {overlay}
    </div>
  )
}
