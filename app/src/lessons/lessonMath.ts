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
