import { createEmptyCard, fsrs, Rating, State, type Card as FsrsCard } from 'ts-fsrs'

export type Grade = 'good' | 'again'

export function gradeToRating(grade: Grade): 1 | 3 {
  // 1 = Again, 3 = Good (Rating.Manual = 0 is excluded by ts-fsrs scheduling)
  return grade === 'good' ? Rating.Good : Rating.Again
}

type FsrsSerialized = Record<string, unknown> & { due: number; last_review?: number }

export function serializeFsrsCard(card: FsrsCard): FsrsSerialized {
  return {
    ...card,
    due: card.due.getTime(),
    last_review: card.last_review ? card.last_review.getTime() : undefined,
  } as FsrsSerialized
}

export function deserializeFsrsCard(raw: unknown): FsrsCard {
  const c = { ...(raw as FsrsSerialized) }
  return {
    ...(c as unknown as FsrsCard),
    due: new Date(c.due),
    last_review: c.last_review ? new Date(c.last_review) : undefined,
  } as FsrsCard
}

const scheduler = fsrs({ enable_fuzz: true })

/** Schedule a card with a Good/Again grade. Returns serialized FSRS state + due timestamp. */
export function scheduleCard(
  existingFsrs: unknown,
  grade: Grade,
  nowMs: number,
): { fsrs: FsrsSerialized; due: number } {
  const now = new Date(nowMs)
  const card = existingFsrs ? deserializeFsrsCard(existingFsrs) : createEmptyCard(now)
  const { card: next } = scheduler.next(card, now, gradeToRating(grade))
  return { fsrs: serializeFsrsCard(next), due: next.due.getTime() }
}

/** A "known" card: review state with the given stability, due at dueMs. */
export function knownFsrsCard(stabilityDays: number, dueMs: number, nowMs: number): FsrsSerialized {
  const card = createEmptyCard(new Date(nowMs))
  card.state = State.Review
  card.stability = stabilityDays
  card.difficulty = 5
  card.scheduled_days = stabilityDays
  card.reps = 1
  card.lapses = 0
  card.due = new Date(dueMs)
  card.last_review = new Date(nowMs - stabilityDays * 86_400_000)
  return serializeFsrsCard(card)
}
