import type { Card, KanjiDB } from '../db/db'
import { knownFsrsCard } from '../srs/schedule'

export const SEED_MIN_DAYS = 30
export const SEED_MAX_PER_DAY = 20
export const SEED_STABILITY_DAYS = 30
const SETTING_KEY = 'seededInitial'

let inFlight: Promise<number> | null = null

function shuffled<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Days over which to spread first due dates: at least SEED_MIN_DAYS, and
 * never more than SEED_MAX_PER_DAY items due per day.
 */
export function seedDaysFor(count: number): number {
  return Math.max(SEED_MIN_DAYS, Math.ceil(count / SEED_MAX_PER_DAY))
}

/**
 * Create known cards (30-day stability) for the given items, due dates shuffled
 * evenly over seedDaysFor(n) days starting today (≤20/day).
 */
export async function seedKnownItems(
  db: KanjiDB,
  items: { type: 'kanji' | 'word'; id: string }[],
  nowMs: number,
  rng: () => number = Math.random,
): Promise<number> {
  if (items.length === 0) return 0
  const days = seedDaysFor(items.length)
  const order = shuffled(items, rng)
  const n = order.length
  const cards: Card[] = order.map((it, i) => {
    const day = Math.min(days - 1, Math.floor((i * days) / Math.max(1, n)))
    const due = nowMs + day * 86_400_000
    return {
      id: it.id,
      itemType: it.type,
      itemId: it.id.slice(it.id.indexOf(':') + 1),
      due,
      fsrs: knownFsrsCard(SEED_STABILITY_DAYS, due, nowMs),
      suspended: false,
      leech: false,
      learnedAt: nowMs - SEED_STABILITY_DAYS * 86_400_000,
    }
  })
  await db.cards.bulkPut(cards)
  return cards.length
}

/**
 * One-time initial seed (N5 on first launch): no-op if already seeded or if
 * any progress already exists. Returns the number of cards created.
 */
export function ensureSeededKnown(
  db: KanjiDB,
  items: { type: 'kanji' | 'word'; id: string }[],
  nowMs: number,
  rng: () => number = Math.random,
): Promise<number> {
  inFlight ??= (async () => {
    const setting = await db.settings.get(SETTING_KEY)
    if (setting?.value === true) return 0
    if ((await db.cards.count()) > 0) return 0
    const created = await seedKnownItems(db, items, nowMs, rng)
    await db.settings.put({ key: SETTING_KEY, value: true })
    return created
  })().finally(() => {
    inFlight = null
  })
  return inFlight
}
