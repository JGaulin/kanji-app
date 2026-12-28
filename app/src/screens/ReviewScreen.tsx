import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Content } from '../content/types'
import { db, type Card, type Confusion, type OptionShow } from '../db/db'
import { now } from '../lib/clock'
import { formatUntil } from '../lib/interval'
import { endOfLocalDay } from '../lib/stats'
import { incrementOptionShows, optionShowKey } from '../lib/optionShows'
import { confusionKeyHasItem, confusionPairKey } from '../lib/confusions'
import {
  cardDirection,
  cardItemId,
  isReviewableCard,
  makeReverseCard,
  reverseCardId,
  shouldCreateReverseCard,
} from '../lib/cards'
import type { AppSettings } from '../settings/settings'
import { leechOutcome } from '../srs/leech'
import { scheduleCard } from '../srs/schedule'
import { QuizRunner } from './QuizRunner'
import type { LessonResult } from './LessonScreen'

interface Props {
  content: Content
  settings: AppSettings
  confusions: ReadonlyMap<string, number>
  confusablePairs?: ReadonlySet<string>
  meaningOverrides?: ReadonlyMap<string, string[]>
  preferredIds: ReadonlySet<string>
  onFinish: () => void
  onProgress?: () => void
  onSuspended?: (cardId: string) => void
}

type Phase = 'loading' | 'active' | 'done' | 'empty'

interface UndoEntry {
  /** Card state before the answer was recorded. */
  card: Card
  logId?: number
  /** Whether the answer has already been counted in the session (advanced). */
  counted: boolean
  /** Confusion rows touched by the answer, with their prior values. */
  confusionsBefore: Map<string, Confusion | undefined>
  /** Option appearance rows touched by the answer, with their prior values. */
  optionShowsBefore: Map<string, OptionShow | undefined>
  /** Session-local confusion weights before the answer. */
  confusionsLocalBefore: Map<string, number>
  /** Reverse card created by this forward answer (removed again on undo). */
  createdReverseCardId?: string
}

async function fetchDue(untilMs: number = now()): Promise<Card[]> {
  return db.cards
    .where('due')
    .belowOrEqual(untilMs)
    .filter(isReviewableCard)
    .sortBy('due')
}

/**
 * Review session (standard Anki-style due order):
 * most-overdue first; when the queue empties, newly-due cards are wrapped in
 * and the session continues until none are due or the session cap is reached.
 * Learn-ahead widens the queue fetch by that many minutes (any card), while
 * the finish screen's remaining count stays strictly due-now.
 */
