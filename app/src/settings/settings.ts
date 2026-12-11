import type { KanjiDB } from '../db/db'

export interface AppSettings {
  furigana: boolean
  audioAutoplay: boolean
  /** Auto-advance to the next question after a correct answer (default on). */
  autoAdvance: boolean
  /** Max cards per review session (default 50). */
  reviewLimit: number
  /** Lapses (Again ratings) at which a card becomes a leech (default 5). */
  leechThreshold: number
  /** Suspend leeches automatically when they cross the threshold (default on). */
  leechAutoSuspend: boolean
  /** Days without a backup before auto-backup/reminder kicks in (default 2). */
  backupReminderDays: number
  /** Trigger a backup download at lesson start/completion when stale (default on). */
  autoBackup: boolean
  /** Hours between auto-backup prompts: 1–168, default 24; 0 = never. */
  autoBackupHours: number
  /** Timestamp (app clock) of the last successful export, or null if never. */
  lastExportAt: number | null
}

export const AUTO_BACKUP_HOURS_MAX = 168

export function clampAutoBackupHours(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.autoBackupHours
  return Math.min(AUTO_BACKUP_HOURS_MAX, Math.max(0, Math.round(n)))
}

export const REVIEW_LIMIT_MIN = 10
export const REVIEW_LIMIT_MAX = 200
export const REVIEW_LIMIT_STEP = 10
export const LEECH_THRESHOLD_MIN = 1
export const LEECH_THRESHOLD_MAX = 20

/** Defaults (user-confirmed 2026-12-11): furigana ON, audio ON, auto-advance ON, review limit 50, leech 5 + auto-suspend ON. */
export const DEFAULT_SETTINGS: AppSettings = {
  furigana: true,
  audioAutoplay: true,
  autoAdvance: true,
  reviewLimit: 50,
  leechThreshold: 5,
  leechAutoSuspend: true,
  backupReminderDays: 2,
  autoBackup: true,
  autoBackupHours: 24,
  lastExportAt: null,
}

export function clampBackupReminderDays(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.backupReminderDays
  return Math.min(30, Math.max(1, Math.round(n)))
}

export function clampLeechThreshold(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.leechThreshold
  return Math.min(LEECH_THRESHOLD_MAX, Math.max(LEECH_THRESHOLD_MIN, Math.round(n)))
}

export function clampReviewLimit(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.reviewLimit
  return Math.min(REVIEW_LIMIT_MAX, Math.max(REVIEW_LIMIT_MIN, Math.round(n)))
}

export async function loadSettings(db: KanjiDB): Promise<AppSettings> {
  const [
    furigana, audioAutoplay, autoAdvance, reviewLimit, leechThreshold, leechAutoSuspend,
    backupReminderDays, lastExportAt, autoBackup, autoBackupHours,
  ] = await Promise.all([
    db.settings.get('furigana'),
    db.settings.get('audioAutoplay'),
    db.settings.get('autoAdvance'),
    db.settings.get('reviewLimit'),
    db.settings.get('leechThreshold'),
    db.settings.get('leechAutoSuspend'),
    db.settings.get('backupReminderDays'),
    db.settings.get('lastExportAt'),
    db.settings.get('autoBackup'),
    db.settings.get('autoBackupHours'),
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
    leechThreshold:
      typeof leechThreshold?.value === 'number'
        ? clampLeechThreshold(leechThreshold.value)
        : DEFAULT_SETTINGS.leechThreshold,
    leechAutoSuspend:
      typeof leechAutoSuspend?.value === 'boolean'
        ? leechAutoSuspend.value
        : DEFAULT_SETTINGS.leechAutoSuspend,
    backupReminderDays:
      typeof backupReminderDays?.value === 'number'
        ? clampBackupReminderDays(backupReminderDays.value)
        : DEFAULT_SETTINGS.backupReminderDays,
    lastExportAt:
      typeof lastExportAt?.value === 'number' ? lastExportAt.value : null,
    autoBackup:
      typeof autoBackup?.value === 'boolean' ? autoBackup.value : DEFAULT_SETTINGS.autoBackup,
    autoBackupHours:
      typeof autoBackupHours?.value === 'number'
        ? clampAutoBackupHours(autoBackupHours.value)
        : DEFAULT_SETTINGS.autoBackupHours,
  }
}
