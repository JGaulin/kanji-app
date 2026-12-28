import { expect, test, type Page } from '@playwright/test'

async function storedReviewLimit(page: Page): Promise<number | undefined> {
  return page.evaluate(
    () =>
      new Promise<number | undefined>((resolve, reject) => {
        const req = indexedDB.open('kanji-app')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction('settings', 'readonly')
          const get = tx.objectStore('settings').get('reviewLimit')
          get.onsuccess = () => {
            db.close()
            resolve((get.result as { value?: number } | undefined)?.value)
          }
          get.onerror = () => reject(get.error)
        }
      }),
  )
}

test('settings: review limit defaults to 50, steps by 10, persists', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('review-limit-value')).toHaveText('50')
  await page.getByRole('button', { name: 'Increase Review session limit' }).click()
  await expect(page.getByTestId('review-limit-value')).toHaveText('60')
  // Let the async IndexedDB write commit before reloading immediately.
  await expect.poll(() => storedReviewLimit(page)).toBe(60)
  await page.reload()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('review-limit-value')).toHaveText('60')
})

test('overdue kanji and word cards both appear in review', async ({ page }) => {
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  const dueCard = (id: string, itemType: string, itemId: string, due: number) => ({
    id, itemType, itemId, due,
    fsrs: { state: 2, stability: 30, difficulty: 5, lapses: 0 }, suspended: false, leech: false, learnedAt: 0,
  })
  const backup = {
    app: 'kanji-app', schema: 1, exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [
        dueCard('kanji:日', 'kanji', '日', 1000),
        dueCard('word:831bd5addd', 'word', '831bd5addd', 2000),
      ],
      reviewLogs: [], confusions: [], definitionEdits: [], settings: [], excludedPairs: [],
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')
  await expect(page.getByRole('button', { name: /Review \(2 due\)/ })).toBeVisible()
  await page.getByRole('button', { name: /Review \(2 due\)/ }).click()
  await expect(page.getByTestId('lesson-quiz')).toBeVisible()
  // most-overdue first: the kanji card (due 1000) is the first prompt
  await expect(page.locator('.prompt-stage')).toContainText('日')
})

test('review: seeded N5 due cards form a session; answering reschedules', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: /Review \(13 due\)/ })).toBeVisible()
  await page.getByRole('button', { name: /Review \(13 due\)/ }).click()
  await expect(page.getByTestId('lesson-quiz')).toBeVisible()

  const right = page.locator('.quiz-option.right')
  for (let attempt = 0; attempt < 6 && (await right.count()) === 0; attempt++) {
    await page.locator('.quiz-option:enabled').first().click()
  }
  await expect(right).toBeVisible()
  // auto-advance wraps to the next due card
  await expect(page.locator('[data-testid="lesson-quiz"] > p').first()).toContainText('12 left', {
    timeout: 5000,
  })

  await page.getByRole('button', { name: '← Back' }).click()
  await expect(page.getByRole('button', { name: /Review \(12 due\)/ })).toBeVisible()
})

