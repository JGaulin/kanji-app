import { importBackup } from '../backup/backup'
import { loadContent } from '../content/content'
import type { Content } from '../content/types'
import { db } from '../db/db'
import { now, resetClock } from '../lib/clock'
import { buildEverythingScenario, EVERYTHING_SCENARIO_TITLE } from './scenario'

/** Settings marker proving the local DB already holds the Everything sample. */
export const DEV_SCENARIO_MARKER = 'devScenario'

/** Replace the local DB with a freshly built Everything scenario and mark it. */
export async function installEverythingScenario(content: Content): Promise<void> {
  resetClock()
  const backup = buildEverythingScenario(content, now())
  await importBackup(db, backup)
  await db.settings.put({ key: DEV_SCENARIO_MARKER, value: EVERYTHING_SCENARIO_TITLE })
}

/**
 * Mac-browser test lab only (Vite dev server, not the phone DEV variant):
 * preload the Everything scenario when the local DB doesn't have it yet.
 * Refreshing keeps any progress made on top of the scenario.
 */
export async function ensureDevLabScenario(): Promise<void> {
  if (!import.meta.env.DEV || __APP_VARIANT__ === 'dev') return
  try {
    const marker = await db.settings.get(DEV_SCENARIO_MARKER)
    if (marker?.value === EVERYTHING_SCENARIO_TITLE) return
    await installEverythingScenario(await loadContent())
  } catch (e) {
    console.warn('Could not preload the Everything scenario:', e)
  }
}
