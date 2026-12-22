import { describe, expect, it } from 'vitest'
import {
  confusionDetailsByItem,
  distractorScoreBonus,
  TRIVIAL_CONFUSION_WEIGHT,
  visibleConfusions,
} from './confusions'

const row = (targetId: string, pickedId: string, count: number, streak = 0) => ({
  id: [targetId, pickedId].sort().join('|'),
  targetId,
  pickedId,
  count,
  lastAt: 0,
  streak,
})

describe('confusionDetailsByItem', () => {
  it('indexes each pair under both items, strongest first', () => {
    const map = confusionDetailsByItem([
      row('kanji:日', 'kanji:月', 2),
      row('kanji:日', 'kanji:火', 4),
      row('kanji:日', 'kanji:水', 1, 2),
    ])
    const ri = map.get('kanji:日')!
    expect(ri.map((d) => d.otherId)).toEqual(['kanji:火', 'kanji:月', 'kanji:水'])
    expect(ri[0]).toMatchObject({ count: 4, weight: 4, asTarget: true })
    expect(ri[2]).toMatchObject({ count: 1, streak: 2, weight: 0.25, asTarget: true })
    // The picked item sees the target as the other side.
    const getsu = map.get('kanji:月')!
    expect(getsu[0]).toMatchObject({ otherId: 'kanji:日', count: 2, asTarget: false })
  })

  it('filters out trivial weights and caps the score bonus at 3', () => {
    const map = confusionDetailsByItem([
      row('kanji:日', 'kanji:月', 1, 2), // weight 0.25 -> trivial
      row('kanji:日', 'kanji:火', 1, 1), // weight 0.5 -> visible
      row('kanji:日', 'kanji:水', 9), // weight 9 -> bonus 3
    ])
    const visible = visibleConfusions(map.get('kanji:日'))
    expect(visible.map((d) => d.otherId)).toEqual(['kanji:水', 'kanji:火'])
    expect(visible.every((d) => d.weight >= TRIVIAL_CONFUSION_WEIGHT)).toBe(true)
    expect(distractorScoreBonus(9)).toBe(3)
    expect(distractorScoreBonus(1.5)).toBe(1.5)
  })
})
