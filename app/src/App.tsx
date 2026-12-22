import { useEffect, useRef, useState } from 'react'
import { backupFileName, downloadBackupFile, exportBackup, importBackup, parseBackup } from './backup/backup'
import { loadContent } from './content/content'
import type { Content } from './content/types'
import { db, type Card, type OptionShow } from './db/db'
import { DevPanel } from './dev/DevPanel'
import { now } from './lib/clock'
import { currentLevel } from './content/browseLogic'
import type { Level, SequenceItem } from './content/types'
import { lessonsLeft, levelCompletionPct } from './lessons/lessonMath'
import { ensureSeededKnown, seedKnownItems } from './lessons/seedKnown'
import { effectiveConfusionWeight, selectNextLesson } from './lessons/lessonSession'
import { BrowseScreen } from './screens/BrowseScreen'
import { KanjiDetail, WordDetail } from './screens/DetailScreens'
import { LessonScreen, type LessonResult } from './screens/LessonScreen'
import { LeechScreen, PairsScreen, SuspendedScreen } from './screens/ManageScreens'
import { ReviewScreen } from './screens/ReviewScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { StatsScreen } from './screens/StatsScreen'
import { DEFAULT_SETTINGS, loadSettings, type AppSettings } from './settings/settings'
import { leechOutcome, sweepLeeches } from './srs/leech'
import { scheduleCard } from './srs/schedule'
import { ensureVoices, primeSpeech, primeSpeechForText } from './lib/speech'
import { speechTextForItem } from './lib/itemSpeech'
import { confusionDetailsByItem, confusionPairKey, type ConfusionDetail } from './lib/confusions'
import { incrementOptionShows } from './lib/optionShows'
import {
  cardDirection,
  cardItemId,
  isReverseCardId,
  isReviewableCard,
  itemTypeOfCard,
  makeReverseCard,
  reverseCardId,
  shouldCreateReverseCard,
} from './lib/cards'
import { summarizeActivity, summarizeCards, type ActivityStats, type ProgressStats } from './lib/stats'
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
  | { name: 'suspended' }
  | { name: 'leeches' }
  | { name: 'pairs' }
  | { name: 'stats' }

