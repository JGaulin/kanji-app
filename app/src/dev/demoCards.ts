import type { SequenceItem } from '../content/types'
import type { Card } from '../db/db'

/** Stabilities (days) spread across the known-gradient range. */
export const DEMO_STABILITIES = [0, 3, 7, 10, 14, 18, 22, 26, 30, 45, 90, 5]
/** Indexes into the demo slice flagged as leeches. */
export const DEMO_LEECH_INDEXES = new Set([1, 9])

/** Build temporary demo cards for the given sequence items (dev panel only). */
export function buildGradientDemoCards(items: SequenceItem[], nowMs: number): Card[] {
  return items.slice(0, DEMO_STABILITIES.length).map((it, i) => {
    const stability = DEMO_STABILITIES[i]
    const [itemType, itemId] = [it.id.split(':')[0], it.id.slice(it.id.indexOf(':') + 1)]
    return {
      id: it.id,
      itemType: itemType as Card['itemType'],
      itemId,
      due: nowMs + stability * 86_400_000,
      fsrs: { state: 2, stability, difficulty: 5, scheduled_days: stability },
      suspended: false,
      leech: DEMO_LEECH_INDEXES.has(i),
      learnedAt: nowMs - 86_400_000,
    }
  })
}
