import { describe, expect, it } from 'vitest'
import { promptFontSize } from './promptSize'

describe('promptFontSize', () => {
  it('caps single characters at 120px / 18vh', () => {
    expect(promptFontSize('日')).toBe('min(120px, 56.00vw, 18vh)')
  })
  it('scales down per character so total width stays ~56vw', () => {
    expect(promptFontSize('行う')).toBe('min(120px, 28.00vw, 18vh)')
    expect(promptFontSize('日本語')).toBe('min(120px, 18.67vw, 18vh)')
    expect(promptFontSize('テープレコーダー')).toBe('min(120px, 7.00vw, 18vh)')
  })
  it('honours a custom height budget', () => {
    expect(promptFontSize('日本語', 120, 14)).toBe('min(120px, 18.67vw, 14vh)')
  })
})
