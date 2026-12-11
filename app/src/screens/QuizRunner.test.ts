import { describe, expect, it } from 'vitest'
import { optionFontSize } from './QuizRunner'

describe('optionFontSize', () => {
  it('short meanings render largest, long ones shrink', () => {
    expect(optionFontSize('to go')).toBe(32)
    expect(optionFontSize('university')).toBe(28)
    expect(optionFontSize('student (esp. a university student)')).toBe(18)
    expect(optionFontSize('a somewhat longer meaning')).toBe(21)
  })
})
