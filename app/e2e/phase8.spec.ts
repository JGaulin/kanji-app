import { expect, test } from '@playwright/test'

test('detail reset: resets a seeded kanji back to new', async ({ page }) => {
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  await expect(page.getByTestId('kanji-known')).toHaveText('86')
  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('level-n5').click()
  await page.getByTestId('kanji-grid').getByRole('button', { name: '日' }).click()
  await page.getByRole('button', { name: 'Reset progress' }).click()
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByTestId('kanji-known')).toHaveText('85')
})

test('mark level known: seeds N4 at ≤20/day with 30-day stability', async ({ page }) => {
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  await expect(page.getByTestId('words-known')).toHaveText('304')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Mark N4 known' }).click()
  await expect(page.getByTestId('words-known')).toHaveCount(0) // stats live on Home
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByTestId('words-known')).toHaveText('746')
  await expect(page.getByTestId('kanji-known')).toHaveText('257')
})

test('romaji search finds words', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('browse-search').fill('nippon')
  await page.getByRole('button', { name: 'Words' }).click()
  await expect(page.locator('button.word-row').filter({ hasText: 'にっぽん' }).first()).toBeVisible()
  // alternate pronunciation (にほん) also finds it
  await page.getByTestId('browse-search').fill('nihon')
  await expect(page.locator('button.word-row').filter({ hasText: 'にっぽん' }).first()).toBeVisible()
})

test('statistics page: heatmap, status pie, per-level counts', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('words-known')).toHaveText('304')
  await page.getByRole('button', { name: 'Statistics' }).click()
  await expect(page.getByRole('heading', { name: 'Statistics' })).toBeVisible()
  await expect(page.getByTestId('stats-heatmap').locator('.hm-cell')).toHaveCount(140)
  await expect(page.getByTestId('status-pie')).toBeVisible()
  await expect(page.getByText('Mature:')).toBeVisible()
  await expect(page.getByText('390/390')).toBeVisible() // N5 fully known after seeding
  await expect(page.getByTestId('forecast-chart').locator('.forecast-col')).toHaveCount(30)
  await page.getByTestId('forecast-range-365').click()
  await expect(page.getByTestId('forecast-chart').locator('.forecast-col')).toHaveCount(365)
  await page.getByTestId('forecast-range-all').click()
  await expect(page.getByTestId('forecast-chart').locator('.forecast-col')).toHaveCount(30)
  await page.getByTestId('forecast-chart').locator('.forecast-col').first().click()
  await expect(page.getByTestId('forecast-detail')).toContainText('due now')
  await expect(page.getByTestId('history-chart').locator('.forecast-col')).toHaveCount(30)
  // New history: the initial N5 seeding stamps 390 cards 30 days ago, so the
  // All range (31 days) shows one full-height N5 segment; today shows 0 new.
  await expect(page.getByTestId('new-history').locator('.new-history-col')).toHaveCount(30)
  await page.getByTestId('new-history-range-all').click()
  await expect(page.getByTestId('new-history').locator('.new-history-col')).toHaveCount(31)
  await expect(page.getByTestId('new-history').locator('.new-segment.lvl-n5')).toHaveCount(1)
  await expect(page.getByTestId('new-history-detail')).toContainText('0 new')
  await page.getByTestId('new-history').locator('.new-history-col').filter({ has: page.locator('.new-segment') }).first().click()
  await expect(page.getByTestId('new-history-detail')).toContainText('390 new (N5 390)')
})

test('misclick undo: wrong pick can be undone before answering', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('words-known')).toHaveText('304')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('switch', { name: 'Auto-advance' }).click()
  await page.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: /New Lesson/ }).click()
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Start Quiz' }).click()

  // The first N4 lesson is 間, 上がる, 生きる, 行う. Read the furigana text to
  // know which meaning is correct, then deliberately pick a wrong option.
  const readingToMeaning: Record<string, string> = {
    あいだ: 'space (between)',
    あがる: 'to rise',
    いきる: 'to live',
    おこなう: 'to perform',
  }
  const promptText = (await page.locator('.prompt-stage').textContent()) ?? ''
  const correct = Object.entries(readingToMeaning).find(([reading]) =>
    promptText.includes(reading),
  )?.[1]
  expect(correct).toBeTruthy()
  const options = page.locator('.quiz-option:enabled')
  const labels = (await options.allTextContents()).map((s) => s.trim())
  const wrongIdx = labels.findIndex((t) => t !== correct && !t.startsWith(`${correct} ·`))
  expect(wrongIdx).toBeGreaterThanOrEqual(0)
  await options.nth(wrongIdx).click()

  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true })
  await expect(undoBtn).toBeVisible()
  await undoBtn.click()
  await expect(page.locator('.quiz-option:enabled')).toHaveCount(4)
})

test('settings: auto-backup interval is a days slider and persists', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).click()
  const slider = page.getByTestId('auto-backup-days-slider')
  await expect(slider).toHaveValue('1')
  await slider.evaluate((el) => {
    const input = el as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, '3')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect(page.getByText(/3 days/)).toBeVisible()
  await page.waitForTimeout(500) // let the settings write land before reload
  await page.reload()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('auto-backup-days-slider')).toHaveValue('3')
})

test('verify backup file: reads date/counts without importing', async ({ page }) => {
  await page.goto('/')
  const backup = {
    app: 'kanji-app', schema: 1, exportedAt: '2026-12-01T10:00:00.000Z',
    data: {
      cards: [{}, {}],
      reviewLogs: [{}],
      confusions: [], definitionEdits: [], settings: [], excludedPairs: [],
    },
  }
  await page.getByTestId('verify-input').setInputFiles({
    name: 'kanji-latest.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toContainText('2 cards')
  await expect(page.getByTestId('message')).toContainText('1 reviews')
})

test('import preview: confirmation lists backup contents', async ({ page }) => {
  await page.goto('/')
  let message = ''
  page.on('dialog', (d) => {
    message = d.message()
    d.accept()
  })
  const backup = {
    app: 'kanji-app', schema: 1, exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [{ id: 'word:1', itemType: 'word', itemId: '1', due: 0, fsrs: null, suspended: false, leech: false, learnedAt: 0 }],
      reviewLogs: [], confusions: [], definitionEdits: [], settings: [], excludedPairs: [],
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')
  expect(message).toContain('Cards: 1')
  expect(message).toContain('Definition edits: 0')
})
