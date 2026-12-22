import type { Confusion } from '../db/db'
import { effectiveConfusionWeight } from '../lessons/lessonSession'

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
}

/** Confusions weaker than this are considered trivial and hidden from details. */
export const TRIVIAL_CONFUSION_WEIGHT = 0.5

/** Build per-item confusion lists from raw rows, strongest first. */
export function confusionDetailsByItem(rows: Iterable<Confusion>): Map<string, ConfusionDetail[]> {
  const byItem = new Map<string, ConfusionDetail[]>()
  const push = (itemId: string, detail: ConfusionDetail) => {
    const list = byItem.get(itemId)
    if (list) list.push(detail)
    else byItem.set(itemId, [detail])
  }
  for (const r of rows) {
    const streak = r.streak ?? 0
    const weight = effectiveConfusionWeight(r.count, streak)
    push(r.targetId, { otherId: r.pickedId, count: r.count, streak, weight, asTarget: true })
    push(r.pickedId, { otherId: r.targetId, count: r.count, streak, weight, asTarget: false })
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
