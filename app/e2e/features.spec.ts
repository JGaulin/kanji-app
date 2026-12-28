import { expect, test, type Page } from '@playwright/test'

async function readStore<T = Record<string, unknown>>(page: Page, store: string): Promise<T[]> {
  return (await page.evaluate(
    (name) =>
      new Promise<unknown[]>((resolve, reject) => {
        const req = indexedDB.open('kanji-app')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction(name, 'readonly')
          const all = tx.objectStore(name).getAll()
          all.onsuccess = () => {
            db.close()
            resolve(all.result)
          }
          all.onerror = () => reject(all.error)
        }
      }),
    store,
  )) as T[]
}

async function importBackup(
  page: Page,
  data: Partial<Record<string, unknown[]>>,
): Promise<void> {
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  const backup = {
    app: 'kanji-app',
    schema: 1,
    exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [],
      reviewLogs: [],
      confusions: [],
      definitionEdits: [],
      settings: [],
      excludedPairs: [],
      ...data,
    },
  }
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')
}

const card = (id: string, itemType: 'kanji' | 'word', itemId: string, due: number) => ({
  id,
  itemType,
  itemId,
  due,
  fsrs: { state: 2, stability: 30, difficulty: 5, lapses: 0, last_review: 500 },
  suspended: false,
  leech: false,
  learnedAt: 0,
})

const pairId = (a: string, b: string) => [a, b].sort().join('|')

test('review undo: restores card, log, and confusions; works from the done screen', async ({
  page,
}) => {
  // Low stability + a recent review keep Good below the 28-day reverse-card
  // creation threshold (a long-overdue state 2 card would balloon past 28d).
  const recent = Date.now() - 86_400_000
  const lowFsrs = (due: number) => ({
    state: 2, stability: 2, difficulty: 5, lapses: 0, reps: 1,
    last_review: recent, due, elapsed_days: 1, scheduled_days: 2,
  })
  const dayCard = { ...card('kanji:日', 'kanji', '日', 1000), fsrs: lowFsrs(1000) }
  const wordCard = { ...card('word:831bd5addd', 'word', '831bd5addd', 2000), fsrs: lowFsrs(2000) }
  const seededConfusion = {
    id: pairId('kanji:日', 'kanji:月'),
    targetId: 'kanji:日',
    pickedId: 'kanji:月',
    count: 2,
    lastAt: 500,
    streak: 0,
  }
  await importBackup(page, {
    cards: [dayCard, wordCard],
    confusions: [seededConfusion],
  })

  await expect(page.getByRole('button', { name: /Review \(2 due\)/ })).toBeVisible()
  await page.getByRole('button', { name: /Review \(2 due\)/ }).click()
  await expect(page.locator('.prompt-stage')).toContainText('日')

  // Wrong pick, then the correct option: graded Again.
  const dayRight = page.locator('.quiz-option:enabled').filter({ hasText: /^day · sun/ })
  await expect(dayRight).toHaveCount(1)
  const enabled = page.locator('.quiz-option:enabled')
  const texts = await enabled.allTextContents()
  const wrongIndex = texts.findIndex((t) => !t.trim().startsWith('day · sun'))
  expect(wrongIndex).toBeGreaterThanOrEqual(0)
  await enabled.nth(wrongIndex).click()
  await expect(page.locator('.quiz-option.wrong')).toHaveCount(1)
  await dayRight.click()
  await expect(page.locator('[data-testid="lesson-quiz"] > p').first()).toContainText('1 left')

  expect(await readStore(page, 'reviewLogs')).toHaveLength(1)
  expect(await readStore(page, 'confusions')).not.toEqual([seededConfusion])
  expect(await readStore(page, 'optionShows')).toHaveLength(3)
  const reviewedDay = (await readStore<{ id: string; due: number }>(page, 'cards')).find(
    (c) => c.id === 'kanji:日',
  )
  expect(reviewedDay?.due).not.toBe(1000)

  // Undo goes back to 日 and resets everything that answer changed.
  await page.getByRole('button', { name: 'Undo last' }).click()
  await expect(page.locator('.prompt-stage')).toContainText('日')
  await expect(page.locator('[data-testid="lesson-quiz"] > p').first()).toContainText('2 left')
  expect(await readStore(page, 'reviewLogs')).toHaveLength(0)
  expect(await readStore(page, 'confusions')).toEqual([seededConfusion])
  expect(await readStore(page, 'optionShows')).toHaveLength(0)
  expect((await readStore(page, 'cards')).find((c) => c.id === 'kanji:日')).toEqual(dayCard)

  // Answer both correctly, then undo from the Review complete screen.
  await page.locator('.quiz-option:enabled').filter({ hasText: /^day · sun/ }).click()
  await expect(page.locator('.prompt-stage')).toContainText('日本')
  await page.locator('.quiz-option:enabled').filter({ hasText: /^Japan$/ }).click()
  await expect(page.getByTestId('review-done')).toBeVisible()
  expect(await readStore(page, 'reviewLogs')).toHaveLength(2)

  await page.getByRole('button', { name: 'Undo last review' }).click()
  await expect(page.locator('.prompt-stage')).toContainText('日本')
  await expect(page.locator('[data-testid="lesson-quiz"] > p').first()).toContainText('1 left')
  expect(await readStore(page, 'reviewLogs')).toHaveLength(1)
  expect((await readStore(page, 'cards')).find((c) => c.id === 'word:831bd5addd')).toEqual(
    wordCard,
  )

  await page.locator('.quiz-option:enabled').filter({ hasText: /^Japan$/ }).click()
  await expect(page.getByTestId('review-done')).toContainText('2 reviewed · 2 Good')
})

