import { describe, expect, it } from 'vitest'
import { MapActivities, MILESTONES, type ActivityInput } from '@/lib/competencyMap'

/** An all-zero activity sheet. */
function empty(): ActivityInput {
  return {
    labs: 0,
    labsBreadth: 0,
    cases: 0,
    classroom: 0,
    teachBacks: 0,
    exams: 0,
    lessons: 0,
    atlas: 0,
    studyDays: 0,
  }
}

describe('MILESTONES', () => {
  it('covers both frameworks with unique ids', () => {
    const ids = MILESTONES.map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(MILESTONES.some((m) => m.framework === 'ACGME')).toBe(true)
    expect(MILESTONES.some((m) => m.framework === 'CanMEDS')).toBe(true)
  })

  it('every milestone names a real activity input', () => {
    for (const m of MILESTONES) {
      expect(Object.keys(empty())).toContain(m.from)
      expect(m.milestone.length).toBeGreaterThan(10)
    }
  })
})

describe('MapActivities', () => {
  it('an empty sheet maps every milestone to level 0', () => {
    const rows = MapActivities(empty())
    expect(rows).toHaveLength(MILESTONES.length)
    for (const row of rows) {
      expect(row.level).toBe(0)
      expect(row.evidenceCount).toBe(0)
    }
  })

  it('one engagement lifts the milestone to level 1', () => {
    const rows = MapActivities({ ...empty(), cases: 1 })
    const patientCare = rows.find((r) => r.id === 'acgme-patient-care')!
    expect(patientCare.level).toBe(1)
    expect(patientCare.evidenceCount).toBe(1)
  })

  it('five engagements reach level 2, fourteen stays at 2', () => {
    const five = MapActivities({ ...empty(), exams: 5 })
    expect(five.find((r) => r.id === 'acgme-practice-based-learning')!.level).toBe(2)
    const fourteen = MapActivities({ ...empty(), exams: 14 })
    expect(fourteen.find((r) => r.id === 'acgme-practice-based-learning')!.level).toBe(2)
  })

  it('level 3 needs 15+ evidence AND breadth where the milestone tracks it', () => {
    // the CanMEDS Medical Expert milestone tracks lab breadth
    const narrow = MapActivities({ ...empty(), labs: 20, labsBreadth: 1 })
    expect(narrow.find((r) => r.id === 'canmeds-medical-expert')!.level).toBe(2)
    const broad = MapActivities({ ...empty(), labs: 20, labsBreadth: 3 })
    expect(broad.find((r) => r.id === 'canmeds-medical-expert')!.level).toBe(3)
  })

  it('milestones without a breadth companion reach level 3 on volume alone', () => {
    const rows = MapActivities({ ...empty(), lessons: 30 })
    expect(rows.find((r) => r.id === 'canmeds-scholar')!.level).toBe(3)
  })

  it('one activity can feed two milestones (ACGME + CanMEDS views)', () => {
    const rows = MapActivities({ ...empty(), teachBacks: 6 })
    const acgme = rows.find((r) => r.id === 'acgme-communication')!
    const canmeds = rows.find((r) => r.id === 'canmeds-communicator')!
    expect(acgme.level).toBe(2)
    expect(canmeds.level).toBe(2)
    expect(rows.filter((r) => r.evidenceCount === 6)).toHaveLength(2)
  })

  it('keeps the definition labels on every row (framework, competency, milestone)', () => {
    const rows = MapActivities({ ...empty(), atlas: 2 })
    const row = rows.find((r) => r.id === 'acgme-medical-knowledge')!
    expect(row.framework).toBe('ACGME')
    expect(row.competency).toBe('Medical Knowledge')
    expect(row.milestone).toContain('atlas')
  })
})
