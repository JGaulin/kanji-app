import { useEffect, useMemo, useRef, useState } from 'react'
import { BigPrompt } from '../components/ItemPrompt'
import { ListenButton } from '../components/ListenButton'
import type { Content, SequenceItem } from '../content/types'
import type { CardDirection } from '../db/db'
import type { AppSettings } from '../settings/settings'
import { speechTextForItem } from '../lib/itemSpeech'
import { speakJa } from '../lib/speech'

import { QuizRunner } from './QuizRunner'

export interface LessonResult {
  /** Card id (forward card id equals the item id; reverse cards add #reverse). */
  id: string
  /** Content item id behind the card (defaults to id for forward items). */
  itemId?: string
  direction?: CardDirection
  good: boolean
  wrongPicks: string[]
  /** Every option shown on this question (used for option-appearance tracking). */
  shownIds: string[]
}

interface Props {
  content: Content
  items: SequenceItem[]
  preferredIds: ReadonlySet<string>
  confusions: ReadonlyMap<string, number>
  confusablePairs?: ReadonlySet<string>
  meaningOverrides?: ReadonlyMap<string, string[]>
  settings: AppSettings
  onComplete: (results: LessonResult[]) => void
  onSuspendItem?: (item: SequenceItem) => void
}

function speakText(content: Content, item: SequenceItem): string {
  return speechTextForItem(content, item)
}

function ItemDetails({
  content,
  item,
  meaningOverrides,
}: {
  content: Content
  item: SequenceItem
  meaningOverrides?: ReadonlyMap<string, string[]>
}) {
  if (item.type === 'word') {
    const w = content.wordById.get(item.id)
    if (!w) return null
    return (
      <>
        <p className="center word-reading-big">{w.reading}</p>
        <p className="center">{(meaningOverrides?.get(item.id) ?? w.meanings).join(' · ')}</p>
        {w.pos.length > 0 && <p className="center muted">{w.pos.join(', ')}</p>}
      </>
    )
  }
  const k = content.kanjiById.get(item.id)
  if (!k) return null
  return (
    <>
      {k.onyomi.length > 0 && (
        <p className="center">
          <span className="label">On'yomi:</span> {k.onyomi.join('、')}
        </p>
      )}
      {k.kunyomi.length > 0 && (
        <p className="center">
          <span className="label">Kun'yomi:</span> {k.kunyomi.join('、')}
        </p>
      )}
      <p className="center">{(meaningOverrides?.get(item.id) ?? k.meanings).join(' · ')}</p>
    </>
  )
}

export function LessonScreen({ content, items, preferredIds, confusions, confusablePairs, meaningOverrides, settings, onComplete, onSuspendItem }: Props) {
  const [teachIdx, setTeachIdx] = useState(0)
  const [phase, setPhase] = useState<'teach' | 'quiz' | 'done'>('teach')
  const quizOrder = useMemo(() => {
    const a = [...items]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }, [items])
  const [quizIdx, setQuizIdx] = useState(0)
  const resultsRef = useRef<Map<string, LessonResult>>(new Map())

  const teachItem = items[teachIdx]
  const quizItem = quizOrder[quizIdx]

  useEffect(() => {
    if (phase === 'teach' && settings.audioAutoplay && teachItem) {
      speakJa(speakText(content, teachItem))
    }
  }, [content, phase, teachItem, settings.audioAutoplay])

  if (items.length === 0) {
    return <p className="muted">No new items — this level is complete.</p>
  }

  if (phase === 'teach' && teachItem) {
    const last = teachIdx === items.length - 1
    return (
      <div data-testid="lesson-teach" className="lesson-screen">
        <p className="muted center">
          {teachIdx + 1} / {items.length}
        </p>
        <div className="prompt-stage">
          <BigPrompt content={content} item={teachItem} furigana={settings.furigana} stage />
        </div>
        <p className="center">
          <ListenButton text={speakText(content, teachItem)} />
        </p>
        <div className="teach-details">
          <ItemDetails content={content} item={teachItem} meaningOverrides={meaningOverrides} />
        </div>
        <button
          className="big-button"
          onClick={() => (last ? setPhase('quiz') : setTeachIdx(teachIdx + 1))}
        >
          {last ? 'Start Quiz' : 'Next'}
        </button>
      </div>
    )
  }

  if (phase === 'quiz' && quizItem) {
    const last = quizIdx === quizOrder.length - 1
    const advance = () => {
      if (last) setPhase('done')
      else setQuizIdx(quizIdx + 1)
    }
    return (
      <QuizRunner
        key={`${quizItem.id}:${quizIdx}`}
        content={content}
        item={quizItem}
        preferredIds={preferredIds}
        confusions={confusions}
        confusablePairs={confusablePairs}
        meaningOverrides={meaningOverrides}
        settings={settings}
        progressLabel={`${quizIdx + 1} / ${quizOrder.length}`}
        nextLabel={last ? 'Finish' : 'Next'}
        onAnswer={(r) => resultsRef.current.set(r.id, r)}
        onAdvance={advance}
        onSuspend={
          onSuspendItem
            ? () => {
                resultsRef.current.delete(quizItem.id)
                onSuspendItem(quizItem)
                advance()
              }
            : undefined
        }
      />
    )
  }

  const results = items
    .map((it) => resultsRef.current.get(it.id))
    .filter((r): r is LessonResult => r !== undefined)
  const againCount = results.filter((r) => !r.good).length
  return (
    <div data-testid="lesson-done" className="lesson-screen">
      <h1 className="screen-title center">Lesson complete</h1>
      <p className="center muted">
        {results.length} items · {results.length - againCount} Good · {againCount} Again
      </p>
      <button className="big-button" onClick={() => onComplete(results)}>
        Done
      </button>
    </div>
  )
}
