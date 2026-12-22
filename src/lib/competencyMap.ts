/**
 * competencyMap.ts — competency milestone tracking (pure, no DOM).
 *
 * Maps AnatoLab's own activity records onto the two widely used medical
 * education competency frameworks (ACGME core competencies, CanMEDS roles)
 * as self-reported approximations: each milestone is backed by a countable
 * in-app activity (labs completed, cases walked, exams, teach-backs…), and
 * the level thresholds are transparent (1 = engaged once, 2 = engaged 5+,
 * 3 = engaged 15+ with breadth). This is NOT a formal assessment — the
 * page says so plainly — it is an honest mirror of what the student
 * actually did in the app.
 */

/** The countable activities, derived from the progress store + ledger. */
export interface ActivityInput {
  /** physiology labs completed to the end (total runs). */
  labs: number
  /** distinct lab topics completed at least once. */
  labsBreadth: number
  /** clinical case walkthroughs (distinct clinical cases walked). */
  cases: number
  /** classroom relay sessions (graded ledger rows). */
  classroom: number
  /** teach-back sessions completed. */
  teachBacks: number
  /** mock exams and graded printed sheets. */
  exams: number
  /** lessons read through to the end. */
  lessons: number
  /** distinct structures studied in the atlas/quiz rounds. */
  atlas: number
  /** days with any recorded study activity. */
  studyDays: number
}

/** One milestone definition — which activity feeds which competency. */
export interface MilestoneDef {
  id: string
  framework: "ACGME" | "CanMEDS"
  /** the framework's own competency/role name (official vocabulary). */
  competency: string
  /** what the student did in AnatoLab that counts as evidence. */
  milestone: string
  /** the activity the evidence count comes from. */
  from: keyof ActivityInput
  /** an optional breadth companion — level 3 additionally needs ≥2 of it. */
  breadthFrom?: keyof ActivityInput
}

/** The frameworks' official competency names (proper vocabulary, not UI copy). */
export const MILESTONES: readonly MilestoneDef[] = [
  {
    id: "acgme-medical-knowledge",
    framework: "ACGME",
    competency: "Medical Knowledge",
    milestone: "Anatomy knowledge built through atlas study and quiz rounds",
    from: "atlas",
  },
  {
    id: "acgme-patient-care",
    framework: "ACGME",
    competency: "Patient Care",
    milestone: "Clinical case walkthroughs read end to end",
    from: "cases",
  },
  {
    id: "acgme-practice-based-learning",
    framework: "ACGME",
    competency: "Practice-Based Learning & Improvement",
    milestone: "Self-testing habits: mock exams and graded printed sheets",
    from: "exams",
  },
  {
    id: "acgme-systems-based-practice",
    framework: "ACGME",
    competency: "Systems-Based Practice",
    milestone: "Classroom relay participation with peers",
    from: "classroom",
  },
  {
    id: "acgme-communication",
    framework: "ACGME",
    competency: "Interpersonal & Communication Skills",
    milestone: "Teach-back sessions: explaining structures aloud",
    from: "teachBacks",
  },
  {
    id: "acgme-professionalism",
    framework: "ACGME",
    competency: "Professionalism",
    milestone: "Consistent study discipline across recorded study days",
    from: "studyDays",
  },
  {
    id: "canmeds-medical-expert",
    framework: "CanMEDS",
    competency: "Medical Expert",
    milestone: "Physiology labs completed across systems",
    from: "labs",
    breadthFrom: "labsBreadth",
  },
  {
    id: "canmeds-communicator",
    framework: "CanMEDS",
    competency: "Communicator",
    milestone: "Structured explanations rehearsed in teach-back mode",
    from: "teachBacks",
  },
  {
    id: "canmeds-collaborator",
    framework: "CanMEDS",
    competency: "Collaborator",
    milestone: "Shared classroom sessions and graded relays",
    from: "classroom",
  },
  {
    id: "canmeds-scholar",
    framework: "CanMEDS",
    competency: "Scholar",
    milestone: "Lessons and lectures read through to the end",
    from: "lessons",
  },
]

/** One milestone's computed progress. */
export interface MilestoneProgress {
  id: string
  framework: MilestoneDef["framework"]
  competency: string
  milestone: string
  /** how many of the backing activities happened. */
  evidenceCount: number
  /** 0 = not started · 1 = engaged once · 2 = 5+ · 3 = 15+ with breadth. */
  level: 0 | 1 | 2 | 3
}

/** The level thresholds, documented and rendered on the page. */
export const MILESTONE_LEVELS: { level: 0 | 1 | 2 | 3; min: number; label: string }[] = [
  { level: 0, min: 0, label: "not started" },
  { level: 1, min: 1, label: "engaged once" },
  { level: 2, min: 5, label: "engaged 5+" },
  { level: 3, min: 15, label: "engaged 15+ with breadth" },
]

/** Map the activity counts onto the milestone list (pure). */
export function MapActivities(inputs: ActivityInput): MilestoneProgress[] {
  return MILESTONES.map((def) => {
    const count = inputs[def.from]
    // level 3 additionally needs breadth (≥2 distinct systems/topics) where
    // the milestone tracks it — raw volume alone does not cap it
    let level: MilestoneProgress["level"]
    if (count < MILESTONE_LEVELS[1]!.min) level = 0
    else if (count < MILESTONE_LEVELS[2]!.min) level = 1
    else if (count < MILESTONE_LEVELS[3]!.min) level = 2
    else if (def.breadthFrom != null && inputs[def.breadthFrom] < 2) level = 2
    else level = 3
    return {
      id: def.id,
      framework: def.framework,
      competency: def.competency,
      milestone: def.milestone,
      evidenceCount: count,
      level,
    }
  })
}