test('quiz options: append extra definitions that fit on one line without shrinking', async ({
  page,
}) => {
  await importBackup(page, {
    cards: [card('kanji:日', 'kanji', '日', 1000)],
    definitionEdits: [
      { itemKey: 'kanji:日', meanings: ['day', 'sun', 'Japan'], updatedAt: 1 },
    ],
  })
  await page.getByRole('button', { name: /Review \(1 due\)/ }).click()
  const right = page.locator('.quiz-option').filter({ hasText: /^day · sun/ })
  await expect(right).toContainText('day · sun')
  const metrics = await right.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    height: el.getBoundingClientRect().height,
  }))
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1)
  expect(metrics.height).toBeLessThan(60) // single line, same 56px min-height
})

test('quiz options: a long primary definition does not get extra definitions', async ({
  page,
}) => {
  const long = 'an extremely long primary definition that cannot possibly share a line'
  await importBackup(page, {
    cards: [card('kanji:日', 'kanji', '日', 1000)],
    definitionEdits: [{ itemKey: 'kanji:日', meanings: [long, 'sun'], updatedAt: 1 }],
  })
  await page.getByRole('button', { name: /Review \(1 due\)/ }).click()
  const right = page.locator('.quiz-option').filter({ hasText: /^an extremely long/ })
  await expect(right).toHaveText(long)
  await expect(right).not.toContainText('sun')
})

test('detail confusions: lists weighted rows, links to items, excludes pairs', async ({
  page,
}) => {
  const nippon = 'word:831bd5addd'
  const kyoo = 'word:0400a204bd'
  const confusion = (
    targetId: string,
    pickedId: string,
    count: number,
    streak: number,
  ) => ({
    id: pairId(targetId, pickedId),
    targetId,
    pickedId,
    count,
    lastAt: 1000,
    streak,
  })
  await importBackup(page, {
    confusions: [
      confusion('kanji:日', 'kanji:月', 4, 0), // weight 4
      confusion('kanji:日', 'kanji:水', 1, 1), // weight 0.5
      confusion('kanji:日', 'kanji:火', 1, 2), // weight 0.25 -> hidden
      confusion(nippon, 'kanji:日', 2, 0), // weight 2
      confusion(nippon, kyoo, 1, 0), // weight 1
    ],
    optionShows: [
      { id: 'kanji:日|kanji:月', targetId: 'kanji:日', optionId: 'kanji:月', shown: 10, lastAt: 1000 },
    ],
  })

  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('level-n5').click()
  await page.getByTestId('kanji-grid').getByRole('button', { name: '日' }).click()

  const cardEl = page.getByTestId('confusions-card')
  await expect(cardEl).toBeVisible()
  const rows = cardEl.locator('.confusion-row')
  await expect(rows).toHaveCount(3)
  const first = rows.nth(0)
  await expect(first).toContainText('月')
  await expect(first).toContainText('Mixed up 4/10 times')
  await expect(first).toContainText('weight 4')
  await expect(first).toContainText('adds +3 wrong-option score')
  await expect(cardEl).not.toContainText('火')
  const water = rows.filter({ hasText: '水' })
  await expect(water).toContainText('Mixed up 1×') // legacy row: no denominator
  await expect(water).toContainText('halved 1× (1 Good in a row, max 5)')
  await expect(water).toContainText('adds +0.5 wrong-option score')
  // Red tint grows with weight.
  const tint = async (loc: typeof first) =>
    loc.evaluate((el) => getComputedStyle(el).backgroundColor)
  const firstTint = await tint(first)
  const waterTint = await tint(water)
  expect(firstTint).not.toBe(waterTint)
  expect(firstTint).not.toBe('rgba(0, 0, 0, 0)')

  // Row links to the other item's detail.
  await rows.filter({ hasText: '月' }).locator('button.link-row').click()
  await expect(page.locator('.detail-kanji')).toHaveText('月')
  await page.getByRole('button', { name: '← Back' }).click()
  await expect(page.locator('.detail-kanji')).toHaveText('日')

  // One-tap exclude persists in the DB and shows as excluded.
  const moonRow = page
    .getByTestId('confusions-card')
    .locator('.confusion-row')
    .filter({ hasText: '月' })
  await moonRow.getByRole('button', { name: 'Exclude pair' }).click()
  await expect(moonRow).toContainText("Excluded from each other's options ✓")
  const excluded = await readStore<{ id: string; source: string }>(page, 'excludedPairs')
  expect(excluded.some((r) => r.id === pairId('kanji:日', 'kanji:月') && r.source === 'manual')).toBe(
    true,
  )

  // Word detail: confusion rows link to kanji and word details.
  await page.getByTestId('confusions-card').locator('button.link-row').filter({ hasText: '日本' }).click()
  await expect(page.locator('.detail-word')).toHaveText('日本')
  const wordCard = page.getByTestId('confusions-card')
  await expect(wordCard.locator('.confusion-row')).toHaveCount(2)
  await expect(wordCard).toContainText('Mixed up 2×')
  await wordCard.locator('button.link-row').filter({ hasText: '今日' }).click()
  await expect(page.locator('.detail-word')).toHaveText('今日')
})

