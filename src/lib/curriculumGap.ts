/**
 * curriculumGap.ts — the curriculum gap analyzer (CURR-09): competencies
 * whose coverage ledger still shows holes get their next steps — the labs
 * and structures to open. Two recommendation modes, both pure:
 * · a row that MAPPED items recommends the un-started mapped items
 *   themselves (the instructor already chose them);
 * · a row whose import resolved nothing at all (unknown ids, typos)
 *   recommends by TOKEN OVERLAP — the competency's own vocabulary
 *   (sentence + system + authored item strings) against every lab topic
 *   and structure name, so "Trace the cardiac cycle" finds the
 *   cardiac-cycle lab. The page feeds the coverage rows the curriculum
 *   lib already builds, so the student's mastery rides along for free.
 */
import type { CurriculumCoverage, CurriculumItem } from "@/lib/curriculum"

/** The lab side of the recommendation input — one physiology lab topic as
 *  the registry knows it (id, human title, owning system, optional tags). */
export interface GapLab {
  /** the lab topic id, e.g. "cardiac-cycle" — also the /physiology route segment. */
  id: string
  /** the human title, e.g. "Cardiac cycle". */
  title: string
  /** the owning system id, e.g. "cardiovascular" (system-less labs ride "overview"). */
  system: string
  /** extra content tags — matched exactly like title tokens. */
  tags?: string[]
}

/** The structure side of the recommendation input — one atlas structure as
 *  the shared search index knows it (sid, name, owning system, tags). */
export interface GapStructure {
  /** the structure id, e.g. "left-ventricle" — also the /atlas route segment. */
  sid: string
  /** the human name, e.g. "Left ventricle". */
  name: string
  /** the owning system id, e.g. "cardiovascular". */
  system: string
  /** extra content tags — matched exactly like name tokens. */
  tags?: string[]
}

/** One recommended lab, with the human sentence explaining the pick. */
export interface RecommendedLab {
  id: string
  title: string
  reason: string
}

/** One recommended structure, with the human sentence explaining the pick. */
export interface RecommendedStructure {
  sid: string
  name: string
  system: string
  reason: string
}

/** One competency whose coverage still has holes, plus what to study. */
export interface UncoveredCompetency {
  id: string
  title: string
  /** how many of the row's items still lack progress — the authored item
   *  count stands in (at least one) when the import resolved nothing. */
  missingCount: number
  recommendedLabs: RecommendedLab[]
  recommendedStructures: RecommendedStructure[]
}

/** The gap analyzer's whole report. */
export interface GapReport {
  uncoveredCompetencies: UncoveredCompetency[]
  /** percent of competencies whose mapped items ALL carry progress (a
   *  row that resolved nothing is never covered). */
  coveragePercent: number
  totalCompetencies: number
  coveredCompetencies: number
}

/** What the core matcher returns: one ranked list per recommendation kind. */
export interface RecommendationSet {
  recommendedLabs: RecommendedLab[]
  recommendedStructures: RecommendedStructure[]
}

/** Token overlap ignores pure grammar — these words carry no signal. */
const STOPWORDS = new Set(["the", "of", "and", "in", "to", "a", "with", "for"])

/** How many recommendations of each kind one competency lists at most. */
const MAX_RECOMMENDATIONS = 3

/** The human reason for a directly-mapped pick. */
const MAPPED_REASON = "mapped in your curriculum; not started yet"

/** Split text into lowercase word tokens: any run of non-alphanumerics
 *  breaks words (spaces, hyphens, punctuation), stopwords and single
 *  characters drop — curriculum codes like "2.4.1" are noise, not signal. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length > 1 && !STOPWORDS.has(tok))
}

/** A lab's whole matching surface as one token list: id + title + system + tags. */
function labTokens(lab: GapLab): string[] {
  return tokenize([lab.id, lab.title, lab.system, ...(lab.tags ?? [])].join(" "))
}

/** A structure's whole matching surface as one token list: sid + name + system + tags. */
function structureTokens(st: GapStructure): string[] {
  return tokenize([st.sid, st.name, st.system, ...(st.tags ?? [])].join(" "))
}

/** A competency's whole keyword surface: its sentence, its scoped system
 *  and its authored item strings (a mapped id is a strong keyword even
 *  when it failed to resolve against the content index). */
function competencyTokens(item: CurriculumItem): string[] {
  return tokenize([item.competency, item.system ?? "", ...item.items].join(" "))
}

/** The tokens both sides share, ordered by first appearance in the
 *  competency's own vocabulary (so the reason sentence reads naturally). */
function sharedTokens(competency: string[], candidate: string[]): string[] {
  const candidateSet = new Set(candidate)
  const seen = new Set<string>()
  const shared: string[] = []
  for (const tok of competency) {
    if (candidateSet.has(tok) && !seen.has(tok)) {
      seen.add(tok)
      shared.push(tok)
    }
  }
  return shared
}

