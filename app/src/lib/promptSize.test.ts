import { describe, expect, it } from 'vitest'
import { promptFontSize } from './promptSize'

describe('promptFontSize', () => {
  it('caps single characters at 120px', () => {
    expect(promptFontSize('日')).toBe('min(120px, 56.00vw)')
  })
  it('scales down per character so total width stays ~56vw', () => {
    expect(promptFontSize('行う')).toBe('min(120px, 28.00vw)')
    expect(promptFontSize('日本語')).toBe('min(120px, 18.67vw)')
    expect(promptFontSize('テープレコーダー')).toBe('min(120px, 7.00vw)')
  })
})
