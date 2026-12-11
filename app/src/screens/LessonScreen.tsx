import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ListenButton } from '../components/ListenButton'
import { FuriganaText } from '../content/furigana'
import type { Content, SequenceItem } from '../content/types'
import { buildQuestion, primaryMeaning } from '../lessons/lessonSession'
import type { AppSettings } from '../settings/settings'
import { promptFontSize } from '../lib/promptSize'
import { speakJa } from '../lib/speech'

export interface LessonResult {
  id: string
  good: boolean
  wrongPicks: string[]
}

interface Props {
  content: Content
  items: SequenceItem[]
  preferredIds: ReadonlySet<string>
  confusions: ReadonlyMap<string, number>
  settings: AppSettings
  onComplete: (results: LessonResult[]) => void
}

/** Pause after a correct answer before auto-advancing (when the setting is on). */
export const AUTO_ADVANCE_MS = 750

function speakText(content: Content, item: SequenceItem): string {
  if (item.type === 'word') return content.wordById.get(item.id)?.written ?? ''
  return content.kanjiById.get(item.id)?.char ?? ''
}

function BigPrompt({
  content,
  item,
  furigana,
  heightVh = 18,
  stage = false,
}: {
  content: Content
  item: SequenceItem
  furigana: boolean
  /** Height budget for the prompt font-size cap (vh of viewport height). */
  heightVh?: number
  /** Inside a .prompt-stage container: font-size comes from CSS container units. */
  stage?: boolean
}) {
  if (item.type === 'word') {
    const w = content.wordById.get(item.id)
    if (!w) return null
    const hasKanji = /[一-鿿]/.test(w.written)
    // Furigana ruby adds height above the glyphs, so its font budget is smaller.
    const vh = furigana && hasKanji ? Math.round(heightVh * 0.78 * 10) / 10 : heightVh
    const widthVar = { '--pw': `${(56 / Math.max(1, [...w.written].length)).toFixed(2)}vw` } as CSSProperties
    return (
      <div
        className={`detail-word${stage ? ' prompt-text' : ''}${stage && furigana && hasKanji ? ' prompt-ruby' : ''}`}
        style={stage ? widthVar : { fontSize: promptFontSize(w.written, 120, vh) }}
      >
        <FuriganaText written={w.written} reading={w.reading} enabled={furigana} />
      </div>
    )
  }
  const ch = content.kanjiById.get(item.id)?.char ?? ''
  const widthVar = { '--pw': '56.00vw' } as CSSProperties
  return (
    <div
      className={`detail-kanji${stage ? ' prompt-text' : ''}`}
      style={stage ? widthVar : { fontSize: promptFontSize(ch, 120, heightVh) }}
    >
      {ch}
    </div>
  )
}

function ItemDetails({ content, item }: { content: Content; item: SequenceItem }) {
  if (item.type === 'word') {
    const w = content.wordById.get(item.id)
    if (!w) return null
    return (
      <>
        <p className="center word-reading-big">{w.reading}</p>
        <p className="center">{w.meanings.join(' · ')}</p>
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
      <p className="center">{k.meanings.join(' · ')}</p>
    </>
  )
}

export function LessonScreen({ content, items, preferredIds, confusions, settings, onComplete }: Props) {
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
  const [wrongIds, setWrongIds] = useState<string[]>([])
  const [revealed, setRevealed] = useState(false)
  const resultsRef = useRef<Map<string, LessonResult>>(new Map())

  const teachItem = items[teachIdx]
  const quizItem = quizOrder[quizIdx]
  const question = useMemo(
    () =>
      phase === 'quiz' && quizItem
        ? buildQuestion(content, quizItem, { preferredIds, confusions })
        : null,
    [content, phase, quizItem, preferredIds, confusions],
  )

  useEffect(() => {
    if (phase === 'teach' && settings.audioAutoplay && teachItem) {
      speakJa(speakText(content, teachItem))
    }
  }, [content, phase, teachItem, settings.audioAutoplay])

  useEffect(() => {
    if (phase === 'quiz' && settings.audioAutoplay && quizItem) {
      speakJa(speakText(content, quizItem))
    }
  }, [content, phase, quizItem, settings.audioAutoplay])

  function advanceQuiz() {
    if (quizIdx + 1 < quizOrder.length) {
      setQuizIdx(quizIdx + 1)
      setWrongIds([])
      setRevealed(false)
    } else {
      setPhase('done')
    }
  }

  // Auto-advance shortly after a correct answer when the setting is on.
  useEffect(() => {
    if (!revealed || !settings.autoAdvance) return
    const t = setTimeout(advanceQuiz, AUTO_ADVANCE_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed, settings.autoAdvance, quizIdx])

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
          <ListenButton text={speakText(content, teachItem)} onSpeak={speakJa} />
        </p>
        <div className="teach-details">
          <ItemDetails content={content} item={teachItem} />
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

  if (phase === 'quiz' && quizItem && question) {
    return (
      <div data-testid="lesson-quiz" className="lesson-screen">
        <p className="muted center">
          {quizIdx + 1} / {quizOrder.length}
        </p>
        <div className="prompt-stage">
          <BigPrompt content={content} item={quizItem} furigana={settings.furigana} stage />
        </div>
        <p className="center">
          <ListenButton text={speakText(content, quizItem)} onSpeak={speakJa} />
        </p>
        <p className="center muted">Pick the meaning</p>
        <div className="quiz-options">
          {question.optionIds.map((oid) => {
            const isWrong = wrongIds.includes(oid)
            const isCorrect = oid === quizItem.id
            return (
              <button
                key={oid}
                className={`quiz-option${isWrong ? ' wrong' : ''}${revealed && isCorrect ? ' right' : ''}`}
                disabled={isWrong || revealed}
                onClick={() => {
                  if (isCorrect) {
                    resultsRef.current.set(quizItem.id, {
                      id: quizItem.id,
                      good: wrongIds.length === 0,
                      wrongPicks: [...wrongIds],
                    })
                    setRevealed(true)
                  } else {
                    setWrongIds([...wrongIds, oid])
                  }
                }}
              >
                {primaryMeaning(content, oid)}
              </button>
            )
          })}
        </div>
        {revealed && !settings.autoAdvance && (
          <button className="big-button quiz-next" onClick={advanceQuiz}>
            {quizIdx + 1 < quizOrder.length ? 'Next' : 'Finish'}
          </button>
        )}
      </div>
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
