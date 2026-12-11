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
export interface ActivityStats {
  /** Cards due in the next 24h (excluding already-overdue). */
  dueTomorrow: number
  /** Good share of reviews in the last 30 days, or null if none. */
  retentionPct: number | null
}

export function summarizeActivity(
  cards: Iterable<Card>,
  logs: Iterable<{ rating: string; timestamp: number }>,
  nowMs: number,
): ActivityStats {
  let dueTomorrow = 0
  for (const c of cards) {
    if (c.suspended || c.fsrs == null) continue
    if (c.due > nowMs && c.due <= nowMs + 86_400_000) dueTomorrow++
  }
  let good = 0
  let total = 0
  for (const l of logs) {
    if (l.timestamp < nowMs - 30 * 86_400_000) continue
    total++
    if (l.rating === 'good') good++
  }
  return { dueTomorrow, retentionPct: total > 0 ? Math.round((good / total) * 100) : null }
}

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
