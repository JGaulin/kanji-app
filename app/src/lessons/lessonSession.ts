import type { Content, KanjiEntry, SequenceItem, WordEntry } from '../content/types'
import { LEVELS } from '../content/types'
import { LESSON_SIZE } from './lessonMath'
import type { CardDirection } from '../db/db'

/** Next lesson = first LESSON_SIZE items in the level sequence not yet
 * introduced and not suspended. */
export function selectNextLesson(
  sequence: SequenceItem[],
  introducedIds: ReadonlySet<string>,
  suspendedIds: ReadonlySet<string> = new Set(),
): SequenceItem[] {
  return sequence
    .filter((it) => !introducedIds.has(it.id) && !suspendedIds.has(it.id))
    .slice(0, LESSON_SIZE)
}

export interface Question {
  targetId: string
  optionIds: string[] // shuffled, includes targetId
}

type AnyEntry = KanjiEntry | WordEntry

function entryOf(content: Content, id: string): AnyEntry | undefined {
  return content.kanjiById.get(id) ?? content.wordById.get(id)
}

export function meaningsFor(
  content: Content,
  id: string,
  overrides?: ReadonlyMap<string, string[]>,
): string[] {
  return overrides?.get(id) ?? entryOf(content, id)?.meanings ?? []
}

export function primaryMeaning(
  content: Content,
  id: string,
  overrides?: ReadonlyMap<string, string[]>,
): string {
  return meaningsFor(content, id, overrides)[0] ?? ''
}

/** Japanese written form shown for an item (kanji character or word writing). */
export function writtenFormFor(
  content: Content,
  id: string,
  overrides?: ReadonlyMap<string, string[]>,
): string {
  void overrides
  const k = content.kanjiById.get(id)
  if (k) return k.char
  return content.wordById.get(id)?.written ?? ''
}

function scoredPairKey(a: string, b: string, direction: CardDirection): string {
  const key = [a, b].sort().join('|')
  return direction === 'reverse' ? `reverse:${key}` : key
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().replace(/\s+/g, ' ')
}

function glossSet(
  content: Content,
  id: string,
  overrides?: ReadonlyMap<string, string[]>,
): Set<string> {
  return new Set((overrides?.get(id) ?? entryOf(content, id)?.meanings ?? []).map(norm))
}

function pairKey(a: string, b: string): string {
  return [a, b].sort().join('|')
}

