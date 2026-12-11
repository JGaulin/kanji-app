import type { Card, KanjiDB } from '../db/db'
import { knownFsrsCard } from '../srs/schedule'

export const SEED_DAYS = 30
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
 * One-time seed: mark every given item as known with a uniform 30-day stability,
 * but spread first due dates evenly over the next SEED_DAYS days (shuffled), so
 * roughly n/30 items come due per day starting today. No-op if already seeded
 * or if any progress already exists. Returns the number of cards created.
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
    const order = shuffled(items, rng)
    const n = order.length
    const cards: Card[] = order.map((it, i) => {
      const day = Math.min(SEED_DAYS - 1, Math.floor((i * SEED_DAYS) / Math.max(1, n)))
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
    await db.transaction('rw', db.cards, db.settings, async () => {
      await db.cards.bulkPut(cards)
      await db.settings.put({ key: SETTING_KEY, value: true })
    })
    return cards.length
  })().finally(() => {
    inFlight = null
  })
  return inFlight
}
