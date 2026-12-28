import type { Card } from '../db/db'
import type { Level } from '../content/types'
import { cardDirection, isReviewableCard } from './cards'

export interface ProgressStats {
  kanjiKnown: number
  kanjiLearning: number
  wordsKnown: number
  wordsLearning: number
}

/** Stability threshold (days) separating "learning" from "known". */
export const KNOWN_STABILITY_DAYS = 7

/**
 * Summarize introduced cards by type: known = stability > 7 days,
 * learning = stability <= 7 days (including fresh cards with no stability yet).
 * Placeholder cards (never introduced) are excluded.
 */
export interface ActivityStats {
  /** Cards due between now and local midnight (excluding already-overdue). */
  dueLaterToday: number
  /** Cards due on the next local calendar day. */
  dueTomorrow: number
  /** Good share of reviews in the last 30 days, or null if none. */
  retentionPct: number | null
}

/** Local midnight ending the day containing `ms` (start of the next day). */
export function endOfLocalDay(ms: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
}

export function summarizeActivity(
  cards: Iterable<Card>,
  logs: Iterable<{ rating: string; timestamp: number }>,
  nowMs: number,
): ActivityStats {
  const midnight = endOfLocalDay(nowMs)
  const nextMidnight = endOfLocalDay(midnight)
  let dueLaterToday = 0
  let dueTomorrow = 0
  for (const c of cards) {
    if (!isReviewableCard(c)) continue
    if (c.due > nowMs && c.due < midnight) dueLaterToday++
    else if (c.due >= midnight && c.due < nextMidnight) dueTomorrow++
  }
  let good = 0
  let total = 0
  for (const l of logs) {
    if (l.timestamp < nowMs - 30 * 86_400_000) continue
    total++
    if (l.rating === 'good') good++
  }
  return { dueLaterToday, dueTomorrow, retentionPct: total > 0 ? Math.round((good / total) * 100) : null }
}

export interface StatusBreakdown {
  newItems: number
  learning: number
  young: number
  mature: number
  suspended: number
}

const DAY_MS = 86_400_000

function stabilityOf(c: Card): number {
  return (c.fsrs as { stability?: number } | null)?.stability ?? 0
}

/**
 * Mutually-exclusive status for every content item:
 * suspended (any card flagged suspended, incl. placeholders) >
 * mature (stability >= 21d) > young (7d < stability < 21d) >
 * learning (introduced, stability <= 7d) > new (everything else).
 */
export function statusBreakdown(cards: Iterable<Card>, totalItems: number): StatusBreakdown {
  const out: StatusBreakdown = { newItems: 0, learning: 0, young: 0, mature: 0, suspended: 0 }
  let accounted = 0
  for (const c of cards) {
    // Item-level status is tracked from the forward card only, so reverse cards
    // never double-count an item.
    if (cardDirection(c.id) === 'reverse') continue
    if (c.suspended) {
      out.suspended++
      accounted++
    } else if (c.fsrs != null || c.learnedAt > 0) {
      const s = stabilityOf(c)
      if (s >= 21) out.mature++
      else if (s > 7) out.young++
      else out.learning++
      accounted++
    }
  }
  out.newItems = Math.max(0, totalItems - accounted)
  return out
}

export interface HeatmapCell {
  dateKey: string
  count: number
  future: boolean
}

function dateKeyOf(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, '0')
  const day = `${d.getDate()}`.padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** Last `weeks` weeks (Mon-start columns) of daily review counts, GitHub-heatmap style. */
export function heatmapWeeks(
  logs: Iterable<{ timestamp: number }>,
  nowMs: number,
  weeks = 20,
): HeatmapCell[] {
  const counts = new Map<string, number>()
  for (const l of logs) {
    const k = dateKeyOf(new Date(l.timestamp))
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const today = new Date(nowMs)
  today.setHours(0, 0, 0, 0)
  const dowMon = (today.getDay() + 6) % 7
  const start = new Date(today.getTime() - (dowMon + (weeks - 1) * 7) * DAY_MS)
  const cells: HeatmapCell[] = []
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getTime() + i * DAY_MS)
    cells.push({
      dateKey: dateKeyOf(d),
      count: counts.get(dateKeyOf(d)) ?? 0,
      future: d.getTime() > today.getTime(),
    })
  }
  return cells
}

/** Days spanned by the review history (for the "All" history range), clamped 30..1095. */
export function historyDays(logs: Iterable<{ timestamp: number }>, nowMs: number): number {
  let first: number | null = null
  for (const l of logs) {
    if (first == null || l.timestamp < first) first = l.timestamp
  }
  if (first == null) return 30
  const days = Math.floor((nowMs - first) / DAY_MS) + 1
  return Math.min(1095, Math.max(30, days))
}

