import { describe, expect, it } from 'vitest'
import { optionLabel } from './optionLabel'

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
