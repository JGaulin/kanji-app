import type { Backup } from '../backup/backup'
import { currentLevel } from '../content/browseLogic'
import type { Content, Level, SequenceItem } from '../content/types'
import type {
  Card,
  CardDirection,
  Confusion,
  DefinitionEdit,
  ExcludedPair,
  OptionShow,
  ReviewLog,
  Setting,
} from '../db/db'
import { lessonsLeft, levelCompletionPct } from '../lessons/lessonMath'
import { effectiveConfusionWeight, selectNextLesson } from '../lessons/lessonSession'
import { confusionPairKey, TRIVIAL_CONFUSION_WEIGHT } from '../lib/confusions'
import { cardDirection, cardItemId, isReviewableCard, isReverseCardId } from '../lib/cards'
import { endOfLocalDay, summarizeActivity, summarizeCards, type ProgressStats } from '../lib/stats'
import { applyLeechSettings } from '../srs/leech'

/**
 * Synthetic "Everything" test scenario (dev-only).
 *
 * Built at load time relative to `nowMs` so due buckets, history and the next
 * lesson stay realistic. Nothing here touches real user data: the Dev panel
 * imports it as a normal backup (which replaces the localhost database only).
 */
export const EVERYTHING_SCENARIO_TITLE = 'Everything'

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000
const N4_INTRODUCED_PREFIX = 80
const LEECH_THRESHOLD = 5
const AUTO_BACKUP_HOURS = 72

const DEFAULT_STABILITIES = [3, 5, 10, 14, 20, 25, 30, 45, 60, 90]

interface CardSpec {
  id: string
  due: number
  stability: number
  state?: number
  difficulty?: number
  lapses?: number
  reps?: number
  suspended?: boolean
  leech?: boolean
  /** Fresh card with no FSRS state yet (new reverse card due now). */
  fresh?: boolean
}

interface ConfusionSpec {
  targetId: string
  pickedId: string
  count: number
  streak: number
  /** Times this option appeared for the target (for "Mixed up N/M times"). */
  shown: number
  /** Omitted = forward (picking meaning). */
  direction?: CardDirection
}

/** 13 due-now cards, most overdue first. Mix of N5/N4, kanji/words, states 1/2/3. */
const DUE_NOW_SPECS: { id: string; agoMs: number; stability: number; lapses?: number; reps?: number; state?: number }[] = [
  { id: 'kanji:日', agoMs: 3 * DAY_MS, stability: 12, reps: 6 },
  { id: 'word:92226ca7db', agoMs: 2 * DAY_MS + 6 * HOUR_MS, stability: 9, lapses: 1, reps: 5 },
  { id: 'word:0400a204bd', agoMs: DAY_MS + 12 * HOUR_MS, stability: 15, reps: 7 },
  { id: 'kanji:月', agoMs: DAY_MS, stability: 20, reps: 8 },
  { id: 'word:7225b79db5', agoMs: 18 * HOUR_MS, stability: 5, reps: 3 },
  { id: 'word:321963ed35', agoMs: 12 * HOUR_MS, stability: 25, lapses: 4, reps: 11 },
  { id: 'kanji:手', agoMs: 8 * HOUR_MS, stability: 30, reps: 9 },
  { id: 'word:608037bdca', agoMs: 5 * HOUR_MS, stability: 18, reps: 7 },
  { id: 'word:b442490fff', agoMs: 3 * HOUR_MS, stability: 4, reps: 2 },
  { id: 'word:b64af0c4f7', agoMs: 2 * HOUR_MS, stability: 8, reps: 4 },
  { id: 'kanji:会', agoMs: HOUR_MS, stability: 35, reps: 10 },
  { id: 'word:db01fd59d7', agoMs: 30 * MINUTE_MS, stability: 1.5, lapses: 2, reps: 4, state: 3 },
  { id: 'word:537f8af3d6', agoMs: 10 * MINUTE_MS, stability: 0.5, reps: 1, state: 1 },
]