/**
 * Due counts per day over the next `days` days for introduced, non-suspended cards:
 * bucket 0 = overdue + today, bucket i = due in i days.
 */
export function dueForecast(cards: Iterable<Card>, nowMs: number, days = 8): number[] {
  const buckets = new Array<number>(Math.max(1, days)).fill(0)
  for (const c of cards) {
    if (!isReviewableCard(c)) continue
    const day = Math.floor((c.due - nowMs) / DAY_MS)
    if (day <= 0) buckets[0]++
    else if (day < buckets.length) buckets[day]++
  }
  return buckets
}

/** Days spanned by the furthest future due date (for the "All" forecast range). */
export function maxDueDays(cards: Iterable<Card>, nowMs: number): number {
  let max = 30
  for (const c of cards) {
    if (!isReviewableCard(c)) continue
    const day = Math.floor((c.due - nowMs) / DAY_MS) + 1
    if (day > max) max = day
  }
  return Math.min(1095, max)
}

/** Review counts per day over the last `days` days, chronological (oldest first, today last). */
export function reviewHistory(
  logs: Iterable<{ timestamp: number }>,
  nowMs: number,
  days: number,
): number[] {
  const counts = new Map<string, number>()
  for (const l of logs) {
    const k = dateKeyOf(new Date(l.timestamp))
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const today = new Date(nowMs)
  today.setHours(0, 0, 0, 0)
  const out: number[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * DAY_MS)
    out.push(counts.get(dateKeyOf(d)) ?? 0)
  }
  return out
}

export interface NewHistoryDay {
  counts: Record<Level, number>
  total: number
}

function emptyNewDay(): NewHistoryDay {
  return { counts: { n5: 0, n4: 0, n3: 0, n2: 0, n1: 0 }, total: 0 }
}

/**
 * New items introduced per day over the last `days` days, split by JLPT level.
 * Derived from forward cards' `learnedAt` (reverse cards and never-introduced
 * placeholders are excluded). Note the initial mark-known seeding stamps many
 * cards with the same `learnedAt`, which appears as one large historical bar.
 */
export function newHistory(
  cards: Iterable<Card>,
  nowMs: number,
  days: number,
  levelOf: (itemId: string) => Level | undefined,
): NewHistoryDay[] {
  const byDay = new Map<string, NewHistoryDay>()
  for (const c of cards) {
    if (cardDirection(c.id) === 'reverse') continue
    if (c.learnedAt <= 0) continue
    const level = levelOf(c.id)
    if (!level) continue
    const key = dateKeyOf(new Date(c.learnedAt))
    let day = byDay.get(key)
    if (!day) {
      day = emptyNewDay()
      byDay.set(key, day)
    }
    day.counts[level]++
    day.total++
  }
  const today = new Date(nowMs)
  today.setHours(0, 0, 0, 0)
  const out: NewHistoryDay[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * DAY_MS)
    out.push(byDay.get(dateKeyOf(d)) ?? emptyNewDay())
  }
  return out
}

/** Days spanned by new-item history (for the "All" range), clamped 30..1095. */
export function newHistoryDays(cards: Iterable<Card>, nowMs: number): number {
  let first: number | null = null
  for (const c of cards) {
    if (cardDirection(c.id) === 'reverse' || c.learnedAt <= 0) continue
    if (first == null || c.learnedAt < first) first = c.learnedAt
  }
  if (first == null) return 30
  const days = Math.floor((nowMs - first) / DAY_MS) + 1
  return Math.min(1095, Math.max(30, days))
}

export function summarizeCards(cards: Iterable<Card>): ProgressStats {
  const s: ProgressStats = { kanjiKnown: 0, kanjiLearning: 0, wordsKnown: 0, wordsLearning: 0 }
  for (const c of cards) {
    // Item-level progress counts the forward card only (reverse cards have
    // their own FSRS schedule and must not double-count the item).
    if (cardDirection(c.id) === 'reverse') continue
    if (c.fsrs == null && c.learnedAt <= 0) continue
    const stability = (c.fsrs as { stability?: number } | null)?.stability ?? 0
    const known = stability > KNOWN_STABILITY_DAYS
    if (c.itemType === 'kanji') {
      if (known) s.kanjiKnown++
      else s.kanjiLearning++
    } else {
      if (known) s.wordsKnown++
      else s.wordsLearning++
    }
  }
  return s
}
