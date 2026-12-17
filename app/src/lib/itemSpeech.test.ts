import { describe, expect, it } from 'vitest'
import type { Content } from '../content/types'
import { speechTextForItem } from './itemSpeech'
import { formatUntil } from './interval'

const content = {
  kanjiById: new Map([
    ['kanji:日', { id: 'kanji:日', char: '日', kunyomi: ['ひ', '-び', '-か'], onyomi: ['ニチ', 'ジツ'] }],
    ['kanji:会', { id: 'kanji:会', char: '会', kunyomi: ['あ.う'], onyomi: ['カイ'] }],
    ['kanji:語', { id: 'kanji:語', char: '語', kunyomi: [], onyomi: ['ゴ'] }],
  ]),
  wordById: new Map([
    ['word:1', { id: 'word:1', written: '今日', reading: 'きょう' }],
  ]),
} as unknown as Content

describe('speechTextForItem', () => {
  it('words speak their kana reading, not the kanji spelling', () => {
    expect(speechTextForItem(content, { type: 'word', id: 'word:1' })).toBe('きょう')
  })
  it('kanji speak first kunyomi with okurigana dots stripped', () => {
    expect(speechTextForItem(content, { type: 'kanji', id: 'kanji:会' })).toBe('あう')
    expect(speechTextForItem(content, { type: 'kanji', id: 'kanji:日' })).toBe('ひ')
  })
  it('kanji without kunyomi fall back to onyomi', () => {
    expect(speechTextForItem(content, { type: 'kanji', id: 'kanji:語' })).toBe('ゴ')
  })
})

describe('formatUntil', () => {
  it('uses the largest sensible unit', () => {
    expect(formatUntil(10_000)).toBe('now')
    expect(formatUntil(5 * 60_000)).toBe('5m')
    expect(formatUntil(90 * 60_000)).toBe('2h')
    expect(formatUntil(26 * 3_600_000)).toBe('26h')
    expect(formatUntil(3 * 86_400_000)).toBe('3d')
  })
})
