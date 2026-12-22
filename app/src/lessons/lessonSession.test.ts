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

describe('buildQuestion reverse (meaning → Japanese)', () => {
  const ks = [
    kanji('日', 'n5', ['day']),
    kanji('本', 'n5', ['book'], '木'),
    kanji('月', 'n5', ['month'], '月'),
    kanji('火', 'n5', ['fire'], '火'),
    kanji('水', 'n5', ['water'], '水'),
    kanji('木', 'n5', ['tree'], '木'),
  ]
  const ws = [
    word('1', '日本', 'n3', ['Japan'], ['kanji:日', 'kanji:本'], ['noun']),
    word('2', '日本', 'n3', ['Japan (alt)'], ['kanji:日', 'kanji:本'], ['noun']), // same written form
    word('3', '本', 'n5', ['book'], ['kanji:本'], ['noun']),
    word('4', '月曜日', 'n5', ['Monday'], ['kanji:月'], ['noun']),
    word('5', '日曜日', 'n5', ['Sunday'], ['kanji:日'], ['noun']),
    word('6', '水火', 'n1', ['water and fire'], ['kanji:水', 'kanji:火'], ['noun']),
    word('7', '樹木', 'n1', ['trees'], ['kanji:木'], ['noun']),
  ]
  const content: Content = {
    kanji: ks,
    words: ws,
    sequence: { n5: [], n4: [], n3: [], n2: [], n1: [] },
    kanjiById: new Map(ks.map((k) => [k.id, k])),
    wordById: new Map(ws.map((w) => [w.id, w])),
    kanjiByChar: new Map(ks.map((k) => [k.char, k])),
    confusablePairs: new Set(),
  }

  it('offers 4 same-type Japanese forms, never duplicate writings', () => {
    const q = buildQuestion(
      content,
      { type: 'word', id: 'word:1' },
      { preferredIds: new Set(ws.map((w) => w.id)), confusions: new Map(), direction: 'reverse', rng: () => 0.5 },
    )
    expect(q.optionIds).toContain('word:1')
    expect(q.optionIds).toHaveLength(4)
    expect(q.optionIds.every((id) => id.startsWith('word:'))).toBe(true)
    expect(q.optionIds).not.toContain('word:2') // same written form 日本
    const written = q.optionIds.map((id) => content.wordById.get(id)!.written)
    expect(new Set(written).size).toBe(4)
  })

  it('applies excluded pairs and duplicate glosses in reverse too', () => {
    const c2: Content = { ...content, confusablePairs: new Set([['word:1', 'word:3'].sort().join('|')]) }
    const q = buildQuestion(
      c2,
      { type: 'word', id: 'word:1' },
      { preferredIds: new Set(ws.map((w) => w.id)), confusions: new Map(), direction: 'reverse', rng: () => 0.5 },
    )
    expect(q.optionIds).not.toContain('word:3')
    const kq = buildQuestion(
      content,
      { type: 'kanji', id: 'kanji:本' },
      { preferredIds: new Set(ks.map((k) => k.id)), confusions: new Map(), direction: 'reverse', rng: () => 0.5 },
    )
    expect(kq.optionIds).toHaveLength(4)
    expect(kq.optionIds.every((id) => id.startsWith('kanji:'))).toBe(true)
    // Forward question of the same item still offers meanings (words/kanji mix by target type).
    const fq = buildQuestion(
      content,
      { type: 'word', id: 'word:1' },
      { preferredIds: new Set(ws.map((w) => w.id)), confusions: new Map(), rng: () => 0.5 },
    )
    expect(fq.optionIds).toContain('word:1')
  })
})
