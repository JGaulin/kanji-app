import { afterEach, describe, expect, it } from 'vitest'
import { KanjiDB } from '../db/db'
import { clampAutoBackupHours, clampLearnAhead, clampReviewLimit, loadSettings } from './settings'

let dbs: KanjiDB[] = []
const freshDB = () => {
  const d = new KanjiDB('settings-' + Math.random())
  dbs.push(d)
  return d
}
afterEach(async () => {
  for (const d of dbs) await d.delete()
  dbs = []
})

describe('loadSettings', () => {
  it('defaults: furigana/autoplay/auto-advance on, review limit 50, leech 5 + auto-suspend on', async () => {
    const s = await loadSettings(freshDB())
    expect(s).toEqual({
      furigana: true, audioAutoplay: true, autoAdvance: true, reviewLimit: 50,
      learnAheadMinutes: 10, leechThreshold: 5, leechAutoSuspend: true, autoBackup: true,
      autoBackupHours: 24, lastExportAt: null, pairsSeeded: false,
    })
  })
  it('reads persisted values', async () => {
    const db = freshDB()
    await db.settings.put({ key: 'autoAdvance', value: false })
    await db.settings.put({ key: 'reviewLimit', value: 80 })
    await db.settings.put({ key: 'learnAheadMinutes', value: 25 })
    const s = await loadSettings(db)
    expect(s.autoAdvance).toBe(false)
    expect(s.reviewLimit).toBe(80)
    expect(s.learnAheadMinutes).toBe(25)
  })
})

describe('clampAutoBackupHours', () => {
  it('allows 0 (never) through 168, falls back on garbage', () => {
    expect(clampAutoBackupHours(0)).toBe(0)
    expect(clampAutoBackupHours(24)).toBe(24)
    expect(clampAutoBackupHours(999)).toBe(168)
    expect(clampAutoBackupHours(-5)).toBe(0)
    expect(clampAutoBackupHours(Number.NaN)).toBe(24)
  })
})

describe('clampReviewLimit', () => {
  it('clamps to 10..200 and falls back on garbage', () => {
    expect(clampReviewLimit(5)).toBe(10)
    expect(clampReviewLimit(500)).toBe(200)
    expect(clampReviewLimit(Number.NaN)).toBe(50)
  })
})

describe('clampLearnAhead', () => {
  it('allows 0 (off) through 60 and falls back on garbage', () => {
    expect(clampLearnAhead(0)).toBe(0)
    expect(clampLearnAhead(10)).toBe(10)
    expect(clampLearnAhead(999)).toBe(60)
    expect(clampLearnAhead(-5)).toBe(0)
    expect(clampLearnAhead(Number.NaN)).toBe(10)
  })
})
