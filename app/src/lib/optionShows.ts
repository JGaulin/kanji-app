import type { OptionShow } from '../db/db'

/** Directed key: target item shown, option offered as a distractor. */
export function optionShowKey(targetId: string, optionId: string): string {
  return `${targetId}|${optionId}`
}

/**
 * Compute updated appearance counters for every option shown on one answered
 * question. `legacyCount` returns the wrong-pick count that existed before this
 * answer; when a pair has no appearance history yet (data from before option
 * tracking existed), it seeds the denominator at least at that count so the UI
 * never shows more wrong picks than appearances.
 */
export function incrementOptionShows(
  existing: ReadonlyMap<string, OptionShow>,
  targetId: string,
  shownOptionIds: Iterable<string>,
  t: number,
  legacyCount: (optionId: string) => number,
): OptionShow[] {
  const out: OptionShow[] = []
  const seen = new Set<string>()
  for (const optionId of shownOptionIds) {
    if (optionId === targetId || seen.has(optionId)) continue
    seen.add(optionId)
    const id = optionShowKey(targetId, optionId)
    const prev = existing.get(id)
    const shown = prev ? prev.shown + 1 : Math.max(1, legacyCount(optionId) + 1)
    out.push({ id, targetId, optionId, shown, lastAt: t })
  }
  return out
}