const LATER_TODAY_SPECS: { id: string; fraction: number; stability: number; reps: number }[] = [
  { id: 'word:1763fc412a', fraction: 0.4, stability: 6, reps: 3 },
  { id: 'kanji:力', fraction: 0.7, stability: 14, reps: 6 },
]

const TOMORROW_SPECS: { id: string; hour: number; stability: number; reps: number }[] = [
  { id: 'word:b8317395af', hour: 9, stability: 16, reps: 6 },
  { id: 'kanji:明', hour: 13, stability: 28, reps: 8 },
  { id: 'word:fc3bc1e6f1', hour: 17, stability: 10, reps: 5 },
]

/** Leeches: 会う is auto-suspended on load (lapses 8); 一 is pre-suspended (lapses 6). */
const LEECH_SPECS: CardSpec[] = [
  { id: 'word:ada066edfd', due: 5, stability: 20, lapses: 8, reps: 14, difficulty: 7, leech: true },
  { id: 'word:9d8f862791', due: 6, stability: 15, lapses: 6, reps: 12, difficulty: 6.5, leech: true, suspended: true },
]

/** 下: kanji suspended while its words (下がる/下げる/下りる) stay in play. 一日: ordinary suspended card. */
const SUSPENDED_SPECS: CardSpec[] = [
  { id: 'kanji:下', due: 4, stability: 18, reps: 7, suspended: true },
  { id: 'word:1cfccd0cdd', due: 7, stability: 22, reps: 8, suspended: true },
]

/**
 * Two-way sample: 下げる Recall is a live due reverse card (second in the due
 * queue, right after 日), 下がる Recall is brand new (no FSRS state, due now),
 * and 月 Recall is suspended (browse shows a dimmed ⇄ marker).
 */
const REVERSE_CARD_SPECS: CardSpec[] = [
  { id: 'word:92226ca7db#reverse', due: 0, stability: 10, reps: 4 }, // due set to now - (2d 8h) below
  { id: 'word:608037bdca#reverse', due: 0, stability: 0, fresh: true },
  { id: 'kanji:月#reverse', due: 2 * DAY_MS, stability: 14, reps: 3, suspended: true },
]

const PLACEHOLDER_SUSPENDED = 'kanji:文'
const MANUAL_PAIR = ['word:1763fc412a', 'word:619dae70e9'] // 上手 × 下手

/**
 * Confusion history covering visible weights (4.0 → 0.5), the +3 bonus cap,
 * multi-row sorting, halving streaks, hidden trivial rows (< 0.5), and two
 * pairs that are also built-in excluded pairs.
 */
const CONFUSION_SPECS: ConfusionSpec[] = [
  { targetId: 'kanji:日', pickedId: 'kanji:月', count: 3, streak: 0, shown: 5 }, // 3 (3/5)
  { targetId: 'word:92226ca7db', pickedId: 'word:4806278f5b', count: 2, streak: 0, shown: 5 }, // 2 (2/5, 下げる/下りる)
  { targetId: 'word:92226ca7db', pickedId: 'word:4a3152836b', count: 3, streak: 1, shown: 7 }, // 1.5 (3/7, 下げる/上がる)
  { targetId: 'word:92226ca7db', pickedId: 'word:608037bdca', count: 2, streak: 1, shown: 4 }, // 1 (2/4, 下げる/下がる)
  { targetId: 'word:92226ca7db', pickedId: 'word:ab6fd5bdbb', count: 2, streak: 2, shown: 6 }, // 0.5 (2/6, 下げる/十分)
  { targetId: 'word:92226ca7db', pickedId: 'word:d3b3911a79', count: 1, streak: 2, shown: 4 }, // 0.25 hidden
  { targetId: 'word:92226ca7db', pickedId: 'word:7225b79db5', count: 1, streak: 3, shown: 3 }, // 0.125 hidden
  { targetId: 'word:b64af0c4f7', pickedId: 'word:f9f80b1a36', count: 1, streak: 0, shown: 2 }, // 1 (火事/火, built-in excluded)
  { targetId: 'word:b442490fff', pickedId: 'word:d3b3911a79', count: 2, streak: 0, shown: 5 }, // 2 (大分/中々)
  { targetId: 'word:b442490fff', pickedId: 'word:ab6fd5bdbb', count: 1, streak: 2, shown: 4 }, // 0.25 hidden (大分/十分)
  { targetId: 'word:ada066edfd', pickedId: 'word:81b9c23c14', count: 4, streak: 0, shown: 6 }, // 4 (会う/会話, bonus capped at +3)
  { targetId: 'word:9d8f862791', pickedId: 'word:537f8af3d6', count: 2, streak: 1, shown: 3 }, // 1 (一/一つ, built-in excluded)
  { targetId: 'word:fc3bc1e6f1', pickedId: 'word:321963ed35', count: 2, streak: 2, shown: 5 }, // 0.5 (開く/開ける)
  // Reverse (meaning -> Japanese) confusions, tracked separately from forward.
  { targetId: 'kanji:日', pickedId: 'kanji:月', count: 1, streak: 0, shown: 2, direction: 'reverse' }, // 1 (1/2)
  { targetId: 'word:92226ca7db', pickedId: 'word:4806278f5b', count: 3, streak: 0, shown: 6, direction: 'reverse' }, // 3 (3/6)
  { targetId: 'word:ada066edfd', pickedId: 'word:81b9c23c14', count: 2, streak: 0, shown: 4, direction: 'reverse' }, // 2 (2/4)
]

