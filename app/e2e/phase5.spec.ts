import { expect, test } from '@playwright/test'

test('detail suspend flows through the suspended list', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('card-count')).toHaveText('390')
  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('level-n5').click()
  await page.getByTestId('kanji-grid').getByRole('button', { name: '日' }).click()
  await page.getByRole('button', { name: 'Suspend', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Unsuspend' })).toBeVisible()

  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('button', { name: /Suspended items/ })).toContainText('1')
  await page.getByRole('button', { name: /Suspended items/ }).click()
  await expect(page.locator('.manage-row').first()).toContainText('日')
  await page.getByRole('button', { name: 'Unsuspend' }).click()
  await expect(page.getByText('Nothing suspended.')).toBeVisible()
})

test('pair exclusion: manual pair added and removed (44 built-in seeded)', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('card-count')).toHaveText('390')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('button', { name: /Excluded pairs/ })).toContainText('44')
  await page.getByRole('button', { name: 'Home' }).click()

  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('browse-search').fill('本')
  await page.getByRole('button', { name: 'Words' }).click()
  await page.locator('button.word-row').filter({ hasText: 'ほん' }).first().click()
  await expect(page.locator('.detail-word')).toBeVisible()
  await page.getByRole('button', { name: 'Exclude pair…' }).click()
  await page.getByLabel('Search items to exclude as a pair').fill('日本')
  await page.locator('button.link-row').filter({ hasText: 'にっぽん' }).first().click()

  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('button', { name: /Excluded pairs/ })).toContainText('45')
  await page.getByRole('button', { name: /Excluded pairs/ }).click()
  const row = page.locator('.manage-row').filter({ hasText: '日本' })
  await row.getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible()
  await page.getByRole('button', { name: '← Back' }).click()
  await expect(page.getByRole('button', { name: /Excluded pairs/ })).toContainText('44')
})

test('leech sweep: imported card at 5 lapses is flagged and auto-suspended', async ({ page }) => {
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  const backup = {
    app: 'kanji-app', schema: 1, exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [{
        id: 'kanji:日', itemType: 'kanji', itemId: '日', due: 9999999999999,
        fsrs: { state: 2, stability: 30, lapses: 5 }, suspended: false, leech: false, learnedAt: 0,
      }],
      reviewLogs: [], confusions: [], definitionEdits: [], settings: [], excludedPairs: [],
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('button', { name: /Leeches/ })).toContainText('1')
  await page.getByRole('button', { name: /Leeches/ }).click()
  await expect(page.locator('.manage-row').first()).toContainText('5 lapses')
  await expect(page.locator('.manage-row').first()).toContainText('suspended')
})

test('quiz: Suspend button appears after a wrong pick and skips the item', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('card-count')).toHaveText('390')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('switch', { name: 'Auto-advance' }).click() // manual mode
  await page.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: /New Lesson/ }).click()
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Start Quiz' }).click()

  let suspended = false
  for (let q = 0; q < 4 && !suspended; q++) {
    const suspendBtn = page.getByRole('button', { name: 'Suspend', exact: true })
    await page.locator('.quiz-option:enabled').first().click()
    if (await suspendBtn.isVisible().catch(() => false)) {
      const before = await page.locator('[data-testid="lesson-quiz"] > p').first().textContent()
      await suspendBtn.click()
      await expect.poll(async () => {
        if (await page.getByTestId('lesson-done').isVisible().catch(() => false)) return 'done'
        const now = await page.locator('[data-testid="lesson-quiz"] > p').first().textContent().catch(() => null)
        return now && now !== before ? 'advanced' : 'same'
      }).toMatch(/done|advanced/)
      suspended = true
    } else {
      // first click was correct; move to the next question
      await page.locator('.quiz-next').click()
    }
  }
  expect(suspended).toBe(true)
})
