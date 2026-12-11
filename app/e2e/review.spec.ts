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
  await expect(page.locator('[data-testid="lesson-quiz"] > p').first()).toContainText('2 reviewed', {
    timeout: 5000,
  })

  await page.getByRole('button', { name: '← Back' }).click()
  await expect(page.getByRole('button', { name: /Review \(12 due\)/ })).toBeVisible()
})
