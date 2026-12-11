import type { Card, KanjiDB } from '../db/db'

export interface LeechSettings {
  leechThreshold: number
  leechAutoSuspend: boolean
}

export function cardLapses(card: Card): number {
  const fsrs = (card.fsrs ?? null) as { lapses?: number } | null
  return typeof fsrs?.lapses === 'number' ? fsrs.lapses : 0
}

/**
 * Returns an updated card if its leech flag / auto-suspension should change
 * under the given settings, else null. Derived from FSRS lapse count;
 * raising the threshold can clear flags, but suspension is never auto-removed.
 */
export function applyLeechSettings(card: Card, s: LeechSettings): Card | null {
  const isLeech = cardLapses(card) >= s.leechThreshold
  const shouldSuspend = isLeech && s.leechAutoSuspend
  const suspended = card.suspended || shouldSuspend
  if (card.leech === isLeech && card.suspended === suspended) return null
  return { ...card, leech: isLeech, suspended }
}

/** Sweep all cards against the leech settings. Returns how many changed. */
export async function sweepLeeches(db: KanjiDB, s: LeechSettings): Promise<number> {
  const cards = await db.cards.toArray()
  const changed = cards
    .map((c) => applyLeechSettings(c, s))
    .filter((c): c is Card => c !== null)
  if (changed.length > 0) await db.cards.bulkPut(changed)
  return changed.length
}

/** Leech/suspension outcome for a card that was just rescheduled. */
export function leechOutcome(
  fsrs: unknown,
  wasSuspended: boolean,
  s: LeechSettings,
): { leech: boolean; suspended: boolean } {
  const lapses = (fsrs as { lapses?: number } | null)?.lapses ?? 0
  const leech = lapses >= s.leechThreshold
  return { leech, suspended: wasSuspended || (leech && s.leechAutoSuspend) }
}
