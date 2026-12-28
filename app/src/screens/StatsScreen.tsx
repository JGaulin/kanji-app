import { useEffect, useMemo, useState } from 'react'
import type { Content, Level } from '../content/types'
import { LEVELS } from '../content/types'
import { db, type Card, type Confusion, type OptionShow } from '../db/db'
import { now } from '../lib/clock'
import { confusionTint, formatWeight, topConfusedPairs } from '../lib/confusions'
import { cardDirection } from '../lib/cards'
import {
  dueForecast,
  heatmapWeeks,
  historyDays,
  maxDueDays,
  newHistory,
  newHistoryDays,
  reviewHistory,
  statusBreakdown,
  summarizeActivity,
} from '../lib/stats'

const PIE_COLORS: Record<keyof ReturnType<typeof statusBreakdown>, string> = {
  newItems: '#9aa0a6',
  learning: '#8fd0a8',
  young: '#2e9d4f',
  mature: '#0f5e37',
  suspended: '#e0a100',
}

function levelOf(content: Content, id: string): Level | undefined {
  return content.kanjiById.get(id)?.level ?? content.wordById.get(id)?.level
}

function itemLabel(content: Content, id: string): string {
  const k = content.kanjiById.get(id)
  if (k) return k.char
  return content.wordById.get(id)?.written ?? id
}

