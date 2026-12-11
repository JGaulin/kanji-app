import { describe, expect, it } from 'vitest'
import { currentLevel, searchKanji, searchWords } from './browseLogic'
import type { KanjiEntry, Sequence, WordEntry } from './types'

const kanji: KanjiEntry[] = [
  { id: 'kanji:日', char: '日', level: 'n5', meanings: ['day', 'sun'], onyomi: ['ニチ'], kunyomi: ['ひ'], strokeCount: 4, frequency: 1, radical: '日', listed: true, orderInLevel: 0, wordIds: [] },
  { id: 'kanji:本', char: '本', level: 'n5', meanings: ['book'], onyomi: ['ホン'], kunyomi: ['もと'], strokeCount: 5, frequency: 10, radical: '木', listed: true, orderInLevel: 1, wordIds: [] },
]
const words: WordEntry[] = [
  { id: 'word:1', jmdictId: '1', written: '日本', reading: 'にっぽん', romaji: 'nippon', allReadings: ['にっぽん', 'にほん'], meanings: ['Japan'], level: 'n3', sourceLevel: 'n3', pos: ['noun'], kanjiIds: ['kanji:日', 'kanji:本'] },
  { id: 'word:2', jmdictId: '2', written: '今日', reading: 'きょう', romaji: 'kyou', allReadings: ['きょう'], meanings: ['today'], level: 'n5', sourceLevel: 'n5', pos: ['noun'], kanjiIds: ['kanji:日'] },
]
const sequence: Sequence = {
  n5: [{ type: 'kanji', id: 'kanji:日' }, { type: 'word', id: 'word:2' }, { type: 'kanji', id: 'kanji:本' }],
  n4: [{ type: 'kanji', id: 'kanji:会' }],
  n3: [{ type: 'word', id: 'word:1' }],
  n2: [],
  n1: [],
}

describe('currentLevel', () => {
  it('is the first level with an unintroduced item', () => {
    expect(currentLevel(sequence, new Set())).toBe('n5')
    expect(currentLevel(sequence, new Set(['kanji:日', 'word:2', 'kanji:本']))).toBe('n4')
  })
  it('falls back to the last level when everything is introduced', () => {
    const all = new Set(['kanji:日', 'word:2', 'kanji:本', 'kanji:会', 'word:1'])
    expect(currentLevel(sequence, all)).toBe('n1')
  })
})

describe('global search', () => {
  it('finds kanji by character, English, and kana (incl. katakana query)', () => {
    expect(searchKanji(kanji, '日').map((k) => k.char)).toEqual(['日'])
    expect(searchKanji(kanji, 'book').map((k) => k.char)).toEqual(['本'])
    expect(searchKanji(kanji, 'ニチ').map((k) => k.char)).toEqual(['日'])
    expect(searchKanji(kanji, 'ひ').map((k) => k.char)).toEqual(['日'])
  })
  it('finds words by writing, reading, and English across levels', () => {
    expect(searchWords(words, '日本').map((w) => w.id)).toEqual(['word:1'])
    expect(searchWords(words, 'キョウ').map((w) => w.id)).toEqual(['word:2'])
    expect(searchWords(words, 'japan').map((w) => w.id)).toEqual(['word:1'])
    expect(searchWords(words, 'nihon').map((w) => w.id)).toEqual(['word:1']) // alternate reading
    expect(searchWords(words, 'nippon').map((w) => w.id)).toEqual(['word:1'])
  })
  it('returns nothing for an empty query', () => {
    expect(searchWords(words, '  ')).toEqual([])
  })
})
