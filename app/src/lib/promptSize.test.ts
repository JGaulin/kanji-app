import { describe, expect, it } from 'vitest'
import { promptFontSize } from './promptSize'

describe('promptFontSize', () => {
  it('caps single characters at 150px / 18vh', () => {
    expect(promptFontSize('日')).toBe('min(150px, 72.00vw, 18vh)')
  })
  it('scales down per character so total width stays ~72vw', () => {
    expect(promptFontSize('行う')).toBe('min(150px, 36.00vw, 18vh)')
    expect(promptFontSize('日本語')).toBe('min(150px, 24.00vw, 18vh)')
    expect(promptFontSize('テープレコーダー')).toBe('min(150px, 9.00vw, 18vh)')
  })
  it('honours a custom height budget', () => {
    expect(promptFontSize('日本語', 150, 14)).toBe('min(150px, 24.00vw, 14vh)')
  })
})
