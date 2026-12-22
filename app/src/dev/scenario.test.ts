import { afterEach, describe, expect, it } from 'vitest'
import kanjiRaw from '../../public/content/kanji.json?raw'
import pairsRaw from '../../public/content/confusable-pairs.json?raw'
import sequenceRaw from '../../public/content/sequence.json?raw'
import wordsRaw from '../../public/content/words.json?raw'
import { importBackup, parseBackup } from '../backup/backup'
import type { Content, KanjiEntry, Level, Sequence, WordEntry } from '../content/types'
import {
  KanjiDB,
  type Card,
  type Confusion,
  type DefinitionEdit,
  type ExcludedPair,
  type OptionShow,
  type ReviewLog,
  type Setting,
} from '../db/db'
import { confusionDetailsByItem, topConfusedPairs } from '../lib/confusions'
import { isReviewableCard } from '../lib/cards'
import { sweepLeeches } from '../srs/leech'
import { scheduleCard } from '../srs/schedule'
import {
  buildEverythingScenario,
  describeEverythingScenario,
  summarizeEverythingScenario,
} from './scenario'

function loadContentFromDisk(): Content {
  const kanji = JSON.parse(kanjiRaw) as KanjiEntry[]
  const words = JSON.parse(wordsRaw) as WordEntry[]
  const sequence = JSON.parse(sequenceRaw) as Sequence
  const pairs = JSON.parse(pairsRaw) as [string, string][]
  return {
    kanji,
    words,
    sequence,
    kanjiById: new Map(kanji.map((k) => [k.id, k])),
    wordById: new Map(words.map((w) => [w.id, w])),
    kanjiByChar: new Map(kanji.map((k) => [k.char, k])),
    confusablePairs: new Set(pairs.map(([a, b]) => [a, b].sort().join('|'))),
  }
}

const content = loadContentFromDisk()
const NOW = new Date(2026, 11, 22, 15, 30, 0).getTime() // local Dec 22 2026, 3:30 pm
const backup = buildEverythingScenario(content, NOW)

let dbs: KanjiDB[] = []
afterEach(async () => {
  for (const d of dbs) await d.delete()
  dbs = []
})

function itemTypeOf(id: string): 'kanji' | 'word' {
  return id.startsWith('kanji:') ? 'kanji' : 'word'
}

