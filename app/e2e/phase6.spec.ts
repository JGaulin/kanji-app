import { expect, test } from '@playwright/test'

test('definition editing: save custom wording, then reset to dictionary', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('card-count')).toHaveText('390')
  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('browse-search').fill('日本')
  await page.getByRole('button', { name: 'Words' }).click()
  await page.locator('button.word-row').filter({ hasText: 'にっぽん' }).first().click()
  await expect(page.locator('.detail-word')).toBeVisible()

  await page.getByRole('button', { name: 'Edit definitions' }).click()
  await page.getByTestId('definition-editor').fill('Japan (country)')
  await page.getByRole('button', { name: 'Save definitions' }).click()
  await expect(page.getByText('Japan (country)')).toBeVisible()

  await page.getByRole('button', { name: 'Reset to dictionary' }).click()
  await expect(page.getByText('Japan', { exact: true })).toBeVisible()
  await expect(page.getByText('Japan (country)')).toHaveCount(0)
})

test('auto-backup: starting a lesson when never backed up downloads kanji-latest.json', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('card-count')).toHaveText('390')
  const downloadPromise = page.waitForEvent('download', { timeout: 10000 })
  await page.getByRole('button', { name: /New Lesson/ }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('kanji-latest.json')
})

test('backup reminder: shown when stale (auto-backup off), clears after manual export', async ({ page }) => {
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  const backup = {
    app: 'kanji-app', schema: 1, exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [], reviewLogs: [], confusions: [], definitionEdits: [], excludedPairs: [],
      settings: [
        { key: 'autoBackup', value: false },
        { key: 'lastExportAt', value: 0 },
        { key: 'backupReminderDays', value: 2 },
      ],
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')
  const banner = page.getByTestId('backup-banner')
  await expect(banner).toBeVisible()
  await banner.getByRole('button', { name: 'Export backup' }).click()
  await expect(banner).toHaveCount(0)
})
