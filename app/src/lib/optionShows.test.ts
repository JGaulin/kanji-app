import { describe, expect, it } from 'vitest'
import type { OptionShow } from '../db/db'
import { incrementOptionShows, optionShowKey } from './optionShows'

describe('incrementOptionShows', () => {
  it('increments existing counters, skipping the target and duplicates', () => {
    const existing = new Map<string, OptionShow>([
      [
        optionShowKey('kanji:日', 'kanji:月'),
        { id: optionShowKey('kanji:日', 'kanji:月'), targetId: 'kanji:日', optionId: 'kanji:月', shown: 4, lastAt: 1 },
      ],
    ])
    const out = incrementOptionShows(
      existing,
      'kanji:日',
      ['kanji:日', 'kanji:月', 'kanji:火', 'kanji:月'],
      10,
      () => 0,
    )
    expect(out).toEqual([
      { id: 'kanji:日|kanji:月', targetId: 'kanji:日', optionId: 'kanji:月', shown: 5, lastAt: 10 },
      { id: 'kanji:日|kanji:火', targetId: 'kanji:日', optionId: 'kanji:火', shown: 1, lastAt: 10 },
    ])
  })

  it('seeds legacy wrong-pick counts as the baseline for first-time tracking', () => {
    const out = incrementOptionShows(new Map(), 'word:1', ['word:2'], 10, () => 3)
    expect(out[0].shown).toBe(4) // 3 legacy wrong picks + this appearance
  })
})
