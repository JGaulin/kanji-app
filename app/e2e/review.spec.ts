import { expect, test } from '@playwright/test'

test('settings: review limit defaults to 50, steps by 10, persists', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('review-limit-value')).toHaveText('50')
  await page.getByRole('button', { name: 'Increase Review session limit' }).click()
  await expect(page.getByTestId('review-limit-value')).toHaveText('60')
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