const DEFINITION_EDITS: { itemKey: string; meanings: string[] }[] = [
  { itemKey: 'word:0400a204bd', meanings: ['today', 'this day', 'nowadays'] }, // 今日
  { itemKey: 'kanji:月', meanings: ['month (edited)', 'moon'] },
  { itemKey: PLACEHOLDER_SUSPENDED, meanings: ['sentence (edited)', 'literature', 'writing'] },
]

function requireItem(content: Content, id: string): void {
  if (!content.kanjiById.has(id) && !content.wordById.has(id)) {
    throw new Error(`Everything scenario references unknown content item: ${id}`)
  }
}

function cardFromSpec(spec: CardSpec, nowMs: number): Card {
  const baseId = cardItemId(spec.id)
  const direction = cardDirection(spec.id)
  if (spec.fresh) {
    return {
      id: spec.id,
      itemType: baseId.startsWith('kanji:') ? 'kanji' : 'word',
      itemId: baseId.slice(baseId.indexOf(':') + 1),
      ...(direction === 'reverse' ? { direction: 'reverse' as const } : {}),
      due: spec.due,
      fsrs: null,
      suspended: spec.suspended ?? false,
      leech: spec.leech ?? false,
      learnedAt: nowMs,
    }
  }
  const stability = spec.stability
  const lastReview = Math.min(nowMs - HOUR_MS, spec.due - stability * DAY_MS)
  return {
    id: spec.id,
    itemType: baseId.startsWith('kanji:') ? 'kanji' : 'word',
    itemId: baseId.slice(baseId.indexOf(':') + 1),
    ...(direction === 'reverse' ? { direction: 'reverse' as const } : {}),
    due: spec.due,
    fsrs: {
      due: spec.due,
      stability,
      difficulty: spec.difficulty ?? 5,
      elapsed_days: Math.max(0, Math.round((nowMs - lastReview) / DAY_MS)),
      scheduled_days: Math.max(1, Math.round((spec.due - lastReview) / DAY_MS)),
      reps: spec.reps ?? Math.max(1, Math.round(stability / 2)),
      lapses: spec.lapses ?? 0,
      state: spec.state ?? 2,
      last_review: lastReview,
    },
    suspended: spec.suspended ?? false,
    leech: spec.leech ?? false,
    learnedAt: Math.min(nowMs - 30 * DAY_MS, lastReview - DAY_MS),
  }
}

function itemShortLabel(content: Content, item: SequenceItem): string {
  const k = content.kanjiById.get(item.id)
  if (k) return k.char
  const w = content.wordById.get(item.id)
  return w ? `${w.written} (${w.reading})` : item.id
}

