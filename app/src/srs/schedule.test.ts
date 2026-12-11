import { describe, expect, it } from 'vitest'
import { knownFsrsCard, scheduleCard } from './schedule'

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
})

describe('knownFsrsCard', () => {
  it('creates a review-state card with the given stability and due date', () => {
    const c = knownFsrsCard(30, 123_456, 100_000)
    expect(c.stability).toBe(30)
    expect(c.state).toBe(2)
    expect(c.due).toBe(123_456)
  })
})
