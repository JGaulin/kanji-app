import type { CardDirection, Confusion, OptionShow } from '../db/db'
import { effectiveConfusionWeight } from '../lessons/lessonSession'
import { optionShowKey } from './optionShows'

export interface ConfusionDetail {
  /** The other item in the confused pair. */
  otherId: string
  /** Raw wrong-pick count for the pair. */
  count: number
  /** Consecutive Good answers on the target since the last confusion. */
  streak: number
  /** Effective weight = count halved per streak (max 5 halvings). */
  weight: number
  /** True when this item was the target (the other was picked instead). */
  asTarget: boolean
  /** Times this option appeared for the target, when tracked. */
  shown?: number
}

/** Confusions weaker than this are considered trivial and hidden from details. */
export const TRIVIAL_CONFUSION_WEIGHT = 0.5

/** Direction of a legacy or current confusion row (legacy rows are forward). */
export function confusionRowDirection(row: Pick<Confusion, 'direction'>): CardDirection {
  return row.direction ?? 'forward'
}

/**
 * Stable key for a confusion pair in one direction. Forward keys keep the
 * legacy sorted `a|b` format; reverse keys are prefixed `reverse:`.
 */
export function confusionPairKey(
  aId: string,
  bId: string,
  direction: CardDirection = 'forward',
): string {
  const key = [aId, bId].sort().join('|')
  return direction === 'reverse' ? `reverse:${key}` : key
}

/** Whether a confusion pair key (from `confusionPairKey`) belongs to item in direction. */
export function confusionKeyHasItem(
  key: string,
  itemId: string,
  direction: CardDirection = 'forward',
): boolean {
  const isReverse = key.startsWith('reverse:')
  if (isReverse !== (direction === 'reverse')) return false
  const body = isReverse ? key.slice('reverse:'.length) : key
  return body.split('|').includes(itemId)
}

/** Build per-item confusion lists for one direction from raw rows, strongest first. */
export function confusionDetailsByItem(
  rows: Iterable<Confusion>,
  optionShows?: Iterable<OptionShow>,
  direction: CardDirection = 'forward',
): Map<string, ConfusionDetail[]> {
  const showsById = new Map<string, number>()
  for (const s of optionShows ?? []) {
    showsById.set(s.id, s.shown)
    showsById.set(optionShowKey(s.targetId, s.optionId, s.direction ?? 'forward'), s.shown)
  }
  const byItem = new Map<string, ConfusionDetail[]>()
  const push = (itemId: string, detail: ConfusionDetail) => {
    const list = byItem.get(itemId)
    if (list) list.push(detail)
    else byItem.set(itemId, [detail])
  }
  for (const r of rows) {
    if (confusionRowDirection(r) !== direction) continue
    const streak = r.streak ?? 0
    const weight = effectiveConfusionWeight(r.count, streak)
    const shown = showsById.get(optionShowKey(r.targetId, r.pickedId, direction))
    push(r.targetId, { otherId: r.pickedId, count: r.count, streak, weight, asTarget: true, shown })
    push(r.pickedId, { otherId: r.targetId, count: r.count, streak, weight, asTarget: false, shown })
  }
  for (const list of byItem.values()) {
    list.sort((a, b) => b.weight - a.weight || b.count - a.count)
  }
  return byItem
}

/** Visible (non-trivial) confusion rows for an item. */
export function visibleConfusions(
  details: readonly ConfusionDetail[] | undefined,
): ConfusionDetail[] {
  return (details ?? []).filter((d) => d.weight >= TRIVIAL_CONFUSION_WEIGHT)
}

/** Score bonus a confusion weight adds when ranking a distractor candidate. */
export function distractorScoreBonus(weight: number): number {
  return Math.min(3, weight)
}

export function formatWeight(weight: number): string {
  return String(Math.round(weight * 100) / 100)
}

/**
 * Red background tint for a confusion row: transparent below the trivial
 * threshold, light pink at 0.5, stronger red up to 3+.
 */
export function confusionTint(weight: number): string {
  if (weight < TRIVIAL_CONFUSION_WEIGHT) return 'transparent'
  const t = Math.min(1, (weight - TRIVIAL_CONFUSION_WEIGHT) / 2.5)
  const alpha = 0.06 + t * 0.34
  return `rgba(220, 38, 38, ${alpha.toFixed(2)})`
}

export interface ConfusedPair {
  targetId: string
  pickedId: string
  direction: CardDirection
  count: number
  streak: number
  weight: number
  /** Times the option appeared for the target, when tracked. */
  shown?: number
}

/**
 * Top confused pairs ranked by current effective weight, tie-broken by count.
 * Pass optionShows to include the appearance denominator (count/shown).
 */
export function topConfusedPairs(
  rows: Iterable<Confusion>,
  limit = 10,
  optionShows?: Iterable<OptionShow>,
): ConfusedPair[] {
  const showsById = new Map<string, number>()
  for (const s of optionShows ?? []) {
    showsById.set(s.id, s.shown)
    showsById.set(optionShowKey(s.targetId, s.optionId, s.direction ?? 'forward'), s.shown)
  }
  const out: ConfusedPair[] = []
  for (const r of rows) {
    if (r.count <= 0) continue
    const streak = r.streak ?? 0
    const direction = confusionRowDirection(r)
    out.push({
      targetId: r.targetId,
      pickedId: r.pickedId,
      direction,
      count: r.count,
      streak,
      weight: effectiveConfusionWeight(r.count, streak),
      shown: showsById.get(optionShowKey(r.targetId, r.pickedId, direction)),
    })
  }
  out.sort(
    (a, b) =>
      b.weight - a.weight ||
      b.count - a.count ||
      `${a.targetId}|${a.pickedId}|${a.direction}`.localeCompare(
        `${b.targetId}|${b.pickedId}|${b.direction}`,
      ),
  )
  return out.slice(0, limit)
}
