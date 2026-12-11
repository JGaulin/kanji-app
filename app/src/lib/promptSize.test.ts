import { describe, expect, it } from 'vitest'
import { promptFontSize } from './promptSize'

describe('promptFontSize', () => {
  it('caps single characters at 200px / 18vh', () => {
    expect(promptFontSize('日')).toBe('min(200px, 88.00vw, 18vh)')
  })
  it('scales down per character so total width stays ~88vw', () => {
    expect(promptFontSize('行う')).toBe('min(200px, 44.00vw, 18vh)')
    expect(promptFontSize('日本語')).toBe('min(200px, 29.33vw, 18vh)')
    expect(promptFontSize('テープレコーダー')).toBe('min(200px, 11.00vw, 18vh)')
  })
  it('honours a custom height budget', () => {
    expect(promptFontSize('日本語', 200, 14)).toBe('min(200px, 29.33vw, 14vh)')
  })
})
