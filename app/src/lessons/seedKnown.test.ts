import { afterEach, describe, expect, it } from 'vitest'
import { KanjiDB } from '../db/db'
import { ensureSeededKnown } from './seedKnown'

let dbs: KanjiDB[] = []
const freshDB = () => {
  const d = new KanjiDB('seedtest-' + Math.random())
  dbs.push(d)
  return d
}
afterEach(async () => {
  for (const d of dbs) await d.delete()
  dbs = []
})

describe('ensureSeededKnown', () => {
  it('seeds all items at 30-day stability, spread evenly over 30 days', async () => {
    const db = freshDB()
    const items = Array.from({ length: 60 }, (_, i) => ({ type: 'word' as const, id: `word:${i}` }))
    const nowMs = 1_700_000_000_000
    const created = await ensureSeededKnown(db, items, nowMs, () => 0.999999)
    expect(created).toBe(60)
    const cards = await db.cards.toArray()
    expect(cards).toHaveLength(60)
    for (const c of cards) {
      expect((c.fsrs as { stability: number }).stability).toBe(30)
      const day = Math.round((c.due - nowMs) / 86_400_000)
      expect(day).toBeGreaterThanOrEqual(0)
      expect(day).toBeLessThanOrEqual(29)
    }
    // identity shuffle -> item i lands on day floor(i*30/60): exactly 2 per day
    const byDay = new Map<number, number>()
    for (const c of cards) {
      const day = Math.round((c.due - nowMs) / 86_400_000)
      byDay.set(day, (byDay.get(day) ?? 0) + 1)
    }
    expect([...byDay.values()].every((n) => n === 2)).toBe(true)
    expect(await ensureSeededKnown(db, items, nowMs)).toBe(0)
  })

  it('does nothing when progress already exists', async () => {
    const db = freshDB()
    await db.cards.add({ id: 'word:x', itemType: 'word', itemId: 'x', due: 0, fsrs: null, suspended: false, leech: false, learnedAt: 0 })
    expect(await ensureSeededKnown(db, [{ type: 'word', id: 'word:y' }], 0)).toBe(0)
    expect(await db.cards.count()).toBe(1)
  })
})
