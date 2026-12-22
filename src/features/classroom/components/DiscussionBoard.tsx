import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { ChevronUp, MessageSquare, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { RoomRole, ThreadPayload } from "@/lib/classroomTransport"
import { cn } from "@/lib/utils"

// the classroom's own UI fragment installs before the first render

/**
 * DiscussionBoard — CLASS-THREAD: the room's threaded, asynchronous
 * discussion. Posts and replies ride the room as 'thread' messages (the
 * relay is payload-blind — no server change), votes ride 'thread-vote'
 * (one toggle per seat), and removals ride 'thread-remove' (the author or
 * the presenter only — every client re-validates before applying). The
 * board is session-lived: the PRESENTER's client rebroadcasts the full list
 * in every welcome so late joiners see it, and keeps a capped local copy
 * ("al-classroom-threads", presenter only) that survives a mid-class reload.
 *
 * The pure engine below (forest building, vote toggling, removal rules) is
 * exported and tested headlessly — the panel itself is a slide-over both
 * roles can open, grouped by anchor (a structure sid or the staged case),
 * with list/listitem roles and the pin-list timestamp style.
 */

/** The board's hard cap (the oldest post is evicted — LRU). */
export const THREAD_CAP = 500

/** The localStorage key the presenter's capped board copy persists under. */
const THREADS_KEY = "al-classroom-threads"

/** One post plus its nested replies (a forest node). */
export interface ThreadPost {
  post: ThreadPayload
  replies: ThreadPost[]
}

/** One anchor group: every post tied to one structure sid, one lab/case
 *  topic, or the general board. */
export interface ThreadGroup {
  /** 'sid' | 'lab' | 'general'. */
  kind: "sid" | "lab" | "general"
  /** the anchor's identity (a sid, a lab topic id) — '' for the general board. */
  anchor: string
  /** the group's newest post timestamp (drives the ordering). */
  latestAt: number
  posts: ThreadPost[]
}

/** Insert or replace one post by id, keep the board time-ordered and
 *  capped. Pure. */
export function UpsertThread(threads: ReadonlyArray<ThreadPayload>, post: ThreadPayload): ThreadPayload[] {
  const next = threads.filter((p) => p.id !== post.id)
  next.push(post)
  next.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
  return next.slice(-THREAD_CAP)
}

/** Toggle one seat's vote on one post (a second tap withdraws the vote).
 *  Unknown ids change nothing. Pure. */
export function ApplyThreadVote(
  threads: ReadonlyArray<ThreadPayload>,
  vote: { id: string; seat: string },
): ThreadPayload[] {
  return threads.map((p) => {
    if (p.id !== vote.id) return p
    const votes = p.votes ?? []
    const has = votes.includes(vote.seat)
    return { ...p, votes: has ? votes.filter((s) => s !== vote.seat) : [...votes, vote.seat] }
  })
}

/** Who may remove a post: its author, or the presenter (a ghost never may).
 *  Pure. */
export function CanRemoveThread(
  post: ThreadPayload,
  remover: { seat: string; role: RoomRole },
): boolean {
  if (remover.role === "presenter") return true
  if (remover.role === "ghost") return false
  return post.seat === remover.seat
}

/** Remove one post AND its whole reply subtree (a reply whose root is gone
 *  would be an orphan). Unknown ids change nothing. Pure. */
export function RemoveThread(threads: ReadonlyArray<ThreadPayload>, id: string): ThreadPayload[] {
  const doomed = new Set<string>([id])
  let grew = true
  while (grew) {
    grew = false
    for (const p of threads) {
      if (p.parentId != null && doomed.has(p.parentId) && !doomed.has(p.id)) {
        doomed.add(p.id)
        grew = true
      }
    }
  }
  return threads.filter((p) => !doomed.has(p.id))
}

/** Group the flat board into anchor groups and fold replies under their
 *  roots (a reply whose parent is missing renders as a root — the honest
 *  fallback for a capped-away ancestor). Groups order by latest activity,
 *  most recent first; posts by time, oldest first. Pure. */
export function BuildThreadForest(threads: ReadonlyArray<ThreadPayload>): ThreadGroup[] {
  const groups = new Map<string, ThreadGroup>()
  const groupOf = (p: ThreadPayload): ThreadGroup => {
    const kind: ThreadGroup["kind"] = p.sid != null ? "sid" : p.labTopic != null ? "lab" : "general"
    const anchor = kind === "sid" ? p.sid! : kind === "lab" ? p.labTopic! : ""
    const key = `${kind}:${anchor}`
    let g = groups.get(key)
    if (g == null) {
      g = { kind, anchor, latestAt: 0, posts: [] }
      groups.set(key, g)
    }
    g.latestAt = Math.max(g.latestAt, p.at)
    return g
  }
  const nodes = new Map<string, ThreadPost>()
  for (const p of threads) nodes.set(p.id, { post: p, replies: [] })
  for (const p of threads) {
    const node = nodes.get(p.id)!
    const parent = p.parentId != null ? nodes.get(p.parentId) : undefined
    if (parent != null) {
      parent.replies.push(node)
    } else {
      // a root, or an orphaned reply whose parent left the capped board
      groupOf(p).posts.push(node)
    }
  }
  // replies whose parent lives in ANOTHER group render under their parent;
  // orphaned replies land in their own group as roots (handled above)
  const sortPosts = (list: ThreadPost[]): void => {
    list.sort((a, b) => a.post.at - b.post.at || a.post.id.localeCompare(b.post.id))
    for (const n of list) sortPosts(n.replies)
  }
  for (const g of groups.values()) {
    sortPosts(g.posts)
    for (const root of g.posts) {
      let latest = root.post.at
      const walk = (n: ThreadPost): void => {
        latest = Math.max(latest, n.post.at)
        n.replies.forEach(walk)
      }
      root.replies.forEach(walk)
      g.latestAt = Math.max(g.latestAt, latest)
    }
  }
  return [...groups.values()].sort((a, b) => b.latestAt - a.latestAt || a.anchor.localeCompare(b.anchor))
}

/** Read the presenter's capped local board copy (empty when absent/corrupt). */
export function loadThreads(): ThreadPayload[] {
  try {
    const raw = localStorage.getItem(THREADS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (p): p is ThreadPayload =>
        !!p &&
        typeof p === "object" &&
        typeof (p as ThreadPayload).id === "string" &&
        typeof (p as ThreadPayload).seat === "string" &&
        typeof (p as ThreadPayload).text === "string" &&
        typeof (p as ThreadPayload).at === "number",
    )
  } catch {
    return []
  }
}

/** Persist the presenter's capped local board copy (best-effort). */
export function saveThreads(threads: ReadonlyArray<ThreadPayload>): void {
  try {
    localStorage.setItem(THREADS_KEY, JSON.stringify(threads.slice(-THREAD_CAP)))
  } catch {
    /* private mode — the board lives for this session only */
  }
}

/** The board's post timestamp (the pin list's own format). */
function timeOf(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

/** The slide-over discussion board both roles open from the tools rail. */
export function DiscussionBoard({
  open,
  onClose,
  role,
  mySeat,
  threads,
  onPost,
  onVote,
  onRemove,
  anchorSid,
  caseId,
  caseLabel,
  nameOf,
  blocked,
}: {
  open: boolean
  onClose: () => void
  role: RoomRole
  /** this tab's identity on the board (the presenter's seat label for the presenter). */
  mySeat: string
  threads: ReadonlyArray<ThreadPayload>
  onPost: (draft: { text: string; sid?: string; labTopic?: string; parentId?: string }) => void
  onVote: (id: string) => void
  onRemove: (id: string) => void
  /** the currently selected structure (the composer's structure anchor). */
  anchorSid: string | null
  /** the staged case's id (the composer's case anchor). */
  caseId: string | null
  caseLabel: string | null
  nameOf: (sid: string) => string
  /** why posting is blocked (ghost mode) — undefined leaves the composer live. */
  blocked?: string
}) {
  const { t } = useTranslation()
  const [text, setText] = useState("")
  const [anchorChoice, setAnchorChoice] = useState<"general" | "sid" | "lab">("general")
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [replyText, setReplyText] = useState("")

  // Esc closes the slide-over (a keyboard exit beside the close button).
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  const groups = useMemo(() => BuildThreadForest(threads), [threads])

  const sendPost = () => {
    const body = text.trim()
    if (body.length === 0 || blocked != null) return
    onPost({
      text: body,
      ...(anchorChoice === "sid" && anchorSid != null ? { sid: anchorSid } : {}),
      ...(anchorChoice === "lab" && caseId != null ? { labTopic: caseId } : {}),
    })
    setText("")
  }

  const sendReply = (parentId: string) => {
    const body = replyText.trim()
    if (body.length === 0 || blocked != null) return
    const parent = threads.find((p) => p.id === parentId)
    onPost({ text: body, parentId, ...(parent?.sid != null ? { sid: parent.sid } : {}), ...(parent?.labTopic != null ? labTopicOf(parent) : {}) })
    setReplyTo(null)
    setReplyText("")
  }

  const groupLabel = (g: ThreadGroup): string => {
    if (g.kind === "sid") return nameOf(g.anchor)
    if (g.kind === "lab") return g.anchor === caseId && caseLabel != null ? caseLabel : g.anchor
    return t("classroom.discussion.groupGeneral")
  }

  if (!open) return null

  return (
    <aside
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col border-l border-line bg-surface shadow-xl"
      role="complementary"
      aria-label={t("classroom.discussion.title")}
      data-testid="classroom-discussion"
    >
      {/* the slide-over header — the board's title, the count, the close button */}
      <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
        <MessageSquare className="size-4 shrink-0 text-primary" aria-hidden />
        <p className="m-0 flex-1 text-sm font-black uppercase tracking-wider text-ink-faint">
          {t("classroom.discussion.title")}
          {threads.length > 0 && (
            <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-[0.625rem] font-black text-primary">
              {threads.length}
            </span>
          )}
        </p>
        <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={onClose} aria-label={t("classroom.discussion.close")}>
          <X className="size-4" aria-hidden />
        </Button>
      </div>

      <div className="al-scroll-soft grid flex-1 content-start gap-3 overflow-y-auto px-3 py-3" role="list">
        {groups.length === 0 ? (
          <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t("classroom.discussion.empty")}</p>
        ) : (
          groups.map((g) => (
            <section key={`${g.kind}:${g.anchor}`} className="grid gap-1.5">
              <p className="m-0 truncate text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
                {groupLabel(g)}
              </p>
              <div className="grid gap-1.5" role="list">
                {g.posts.map((node) => (
                  <PostRow
                    key={node.post.id}
                    node={node}
                    depth={0}
                    role={role}
                    mySeat={mySeat}
                    onVote={onVote}
                    onRemove={onRemove}
                    replyTo={replyTo}
                    replyText={replyText}
                    setReplyText={setReplyText}
                    onReplyOpen={(id) => {
                      setReplyTo(id)
                      setReplyText("")
                    }}
                    onReplySend={sendReply}
                    onReplyCancel={() => setReplyTo(null)}
                    blocked={blocked}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      {/* the composer — a text input plus the anchor picker (structure / staged case / general) */}
      <div className="grid gap-2 border-t border-line px-3 py-2.5">
        {blocked != null ? (
          <p className="m-0 rounded-lg border border-amber/40 bg-amber-soft/40 px-2.5 py-1.5 text-[0.6875rem] font-bold text-amber">
            {blocked}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="al-thread-anchor" className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                {t("classroom.discussion.anchorLabel")}
              </label>
              <select
                id="al-thread-anchor"
                className="rounded-lg border border-line bg-surface px-2 py-1 text-xs font-semibold"
                value={anchorChoice}
                onChange={(e) => setAnchorChoice(e.target.value as "general" | "sid" | "lab")}
              >
                <option value="general">{t("classroom.discussion.anchorGeneral")}</option>
                {anchorSid != null && <option value="sid">{t("classroom.discussion.anchorStructure")} — {nameOf(anchorSid)}</option>}
                {caseId != null && <option value="lab">{t("classroom.discussion.anchorCase")}{caseLabel ? ` — ${caseLabel}` : ""}</option>}
              </select>
            </div>
            <div className="flex gap-2">
              <input
                className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs"
                placeholder={t("classroom.discussion.composerPlaceholder")}
                aria-label={t("classroom.discussion.composerLabel")}
                value={text}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    sendPost()
                  }
                }}
              />
              <Button size="sm" className="gap-1.5" disabled={text.trim().length === 0} onClick={sendPost}>
                {t("classroom.discussion.post")}
              </Button>
            </div>
          </>
        )}
        <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("classroom.discussion.note")}</p>
      </div>
    </aside>
  )
}

/** One post row: the author, the time, the text, the vote toggle, reply and
 *  delete controls, and its nested replies. */
function PostRow({
  node,
  depth,
  role,
  mySeat,
  onVote,
  onRemove,
  replyTo,
  replyText,
  setReplyText,
  onReplyOpen,
  onReplySend,
  onReplyCancel,
  blocked,
}: {
  node: ThreadPost
  depth: number
  role: RoomRole
  mySeat: string
  onVote: (id: string) => void
  onRemove: (id: string) => void
  replyTo: string | null
  replyText: string
  setReplyText: (v: string) => void
  onReplyOpen: (id: string) => void
  onReplySend: (id: string) => void
  onReplyCancel: () => void
  blocked?: string
}) {
  const { t } = useTranslation()
  const post = node.post
  const votes = post.votes ?? []
  const mine = votes.includes(mySeat)
  const canRemove = CanRemoveThread(post, { seat: mySeat, role })
  return (
    <div role="listitem" className={cn("grid gap-1 rounded-xl border border-line bg-surface px-2.5 py-2", depth > 0 && "bg-surface-2/50")}>
      <p className="m-0 flex items-center gap-1.5 text-[0.625rem] font-bold text-ink-faint">
        <span className="truncate text-ink-soft">{post.name ?? post.seat}</span>
        <span aria-hidden>·</span>
        <span className="shrink-0 tabular-nums">{timeOf(post.at)}</span>
      </p>
      <p className="m-0 whitespace-pre-wrap break-words text-xs leading-relaxed text-ink">{post.text}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant={mine ? "soft" : "ghost"}
          size="sm"
          className="h-6 gap-1 px-1.5 text-[0.6875rem]"
          disabled={blocked != null}
          onClick={() => onVote(post.id)}
          aria-label={t("classroom.discussion.votesLabel")}
          title={t("classroom.discussion.votesLabel")}
        >
          <ChevronUp className="size-3.5" aria-hidden />
          <span className="font-black tabular-nums">{votes.length}</span>
        </Button>
        {blocked == null && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-1.5 text-[0.6875rem]"
            onClick={() => (replyTo === post.id ? onReplyCancel() : onReplyOpen(post.id))}
          >
            {t("classroom.discussion.reply")}
          </Button>
        )}
        {canRemove && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 gap-1 px-1.5 text-[0.6875rem]"
            onClick={() => onRemove(post.id)}
            title={t("classroom.discussion.removeHint")}
          >
            <Trash2 className="size-3" aria-hidden />
            {t("classroom.discussion.remove")}
          </Button>
        )}
      </div>
      {replyTo === post.id && (
        <div className="flex gap-1.5 pt-0.5">
          <input
            className="al-in w-full rounded-lg border border-line bg-surface px-2 py-1 text-xs"
            placeholder={t("classroom.discussion.replyPlaceholder")}
            value={replyText}
            autoFocus
            onChange={(e) => setReplyText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                onReplySend(post.id)
              }
              if (e.key === "Escape") onReplyCancel()
            }}
          />
          <Button size="sm" className="h-7 px-2 text-[0.6875rem]" disabled={replyText.trim().length === 0} onClick={() => onReplySend(post.id)}>
            {t("classroom.discussion.reply")}
          </Button>
        </div>
      )}
      {node.replies.length > 0 && (
        <div className="grid gap-1.5 border-l-2 border-line pl-2" role="list">
          {node.replies.map((child) => (
            <PostRow
              key={child.post.id}
              node={child}
              depth={depth + 1}
              role={role}
              mySeat={mySeat}
              onVote={onVote}
              onRemove={onRemove}
              replyTo={replyTo}
              replyText={replyText}
              setReplyText={setReplyText}
              onReplyOpen={onReplyOpen}
              onReplySend={onReplySend}
              onReplyCancel={onReplyCancel}
              blocked={blocked}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** A reply inherits its parent's lab anchor (kept as a helper so the spread
 *  above stays readable). */
function labTopicOf(parent: ThreadPayload): { labTopic: string } {
  return { labTopic: parent.labTopic! }
}
