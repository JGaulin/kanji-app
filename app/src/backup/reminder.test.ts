import { describe, expect, it } from 'vitest'
import { backupReminderDue, daysSinceBackup } from './reminder'

const DAY = 86_400_000

describe('backupReminderDue', () => {
  it('due when never exported', () => {
    expect(backupReminderDue(null, 10 * DAY, 7)).toBe(true)
    expect(daysSinceBackup(null, 10 * DAY)).toBeNull()
  })
  it('due only once the threshold has elapsed', () => {
    expect(backupReminderDue(0, 6 * DAY, 7)).toBe(false)
    expect(backupReminderDue(0, 7 * DAY, 7)).toBe(true)
    expect(daysSinceBackup(0, 7 * DAY + 1)).toBe(7)
  })
})