test('definition edits win in browse rows and search', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('browse-search').fill('日本')
  await page.getByRole('button', { name: 'Words', exact: true }).click()
  await page.locator('button.word-row').filter({ hasText: '日本' }).first().click()
  await page.getByRole('button', { name: 'Edit definitions' }).click()
  await page.getByTestId('definition-editor').fill('Land of the Rising Sun\nJapan')
  await page.getByRole('button', { name: 'Save definitions' }).click()
  await expect(page.locator('.detail-screen')).toContainText('Land of the Rising Sun · Japan')

  await page.getByRole('button', { name: '← Back' }).click()
  await page.getByTestId('browse-search').fill('Rising Sun')
  await page.getByRole('button', { name: 'Words', exact: true }).click()
  const row = page.locator('button.word-row').filter({ hasText: '日本' }).first()
  await expect(row.locator('.word-meaning')).toHaveText('Land of the Rising Sun')

  // Kanji search also uses edited definitions.
  await page.getByTestId('browse-search').fill('')
  await page.getByRole('button', { name: 'Kanji', exact: true }).click()
  await page.getByTestId('level-n5').click()
  await page.getByTestId('kanji-grid').getByRole('button', { name: '日' }).click()
  await page.getByRole('button', { name: 'Edit definitions' }).click()
  await page.getByTestId('definition-editor').fill('sunshine\nsun')
  await page.getByRole('button', { name: 'Save definitions' }).click()
  await page.getByRole('button', { name: '← Back' }).click()
  await page.getByTestId('browse-search').fill('sunshine')
  await expect(
    page.locator('.kanji-grid').getByRole('button', { name: '日', exact: true }),
  ).toBeVisible()
})

test('option appearances: answered quiz increments denominator for shown options', async ({
  page,
}) => {
  await importBackup(page, {
    cards: [card('kanji:日', 'kanji', '日', 1000)],
    // Keep learn-ahead out of this test: the Again reschedule (~10m) would
    // otherwise be pulled straight back into the session instead of finishing.
    settings: [{ key: 'learnAheadMinutes', value: 0 }],
  })
  await page.getByRole('button', { name: /Review \(1 due\)/ }).click()
  await expect(page.locator('.prompt-stage')).toContainText('日')
  const dayRight = page.locator('.quiz-option:enabled').filter({ hasText: /^day · sun/ })
  const enabled = page.locator('.quiz-option:enabled')
  const texts = await enabled.allTextContents()
  const wrongIndex = texts.findIndex((t) => !t.trim().startsWith('day · sun'))
  await enabled.nth(wrongIndex).click()
  await dayRight.click()
  await expect(page.getByTestId('review-done')).toBeVisible({ timeout: 5000 })

  const shows = await readStore<{ id: string; targetId: string; optionId: string; shown: number }>(
    page,
    'optionShows',
  )
  expect(shows).toHaveLength(3)
  expect(shows.every((s) => s.targetId === 'kanji:日' && s.shown === 1)).toBe(true)
  const confusion = (await readStore<{ pickedId: string; count: number }>(page, 'confusions'))[0]
  expect(confusion.count).toBe(1)
  expect(shows.some((s) => s.optionId === confusion.pickedId)).toBe(true)

  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: /New Lesson/ })).toBeVisible()
  await page.getByRole('button', { name: 'Browse' }).click()
  await expect(page.getByTestId('browse-search')).toBeVisible()
  await page.getByTestId('level-n5').click()
  await page.getByTestId('kanji-grid').getByRole('button', { name: '日' }).click()
  await expect(page.getByTestId('confusions-card')).toContainText(
    'Mixed up 1/1 times',
  )
})
