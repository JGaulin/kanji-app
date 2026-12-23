import { describe, expect, it } from 'vitest'
import { promptFontSize, promptWidthCss } from './promptSize'

describe('promptWidthCss', () => {
  it('scales per character using viewport width on phone-sized screens', () => {
    expect(promptWidthCss('日')).toBe('min(72.00vw, 383.04px)')
    expect(promptWidthCss('行う')).toBe('min(36.00vw, 191.52px)')
    expect(promptWidthCss('日本語')).toBe('min(24.00vw, 127.68px)')
  })
  it('caps long words at the app content width on wide desktop windows', () => {
    expect(promptWidthCss('テープレコーダー')).toBe('min(9.00vw, 47.88px)')
    // 4-char word: 18vw is 259px on a 1440px window, far beyond the 532px app.
    expect(promptWidthCss('聞こえる')).toBe('min(18.00vw, 95.76px)')
  })
})

describe('promptFontSize', () => {
  it('caps single characters at 150px / 18vh', () => {
    expect(promptFontSize('日')).toBe('min(150px, min(72.00vw, 383.04px), 18vh)')
  })
  it('scales down per character so total width stays ~72% of the app width', () => {
    expect(promptFontSize('行う')).toBe('min(150px, min(36.00vw, 191.52px), 18vh)')
    expect(promptFontSize('日本語')).toBe('min(150px, min(24.00vw, 127.68px), 18vh)')
    expect(promptFontSize('テープレコーダー')).toBe(
      'min(150px, min(9.00vw, 47.88px), 18vh)',
    )
  })
  it('honours a custom height budget', () => {
    expect(promptFontSize('日本語', 150, 14)).toBe('min(150px, min(24.00vw, 127.68px), 14vh)')
  })
})
