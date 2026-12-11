import { LevelBadge } from '../components/LevelBadge'
import { ListenButton } from '../components/ListenButton'
import type { Content } from '../content/types'
import type { Card } from '../db/db'
import { promptFontSize } from '../lib/promptSize'
import { speakJa } from '../lib/speech'
import { leechClass, statusClass, statusInfo, statusStyle } from '../lib/status'

interface KanjiProps {
  content: Content
  char: string
  cardsById?: Map<string, Card>
  onOpenWord: (id: string) => void
  onOpenKanji: (char: string) => void
}

export function KanjiDetail({ content, char, cardsById, onOpenWord }: KanjiProps) {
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
      <p className="center">
        <ListenButton text={k.char} onSpeak={speakJa} />
      </p>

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

interface WordProps {
  content: Content
  wordId: string
  cardsById?: Map<string, Card>
  onOpenKanji: (char: string) => void
}

export function WordDetail({ content, wordId, cardsById, onOpenKanji }: WordProps) {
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
      <p className="center">
        <ListenButton text={w.written} onSpeak={speakJa} />
      </p>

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