export function StatsScreen({
  content,
  onOpenItem,
}: {
  content: Content
  onOpenItem?: (id: string) => void
}) {
  const [cards, setCards] = useState<Card[]>([])
  const [logs, setLogs] = useState<{ rating: string; timestamp: number }[]>([])
  const [confusions, setConfusions] = useState<Confusion[]>([])
  const [optionShows, setOptionShows] = useState<OptionShow[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      db.cards.toArray(),
      db.reviewLogs.toArray(),
      db.confusions.toArray(),
      db.optionShows.toArray(),
    ]).then(([c, l, rows, shows]) => {
      if (cancelled) return
      setCards(c)
      setLogs(l)
      setConfusions(rows)
      setOptionShows(shows)
      setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [])
  const mostConfused = useMemo(
    () => topConfusedPairs(confusions, 10, optionShows),
    [confusions, optionShows],
  )

  const totalItems = content.kanji.length + content.words.length
  const breakdown = useMemo(() => statusBreakdown(cards, totalItems), [cards, totalItems])
  const heatmap = useMemo(() => heatmapWeeks(logs, now()), [logs])
  const [forecastRange, setForecastRange] = useState<'30' | '365' | 'all'>('30')
  const forecastDays = useMemo(() => {
    if (forecastRange === '30') return 30
    if (forecastRange === '365') return 365
    return maxDueDays(cards, now())
  }, [cards, forecastRange])
  const forecast = useMemo(() => dueForecast(cards, now(), forecastDays), [cards, forecastDays])
  const [selectedForecastDay, setSelectedForecastDay] = useState(0)
  const [historyRange, setHistoryRange] = useState<'30' | '365' | 'all'>('30')
  const histDays = useMemo(() => {
    if (historyRange === '30') return 30
    if (historyRange === '365') return 365
    return historyDays(logs, now())
  }, [logs, historyRange])
  const history = useMemo(() => reviewHistory(logs, now(), histDays), [logs, histDays])
  const maxHistory = Math.max(1, ...history)
  const [newRange, setNewRange] = useState<'30' | '365' | 'all'>('30')
  const newSpan = useMemo(
    () => (newRange === '30' ? 30 : newRange === '365' ? 365 : newHistoryDays(cards, now())),
    [cards, newRange],
  )
  const newHist = useMemo(
    () => newHistory(cards, now(), newSpan, (id) => levelOf(content, id)),
    [cards, content, newSpan],
  )
  const maxNew = Math.max(1, ...newHist.map((d) => d.total))
  const [selectedNewDay, setSelectedNewDay] = useState<number | null>(null)
  const selectedNewIdx = Math.min(selectedNewDay ?? newHist.length - 1, newHist.length - 1)
  const fmtDate = (offsetDays: number) =>
    new Date(now() + offsetDays * 86_400_000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const activity = useMemo(() => summarizeActivity(cards, logs, now()), [cards, logs])

  const perLevel = useMemo(() => {
    return LEVELS.map((lv) => {
      const total = content.sequence[lv].length
      let known = 0
      for (const c of cards) {
        if (cardDirection(c.id) === 'reverse') continue
        if (levelOf(content, c.id) !== lv) continue
        const stability = (c.fsrs as { stability?: number } | null)?.stability ?? 0
        if ((c.fsrs != null || c.learnedAt > 0) && stability > 7) known++
      }
      return { level: lv, total, known }
    })
  }, [cards, content])

  const goodTotal = logs.filter((l) => l.rating === 'good').length
  const maxForecast = Math.max(1, ...forecast)
  const radius = 80
  const circ = 2 * Math.PI * radius
  const pieEntries: { key: keyof typeof breakdown; label: string; count: number }[] = [
    { key: 'newItems', label: 'New', count: breakdown.newItems },
    { key: 'learning', label: 'Learning', count: breakdown.learning },
    { key: 'young', label: 'Young', count: breakdown.young },
    { key: 'mature', label: 'Mature', count: breakdown.mature },
    { key: 'suspended', label: 'Suspended', count: breakdown.suspended },
  ]
  let accumulated = 0
  const pieSegments = pieEntries
    .filter((e) => e.count > 0)
    .map((e) => {
      const frac = e.count / totalItems
      const seg = { ...e, dash: frac * circ, offset: circ * 0.25 - accumulated * circ }
      accumulated += frac
      return seg
    })

  if (!loaded) return <p className="muted">Loading statistics…</p>

  return (
    <div className="detail-screen">
      <h1 className="screen-title">Statistics</h1>

      <section className="card">
        <h2>Reviews &amp; lessons — last 20 weeks</h2>
        <div className="heatmap" data-testid="stats-heatmap" role="img" aria-label="Reviews per day heatmap">
          {heatmap.map((cell, i) => (
            <div
              key={i}
              className={`hm-cell hm-${cell.future ? 'future' : cell.count === 0 ? 0 : cell.count < 10 ? 1 : cell.count < 25 ? 2 : cell.count < 50 ? 3 : 4}`}
              title={`${cell.dateKey}: ${cell.count}`}
            />
          ))}
        </div>
        <p className="muted small">
          {logs.length} answers in total · {goodTotal} Good · {logs.length - goodTotal} Again
          {activity.retentionPct != null ? ` · Retention (30d): ${activity.retentionPct}%` : ''}
        </p>
      </section>

      <section className="card">
        <h2>Item status</h2>
        <div className="pie-wrap">
          <svg viewBox="0 0 200 200" className="pie" data-testid="status-pie" role="img" aria-label="Item status pie chart">
            {pieSegments.map((s) => (
              <circle
                key={s.key}
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke={PIE_COLORS[s.key]}
                strokeWidth="26"
                strokeDasharray={`${s.dash} ${circ - s.dash}`}
                strokeDashoffset={s.offset}
              />
            ))}
          </svg>
          <ul className="plain-list pie-legend">
            {pieEntries.map((e) => (
              <li key={e.key}>
                <span className="legend-dot" style={{ background: PIE_COLORS[e.key] }} />
                {e.label}: <b>{e.count}</b>
                {totalItems > 0 ? ` (${Math.round((e.count / totalItems) * 100)}%)` : ''}
              </li>
            ))}
          </ul>
        </div>
        <p className="muted small">New = not yet introduced. Young = 7–21 day stability, Mature = 21+ days.</p>
      </section>

      <section className="card">
        <h2>Known by level</h2>
        {perLevel.map((r) => (
          <div key={r.level} className="forecast-row">
            <span className={`lvl-badge lvl-${r.level}`}>{r.level.toUpperCase()}</span>
            <span className="forecast-bar-wrap">
              <span
                className={`forecast-bar lvl-${r.level}`}
                style={{ width: `${r.total > 0 ? Math.round((r.known / r.total) * 100) : 0}%` }}
              />
            </span>
            <span className="muted">
              {r.known}/{r.total}
            </span>
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Review history</h2>
        <div className="segmented">
          {(
            [
              ['30', '30d'],
              ['365', '1y'],
              ['all', 'All'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              className={historyRange === value ? 'seg active' : 'seg'}
              data-testid={`history-range-${value}`}
              onClick={() => setHistoryRange(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className="forecast-chart"
          data-testid="history-chart"
          style={{ gap: histDays > 60 ? 0 : 2 }}
          role="img"
          aria-label="Reviews per day chart"
        >
          {history.map((count, i) => (
            <span key={i} className="forecast-col" title={`${count} answers`}>
              <span
                className="forecast-bar"
                style={{ height: count > 0 ? `${Math.max(4, Math.round((count / maxHistory) * 100))}%` : '0%' }}
              />
            </span>
          ))}
        </div>
        <div className="forecast-axis">
          <span>{fmtDate(-(histDays - 1))}</span>
          <span>Today</span>
        </div>
        <p className="muted small">{history.reduce((a, b) => a + b, 0)} answers in this range</p>
      </section>

      <section className="card">
        <h2>New history</h2>
        <div className="segmented">
          {(
            [
              ['30', '30d'],
              ['365', '1y'],
              ['all', 'All'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              className={newRange === value ? 'seg active' : 'seg'}
              data-testid={`new-history-range-${value}`}
              onClick={() => {
                setNewRange(value)
                setSelectedNewDay(null)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="new-legend" aria-label="JLPT level colours">
          {LEVELS.map((lv) => (
            <span key={lv} className={`lvl-badge lvl-${lv}`}>
              {lv.toUpperCase()}
            </span>
          ))}
        </div>
        <div
          className="forecast-chart"
          data-testid="new-history"
          style={{ gap: newSpan > 60 ? 0 : 2 }}
          role="img"
          aria-label="New items per day chart, colour-coded by JLPT level"
        >
          {newHist.map((day, i) => {
            const dateLabel = fmtDate(-(newSpan - 1) + i)
            const breakdown = LEVELS.filter((lv) => day.counts[lv] > 0)
              .map((lv) => `${lv.toUpperCase()} ${day.counts[lv]}`)
              .join(' · ')
            return (
              <button
                key={i}
                type="button"
                className={`forecast-col new-history-col${i === selectedNewIdx ? ' selected' : ''}`}
                title={day.total > 0 ? `${dateLabel}: ${day.total} new (${breakdown})` : undefined}
                aria-label={`${dateLabel}: ${day.total} new${breakdown ? ` (${breakdown})` : ''}`}
                onClick={() => setSelectedNewDay(i)}
              >
                {day.total > 0 && (
                  <span
                    className="new-stack"
                    style={{ height: `${Math.max(4, Math.round((day.total / maxNew) * 100))}%` }}
                  >
                    {[...LEVELS].reverse().map(
                      (lv) =>
                        day.counts[lv] > 0 && (
                          <span
                            key={lv}
                            className={`new-segment lvl-${lv}`}
                            style={{ height: `${(day.counts[lv] / day.total) * 100}%` }}
                          />
                        ),
                    )}
                  </span>
                )}
              </button>
            )
          })}
        </div>
        <div className="forecast-axis">
          <span>{fmtDate(-(newSpan - 1))}</span>
          <span>Today</span>
        </div>
        <p className="muted small" data-testid="new-history-detail">
          {(() => {
            const day = newHist[selectedNewIdx] ?? { total: 0, counts: { n5: 0, n4: 0, n3: 0, n2: 0, n1: 0 } }
            const breakdown = LEVELS.filter((lv) => day.counts[lv] > 0)
              .map((lv) => `${lv.toUpperCase()} ${day.counts[lv]}`)
              .join(' · ')
            const inRange = newHist.reduce((sum, d) => sum + d.total, 0)
            return `${fmtDate(-(newSpan - 1) + selectedNewIdx)}: ${day.total} new${breakdown ? ` (${breakdown})` : ''} · ${inRange} in this range — tap a bar for its day`
          })()}
        </p>
      </section>

      <section className="card">
        <h2>Due forecast</h2>
        <div className="segmented">
          {(
            [
              ['30', '30d'],
              ['365', '1y'],
              ['all', 'All'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              className={forecastRange === value ? 'seg active' : 'seg'}
              data-testid={`forecast-range-${value}`}
              onClick={() => {
                setForecastRange(value)
                setSelectedForecastDay(0)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className="forecast-chart"
          data-testid="forecast-chart"
          style={{ gap: forecastDays > 60 ? 0 : 2 }}
          role="img"
          aria-label="Due cards per day chart"
        >
          {forecast.map((count, i) => (
            <button
              key={i}
              type="button"
              className={`forecast-col${i === selectedForecastDay ? ' selected' : ''}`}
              title={count > 0 ? `${count} due` : undefined}
              aria-label={i === 0 ? `${count} due now (including overdue)` : `${fmtDate(i)}: ${count} due`}
              onClick={() => setSelectedForecastDay(i)}
            >
              <span
                className="forecast-bar"
                style={{ height: count > 0 ? `${Math.max(4, Math.round((count / maxForecast) * 100))}%` : '0%' }}
              />
            </button>
          ))}
        </div>
        <div className="forecast-axis">
          <span>Due</span>
          <span>+{forecastDays - 1}d</span>
        </div>
        <p className="muted small" data-testid="forecast-detail">
          {selectedForecastDay === 0
            ? `${forecast[0] ?? 0} due now (incl. overdue)`
            : `${fmtDate(selectedForecastDay)}: ${forecast[selectedForecastDay] ?? 0} due`}
          {' · '}
          {forecast.reduce((a, b) => a + b, 0)} in this range — tap a bar for its day
        </p>
      </section>

      <section className="card" data-testid="most-confused">
        <h2>Most confused</h2>
        {mostConfused.length === 0 ? (
          <p className="muted small">No confused pairs yet — wrong quiz picks will appear here.</p>
        ) : (
          <ul className="plain-list">
            {mostConfused.map((p) => (
              <li
                key={`${p.direction}:${p.targetId}|${p.pickedId}`}
                className="most-confused-row"
                data-direction={p.direction}
                data-weight={formatWeight(p.weight)}
                style={{ backgroundColor: confusionTint(p.weight) }}
              >
                <button
                  className="link-row confused-pair-row"
                  onClick={() => onOpenItem?.(p.targetId)}
                >
                  <span className="confused-pair-names">
                    <span className="direction-tag">
                      {p.direction === 'reverse' ? 'Recall' : 'Recognize'}
                    </span>
                    <b>{itemLabel(content, p.targetId)}</b> ↔ <b>{itemLabel(content, p.pickedId)}</b>
                  </span>
                  <span className="muted small">
                    {p.shown != null && p.shown >= p.count
                      ? `${p.count}/${p.shown}`
                      : `${p.count}×`}{' '}
                    · weight {formatWeight(p.weight)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
