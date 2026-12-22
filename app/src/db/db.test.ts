import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { KanjiDB } from './db'

const names: string[] = []
afterEach(async () => {
  for (const n of names) await Dexie.delete(n)
  names.length = 0
})

describe('schema migrations', () => {
  it('preserves existing cards and adds excludedPairs and optionShows stores', async () => {
    const name = 'migrate-' + Math.random()
    names.push(name)
    const old = new Dexie(name)
    old.version(1).stores({
      cards: 'id, itemType, due, suspended, leech',
      reviewLogs: '++id, cardId, timestamp',
      confusions: 'id, targetId',
      definitionEdits: 'itemKey',
      settings: 'key',
    })
    await old.open()
    await old.table('cards').add({
      id: 'kanji:日', itemType: 'kanji', itemId: '日', due: 123,
      fsrs: { state: 2, stability: 30, lapses: 2 }, suspended: false, leech: false, learnedAt: 100,
    })
    await old.table('settings').add({ key: 'furigana', value: false })
    old.close()

    const db = new KanjiDB(name)
    const card = await db.cards.get('kanji:日')
    expect(card).toMatchObject({ id: 'kanji:日', due: 123 })
    expect((await db.settings.get('furigana'))?.value).toBe(false)
    expect(await db.excludedPairs.count()).toBe(0)
    expect(await db.optionShows.count()).toBe(0)
    await db.delete()
  })
})
