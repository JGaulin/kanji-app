import { useCallback, useEffect, useState } from 'react'
import { LevelBadge } from '../components/LevelBadge'
import type { Content } from '../content/types'
import { db, type Card, type ExcludedPair } from '../db/db'
import { cardLapses } from '../srs/leech'
import { cardDirection, cardItemId } from '../lib/cards'
import { confusionRowDirection } from '../lib/confusions'

function itemLabel(
  content: Content,
  id: string,
  overrides?: ReadonlyMap<string, string[]>,
): { main: string; sub: string; level: string } {
  const k = content.kanjiById.get(id)
  if (k) return { main: k.char, sub: (overrides?.get(id) ?? k.meanings)[0] ?? '', level: k.level }
  const w = content.wordById.get(id)
  if (w) {
    return {
      main: w.written,
      sub: `${w.reading} — ${(overrides?.get(id) ?? w.meanings)[0] ?? ''}`,
      level: w.level,
    }
  }
  return { main: id, sub: '', level: '' }
}

function ManageShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="manage-screen">
      <h1 className="screen-title">{title}</h1>
      <div className="manage-scroll">{children}</div>
    </div>
  )
}

interface ListProps {
  content: Content
  meaningOverrides?: ReadonlyMap<string, string[]>
  onOpenKanji: (char: string) => void
  onOpenWord: (id: string) => void
  onChanged: () => void
}

function openItem(content: Content, id: string, onOpenKanji: (c: string) => void, onOpenWord: (w: string) => void) {
  const itemId = cardItemId(id)
  if (itemId.startsWith('kanji:')) onOpenKanji(itemId.slice('kanji:'.length))
  else onOpenWord(itemId)
  void content
}

function directionLabel(cardId: string): string {
  return cardDirection(cardId) === 'reverse' ? 'Recall' : 'Recognize'
}

