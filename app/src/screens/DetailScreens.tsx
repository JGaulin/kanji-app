import { useState } from 'react'
import { LevelBadge } from '../components/LevelBadge'
import { ListenButton } from '../components/ListenButton'
import type { Content } from '../content/types'
import type { Card } from '../db/db'
import { speechTextForItem } from '../lib/itemSpeech'
import {
  confusionTint,
  distractorScoreBonus,
  formatWeight,
  visibleConfusions,
  type ConfusionDetail,
} from '../lib/confusions'
import { promptFontSize } from '../lib/promptSize'

import { leechClass, statusClass, statusInfo, statusStyle } from '../lib/status'
import { reverseCardId } from '../lib/cards'

interface DetailCommon {
  content: Content
  cardsById?: Map<string, Card>
  onToggleCardSuspend?: (cardId: string) => void
  excludedPairKeys?: ReadonlySet<string>
  onExcludePair?: (aId: string, bId: string) => void
  meaningOverrides?: ReadonlyMap<string, string[]>
  onSaveDefinitions?: (id: string, meanings: string[]) => void
  onResetDefinitions?: (id: string) => void
  onResetCard?: (cardId: string, label: string) => void
  confusionDetailsForward?: readonly ConfusionDetail[]
  confusionDetailsReverse?: readonly ConfusionDetail[]
}

function itemLabel(
  content: Content,
  id: string,
  overrides?: ReadonlyMap<string, string[]>,
): { main: string; sub: string; level: string } {
  const k = content.kanjiById.get(id)
  if (k) {
    const meanings = overrides?.get(id) ?? k.meanings
    return { main: k.char, sub: meanings.slice(0, 2).join(' · '), level: k.level.toUpperCase() }
  }
  const w = content.wordById.get(id)
  if (w) {
    const meanings = overrides?.get(id) ?? w.meanings
    return {
      main: w.written,
      sub: `${w.reading} ${meanings.slice(0, 2).join(' · ')}`,
      level: w.level.toUpperCase(),
    }
  }
  return { main: id, sub: '', level: '' }
}

function cardStatusText(card: Card | undefined, isReverse: boolean): string {
  if (!card) {
    return isReverse
      ? 'Not created yet — appears after a Good forward review schedules ≥28 days'
      : 'Not learned yet'
  }
  if (card.fsrs == null && card.learnedAt <= 0) {
    return card.suspended ? 'Suspended · not introduced' : 'Not learned yet'
  }
  if (card.suspended) return card.leech ? 'Suspended · leech' : 'Suspended'
  const fsrs = card.fsrs as { stability?: number } | null
  if (!fsrs) return card.leech ? 'Leech · new, due now' : 'New · due now'
  const stability = fsrs.stability ?? 0
  const base =
    stability > 7
      ? `Known · stability ${Math.round(stability * 10) / 10}d`
      : `Learning · stability ${Math.round(stability * 10) / 10}d`
  return card.leech ? `${base} · leech` : base
}

function CardsSection({
  itemId,
  label,
  cardsById,
  onToggleCardSuspend,
  onResetCard,
}: {
  itemId: string
  label: string
  cardsById?: Map<string, Card>
  onToggleCardSuspend?: (cardId: string) => void
  onResetCard?: (cardId: string, label: string) => void
}) {
  const reverseId = reverseCardId(itemId)
  const row = (isReverse: boolean) => {
    const cardId = isReverse ? reverseId : itemId
    const card = cardsById?.get(cardId)
    const title = isReverse ? 'Recall (meaning → Japanese)' : 'Recognize (Japanese → meaning)'
    return (
      <div
        key={cardId}
        className="card-direction-row"
        data-testid={isReverse ? 'reverse-card-row' : 'forward-card-row'}
      >
        <div className="card-direction-info">
          <b>{title}</b>
          <div className="muted small">{cardStatusText(card, isReverse)}</div>
        </div>
        {card && (
          <div className="card-direction-actions">
            {onToggleCardSuspend && (
              <button className="secondary" onClick={() => onToggleCardSuspend(cardId)}>
                {card.suspended ? 'Unsuspend' : 'Suspend'}
              </button>
            )}
            {onResetCard && (
              <button
                className="danger"
                onClick={() => onResetCard(cardId, label)}
              >
                Reset progress
              </button>
            )}
          </div>
        )}
      </div>
    )
  }
  return (
    <section className="card" data-testid="cards-card">
      <h2>Cards</h2>
      {row(false)}
      {row(true)}
      <p className="muted small">
        Two-way cards: Recall is created as its own card once a Good answer on Recognize schedules
        an interval of 28+ days. Suspend and reset act on each card separately.
      </p>
    </section>
  )
}

