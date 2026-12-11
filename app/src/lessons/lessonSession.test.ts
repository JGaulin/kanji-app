import { describe, expect, it } from 'vitest'
import type { Content, KanjiEntry, WordEntry } from '../content/types'
import { buildQuestion, primaryMeaning, selectNextLesson } from './lessonSession'

const kanji = (char: string, level: KanjiEntry['level'], meanings: string[], radical = '日'): KanjiEntry => ({
  id: `kanji:${char}`, char, level, meanings, onyomi: [], kunyomi: [], strokeCount: 4,
  frequency: null, radical, listed: true, orderInLevel: 0, wordIds: [],
})
const word = (id: string, written: string, level: WordEntry['level'], meanings: string[], kanjiIds: string[] = [], pos: string[] = []): WordEntry => ({
  id: `word:${id}`, jmdictId: id, written, reading: written, romaji: '', allReadings: [written], meanings, level, sourceLevel: level, pos, kanjiIds,
})

const kanjis = [kanji('日', 'n5', ['day']), kanji('本', 'n5', ['book'], '木'), kanji('月', 'n5', ['month', 'day'])]
const words = [
  word('1', '日本', 'n3', ['Japan'], ['kanji:日', 'kanji:本'], ['noun']),
  word('2', '日本人', 'n3', ['Japan'], ['kanji:日', 'kanji:本'], ['noun']), // duplicate gloss + curated pair
  word('3', '本', 'n5', ['book'], ['kanji:本'], ['noun']),
  word('4', '月曜日', 'n5', ['Monday'], ['kanji:月'], ['noun']),
  word('5', '日曜日', 'n5', ['Sunday'], ['kanji:日'], ['noun']),
]

function fixtureContent(pairs: [string, string][] = []): Content {
  return {
    kanji: kanjis,
    words,
    sequence: { n5: [], n4: [], n3: [], n2: [], n1: [] },
    kanjiById: new Map(kanjis.map((k) => [k.id, k])),
    wordById: new Map(words.map((w) => [w.id, w])),
    kanjiByChar: new Map(kanjis.map((k) => [k.char, k])),
    confusablePairs: new Set(pairs.map(([a, b]) => [a, b].sort().join('|'))),
  }
}

describe('selectNextLesson', () => {
  it('takes the next 4 unintroduced, non-suspended items', () => {
    const seq = [1, 2, 3, 4, 5, 6].map((i) => ({ type: 'word' as const, id: `word:${i}` }))
    const got = selectNextLesson(seq, new Set(['word:1']), new Set(['word:2']))
    expect(got.map((i) => i.id)).toEqual(['word:3', 'word:4', 'word:5', 'word:6'])
  })
})

describe('buildQuestion', () => {
  it('includes the target with 4 unique-gloss options', () => {
    const content = fixtureContent()
    const q = buildQuestion(content, { type: 'word', id: 'word:1' }, {
      preferredIds: new Set(words.map((w) => w.id)),
      confusions: new Map(),
      rng: () => 0.5,
    })
    expect(q.optionIds).toContain('word:1')
    expect(q.optionIds).toHaveLength(4)
    const glosses = q.optionIds.map((id) => primaryMeaning(content, id).toLowerCase())
    expect(new Set(glosses).size).toBe(4)
    expect(q.optionIds).not.toContain('word:2') // exact duplicate gloss 'Japan'
  })

  it('uses definition overrides for option text and gloss exclusion', () => {
    const content = fixtureContent()
    const overrides = new Map([
      ['word:3', ['Japan']], // dictionary gloss is 'book'; override collides with target
      ['word:4', ['Monday (custom)']],
    ])
    expect(primaryMeaning(content, 'word:4', overrides)).toBe('Monday (custom)')
    const q = buildQuestion(content, { type: 'word', id: 'word:1' }, {
      preferredIds: new Set(words.map((w) => w.id)),
      confusions: new Map(),
      meaningOverrides: overrides,
      rng: () => 0.5,
    })
    expect(q.optionIds).not.toContain('word:3')
  })

  it('honours an externally supplied (manual) pair set over content pairs', () => {
    const content = fixtureContent() // no pairs in content
    const manual = new Set([['word:1', 'word:5'].sort().join('|')])
    for (const rng of [() => 0, () => 0.99, Math.random]) {
      const q = buildQuestion(content, { type: 'word', id: 'word:1' }, {
        preferredIds: new Set(words.map((w) => w.id)),
        confusions: new Map(),
        confusablePairs: manual,
        rng,
      })
      expect(q.optionIds).not.toContain('word:5')
    }
  })

  it('never offers a curated confusable pair, even with confusion weight', () => {
    const content = fixtureContent([['word:1', 'word:5']])
    const confusions = new Map([['word:1|word:5', 9]])
    for (const rng of [() => 0, () => 0.99, Math.random]) {
      // note confusions map keys are sorted pair keys
      const map = new Map([[['word:1', 'word:5'].sort().join('|'), 9]])
      void confusions
      const q = buildQuestion(content, { type: 'word', id: 'word:1' }, {
        preferredIds: new Set(words.map((w) => w.id)),
        confusions: map,
        rng,
      })
      expect(q.optionIds).not.toContain('word:5')
    }
  })
})