/** The human reason for a token-overlap pick: the shared vocabulary —
 *  minus the system token when richer words exist (the system still
 *  counts toward the score, it just reads better out of the sentence). */
function vocabularyReason(shared: string[], system: string): string {
  const systemToken = tokenize(system)[0] ?? ""
  const words = shared.filter((tok) => tok !== systemToken)
  return `shares the ${(words.length > 0 ? words : shared).join(" ")} vocabulary`
}

/** Plain string comparison — locale-independent, so the ranked lists stay
 *  deterministic across machines and ICU builds. */
function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** The core matcher: which labs and structures a competency's vocabulary
 *  points at, ranked by shared token count descending (ties break on id
 *  ascending for determinism) and capped at MAX_RECOMMENDATIONS of each
 *  kind. Only candidates sharing at least one meaningful token surface. */
export function recommendFor(
  competency: CurriculumItem,
  labs: GapLab[],
  structures: GapStructure[],
): RecommendationSet {
  const comp = competencyTokens(competency)
  const scoredLabs = labs
    .map((lab) => ({ lab, shared: sharedTokens(comp, labTokens(lab)) }))
    .filter((s) => s.shared.length > 0)
    .sort((a, b) => b.shared.length - a.shared.length || compareStrings(a.lab.id, b.lab.id))
    .slice(0, MAX_RECOMMENDATIONS)
  const scoredStructures = structures
    .map((st) => ({ st, shared: sharedTokens(comp, structureTokens(st)) }))
    .filter((s) => s.shared.length > 0)
    .sort((a, b) => b.shared.length - a.shared.length || compareStrings(a.st.sid, b.st.sid))
    .slice(0, MAX_RECOMMENDATIONS)
  return {
    recommendedLabs: scoredLabs.map((s) => ({
      id: s.lab.id,
      title: s.lab.title,
      reason: vocabularyReason(s.shared, s.lab.system),
    })),
    recommendedStructures: scoredStructures.map((s) => ({
      sid: s.st.sid,
      name: s.st.name,
      system: s.st.system,
      reason: vocabularyReason(s.shared, s.st.system),
    })),
  }
}

/** Build the whole gap report from the coverage rows the curriculum lib
 *  already produced: every competency NOT yet fully covered becomes an
 *  entry with its missing count and its recommendations — the un-started
 *  mapped items when the import mapped some, token-overlap picks when it
 *  mapped none. Pure: no stores, no IO, no clock. */
export function buildGapReport(
  coverage: CurriculumCoverage[],
  labs: GapLab[],
  structures: GapStructure[],
): GapReport {
  const labById = new Map(labs.map((lab) => [lab.id, lab]))
  const structureBySid = new Map(structures.map((st) => [st.sid, st]))
  const uncoveredCompetencies: UncoveredCompetency[] = []
  let coveredCompetencies = 0
  for (const row of coverage) {
    const fullyCovered = row.resolved.length > 0 && row.covered >= row.resolved.length
    if (fullyCovered) {
      coveredCompetencies += 1
      continue
    }
    if (row.resolved.length > 0) {
      // the instructor's own mapping names the next steps; only the items
      // still without progress are recommended
      const coveredIds = new Set(row.coveredIds)
      const recommendedLabs: RecommendedLab[] = []
      const recommendedStructures: RecommendedStructure[] = []
      for (const resolved of row.resolved) {
        if (coveredIds.has(resolved.sid)) continue
        if (resolved.kind === "lab") {
          const lab = labById.get(resolved.sid)
          if (lab != null && recommendedLabs.length < MAX_RECOMMENDATIONS) {
            recommendedLabs.push({ id: lab.id, title: lab.title, reason: MAPPED_REASON })
          }
        } else {
          const st = structureBySid.get(resolved.sid)
          if (st != null && recommendedStructures.length < MAX_RECOMMENDATIONS) {
            recommendedStructures.push({
              sid: st.sid,
              name: st.name,
              system: st.system,
              reason: MAPPED_REASON,
            })
          }
        }
      }
      uncoveredCompetencies.push({
        id: row.item.code,
        title: row.item.competency,
        missingCount: row.resolved.length - row.covered,
        recommendedLabs,
        recommendedStructures,
      })
    } else {
      // nothing resolved at all — token overlap over the whole corpus
      const recs = recommendFor(row.item, labs, structures)
      uncoveredCompetencies.push({
        id: row.item.code,
        title: row.item.competency,
        missingCount: Math.max(1, row.item.items.length),
        recommendedLabs: recs.recommendedLabs,
        recommendedStructures: recs.recommendedStructures,
      })
    }
  }
  const totalCompetencies = coverage.length
  const coveragePercent =
    totalCompetencies > 0 ? Math.round((coveredCompetencies / totalCompetencies) * 100) : 0
  return { uncoveredCompetencies, coveragePercent, totalCompetencies, coveredCompetencies }
}
