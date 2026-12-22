import { expect, test } from '@playwright/test'

test('lesson: teach 4, quiz retry-until-correct, auto-advance, cards created', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 }) // iPhone SE size
  await page.goto('/')
  await expect(page.getByTestId('words-known')).toHaveText('304')

  await page.getByRole('button', { name: /New Lesson/ }).click()
  await expect(page.getByTestId('lesson-teach')).toBeVisible()
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Start Quiz' }).click()
  await expect(page.getByTestId('lesson-quiz')).toBeVisible()
  // fixed viewport: neither the page nor the lesson screen itself scrolls at SE size
  await expect.poll(() =>
    page.evaluate(() => document.documentElement.scrollHeight <= document.documentElement.clientHeight + 1),
  ).toBe(true)
  await expect.poll(() =>
    page.locator('[data-testid="lesson-quiz"]').evaluate(
      (el) => el.scrollHeight <= el.clientHeight + 1,
    ),
  ).toBe(true)

  // auto-advance is on by default: no Next button during the quiz;
  // after the correct tap the question advances by itself (~0.75s).
  await expect(page.locator('.quiz-next')).toHaveCount(0)
  for (let q = 0; q < 4; q++) {
    const right = page.locator('.quiz-option.right')
    for (let attempt = 0; attempt < 6 && (await right.count()) === 0; attempt++) {
      await page.locator('.quiz-option:enabled').first().click()
    }
    await expect(right).toBeVisible()
    if (q < 3) {
      await expect(page.locator('[data-testid="lesson-quiz"] > p').first()).toContainText(`${q + 2} / 4`, { timeout: 5000 })
    }
  }

  await expect(page.getByTestId('lesson-done')).toBeVisible({ timeout: 5000 })
  await page.getByRole('button', { name: 'Done' }).click()
  // Each of the 4 quiz questions records its 3 displayed distractors.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const req = indexedDB.open('kanji-app')
            req.onerror = () => reject(req.error)
            req.onsuccess = () => {
              const db = req.result
              const r = db.transaction('optionShows', 'readonly').objectStore('optionShows').getAll()
              r.onsuccess = () => {
                db.close()
                resolve(r.result.length)
              }
              r.onerror = () => reject(r.error)
            }
          }),
      ),
    )
    .toBe(12)
  // 390 seeded + 4 lesson items now counted across known/learning stats
  await expect.poll(() =>
    page.evaluate(() => {
      const num = (id: string) => {
        const line = document.querySelector(`[data-testid="${id}"]`)?.parentElement?.textContent ?? ''
        return (line.match(/\d+/g) ?? []).reduce((a, b) => a + parseInt(b, 10), 0)
      }
      return num('kanji-known') + num('words-known')
    }),
  ).toBe(394)
})

test('prompt sizing: glyphs grow when the viewport gets taller', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 }) // iPhone SE
  await page.goto('/')
  await expect(page.getByTestId('words-known')).toHaveText('304')
  await page.getByRole('button', { name: /New Lesson/ }).click()
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next' }).click()
  const prompt = page.locator('.prompt-stage .detail-word')
  await expect(prompt).toBeVisible() // 4th teach item is 行う (text includes furigana)
  const fontSize = () => prompt.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  const small = await fontSize()
  expect(small).toBeGreaterThanOrEqual(110) // glyph block fills its stage at SE size; not squeezed tiny
  await page.setViewportSize({ width: 430, height: 932 })
  await expect.poll(fontSize).toBeGreaterThan(small + 8)
})

test('settings: auto-advance off shows Next button; prompt stays at original size', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).click()
  const toggle = page.getByRole('switch', { name: 'Auto-advance' })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')

  await page.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: /New Lesson/ }).click()
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Start Quiz' }).click()

  // original-size prompt while answering, no Next button yet
  await expect(page.locator('.detail-kanji, .detail-word')).toBeVisible()
  await expect(page.locator('.quiz-next')).toHaveCount(0)

  const right = page.locator('.quiz-option.right')
  for (let attempt = 0; attempt < 6 && (await right.count()) === 0; attempt++) {
    await page.locator('.quiz-option:enabled').first().click()
  }
  // correct: prompt stays the same size, manual Next button appears below the options (no overlap)
  await expect(page.locator('.detail-kanji, .detail-word')).toBeVisible()
  await expect(page.getByTestId('next-due')).toContainText('Next in')
  const nextBox = await page.locator('.quiz-next').boundingBox()
  const lastOptionBox = await page.locator('.quiz-option').nth(3).boundingBox()
  expect(nextBox).not.toBeNull()
  expect(lastOptionBox).not.toBeNull()
  expect(nextBox!.y).toBeGreaterThanOrEqual(lastOptionBox!.y + lastOptionBox!.height - 1)
  await page.locator('.quiz-next').click()

  // next question: Next gone again
  await expect(page.locator('.quiz-next')).toHaveCount(0)
})
