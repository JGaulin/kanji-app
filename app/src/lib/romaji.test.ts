import { describe, expect, it } from 'vitest'
import { kanaToRomaji, romajiVariants } from './romaji'

describe('kanaToRomaji', () => {
  it('handles gemination and alternate readings', () => {
    expect(kanaToRomaji('にっぽん')).toBe('nippon')
    expect(kanaToRomaji('にほん')).toBe('nihon')
    expect(kanaToRomaji('がっこう')).toBe('gakkou')
    expect(kanaToRomaji('きょう')).toBe('kyou')
    expect(kanaToRomaji('コーヒー')).toBe('koohii')
  })
  it('variants include he/wo spellings', () => {
    expect(romajiVariants('へや')).toContain('heya')
    expect(romajiVariants('へや')).toContain('eya')
    expect(romajiVariants('ほんをよむ')).toContain('honwoyomu')
  })
})
