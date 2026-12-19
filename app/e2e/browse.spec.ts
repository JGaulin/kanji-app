import { expect, test } from '@playwright/test'

test('home: New Lesson shows lessons left in current level', async ({ page }) => {
  await page.goto('/')
  // N5 is seeded as known on first launch, so the current level is N4 (613 items -> 154 lessons)
  await expect(page.getByRole('button', { name: /New Lesson \(154 left in N4 · 0%\)/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Review/ })).toBeVisible()
})

test('browse: N5 kanji grid opens detail, words link through', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('level-n5').click()
  const grid = page.getByTestId('kanji-grid')
  await expect(grid.getByRole('button', { name: '日' })).toBeVisible()
  await grid.getByRole('button', { name: '日' }).click()
  await expect(page.locator('.detail-kanji')).toHaveText('日')
  await expect(page.getByText('Meanings')).toBeVisible()
})

test('browse: level switch changes the grid', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('level-n4').click()
  const grid = page.getByTestId('kanji-grid')
  await expect(grid.getByRole('button', { name: '会' })).toBeVisible()
  await expect(grid.getByRole('button', { name: '日' })).toHaveCount(0)
})

test('status coloring: known/settled in browse and detail cross-links', async ({ page }) => {
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  const card = (id: string, itemType: string, itemId: string, fsrs: unknown, leech = false) => ({
    id, itemType, itemId, due: 9999999999999, fsrs, suspended: false, leech, learnedAt: 0,
  })
  const backup = {
    app: 'kanji-app', schema: 1, exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [
        card('kanji:日', 'kanji', '日', { state: 2, stability: 30 }),
        card('kanji:本', 'kanji', '本', { state: 1, stability: 2, lapses: 5 }, true),
        card('word:831bd5addd', 'word', '831bd5addd', { state: 1, stability: 1 }),
      ],
      reviewLogs: [], confusions: [], definitionEdits: [], settings: [],
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')

  await page.getByRole('button', { name: 'Browse' }).click()
  await expect(page.getByRole('button', { name: '← Back' })).toHaveCount(0)
  const grid = page.getByTestId('kanji-grid')
  // stability 30 -> darkest green; stability 2 -> lightest green
  await expect(grid.getByRole('button', { name: '日' })).toHaveClass(/status-known/)
  await expect(grid.getByRole('button', { name: '日' })).toHaveAttribute('style', /rgb\(15, 94, 55\)/)
  const honCell = grid.getByRole('button', { name: '本' })
  // lapses=5 at the default threshold: the leech sweep flags it and auto-suspends it
  await expect(honCell).toHaveClass(/status-leech/)
  await expect(honCell).toHaveClass(/status-suspended/)
  await expect(grid.getByRole('button', { name: '一' })).not.toHaveClass(/status-known/)

  await grid.getByRole('button', { name: '日' }).click()
  const nihonRow = page.locator('button.link-row').filter({ hasText: 'にっぽん' })
  await expect(nihonRow).toHaveClass(/status-known/)
  await expect(nihonRow).toContainText('N3')
  await nihonRow.click()

  const chips = page.locator('.chip')
  await expect(chips.nth(0)).toHaveClass(/status-known/)
  await expect(chips.nth(0)).toContainText('N5')
  await expect(chips.nth(1)).toHaveClass(/status-leech/)
  await expect(page.getByRole('button', { name: 'Listen: にっぽん' })).toBeVisible()

  await page.getByRole('button', { name: '← Back' }).click()
  await expect(page.locator('.detail-kanji')).toHaveText('日')
})

test('browse: global search finds an N3 word from the N5 view', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('browse-search').fill('日本')
  await page.getByRole('button', { name: 'Words' }).click()
  const row = page.getByRole('button').filter({ hasText: '日本' }).first()
  await expect(row).toBeVisible()
  await row.click()
  await expect(page.locator('.detail-word')).toHaveText('日本')
  await expect(page.getByText('にっぽん')).toBeVisible()
})