describe('Everything scenario backup', () => {
  it('is a valid backup that round-trips through JSON and import', async () => {
    const parsed = parseBackup(JSON.stringify(backup))
    expect(parsed.app).toBe('kanji-app')
    expect(parsed.schema).toBe(1)

    const db = new KanjiDB('test-scenario-' + Math.random())
    dbs.push(db)
    await importBackup(db, parsed)

    const cards = (await db.cards.toArray()) as Card[]
    const logs = (await db.reviewLogs.toArray()) as ReviewLog[]
    const rows = (await db.confusions.toArray()) as Confusion[]
    const shows = (await db.optionShows.toArray()) as OptionShow[]
    const edits = (await db.definitionEdits.toArray()) as DefinitionEdit[]
    const settings = (await db.settings.toArray()) as Setting[]
    const pairs = (await db.excludedPairs.toArray()) as ExcludedPair[]

    expect(cards).toHaveLength(474)
    expect(rows).toHaveLength(16)
    expect(shows).toHaveLength(16)
    expect(edits).toHaveLength(3)
    expect(pairs).toHaveLength(content.confusablePairs.size + 1)
    expect(settings.length).toBe(12)
    expect(logs.length).toBeGreaterThan(500)

    // Every referenced item exists in the dictionary.
    for (const card of cards) {
      const baseId = card.id.endsWith('#reverse') ? card.id.slice(0, -'#reverse'.length) : card.id
      expect(content.kanjiById.has(baseId) || content.wordById.has(baseId)).toBe(true)
      expect(card.itemType).toBe(itemTypeOf(baseId))
      expect(card.direction ?? 'forward').toBe(
        card.id.endsWith('#reverse') ? 'reverse' : 'forward',
      )
      expect(card.itemId).toBe(baseId.slice(baseId.indexOf(':') + 1))
    }
    for (const row of rows) {
      expect(content.kanjiById.has(row.targetId) || content.wordById.has(row.targetId)).toBe(true)
      expect(content.kanjiById.has(row.pickedId) || content.wordById.has(row.pickedId)).toBe(true)
      expect(itemTypeOf(row.targetId)).toBe(itemTypeOf(row.pickedId))
      const baseKey = [row.targetId, row.pickedId].sort().join('|')
      expect(row.id).toBe((row.direction ?? 'forward') === 'reverse' ? `reverse:${baseKey}` : baseKey)
    }
    for (const show of shows) {
      expect(content.kanjiById.has(show.targetId) || content.wordById.has(show.targetId)).toBe(true)
      expect(content.kanjiById.has(show.optionId) || content.wordById.has(show.optionId)).toBe(true)
      const dir = show.direction ?? 'forward'
      const baseKey = `${show.targetId}|${show.optionId}`
      expect(show.id).toBe(dir === 'reverse' ? `reverse:${baseKey}` : baseKey)
      expect(show.shown).toBeGreaterThanOrEqual(1)
      const confusion = rows.find(
        (r) =>
          r.targetId === show.targetId &&
          r.pickedId === show.optionId &&
          (r.direction ?? 'forward') === dir,
      )
      expect(confusion).toBeDefined()
      expect(show.shown).toBeGreaterThanOrEqual(confusion!.count)
    }
    for (const edit of edits) {
      expect(content.kanjiById.has(edit.itemKey) || content.wordById.has(edit.itemKey)).toBe(true)
    }
    for (const pair of pairs) {
      expect(content.kanjiById.has(pair.aId) || content.wordById.has(pair.aId)).toBe(true)
      expect(content.kanjiById.has(pair.bId) || content.wordById.has(pair.bId)).toBe(true)
      expect(pair.id).toBe([pair.aId, pair.bId].sort().join('|'))
    }
    const cardIds = new Set(cards.map((c) => c.id))
    for (const log of logs) {
      expect(cardIds.has(log.cardId)).toBe(true)
      expect(log.timestamp).toBeLessThanOrEqual(NOW)
    }
  })

  it('matches the documented home, lesson, leech, suspended and confusion counts', () => {
    const summary = summarizeEverythingScenario(backup, content, NOW)
    expect(summary).toMatchObject({
      cards: 474,
      reverseCards: 3,
      introduced: 470,
      dueNow: 15,
      dueLaterToday: 2,
      dueTomorrow: 3,
      level: 'n4' as Level,
      lessonsLeft: 133,
      levelPct: 13,
      nextLesson: ['京', '目', '目 (め)', '通'],
      suspended: 6,
      leeches: 2,
      visibleConfusions: 13,
      hiddenConfusions: 3,
      edits: 3,
      excludedPairs: content.confusablePairs.size + 1,
      manualPairs: 1,
    })
    expect(summary.retentionPct).not.toBeNull()
    expect(summary.retentionPct!).toBeGreaterThanOrEqual(80)
    expect(summary.retentionPct!).toBeLessThanOrEqual(95)
    expect(
      summary.progress.kanjiKnown +
        summary.progress.kanjiLearning +
        summary.progress.wordsKnown +
        summary.progress.wordsLearning,
    ).toBe(470)

    const guide = describeEverythingScenario(summary)
    expect(guide[0]).toContain('New Lesson (133 left in N4 · 13%)')
    expect(guide[0]).toContain('Review (15 due)')
    expect(guide[0]).toContain('Due later today: 2 · Due tomorrow: 3')
    expect(guide.join('\n')).toContain('下げる')
    expect(guide.join('\n')).toContain('Most confused')
    expect(guide.join('\n')).toContain('Two-way cards')

    // Ratios: 下げる shows 2/5 times for 下りる; top confused is 会う ↔ 会話 (weight 4).
    const rows = backup.data.confusions as Confusion[]
    const shows = backup.data.optionShows as OptionShow[]
    const details = confusionDetailsByItem(rows, shows)
    const sageru = details.get('word:92226ca7db')!
    expect(sageru[0]).toMatchObject({ otherId: 'word:4806278f5b', count: 2, shown: 5 })
    expect(sageru.every((d) => d.shown != null && d.shown >= d.count)).toBe(true)
    // Reverse confusions are separate: 下げる Recall shows 下りる 3/6 (weight 3).
    const reverseDetails = confusionDetailsByItem(rows, shows, 'reverse')
    const sageruReverse = reverseDetails.get('word:92226ca7db')!
    expect(sageruReverse[0]).toMatchObject({
      otherId: 'word:4806278f5b',
      count: 3,
      shown: 6,
      weight: 3,
    })
    const top = topConfusedPairs(rows, 10)
    expect(top).toHaveLength(10)
    expect(top[0]).toMatchObject({
      targetId: 'word:ada066edfd',
      pickedId: 'word:81b9c23c14',
      count: 4,
      weight: 4,
    })
  })

  it('auto-suspends the unsuspended leech and schedules every due card', async () => {
    const db = new KanjiDB('test-scenario-' + Math.random())
    dbs.push(db)
    await importBackup(db, backup)

    const changed = await sweepLeeches(db, { leechThreshold: 5, leechAutoSuspend: true })
    expect(changed).toBe(1)
    const leeches = (await db.cards.toArray()).filter((c) => c.leech)
    expect(leeches.map((c) => c.id).sort()).toEqual(['word:9d8f862791', 'word:ada066edfd'])
    expect(leeches.every((c) => c.suspended)).toBe(true)

    const due = (await db.cards.toArray()).filter(
      (c) => isReviewableCard(c) && c.due <= NOW,
    )
    expect(due).toHaveLength(15)
    // Most overdue first, as the review queue orders them.
    due.sort((a, b) => a.due - b.due)
    expect(due.slice(0, 4).map((c) => c.id)).toEqual([
      'kanji:日',
      'word:92226ca7db#reverse',
      'word:92226ca7db',
      'word:0400a204bd',
    ])
    // Fresh reverse card has no FSRS state yet but is already reviewable.
    const freshReverse = due.find((c) => c.id === 'word:608037bdca#reverse')
    expect(freshReverse?.fsrs).toBeNull()
    expect(freshReverse?.direction).toBe('reverse')
    for (const card of due) {
      for (const grade of ['good', 'again'] as const) {
        const sched = scheduleCard(card.fsrs, grade, NOW)
        expect(Number.isFinite(sched.due)).toBe(true)
        expect(sched.due).toBeGreaterThanOrEqual(NOW)
      }
    }
  })

  it('marks only the intended confusion pairs as built-in excluded', () => {
    const rows = backup.data.confusions as Confusion[]
    const pair = (targetId: string, pickedId: string) =>
      rows.find((r) => r.targetId === targetId && r.pickedId === pickedId)
    for (const [target, picked] of [
      ['word:b64af0c4f7', 'word:f9f80b1a36'], // 火事/火
      ['word:9d8f862791', 'word:537f8af3d6'], // 一/一つ
    ]) {
      const row = pair(target, picked)
      expect(row).toBeDefined()
      expect(content.confusablePairs.has(row!.id)).toBe(true)
    }
    const excludedTargets = new Set([
      ['word:b64af0c4f7', 'word:f9f80b1a36'].sort().join('|'),
      ['word:9d8f862791', 'word:537f8af3d6'].sort().join('|'),
    ])
    for (const row of rows) {
      const excluded = content.confusablePairs.has(row.id)
      expect(excluded).toBe(excludedTargets.has(row.id))
    }
    // 日/月 is not built-in excluded so the one-tap "Exclude pair" button is testable.
    const dayMoon = pair('kanji:日', 'kanji:月')
    expect(dayMoon).toBeDefined()
    expect(content.confusablePairs.has(dayMoon!.id)).toBe(false)
  })

  it('has the edited definitions and the manual excluded pair', () => {
    const edits = backup.data.definitionEdits as DefinitionEdit[]
    expect(edits.find((e) => e.itemKey === 'word:0400a204bd')?.meanings).toEqual([
      'today',
      'this day',
      'nowadays',
    ])
    expect(edits.find((e) => e.itemKey === 'kanji:月')?.meanings).toEqual([
      'month (edited)',
      'moon',
    ])
    const manual = (backup.data.excludedPairs as ExcludedPair[]).filter(
      (p) => p.source === 'manual',
    )
    expect(manual).toHaveLength(1)
    expect(manual[0].aId).toBe('word:1763fc412a') // 上手
    expect(manual[0].bId).toBe('word:619dae70e9') // 下手
    expect(content.confusablePairs.has(manual[0].id)).toBe(false)
  })
})
