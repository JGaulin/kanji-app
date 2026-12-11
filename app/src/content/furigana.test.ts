import { describe, expect, it } from 'vitest'
import { segmentFurigana } from './furigana'

describe('segmentFurigana', () => {
  it('whole-word ruby for compound kanji', () => {
    expect(segmentFurigana('日本', 'にっぽん')).toEqual([{ text: '日本', ruby: 'にっぽん' }])
  })
  it('splits okurigana', () => {
    expect(segmentFurigana('食べる', 'たべる')).toEqual([
      { text: '食', ruby: 'た' },
      { text: 'べる' },
    ])
  })
  it('handles leading and trailing kana', () => {
    expect(segmentFurigana('お金', 'おかね')).toEqual([{ text: 'お' }, { text: '金', ruby: 'かね' }])
    expect(segmentFurigana('走り出す', 'はしりだす')).toEqual([
      { text: '走', ruby: 'はし' },
      { text: 'り' },
      { text: '出', ruby: 'だ' },
      { text: 'す' },
    ])
  })
  it('falls back to whole-word ruby when alignment fails', () => {
    expect(segmentFurigana('今日', 'きょう')).toEqual([{ text: '今日', ruby: 'きょう' }])
  })
})