test('review empty state: shows later-today count with time until next', async ({ page }) => {
  await page.goto('/')
  page.once('dialog', (d) => d.accept())
  const t = Date.now()
  const d = new Date(t)
  const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
  // Due later today, with enough margin that the test cannot cross midnight.
  const due = t + Math.min(90 * 60_000, Math.floor((midnight - t) / 2))
  const backup = {
    app: 'kanji-app',
    schema: 1,
    exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [
        {
          id: 'kanji:日',
          itemType: 'kanji',
          itemId: '日',
          due,
          fsrs: {
            state: 2,
            stability: 30,
            difficulty: 5,
            lapses: 0,
            reps: 5,
            due,
            last_review: t - 86_400_000,
            elapsed_days: 1,
            scheduled_days: 30,
          },
          suspended: false,
          leech: false,
          learnedAt: 0,
        },
      ],
      reviewLogs: [],
      confusions: [],
      optionShows: [],
      definitionEdits: [],
      settings: [],
      excludedPairs: [],
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await expect(page.getByTestId('due-later-today')).toHaveText(
    /^1 due later today \(next in \d+[mh]\)\.$/,
  )
})

test('review prompt: long words stay one line and fit inside the app on wide windows', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  page.once('dialog', (d) => d.accept())
  const due = 1000
  const backup = {
    app: 'kanji-app',
    schema: 1,
    exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [
        {
          id: 'word:7225b79db5',
          itemType: 'word',
          itemId: '7225b79db5',
          due,
          fsrs: {
            state: 2,
            stability: 30,
            difficulty: 5,
            lapses: 0,
            reps: 5,
            due,
            last_review: Date.now() - 86_400_000,
            elapsed_days: 1,
            scheduled_days: 30,
          },
          suspended: false,
          leech: false,
          learnedAt: 0,
        },
      ],
      reviewLogs: [],
      confusions: [],
      optionShows: [],
      definitionEdits: [],
      settings: [],
      excludedPairs: [],
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')
  await page.getByRole('button', { name: /Review \(1 due\)/ }).click()
  const prompt = page.locator('.prompt-stage .detail-word')
  await expect(prompt).toContainText('こえる')
  const info = await prompt.evaluate((el) => {
    const cs = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    const stage = document.querySelector('.prompt-stage')!.getBoundingClientRect()
    const listen = document.querySelector('.quiz-listen-row')!.getBoundingClientRect()
    return {
      fontSize: parseFloat(cs.fontSize),
      lineHeight: parseFloat(cs.lineHeight),
      height: rect.height,
      right: rect.right,
      bottom: rect.bottom,
      stageRight: stage.right,
      listenTop: listen.top,
    }
  })
  // 4-char word: 72% of the 532px app content = 383px total => ~95.8px per glyph.
  expect(info.fontSize).toBeGreaterThan(90)
  expect(info.fontSize).toBeLessThan(100)
  // One line (ruby makes it ~1.45× line-height) and fully inside the stage.
  expect(info.height).toBeLessThan(info.lineHeight * 1.8)
  expect(info.right).toBeLessThanOrEqual(info.stageRight + 1)
  expect(info.bottom).toBeLessThanOrEqual(info.listenTop + 1)
})

async function importLearnAheadBackup(page: import('@playwright/test').Page, dueInMs: number) {
  await page.goto('/')
  page.once('dialog', (d) => d.accept())
  const t = Date.now()
  const due = t + dueInMs
  const backup = {
    app: 'kanji-app',
    schema: 1,
    exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [
        {
          id: 'kanji:日',
          itemType: 'kanji',
          itemId: '日',
          due,
          fsrs: {
            state: 1,
            stability: 2,
            difficulty: 5,
            lapses: 0,
            reps: 1,
            due,
            last_review: t - 600_000,
            elapsed_days: 0,
            scheduled_days: 0,
          },
          suspended: false,
          leech: false,
          learnedAt: t - 3_600_000,
        },
      ],
      reviewLogs: [],
      confusions: [],
      optionShows: [],
      definitionEdits: [],
      settings: [],
      excludedPairs: [],
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')
}

test('learn ahead: card due in 5 minutes starts a review session (default 10m)', async ({ page }) => {
  await importLearnAheadBackup(page, 5 * 60_000)
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await expect(page.locator('.prompt-stage')).toContainText('日')
})

test('learn ahead: card due in 12 minutes waits until the window is widened', async ({ page }) => {
  await importLearnAheadBackup(page, 12 * 60_000)
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await expect(page.getByTestId('due-later-today')).toHaveText(
    /^1 due later today \(next in 1[12]m\)\.$/,
  )
  await page.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('learn-ahead-value')).toHaveText('10')
  await page.getByRole('button', { name: 'Increase Learn ahead (minutes)' }).click()
  await expect(page.getByTestId('learn-ahead-value')).toHaveText('15')
  await page.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await expect(page.locator('.prompt-stage')).toContainText('日')
})

test('day snap: a Good review landing >=1 day out is due at local midnight', async ({ page }) => {
  await page.goto('/')
  page.once('dialog', (d) => d.accept())
  const t = Date.now()
  const backup = {
    app: 'kanji-app',
    schema: 1,
    exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [
        {
          id: 'kanji:日',
          itemType: 'kanji',
          itemId: '日',
          due: 1000,
          fsrs: {
            state: 2,
            stability: 1,
            difficulty: 5,
            lapses: 0,
            reps: 1,
            due: 1000,
            last_review: t - 86_400_000,
            elapsed_days: 1,
            scheduled_days: 1,
          },
          suspended: false,
          leech: false,
          learnedAt: t - 2 * 86_400_000,
        },
      ],
      reviewLogs: [],
      confusions: [],
      optionShows: [],
      definitionEdits: [],
      settings: [],
      excludedPairs: [],
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')
  await page.getByRole('button', { name: /Review \(1 due\)/ }).click()
  await page.locator('.quiz-option:enabled').filter({ hasText: /^day · sun/ }).click()
  await expect(page.getByTestId('review-done')).toBeVisible()
  const due = await page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const req = indexedDB.open('kanji-app')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction('cards', 'readonly')
          const get = tx.objectStore('cards').get('kanji:日')
          get.onsuccess = () => {
            db.close()
            resolve((get.result as { due: number }).due)
          }
          get.onerror = () => reject(get.error)
        }
      }),
  )
  const d = new Date(due)
  expect(d.getHours()).toBe(0)
  expect(d.getMinutes()).toBe(0)
  expect(d.getSeconds()).toBe(0)
  expect(due).toBeGreaterThan(Date.now() + 86_400_000)
})
