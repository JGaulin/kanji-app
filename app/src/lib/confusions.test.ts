import { describe, expect, it } from 'vitest'
import {
  confusionDetailsByItem,
  confusionKeyHasItem,
  confusionPairKey,
  confusionTint,
  distractorScoreBonus,
  topConfusedPairs,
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

  it('attaches tracked option-appearance counts to both sides of a pair', () => {
    const map = confusionDetailsByItem(
      [row('kanji:日', 'kanji:月', 2, 0)],
      [{ id: 'kanji:日|kanji:月', targetId: 'kanji:日', optionId: 'kanji:月', shown: 5, lastAt: 0 }],
    )
    expect(map.get('kanji:日')![0]).toMatchObject({ count: 2, shown: 5, asTarget: true })
    expect(map.get('kanji:月')![0]).toMatchObject({ count: 2, shown: 5, asTarget: false })
    // Untracked legacy rows have no denominator.
    const legacy = confusionDetailsByItem([row('kanji:日', 'kanji:火', 1, 0)])
    expect(legacy.get('kanji:日')![0].shown).toBeUndefined()
  })

  it('ranks top confused pairs by weight then count and includes appearances', () => {
    const rows = [
      row('a', 'b', 1, 0), // weight 1
      row('c', 'd', 3, 1), // weight 1.5
      row('e', 'f', 4, 2), // weight 1
      row('g', 'h', 2, 0), // weight 2
      row('i', 'j', 0, 0), // ignored
    ]
    const shows = [
      { id: 'a|b', targetId: 'a', optionId: 'b', shown: 4, lastAt: 0 },
      { id: 'c|d', targetId: 'c', optionId: 'd', shown: 5, lastAt: 0 },
    ]
    const top = topConfusedPairs(rows, 3, shows)
    expect(top.map((p) => `${p.targetId}|${p.pickedId}`)).toEqual(['g|h', 'c|d', 'e|f'])
    expect(top[0].weight).toBe(2)
    expect(top[0].shown).toBeUndefined()
    expect(top[1].weight).toBe(1.5)
    expect(top[1].shown).toBe(5)
  })

  it('tints rows red by weight, transparent below the trivial cutoff', () => {
    expect(confusionTint(0.25)).toBe('transparent')
    expect(confusionTint(0.5)).toBe('rgba(220, 38, 38, 0.06)')
    expect(confusionTint(3)).toBe('rgba(220, 38, 38, 0.40)')
    expect(confusionTint(9)).toBe('rgba(220, 38, 38, 0.40)')
  })
})

describe('direction-scoped confusions', () => {
  const reverseRow = (targetId: string, pickedId: string, count: number, streak = 0) => ({
    id: confusionPairKey(targetId, pickedId, 'reverse'),
    targetId,
    pickedId,
    direction: 'reverse' as const,
    count,
    lastAt: 0,
    streak,
  })

  it('keeps forward and reverse lists separate', () => {
    const rows = [
      row('kanji:日', 'kanji:月', 3, 0),
      reverseRow('kanji:日', 'kanji:火', 2, 0),
    ]
    const forward = confusionDetailsByItem(rows)
    expect(forward.get('kanji:日')!.map((d) => d.otherId)).toEqual(['kanji:月'])
    const reverse = confusionDetailsByItem(rows, undefined, 'reverse')
    expect(reverse.get('kanji:日')!.map((d) => d.otherId)).toEqual(['kanji:火'])
    expect(reverse.get('kanji:火')![0].asTarget).toBe(false)
  })

  it('uses reverse option-show keys for reverse denominators', () => {
    const rows = [reverseRow('kanji:日', 'kanji:火', 2, 0)]
    const shows = [
      { id: 'kanji:日|kanji:火', targetId: 'kanji:日', optionId: 'kanji:火', shown: 99, lastAt: 0 },
      { id: 'reverse:kanji:日|kanji:火', targetId: 'kanji:日', optionId: 'kanji:火', direction: 'reverse' as const, shown: 5, lastAt: 0 },
    ]
    expect(confusionDetailsByItem(rows, shows, 'reverse').get('kanji:日')![0].shown).toBe(5)
    expect(confusionDetailsByItem(rows, shows).get('kanji:日')).toBeUndefined()
  })

  it('top pairs include direction and use the matching appearance count', () => {
    const rows = [reverseRow('a', 'b', 2, 0)]
    const shows = [
      { id: 'reverse:a|b', targetId: 'a', optionId: 'b', direction: 'reverse' as const, shown: 6, lastAt: 0 },
    ]
    const top = topConfusedPairs(rows, 10, shows)
    expect(top[0]).toMatchObject({ direction: 'reverse', count: 2, shown: 6, weight: 2 })
    expect(confusionPairKey('a', 'b', 'reverse')).toBe('reverse:a|b')
    expect(confusionKeyHasItem('reverse:a|b', 'b', 'reverse')).toBe(true)
    expect(confusionKeyHasItem('reverse:a|b', 'b', 'forward')).toBe(false)
  })
})
