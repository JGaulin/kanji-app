import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Content } from '../content/types'
import { db, type Card } from '../db/db'
import { now } from '../lib/clock'
import { endOfLocalDay } from '../lib/stats'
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

async function fetchDue(): Promise<Card[]> {
  return db.cards
    .where('due')
    .belowOrEqual(now())
    .filter((c) => !c.suspended && c.fsrs != null)
    .sortBy('due')
}

/**
 * Review session (standard Anki-style due order):
 * most-overdue first; when the queue empties, newly-due cards are wrapped in
 * and the session continues until none are due or the session cap is reached.
 */
export function ReviewScreen({ content, settings, confusions, confusablePairs, meaningOverrides, preferredIds, onFinish, onProgress, onSuspended }: Props) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [current, setCurrent] = useState<Card | null>(null)
  const [occurrence, setOccurrence] = useState(0)
  const [summary, setSummary] = useState<{ good: number; again: number; remaining: number } | null>(null)
  const [error, setError] = useState('')
  const [laterToday, setLaterToday] = useState(0)
  const [confusionsLocal, setConfusionsLocal] = useState<Map<string, number>>(new Map(confusions))

  const queueRef = useRef<Card[]>([])
  const reviewedRef = useRef(0)
  const resultsRef = useRef<LessonResult[]>([])
  const limitRef = useRef(settings.reviewLimit)

  useEffect(() => {
    let cancelled = false
    fetchDue().then((due) => {
      if (cancelled) return
      queueRef.current = due
      if (due.length === 0) {
        const t = now()
        db.cards
          .where('due')
          .between(t, endOfLocalDay(t), false, false)
          .filter((c) => !c.suspended && c.fsrs != null)
          .count()
          .then((n) => {
            if (!cancelled) setLaterToday(n)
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
        const sched = scheduleCard(card.fsrs, result.good ? 'good' : 'again', t)
        const outcome = leechOutcome(sched.fsrs, card.suspended, settings)
        const updated: Card = {
          ...card, due: sched.due, fsrs: sched.fsrs,
          leech: outcome.leech, suspended: outcome.suspended,
        }
        await db.transaction('rw', db.cards, db.reviewLogs, db.confusions, async () => {
          await db.cards.put(updated)
          await db.reviewLogs.add({
            cardId: card.id,
            rating: result.good ? 'good' : 'again',
            wrongPicks: result.wrongPicks,
            timestamp: t,
          })
          for (const picked of result.wrongPicks) {
            const key = [card.id, picked].sort().join('|')
            const prev = await db.confusions.get(key)
            await db.confusions.put({
              id: key,
              targetId: card.id,
              pickedId: picked,
              count: (prev?.count ?? 0) + 1,
              lastAt: t,
              streak: 0,
            })
          }
          if (result.good) {
            const rows = await db.confusions.where('targetId').equals(card.id).toArray()
            for (const row of rows) {
              await db.confusions.put({ ...row, streak: (row.streak ?? 0) + 1 })
            }
          }
        })
        resultsRef.current.push(result)
        if (result.wrongPicks.length > 0) {
          setConfusionsLocal((prev) => {
            const m = new Map(prev)
            for (const picked of result.wrongPicks) {
              const key = [card.id, picked].sort().join('|')
              m.set(key, (m.get(key) ?? 0) + 1)
            }
            return m
          })
        } else {
          setConfusionsLocal((prev) => {
            const m = new Map(prev)
            for (const [k, v] of m) {
              if (k.split('|').includes(card.id)) m.set(k, v / 2)
            }
            return m
          })
        }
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
      }
      queueRef.current.shift()
      if (reviewedRef.current >= limitRef.current) {
        await finish()
        return
      }
      if (queueRef.current.length === 0) {
        queueRef.current = await fetchDue()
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
    () => (current ? ({ type: current.itemType, id: current.id } as const) : null),
    [current],
  )

  if (phase === 'loading') return <p className="muted">Loading reviews…</p>

  if (phase === 'empty') {
    return (
      <div className="lesson-screen">
        <h1 className="screen-title center">Review</h1>
        <p className="center muted">No reviews due right now.</p>
        {laterToday > 0 && (
          <p className="center muted" data-testid="due-later-today">
            {laterToday} due later today.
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
      />
    </>
  )
}
