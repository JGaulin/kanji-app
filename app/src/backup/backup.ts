import { TABLES, type KanjiDB } from '../db/db'
import { now } from '../lib/clock'

export const BACKUP_APP_ID = 'kanji-app'
export const BACKUP_SCHEMA = 1

export interface Backup {
  app: typeof BACKUP_APP_ID
  schema: number
  exportedAt: string
  data: Record<(typeof TABLES)[number], unknown[]>
}

export async function exportBackup(db: KanjiDB): Promise<Backup> {
  const data = {} as Backup['data']
  for (const t of TABLES) data[t] = await db.table(t).toArray()
  return { app: BACKUP_APP_ID, schema: BACKUP_SCHEMA, exportedAt: new Date(now()).toISOString(), data }
}

export function parseBackup(text: string): Backup {
  const b = JSON.parse(text) as Backup
  if (b?.app !== BACKUP_APP_ID) throw new Error('This is not a Kanji app backup file.')
  if (typeof b.schema !== 'number' || b.schema > BACKUP_SCHEMA)
    throw new Error(`Backup is from a newer app version (schema ${b.schema}).`)
  for (const t of TABLES) {
    if (!Array.isArray(b.data?.[t])) {
      // Older backups predate excludedPairs / optionShows; import them empty.
      if (t === 'excludedPairs' || t === 'optionShows') {
        b.data[t] = []
        continue
      }
      throw new Error(`Backup is missing "${t}".`)
    }
  }
  return b
}

/** Replaces ALL current data with the backup's contents. */
export async function importBackup(db: KanjiDB, backup: Backup): Promise<void> {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear()
      await db.table(t).bulkAdd(backup.data[t])
    }
  })
}

export function backupFileName(): string {
  return `kanji-backup-${new Date(now()).toISOString().slice(0, 10)}.json`
}

/** Newest change timestamp across progress tables, or null if nothing is timestamped. */
export async function latestChangeAt(db: KanjiDB): Promise<number | null> {
  let latest: number | null = null
  const consider = (t: number | undefined | null) => {
    if (typeof t === 'number' && (latest == null || t > latest)) latest = t
  }
  for (const log of await db.reviewLogs.toArray()) consider(log.timestamp)
  for (const c of await db.confusions.toArray()) consider(c.lastAt)
  for (const s of await db.optionShows.toArray()) consider(s.lastAt)
  for (const e of await db.definitionEdits.toArray()) consider(e.updatedAt)
  for (const card of await db.cards.toArray()) {
    consider(card.learnedAt || null)
    const fsrs = (card.fsrs ?? null) as { last_review?: number } | null
    consider(fsrs?.last_review)
  }
  return latest
}

/** Trigger a browser download of the current backup (used by auto-backup on launch). */
export async function downloadBackupFile(db: KanjiDB, filename = 'kanji-latest.json'): Promise<void> {
  // octet-stream (not application/json): iOS previews JSON blobs via QuickLook
  // instead of saving them; an unknown type forces a plain download.
  const blob = new Blob([JSON.stringify(await exportBackup(db), null, 2)], { type: 'application/octet-stream' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
