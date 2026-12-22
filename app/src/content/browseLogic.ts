import { romajiVariants } from '../lib/romaji'
import { LEVELS, type KanjiEntry, type Level, type Sequence, type WordEntry } from './types'

export function toHiragana(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
}

/** Earliest level with any item not yet introduced (no card). Suspended items
 * are skipped by lessons, so they don't hold a level back. Defaults to the
 * last level when all are introduced. */
export function currentLevel(
  sequence: Sequence,
  introducedIds: ReadonlySet<string>,
  suspendedIds: ReadonlySet<string> = new Set(),
): Level {
  for (const lv of LEVELS) {
    if (sequence[lv].some((it) => !introducedIds.has(it.id) && !suspendedIds.has(it.id))) return lv
  }
  return LEVELS[LEVELS.length - 1]
}

export function kanjiInLevel(kanji: KanjiEntry[], level: Level): KanjiEntry[] {
  return kanji.filter((k) => k.level === level).sort((a, b) => a.orderInLevel - b.orderInLevel)
}

export function wordsInLevel(
  words: WordEntry[],
  sequence: Sequence,
  level: Level,
): WordEntry[] {
  const pos = new Map<string, number>()
  sequence[level].forEach((it, i) => {
    if (it.type === 'word') pos.set(it.id, i)
  })
  return words
    .filter((w) => w.level === level)
    .sort((a, b) => (pos.get(a.id) ?? Infinity) - (pos.get(b.id) ?? Infinity))
}

function normalizeQuery(q: string): string {
  return q.trim().toLowerCase()
}

export function searchKanji(
  kanji: KanjiEntry[],
  rawQuery: string,
  meaningOverrides?: ReadonlyMap<string, string[]>,
): KanjiEntry[] {
  const q = normalizeQuery(rawQuery)
  if (!q) return []
  const qKana = toHiragana(q)
  return kanji.filter(
    (k) =>
      k.char.includes(q) ||
      (meaningOverrides?.get(k.id) ?? k.meanings).some((m) => m.toLowerCase().includes(q)) ||
      k.onyomi.some((r) => toHiragana(r).includes(qKana)) ||
      k.kunyomi.some((r) => toHiragana(r.replace(/[.\-]/g, '')).includes(qKana)),
  )
}

export function searchWords(
  words: WordEntry[],
  rawQuery: string,
  meaningOverrides?: ReadonlyMap<string, string[]>,
): WordEntry[] {
  const q = normalizeQuery(rawQuery)
  if (!q) return []
  const qKana = toHiragana(q)
  const isLatin = /^[a-z]+$/.test(q)
  return words.filter(
    (w) =>
      w.written.includes(q) ||
      toHiragana(w.reading).includes(qKana) ||
      (w.romaji ?? '').toLowerCase().includes(q) ||
      (isLatin &&
        (w.allReadings ?? [w.reading]).some((r) =>
          romajiVariants(r).some((v) => v.includes(q)),
        )) ||
      (meaningOverrides?.get(w.id) ?? w.meanings).some((m) => m.toLowerCase().includes(q)),
  )
}

export function groupByLevel<T extends { level: Level }>(items: T[]): { level: Level; items: T[] }[] {
  return LEVELS.map((level) => ({ level, items: items.filter((i) => i.level === level) })).filter(
    (g) => g.items.length > 0,
  )
}
