import { useMemo, useState } from 'react'
import {
  currentLevel,
  groupByLevel,
  kanjiInLevel,
  searchKanji,
  searchWords,
  wordsInLevel,
} from '../content/browseLogic'
import { LevelBadge } from '../components/LevelBadge'
import type { Content, Level, WordEntry } from '../content/types'
import { LEVELS } from '../content/types'
import type { Card } from '../db/db'
import { leechClass, statusClass, statusInfo, statusStyle } from '../lib/status'
import { reverseCardId } from '../lib/cards'

interface Props {
  content: Content
  introducedIds: ReadonlySet<string>
  suspendedIds?: ReadonlySet<string>
  cardsById?: Map<string, Card>
  meaningOverrides?: ReadonlyMap<string, string[]>
  onOpenKanji: (char: string) => void
  onOpenWord: (id: string) => void
}

export function BrowseScreen({ content, introducedIds, suspendedIds = new Set(), cardsById, meaningOverrides, onOpenKanji, onOpenWord }: Props) {
  const current = currentLevel(content.sequence, introducedIds, suspendedIds)
  const [selectedLevel, setSelectedLevel] = useState<Level | null>(null)
  const [tab, setTab] = useState<'kanji' | 'words'>('kanji')
  const [query, setQuery] = useState('')

  const level = selectedLevel ?? current
  const searching = query.trim().length > 0

  const kanjiResults = useMemo(
    () => (searching ? groupByLevel(searchKanji(content.kanji, query, meaningOverrides)) : []),
    [content, query, searching, meaningOverrides],
  )
  const wordResults = useMemo(
    () => (searching ? groupByLevel(searchWords(content.words, query, meaningOverrides)) : []),
    [content, query, searching, meaningOverrides],
  )
  const levelKanji = useMemo(
    () => kanjiInLevel(content.kanji, level),
    [content, level],
  )
  const levelWords = useMemo(
    () => wordsInLevel(content.words, content.sequence, level),
    [content, level],
  )

  return (
    <div className="browse-screen">
      <h1 className="screen-title">Browse</h1>

      <div className="segmented" role="tablist" aria-label="JLPT level">
        {LEVELS.map((lv) => (
          <button
            key={lv}
            className={`seg lvl-${lv}${lv === level && !searching ? ' lvl-active' : ''}`}
            onClick={() => setSelectedLevel(lv)}
            data-testid={`level-${lv}`}
          >
            {lv.toUpperCase()}
            {lv === current ? ' ●' : ''}
          </button>
        ))}
      </div>
      <p className="muted small">● marks your current level</p>

      <input
        className="search"
        type="search"
        placeholder="Search kanji, kana, or English…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        data-testid="browse-search"
        aria-label="Search all levels"
      />

      <div className="segmented" role="tablist" aria-label="Item type">
        <button className={tab === 'kanji' ? 'seg active' : 'seg'} onClick={() => setTab('kanji')}>
          Kanji
        </button>
        <button className={tab === 'words' ? 'seg active' : 'seg'} onClick={() => setTab('words')}>
          Words
        </button>
      </div>

      <div className="browse-scroll">
      {searching ? (
        tab === 'kanji' ? (
          kanjiResults.length === 0 ? (
            <p className="muted">No kanji matches “{query}”.</p>
          ) : (
            kanjiResults.map((g) => (
              <section key={g.level}>
                <h2 className="group-title">{g.level.toUpperCase()}</h2>
                <div className="kanji-grid">
                  {g.items.map((k) => (
                    <button
                      key={k.id}
                      className={`kanji-cell ${statusClass(statusInfo(cardsById?.get(k.id)))} ${leechClass(cardsById?.get(k.id))}`}
                      style={statusStyle(statusInfo(cardsById?.get(k.id)))}
                      onClick={() => onOpenKanji(k.char)}
                    >
                      {k.char}
                      {cardsById?.get(reverseCardId(k.id)) && (
                        <span
                          className={`reverse-mark${cardsById.get(reverseCardId(k.id))!.suspended ? ' suspended' : ''}`}
                          data-testid="reverse-marker"
                          title={
                            cardsById.get(reverseCardId(k.id))!.suspended
                              ? 'Recall card suspended'
                              : 'Recall card active'
                          }
                        >
                          ⇄
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            ))
          )
        ) : wordResults.length === 0 ? (
          <p className="muted">No words match “{query}”.</p>
        ) : (
          wordResults.map((g) => (
            <section key={g.level}>
              <h2 className="group-title">{g.level.toUpperCase()}</h2>
              <WordList
                words={g.items}
                cardsById={cardsById}
                meaningOverrides={meaningOverrides}
                onOpenWord={onOpenWord}
              />
            </section>
          ))
        )
      ) : tab === 'kanji' ? (
        <div className="kanji-grid" data-testid="kanji-grid">
          {levelKanji.map((k) => (
            <button
              key={k.id}
              className={`kanji-cell ${statusClass(statusInfo(cardsById?.get(k.id)))} ${leechClass(cardsById?.get(k.id))}`}
              style={statusStyle(statusInfo(cardsById?.get(k.id)))}
              onClick={() => onOpenKanji(k.char)}
            >
              {k.char}
              {cardsById?.get(reverseCardId(k.id)) && (
                <span
                  className={`reverse-mark${cardsById.get(reverseCardId(k.id))!.suspended ? ' suspended' : ''}`}
                  data-testid="reverse-marker"
                  title={
                    cardsById.get(reverseCardId(k.id))!.suspended
                      ? 'Recall card suspended'
                      : 'Recall card active'
                  }
                >
                  ⇄
                </span>
              )}
            </button>
          ))}
        </div>
      ) : (
        <WordList
          words={levelWords}
          cardsById={cardsById}
          meaningOverrides={meaningOverrides}
          onOpenWord={onOpenWord}
        />
      )}
      </div>
    </div>
  )
}

function WordList({
  words,
  cardsById,
  meaningOverrides,
  onOpenWord,
}: {
  words: WordEntry[]
  cardsById?: Map<string, Card>
  meaningOverrides?: ReadonlyMap<string, string[]>
  onOpenWord: (id: string) => void
}) {
  return (
    <ul className="word-list">
      {words.map((w) => (
        <li key={w.id}>
          <button
            className={`word-row ${statusClass(statusInfo(cardsById?.get(w.id)))} ${leechClass(cardsById?.get(w.id))}`}
            style={statusStyle(statusInfo(cardsById?.get(w.id)))}
            onClick={() => onOpenWord(w.id)}
          >
            <span className="word-main">
              <span className="word-written">
                {w.written} <LevelBadge level={w.level} />
                {cardsById?.get(reverseCardId(w.id)) && (
                  <span
                    className={`reverse-mark${cardsById.get(reverseCardId(w.id))!.suspended ? ' suspended' : ''}`}
                    data-testid="reverse-marker"
                    title={
                      cardsById.get(reverseCardId(w.id))!.suspended
                        ? 'Recall card suspended'
                        : 'Recall card active'
                    }
                  >
                    ⇄
                  </span>
                )}
              </span>
              <span className="word-reading">{w.reading}</span>
            </span>
            <span className="word-meaning">
              {meaningOverrides?.get(w.id)?.[0] ?? w.meanings[0] ?? ''}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
