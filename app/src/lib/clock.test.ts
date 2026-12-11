import { afterEach, expect, it } from 'vitest'
import { advanceDays, now, resetClock } from './clock'

afterEach(resetClock)

it('time-travels forward by days', () => {
  const before = now()
  advanceDays(3)
  expect(now() - before).toBeGreaterThanOrEqual(3 * 86_400_000)
  expect(now() - before).toBeLessThan(3 * 86_400_000 + 1000)
})
