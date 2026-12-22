import { useEffect, useMemo, useState } from "react"
import { useLocation } from "react-router-dom"
import { ApplyPageMeta, TitleCase } from "@/lib/Seo"
import { asset } from "@/lib/utils"

/** Live content counters from public/data/stats.json, fetched once. */
interface ContentStats {
  structures: number
  labs: number
  questions: number
  flashcards: number
}

/** Module-level cache so every route re-render reuses one fetch. */
let statsCache: ContentStats | null = null
let statsPromise: Promise<ContentStats | null> | null = null

function fetchStats(): Promise<ContentStats | null> {
  if (statsCache) return Promise.resolve(statsCache)
  if (!statsPromise) {
    statsPromise = fetch(asset("data/stats.json"))
      .then((r) => (r.ok ? r.json() : null))
      .then((s: ContentStats | null) => {
        if (s) statsCache = s
        return s
      })
      .catch(() => null)
  }
  return statsPromise
}

/**
 * RouteSeo — one component, mounted inside the router, that derives each
 * route's title + description and pushes them into the document head
 * (title, description, canonical, Open Graph, Twitter). Static defaults
 * live in index.html; this layer makes them route-aware for crawlers and
 * shared links that do run the app. Counts come from the live stats file
 * so titles never drift from the shipped content.
 */
