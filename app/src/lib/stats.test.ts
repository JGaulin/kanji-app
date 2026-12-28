import { describe, expect, it } from 'vitest'
import type { Card } from '../db/db'
import type { Level } from '../content/types'
import { dueForecast, heatmapWeeks, newHistory, newHistoryDays, reviewHistory, statusBreakdown, summarizeActivity, summarizeCards } from './stats'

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
  it('summarizeActivity counts due-later-today, due-tomorrow and 30d retention', () => {
    const t = new Date(2024, 5, 10, 14, 0, 0).getTime()
    const tomorrowNoon = new Date(2024, 5, 11, 12, 0, 0).getTime()
    const dayAfterNoon = new Date(2024, 5, 12, 12, 0, 0).getTime()
    const s = summarizeActivity(
      [
        card({ id: 'kanji:日', due: t + 3_600_000 }), // later today
        card({ id: 'kanji:水', itemId: '水', due: t + 7_200_000, suspended: true }), // suspended ignored
        card({ id: 'kanji:月', itemId: '月', due: t - 1_000 }), // already overdue
        card({ id: 'kanji:火', itemId: '火', due: tomorrowNoon }),
        card({ id: 'kanji:木', itemId: '木', due: dayAfterNoon }),
      ],
      [
        { rating: 'good', timestamp: t - 1000 },
        { rating: 'again', timestamp: t - 2000 },
        { rating: 'good', timestamp: t - 40 * 86_400_000 },
      ],
      t,
    )
    expect(s.dueLaterToday).toBe(1)
    expect(s.dueTomorrow).toBe(1)
    expect(s.retentionPct).toBe(50)
  })
describe('statusBreakdown', () => {
  it('partitions all items into mutually exclusive statuses', () => {
    const s = statusBreakdown(
      [
        card({ id: 'kanji:日', fsrs: { stability: 30 } }),
        card({ id: 'kanji:月', itemId: '月', fsrs: { stability: 10 } }),
        card({ id: 'kanji:火', itemId: '火', fsrs: { stability: 2 } }),
        card({ id: 'kanji:水', itemId: '水', fsrs: null, learnedAt: 0, suspended: true }),
        card({ id: 'kanji:木', itemId: '木', fsrs: { stability: 50 }, suspended: true }),
      ],
      10,
    )
    expect(s).toEqual({ newItems: 5, learning: 1, young: 1, mature: 1, suspended: 2 })
  })
})

describe('reviewHistory', () => {
  it('buckets counts chronologically ending today', () => {
    const t = new Date(2026, 11, 11, 12).getTime()
    const h = reviewHistory([{ timestamp: t }, { timestamp: t - 86_400_000 }, { timestamp: t - 10 * 86_400_000 }], t, 3)
    expect(h).toEqual([0, 1, 1])
  })
})

describe('heatmapWeeks + dueForecast', () => {
  it('builds aligned week cells with counts and future blanks', () => {
    const t = new Date(2026, 11, 11, 12).getTime() // Fri Dec 11 2026 local
    const cells = heatmapWeeks(
      [{ timestamp: t }, { timestamp: t }, { timestamp: t - 86_400_000 }],
      t,
      2,
    )
    expect(cells).toHaveLength(14)
    expect(cells[10].count).toBe(1) // Thu Dec 10
    expect(cells[11].count).toBe(2) // Fri Dec 11 (today)
    expect(cells[12].future).toBe(true) // Sat Dec 12
  })
  it('buckets due forecast', () => {
    const t = 1_700_000_000_000
    const f = dueForecast(
      [
        card({ due: t - 1000 }),
        card({ id: 'kanji:月', itemId: '月', due: t + 1000 }),
        card({ id: 'kanji:火', itemId: '火', due: t + 3 * 86_400_000 }),
        card({ id: 'kanji:水', itemId: '水', due: t + 1000, suspended: true }),
      ],
      t,
    )
    expect(f).toEqual([2, 0, 0, 1, 0, 0, 0, 0])
  })
})

