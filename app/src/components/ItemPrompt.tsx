import type { CSSProperties } from 'react'
import { FuriganaText } from '../content/furigana'
import type { Content, SequenceItem } from '../content/types'
import { promptFontSize } from '../lib/promptSize'
import { extraMeaningsLine } from '../lib/optionLabel'

/**
 * The big prompt (kanji char or furigana word). With `stage`, font-size comes
 * from CSS container units (.prompt-stage) so it scales to the available height.
 */
export function BigPrompt({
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
  stage?: boolean
}) {
  if (item.type === 'word') {
    const w = content.wordById.get(item.id)
    if (!w) return null
    const hasKanji = /[一-鿿]/.test(w.written)
    // Furigana ruby adds height above the glyphs, so its font budget is smaller.
    const vh = furigana && hasKanji ? Math.round(heightVh * 0.78 * 10) / 10 : heightVh
    const widthVar = { '--pw': `${(72 / Math.max(1, [...w.written].length)).toFixed(2)}vw` } as CSSProperties
    return (
      <div
        className={`detail-word${stage ? ' prompt-text' : ''}${stage && furigana && hasKanji ? ' prompt-ruby' : ''}`}
        style={stage ? widthVar : { fontSize: promptFontSize(w.written, 150, vh) }}
      >
        <FuriganaText written={w.written} reading={w.reading} enabled={furigana} />
      </div>
    )
  }
  const ch = content.kanjiById.get(item.id)?.char ?? ''
  const widthVar = { '--pw': '72.00vw' } as CSSProperties
  return (
    <div
      className={`detail-kanji${stage ? ' prompt-text' : ''}`}
      style={stage ? widthVar : { fontSize: promptFontSize(ch, 150, heightVh) }}
    >
      {ch}
    </div>
  )
}

/** Font size for the big primary meaning on a reverse-card prompt. */
export function meaningPromptFontSize(primary: string): number {
  const len = [...primary].length
  if (len <= 8) return 52
  if (len <= 16) return 42
  if (len <= 26) return 34
  return 28
}

/**
 * Reverse-card prompt: primary meaning big, then as many additional meanings
 * as fit on one line (slightly smaller, not shrunk below readable size).
 * `availableWidth` is measured from the container by the caller.
 */
export function MeaningPrompt({
  meanings,
  measure,
  availableWidth,
}: {
  meanings: readonly string[]
  measure: (text: string, fontPx: number) => number
  availableWidth: number
}) {
  const clean = meanings.filter((m) => m.trim())
  const primary = clean[0] ?? ''
  const fontSize = meaningPromptFontSize(primary)
  const extras =
    availableWidth > 0
      ? extraMeaningsLine(clean, 19, availableWidth, measure)
      : { text: '', fontPx: 19 }
  return (
    <div className="meaning-prompt" data-testid="meaning-prompt">
      <div className="meaning-primary" style={{ fontSize }}>
        {primary}
      </div>
      {extras.text && (
        <div className="meaning-extras" style={{ fontSize: extras.fontPx }} data-testid="meaning-extras">
          {extras.text}
        </div>
      )}
    </div>
  )
}
