import type { KanjiDB } from '../db/db'

export interface AppSettings {
  furigana: boolean
  audioAutoplay: boolean
  /** Auto-advance to the next question after a correct answer (default on). */
  autoAdvance: boolean
  /** Max cards per review session (default 50). */
  reviewLimit: number
}

export const REVIEW_LIMIT_MIN = 10
export const REVIEW_LIMIT_MAX = 200
export const REVIEW_LIMIT_STEP = 10

/** Defaults (user-confirmed 2026-12-11): furigana ON, audio autoplay ON, auto-advance ON, review limit 50. */
export const DEFAULT_SETTINGS: AppSettings = {
  furigana: true,
  audioAutoplay: true,
  autoAdvance: true,
  reviewLimit: 50,
}

export function clampReviewLimit(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.reviewLimit
  return Math.min(REVIEW_LIMIT_MAX, Math.max(REVIEW_LIMIT_MIN, Math.round(n)))
}

export async function loadSettings(db: KanjiDB): Promise<AppSettings> {
  const [furigana, audioAutoplay, autoAdvance, reviewLimit] = await Promise.all([
    db.settings.get('furigana'),
    db.settings.get('audioAutoplay'),
    db.settings.get('autoAdvance'),
    db.settings.get('reviewLimit'),
  ])
  return {
    furigana: typeof furigana?.value === 'boolean' ? furigana.value : DEFAULT_SETTINGS.furigana,
    audioAutoplay:
      typeof audioAutoplay?.value === 'boolean' ? audioAutoplay.value : DEFAULT_SETTINGS.audioAutoplay,
    autoAdvance:
      typeof autoAdvance?.value === 'boolean' ? autoAdvance.value : DEFAULT_SETTINGS.autoAdvance,
    reviewLimit:
      typeof reviewLimit?.value === 'number'
        ? clampReviewLimit(reviewLimit.value)
        : DEFAULT_SETTINGS.reviewLimit,
  }
}
