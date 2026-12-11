import type { KanjiDB } from '../db/db'

export interface AppSettings {
  furigana: boolean
  audioAutoplay: boolean
  /** Auto-advance to the next question after a correct answer (default on). */
  autoAdvance: boolean
}

/** Defaults (user-confirmed 2026-12-11): furigana ON, audio autoplay ON, auto-advance ON. */
export const DEFAULT_SETTINGS: AppSettings = {
  furigana: true,
  audioAutoplay: true,
  autoAdvance: true,
}

export async function loadSettings(db: KanjiDB): Promise<AppSettings> {
  const [furigana, audioAutoplay, autoAdvance] = await Promise.all([
    db.settings.get('furigana'),
    db.settings.get('audioAutoplay'),
    db.settings.get('autoAdvance'),
  ])
  return {
    furigana: typeof furigana?.value === 'boolean' ? furigana.value : DEFAULT_SETTINGS.furigana,
    audioAutoplay:
      typeof audioAutoplay?.value === 'boolean' ? audioAutoplay.value : DEFAULT_SETTINGS.audioAutoplay,
    autoAdvance:
      typeof autoAdvance?.value === 'boolean' ? autoAdvance.value : DEFAULT_SETTINGS.autoAdvance,
  }
}
