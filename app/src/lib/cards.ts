import type { Card, CardDirection, ItemType } from '../db/db'

/** Reverse cards get their own id alongside the forward card's item id. */
export const REVERSE_SUFFIX = '#reverse'
/** Forward cards reaching at least this scheduled interval get a reverse card. */
export const REVERSE_MIN_INTERVAL_DAYS = 28

export function reverseCardId(itemId: string): string {
  return `${itemId}${REVERSE_SUFFIX}`
}

export function isReverseCardId(cardId: string): boolean {
  return cardId.endsWith(REVERSE_SUFFIX)
}

/** Content item id behind a card id (strips the reverse suffix). */
export function cardItemId(cardId: string): string {
  return isReverseCardId(cardId) ? cardId.slice(0, -REVERSE_SUFFIX.length) : cardId
}

export function cardDirection(cardId: string): CardDirection {
  return isReverseCardId(cardId) ? 'reverse' : 'forward'
}

export function itemTypeOfCard(cardId: string): ItemType {
  return cardItemId(cardId).startsWith('kanji:') ? 'kanji' : 'word'
}

/**
 * Whether a card can appear in the review queue. Reverse cards start with no
 * FSRS state yet (fresh/new), so unsuspended reverse cards are reviewable even
 * when `fsrs` is null; forward placeholders are always suspended.
 */
export function isReviewableCard(card: Card): boolean {
  return !card.suspended && (card.fsrs != null || cardDirection(card.id) === 'reverse')
}

/** Scheduled interval (days) stored on a serialized ts-fsrs card. */
export function scheduledDaysOf(fsrs: unknown): number {
  const days = (fsrs as { scheduled_days?: number } | null)?.scheduled_days
  return typeof days === 'number' && Number.isFinite(days) ? days : 0
}

/**
 * A forward-card Good answer creates the reverse card once the resulting
 * scheduled interval reaches REVERSE_MIN_INTERVAL_DAYS. Going forward only:
 * existing mature cards are not migrated — they create reverse cards when
 * next reviewed.
 */
export function shouldCreateReverseCard(
  direction: CardDirection,
  good: boolean,
  fsrsAfterAnswer: unknown,
): boolean {
  return (
    direction === 'forward' &&
    good &&
    scheduledDaysOf(fsrsAfterAnswer) >= REVERSE_MIN_INTERVAL_DAYS
  )
}

/** Brand-new reverse card for an item: no FSRS state yet, due immediately. */
export function makeReverseCard(itemType: ItemType, contentItemId: string, nowMs: number): Card {
  return {
    id: reverseCardId(contentItemId),
    itemType,
    itemId: contentItemId.slice(contentItemId.indexOf(':') + 1),
    direction: 'reverse',
    due: nowMs,
    fsrs: null,
    suspended: false,
    leech: false,
    learnedAt: nowMs,
  }
}
