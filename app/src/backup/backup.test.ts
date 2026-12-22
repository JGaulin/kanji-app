import { afterEach, describe, expect, it } from 'vitest'
import { KanjiDB } from '../db/db'
import { exportBackup, importBackup, latestChangeAt, parseBackup } from './backup'

let dbs: KanjiDB[] = []
function freshDB() {
  const d = new KanjiDB('test-' + Math.random())
  dbs.push(d)
  return d
}
afterEach(async () => {
  for (const d of dbs) await d.delete()
  dbs = []
})

describe('backup', () => {
  it('round-trips all data through export → JSON → import', async () => {
    const a = freshDB()
    await a.cards.add({ id: 'word:1', itemType: 'word', itemId: '1', due: 5, fsrs: { s: 1 }, suspended: true, leech: false, learnedAt: 1 })
    await a.reviewLogs.add({ cardId: 'word:1', rating: 'again', wrongPicks: ['word:2'], timestamp: 9 })
    await a.definitionEdits.add({ itemKey: 'kanji:日', meanings: ['sun', 'day'], updatedAt: 3 })
    await a.settings.add({ key: 'leechThreshold', value: 8 })
    await a.optionShows.add({ id: 'kanji:日|kanji:月', targetId: 'kanji:日', optionId: 'kanji:月', shown: 5, lastAt: 4 })

    const json = JSON.stringify(await exportBackup(a))
    const b = freshDB()
    await b.cards.add({ id: 'word:999', itemType: 'word', itemId: '999', due: 0, fsrs: null, suspended: false, leech: false, learnedAt: 0 })
    await importBackup(b, parseBackup(json))

    expect(await b.cards.toArray()).toEqual(await a.cards.toArray())
    expect(await b.reviewLogs.count()).toBe(1)
    expect((await b.definitionEdits.get('kanji:日'))?.meanings).toEqual(['sun', 'day'])
    expect((await b.settings.get('leechThreshold'))?.value).toBe(8)
    expect((await b.optionShows.get('kanji:日|kanji:月'))?.shown).toBe(5)
  })

  it('latestChangeAt tracks the newest timestamped change', async () => {
    const db = freshDB()
    expect(await latestChangeAt(db)).toBeNull()
    await db.definitionEdits.add({ itemKey: 'word:1', meanings: ['x'], updatedAt: 500 })
    expect(await latestChangeAt(db)).toBe(500)
    await db.reviewLogs.add({ cardId: 'word:1', rating: 'good', wrongPicks: [], timestamp: 900 })
    await db.cards.add({ id: 'kanji:日', itemType: 'kanji', itemId: '日', due: 0, fsrs: { last_review: 700 }, suspended: false, leech: false, learnedAt: 100 })
    expect(await latestChangeAt(db)).toBe(900)
  })

  it('imports pre-excludedPairs backups with an empty pairs table', () => {
    const old = JSON.stringify({
      app: 'kanji-app', schema: 1, exportedAt: '2026-01-01T00:00:00.000Z',
      data: { cards: [], reviewLogs: [], confusions: [], definitionEdits: [], settings: [] },
    })
    expect(parseBackup(old).data.excludedPairs).toEqual([])
    expect(parseBackup(old).data.optionShows).toEqual([])
  })

  it('rejects files that are not backups', () => {
    expect(() => parseBackup('{"app":"other"}')).toThrow(/not a Kanji app backup/)
    expect(() => parseBackup('not json')).toThrow()
  })
})
