import { useState } from 'react'
import { LevelBadge } from '../components/LevelBadge'
import { ListenButton } from '../components/ListenButton'
import type { Content } from '../content/types'
import type { Card } from '../db/db'
import { promptFontSize } from '../lib/promptSize'
import { speakJa } from '../lib/speech'
import { leechClass, statusClass, statusInfo, statusStyle } from '../lib/status'

interface DetailCommon {
  content: Content
  cardsById?: Map<string, Card>
  suspended?: boolean
  onToggleSuspend?: () => void
  excludedPairKeys?: ReadonlySet<string>
  onExcludePair?: (aId: string, bId: string) => void
}

function ActionRow({
  speakText,
  suspended,
  onToggleSuspend,
  onExcludePair,
}: {
  speakText: string
  suspended?: boolean
  onToggleSuspend?: () => void
  onExcludePair?: () => void
}) {
  return (
    <p className="center">
      <ListenButton text={speakText} onSpeak={speakJa} />
      {onToggleSuspend && (
        <button className="suspend-btn secondary" onClick={onToggleSuspend} style={{ marginLeft: 8 }}>
          {suspended ? 'Unsuspend' : 'Suspend'}
        </button>
      )}
      {onExcludePair && (
        <button className="suspend-btn secondary" onClick={onExcludePair} style={{ marginLeft: 8 }}>
          Exclude pair…
        </button>
      )}
    </p>
  )
}

