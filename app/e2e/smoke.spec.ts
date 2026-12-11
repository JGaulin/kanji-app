import { expect, test } from '@playwright/test'

test('app loads and shows the home screen', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toContainText('漢字')
  // first launch seeds all 390 N5 items as known
  await expect(page.getByTestId('words-known')).toHaveText('304')
})

test('importing a backup restores progress', async ({ page }) => {
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  const backup = {
    app: 'kanji-app',
    schema: 1,
    exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [{ id: 'word:1', itemType: 'word', itemId: '1', due: 0, fsrs: null, suspended: false, leech: false, learnedAt: 0 }],
      reviewLogs: [],
      confusions: [],
      definitionEdits: [],
      settings: [],
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')
  // the imported card has no FSRS progress, so it counts as neither known nor learning
  await expect(page.getByTestId('words-known')).toHaveText('0')
})