export function ReviewScreen({ content, settings, confusions, confusablePairs, meaningOverrides, preferredIds, onFinish, onProgress, onSuspended }: Props) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [current, setCurrent] = useState<Card | null>(null)
  const [occurrence, setOccurrence] = useState(0)
  const [summary, setSummary] = useState<{ good: number; again: number; remaining: number } | null>(null)
  const [error, setError] = useState('')
  const [laterToday, setLaterToday] = useState<{ count: number; nextInMs: number } | null>(null)
  const [confusionsLocal, setConfusionsLocal] = useState<Map<string, number>>(new Map(confusions))
  const [canUndo, setCanUndo] = useState(false)

  const queueRef = useRef<Card[]>([])
  const reviewedRef = useRef(0)
  const resultsRef = useRef<LessonResult[]>([])
  const limitRef = useRef(settings.reviewLimit)
  const learnAheadRef = useRef(settings.learnAheadMinutes * 60_000)

  useEffect(() => {
    limitRef.current = settings.reviewLimit
    learnAheadRef.current = settings.learnAheadMinutes * 60_000
  }, [settings.reviewLimit, settings.learnAheadMinutes])
  const undoStackRef = useRef<UndoEntry[]>([])
  const confusionsLocalRef = useRef(confusionsLocal)

  useEffect(() => {
    let cancelled = false
    fetchDue(now() + learnAheadRef.current).then((due) => {
      if (cancelled) return
      queueRef.current = due
      if (due.length === 0) {
        const t = now()
        db.cards
          .where('due')
          .between(t, endOfLocalDay(t), false, false)
          .filter(isReviewableCard)
          .toArray()
          .then((later) => {
            if (cancelled || later.length === 0) return
            const earliest = Math.min(...later.map((c) => c.due))
            setLaterToday({ count: later.length, nextInMs: earliest - t })
          })
        setPhase('empty')
      } else {
        setCurrent(due[0])
        setPhase('active')
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const finish = useCallback(async () => {
    const remaining = (await fetchDue()).length
    const results = resultsRef.current
    setSummary({
      good: results.filter((r) => r.good).length,
      again: results.filter((r) => !r.good).length,
      remaining,
    })
    setPhase('done')
  }, [])

  const handleAnswer = useCallback(
    async (result: LessonResult) => {
      const card = queueRef.current[0]
      if (!card) return
      try {
        const t = now()
        const targetId = cardItemId(card.id)
        const direction = cardDirection(card.id)
        const sched = scheduleCard(card.fsrs, result.good ? 'good' : 'again', t)
        const outcome = leechOutcome(sched.fsrs, card.suspended, settings)
        const updated: Card = {
          ...card, due: sched.due, fsrs: sched.fsrs,
          leech: outcome.leech, suspended: outcome.suspended,
        }
        const confusionsLocalBefore = new Map(confusionsLocalRef.current)
        const confusionsBefore = new Map<string, Confusion | undefined>()
        const optionShowsBefore = new Map<string, OptionShow | undefined>()
        let logId: number | undefined
        let createdReverseCardId: string | undefined
        await db.transaction('rw', db.cards, db.reviewLogs, db.confusions, db.optionShows, async () => {
          // A forward Good reaching the 28-day interval creates the reverse card
          // as a fresh card due now (never inherits the forward schedule).
          let createdReverse: Card | undefined
          if (shouldCreateReverseCard(direction, result.good, sched.fsrs)) {
            const revId = reverseCardId(targetId)
            if (!(await db.cards.get(revId))) {
              createdReverse = makeReverseCard(card.itemType, targetId, t)
              createdReverseCardId = revId
            }
          }

          // Snapshot every confusion row this answer will touch so Undo can restore it.
          const affected = new Set<string>()
          for (const picked of result.wrongPicks) {
            affected.add(confusionPairKey(targetId, picked, direction))
          }
          if (result.good) {
            const rows = await db.confusions.where('targetId').equals(targetId).toArray()
            for (const row of rows) {
              if ((row.direction ?? 'forward') === direction) affected.add(row.id)
            }
          }
          for (const id of affected) confusionsBefore.set(id, await db.confusions.get(id))

          // Option appearance tracking (directed target -> shown option, per direction).
          const shownOptions = (result.shownIds ?? []).filter((id) => id !== targetId)
          for (const optionId of shownOptions) {
            const key = optionShowKey(targetId, optionId, direction)
            optionShowsBefore.set(key, await db.optionShows.get(key))
          }
          const legacyCounts = new Map<string, number>()
          for (const optionId of shownOptions) {
            const row = await db.confusions.get(confusionPairKey(targetId, optionId, direction))
            legacyCounts.set(optionId, row?.count ?? 0)
          }

          await db.cards.put(updated)
          if (createdReverse) await db.cards.put(createdReverse)
          logId = await db.reviewLogs.add({
            cardId: card.id,
            rating: result.good ? 'good' : 'again',
            wrongPicks: result.wrongPicks,
            timestamp: t,
          })
          for (const picked of result.wrongPicks) {
            const key = confusionPairKey(targetId, picked, direction)
            const prev = await db.confusions.get(key)
            await db.confusions.put({
              id: key,
              targetId,
              pickedId: picked,
              ...(direction === 'reverse' ? { direction: 'reverse' as const } : {}),
              count: (prev?.count ?? 0) + 1,
              lastAt: t,
              streak: 0,
            })
          }
          if (result.good) {
            const rows = await db.confusions.where('targetId').equals(targetId).toArray()
            for (const row of rows) {
              if ((row.direction ?? 'forward') !== direction) continue
              await db.confusions.put({ ...row, streak: (row.streak ?? 0) + 1 })
            }
          }
          if (shownOptions.length > 0) {
            const existingShows = new Map<string, OptionShow>()
            for (const [key, prev] of optionShowsBefore) if (prev) existingShows.set(key, prev)
            const updates = incrementOptionShows(
              existingShows,
              targetId,
              shownOptions,
              t,
              (optionId) => legacyCounts.get(optionId) ?? 0,
              direction,
            )
            await db.optionShows.bulkPut(updates)
          }
        })
        undoStackRef.current.push({
          card,
          logId,
          counted: false,
          confusionsBefore,
          optionShowsBefore,
          confusionsLocalBefore,
          createdReverseCardId,
        })
        setCanUndo(true)
        resultsRef.current.push(result)
        const nextConfusions = new Map(confusionsLocalRef.current)
        if (result.wrongPicks.length > 0) {
          for (const picked of result.wrongPicks) {
            const key = confusionPairKey(targetId, picked, direction)
            nextConfusions.set(key, (nextConfusions.get(key) ?? 0) + 1)
          }
        } else {
          for (const [k, v] of nextConfusions) {
            if (confusionKeyHasItem(k, targetId, direction)) nextConfusions.set(k, v / 2)
          }
        }
        confusionsLocalRef.current = nextConfusions
        setConfusionsLocal(nextConfusions)
        onProgress?.()
      } catch (e) {
        setError(String(e))
      }
    },
    [onProgress, settings.leechThreshold, settings.leechAutoSuspend],
  )

  const advanceToNext = useCallback(
    async (counted: boolean) => {
      if (counted) {
        reviewedRef.current += 1
        const last = undoStackRef.current[undoStackRef.current.length - 1]
        if (last && last.card.id === queueRef.current[0]?.id) last.counted = true
      }
      queueRef.current.shift()
      if (reviewedRef.current >= limitRef.current) {
        await finish()
        return
      }
      if (queueRef.current.length === 0) {
        queueRef.current = await fetchDue(now() + learnAheadRef.current)
      }
      const next = queueRef.current[0]
      if (!next) {
        await finish()
        return
      }
      setCurrent(next)
      setOccurrence((o) => o + 1)
    },
    [finish],
  )

  const handleAdvance = useCallback(() => advanceToNext(true), [advanceToNext])

  /** Go back to the last answered card and reset its progress to before that review. */
  const handleUndoLast = useCallback(async () => {
    const entry = undoStackRef.current[undoStackRef.current.length - 1]
    if (!entry) return
    try {
      await db.transaction('rw', db.cards, db.reviewLogs, db.confusions, db.optionShows, async () => {
        await db.cards.put(entry.card)
        if (entry.createdReverseCardId) await db.cards.delete(entry.createdReverseCardId)
        if (entry.logId != null) await db.reviewLogs.delete(entry.logId)
        for (const [id, prev] of entry.confusionsBefore) {
          if (prev) await db.confusions.put(prev)
          else await db.confusions.delete(id)
        }
        for (const [id, prev] of entry.optionShowsBefore) {
          if (prev) await db.optionShows.put(prev)
          else await db.optionShows.delete(id)
        }
      })
    } catch (e) {
      setError(String(e))
      return
    }
    undoStackRef.current.pop()
    // Counted if it was already advanced past, or if another card is now on screen.
    const alreadyCounted = entry.counted || queueRef.current[0]?.id !== entry.card.id
    if (alreadyCounted) reviewedRef.current = Math.max(0, reviewedRef.current - 1)
    resultsRef.current.pop()
    const restoredConfusions = new Map(entry.confusionsLocalBefore)
    confusionsLocalRef.current = restoredConfusions
    setConfusionsLocal(restoredConfusions)
    queueRef.current = queueRef.current.filter((c) => c.id !== entry.card.id)
    if (entry.createdReverseCardId) {
      queueRef.current = queueRef.current.filter((c) => c.id !== entry.createdReverseCardId)
    }
    queueRef.current.unshift(entry.card)
    setSummary(null)
    setPhase('active')
    setCurrent(entry.card)
    setOccurrence((o) => o + 1)
    setCanUndo(undoStackRef.current.length > 0)
    onProgress?.()
  }, [onProgress])

  /** Suspend mid-question (after a wrong pick): no grade, no reschedule, not counted. */
  const handleSuspend = useCallback(async () => {
    const card = queueRef.current[0]
    if (!card) return
    try {
      await db.cards.put({ ...card, suspended: true })
      onProgress?.()
      onSuspended?.(card.id)
    } catch (e) {
      setError(String(e))
      return
    }
    await advanceToNext(false)
  }, [advanceToNext, onProgress, onSuspended])

  const item = useMemo(
    () => (current ? ({ type: current.itemType, id: cardItemId(current.id) } as const) : null),
    [current],
  )

  if (phase === 'loading') return <p className="muted">Loading reviews…</p>

  if (phase === 'empty') {
    return (
      <div className="lesson-screen">
        <h1 className="screen-title center">Review</h1>
        <p className="center muted">No reviews due right now.</p>
        {laterToday && (
          <p className="center muted" data-testid="due-later-today">
            {laterToday.count} due later today (next in {formatUntil(laterToday.nextInMs)}).
          </p>
        )}
        <button className="big-button" onClick={onFinish}>
          Done
        </button>
      </div>
    )
  }

  if (phase === 'done' && summary) {
    return (
      <div data-testid="review-done" className="lesson-screen">
        <h1 className="screen-title center">Review complete</h1>
        <p className="center muted">
          {summary.good + summary.again} reviewed · {summary.good} Good · {summary.again} Again
          {summary.remaining > 0 ? ` · ${summary.remaining} still due` : ''}
        </p>
        {canUndo && (
          <button className="secondary" onClick={handleUndoLast}>
            Undo last review
          </button>
        )}
        <button className="big-button" onClick={onFinish}>
          Done
        </button>
      </div>
    )
  }

  if (!current || !item) return null
  return (
    <>
      {error && <p className="muted center">{error}</p>}
      <QuizRunner
        key={`${current.id}:${occurrence}:${current.due}`}
        content={content}
        item={item}
        cardId={current.id}
        direction={cardDirection(current.id)}
        preferredIds={preferredIds}
        confusions={confusionsLocal}
        confusablePairs={confusablePairs}
        meaningOverrides={meaningOverrides}
        settings={settings}
        progressLabel={`${queueRef.current.length} left`}
        onAnswer={handleAnswer}
        onAdvance={handleAdvance}
        existingFsrs={current.fsrs}
        onSuspend={handleSuspend}
        canUndoLast={canUndo}
        onUndoLast={handleUndoLast}
      />
    </>
  )
}