function PairPicker({
  content,
  currentId,
  currentType,
  excludedPairKeys,
  onPick,
  onClose,
}: {
  content: Content
  currentId: string
  currentType: 'kanji' | 'word'
  excludedPairKeys: ReadonlySet<string>
  onPick: (otherId: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const matches = (label: string, sub: string) =>
    !q || label.toLowerCase().includes(q) || sub.toLowerCase().includes(q)
  const candidates: { id: string; label: string; sub: string }[] = (
    currentType === 'kanji'
      ? content.kanji.map((k) => ({ id: k.id, label: k.char, sub: k.meanings.join(' ') }))
      : content.words.map((w) => ({ id: w.id, label: w.written, sub: `${w.reading} ${w.meanings.join(' ')}` }))
  ).filter(
    (c) =>
      c.id !== currentId &&
      !excludedPairKeys.has([currentId, c.id].sort().join('|')) &&
      matches(c.label, c.sub),
  )

  return (
    <section className="card">
      <h2>Never show together with…</h2>
      <input
        className="search"
        type="search"
        placeholder="Search items of the same type…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search items to exclude as a pair"
      />
      <ul className="plain-list">
        {candidates.slice(0, 25).map((c) => (
          <li key={c.id}>
            <button className="link-row" onClick={() => onPick(c.id)}>
              <span className="word-written">{c.label}</span>{' '}
              <span className="muted">{c.sub}</span>
            </button>
          </li>
        ))}
        {candidates.length === 0 && <li className="muted">No matches.</li>}
      </ul>
      <button className="secondary" onClick={onClose}>
        Cancel
      </button>
    </section>
  )
}

interface KanjiProps extends DetailCommon {
  char: string
  onOpenWord: (id: string) => void
  onOpenKanji: (char: string) => void
}

export function KanjiDetail({ content, char, cardsById, suspended, onToggleSuspend, excludedPairKeys, onExcludePair, onOpenWord }: KanjiProps) {
  const [showPicker, setShowPicker] = useState(false)
  const k = content.kanjiByChar.get(char)
  if (!k) return <p className="muted">Kanji not found.</p>
  const words = k.wordIds
    .map((id) => content.wordById.get(id))
    .filter((w) => w !== undefined)

  return (
    <div className="detail-screen">
      <div className="detail-kanji" style={{ fontSize: promptFontSize(k.char, 150, 24) }}>
        {k.char}
      </div>
      <p className="center muted">
        {k.level.toUpperCase()} · {k.strokeCount != null ? `${k.strokeCount} strokes` : ''}
        {k.frequency != null ? ` · frequency ${k.frequency}` : ''}
      </p>
      <ActionRow
        speakText={k.char}
        suspended={suspended}
        onToggleSuspend={onToggleSuspend}
        onExcludePair={onExcludePair ? () => setShowPicker((v) => !v) : undefined}
      />
      {showPicker && onExcludePair && (
        <PairPicker
          content={content}
          currentId={k.id}
          currentType="kanji"
          excludedPairKeys={excludedPairKeys ?? new Set()}
          onPick={(other) => {
            onExcludePair(k.id, other)
            setShowPicker(false)
          }}
          onClose={() => setShowPicker(false)}
        />
      )}

      <section className="card">
        <h2>Meanings</h2>
        <p>{k.meanings.join(' · ') || '—'}</p>
        {k.onyomi.length > 0 && (
          <p>
            <span className="label">On'yomi:</span> {k.onyomi.join('、')}
          </p>
        )}
        {k.kunyomi.length > 0 && (
          <p>
            <span className="label">Kun'yomi:</span> {k.kunyomi.join('、')}
          </p>
        )}
      </section>

      <section className="card">
        <h2>Words ({words.length})</h2>
        <ul className="plain-list">
          {words.map((w) => (
            <li key={w.id}>
              <button
                className={`link-row ${statusClass(statusInfo(cardsById?.get(w.id)))} ${leechClass(cardsById?.get(w.id))}`}
                style={statusStyle(statusInfo(cardsById?.get(w.id)))}
                onClick={() => onOpenWord(w.id)}
              >
                <span className="word-written">{w.written}</span>{' '}
                <LevelBadge level={w.level} /> <span className="muted">{w.reading}</span> —{' '}
                {w.meanings[0] ?? ''}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

interface WordProps extends DetailCommon {
  wordId: string
  onOpenKanji: (char: string) => void
}

export function WordDetail({ content, wordId, cardsById, suspended, onToggleSuspend, excludedPairKeys, onExcludePair, onOpenKanji }: WordProps) {
  const [showPicker, setShowPicker] = useState(false)
  const w = content.wordById.get(wordId)
  if (!w) return <p className="muted">Word not found.</p>

  return (
    <div className="detail-screen">
      <div className="detail-word" style={{ fontSize: promptFontSize(w.written, 150, 24) }}>
        {w.written}
      </div>
      <p className="center word-reading-big">{w.reading}</p>
      <p className="center muted">
        {w.level.toUpperCase()}
        {w.pos.length > 0 ? ` · ${w.pos.join(', ')}` : ''}
      </p>
      <ActionRow
        speakText={w.written}
        suspended={suspended}
        onToggleSuspend={onToggleSuspend}
        onExcludePair={onExcludePair ? () => setShowPicker((v) => !v) : undefined}
      />
      {showPicker && onExcludePair && (
        <PairPicker
          content={content}
          currentId={w.id}
          currentType="word"
          excludedPairKeys={excludedPairKeys ?? new Set()}
          onPick={(other) => {
            onExcludePair(w.id, other)
            setShowPicker(false)
          }}
          onClose={() => setShowPicker(false)}
        />
      )}

      <section className="card">
        <h2>Meanings</h2>
        <p>{w.meanings.join(' · ') || '—'}</p>
      </section>

      {w.kanjiIds.length > 0 && (
        <section className="card">
          <h2>Kanji</h2>
          <div className="chip-row">
            {w.kanjiIds.map((kid) => {
              const k = content.kanjiById.get(kid)
              if (!k) return null
              return (
                <button
                  key={kid}
                  className={`chip ${statusClass(statusInfo(cardsById?.get(k.id)))} ${leechClass(cardsById?.get(k.id))}`}
                  style={statusStyle(statusInfo(cardsById?.get(k.id)))}
                  onClick={() => onOpenKanji(k.char)}
                >
                  {k.char}
                  <LevelBadge level={k.level} />
                </button>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