describe('reverse cards do not double-count items', () => {
  const reverse = (over: Partial<Card>) =>
    card({ id: 'kanji:日#reverse', direction: 'reverse', itemId: '日', ...over })
  it('summarizeCards and statusBreakdown count only the forward card per item', () => {
    const cards = [
      card({ id: 'kanji:日', fsrs: { stability: 30 } }),
      reverse({ fsrs: { stability: 3 }, learnedAt: 50 }),
    ]
    expect(summarizeCards(cards)).toEqual({ kanjiKnown: 1, kanjiLearning: 0, wordsKnown: 0, wordsLearning: 0 })
    expect(statusBreakdown(cards, 1)).toEqual({ newItems: 0, learning: 0, young: 0, mature: 1, suspended: 0 })
  })
  it('includes fresh reverse cards in due buckets and activity', () => {
    const t = new Date(2024, 5, 10, 14, 0, 0).getTime()
    const fresh = reverse({ fsrs: null, due: t - 1000, learnedAt: t - 2000 })
    expect(dueForecast([fresh], t, 3)).toEqual([1, 0, 0])
    const later = reverse({ fsrs: null, due: t + 3_600_000, learnedAt: t - 2000 })
    expect(summarizeActivity([later], [], t).dueLaterToday).toBe(1)
  })
})

describe('placeholder exclusion (summarizeCards)', () => {
  it('excludes never-introduced placeholders', () => {
    const s = summarizeCards([
      card({ id: 'kanji:水', itemId: '水', fsrs: null, learnedAt: 0, suspended: true }),
    ])
    expect(s).toEqual({ kanjiKnown: 0, kanjiLearning: 0, wordsKnown: 0, wordsLearning: 0 })
  })
})
})

describe('newHistory', () => {
  const t = new Date(2026, 11, 11, 12).getTime() // Fri Dec 11 2026 local noon
  const levels = new Map<string, Level>([
    ['kanji:日', 'n5'],
    ['word:1', 'n5'],
    ['word:2', 'n4'],
    ['kanji:月', 'n3'],
  ])
  const levelOf = (id: string) => levels.get(id)
  it('buckets forward introductions by day and level, excluding reverse/placeholders', () => {
    const h = newHistory(
      [
        card({ id: 'kanji:日', learnedAt: t }),
        card({ id: 'word:2', itemType: 'word', itemId: '2', learnedAt: t }),
        card({ id: 'word:1', itemType: 'word', itemId: '1', learnedAt: t - 86_400_000 }),
        card({ id: 'kanji:日#reverse', direction: 'reverse', learnedAt: t }),
        card({ id: 'kanji:水', itemId: '水', fsrs: null, learnedAt: 0, suspended: true }),
        card({ id: 'kanji:月', itemId: '月', learnedAt: t - 5 * 86_400_000 }),
      ],
      t,
      3,
      levelOf,
    )
    expect(h).toEqual([
      { counts: { n5: 0, n4: 0, n3: 0, n2: 0, n1: 0 }, total: 0 },
      { counts: { n5: 1, n4: 0, n3: 0, n2: 0, n1: 0 }, total: 1 },
      { counts: { n5: 1, n4: 1, n3: 0, n2: 0, n1: 0 }, total: 2 },
    ])
  })
  it('spans from the earliest forward introduction, clamped 30..1095', () => {
    expect(newHistoryDays([], t)).toBe(30)
    expect(newHistoryDays([card({ learnedAt: t - 10 * 86_400_000 })], t)).toBe(30)
    expect(newHistoryDays([card({ learnedAt: t - 40 * 86_400_000 })], t)).toBe(41)
    expect(
      newHistoryDays([card({ id: 'kanji:日#reverse', direction: 'reverse', learnedAt: t - 900 * 86_400_000 })], t),
    ).toBe(30)
  })
})
