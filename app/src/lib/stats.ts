import type { Card } from '../db/db'

export interface ProgressStats {
  kanjiKnown: number
  kanjiLearning: number
  wordsKnown: number
  wordsLearning: number
}

/** Stability threshold (days) separating "learning" from "known". */
export const KNOWN_STABILITY_DAYS = 7

/**
 * Summarize introduced cards by type: known = stability > 7 days,
 * learning = stability <= 7 days (including fresh cards with no stability yet).
 * Placeholder cards (never introduced) are excluded.
 */
export function summarizeCards(cards: Iterable<Card>): ProgressStats {
  const s: ProgressStats = { kanjiKnown: 0, kanjiLearning: 0, wordsKnown: 0, wordsLearning: 0 }
  for (const c of cards) {
    if (c.fsrs == null && c.learnedAt <= 0) continue
    const stability = (c.fsrs as { stability?: number } | null)?.stability ?? 0
    const known = stability > KNOWN_STABILITY_DAYS
    if (c.itemType === 'kanji') {
      if (known) s.kanjiKnown++
      else s.kanjiLearning++
    } else {
      if (known) s.wordsKnown++
      else s.wordsLearning++
    }
  }
  return s
}
