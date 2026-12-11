import { afterEach, describe, expect, it } from 'vitest'
import { KanjiDB, type Card } from '../db/db'
import { applyLeechSettings, leechOutcome, sweepLeeches } from './leech'
import { scheduleCard } from './schedule'

const card = (over: Partial<Card>): Card => ({
  id: 'kanji:日', itemType: 'kanji', itemId: '日', due: 0,
  fsrs: { lapses: 0 }, suspended: false, leech: false, learnedAt: 0, ...over,
})

describe('applyLeechSettings', () => {
  it('flags and auto-suspends at threshold when auto-suspend is on', () => {
    const c = card({ fsrs: { lapses: 5 } })
    expect(applyLeechSettings(c, { leechThreshold: 5, leechAutoSuspend: true }))
      .toMatchObject({ leech: true, suspended: true })
  })
  it('flags only when auto-suspend is off', () => {
    const c = card({ fsrs: { lapses: 9 } })
    expect(applyLeechSettings(c, { leechThreshold: 5, leechAutoSuspend: false }))
      .toMatchObject({ leech: true, suspended: false })
  })
  it('no change when already consistent', () => {
    expect(applyLeechSettings(card({}), { leechThreshold: 5, leechAutoSuspend: true })).toBeNull()
  })
  it('raising the threshold clears the flag but never auto-unsuspends', () => {
    const c = card({ fsrs: { lapses: 5 }, leech: true, suspended: true })
    expect(applyLeechSettings(c, { leechThreshold: 8, leechAutoSuspend: true }))
      .toMatchObject({ leech: false, suspended: true })
  })
})

describe('leechOutcome', () => {
  it('derives flag/suspension from a fresh schedule', () => {
    expect(leechOutcome({ lapses: 5 }, false, { leechThreshold: 5, leechAutoSuspend: true }))
      .toEqual({ leech: true, suspended: true })
    expect(leechOutcome({ lapses: 4 }, false, { leechThreshold: 5, leechAutoSuspend: true }))
      .toEqual({ leech: false, suspended: false })
    expect(leechOutcome({ lapses: 0 }, true, { leechThreshold: 5, leechAutoSuspend: true }))
      .toEqual({ leech: false, suspended: true })
  })
})

describe('live lapse accumulation through the FSRS scheduler', () => {
  it('a 5th Again crosses the threshold and auto-suspends', () => {
    const t = 1_700_000_000_000
    const existing = {
      state: 2, stability: 30, difficulty: 5, elapsed_days: 30, scheduled_days: 30,
      reps: 10, lapses: 4, due: t, last_review: t - 30 * 86_400_000,
    }
    const sched = scheduleCard(existing, 'again', t)
    expect((sched.fsrs as unknown as { lapses: number }).lapses).toBe(5)
    expect(leechOutcome(sched.fsrs, false, { leechThreshold: 5, leechAutoSuspend: true }))
      .toEqual({ leech: true, suspended: true })
  })
  it('a Good at 4 lapses does not cross', () => {
    const t = 1_700_000_000_000
    const existing = {
      state: 2, stability: 30, difficulty: 5, elapsed_days: 30, scheduled_days: 30,
      reps: 10, lapses: 4, due: t, last_review: t - 30 * 86_400_000,
    }
    const sched = scheduleCard(existing, 'good', t)
    expect(leechOutcome(sched.fsrs, false, { leechThreshold: 5, leechAutoSuspend: true }).leech).toBe(false)
  })
})

let dbs: KanjiDB[] = []
afterEach(async () => {
  for (const d of dbs) await d.delete()
  dbs = []
})

describe('sweepLeeches', () => {
  it('updates only cards whose flag/suspension changes', async () => {
    const db = new KanjiDB('leech-' + Math.random())
    dbs.push(db)
    await db.cards.bulkPut([
      card({ id: 'kanji:日', fsrs: { lapses: 6, state: 2, stability: 10 } }),
      card({ id: 'kanji:月', itemId: '月', fsrs: { lapses: 1, state: 2, stability: 10 } }),
    ])
    const changed = await sweepLeeches(db, { leechThreshold: 5, leechAutoSuspend: true })
    expect(changed).toBe(1)
    expect(await db.cards.get('kanji:日')).toMatchObject({ leech: true, suspended: true })
    expect(await db.cards.get('kanji:月')).toMatchObject({ leech: false, suspended: false })
  })
})
