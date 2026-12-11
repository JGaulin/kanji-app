import { useEffect, useState } from 'react'
import { backupFileName, exportBackup, importBackup, parseBackup } from './backup/backup'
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
import { ReviewScreen } from './screens/ReviewScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { DEFAULT_SETTINGS, loadSettings, type AppSettings } from './settings/settings'
import { scheduleCard } from './srs/schedule'
import './App.css'

const showDev = import.meta.env.DEV || __APP_VARIANT__ === 'dev'

type Screen =
  | { name: 'home' }
  | { name: 'browse' }
  | { name: 'settings' }
  | { name: 'kanji'; char: string }
  | { name: 'word'; id: string }
  | { name: 'lesson'; items: SequenceItem[] }
  | { name: 'review' }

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
  const [confusions, setConfusions] = useState<Map<string, number>>(new Map())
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
      setIntroducedIds(new Set(cards.map((c) => c.id)))
      setCardsById(new Map(cards.map((c) => [c.id, c])))
      setSuspendedIds(new Set(cards.filter((c) => c.suspended).map((c) => c.id)))
      setDueCount(cards.filter((c) => !c.suspended && c.due <= now()).length)
    })
  }

  useEffect(() => {
    navigator.storage?.persist?.()
    loadSettings(db).then(setSettings)
    db.confusions.toArray().then((rows) => {
      const m = new Map<string, number>()
      for (const r of rows) m.set([r.targetId, r.pickedId].sort().join('|'), r.count)
      setConfusions(m)
    })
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
      return {
        id: r.id,
        itemType: r.id.startsWith('kanji:') ? 'kanji' : 'word',
        itemId: r.id.slice(r.id.indexOf(':') + 1),
        due: sched.due,
        fsrs: sched.fsrs,
        suspended: existing?.suspended ?? false,
        leech: existing?.leech ?? false,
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
    refresh()
    goTab({ name: 'home' })
  }

  async function onSettingChange(key: keyof AppSettings, value: boolean | number) {
    setSettings((s) => ({ ...s, [key]: value }) as AppSettings)
    await db.settings.put({ key, value })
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
              <button className="big-button" onClick={startLesson}>
                New Lesson
                {lessonsRemaining != null && homeLevel
                  ? ` (${lessonsRemaining} left in ${homeLevel.toUpperCase()})`
                  : ''}
              </button>
              <button className="big-button" onClick={() => push({ name: 'review' })}>
                Review{dueCount != null && dueCount > 0 ? ` (${dueCount} due)` : ''}
              </button>
            </section>

            <section className="card">
              <div>
                Cards in progress: <b data-testid="card-count">{cardCount ?? '…'}</b>
              </div>
              <div className="muted">Today: {new Date(now()).toDateString()}</div>
            </section>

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
            <KanjiDetail content={content} char={screen.char} cardsById={cardsById} onOpenWord={openWord} onOpenKanji={openKanji} />
          ) : (
            !contentError && <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'word' &&
          (content ? (
            <WordDetail content={content} wordId={screen.id} cardsById={cardsById} onOpenKanji={openKanji} />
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
              settings={settings}
              onComplete={onLessonComplete}
            />
          ) : (
            <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'settings' && (
          <SettingsScreen settings={settings} onChange={onSettingChange} />
        )}

        {screen.name === 'review' &&
          (content ? (
            <ReviewScreen
              content={content}
              settings={settings}
              confusions={confusions}
              preferredIds={introducedIds}
              onProgress={loadCounts}
              onFinish={() => {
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
