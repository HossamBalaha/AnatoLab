import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Play, Square } from "lucide-react"
import { onSpeechChange, speak, speechSupported, stopSpeech } from "@/lib/speech"
import { cn, pascalTitle } from "@/lib/utils"
import type { PhysiologyFile } from "@/types/content"

/**
 * LessonNarration — LESSON-AUDIO: the "Listen to this lesson" control. The
 * lesson's readable sections become a TTS playlist — title, summary, every
 * objective (each prefixed "Objective N."), every step's label + narration,
 * then the takeaways — played sequentially through the shared speech.ts
 * speak() (which speaks ONE text at a time, so the queue lives here as an
 * index state advancing on each utterance's end). The currently spoken
 * section scrolls into view and carries a soft primary halo; the button
 * reads play/stop and hides entirely when the engine has no speech.
 */

/** One spoken chunk of the playlist — its text plus the reading-pane
 *  section the scroll should follow while it plays. */
interface NarrationChunk {
  id: string
  anchorId: string | null
  text: string
}

/** Build the lesson's narration playlist in reading order. */
function buildPlaylist(
  file: PhysiologyFile,
  objectiveLabel: (n: number) => string,
): NarrationChunk[] {
  const chunks: NarrationChunk[] = []
  chunks.push({ id: "title", anchorId: null, text: pascalTitle(file.title.en) })
  chunks.push({ id: "lecture", anchorId: "al-lesson-lecture", text: file.summary.en })
  // the objectives — each prefixed "Objective N." so the ear hears the count
  for (const [i, o] of (file.objectives?.en ?? []).entries()) {
    chunks.push({
      id: `objective-${i}`,
      anchorId: "al-lesson-objectives",
      text: `${objectiveLabel(i + 1)} ${o}`,
    })
  }
  // the narrated walk — each station's Pascal Case label then its narration
  for (const s of file.steps ?? []) {
    chunks.push({
      id: `step-${s.id}`,
      anchorId: "al-lesson-walk",
      text: `${pascalTitle(s.label.en)}. ${s.narration.en}`,
    })
  }
  // the takeaways close the reading
  for (const [i, tk] of (file.takeaways?.en ?? []).entries()) {
    chunks.push({ id: `takeaway-${i}`, anchorId: "al-lesson-takeaways", text: tk })
  }
  // an empty chunk can never be spoken — drop it up front
  return chunks.filter((c) => c.text.trim().length > 0)
}

export function LessonNarrationButton({ file }: { file: PhysiologyFile }) {
  const { t } = useTranslation()
  const chunks = useMemo(
    () =>
      speechSupported()
        ? buildPlaylist(file, (n) => t("lessons.narrationObjective", { n }))
        : [],
    [file, t],
  )
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0)
  // whether OUR utterance is the one the engine is speaking (the advance
  // signal is onSpeechChange's null AFTER ours was active)
  const mineActive = useRef(false)
  // the currently haloed section element (restored on every move/stop)
  const haloEl = useRef<HTMLElement | null>(null)

  /** Move the halo to a section — scroll it into view and outline it. */
  const focusAnchor = (anchorId: string | null) => {
    if (haloEl.current != null) {
      haloEl.current.style.boxShadow = ""
      haloEl.current = null
    }
    if (anchorId == null) return
    const el = document.getElementById(anchorId)
    if (el == null) return
    haloEl.current = el
    el.style.boxShadow = "0 0 0 2px color-mix(in srgb, var(--primary) 45%, transparent)"
    el.style.borderRadius = "0.75rem"
    el.scrollIntoView({ behavior: "smooth", block: "center" })
  }

  // the speaking loop — one effect per chunk: speak it, then advance on its
  // end (or stop when another control takes the engine)
  useEffect(() => {
    if (!playing) return
    const chunk = chunks[pos]
    if (chunk == null) {
      setPlaying(false)
      return
    }
    const id = `lesson-narration-${file.topic}-${chunk.id}`
    focusAnchor(chunk.anchorId)
    speak(id, chunk.text)
    return onSpeechChange((activeId) => {
      if (activeId === id) {
        mineActive.current = true
      } else if (activeId === null && mineActive.current) {
        // our chunk finished — the playlist moves on
        mineActive.current = false
        if (pos + 1 < chunks.length) {
          setPos(pos + 1)
        } else {
          setPlaying(false)
        }
      } else if (activeId !== null && mineActive.current) {
        // another control took the engine — our playlist ends here
        mineActive.current = false
        setPlaying(false)
      }
    })
  }, [playing, pos, chunks, file.topic])

  // a stopped playlist clears its halo
  useEffect(() => {
    if (!playing) {
      focusAnchor(null)
    }
  }, [playing])

  // leaving the lesson (or the page) stops the voice and clears the halo
  useEffect(() => {
    return () => {
      stopSpeech()
      if (haloEl.current != null) {
        haloEl.current.style.boxShadow = ""
        haloEl.current = null
      }
    }
  }, [file])

  /** Play the playlist from the top, or stop it cold. */
  const toggle = () => {
    if (playing) {
      stopSpeech()
      mineActive.current = false
      setPlaying(false)
      return
    }
    if (chunks.length === 0) return
    mineActive.current = false
    setPos(0)
    setPlaying(true)
  }

  // no engine voices — the control hides entirely
  if (!speechSupported()) return null

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={playing}
      data-testid="lesson-narration"
      title={playing ? t("lessons.narrationStop") : t("lessons.narrationListen")}
      className={cn(
        "btn btn-sm d-inline-flex align-items-center gap-1.5",
        playing ? "btn-soft" : "btn-outline",
      )}
    >
      {playing ? <Square className="size-3" aria-hidden /> : <Play className="size-3" aria-hidden />}
      <span className="hidden sm:inline">
        {playing ? t("lessons.narrationStop") : t("lessons.narrationListen")}
      </span>
    </button>
  )
}