export function RouteSeo() {
  const Location = useLocation()
  const [Stats, setStats] = useState<ContentStats | null>(statsCache)

  useEffect(() => {
    void fetchStats().then((s) => {
      if (s) setStats(s)
    })
  }, [])

  const Meta = useMemo(() => {
    const Segments = Location.pathname.split("/").filter(Boolean)
    const Head = Segments[0] ?? "home"
    const Labs = Stats?.labs ?? 64
    const Questions = Stats?.questions ?? 5300

    if (Head === "atlas") {
      const System = Segments[1] ?? "body"
      if (System === "museum") {
        return {
          title: "Historical Instruments — 3D Museum | AnatoLab",
          description:
            "A 3D archive of early medical instruments — Laennec's stethoscope, the Sims speculum, the trephine and more — each modeled procedurally and mapped to the anatomy it interacts with.",
        }
      }
      if (System === "blockface") {
        return {
          title: "Block-Face Viewer — Micro-CT Reconstruction | AnatoLab",
          description:
            "The bridge between the macro 3D atlas and the microscopy stage: real histology plates stacked as a block-face volume with a depth-sweep slider.",
        }
      }
      const Subject = System === "body" ? "Whole Body" : TitleCase(System)
      return {
        title: `${Subject} — 3D Anatomy Atlas | AnatoLab`,
        description:
          System === "body"
            ? `Browse the full human body in interactive 3D — ${Stats?.structures ?? 630} structures across 11 systems, real-body meshes, X-ray views, cross-sections and textbook-depth reference cards.`
            : `Explore the ${Subject.toLowerCase()} system in interactive 3D — real-body meshes, layer depth, cross-section, X-ray mode, quizzes and high-yield reference cards.`,
      }
    }
    if (Head === "overview") {
      return {
        title: "Whole Body Overview | AnatoLab",
        description:
          "The whole-body study hub: the five depth layers the 3D model peels, live content counts, one-click jumps into every system, and the study-tool launch line — tours, circuits, dermatomes, embryology and cases.",
      }
    }
    if (Head === "clinical") {
      return {
        title: "Clinical Corner | AnatoLab",
        description:
          "Where anatomy meets the bedside: every structure's clinical pearls and viva self-test, plus the walk-the-patient case desk that deep-links straight into the live 3D atlas.",
      }
    }
    if (Head === "explorer") {
      return {
        title: "Explorer — Fullscreen 3D Anatomy Atlas | AnatoLab",
        description:
          "A fullscreen, immersive 3D anatomy browser: search every structure, filter the body by region or system in place, hide and isolate parts, snap standard views and share the exact view as a link.",
      }
    }
    if (Head === "physiology") {
      const Topic = Segments[1]
      if (Topic) {
        return {
          title: `${TitleCase(Topic)} — Physiology Lab | AnatoLab`,
          description: `Run the ${TitleCase(Topic).toLowerCase()} simulation: narrated walkthrough, live experiment sliders with normal ranges, calculators, scenario presets and self-check questions.`,
        }
      }
      return {
        title: `Physiology Lab — ${Labs} Interactive Simulations | AnatoLab`,
        description:
          "Interactive physiology labs with watch, experiment and reference modes — live parameters, graphs, equations with calculators, predict-observe-explain scenarios and narration.",
      }
    }
    if (Head === "quiz") {
      const Mode = Segments[1]
      const ModeTitle =
        Mode === "mcq" ? "MCQ Bank"
          : Mode === "flashcards" ? "Flashcards"
            : Mode === "id3d" ? "Identify in 3D"
              : Mode === "exam" ? "Mock Exams"
                : Mode === "crosssection" ? "Cross-Section Quiz"
                  : Mode === "teachback" ? "Teach-Back Voice Mode"
                    : Mode === "recall3d" ? "3D Model Recall"
                      : Mode === "occlusion" ? "Image Occlusion"
                        : "Quiz Center"
      if (Mode && Segments[2]) {
        return {
          title: `${ModeTitle} — ${TitleCase(Segments[2])} | AnatoLab`,
          description: `Practice ${ModeTitle.toLowerCase()} for the ${TitleCase(Segments[2]).toLowerCase()} system — clinical vignettes, calculations, true/false items and spaced-repetition flashcards with full explanations.`,
        }
      }
      return {
        title: `${ModeTitle} | AnatoLab`,
        description: `${Questions.toLocaleString("en-US")}+ exam-grade questions across all 11 body systems — single-best-answer MCQs, clinical vignettes, physiology calculations and true/false items, every one with a full explanation.`,
      }
    }
    if (Head === "study") {
      const Tool = Segments[1]
      if (Tool === "conceptmap") {
        return {
          title: "Concept Map — Your Study Graph | AnatoLab",
          description: "A visual graph of the structures you studied, built from your own quiz history — size by activity, color by mastery, edges from anatomy's part-of and related links.",
        }
      }
      if (Tool === "ai") {
        return {
          title: "AI Study Desk — Local Vignettes & Queries | AnatoLab",
          description: "Generated clinical vignettes and natural-language questions over the 707 structure cards through your own local model endpoint — fully offline fallbacks, nothing sent to any cloud.",
        }
      }
      return {
        title: "Study Plan Generator | AnatoLab",
        description: "Options-driven personal study plans — goal, target date, daily minutes and weakest-first ordering across the systems you choose.",
      }
    }
    if (Head === "classroom") {
      return {
        title: "Classroom Live — Multi-Device Rooms | AnatoLab",
        description: "Zero-config classroom rooms with join links and QR codes: staged case walkthroughs, a laser pointer, shared 3D pins, breakout rooms, relay races, session replay and a grade ledger.",
      }
    }
    if (Head === "progress") {
      if (Segments[1] === "analytics") {
        return {
          title: "Learning Analytics — Risk & Competencies | AnatoLab",
          description: "Predictive at-risk signals from your own local history — overdue cards, weak structures, velocity and inactivity — plus competency milestone tracking.",
        }
      }
      return {
        title: "Study Progress | AnatoLab",
        description: "Your mastery per system, spaced-repetition due counts, exam history and study streak — all stored locally on your device.",
      }
    }
    if (Head === "about") {
      return {
        title: "About AnatoLab — Sources & Methodology",
        description: "How AnatoLab is built: original code-generated content, openly licensed real-body meshes, and curated textbook references for anatomy and physiology.",
      }
    }
    return {
      title: "AnatoLab — 3D Anatomy & Physiology Lab",
      description: `An open 3D atlas of the human body for bioengineering students. Explore every system in 3D with real-body meshes, study textbook-depth reference cards, take ${Questions.toLocaleString("en-US")}+ quiz questions and run ${Labs} interactive physiology labs.`,
    }
  }, [Location.pathname, Stats])

  useEffect(() => {
    ApplyPageMeta(Meta)
  }, [Meta])

  return null
}
