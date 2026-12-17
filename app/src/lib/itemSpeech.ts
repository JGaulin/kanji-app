import type { Content, SequenceItem } from '../content/types'

/**
 * Text to speak for an item. Words speak their kana reading (so pronunciation
 * always matches the displayed hiragana/furigana) rather than letting TTS
 * guess a reading from the kanji spelling. Kanji speak their first kun'yomi
 * (dots/dashes stripped), falling back to the first on'yomi.
 */
export function speechTextForItem(content: Content, item: SequenceItem): string {
  if (item.type === 'word') {
    const w = content.wordById.get(item.id)
    return w?.reading ?? w?.written ?? ''
  }
  const k = content.kanjiById.get(item.id)
  if (!k) return ''
  const kun = k.kunyomi[0]?.replace(/^-+/, '').replaceAll('.', '')
  if (kun) return kun
  return k.onyomi[0] ?? k.char
}
