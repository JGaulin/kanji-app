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

test('backup reminder: shown when never exported, clears after export', async ({ page }) => {
  await page.goto('/')
  const banner = page.getByTestId('backup-banner')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('haven\'t exported')
  await banner.getByRole('button', { name: 'Export backup' }).click()
  await expect(banner).toHaveCount(0)
})
