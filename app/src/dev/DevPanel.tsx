import { useState } from 'react'
import { exportBackup } from '../backup/backup'
import { loadContent } from '../content/content'
import { db } from '../db/db'
import { advanceDays, getClockOffset, now, resetClock } from '../lib/clock'
import { buildGradientDemoCards } from './demoCards'

// Development-only tools. Never shown in the production build.
export function DevPanel({ onChange }: { onChange: () => void }) {
  const [, force] = useState(0)
  const [dump, setDump] = useState('')
  const update = () => {
    force((n) => n + 1)
    onChange()
  }

  async function seed() {
    const t = now()
    await db.cards.bulkPut(
      Array.from({ length: 20 }, (_, i) => ({
        id: `word:sample-${i}`,
        itemType: 'word' as const,
        itemId: `sample-${i}`,
        due: t + (i - 10) * 86_400_000,
        fsrs: null,
        suspended: i % 7 === 0,
        leech: i % 9 === 0,
        learnedAt: t - 86_400_000 * 30,
      })),
    )
    update()
  }

  async function seedGradientDemo() {
    const content = await loadContent()
    const cards = buildGradientDemoCards(content.sequence.n5, now())
    await db.cards.bulkPut(cards)
    update()
  }

  /**
   * Fire the auto-backup download on command via the local attachment endpoint:
   * POST the backup to the dev server, then navigate to its GET URL which returns
   * it as an attachment (browser download-manager path, not a blob).
   * Automatic triggers are disabled pending this on-device test.
   */
  async function triggerAutoBackup() {
    const backup = JSON.stringify(await exportBackup(db))
    const res = await fetch('/api/backup-download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: backup,
    })
    const { id } = (await res.json()) as { id: string }
    const a = document.createElement('a')
    a.href = `/api/backup-download?id=${encodeURIComponent(id)}`
    document.body.appendChild(a)
    a.click()
    a.remove()
    await db.settings.put({ key: 'lastExportAt', value: now() })
    update()
  }

  async function makeAllDue() {
    const t = now()
    await db.cards.toCollection().modify({ due: t })
    update()
  }

  async function unregisterSw() {
    const regs = await navigator.serviceWorker?.getRegistrations()
    await Promise.all(regs?.map((r) => r.unregister()) ?? [])
    const keys = await caches?.keys()
    await Promise.all(keys?.map((k) => caches.delete(k)) ?? [])
    location.reload()
  }

  async function wipe() {
    if (!confirm('Delete ALL local data?')) return
    await Promise.all(db.tables.map((t) => t.clear()))
    update()
  }

  async function inspect() {
    const out: Record<string, unknown> = {}
    for (const t of db.tables) out[t.name] = { count: await t.count(), first: await t.limit(3).toArray() }
    setDump(JSON.stringify(out, null, 2))
  }

  const offsetDays = Math.round(getClockOffset() / 86_400_000)

  return (
    <section className="card dev-panel">
      <h2>🛠 Dev panel</h2>
      <div className="muted">
        Fake date: {new Date(now()).toDateString()} {offsetDays !== 0 && `(${offsetDays > 0 ? '+' : ''}${offsetDays} days)`}
      </div>
      <button onClick={() => { advanceDays(1); update() }}>+1 day</button>
      <button onClick={() => { advanceDays(7); update() }}>+7 days</button>
      <button className="secondary" onClick={() => { resetClock(); update() }}>Real date</button>
      <br />
      <button onClick={seed}>Seed sample cards</button>
      <button onClick={seedGradientDemo}>Seed gradient demo (N5 + leeches)</button>
      <button onClick={triggerAutoBackup}>Trigger auto-backup download (test)</button>
      <button onClick={makeAllDue}>Make all due</button>
      <button onClick={inspect}>Inspect DB</button>
      <button className="danger" onClick={wipe}>Wipe data</button>
      <button className="secondary" onClick={unregisterSw}>Unregister SW + clear caches</button>
      {dump && <pre className="dump">{dump}</pre>}
    </section>
  )
}
