import { useEffect, useMemo, useState } from 'react'
import type { Content, Level } from '../content/types'
import { LEVELS } from '../content/types'
import { db, type Card } from '../db/db'
import { now } from '../lib/clock'
import {
  dueForecast,
  heatmapWeeks,
  maxDueDays,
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

export function StatsScreen({ content }: { content: Content }) {
  const [cards, setCards] = useState<Card[]>([])
  const [logs, setLogs] = useState<{ rating: string; timestamp: number }[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([db.cards.toArray(), db.reviewLogs.toArray()]).then(([c, l]) => {
      if (cancelled) return
      setCards(c)
      setLogs(l)
      setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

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
  const activity = useMemo(() => summarizeActivity(cards, logs, now()), [cards, logs])

  const perLevel = useMemo(() => {
    return LEVELS.map((lv) => {
      const total = content.sequence[lv].length
      let known = 0
      for (const c of cards) {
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
              onClick={() => setForecastRange(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="forecast-chart" data-testid="forecast-chart" role="img" aria-label="Due cards per day chart">
          {forecast.map((count, i) => (
            <span key={i} className="forecast-col" title={count > 0 ? `${count} due` : undefined}>
              <span
                className={`forecast-bar${i === 0 ? ' today' : ''}`}
                style={{ height: count > 0 ? `${Math.max(4, Math.round((count / maxForecast) * 100))}%` : '0%' }}
              />
            </span>
          ))}
        </div>
        <div className="forecast-axis">
          <span>Due</span>
          <span>+{forecastDays - 1}d</span>
        </div>
        <p className="muted small">
          {forecast[0]} due now (incl. overdue) · {forecast.reduce((a, b) => a + b, 0)} in this range
        </p>
      </section>
    </div>
  )
}
