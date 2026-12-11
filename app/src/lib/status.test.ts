import { describe, expect, it } from 'vitest'
import type { Card } from '../db/db'
import { leechClass, statusInfo, statusStyle } from './status'

const card = (over: Partial<Card>): Card => ({
  id: 'kanji:日',
  itemType: 'kanji',
  itemId: '日',
  due: 0,
  fsrs: null,
  suspended: false,
  leech: false,
  learnedAt: 0,
  ...over,
})

describe('statusInfo', () => {
  it('unknown without a card', () => {
    expect(statusInfo(undefined).kind).toBe('unknown')
    expect(statusInfo(null).kind).toBe('unknown')
  })
  it('known with stability from FSRS state (0 without)', () => {
    expect(statusInfo(card({}))).toEqual({ kind: 'known', stabilityDays: 0 })
    expect(statusInfo(card({ fsrs: { stability: 12 } }))).toEqual({ kind: 'known', stabilityDays: 12 })
  })
  it('suspended takes precedence and has no gradient', () => {
    const info = statusInfo(card({ suspended: true, fsrs: { stability: 90 } }))
    expect(info.kind).toBe('suspended')
    expect(statusStyle(info)).toBeUndefined()
  })
})

describe('statusStyle gradient', () => {
  it('lightest at <= 7 days, darkest at >= 30 days', () => {
    expect(statusStyle(statusInfo(card({ fsrs: { stability: 3 } })))?.backgroundColor)
      .toBe('rgba(46, 157, 79, 0.22)')
    expect(statusStyle(statusInfo(card({ fsrs: { stability: 30 } })))?.backgroundColor)
      .toBe('rgba(15, 94, 55, 1.00)')
    expect(statusStyle(statusInfo(card({ fsrs: { stability: 365 } })))?.backgroundColor)
      .toBe('rgba(15, 94, 55, 1.00)')
  })
  it('interpolates in between and switches text to white when dark', () => {
    const mid = statusStyle(statusInfo(card({ fsrs: { stability: 18.5 } })))!
    expect(mid.backgroundColor).toBe('rgba(31, 126, 67, 0.61)')
    const dark = statusStyle(statusInfo(card({ fsrs: { stability: 30 } })))!
    expect(dark.color).toBe('#fff')
  })
})

describe('leechClass', () => {
  it('marks leech cards', () => {
    expect(leechClass(card({ leech: true }))).toBe('status-leech')
    expect(leechClass(card({}))).toBe('')
    expect(leechClass(undefined)).toBe('')
  })
})
