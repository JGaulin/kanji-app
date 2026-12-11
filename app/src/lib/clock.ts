// Central clock. All app code should call now() instead of Date.now(),
// so the dev panel and tests can time-travel ("pretend it's 3 days later").

const KEY = 'dev:clockOffsetMs'
let offsetMs = 0

try {
  offsetMs = Number(globalThis.localStorage?.getItem(KEY) ?? 0) || 0
} catch {
  offsetMs = 0
}

export function now(): number {
  return Date.now() + offsetMs
}

export function getClockOffset(): number {
  return offsetMs
}

export function setClockOffset(ms: number): void {
  offsetMs = ms
  try {
    globalThis.localStorage?.setItem(KEY, String(ms))
  } catch {
    /* ignore (e.g. tests without localStorage) */
  }
}

export function advanceDays(days: number): void {
  setClockOffset(offsetMs + days * 86_400_000)
}

export function resetClock(): void {
  setClockOffset(0)
}