export function buildEverythingScenario(content: Content, nowMs: number): Backup {
  const introducedItems = [
    ...content.sequence.n5,
    ...content.sequence.n4.slice(0, N4_INTRODUCED_PREFIX),
  ]
  const introducedIds = new Set(introducedItems.map((it) => it.id))
  if (introducedIds.has(PLACEHOLDER_SUSPENDED)) {
    throw new Error(`Everything scenario expects ${PLACEHOLDER_SUSPENDED} to be unintroduced`)
  }

  const midnight = endOfLocalDay(nowMs)
  const spanToMidnight = midnight - nowMs
  const laterToday = (fraction: number) =>
    Math.min(midnight - 1, nowMs + Math.max(1, Math.floor(spanToMidnight * fraction)))

  const explicit = new Map<string, Card>()
  const addExplicit = (spec: CardSpec) => {
    const baseId = cardItemId(spec.id)
    requireItem(content, baseId)
    if (!introducedIds.has(baseId)) {
      throw new Error(`Everything scenario card is outside the introduced set: ${spec.id}`)
    }
    explicit.set(spec.id, cardFromSpec(spec, nowMs))
  }

  for (const s of DUE_NOW_SPECS) {
    addExplicit({
      id: s.id,
      due: nowMs - s.agoMs,
      stability: s.stability,
      lapses: s.lapses,
      reps: s.reps,
      state: s.state,
    })
  }
  for (const s of LATER_TODAY_SPECS) {
    addExplicit({ id: s.id, due: laterToday(s.fraction), stability: s.stability, reps: s.reps })
  }
  for (const s of TOMORROW_SPECS) {
    addExplicit({
      id: s.id,
      due: midnight + s.hour * HOUR_MS,
      stability: s.stability,
      reps: s.reps,
    })
  }
  for (const s of LEECH_SPECS) addExplicit({ ...s, due: nowMs + s.due * DAY_MS })
  for (const s of SUSPENDED_SPECS) addExplicit({ ...s, due: nowMs + s.due * DAY_MS })

  const cards: Card[] = []
  for (let i = 0; i < introducedItems.length; i++) {
    const item = introducedItems[i]
    const spec = explicit.get(item.id)
    if (spec) {
      cards.push(spec)
      continue
    }
    const stability = DEFAULT_STABILITIES[i % DEFAULT_STABILITIES.length]
    const dayOffset = 2 + ((i * 7 + (i % 5) * 3) % 120)
    const due = nowMs + dayOffset * DAY_MS + ((i * 53) % 12) * HOUR_MS
    cards.push(
      cardFromSpec(
        {
          id: item.id,
          due,
          stability,
          lapses: i % 13 === 0 ? 3 : i % 7 === 0 ? 1 : 0,
          reps: 3 + (i % 8),
          difficulty: 4 + (i % 5) * 0.5,
        },
        nowMs,
      ),
    )
  }
  for (const spec of REVERSE_CARD_SPECS) {
    const baseId = cardItemId(spec.id)
    requireItem(content, baseId)
    if (!introducedIds.has(baseId)) {
      throw new Error(`Everything scenario reverse card is outside the introduced set: ${spec.id}`)
    }
    const due =
      spec.id === 'word:92226ca7db#reverse'
        ? nowMs - (2 * DAY_MS + 8 * HOUR_MS)
        : spec.id === 'word:608037bdca#reverse'
          ? nowMs
          : nowMs + spec.due
    cards.push(cardFromSpec({ ...spec, due }, nowMs))
  }
  requireItem(content, PLACEHOLDER_SUSPENDED)
  cards.push({
    id: PLACEHOLDER_SUSPENDED,
    itemType: 'kanji',
    itemId: PLACEHOLDER_SUSPENDED.slice('kanji:'.length),
    due: nowMs,
    fsrs: null,
    suspended: true,
    leech: false,
    learnedAt: 0,
  })

  const confusions: Confusion[] = CONFUSION_SPECS.map((spec, i) => {
    requireItem(content, spec.targetId)
    requireItem(content, spec.pickedId)
    const direction = spec.direction ?? 'forward'
    return {
      id: confusionPairKey(spec.targetId, spec.pickedId, direction),
      targetId: spec.targetId,
      pickedId: spec.pickedId,
      ...(direction === 'reverse' ? { direction: 'reverse' as const } : {}),
      count: spec.count,
      lastAt: nowMs - (i + 1) * 8 * HOUR_MS,
      streak: spec.streak,
    }
  })

  const optionShows: OptionShow[] = CONFUSION_SPECS.map((spec, i) => {
    const direction = spec.direction ?? 'forward'
    const base = `${spec.targetId}|${spec.pickedId}`
    return {
      id: direction === 'reverse' ? `reverse:${base}` : base,
      targetId: spec.targetId,
      optionId: spec.pickedId,
      ...(direction === 'reverse' ? { direction: 'reverse' as const } : {}),
      shown: spec.shown,
      lastAt: nowMs - (i + 1) * 8 * HOUR_MS,
    }
  })

  const definitionEdits: DefinitionEdit[] = DEFINITION_EDITS.map((e, i) => {
    requireItem(content, e.itemKey)
    return { ...e, updatedAt: nowMs - (i + 2) * DAY_MS }
  })

  const excludedPairs: ExcludedPair[] = []
  for (const key of content.confusablePairs) {
    const [aId, bId] = key.split('|')
    excludedPairs.push({
      id: key,
      aId,
      bId,
      source: 'builtin',
      createdAt: nowMs - 30 * DAY_MS,
    })
  }
  for (const id of MANUAL_PAIR) requireItem(content, id)
  const [manualA, manualB] = [...MANUAL_PAIR].sort()
  const manualKey = `${manualA}|${manualB}`
  if (content.confusablePairs.has(manualKey)) {
    throw new Error('Everything scenario manual pair is already a built-in excluded pair')
  }
  excludedPairs.push({
    id: manualKey,
    aId: manualA,
    bId: manualB,
    source: 'manual',
    createdAt: nowMs - DAY_MS,
  })

  const settings: Setting[] = [
    { key: 'furigana', value: true },
    { key: 'audioAutoplay', value: false },
    { key: 'autoAdvance', value: true },
    { key: 'reviewLimit', value: 50 },
    { key: 'learnAheadMinutes', value: 10 },
    { key: 'leechThreshold', value: LEECH_THRESHOLD },
    { key: 'leechAutoSuspend', value: true },
    { key: 'autoBackup', value: true },
    { key: 'autoBackupHours', value: AUTO_BACKUP_HOURS },
    // Within the 72h window so nothing downloads unexpectedly; advance the fake
    // date in the Dev panel to trigger the auto-backup prompt.
    { key: 'lastExportAt', value: nowMs - 12 * HOUR_MS },
    { key: 'seededInitial', value: true },
    { key: 'seededPairs', value: true },
    { key: 'seededPairsVersion', value: content.confusablePairs.size },
  ]

  // Review history: ~5 months of deterministic logs, heavy in the last 35 days.
  const logs: ReviewLog[] = []
  const cardIds = introducedItems.map((it) => it.id)
  const bestByTarget = new Map<string, Confusion>()
  for (const row of confusions) {
    const prev = bestByTarget.get(row.targetId)
    if (!prev || row.count > prev.count) bestByTarget.set(row.targetId, row)
  }
  const today = new Date(nowMs)
  today.setHours(0, 0, 0, 0)
  const dayStartFor = (offset: number) => {
    const d = new Date(today)
    d.setDate(d.getDate() - offset)
    return d.getTime()
  }
  let seq = 0
  const addLog = (timestamp: number, cardId: string) => {
    const again = (seq * 7 + Math.floor(timestamp / DAY_MS)) % 9 === 0
    seq++
    const row = again ? bestByTarget.get(cardId) : undefined
    logs.push({
      cardId,
      rating: again ? 'again' : 'good',
      wrongPicks: row ? [row.pickedId] : [],
      timestamp,
    })
  }
  const addDay = (offset: number, count: number) => {
    const start = dayStartFor(offset)
    for (let j = 0; j < count; j++) {
      const ts = start + 7 * HOUR_MS + ((j * 37 + offset * 11) % (13 * HOUR_MS))
      if (ts >= nowMs) continue
      const cardId = cardIds[(seq * 17 + offset * 5 + 3) % cardIds.length]
      addLog(ts, cardId)
    }
  }
  for (let d = 1; d <= 35; d++) addDay(d, d % 7 === 0 ? 0 : 8 + ((d * 13) % 20))
  for (let d = 36; d <= 100; d++) addDay(d, d % 4 === 0 ? 0 : 4 + ((d * 7) % 12))
  for (let d = 101; d <= 150; d++) addDay(d, d % 5 === 0 ? 2 + (d % 3) : 0)
  const todayStart = today.getTime()
  const elapsedToday = nowMs - todayStart
  if (elapsedToday > 2 * HOUR_MS) {
    const count = Math.min(8, Math.floor(elapsedToday / (2 * HOUR_MS)))
    for (let j = 0; j < count; j++) {
      const ts = todayStart + Math.max(1, Math.floor((elapsedToday * (j + 1)) / (count + 1)))
      const cardId = cardIds[(seq * 17 + 3) % cardIds.length]
      addLog(ts, cardId)
    }
  }

  return {
    app: 'kanji-app',
    schema: 1,
    exportedAt: new Date(nowMs).toISOString(),
    data: {
      cards,
      reviewLogs: logs,
      confusions,
      optionShows,
      definitionEdits,
      settings,
      excludedPairs,
    },
  }
}

