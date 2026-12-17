/** Format a duration until next review as a compact largest-unit string: "now", "5m", "3h", "12d". */
export function formatUntil(ms: number): string {
  if (ms < 45_000) return 'now'
  const minutes = Math.round(ms / 60_000)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(ms / 3_600_000)
  if (hours < 48) return `${hours}h`
  const days = Math.ceil(ms / 86_400_000)
  return `${days}d`
}
