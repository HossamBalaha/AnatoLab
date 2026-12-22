import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { McqKind } from "@/types/content"
import type { QuizSystemId } from "@/lib/utils"

/** The difficulty bands an MCQ run can be filtered to. */
export type QuizDifficulty = "any" | "foundational" | "clinical" | "easy" | "medium" | "hard"

/** When the run reveals correctness: per question, or only in the end review. */
export type McqFeedback = "instant" | "end"

/** The question formats an MCQ run may include. */
export type QuizKinds = McqKind | "all"

/** Flashcard study direction: prompt first, answer first, or interleaved. */
export type FlashcardDirection = "front" | "back" | "mixed"

/** Advanced MCQ bank run settings — composed on the hub's Quiz Studio. */
export interface McqRunSettings {
  systems: QuizSystemId[]
  count: number | "all"
  difficulty: QuizDifficulty
  kinds: QuizKinds[]
  timerMinutes: number
  feedback: McqFeedback
  shuffleOptions: boolean
  showExplanations: boolean
  /** the mastery loop — re-ask every question answered wrong ONCE at the
   *  end of the run, so a session can only close with a clean sheet */
  repeatWrong: boolean
  /** the pass bar — 0 hides the verdict, otherwise the summary shows a
   *  passed / below-the-bar verdict against this percentage */
  passPercent: number
  /** the adaptive ladder — when on, every next question is drawn from the
   *  1–3 difficulty band the recent answers earn (band climbs on fast
   *  correct streaks, drops on misses); the ladder itself lives only in
   *  the run's memory, never in this persisted shape */
  adaptive: boolean
}

/** Advanced 3D identification run settings. */
export interface Id3dRunSettings {
  system: QuizSystemId
  count: number
  reverse: boolean
  latinHint: boolean
  timerMinutes: number
}

/** Advanced flashcard session settings. */
export interface FlashcardsRunSettings {
  system: QuizSystemId
  direction: FlashcardDirection
  dueOnly: boolean
  /** the deck sources: atlas structures, high-yield facts, the SR lab deck
   *  (LAB-SR-01 — the labs' formula cards + scenario verdicts), or all three */
  deck: "all" | "structure" | "fact" | "lab"
  /** session size — 0 walks the full deck, otherwise the session caps at
   *  this many cards (the scheduler's order still decides WHICH cards) */
  sessionLimit: number
}

/** Custom mock-exam blueprint settings. */
export interface ExamRunSettings {
  systems: QuizSystemId[]
  perSystem: number
  id3dCount: number
  minutes: number
  timed: boolean
}

export interface QuizSettingsState {
  mcq: McqRunSettings
  id3d: Id3dRunSettings
  flashcards: FlashcardsRunSettings
  exam: ExamRunSettings
  setMcq: (patch: Partial<McqRunSettings>) => void
  setId3d: (patch: Partial<Id3dRunSettings>) => void
  setFlashcards: (patch: Partial<FlashcardsRunSettings>) => void
  setExam: (patch: Partial<ExamRunSettings>) => void
  resetMcq: () => void
  resetId3d: () => void
  resetFlashcards: () => void
  resetExam: () => void
}

/** Factory defaults for every mode — the reset target and the fresh-install state. */
export const McqDefaults: McqRunSettings = {
  systems: ["skeletal"],
  count: 10,
  difficulty: "any",
  kinds: ["all"],
  timerMinutes: 0,
  feedback: "instant",
  shuffleOptions: true,
  showExplanations: true,
  repeatWrong: false,
  passPercent: 0,
  adaptive: false,
}

export const Id3dDefaults: Id3dRunSettings = {
  system: "skeletal",
  count: 10,
  reverse: false,
  latinHint: true,
  timerMinutes: 0,
}

export const FlashcardsDefaults: FlashcardsRunSettings = {
  system: "skeletal",
  direction: "front",
  dueOnly: false,
  deck: "all",
  sessionLimit: 0,
}

export const ExamDefaults: ExamRunSettings = {
  systems: ["skeletal", "muscular", "cardiovascular", "nervous"],
  perSystem: 5,
  id3dCount: 5,
  minutes: 25,
  timed: true,
}

export const useQuizSettingsStore = create<QuizSettingsState>()(
  persist(
    (set) => ({
      mcq: { ...McqDefaults },
      id3d: { ...Id3dDefaults },
      flashcards: { ...FlashcardsDefaults },
      exam: { ...ExamDefaults },
      setMcq: (patch) => set((s) => ({ mcq: { ...s.mcq, ...patch } })),
      setId3d: (patch) => set((s) => ({ id3d: { ...s.id3d, ...patch } })),
      setFlashcards: (patch) => set((s) => ({ flashcards: { ...s.flashcards, ...patch } })),
      setExam: (patch) => set((s) => ({ exam: { ...s.exam, ...patch } })),
      resetMcq: () => set({ mcq: { ...McqDefaults } }),
      resetId3d: () => set({ id3d: { ...Id3dDefaults } }),
      resetFlashcards: () => set({ flashcards: { ...FlashcardsDefaults } }),
      resetExam: () => set({ exam: { ...ExamDefaults } }),
    }),
    {
      name: "anatolab-quiz-settings",
      version: 3,
      // v1 → v2: the advanced MCQ (mastery loop, pass bar) and flashcard
      // (session size) settings join the persisted shape — a stored v1 state
      // merges with the fresh defaults instead of resetting the student's
      // saved studio configuration
      // v2 → v3: the adaptive-difficulty toggle joins McqRunSettings — the
      // same merge keeps every other saved studio choice untouched
      migrate: (persisted) => {
        const prev = persisted as Partial<QuizSettingsState> | undefined
        if (prev == null) return { mcq: { ...McqDefaults }, id3d: { ...Id3dDefaults }, flashcards: { ...FlashcardsDefaults }, exam: { ...ExamDefaults } }
        return {
          mcq: { ...McqDefaults, ...(prev.mcq ?? {}) },
          id3d: { ...Id3dDefaults, ...(prev.id3d ?? {}) },
          flashcards: { ...FlashcardsDefaults, ...(prev.flashcards ?? {}) },
          exam: { ...ExamDefaults, ...(prev.exam ?? {}) },
        }
      },
    },
  ),
)
