import { useEffect, useState } from 'react'
import { downloadBackupFile, importBackup, latestChangeAt } from '../backup/backup'
import { loadSettings } from '../settings/settings'
import { loadContent } from '../content/content'
import { db } from '../db/db'
import { advanceDays, getClockOffset, now, resetClock } from '../lib/clock'
import { buildGradientDemoCards } from './demoCards'
import {
  buildEverythingScenario,
  describeEverythingScenario,
  EVERYTHING_SCENARIO_TITLE,
  summarizeEverythingScenario,
} from './scenario'

// Development-only tools. Never shown in the production build.
export function DevPanel({
  onChange,
  onSimulateAutoBackup,
}: {
  onChange: () => void
  onSimulateAutoBackup?: () => Promise<boolean>
}) {
  const [, force] = useState(0)
  const [dump, setDump] = useState('')
  const [guide, setGuide] = useState<string[] | null>(null)
  const update = () => {
    force((n) => n + 1)
    onChange()
  }

  useEffect(() => {
    let cancelled = false
    loadContent()
      .then((content) => {
        if (cancelled) return
        const t = now()
        const summary = summarizeEverythingScenario(buildEverythingScenario(content, t), content, t)
        setGuide(describeEverythingScenario(summary))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  /** Replace localhost data with the synthetic Everything sample, then reload. */
  async function loadEverythingScenario() {
    if (
      !confirm(
        `Replace all local data in this browser with the synthetic "${EVERYTHING_SCENARIO_TITLE}" test scenario?`,
      )
    ) {
      return
    }
    const content = await loadContent()
    resetClock()
    const backup = buildEverythingScenario(content, now())
    await importBackup(db, backup)
    location.reload()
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

  /** Fire the backup download on command (iOS intercepts with its save preview). */
  async function triggerAutoBackup() {
    await downloadBackupFile(db)
    await db.settings.put({ key: 'lastExportAt', value: now() })
    update()
  }

  async function backupDebug(): Promise<string> {
    const s = await loadSettings(db)
    const latest = await latestChangeAt(db)
    const t = now()
    const text = JSON.stringify({
      now: new Date(t).toISOString(),
      autoBackup: s.autoBackup,
      autoBackupHours: s.autoBackupHours,
      lastExportAt: s.lastExportAt ? new Date(s.lastExportAt).toISOString() : null,
      elapsedHours: s.lastExportAt != null ? ((t - s.lastExportAt) / 3_600_000).toFixed(2) : null,
      latestChangeAt: latest ? new Date(latest).toISOString() : null,
    }, null, 2)
    setDump(text)
    return text
  }

  async function simulateLessonCompletion() {
    const triggered = (await onSimulateAutoBackup?.()) ?? false
    const dbg = await backupDebug()
    setDump(`simulateLessonCompletion -> triggered=${triggered}\n${dbg}`)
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
      <div className="scenario-section">
        <h3>Test scenario</h3>
        <button data-testid="load-scenario" onClick={loadEverythingScenario}>
          Load "{EVERYTHING_SCENARIO_TITLE}" scenario
        </button>
        <p className="muted small">
          Synthetic sample (N5 + N4, confusions, leeches, edits, history). Replaces data in this
          browser only.
        </p>
        {guide && (
          <details className="scenario-guide">
            <summary>What to check</summary>
            <ul>
              {guide.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <hr />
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
      <button onClick={backupDebug}>Backup debug info</button>
      <button onClick={simulateLessonCompletion}>Simulate lesson completion</button>
      <button onClick={makeAllDue}>Make all due</button>
      <button onClick={inspect}>Inspect DB</button>
      <button className="danger" onClick={wipe}>Wipe data</button>
      <button className="secondary" onClick={unregisterSw}>Unregister SW + clear caches</button>
      {dump && <pre className="dump">{dump}</pre>}
    </section>
  )
}
