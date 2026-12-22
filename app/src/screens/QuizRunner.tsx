import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BigPrompt } from '../components/ItemPrompt'
import { ListenButton } from '../components/ListenButton'
import type { Content, SequenceItem } from '../content/types'
import { buildQuestion, meaningsFor } from '../lessons/lessonSession'
import { optionLabel } from '../lib/optionLabel'
import type { LessonResult } from './LessonScreen'
import type { AppSettings } from '../settings/settings'
import { now } from '../lib/clock'
import { formatUntil } from '../lib/interval'
import { speechTextForItem } from '../lib/itemSpeech'
import { speakJa } from '../lib/speech'

import { scheduleCard } from '../srs/schedule'

/** Pause after a correct answer before auto-advancing (when the setting is on). */
export const AUTO_ADVANCE_MS = 500

/** Option font-size by meaning length: short answers render large, long ones shrink to fit. */
export function optionFontSize(text: string): number {
  const len = [...text].length
  if (len <= 8) return 32
  if (len <= 14) return 28
  if (len <= 20) return 24
  if (len <= 28) return 21
  return 18
}

/** Canvas-based text width measurer using the page's body font. */
function makeTextMeasurer(): (text: string, fontPx: number) => number {
  let ctx: CanvasRenderingContext2D | null = null
  try {
    ctx = document.createElement('canvas').getContext('2d')
  } catch {
    ctx = null
  }
  if (!ctx) return () => Number.MAX_SAFE_INTEGER
  const cs = getComputedStyle(document.body)
  const fontWeight = cs.fontWeight
  const fontFamily = cs.fontFamily
  return (text: string, fontPx: number) => {
    ctx.font = `${fontWeight} ${fontPx}px ${fontFamily}`
    return ctx.measureText(text).width
  }
}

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
  /** Reviews: go back to the last answered card and reset it. */
  canUndoLast?: boolean
  onUndoLast?: () => void
  /** Existing FSRS state for this card (reviews), used to show the next due interval. */
  existingFsrs?: unknown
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
  canUndoLast = false,
  onUndoLast,
  existingFsrs,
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

  const speakText = speechTextForItem(content, item)

  // Option buttons stretch to the container width; measure it so labels can
  // include as many top definitions as fit on one line at the option font size.
  const optionsRef = useRef<HTMLDivElement>(null)
  const [optionsWidth, setOptionsWidth] = useState(0)
  useLayoutEffect(() => {
    const el = optionsRef.current
    if (!el) return
    const update = () => setOptionsWidth(el.clientWidth)
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const measureText = useMemo(() => makeTextMeasurer(), [])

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

  const nextDueLabel = revealed
    ? (() => {
        try {
          const sched = scheduleCard(existingFsrs, wrongIds.length === 0 ? 'good' : 'again', now())
          return formatUntil(sched.due - now())
        } catch {
          return null
        }
      })()
    : null

  return (
    <div data-testid="lesson-quiz" className="lesson-screen">
      <p className="muted center">{progressLabel}</p>
      <div className="prompt-stage">
        <BigPrompt content={content} item={item} furigana={settings.furigana} stage />
      </div>
      <div className="quiz-listen-row">
        <ListenButton text={speakText} />
        {wrongIds.length > 0 && !revealed && (
          <button
            className="suspend-btn secondary"
            onClick={() => setWrongIds((prev) => prev.slice(0, -1))}
          >
            Undo
          </button>
        )}
        {wrongIds.length > 0 && !revealed && onSuspend && (
          <button className="suspend-btn secondary" onClick={onSuspend}>
            Suspend
          </button>
        )}
        {onUndoLast && canUndoLast && wrongIds.length === 0 && (
          <button className="suspend-btn secondary" onClick={onUndoLast}>
            Undo last
          </button>
        )}
      </div>
      <p className="center muted">Pick the meaning</p>
      <div className="quiz-options" ref={optionsRef}>
        {question.optionIds.map((oid) => {
          const isWrong = wrongIds.includes(oid)
          const isCorrect = oid === item.id
          const meanings = meaningsFor(content, oid, meaningOverrides).filter((m) => m.trim())
          const primary = meanings[0] ?? ''
          const fontSize = optionFontSize(primary)
          const label =
            optionsWidth > 0
              ? optionLabel(meanings, fontSize, optionsWidth - 32, measureText)
              : primary
          return (
            <button
              key={oid}
              className={`quiz-option${isWrong ? ' wrong' : ''}${revealed && isCorrect ? ' right' : ''}`}
              style={{ fontSize }}
              disabled={isWrong || revealed}
              onClick={() => {
                if (isCorrect) {
                  onAnswer({
                    id: item.id,
                    good: wrongIds.length === 0,
                    wrongPicks: [...wrongIds],
                    shownIds: [...question.optionIds],
                  })
                  setRevealed(true)
                } else {
                  setWrongIds([...wrongIds, oid])
                }
              }}
            >
              {label}
            </button>
          )
        })}
      </div>
      {nextDueLabel && (
        <div className="next-due" data-testid="next-due">
          <span>Next in {nextDueLabel}</span>
        </div>
      )}
      {revealed && !settings.autoAdvance && (
        <button className="big-button quiz-next" onClick={onAdvance}>
          {nextLabel}
        </button>
      )}
    </div>
  )
}
