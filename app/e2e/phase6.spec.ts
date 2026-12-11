import { expect, test } from '@playwright/test'

test('definition editing: save custom wording, then reset to dictionary', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('words-known')).toHaveText('304')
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

test('auto-backup: no download at lesson start; downloads on completion', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('words-known')).toHaveText('304')

  const earlyDownload = page.waitForEvent('download', { timeout: 1500 }).catch(() => null)
  await page.getByRole('button', { name: /New Lesson/ }).click()
  expect(await earlyDownload).toBeNull()
  await expect(page.getByTestId('lesson-teach')).toBeVisible()

  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Start Quiz' }).click()
  for (let q = 0; q < 4; q++) {
    const right = page.locator('.quiz-option.right')
    for (let attempt = 0; attempt < 6 && (await right.count()) === 0; attempt++) {
      await page.locator('.quiz-option:enabled').first().click()
    }
    await expect(right).toBeVisible()
    if (q < 3) {
      await expect(page.locator('[data-testid="lesson-quiz"] > p').first()).toContainText(`${q + 2} / 4`, {
        timeout: 5000,
      })
    }
  }
  await expect(page.getByTestId('lesson-done')).toBeVisible({ timeout: 5000 })
  const downloadPromise = page.waitForEvent('download', { timeout: 10000 })
  await page.getByRole('button', { name: 'Done' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('kanji-latest.json')
})

test('manual export: downloads a dated backup file', async ({ page }) => {
  // Force the download branch (headless WebKit otherwise takes navigator.share)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true })
  })
  await page.goto('/')
  const downloadPromise = page.waitForEvent('download', { timeout: 10000 })
  await page.getByRole('button', { name: 'Export backup' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/kanji-backup-\d{4}-\d{2}-\d{2}\.json/)
})
