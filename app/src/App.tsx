import { useEffect, useRef, useState } from 'react'
import { backupFileName, downloadBackupFile, exportBackup, importBackup, latestChangeAt, parseBackup } from './backup/backup'
import { backupReminderDue, daysSinceBackup } from './backup/reminder'
import { loadContent } from './content/content'
import type { Content } from './content/types'
import { db, type Card } from './db/db'
import { DevPanel } from './dev/DevPanel'
import { now } from './lib/clock'
import { currentLevel } from './content/browseLogic'
import type { SequenceItem } from './content/types'
import { lessonsLeft } from './lessons/lessonMath'
import { ensureSeededKnown } from './lessons/seedKnown'
import { selectNextLesson } from './lessons/lessonSession'
import { BrowseScreen } from './screens/BrowseScreen'
import { KanjiDetail, WordDetail } from './screens/DetailScreens'
import { LessonScreen, type LessonResult } from './screens/LessonScreen'
import { LeechScreen, PairsScreen, SuspendedScreen } from './screens/ManageScreens'
import { ReviewScreen } from './screens/ReviewScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { DEFAULT_SETTINGS, loadSettings, type AppSettings } from './settings/settings'
import { leechOutcome, sweepLeeches } from './srs/leech'
import { scheduleCard } from './srs/schedule'
import './App.css'

const showDev = import.meta.env.DEV || __APP_VARIANT__ === 'dev'

/**
 * Automatic auto-backup triggers (launch / lesson / review) are disabled while
 * on-device download behavior is being tested via the Dev panel button.
 * Flip to true once cadence is decided.
 */
const AUTO_BACKUP_TRIGGERS_ENABLED = false

type Screen =
  | { name: 'home' }
  | { name: 'browse' }
  | { name: 'settings' }
  | { name: 'kanji'; char: string }
  | { name: 'word'; id: string }
  | { name: 'lesson'; items: SequenceItem[] }
  | { name: 'review' }
  | { name: 'suspended' }
  | { name: 'leeches' }
  | { name: 'pairs' }