function ConfusionCard({
  content,
  itemId,
  forwardDetails,
  reverseDetails,
  meaningOverrides,
  excludedPairKeys,
  onExcludePair,
  onOpenItem,
}: {
  content: Content
  itemId: string
  forwardDetails?: readonly ConfusionDetail[]
  reverseDetails?: readonly ConfusionDetail[]
  meaningOverrides?: ReadonlyMap<string, string[]>
  excludedPairKeys?: ReadonlySet<string>
  onExcludePair?: (aId: string, bId: string) => void
  onOpenItem: (id: string) => void
}) {
  const forward = visibleConfusions(forwardDetails)
  const reverse = visibleConfusions(reverseDetails)
  if (forward.length === 0 && reverse.length === 0) return null
  const renderList = (direction: 'forward' | 'reverse', details: ConfusionDetail[]) => (
    <div data-testid={`confusions-${direction}`} data-direction={direction}>
      <h3 className="confusion-direction-head">
        {direction === 'forward' ? 'Picking the meaning' : 'Recalling the kanji/word'}
      </h3>
      {details.length === 0 ? (
        <p className="muted small">No confusions in this direction yet.</p>
      ) : (
        <ul className="plain-list">
          {details.map((d) => {
            const label = itemLabel(content, d.otherId, meaningOverrides)
            const excluded = excludedPairKeys?.has([itemId, d.otherId].sort().join('|')) ?? false
            const halvings = Math.min(d.streak, 5)
            const tracked = d.shown != null && d.shown >= d.count
            return (
              <li
                key={d.otherId}
                className="confusion-row"
                data-direction={direction}
                data-weight={formatWeight(d.weight)}
                style={{ backgroundColor: confusionTint(d.weight) }}
              >
                <button className="link-row" onClick={() => onOpenItem(d.otherId)}>
                  <span className="word-written">{label.main}</span>{' '}
                  <span className="muted">{label.sub}</span>
                </button>
                <p className="muted small">
                  {tracked ? `Mixed up ${d.count}/${d.shown} times` : `Mixed up ${d.count}×`} · weight{' '}
                  {formatWeight(d.weight)} · adds +
                  {formatWeight(distractorScoreBonus(d.weight))} wrong-option score
                  {halvings > 0
                    ? ` · halved ${halvings}× (${d.streak} Good in a row, max 5)`
                    : ''}
                </p>
                {excluded ? (
                  <span className="muted small">Excluded from each other's options ✓</span>
                ) : onExcludePair ? (
                  <button
                    className="secondary suspend-btn"
                    onClick={() => onExcludePair(itemId, d.otherId)}
                  >
                    Exclude pair
                  </button>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
  return (
    <section className="card" data-testid="confusions-card">
      <h2>Confusions</h2>
      {renderList('forward', forward)}
      {renderList('reverse', reverse)}
      <p className="muted small">
        Weight adds to the score used to pick wrong options (capped at +3), so higher weight makes
        it more likely to appear as a distractor, and the red tint grows with it. Each first-try
        Good answer on the shown item halves the pair's weight (max 5×). Pairs with weight under
        0.5 are hidden. Excluded pairs never appear together. Ratios count every answered quiz
        where the option appeared (older rows without appearance history show the raw count).
        Forward (picking meaning) and reverse (recalling Japanese) histories are tracked
        separately.
      </p>
    </section>
  )
}

function EditableMeanings({
  itemId,
  meanings,
  edited,
  onSave,
  onReset,
}: {
  itemId: string
  meanings: string[]
  edited: boolean
  onSave?: (id: string, meanings: string[]) => void
  onReset?: (id: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const lines = draft.split('\n').map((s) => s.trim()).filter(Boolean)
  return (
    <section className="card">
      <div className="meanings-head">
        <h2>Meanings</h2>
        {onSave && !editing && (
          <span>
            <button
              className="secondary suspend-btn"
              onClick={() => {
                setDraft(meanings.join('\n'))
                setEditing(true)
              }}
            >
              Edit definitions
            </button>
            {edited && onReset && (
              <button className="secondary suspend-btn" style={{ marginLeft: 8 }} onClick={() => onReset(itemId)}>
                Reset to dictionary
              </button>
            )}
          </span>
        )}
      </div>
      {editing ? (
        <>
          <textarea
            className="def-editor"
            rows={4}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Definitions, one per line"
            data-testid="definition-editor"
          />
          <p className="muted small">One meaning per line. Your wording wins everywhere (details, lessons, reviews).</p>
          <button
            disabled={lines.length === 0}
            onClick={() => {
              onSave?.(itemId, lines)
              setEditing(false)
            }}
          >
            Save definitions
          </button>
          <button className="secondary" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </>
      ) : (
        <p>{meanings.join(' · ') || '—'}</p>
      )}
    </section>
  )
}

function ActionRow({
  speakText,
  onExcludePair,
}: {
  speakText: string
  onExcludePair?: () => void
}) {
  return (
    <p className="center">
      <ListenButton text={speakText} />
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

export function KanjiDetail({ content, char, cardsById, onToggleCardSuspend, excludedPairKeys, onExcludePair, meaningOverrides, onSaveDefinitions, onResetDefinitions, onResetCard, onOpenWord, onOpenKanji, confusionDetailsForward, confusionDetailsReverse }: KanjiProps) {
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
        speakText={speechTextForItem(content, { type: 'kanji', id: k.id })}
        onExcludePair={onExcludePair ? () => setShowPicker((v) => !v) : undefined}
      />
      <CardsSection
        itemId={k.id}
        label={k.char}
        cardsById={cardsById}
        onToggleCardSuspend={onToggleCardSuspend}
        onResetCard={onResetCard}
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

      <ConfusionCard
        content={content}
        itemId={k.id}
        forwardDetails={confusionDetailsForward}
        reverseDetails={confusionDetailsReverse}
        meaningOverrides={meaningOverrides}
        excludedPairKeys={excludedPairKeys}
        onExcludePair={onExcludePair}
        onOpenItem={(id) =>
          id.startsWith('kanji:') ? onOpenKanji(id.slice('kanji:'.length)) : onOpenWord(id)
        }
      />

      <EditableMeanings
        itemId={k.id}
        meanings={meaningOverrides?.get(k.id) ?? k.meanings}
        edited={meaningOverrides?.has(k.id) ?? false}
        onSave={onSaveDefinitions}
        onReset={onResetDefinitions}
      />
      {(k.onyomi.length > 0 || k.kunyomi.length > 0) && (
        <section className="card">
          <h2>Readings</h2>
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
      )}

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
                {meaningOverrides?.get(w.id)?.[0] ?? w.meanings[0] ?? ''}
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
  onOpenWord: (id: string) => void
}

export function WordDetail({ content, wordId, cardsById, onToggleCardSuspend, excludedPairKeys, onExcludePair, meaningOverrides, onSaveDefinitions, onResetDefinitions, onResetCard, onOpenKanji, onOpenWord, confusionDetailsForward, confusionDetailsReverse }: WordProps) {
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
        speakText={speechTextForItem(content, { type: 'word', id: w.id })}
        onExcludePair={onExcludePair ? () => setShowPicker((v) => !v) : undefined}
      />
      <CardsSection
        itemId={w.id}
        label={w.written}
        cardsById={cardsById}
        onToggleCardSuspend={onToggleCardSuspend}
        onResetCard={onResetCard}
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

      <ConfusionCard
        content={content}
        itemId={w.id}
        forwardDetails={confusionDetailsForward}
        reverseDetails={confusionDetailsReverse}
        meaningOverrides={meaningOverrides}
        excludedPairKeys={excludedPairKeys}
        onExcludePair={onExcludePair}
        onOpenItem={(id) =>
          id.startsWith('kanji:') ? onOpenKanji(id.slice('kanji:'.length)) : onOpenWord(id)
        }
      />

      <EditableMeanings
        itemId={w.id}
        meanings={meaningOverrides?.get(w.id) ?? w.meanings}
        edited={meaningOverrides?.has(w.id) ?? false}
        onSave={onSaveDefinitions}
        onReset={onResetDefinitions}
      />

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
