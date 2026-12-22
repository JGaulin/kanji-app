import { describe, expect, it } from 'vitest'
import { extraMeaningsLine, optionLabel } from './optionLabel'

// Width = characters * 10px, independent of font size for easy arithmetic.
const measure = (text: string) => [...text].length * 10

describe('optionLabel', () => {
  it('shows only the first meaning when nothing else fits', () => {
    expect(optionLabel(['day', 'sun'], 24, 45, measure)).toBe('day')
  })
  it('appends as many meanings as fit, in order, with dots', () => {
    // "day" = 30; "day · sun" = 90; "day · sun · Japan" = 170
    expect(optionLabel(['day', 'sun', 'Japan'], 24, 100, measure)).toBe('day · sun')
    expect(optionLabel(['day', 'sun', 'Japan'], 24, 200, measure)).toBe('day · sun · Japan')
  })
  it('always includes the first meaning even if it is wider than the button', () => {
    expect(optionLabel(['a very long definition'], 24, 10, measure)).toBe('a very long definition')
  })
  it('handles empty meanings', () => {
    expect(optionLabel([], 24, 100, measure)).toBe('')
  })
})

describe('extraMeaningsLine', () => {
  // Width scales with font size: 10px per char at 20px, proportional below.
  const scaled = (text: string, fontPx: number) => [...text].length * (fontPx / 2)
  it('returns nothing when there are no extra meanings', () => {
    expect(extraMeaningsLine(['day'], 19, 300, scaled)).toEqual({ text: '', fontPx: 19 })
  })
  it('shows all extras at the base size when they fit', () => {
    expect(extraMeaningsLine(['day', 'sun', 'Japan'], 19, 500, scaled)).toEqual({
      text: 'sun · Japan',
      fontPx: 19,
    })
  })
  it('shrinks a little to fit more extras on the one line', () => {
    // "sun · Japan" at 19px = 11 * 9.5 = 104.5; at 18px = 99; maxWidth 100
    expect(extraMeaningsLine(['day', 'sun', 'Japan'], 19, 100, scaled)).toEqual({
      text: 'sun · Japan',
      fontPx: 18,
    })
  })
  it('shows the first extra rather than shrinking below the readable floor', () => {
    // "sun" at 15px = 22.5; "sun · Japan" > 200 always
    const out = extraMeaningsLine(['day', 'sun', 'Japan'], 19, 60, scaled, 15)
    expect(out).toEqual({ text: 'sun', fontPx: 19 })
    expect(out.fontPx).toBeGreaterThanOrEqual(15)
  })
})
