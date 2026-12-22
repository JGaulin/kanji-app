import { describe, expect, it } from 'vitest'
import {
  cardDirection,
  cardItemId,
  isReviewableCard,
  isReverseCardId,
  itemTypeOfCard,
  makeReverseCard,
  reverseCardId,
  REVERSE_MIN_INTERVAL_DAYS,
  scheduledDaysOf,
  shouldCreateReverseCard,
} from './cards'
import type { Card } from '../db/db'

const card = (over: Partial<Card>): Card => ({
  id: 'kanji:日', itemType: 'kanji', itemId: '日', due: 0,
  fsrs: { stability: 30 }, suspended: false, leech: false, learnedAt: 100, ...over,
})

describe('card ids and directions', () => {
  it('maps reverse card ids to the base item and direction', () => {
    const rev = reverseCardId('word:92226ca7db')
    expect(rev).toBe('word:92226ca7db#reverse')
    expect(isReverseCardId(rev)).toBe(true)
    expect(cardItemId(rev)).toBe('word:92226ca7db')
    expect(cardDirection(rev)).toBe('reverse')
    expect(cardDirection('word:92226ca7db')).toBe('forward')
    expect(itemTypeOfCard(rev)).toBe('word')
    expect(itemTypeOfCard('kanji:日#reverse')).toBe('kanji')
  })
  it('creates a brand-new reverse card due immediately with no FSRS state', () => {
    const c = makeReverseCard('word', 'word:92226ca7db', 1234)
    expect(c).toEqual({
      id: 'word:92226ca7db#reverse',
      itemType: 'word',
      itemId: '92226ca7db',
      direction: 'reverse',
      due: 1234,
      fsrs: null,
      suspended: false,
      leech: false,
      learnedAt: 1234,
    })
  })
})

describe('review queue and creation trigger', () => {
  it('allows unsuspended fresh reverse cards but not placeholder forwards', () => {
    expect(isReviewableCard(card({ id: 'word:1#reverse', itemType: 'word', itemId: '1', direction: 'reverse', fsrs: null, learnedAt: 5 }))).toBe(true)
    expect(isReviewableCard(card({ fsrs: null, learnedAt: 0, suspended: true }))).toBe(false)
    expect(isReviewableCard(card({ suspended: true }))).toBe(false)
    expect(isReviewableCard(card({ fsrs: null, learnedAt: 100 }))).toBe(false)
    expect(isReviewableCard(card({}))).toBe(true)
  })
  it('creates reverse only on forward Good at >= 28 scheduled days', () => {
    expect(REVERSE_MIN_INTERVAL_DAYS).toBe(28)
    expect(shouldCreateReverseCard('forward', true, { scheduled_days: 28 })).toBe(true)
    expect(shouldCreateReverseCard('forward', true, { scheduled_days: 27.9 })).toBe(false)
    expect(shouldCreateReverseCard('forward', false, { scheduled_days: 60 })).toBe(false)
    expect(shouldCreateReverseCard('reverse', true, { scheduled_days: 60 })).toBe(false)
    expect(shouldCreateReverseCard('forward', true, null)).toBe(false)
    expect(scheduledDaysOf({ scheduled_days: 28 })).toBe(28)
    expect(scheduledDaysOf(null)).toBe(0)
  })
})