/** Suspended cards (including placeholders for never-introduced items). */
export function SuspendedScreen({ content, meaningOverrides, onOpenKanji, onOpenWord, onChanged }: ListProps) {
  const [cards, setCards] = useState<Card[]>([])
  const [query, setQuery] = useState('')
  const load = useCallback(async () => {
    const all = await db.cards.toArray()
    setCards(all.filter((c) => c.suspended))
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const q = query.trim().toLowerCase()
  const visible = cards.filter((c) => {
    if (!q) return true
    const l = itemLabel(content, cardItemId(c.id), meaningOverrides)
    return l.main.toLowerCase().includes(q) || l.sub.toLowerCase().includes(q)
  })

  return (
    <ManageShell title="Suspended items">
      <input
        className="search"
        type="search"
        placeholder="Search suspended…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search suspended items"
      />
      {visible.length === 0 ? (
        <p className="muted">Nothing suspended{q ? ' matches' : ''}.</p>
      ) : (
        <ul className="plain-list">
          {visible.map((c) => {
            const l = itemLabel(content, cardItemId(c.id), meaningOverrides)
            return (
              <li key={c.id} className="manage-row">
                <button className="manage-main" onClick={() => openItem(content, c.id, onOpenKanji, onOpenWord)}>
                  <span className="word-written">{l.main}</span> <LevelBadge level={l.level} />{' '}
                  <span className="direction-tag">{directionLabel(c.id)}</span>{' '}
                  <span className="muted">{l.sub}</span>
                </button>
                <button
                  className="secondary suspend-btn"
                  onClick={async () => {
                    await db.cards.put({ ...c, suspended: false })
                    await load()
                    onChanged()
                  }}
                >
                  Unsuspend
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </ManageShell>
  )
}

/** Leech cards (lapse count at/over the threshold), worst first. */
export function LeechScreen({ content, meaningOverrides, onOpenKanji, onOpenWord, onChanged }: ListProps) {
  const [cards, setCards] = useState<Card[]>([])
  const [confusedWith, setConfusedWith] = useState<Map<string, string>>(new Map())
  const load = useCallback(async () => {
    const all = await db.cards.toArray()
    setCards(
      all
        .filter((c) => c.leech)
        .sort((a, b) => cardLapses(b) - cardLapses(a) || a.due - b.due),
    )
    const rows = await db.confusions.toArray()
    const best = new Map<string, string>()
    const counts = new Map<string, number>()
    for (const r of rows) {
      const key = `${confusionRowDirection(r)}|${r.targetId}`
      const cur = counts.get(key) ?? 0
      if (r.count > cur) {
        counts.set(key, r.count)
        best.set(key, r.pickedId)
      }
    }
    setConfusedWith(best)
  }, [])
  useEffect(() => {
    load()
  }, [load])

  return (
    <ManageShell title="Leeches">
      {cards.length === 0 ? (
        <p className="muted">No leeches. (A card becomes a leech after the lapse threshold in Settings.)</p>
      ) : (
        <ul className="plain-list">
          {cards.map((c) => {
            const itemId = cardItemId(c.id)
            const l = itemLabel(content, itemId, meaningOverrides)
            const dir = cardDirection(c.id)
            const confused = confusedWith.get(`${dir}|${itemId}`)
            return (
              <li key={c.id} className="manage-row status-leech">
                <button className="manage-main" onClick={() => openItem(content, c.id, onOpenKanji, onOpenWord)}>
                  <span className="word-written">{l.main}</span> <LevelBadge level={l.level} />{' '}
                  <span className="direction-tag">{directionLabel(c.id)}</span>{' '}
                  <span className="muted">
                    {l.sub} · {cardLapses(c)} lapses{c.suspended ? ' · suspended' : ''}
                    {confused
                      ? ` · often confused with ${itemLabel(content, confused, meaningOverrides).main}`
                      : ''}
                  </span>
                </button>
                <button
                  className="secondary suspend-btn"
                  onClick={async () => {
                    await db.cards.put({ ...c, suspended: !c.suspended })
                    await load()
                    onChanged()
                  }}
                >
                  {c.suspended ? 'Unsuspend' : 'Suspend'}
                </button>
                <button
                  className="danger suspend-btn"
                  onClick={async () => {
                    const label = itemLabel(content, itemId, meaningOverrides)
                    const msg =
                      dir === 'reverse'
                        ? `Reset recall progress for ${label.main}? It will be recreated the next time Recognize schedules an interval of 28+ days.`
                        : `Reset progress for ${label.main}? It becomes new again and will be re-taught in a lesson.`
                    if (!confirm(msg)) return
                    await db.cards.delete(c.id)
                    await load()
                    onChanged()
                  }}
                >
                  Reset
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </ManageShell>
  )
}

/** Excluded distractor pairs (built-in hand-pass + manual), removable. */
export function PairsScreen({
  content,
  meaningOverrides,
  onChanged,
}: {
  content: Content
  meaningOverrides?: ReadonlyMap<string, string[]>
  onChanged: () => void
}) {
  const [pairs, setPairs] = useState<ExcludedPair[]>([])
  const [query, setQuery] = useState('')
  const load = useCallback(async () => {
    const all = await db.excludedPairs.toArray()
    all.sort((a, b) => (a.source === b.source ? a.id.localeCompare(b.id) : a.source === 'builtin' ? -1 : 1))
    setPairs(all)
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const q = query.trim().toLowerCase()
  const visible = pairs.filter((p) => {
    if (!q) return true
    const a = itemLabel(content, p.aId, meaningOverrides)
    const b = itemLabel(content, p.bId, meaningOverrides)
    return `${a.main} ${a.sub} ${b.main} ${b.sub}`.toLowerCase().includes(q)
  })

  return (
    <ManageShell title="Excluded pairs">
      <input
        className="search"
        type="search"
        placeholder="Search pairs…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search excluded pairs"
      />
      <p className="muted small">These items are never shown as each other's answer options.</p>
      {visible.length === 0 ? (
        <p className="muted">No excluded pairs{q ? ' match' : ''}.</p>
      ) : (
        <ul className="plain-list">
          {visible.map((p) => {
            const a = itemLabel(content, p.aId, meaningOverrides)
            const b = itemLabel(content, p.bId, meaningOverrides)
            return (
              <li key={p.id} className="manage-row">
                <span className="manage-main-text">
                  <span className="word-written">{a.main}</span>{' '}
                  <span className="muted">⨯</span> <span className="word-written">{b.main}</span>{' '}
                  <span className="muted small">
                    ({p.source === 'builtin' ? 'built-in' : 'manual'})
                  </span>
                </span>
                <button
                  className="secondary suspend-btn"
                  onClick={async () => {
                    await db.excludedPairs.delete(p.id)
                    await load()
                    onChanged()
                  }}
                >
                  Remove
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </ManageShell>
  )
}
