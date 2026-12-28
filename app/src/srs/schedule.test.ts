import { describe, expect, it } from 'vitest'
import { knownFsrsCard, scheduleCard, snapDueToDay, startOfLocalDay } from './schedule'

describe('scheduleCard', () => {
  it('Good schedules further out than Again for a new card', () => {
    const t = 1_700_000_000_000
    const good = scheduleCard(null, 'good', t)
    const again = scheduleCard(null, 'again', t)
    expect(good.due).toBeGreaterThan(t)
    expect(again.due).toBeLessThan(good.due)
  })
  it('reschedules an existing serialized card', () => {
    const first = scheduleCard(null, 'good', 1_700_000_000_000)
    const second = scheduleCard(first.fsrs, 'good', first.due)
    expect(second.due).toBeGreaterThan(first.due)
  })
  it('snaps >=1-day intervals to local midnight of the due date', () => {
    const t = new Date(2026, 11, 11, 15, 0, 0).getTime() // Dec 11, 3pm local
    const reviewCard = {
      state: 2, stability: 1, difficulty: 5, lapses: 0, reps: 1,
      due: t, last_review: t - 86_400_000, elapsed_days: 1, scheduled_days: 1,
    }
    const good = scheduleCard(reviewCard, 'good', t)
    expect(new Date(good.due).getHours()).toBe(0)
    expect(new Date(good.due).getMinutes()).toBe(0)
    expect(good.due).toBeGreaterThan(t + 2 * 86_400_000)
    expect(good.due).toBeLessThan(t + 8 * 86_400_000)
    expect(good.fsrs.due).toBe(good.due)
  })
  it('keeps learning-step (Again) dues at exact minute times', () => {
    const t = new Date(2026, 11, 11, 15, 0, 0).getTime()
    const reviewCard = {
      state: 2, stability: 1, difficulty: 5, lapses: 0, reps: 1,
      due: t, last_review: t - 86_400_000, elapsed_days: 1, scheduled_days: 1,
    }
    const again = scheduleCard(reviewCard, 'again', t)
    expect(again.due).toBe(t + 10 * 60_000)
  })
})

describe('knownFsrsCard', () => {
  it('creates a review-state card with the given stability, snapped to its due day', () => {
    const dueMs = new Date(2026, 11, 20, 15, 0, 0).getTime()
    const c = knownFsrsCard(30, dueMs, dueMs - 86_400_000)
    expect(c.stability).toBe(30)
    expect(c.state).toBe(2)
    expect(c.due).toBe(new Date(2026, 11, 20).getTime())
  })
})

describe('snapDueToDay / startOfLocalDay', () => {
  it('snaps only >=1-day intervals', () => {
    const due = new Date(2026, 11, 12, 15, 0, 0).getTime()
    expect(snapDueToDay(due, 1)).toBe(new Date(2026, 11, 12).getTime())
    expect(snapDueToDay(due, 30)).toBe(new Date(2026, 11, 12).getTime())
    expect(snapDueToDay(due, 0)).toBe(due)
  })
  it('startOfLocalDay is local midnight', () => {
    const ms = new Date(2026, 0, 5, 23, 59, 59).getTime()
    expect(startOfLocalDay(ms)).toBe(new Date(2026, 0, 5).getTime())
  })
})