/** Effective confusion weight: halves for each consecutive Good on the target (max 5 halvings). */
export function effectiveConfusionWeight(count: number, streak = 0): number {
  return count / 2 ** Math.min(Math.max(0, streak), 5)
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

interface CandidateOpts {
  preferredIds: ReadonlySet<string> // introduced items (incl. current lesson)
  confusions: ReadonlyMap<string, number> // `${targetId}|${pickedId}` -> count
  /** Combined curated + in-app excluded pairs (defaults to content pairs). */
  confusablePairs?: ReadonlySet<string>
  /** In-app definition edits: item id -> edited meanings (win over dictionary). */
  meaningOverrides?: ReadonlyMap<string, string[]>
  /** Question direction: forward picks a meaning; reverse picks the Japanese form. */
  direction?: CardDirection
  rng?: () => number
}

/**
 * Build a 4-option meaning question (distractor v1):
 * same-type candidates scored by shared kanji/radical, POS, level proximity,
 * gloss-length similarity, and confusion history (weight only).
 * Hard exclusions: exact gloss duplicates (any gloss) and curated confusable
 * pairs — confusion weight can never override them.
 */
export function buildQuestion(
  content: Content,
  target: SequenceItem,
  opts: CandidateOpts,
): Question {
  const rng = opts.rng ?? Math.random
  const direction: CardDirection = opts.direction ?? 'forward'
  const targetEntry = entryOf(content, target.id)
  if (!targetEntry) return { targetId: target.id, optionIds: [target.id] }
  const targetGlosses = glossSet(content, target.id, opts.meaningOverrides)
  const targetWritten = writtenFormFor(content, target.id, opts.meaningOverrides)
  const targetLevelIdx = LEVELS.indexOf(targetEntry.level)

  const allOfType = target.type === 'kanji' ? [...content.kanjiById.values()] : [...content.wordById.values()]
  const tiers: AnyEntry[][] = [
    allOfType.filter((e) => opts.preferredIds.has(e.id)),
    allOfType.filter((e) => e.level === targetEntry.level),
    allOfType.filter((e) => Math.abs(LEVELS.indexOf(e.level) - targetLevelIdx) <= 1),
    allOfType,
  ]

  const pairs = opts.confusablePairs ?? content.confusablePairs
  const acceptable = (e: AnyEntry): boolean => {
    if (e.id === target.id) return false
    if (pairs.has(pairKey(target.id, e.id))) return false
    // Reverse options are Japanese forms: two items with the same writing
    // would render identical buttons, so never pair them.
    if (direction === 'reverse' && writtenFormFor(content, e.id, opts.meaningOverrides) === targetWritten) {
      return false
    }
    const g = glossSet(content, e.id, opts.meaningOverrides)
    for (const x of g) if (targetGlosses.has(x)) return false
    return true
  }

  let pool: AnyEntry[] = []
  for (const tier of tiers) {
    pool = tier.filter(acceptable)
    if (pool.length >= 3) break
  }
  // If fewer than 3 acceptable candidates exist in the whole content set, the
  // question simply has fewer options — hard exclusions are never overridden.

  const score = (e: AnyEntry): number => {
    let s = 0
    if (target.type === 'word' && targetEntry && 'kanjiIds' in targetEntry && 'kanjiIds' in e) {
      if (e.kanjiIds.some((k) => (targetEntry as WordEntry).kanjiIds.includes(k))) s += 3
      if (e.pos.some((p) => (targetEntry as WordEntry).pos.includes(p))) s += 2
    }
    if (target.type === 'kanji' && 'radical' in targetEntry && 'radical' in e) {
      if (e.radical && e.radical === targetEntry.radical) s += 3
      const a = (targetEntry as KanjiEntry).strokeCount
      const b = (e as KanjiEntry).strokeCount
      if (a != null && b != null && Math.abs(a - b) <= 2) s += 1
    }
    const levelDiff = Math.abs(LEVELS.indexOf(e.level) - targetLevelIdx)
    if (levelDiff === 0) s += 2
    else if (levelDiff === 1) s += 1
    const confused = opts.confusions.get(scoredPairKey(target.id, e.id, direction)) ?? 0
    if (confused > 0) s += Math.min(3, confused)
    const tm = primaryMeaning(content, target.id, opts.meaningOverrides)
    const em = primaryMeaning(content, e.id, opts.meaningOverrides)
    const maxLen = Math.max(tm.length, em.length)
    if (maxLen > 0 && Math.abs(tm.length - em.length) / maxLen <= 0.3) s += 1
    return s
  }

  const ranked = pool
    .map((e) => ({ e, s: score(e) }))
    .sort((a, b) => b.s - a.s)
  const top = ranked.slice(0, Math.max(3, Math.min(12, ranked.length)))
  const distractors: AnyEntry[] = []
  const usedGlosses = new Set([norm(primaryMeaning(content, target.id, opts.meaningOverrides))])
  const usedWritten = new Set([targetWritten])
  for (const pick of shuffle(top, rng)) {
    if (distractors.length >= 3) break
    const g = norm(primaryMeaning(content, pick.e.id, opts.meaningOverrides))
    if (usedGlosses.has(g)) continue
    if (direction === 'reverse') {
      const w = writtenFormFor(content, pick.e.id, opts.meaningOverrides)
      if (usedWritten.has(w)) continue
      usedWritten.add(w)
    }
    usedGlosses.add(g)
    distractors.push(pick.e)
  }
  // If de-dup left us short, fill from the ranked list ignoring gloss uniqueness
  // among distractors (target duplicate exclusion above still holds).
  if (distractors.length < 3) {
    for (const { e } of ranked) {
      if (distractors.length >= 3) break
      if (distractors.includes(e)) continue
      if (direction === 'reverse') {
        const w = writtenFormFor(content, e.id, opts.meaningOverrides)
        if (usedWritten.has(w)) continue
        usedWritten.add(w)
      }
      distractors.push(e)
    }
  }

  return {
    targetId: target.id,
    optionIds: shuffle([target.id, ...distractors.map((d) => d.id)], rng),
  }
}