export interface EverythingSummary {
  cards: number
  reverseCards: number
  introduced: number
  dueNow: number
  dueLaterToday: number
  dueTomorrow: number
  retentionPct: number | null
  level: Level
  lessonsLeft: number
  levelPct: number
  nextLesson: string[]
  suspended: number
  leeches: number
  visibleConfusions: number
  hiddenConfusions: number
  edits: number
  excludedPairs: number
  manualPairs: number
  reviewLogs: number
  progress: ProgressStats
}

/** Expected app state right after importing the scenario and sweeping leeches. */
export function summarizeEverythingScenario(
  backup: Backup,
  content: Content,
  nowMs: number,
): EverythingSummary {
  const rawCards = backup.data.cards as Card[]
  const logs = backup.data.reviewLogs as ReviewLog[]
  const rows = backup.data.confusions as Confusion[]
  const edits = backup.data.definitionEdits as DefinitionEdit[]
  const pairs = backup.data.excludedPairs as ExcludedPair[]
  const settingsRows = backup.data.settings as Setting[]
  const setting = (key: string) => settingsRows.find((s) => s.key === key)?.value
  const threshold = setting('leechThreshold')
  const leechSettings = {
    leechThreshold: typeof threshold === 'number' ? threshold : LEECH_THRESHOLD,
    leechAutoSuspend: setting('leechAutoSuspend') === true,
  }
  const cards = rawCards.map((c) => applyLeechSettings(c, leechSettings) ?? c)
  const introducedIds = new Set(
    rawCards
      .filter((c) => c.fsrs != null || c.learnedAt > 0)
      .map((c) => cardItemId(c.id)),
  )
  const suspendedIds = new Set(
    cards
      .filter((c) => c.suspended && !isReverseCardId(c.id))
      .map((c) => cardItemId(c.id)),
  )
  const level = currentLevel(content.sequence, introducedIds, suspendedIds)
  const activity = summarizeActivity(cards, logs, nowMs)

  let visibleConfusions = 0
  let hiddenConfusions = 0
  for (const row of rows) {
    if (effectiveConfusionWeight(row.count, row.streak ?? 0) >= TRIVIAL_CONFUSION_WEIGHT) {
      visibleConfusions++
    } else {
      hiddenConfusions++
    }
  }

  return {
    cards: rawCards.length,
    reverseCards: rawCards.filter((c) => isReverseCardId(c.id)).length,
    introduced: introducedIds.size,
    dueNow: cards.filter((c) => isReviewableCard(c) && c.due <= nowMs).length,
    dueLaterToday: activity.dueLaterToday,
    dueTomorrow: activity.dueTomorrow,
    retentionPct: activity.retentionPct,
    level,
    lessonsLeft: lessonsLeft(content.sequence, level, introducedIds, suspendedIds),
    levelPct: levelCompletionPct(content.sequence, level, introducedIds, suspendedIds),
    nextLesson: selectNextLesson(content.sequence[level], introducedIds, suspendedIds).map((it) =>
      itemShortLabel(content, it),
    ),
    suspended: cards.filter((c) => c.suspended).length,
    leeches: cards.filter((c) => c.leech).length,
    visibleConfusions,
    hiddenConfusions,
    edits: edits.length,
    excludedPairs: pairs.length,
    manualPairs: pairs.filter((p) => p.source === 'manual').length,
    reviewLogs: logs.length,
    progress: summarizeCards(cards),
  }
}

