import { describe, expect, it } from 'vitest'
import type { SequenceItem } from '../content/types'
import { buildGradientDemoCards } from './demoCards'

const items: SequenceItem[] = [
  { type: 'kanji', id: 'kanji:日' },
  { type: 'kanji', id: 'kanji:一' },
  { type: 'word', id: 'word:abc' },
]

describe('buildGradientDemoCards', () => {
  it('spreads stabilities and flags two leeches', () => {
    const cards = buildGradientDemoCards(items, 1_000_000)
    expect(cards).toHaveLength(3)
    expect(cards[0]).toMatchObject({ id: 'kanji:日', itemType: 'kanji', itemId: '日', leech: false })
    expect((cards[0].fsrs as { stability: number }).stability).toBe(0)
    expect(cards[1].leech).toBe(true)
    expect((cards[1].fsrs as { stability: number }).stability).toBe(3)
    expect(cards[2].itemType).toBe('word')
    expect((cards[2].fsrs as { stability: number }).stability).toBe(7)
  })
  it('sets due dates from stability', () => {
    const cards = buildGradientDemoCards(items, 0)
    expect(cards[2].due).toBe(7 * 86_400_000)
  })
})
