import { useEffect, useMemo, useRef, useState } from 'react'
import { BigPrompt } from '../components/ItemPrompt'
import { ListenButton } from '../components/ListenButton'
import type { Content, SequenceItem } from '../content/types'
import { buildQuestion, primaryMeaning } from '../lessons/lessonSession'
import type { LessonResult } from './LessonScreen'
import type { AppSettings } from '../settings/settings'
import { speakJa } from '../lib/speech'

/** Pause after a correct answer before auto-advancing (when the setting is on). */
export const AUTO_ADVANCE_MS = 500

interface Props {
  content: Content
  item: SequenceItem
  preferredIds: ReadonlySet<string>
  confusions: ReadonlyMap<string, number>
  confusablePairs?: ReadonlySet<string>
  meaningOverrides?: ReadonlyMap<string, string[]>
  settings: AppSettings
  progressLabel: string
  nextLabel?: string
  onAnswer: (result: LessonResult) => void
  onAdvance: () => void
  /** If provided, a Suspend button appears next to Listen after a wrong pick. */
  onSuspend?: () => void
}

/**
 * One meaning-pick question: retry until correct (first-try = Good, else Again).
 * Shared by lessons and reviews so the mechanic/settings behave identically.
 * Mount with a key that changes per question/occurrence to reset state.
 */
export function QuizRunner({
  content,
  item,
  preferredIds,
  confusions,
  confusablePairs,
  meaningOverrides,
  settings,
  progressLabel,
  nextLabel = 'Next',
  onAnswer,
  onAdvance,
  onSuspend,
}: Props) {
  const [wrongIds, setWrongIds] = useState<string[]>([])
  const [revealed, setRevealed] = useState(false)
  // Frozen at mount (component remounts per question): later confusions/pool
  // updates must not reshuffle a question already on screen.
  const question = useMemo(
    () => buildQuestion(content, item, { preferredIds, confusions, confusablePairs, meaningOverrides }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [content, item.id],
  )

  const speakText =
    item.type === 'word'
      ? (content.wordById.get(item.id)?.written ?? '')
      : (content.kanjiById.get(item.id)?.char ?? '')

  const spokenRef = useRef<string | null>(null)
  useEffect(() => {
    if (!settings.audioAutoplay || !speakText) return
    if (spokenRef.current === item.id) return
    spokenRef.current = item.id
    speakJa(speakText)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, settings.audioAutoplay])

  useEffect(() => {
    if (!revealed || !settings.autoAdvance) return
    const t = setTimeout(onAdvance, AUTO_ADVANCE_MS)
    return () => clearTimeout(t)
  }, [revealed, settings.autoAdvance, onAdvance])

  return (
    <div data-testid="lesson-quiz" className="lesson-screen">
      <p className="muted center">{progressLabel}</p>
      <div className="prompt-stage">
        <BigPrompt content={content} item={item} furigana={settings.furigana} stage />
      </div>
      <div className="quiz-listen-row">
        <ListenButton text={speakText} onSpeak={speakJa} />
        {wrongIds.length > 0 && onSuspend && (
          <button className="suspend-btn secondary" onClick={onSuspend}>
            Suspend
          </button>
        )}
      </div>
      <p className="center muted">Pick the meaning</p>
      <div className="quiz-options">
        {question.optionIds.map((oid) => {
          const isWrong = wrongIds.includes(oid)
          const isCorrect = oid === item.id
          return (
            <button
              key={oid}
              className={`quiz-option${isWrong ? ' wrong' : ''}${revealed && isCorrect ? ' right' : ''}`}
              disabled={isWrong || revealed}
              onClick={() => {
                if (isCorrect) {
                  onAnswer({ id: item.id, good: wrongIds.length === 0, wrongPicks: [...wrongIds] })
                  setRevealed(true)
                } else {
                  setWrongIds([...wrongIds, oid])
                }
              }}
            >
              {primaryMeaning(content, oid, meaningOverrides)}
            </button>
          )
        })}
      </div>
      {revealed && !settings.autoAdvance && (
        <button className="big-button quiz-next" onClick={onAdvance}>
          {nextLabel}
        </button>
      )}
    </div>
  )
}
