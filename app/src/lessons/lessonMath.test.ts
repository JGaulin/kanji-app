import { describe, expect, it } from 'vitest'
import type { Sequence } from '../content/types'
import { lessonsLeft, levelCompletionPct } from './lessonMath'

const seq = (n: number): Sequence =>
  ({
    n5: Array.from({ length: n }, (_, i) => ({ type: 'kanji' as const, id: `kanji:${i}` })),
    n4: [], n3: [], n2: [], n1: [],
  }) as Sequence

describe('lessonsLeft', () => {
  it('chunks remaining items into lessons of 4 (ceiling)', () => {
    expect(lessonsLeft(seq(390), 'n5', new Set())).toBe(98)
    expect(lessonsLeft(seq(8), 'n5', new Set())).toBe(2)
    expect(lessonsLeft(seq(7), 'n5', new Set())).toBe(2)
    expect(lessonsLeft(seq(0), 'n5', new Set())).toBe(0)
  })
  it('excludes introduced and suspended items', () => {
    const introduced = new Set(['kanji:0', 'kanji:1'])
    const suspended = new Set(['kanji:2'])
    // 8 items - 2 introduced - 1 suspended = 5 remaining -> 2 lessons
    expect(lessonsLeft(seq(8), 'n5', introduced, suspended)).toBe(2)
  })
  it('levelCompletionPct counts introduced over non-suspended total', () => {
    expect(levelCompletionPct(seq(8), 'n5', new Set())).toBe(0)
    expect(levelCompletionPct(seq(8), 'n5', new Set(['kanji:0', 'kanji:1']))).toBe(25)
    expect(levelCompletionPct(seq(8), 'n5', new Set(['kanji:0']), new Set(['kanji:1']))).toBe(14)
  })
})