/** Human-readable checklist shown in the Dev panel and used by TESTING.md. */
export function describeEverythingScenario(s: EverythingSummary): string[] {
  return [
    `Home: New Lesson (${s.lessonsLeft} left in ${s.level.toUpperCase()} · ${s.levelPct}%) · Review (${s.dueNow} due) · Due later today: ${s.dueLaterToday} · Due tomorrow: ${s.dueTomorrow}${s.retentionPct != null ? ` · Retention (30d): ${s.retentionPct}%` : ''}`,
    `Next lesson: ${s.nextLesson.join(' · ')} (${s.level.toUpperCase()} items in sequence order).`,
    `Cards: ${s.cards} (${s.introduced} items introduced, ${s.reverseCards} Recall cards, ${s.suspended} suspended, ${s.leeches} leeches). ${s.progress.kanjiKnown} kanji known / ${s.progress.kanjiLearning} learning; ${s.progress.wordsKnown} words known / ${s.progress.wordsLearning} learning.`,
    'Two-way cards: 下げる Recall is due (second in the review queue after 日 Recognize); 下がる Recall is brand new (no FSRS state, due now); 月 Recall is suspended (dimmed ⇄ marker in Browse; 月 Recognize still works). Answer 日 or 手 Recognize (Good) to see a new Recall card spawn at 28+ days. Listen is hidden on Recall until revealed.',
    `Definitions: ${s.edits} edits win in Browse, search, details, lessons and reviews — search "edited".`,
    `Confusions: ${s.visibleConfusions} visible (weight ≥ 0.5), ${s.hiddenConfusions} trivial hidden, tinted red by weight. Open 下げる for separate Picking the meaning (4 rows: 2/5, 3/7, 2/4, 2/6 times) and Recalling the kanji/word (下りる 3/6 · weight 3) lists; 日 and 会う show forward + reverse rows; 火事 and 一 show an already-excluded pair.`,
    'Leeches: per card — 会う Recognize (8 lapses) is auto-suspended on load; 一 Recognize (6 lapses) is pre-suspended; 開ける Recognize has 4 lapses (below threshold 5).',
    `Suspended: ${s.suspended} cards — 下 Recognize is suspended while its words stay in play; 月 Recall is suspended; 文 is an unintroduced placeholder.`,
    `Excluded pairs: ${s.excludedPairs} (${s.manualPairs} manual: 上手 × 下手). Tap "Exclude pair" on a confusion row to add one.`,
    `Stats: ${s.reviewLogs} review logs populate the heatmap, pie, forecast and history charts; item counts ignore Recall cards. Review history counts answers per day; New history stacks new items by JLPT level per day (the mass-seeded N5 items form one tall N5 bar ~30 days back). "Most confused" lists the top 10 pairs by weight with Recognize/Recall direction tags (e.g. 4/6 · weight 4), red-tinted, and each opens the first item.`,
    `Review: ${s.dueNow} due, most overdue first (日 Recognize, 下げる Recall, 下げる Recognize…), including fresh Recall cards with no FSRS state. When nothing is due, the empty screen shows how many cards are due later today and the time until the next one. 今日 has an edited multi-definition option. Audio autoplay is off (toggle in Settings). Auto-backup is 72h: +7 days in Dev panel, then finish a lesson or review to test the download.`,
  ]
}
