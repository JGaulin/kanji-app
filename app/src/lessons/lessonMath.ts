import type { Level, Sequence } from '../content/types'

export const LESSON_SIZE = 4

/** Lessons remaining in a level: unintroduced items (suspended items are
 * skipped by lessons, so they don't count), chunked LESSON_SIZE at a time. */
export function lessonsLeft(
  sequence: Sequence,
  level: Level,
  introducedIds: ReadonlySet<string>,
  suspendedIds: ReadonlySet<string> = new Set(),
): number {
  const remaining = sequence[level].filter(
    (it) => !introducedIds.has(it.id) && !suspendedIds.has(it.id),
  ).length
  return Math.ceil(remaining / LESSON_SIZE)
}

/** Items remaining to introduce in a level (suspended skipped). */
export function itemsRemaining(
  sequence: Sequence,
  level: Level,
  introducedIds: ReadonlySet<string>,
  suspendedIds: ReadonlySet<string> = new Set(),
): number {
  return sequence[level].filter(
    (it) => !introducedIds.has(it.id) && !suspendedIds.has(it.id),
  ).length
}

/** Percent complete for a level: introduced (non-suspended excluded) / total non-suspended. */
export function levelCompletionPct(
  sequence: Sequence,
  level: Level,
  introducedIds: ReadonlySet<string>,
  suspendedIds: ReadonlySet<string> = new Set(),
): number {
  const total = sequence[level].filter((it) => !suspendedIds.has(it.id)).length
  if (total === 0) return 100
  const done = total - itemsRemaining(sequence, level, introducedIds, suspendedIds)
  return Math.round((done / total) * 100)
}
