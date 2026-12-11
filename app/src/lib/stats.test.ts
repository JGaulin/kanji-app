import { describe, expect, it } from 'vitest'
import type { Card } from '../db/db'
import { summarizeActivity, summarizeCards } from './stats'

const card = (over: Partial<Card>): Card => ({
  id: 'kanji:日', itemType: 'kanji', itemId: '日', due: 0,
  fsrs: { stability: 30 }, suspended: false, leech: false, learnedAt: 100, ...over,
})

describe('summarizeCards', () => {
  it('splits kanji/words into known (>7d) and learning (<=7d)', () => {
    const s = summarizeCards([
      card({ id: 'kanji:日', fsrs: { stability: 30 } }),
      card({ id: 'kanji:月', itemId: '月', fsrs: { stability: 7 } }),
      card({ id: 'kanji:火', itemId: '火', fsrs: { stability: 0 } }),
      card({ id: 'word:1', itemType: 'word', itemId: '1', fsrs: { stability: 8 } }),
      card({ id: 'word:2', itemType: 'word', itemId: '2', fsrs: { stability: 3 } }),
    ])
    expect(s).toEqual({ kanjiKnown: 1, kanjiLearning: 2, wordsKnown: 1, wordsLearning: 1 })
  })
  it('summarizeActivity counts due-tomorrow and 30d retention', () => {
    const t = 1_700_000_000_000
    const s = summarizeActivity(
      [
        card({ id: 'kanji:日', due: t + 1_000 }),
        card({ id: 'kanji:月', itemId: '月', due: t - 1_000 }),
        card({ id: 'kanji:火', itemId: '火', due: t + 2 * 86_400_000 }),
      ],
      [
        { rating: 'good', timestamp: t - 1000 },
        { rating: 'again', timestamp: t - 2000 },
        { rating: 'good', timestamp: t - 40 * 86_400_000 },
      ],
      t,
    )
    expect(s.dueTomorrow).toBe(1)
    expect(s.retentionPct).toBe(50)
  })
  it('excludes never-introduced placeholders', () => {
    const s = summarizeCards([
      card({ id: 'kanji:水', itemId: '水', fsrs: null, learnedAt: 0, suspended: true }),
    ])
    expect(s).toEqual({ kanjiKnown: 0, kanjiLearning: 0, wordsKnown: 0, wordsLearning: 0 })
  })
})
