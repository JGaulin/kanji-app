import { expect, test } from '@playwright/test'

test.use({ colorScheme: 'dark' })

test('dark mode: home renders with dark scheme', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toContainText('漢字')
  await expect(page.getByRole('button', { name: /New Lesson/ })).toBeVisible()
  const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
  expect(scheme).toContain('dark')
})
