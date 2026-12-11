/** True when the backup reminder should show: never exported, or exports are stale. */
export function backupReminderDue(lastExportAt: number | null, nowMs: number, days: number): boolean {
  if (lastExportAt == null) return true
  return nowMs - lastExportAt >= days * 86_400_000
}

export function daysSinceBackup(lastExportAt: number | null, nowMs: number): number | null {
  if (lastExportAt == null) return null
  return Math.floor((nowMs - lastExportAt) / 86_400_000)
}