export default function App() {
  const [stack, setStack] = useState<Screen[]>([{ name: 'home' }])
  const [content, setContent] = useState<Content | null>(null)
  const [contentError, setContentError] = useState('')
  const [cardCount, setCardCount] = useState<number | null>(null)
  const [dueCount, setDueCount] = useState<number | null>(null)
  const [introducedIds, setIntroducedIds] = useState<ReadonlySet<string>>(new Set())
  const [suspendedIds, setSuspendedIds] = useState<ReadonlySet<string>>(new Set())
  const [cardsById, setCardsById] = useState<Map<string, Card>>(new Map())
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const autoBackupAttemptedRef = useRef<string | null>(null)
  const [confusions, setConfusions] = useState<Map<string, number>>(new Map())
  const [dbPairKeys, setDbPairKeys] = useState<Set<string>>(new Set())
  const [definitionEdits, setDefinitionEdits] = useState<Map<string, string[]>>(new Map())
  const combinedPairs = new Set<string>([...(content?.confusablePairs ?? []), ...dbPairKeys])
  const [message, setMessage] = useState('')
  const [tick, setTick] = useState(0)
  const refresh = () => setTick((t) => t + 1)

  const screen = stack[stack.length - 1]
  const push = (s: Screen) => setStack((st) => [...st, s])
  const goTab = (s: Screen) => setStack([s])
  const back = () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st))

  useEffect(() => {
    loadContent().then(setContent).catch((e) => setContentError(String(e)))
  }, [])

  useEffect(() => {
    if (!content) return
    ensureSeededKnown(db, content.sequence.n5, now()).then((n) => {
      if (n > 0) refresh()
    })
  }, [content])

  const loadCounts = () => {
    db.cards.count().then(setCardCount)
    db.cards.toArray().then((cards) => {
      // Introduced = has FSRS progress (placeholder suspended cards don't count)
      setIntroducedIds(new Set(cards.filter((c) => c.fsrs != null || c.learnedAt > 0).map((c) => c.id)))
      setCardsById(new Map(cards.map((c) => [c.id, c])))
      setSuspendedIds(new Set(cards.filter((c) => c.suspended).map((c) => c.id)))
      setDueCount(cards.filter((c) => !c.suspended && c.fsrs != null && c.due <= now()).length)
    })
    db.excludedPairs.toArray().then((rows) => setDbPairKeys(new Set(rows.map((r) => r.id))))
  }

  // Seed built-in confusable pairs into the DB on first run (removable in-app after that)
  useEffect(() => {
    if (!content || content.confusablePairs.size === 0) return
    ;(async () => {
      const flag = await db.settings.get('seededPairs')
      if (flag?.value === true) return
      const t = now()
      const rows = [...content.confusablePairs].map((key) => {
        const [aId, bId] = key.split('|')
        return { id: key, aId, bId, source: 'builtin' as const, createdAt: t }
      })
      await db.transaction('rw', db.excludedPairs, db.settings, async () => {
        await db.excludedPairs.bulkPut(rows)
        await db.settings.put({ key: 'seededPairs', value: true })
      })
      setDbPairKeys((prev) => new Set([...prev, ...rows.map((r) => r.id)]))
    })()
  }, [content])

  // Keep leech flags/auto-suspension in sync with settings + imported data
  useEffect(() => {
    sweepLeeches(db, settings).then((changed) => {
      if (changed > 0) loadCounts()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.leechThreshold, settings.leechAutoSuspend, tick])

  /**
   * Download kanji-latest.json when progress changed since the last backup.
   * Called on launch, after lessons, and at review-session end. The download
   * lands in the browser's Downloads folder (iCloud Drive by default on iOS).
   */
  async function attemptAutoBackup(): Promise<boolean> {
    if (!AUTO_BACKUP_TRIGGERS_ENABLED) return false
    if (!settingsLoaded || !settings.autoBackup) return false
    const latest = await latestChangeAt(db)
    const last = settings.lastExportAt
    if (last != null && latest != null && latest <= last) return false
    if (last != null && latest == null) return false
    const key = `${latest}:${last}`
    if (autoBackupAttemptedRef.current === key) return false
    autoBackupAttemptedRef.current = key
    try {
      await downloadBackupFile(db)
      const t = now()
      await db.settings.put({ key: 'lastExportAt', value: t })
      setSettings((s) => ({ ...s, lastExportAt: t }))
      autoBackupAttemptedRef.current = `${latest}:${t}`
      return true
    } catch {
      return false // reminder banner remains as the fallback
    }
  }

  useEffect(() => {
    if (!content) return
    void attemptAutoBackup()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, settingsLoaded, settings.autoBackup, settings.lastExportAt])

  useEffect(() => {
    navigator.storage?.persist?.()
    loadSettings(db).then((s) => {
      setSettings(s)
      setSettingsLoaded(true)
    })
    db.confusions.toArray().then((rows) => {
      const m = new Map<string, number>()
      for (const r of rows) m.set([r.targetId, r.pickedId].sort().join('|'), r.count)
      setConfusions(m)
    })
    db.definitionEdits.toArray().then((rows) =>
      setDefinitionEdits(new Map(rows.map((r) => [r.itemKey, r.meanings]))),
    )
    loadCounts()
  }, [tick])

  async function onExport() {
    const blob = new Blob([JSON.stringify(await exportBackup(db), null, 2)], { type: 'application/json' })
    const file = new File([blob], backupFileName(), { type: 'application/json' })
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Kanji backup' })
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = file.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      }
      const t = now()
      await db.settings.put({ key: 'lastExportAt', value: t })
      setSettings((s) => ({ ...s, lastExportAt: t }))
      setMessage('Backup exported.')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage('Export failed: ' + (e as Error).message)
    }
  }

  async function onImport(file: File) {
    try {
      const backup = parseBackup(await file.text())
      if (!confirm(`Replace all current progress with the backup from ${backup.exportedAt}?`)) return
      await importBackup(db, backup)
      setMessage('Backup imported.')
      refresh()
    } catch (e) {
      setMessage('Import failed: ' + (e as Error).message)
    }
  }

  const homeLevel = content ? currentLevel(content.sequence, introducedIds, suspendedIds) : null
  const lessonsRemaining =
    content && homeLevel ? lessonsLeft(content.sequence, homeLevel, introducedIds, suspendedIds) : null

  function startLesson() {
    if (!content) return
    const level = currentLevel(content.sequence, introducedIds, suspendedIds)
    const items = selectNextLesson(content.sequence[level], introducedIds, suspendedIds)
    push({ name: 'lesson', items })
  }

  async function onLessonComplete(results: LessonResult[]) {
    const t = now()
    const cards: Card[] = results.map((r) => {
      const existing = cardsById.get(r.id)
      const sched = scheduleCard(existing?.fsrs, r.good ? 'good' : 'again', t)
      const outcome = leechOutcome(sched.fsrs, existing?.suspended ?? false, settings)
      return {
        id: r.id,
        itemType: r.id.startsWith('kanji:') ? 'kanji' : 'word',
        itemId: r.id.slice(r.id.indexOf(':') + 1),
        due: sched.due,
        fsrs: sched.fsrs,
        suspended: outcome.suspended,
        leech: outcome.leech,
        learnedAt: existing?.learnedAt ?? t,
      } as Card
    })
    const rows = await db.confusions.toArray()
    const byKey = new Map(rows.map((r) => [r.id, r]))
    for (const r of results) {
      for (const picked of r.wrongPicks) {
        const key = [r.id, picked].sort().join('|')
        const prev = byKey.get(key)
        byKey.set(key, {
          id: key,
          targetId: r.id,
          pickedId: picked,
          count: (prev?.count ?? 0) + 1,
          lastAt: t,
        })
      }
    }
    await db.transaction('rw', db.cards, db.confusions, db.reviewLogs, async () => {
      await db.cards.bulkPut(cards)
      await db.confusions.bulkPut([...byKey.values()])
      await db.reviewLogs.bulkAdd(
        results.map((r) => ({
          cardId: r.id,
          rating: r.good ? ('good' as const) : ('again' as const),
          wrongPicks: r.wrongPicks,
          timestamp: t,
        })),
      )
    })
    await attemptAutoBackup()
    refresh()
    goTab({ name: 'home' })
  }

  async function onSettingChange(key: keyof AppSettings, value: boolean | number) {
    const next = { ...settings, [key]: value } as AppSettings
    setSettings(next)
    await db.settings.put({ key, value })
    if (key === 'leechThreshold' || key === 'leechAutoSuspend') {
      const changed = await sweepLeeches(db, next)
      if (changed > 0) loadCounts()
    }
  }

  async function handleToggleSuspend(itemType: 'kanji' | 'word', id: string) {
    const existing = cardsById.get(id)
    if (existing) {
      await db.cards.put({ ...existing, suspended: !existing.suspended })
    } else {
      await db.cards.put({
        id,
        itemType,
        itemId: id.slice(id.indexOf(':') + 1),
        due: now(),
        fsrs: null,
        suspended: true,
        leech: false,
        learnedAt: 0,
      })
    }
    loadCounts()
  }

  async function handleExcludePair(aId: string, bId: string) {
    const key = [aId, bId].sort().join('|')
    if (combinedPairs.has(key)) return
    await db.excludedPairs.put({
      id: key,
      aId: [aId, bId].sort()[0],
      bId: [aId, bId].sort()[1],
      source: 'manual',
      createdAt: now(),
    })
    setDbPairKeys((prev) => new Set(prev).add(key))
  }

  async function handleSaveDefinitions(id: string, meanings: string[]) {
    const dict = content?.kanjiById.get(id)?.meanings ?? content?.wordById.get(id)?.meanings ?? []
    if (meanings.join('\n') === dict.join('\n')) {
      await handleResetDefinitions(id)
      return
    }
    await db.definitionEdits.put({ itemKey: id, meanings, updatedAt: now() })
    setDefinitionEdits((prev) => new Map(prev).set(id, meanings))
  }

  async function handleResetDefinitions(id: string) {
    await db.definitionEdits.delete(id)
    setDefinitionEdits((prev) => {
      const m = new Map(prev)
      m.delete(id)
      return m
    })
  }

  async function handleResetProgress() {
    if (!confirm('Delete ALL local progress, edits and settings? This cannot be undone — export a backup first if unsure.')) return
    await Promise.all(db.tables.map((t) => t.clear()))
    location.reload()
  }

  const openKanji = (char: string) => push({ name: 'kanji', char })
  const openWord = (id: string) => push({ name: 'word', id })

  return (
    <>
      <main className="app">
        {stack.length > 1 && (
          <button className="back secondary" onClick={back}>
            ← Back
          </button>
        )}

        {screen.name === 'home' && (
          <div className="home-screen">
            <h1>
              漢字 {__APP_VARIANT__ === 'dev' && <span className="dev-tag">DEV</span>}
            </h1>

            <section className="card">
              <button className="big-button" disabled={!content} onClick={startLesson}>
                New Lesson
                {lessonsRemaining != null && homeLevel
                  ? ` (${lessonsRemaining} left in ${homeLevel.toUpperCase()})`
                  : ''}
              </button>
              <button className="big-button" disabled={!content} onClick={() => push({ name: 'review' })}>
                Review{dueCount != null && dueCount > 0 ? ` (${dueCount} due)` : ''}
              </button>
            </section>

            <section className="card">
              <div>
                Cards in progress: <b data-testid="card-count">{cardCount ?? '…'}</b>
              </div>
              <div className="muted">Today: {new Date(now()).toDateString()}</div>
            </section>

            {backupReminderDue(settings.lastExportAt, now(), settings.backupReminderDays) && (
              <section className="card backup-banner" data-testid="backup-banner">
                <div>
                  {daysSinceBackup(settings.lastExportAt, now()) == null
                    ? "You haven't exported a backup yet — your progress lives only on this phone."
                    : `No backup exported in ${daysSinceBackup(settings.lastExportAt, now())} days. Export one to keep a copy of your progress.`}
                </div>
                <button onClick={onExport}>Export backup</button>
              </section>
            )}

            <section className="card">
              <h2>Backup</h2>
              <button onClick={onExport}>Export backup</button>
              <label className="button secondary">
                Import backup
                <input
                  type="file"
                  accept="application/json,.json"
                  hidden
                  data-testid="import-input"
                  onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])}
                />
              </label>
              {message && (
                <p className="muted" data-testid="message">
                  {message}
                </p>
              )}
            </section>

            {showDev && <DevPanel onChange={refresh} />}
          </div>
        )}

        {contentError && <p className="muted">Could not load dictionary: {contentError}</p>}

        {screen.name === 'browse' &&
          (content ? (
            <BrowseScreen
              content={content}
              introducedIds={introducedIds}
              suspendedIds={suspendedIds}
              cardsById={cardsById}
              onOpenKanji={openKanji}
              onOpenWord={openWord}
            />
          ) : (
            !contentError && <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'kanji' &&
          (content ? (
            <KanjiDetail
              content={content}
              char={screen.char}
              cardsById={cardsById}
              suspended={cardsById.get(`kanji:${screen.char}`)?.suspended ?? false}
              onToggleSuspend={() => handleToggleSuspend('kanji', `kanji:${screen.char}`)}
              excludedPairKeys={combinedPairs}
              onExcludePair={handleExcludePair}
              meaningOverrides={definitionEdits}
              onSaveDefinitions={handleSaveDefinitions}
              onResetDefinitions={handleResetDefinitions}
              onOpenWord={openWord}
              onOpenKanji={openKanji}
            />
          ) : (
            !contentError && <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'word' &&
          (content ? (
            <WordDetail
              content={content}
              wordId={screen.id}
              cardsById={cardsById}
              suspended={cardsById.get(screen.id)?.suspended ?? false}
              onToggleSuspend={() => handleToggleSuspend('word', screen.id)}
              excludedPairKeys={combinedPairs}
              onExcludePair={handleExcludePair}
              meaningOverrides={definitionEdits}
              onSaveDefinitions={handleSaveDefinitions}
              onResetDefinitions={handleResetDefinitions}
              onOpenKanji={openKanji}
            />
          ) : (
            !contentError && <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'lesson' &&
          (content ? (
            <LessonScreen
              content={content}
              items={screen.items}
              preferredIds={new Set([...introducedIds, ...screen.items.map((i) => i.id)])}
              confusions={confusions}
              confusablePairs={combinedPairs}
              meaningOverrides={definitionEdits}
              settings={settings}
              onComplete={onLessonComplete}
              onSuspendItem={(item) => handleToggleSuspend(item.type, item.id)}
            />
          ) : (
            <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'settings' && (
          <SettingsScreen
            settings={settings}
            counts={{
              suspended: [...cardsById.values()].filter((c) => c.suspended).length,
              leeches: [...cardsById.values()].filter((c) => c.leech).length,
              pairs: combinedPairs.size,
            }}
            onChange={onSettingChange}
            onOpenManage={(name) => push({ name })}
            onResetProgress={handleResetProgress}
          />
        )}

        {screen.name === 'suspended' &&
          (content ? (
            <SuspendedScreen content={content} onOpenKanji={openKanji} onOpenWord={openWord} onChanged={refresh} />
          ) : (
            <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'leeches' &&
          (content ? (
            <LeechScreen content={content} onOpenKanji={openKanji} onOpenWord={openWord} onChanged={refresh} />
          ) : (
            <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'pairs' &&
          (content ? (
            <PairsScreen content={content} onChanged={refresh} />
          ) : (
            <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'review' &&
          (content ? (
            <ReviewScreen
              content={content}
              settings={settings}
              confusions={confusions}
              confusablePairs={combinedPairs}
              meaningOverrides={definitionEdits}
              preferredIds={introducedIds}
              onProgress={loadCounts}
              onFinish={async () => {
                await attemptAutoBackup()
                refresh()
                goTab({ name: 'home' })
              }}
            />
          ) : (
            <p className="muted">Loading dictionary…</p>
          ))}
      </main>

      <nav className="tabbar">
        {(
          [
            ['home', 'Home'],
            ['browse', 'Browse'],
            ['settings', 'Settings'],
          ] as const
        ).map(([name, label]) => (
          <button
            key={name}
            className={stack[0].name === name ? 'tab active' : 'tab'}
            onClick={() => goTab({ name })}
          >
            {label}
          </button>
        ))}
      </nav>
    </>
  )
}