export default function App() {
  const [stack, setStack] = useState<Screen[]>([{ name: 'home' }])
  const [content, setContent] = useState<Content | null>(null)
  const [contentError, setContentError] = useState('')
  const [stats, setStats] = useState<ProgressStats>({
    kanjiKnown: 0, kanjiLearning: 0, wordsKnown: 0, wordsLearning: 0,
  })
  const [activity, setActivity] = useState<ActivityStats>({
    dueLaterToday: 0,
    dueTomorrow: 0,
    retentionPct: null,
  })
  const [toast, setToast] = useState<{ itemType: 'kanji' | 'word'; id: string; wasSuspended: boolean } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [dueCount, setDueCount] = useState<number | null>(null)
  const [introducedIds, setIntroducedIds] = useState<ReadonlySet<string>>(new Set())
  const [suspendedIds, setSuspendedIds] = useState<ReadonlySet<string>>(new Set())
  const [cardsById, setCardsById] = useState<Map<string, Card>>(new Map())
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const autoBackupAttemptedRef = useRef<string | null>(null)
  const [confusions, setConfusions] = useState<Map<string, number>>(new Map())
  const [confusionDetails, setConfusionDetails] = useState<{
    forward: Map<string, ConfusionDetail[]>
    reverse: Map<string, ConfusionDetail[]>
  }>({ forward: new Map(), reverse: new Map() })
  const [dbPairKeys, setDbPairKeys] = useState<Set<string>>(new Set())
  const [definitionEdits, setDefinitionEdits] = useState<Map<string, string[]>>(new Map())
  // Once seeded, the DB pair list is authoritative (removals stick);
  // before seeding, fall back to content pairs.
  const combinedPairs = settings.pairsSeeded
    ? dbPairKeys
    : new Set<string>([...(content?.confusablePairs ?? []), ...dbPairKeys])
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
    db.cards.toArray().then((cards) => {
      setStats(summarizeCards(cards))
      const nowMs = now()
      db.reviewLogs.toArray().then((logs) => setActivity(summarizeActivity(cards, logs, nowMs)))
      // Introduced = has FSRS progress (placeholder suspended cards don't count).
      // Item-level sets dedupe reverse cards (#reverse) to their item id.
      setIntroducedIds(
        new Set(
          cards
            .filter((c) => c.fsrs != null || c.learnedAt > 0)
            .map((c) => cardItemId(c.id)),
        ),
      )
      setCardsById(new Map(cards.map((c) => [c.id, c])))
      // Level/lesson gating is forward-based: suspending a reverse card does
      // not remove the item from its level progress.
      setSuspendedIds(
        new Set(
          cards
            .filter((c) => c.suspended && !isReverseCardId(c.id))
            .map((c) => cardItemId(c.id)),
        ),
      )
      setDueCount(cards.filter((c) => isReviewableCard(c) && c.due <= nowMs).length)
    })
    db.excludedPairs.toArray().then((rows) => setDbPairKeys(new Set(rows.map((r) => r.id))))
  }

  // Refresh counts when returning to Home or when the app becomes visible again
  // (iOS may resume this page days later with stale state).
  useEffect(() => {
    if (screen.name === 'home') loadCounts()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen.name])

  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) loadCounts()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Seed built-in confusable pairs into the DB (removable in-app after that);
  // re-seed missing pairs when the shipped content set grows (new pairs only —
  // the seeded version is the content pair count at last seeding).
  useEffect(() => {
    if (!content || content.confusablePairs.size === 0) return
    ;(async () => {
      const versionRow = await db.settings.get('seededPairsVersion')
      const version = typeof versionRow?.value === 'number' ? versionRow.value : 0
      if (version >= content.confusablePairs.size) return
      const existing = new Set((await db.excludedPairs.toArray()).map((r) => r.id))
      const t = now()
      const missing = [...content.confusablePairs]
        .filter((key) => !existing.has(key))
        .map((key) => {
          const [aId, bId] = key.split('|')
          return { id: key, aId, bId, source: 'builtin' as const, createdAt: t }
        })
      await db.transaction('rw', db.excludedPairs, db.settings, async () => {
        if (missing.length > 0) await db.excludedPairs.bulkPut(missing)
        await db.settings.put({ key: 'seededPairs', value: true })
        await db.settings.put({ key: 'seededPairsVersion', value: content.confusablePairs.size })
      })
      setDbPairKeys((prev) => new Set([...prev, ...missing.map((r) => r.id)]))
      setSettings((s) => ({ ...s, pairsSeeded: true }))
    })()
  }, [content])

  // Keep leech flags/auto-suspension in sync with settings + imported data
  useEffect(() => {
    sweepLeeches(db, settings).then((changed) => {
      if (changed > 0) loadCounts()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.leechThreshold, settings.leechAutoSuspend, tick])

  // Start loading voices early. No priming utterance on arbitrary taps: speech
  // is unlocked by the actual utterance when a gesture triggers it, and the
  // quiet primer only runs when autoplay is on (e.g. Review, whose first card
  // is fetched asynchronously after the tap).
  useEffect(() => {
    ensureVoices()
  }, [])

  /**
   * Present the backup download (iOS intercepts it with a preview the user
   * saves manually, overwriting kanji-latest.json) when the auto-backup
   * interval has elapsed since the last save. Called only at lesson
   * completion, which is itself the progress change being backed up.
   */
  async function attemptAutoBackup(): Promise<boolean> {
    if (!settingsLoaded || !settings.autoBackup || settings.autoBackupHours <= 0) return false
    const last = settings.lastExportAt
    const t = now()
    // A lastExportAt in the future (clock skew / dev fake-date) counts as elapsed.
    if (last != null && t >= last && t - last < settings.autoBackupHours * 3_600_000) return false
    const key = String(last)
    if (autoBackupAttemptedRef.current === key) return false
    autoBackupAttemptedRef.current = key
    try {
      await downloadBackupFile(db)
      await db.settings.put({ key: 'lastExportAt', value: t })
      setSettings((s) => ({ ...s, lastExportAt: t }))
      // Guard must never equal a future attempt's key (String(lastExportAt))
      autoBackupAttemptedRef.current = `${key}:done:${t}`
      return true
    } catch {
      return false // manual Export remains the fallback
    }
  }

  useEffect(() => {
    navigator.storage?.persist?.()
    loadSettings(db).then((s) => {
      setSettings(s)
      setSettingsLoaded(true)
    })
    Promise.all([db.confusions.toArray(), db.optionShows.toArray()]).then(([rows, shows]) => {
      const m = new Map<string, number>()
      for (const r of rows) {
        m.set(
          confusionPairKey(r.targetId, r.pickedId, r.direction ?? 'forward'),
          effectiveConfusionWeight(r.count, r.streak ?? 0),
        )
      }
      setConfusions(m)
      setConfusionDetails({
        forward: confusionDetailsByItem(rows, shows, 'forward'),
        reverse: confusionDetailsByItem(rows, shows, 'reverse'),
      })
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
      const d = backup.data
      const preview = `Cards: ${d.cards.length}\nDefinition edits: ${d.definitionEdits.length}\nReview history: ${d.reviewLogs.length}`
      if (!confirm(`Replace all current progress with the backup from ${backup.exportedAt}?\n\n${preview}`)) return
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
  const levelPct =
    content && homeLevel ? levelCompletionPct(content.sequence, homeLevel, introducedIds, suspendedIds) : null

  function startLesson() {
    if (!content) return
    const level = currentLevel(content.sequence, introducedIds, suspendedIds)
    const items = selectNextLesson(content.sequence[level], introducedIds, suspendedIds)
    // Speak the first teach item synchronously in the tap handler: iOS only
    // plays speech triggered directly inside a user gesture on first use.
    if (settings.audioAutoplay && items[0]) {
      const txt = speechTextForItem(content, items[0])
      if (txt) primeSpeechForText(txt)
    }
    push({ name: 'lesson', items })
  }

  async function onLessonComplete(results: LessonResult[]) {
    const t = now()
    const cards: Card[] = []
    const newReverses: Card[] = []
    for (const r of results) {
      const targetId = r.itemId ?? r.id
      const direction = r.direction ?? 'forward'
      const existing = cardsById.get(r.id)
      const sched = scheduleCard(existing?.fsrs, r.good ? 'good' : 'again', t)
      const outcome = leechOutcome(sched.fsrs, existing?.suspended ?? false, settings)
      const itemType = targetId.startsWith('kanji:') ? 'kanji' : 'word'
      cards.push({
        id: r.id,
        itemType,
        itemId: targetId.slice(targetId.indexOf(':') + 1),
        ...(direction === 'reverse' ? { direction: 'reverse' as const } : {}),
        due: sched.due,
        fsrs: sched.fsrs,
        suspended: outcome.suspended,
        leech: outcome.leech,
        learnedAt: existing?.learnedAt ?? t,
      } as Card)
      if (
        shouldCreateReverseCard(direction, r.good, sched.fsrs) &&
        !cardsById.has(reverseCardId(targetId)) &&
        !newReverses.some((c) => c.id === reverseCardId(targetId))
      ) {
        newReverses.push(makeReverseCard(itemType, targetId, t))
      }
    }
    await db.transaction('rw', db.cards, db.confusions, db.reviewLogs, db.optionShows, async () => {
      const rows = await db.confusions.toArray()
      const prevByKey = new Map(rows.map((r) => [r.id, r]))
      const byKey = new Map(rows.map((r) => [r.id, { ...r }]))
      for (const r of results) {
        const targetId = r.itemId ?? r.id
        const direction = r.direction ?? 'forward'
        for (const picked of r.wrongPicks) {
          const key = confusionPairKey(targetId, picked, direction)
          const prev = byKey.get(key)
          byKey.set(key, {
            id: key,
            targetId,
            pickedId: picked,
            ...(direction === 'reverse' ? { direction: 'reverse' as const } : {}),
            count: (prev?.count ?? 0) + 1,
            lastAt: t,
            streak: 0,
          })
        }
        if (r.good) {
          for (const row of byKey.values()) {
            if (row.targetId === targetId && (row.direction ?? 'forward') === direction) {
              row.streak = (row.streak ?? 0) + 1
            }
          }
        }
      }
      await db.cards.bulkPut([...cards, ...newReverses])
      await db.confusions.bulkPut([...byKey.values()])
      await db.reviewLogs.bulkAdd(
        results.map((r) => ({
          cardId: r.id,
          rating: r.good ? ('good' as const) : ('again' as const),
          wrongPicks: r.wrongPicks,
          timestamp: t,
        })),
      )
      // Option appearance counters (including lesson-only items, which start
      // with no prior confusion rows).
      const existingShows = new Map<string, OptionShow>()
      for (const row of await db.optionShows.toArray()) existingShows.set(row.id, row)
      const updatedShows: OptionShow[] = []
      for (const r of results) {
        const targetId = r.itemId ?? r.id
        const direction = r.direction ?? 'forward'
        const updates = incrementOptionShows(
          existingShows,
          targetId,
          r.shownIds ?? [],
          t,
          (optionId) =>
            prevByKey.get(confusionPairKey(targetId, optionId, direction))?.count ?? 0,
          direction,
        )
        for (const u of updates) {
          existingShows.set(u.id, u)
          updatedShows.push(u)
        }
      }
      if (updatedShows.length > 0) await db.optionShows.bulkPut(updatedShows)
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

  async function setSuspended(itemType: 'kanji' | 'word', id: string, suspended: boolean) {
    const existing = await db.cards.get(id)
    if (existing) {
      await db.cards.put({ ...existing, suspended })
    } else if (suspended) {
      const itemId = cardItemId(id)
      const direction = cardDirection(id)
      await db.cards.put({
        id,
        itemType,
        itemId: itemId.slice(itemId.indexOf(':') + 1),
        ...(direction === 'reverse' ? { direction: 'reverse' as const } : {}),
        due: now(),
        fsrs: null,
        suspended: true,
        leech: false,
        learnedAt: 0,
      })
    }
    loadCounts()
  }

  /** Suspend/unsuspend one card (forward or reverse) from a detail page. */
  async function handleToggleCardSuspend(cardId: string) {
    const existing = await db.cards.get(cardId)
    await setSuspended(itemTypeOfCard(cardId), cardId, !existing?.suspended)
  }

  function showSuspendToast(itemType: 'kanji' | 'word', id: string, wasSuspended: boolean) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ itemType, id, wasSuspended })
    toastTimerRef.current = setTimeout(() => setToast(null), 6000)
  }

  /** Suspend from a quiz (with undo toast). */
  async function suspendWithUndo(itemType: 'kanji' | 'word', id: string) {
    const existing = await db.cards.get(id)
    const wasSuspended = existing?.suspended ?? false
    await setSuspended(itemType, id, true)
    showSuspendToast(itemType, id, wasSuspended)
  }

  async function handleResetCard(id: string, label: string) {
    const msg =
      cardDirection(id) === 'reverse'
        ? `Reset recall progress for ${label}? It will be recreated the next time Recognize schedules an interval of 28+ days.`
        : `Reset recognize progress for ${label}? It becomes new again and will be re-taught in a lesson.`
    if (!confirm(msg)) return
    await db.cards.delete(id)
    loadCounts()
  }

  async function handleMarkLevelKnown(level: Level) {
    if (!content) return
    const items = content.sequence[level].filter((it) => !cardsById.has(it.id))
    if (items.length === 0) return
    if (!confirm(`Mark ${items.length} items in ${level.toUpperCase()} as known (30-day interval, due dates spread ≤20/day)?`)) return
    await seedKnownItems(db, items, now())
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
            <div className="home-header">
              <h1>
                漢字 {__APP_VARIANT__ === 'dev' && <span className="dev-tag">DEV</span>}
              </h1>
              <span className="header-actions">
                <button
                  className="gear-button"
                  aria-label="Statistics"
                  onClick={() => push({ name: 'stats' })}
                >
                  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 20v-8M12 20V5M18 20v-11" />
                  </svg>
                </button>
                <button
                  className="gear-button"
                  aria-label="Settings"
                  onClick={() => push({ name: 'settings' })}
                >
                  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                </button>
              </span>
            </div>

            <section className="card">
              <button className="big-button" disabled={!content} onClick={startLesson}>
                New Lesson
                {lessonsRemaining != null && homeLevel
                  ? ` (${lessonsRemaining} left in ${homeLevel.toUpperCase()}${levelPct != null ? ` · ${levelPct}%` : ''})`
                  : ''}
              </button>
              <button
                className="big-button"
                disabled={!content}
                onClick={() => {
                  if (settings.audioAutoplay) primeSpeech()
                  push({ name: 'review' })
                }}
              >
                Review{dueCount != null && dueCount > 0 ? ` (${dueCount} due)` : ''}
              </button>
            </section>

            <section className="card">
              <div>
                Kanji known: <b data-testid="kanji-known">{stats.kanjiKnown}</b> ({stats.kanjiLearning} learning)
              </div>
              <div>
                Words known: <b data-testid="words-known">{stats.wordsKnown}</b> ({stats.wordsLearning} learning)
              </div>
              <div className="muted">
                Due later today: {activity.dueLaterToday} · Due tomorrow: {activity.dueTomorrow}
                {activity.retentionPct != null ? ` · Retention (30d): ${activity.retentionPct}%` : ''}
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
              <label className="button secondary">
                Verify a backup file…
                <input
                  type="file"
                  accept="application/json,.json"
                  hidden
                  data-testid="verify-input"
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    try {
                      const b = parseBackup(await f.text())
                      setMessage(
                        `Backup file from ${new Date(b.exportedAt).toLocaleString()} · ${b.data.cards.length} cards · ${b.data.reviewLogs.length} reviews`,
                      )
                    } catch {
                      setMessage('That file is not a valid Kanji backup.')
                    }
                  }}
                />
              </label>
              {message && (
                <p className="muted" data-testid="message">
                  {message}
                </p>
              )}
            </section>

            {showDev && <DevPanel onChange={refresh} onSimulateAutoBackup={attemptAutoBackup} />}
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
              meaningOverrides={definitionEdits}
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
              onToggleCardSuspend={handleToggleCardSuspend}
              excludedPairKeys={combinedPairs}
              onExcludePair={handleExcludePair}
              meaningOverrides={definitionEdits}
              onSaveDefinitions={handleSaveDefinitions}
              onResetDefinitions={handleResetDefinitions}
              onResetCard={handleResetCard}
              onOpenWord={openWord}
              onOpenKanji={openKanji}
              confusionDetailsForward={confusionDetails.forward.get(`kanji:${screen.char}`)}
              confusionDetailsReverse={confusionDetails.reverse.get(`kanji:${screen.char}`)}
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
              onToggleCardSuspend={handleToggleCardSuspend}
              excludedPairKeys={combinedPairs}
              onExcludePair={handleExcludePair}
              meaningOverrides={definitionEdits}
              onSaveDefinitions={handleSaveDefinitions}
              onResetDefinitions={handleResetDefinitions}
              onResetCard={handleResetCard}
              onOpenKanji={openKanji}
              onOpenWord={openWord}
              confusionDetailsForward={confusionDetails.forward.get(screen.id)}
              confusionDetailsReverse={confusionDetails.reverse.get(screen.id)}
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
              onSuspendItem={(item) => suspendWithUndo(item.type, item.id)}
            />
          ) : (
            <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'stats' &&
          (content ? (
            <StatsScreen
              content={content}
              onOpenItem={(id) =>
                id.startsWith('kanji:')
                  ? openKanji(id.slice('kanji:'.length))
                  : openWord(id)
              }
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
            onMarkLevelKnown={handleMarkLevelKnown}
          />
        )}

        {screen.name === 'suspended' &&
          (content ? (
            <SuspendedScreen
              content={content}
              meaningOverrides={definitionEdits}
              onOpenKanji={openKanji}
              onOpenWord={openWord}
              onChanged={refresh}
            />
          ) : (
            <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'leeches' &&
          (content ? (
            <LeechScreen
              content={content}
              meaningOverrides={definitionEdits}
              onOpenKanji={openKanji}
              onOpenWord={openWord}
              onChanged={refresh}
            />
          ) : (
            <p className="muted">Loading dictionary…</p>
          ))}

        {screen.name === 'pairs' &&
          (content ? (
            <PairsScreen content={content} meaningOverrides={definitionEdits} onChanged={refresh} />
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
              onSuspended={(cardId) =>
                showSuspendToast(itemTypeOfCard(cardId), cardId, false)
              }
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

      {toast && (
        <div className="toast" role="status">
          <span>Suspended</span>
          <button
            className="toast-undo"
            onClick={async () => {
              await setSuspended(toast.itemType, toast.id, toast.wasSuspended)
              setToast(null)
            }}
          >
            Undo
          </button>
        </div>
      )}

      <nav className="tabbar">
        {(
          [
            ['home', 'Home'],
            ['browse', 'Browse'],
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
