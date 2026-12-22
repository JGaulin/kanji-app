import { expect, test, type Page } from '@playwright/test'

const DAY = 86_400_000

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

async function importBackup(page: Page, data: Partial<Record<string, unknown[]>>): Promise<void> {
  await page.goto('/')
  page.once('dialog', (d) => d.accept())
  const backup = {
    app: 'kanji-app',
    schema: 1,
    exportedAt: '2026-12-11T00:00:00.000Z',
    data: {
      cards: [],
      reviewLogs: [],
      confusions: [],
      optionShows: [],
      definitionEdits: [],
      settings: [{ key: 'autoAdvance', value: false }],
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

const forwardCard = (id: string, itemId: string, due: number, fsrsOver: Record<string, unknown> = {}) => ({
  id,
  itemType: id.startsWith('kanji:') ? 'kanji' : 'word',
  itemId,
  due,
  fsrs: {
    state: 2,
    stability: 30,
    difficulty: 5,
    lapses: 0,
    reps: 5,
    due,
    last_review: due - 30 * DAY,
    elapsed_days: 30,
    scheduled_days: 30,
    ...fsrsOver,
  },
  suspended: false,
  leech: false,
  learnedAt: due - 31 * DAY,
})

const reverseCard = (
  id: string,
  itemId: string,
  due: number,
  over: Record<string, unknown> = {},
) => ({
  id: `${id}#reverse`,
  itemType: id.startsWith('kanji:') ? 'kanji' : 'word',
  itemId,
  direction: 'reverse',
  due,
  fsrs: null,
  suspended: false,
  leech: false,
  learnedAt: due - 1000,
  ...over,
})

test('two-way: forward Good >=28d creates a fresh reverse card; Undo removes it; reverse prompt fits SE', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 })
  const now = Date.now()
  const due = now - 1000
  const dayCard = forwardCard('kanji:日', '日', due, {
    stability: 30,
    last_review: now - 31 * DAY,
    elapsed_days: 31,
    scheduled_days: 30,
  })
  await importBackup(page, { cards: [dayCard] })

  await expect(page.getByRole('button', { name: /Review \(1 due\)/ })).toBeVisible()
  await page.getByRole('button', { name: /Review \(1 due\)/ }).click()
  await expect(page.locator('.prompt-stage')).toContainText('日')
  await page.locator('.quiz-option:enabled').filter({ hasText: /^day(?: ·|$)/ }).click()
  await expect(page.getByTestId('next-due')).toContainText('Next in')

  // The forward Good answer scheduled 28+ days, so a fresh reverse card now exists.
  await expect
    .poll(async () => (await readStore<{ id: string }>(page, 'cards')).some((c) => c.id === 'kanji:日#reverse'))
    .toBe(true)
  const made = await readStore<Record<string, unknown>>(page, 'cards')
  const reverse = made.find((c) => c.id === 'kanji:日#reverse')!
  expect(reverse).toMatchObject({
    itemType: 'kanji',
    itemId: '日',
    direction: 'reverse',
    fsrs: null,
    suspended: false,
  })
  expect(reverse.learnedAt).toBeGreaterThan(now - 60_000)
  const forward = made.find((c) => c.id === 'kanji:日') as { fsrs: { scheduled_days: number } }
  expect(forward.fsrs.scheduled_days).toBeGreaterThanOrEqual(28)
  // The reverse card does not inherit the forward schedule: it is due immediately.
  expect(reverse.due as number).toBeLessThanOrEqual(Date.now())

  // Undo removes the reverse card that this answer created and restores the forward card.
  await page.getByRole('button', { name: 'Undo last' }).click()
  await expect.poll(async () => (await readStore(page, 'cards')).length).toBe(1)
  expect(await readStore(page, 'cards')).toEqual([dayCard])
  await expect(page.locator('.prompt-stage')).toContainText('日')

  // Answering again creates it again; Next moves straight onto the fresh reverse card.
  await page.locator('.quiz-option:enabled').filter({ hasText: /^day(?: ·|$)/ }).click()
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()

  // Reverse question: meaning prompt big + extras on one line, Japanese options.
  await expect(page.locator('[data-testid="lesson-quiz"] > p').last()).toHaveText('Pick the kanji')
  const primary = page.locator('.meaning-primary')
  const extras = page.getByTestId('meaning-extras')
  await expect(primary).toHaveText('day')
  await expect(extras).toContainText('sun')
  const primaryPx = parseFloat(await primary.evaluate((el) => getComputedStyle(el).fontSize))
  const extrasPx = parseFloat(await extras.evaluate((el) => getComputedStyle(el).fontSize))
  expect(primaryPx).toBeGreaterThan(extrasPx)
  expect(extrasPx).toBeGreaterThanOrEqual(15)
  expect(await extras.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('nowrap')

  // Listen is hidden until the answer is revealed.
  await expect(page.locator('.listen-button')).toHaveCount(0)
  const options = page.locator('.quiz-option')
  await expect(options).toHaveCount(4)
  const labels = await options.allTextContents()
  expect(labels.map((s) => s.trim())).toContain('日')
  expect(labels.every((s) => [...s.trim()].length === 1)).toBe(true)

  // Fits the iPhone SE viewport without internal scrolling.
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollHeight <= document.documentElement.clientHeight + 1),
    )
    .toBe(true)
  await expect
    .poll(() =>
      page.locator('[data-testid="lesson-quiz"]').evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
    )
    .toBe(true)

  await page.locator('.quiz-option').filter({ hasText: /^日$/ }).click()
  await expect(page.locator('.listen-button')).toBeVisible()
  await expect(page.getByTestId('next-due')).toContainText('Next in')
  await expect
    .poll(async () => (await readStore<{ id: string }>(page, 'cards')).filter((c) => c.id.includes('#reverse')).length)
    .toBe(1)
  const answeredReverse = (await readStore<{ id: string; fsrs: unknown }>(page, 'cards')).find(
    (c) => c.id === 'kanji:日#reverse',
  )
  expect(answeredReverse?.fsrs).not.toBeNull()
})

test('two-way: word reverse prompt shows primary + fitted extras and Japanese word options', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await importBackup(page, {
    cards: [reverseCard('word:92226ca7db', '92226ca7db', Date.now(), { fsrs: null })],
  })

  await expect(page.getByRole('button', { name: /Review \(1 due\)/ })).toBeVisible()
  await page.getByRole('button', { name: /Review \(1 due\)/ }).click()

  await expect(page.locator('[data-testid="lesson-quiz"] > p').last()).toHaveText('Pick the word')
  await expect(page.locator('.meaning-primary')).toHaveText('to hang')
  const extras = page.getByTestId('meaning-extras')
  await expect(extras).toContainText('to suspend')
  const primaryPx = parseFloat(
    await page.locator('.meaning-primary').evaluate((el) => getComputedStyle(el).fontSize),
  )
  const extrasPx = parseFloat(await extras.evaluate((el) => getComputedStyle(el).fontSize))
  expect(primaryPx).toBeGreaterThan(extrasPx)
  expect(extrasPx).toBeGreaterThanOrEqual(15)
  expect(await extras.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('nowrap')

  // Japanese written forms (never meanings), four unique same-type options.
  await expect(page.locator('.listen-button')).toHaveCount(0)
  const options = page.locator('.quiz-option')
  await expect(options).toHaveCount(4)
  const labels = (await options.allTextContents()).map((s) => s.trim())
  expect(labels).toContain('下げる')
  expect(new Set(labels).size).toBe(4)
  expect(labels.every((s) => !/[A-Za-z]/.test(s))).toBe(true)

  await options.filter({ hasText: /^下げる$/ }).click()
  const listen = page.locator('.listen-button')
  await expect(listen).toBeVisible()
  await expect(listen).toHaveAttribute('aria-label', 'Listen: さげる')
  await expect(page.getByTestId('next-due')).toContainText('Next in')
})

test('two-way: forward Again or Good below 28 days does not create a reverse card', async ({
  page,
}) => {
  const now = Date.now()
  const dueDay = now - 2000
  const dayCard = forwardCard('kanji:日', '日', dueDay, {
    stability: 30,
    last_review: now - DAY,
    elapsed_days: 1,
    scheduled_days: 30,
  })
  const moonCard = forwardCard('kanji:月', '月', now - 1000, {
    stability: 2,
    last_review: now - 2 * DAY,
    elapsed_days: 2,
    scheduled_days: 2,
  })
  await importBackup(page, { cards: [dayCard, moonCard] })

  await expect(page.getByRole('button', { name: /Review \(2 due\)/ })).toBeVisible()
  await page.getByRole('button', { name: /Review \(2 due\)/ }).click()
  await expect(page.locator('.prompt-stage')).toContainText('日')

  // Wrong pick, then correct: graded Again, so no reverse card even at high stability.
  const dayCorrect = page.locator('.quiz-option:enabled').filter({ hasText: /^day(?: ·|$)/ })
  const wrong = page.locator('.quiz-option:enabled').filter({ hasNotText: /^day(?: ·|$)/ }).first()
  await wrong.click()
  await expect(page.locator('.quiz-option.wrong')).toHaveCount(1)
  await dayCorrect.click()
  await expect
    .poll(async () => (await readStore<{ cardId: string }>(page, 'reviewLogs')).length)
    .toBe(1)
  let cards = await readStore<{ id: string }>(page, 'cards')
  expect(cards.map((c) => c.id).sort()).toEqual(['kanji:日', 'kanji:月'])
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()

  // Next card: Good but only ~4 days, below the 28-day threshold.
  await expect(page.locator('.prompt-stage')).toContainText('月')
  await page.locator('.quiz-option:enabled').filter({ hasText: /^month(?: ·|$)/ }).click()
  await expect
    .poll(async () => (await readStore<{ cardId: string }>(page, 'reviewLogs')).length)
    .toBe(2)
  cards = await readStore<{ id: string; fsrs: { scheduled_days: number } }>(page, 'cards')
  expect(cards.map((c) => c.id).sort()).toEqual(['kanji:日', 'kanji:月'])
  const rescheduled = cards.find((c) => c.id === 'kanji:月')!
  expect(rescheduled.fsrs.scheduled_days).toBeGreaterThan(0)
  expect(rescheduled.fsrs.scheduled_days).toBeLessThan(28)
})

test('two-way: confusions and option appearances are tracked separately per direction', async ({
  page,
}) => {
  const now = Date.now()
  const seededForward = {
    id: 'kanji:日|kanji:月',
    targetId: 'kanji:日',
    pickedId: 'kanji:月',
    count: 2,
    lastAt: now - 5000,
    streak: 0,
  }
  const seededReverseDay = {
    id: 'reverse:kanji:日|kanji:火',
    targetId: 'kanji:日',
    pickedId: 'kanji:火',
    direction: 'reverse',
    count: 3,
    lastAt: now - 4000,
    streak: 0,
  }
  const seededForwardShow = {
    id: 'kanji:日|kanji:月',
    targetId: 'kanji:日',
    optionId: 'kanji:月',
    shown: 5,
    lastAt: now - 5000,
  }
  const seededReverseShow = {
    id: 'reverse:kanji:日|kanji:火',
    targetId: 'kanji:日',
    optionId: 'kanji:火',
    direction: 'reverse',
    shown: 6,
    lastAt: now - 4000,
  }
  const seededMoonForward = {
    id: 'kanji:月|kanji:火',
    targetId: 'kanji:月',
    pickedId: 'kanji:火',
    count: 2,
    lastAt: now - 3000,
    streak: 0,
  }
  const seededMoonReverse = {
    id: 'reverse:kanji:月|kanji:火',
    targetId: 'kanji:月',
    pickedId: 'kanji:火',
    direction: 'reverse',
    count: 3,
    lastAt: now - 3000,
    streak: 0,
  }
  await importBackup(page, {
    cards: [
      forwardCard('kanji:日', '日', now + DAY),
      reverseCard('kanji:日', '日', now - 2000),
      reverseCard('kanji:月', '月', now - 1000),
    ],
    confusions: [seededForward, seededReverseDay, seededMoonForward, seededMoonReverse],
    optionShows: [seededForwardShow, seededReverseShow],
  })

  await expect(page.getByRole('button', { name: /Review \(2 due\)/ })).toBeVisible()
  await page.getByRole('button', { name: /Review \(2 due\)/ }).click()
  await expect(page.locator('.meaning-primary')).toHaveText('day')

  // Pick a wrong kanji that doesn't collide with the seeded 月/火 rows.
  const texts = (await page.locator('.quiz-option').allTextContents()).map((s) => s.trim())
  const wrongChar = texts.find((t) => !['日', '火', '月'].includes(t))!
  expect(wrongChar).toBeTruthy()
  await page.locator('.quiz-option').filter({ hasText: new RegExp(`^${wrongChar}$`) }).click()
  await page.locator('.quiz-option').filter({ hasText: /^日$/ }).click()
  await expect
    .poll(async () => (await readStore<{ cardId: string }>(page, 'reviewLogs')).length)
    .toBe(1)

  const rowsAfterWrong = await readStore<Record<string, unknown>>(page, 'confusions')
  // Forward history untouched; reverse history gained a direction-scoped row.
  expect(rowsAfterWrong.find((r) => r.id === seededForward.id)).toEqual(seededForward)
  expect(rowsAfterWrong.find((r) => r.id === seededReverseDay.id)).toEqual(seededReverseDay)
  const newKey = ['kanji:日', `kanji:${wrongChar}`].sort().join('|')
  expect(rowsAfterWrong.find((r) => r.id === `reverse:${newKey}`)).toMatchObject({
    targetId: 'kanji:日',
    pickedId: `kanji:${wrongChar}`,
    direction: 'reverse',
    count: 1,
    streak: 0,
  })
  // Forward option appearances untouched; all newly written rows are reverse-scoped.
  const showsAfterWrong = await readStore<Record<string, unknown>>(page, 'optionShows')
  expect(showsAfterWrong.find((s) => s.id === seededForwardShow.id)).toEqual(seededForwardShow)
  const newShows = showsAfterWrong.filter(
    (s) => !['kanji:日|kanji:月', 'reverse:kanji:日|kanji:火'].includes(s.id as string),
  )
  expect(newShows.length).toBeGreaterThan(0)
  expect(
    newShows.every(
      (s) => (s.id as string).startsWith('reverse:') && s.direction === 'reverse' && s.targetId === 'kanji:日',
    ),
  ).toBe(true)

  // Next: the 月 reverse card answered Good first try. Its reverse streak grows;
  // forward rows and other targets' rows stay untouched.
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('.meaning-primary')).toHaveText('month')
  await page.locator('.quiz-option').filter({ hasText: /^月$/ }).click()
  await expect
    .poll(async () => (await readStore<{ cardId: string }>(page, 'reviewLogs')).length)
    .toBe(2)
  const rowsAfterGood = await readStore<Record<string, unknown>>(page, 'confusions')
  expect(rowsAfterGood.find((r) => r.id === seededMoonReverse.id)).toMatchObject({
    count: 3,
    streak: 1,
    direction: 'reverse',
  })
  expect(rowsAfterGood.find((r) => r.id === seededMoonForward.id)).toEqual(seededMoonForward)
  expect(rowsAfterGood.find((r) => r.id === seededForward.id)).toEqual(seededForward)
  expect(rowsAfterGood.find((r) => r.id === seededReverseDay.id)).toEqual(seededReverseDay)
})

test('two-way: suspend/reset act per card, detail shows both rows, Browse marks recall', async ({
  page,
}) => {
  const now = Date.now()
  const forward = forwardCard('kanji:日', '日', now + DAY)
  const reverse = reverseCard('kanji:日', '日', now + 2 * DAY, {
    fsrs: {
      state: 2,
      stability: 14,
      difficulty: 5,
      lapses: 0,
      reps: 3,
      due: now + 2 * DAY,
      last_review: now - 14 * DAY,
      elapsed_days: 14,
      scheduled_days: 14,
    },
  })
  await importBackup(page, { cards: [forward, reverse] })

  await page.getByRole('button', { name: 'Browse' }).click()
  const dayCell = page.locator('button.kanji-cell').filter({ hasText: '日' }).first()
  const marker = dayCell.getByTestId('reverse-marker')
  await expect(marker).toBeVisible()
  await expect(marker).toHaveAttribute('title', 'Recall card active')
  await expect(marker).not.toHaveClass(/suspended/)
  await dayCell.click()

  const forwardRow = page.getByTestId('forward-card-row')
  const reverseRow = page.getByTestId('reverse-card-row')
  await expect(forwardRow).toContainText('Recognize')
  await expect(forwardRow).toContainText('Known · stability 30d')
  await expect(reverseRow).toContainText('Recall')
  await expect(reverseRow).toContainText('Known · stability 14d')
  await expect(forwardRow.getByRole('button', { name: 'Suspend' })).toBeVisible()
  await expect(reverseRow.getByRole('button', { name: 'Suspend' })).toBeVisible()

  // Suspend only the Recall card.
  await reverseRow.getByRole('button', { name: 'Suspend' }).click()
  await expect
    .poll(async () => {
      const cards = await readStore<{ id: string; suspended: boolean }>(page, 'cards')
      return cards.find((c) => c.id === 'kanji:日#reverse')?.suspended
    })
    .toBe(true)
  expect(
    (await readStore<{ id: string; suspended: boolean }>(page, 'cards')).find((c) => c.id === 'kanji:日')
      ?.suspended,
  ).toBe(false)
  await expect(reverseRow.getByRole('button', { name: 'Unsuspend' })).toBeVisible()
  await expect(forwardRow.getByRole('button', { name: 'Suspend' })).toBeVisible()

  // Browse marker dims; Suspended list shows the card with its direction.
  await page.getByRole('button', { name: '← Back' }).click()
  await expect(dayCell.getByTestId('reverse-marker')).toHaveAttribute('title', 'Recall card suspended')
  await expect(dayCell.getByTestId('reverse-marker')).toHaveClass(/suspended/)
  await page.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: /Suspended items/ }).click()
  const suspendedRows = page.locator('.manage-row')
  await expect(suspendedRows).toHaveCount(1)
  await expect(suspendedRows.first()).toContainText('日')
  await expect(suspendedRows.first()).toContainText('Recall')
  await suspendedRows.first().getByRole('button', { name: 'Unsuspend' }).click()
  await expect(page.locator('.manage-row')).toHaveCount(0)

  // Back to the detail page: reset only the Recall card.
  await page.getByRole('button', { name: 'Browse' }).click()
  await expect(dayCell.getByTestId('reverse-marker')).toHaveAttribute('title', 'Recall card active')
  await dayCell.click()
  let dialogText = ''
  page.on('dialog', (d) => {
    dialogText = d.message()
    d.accept()
  })
  await page
    .getByTestId('reverse-card-row')
    .getByRole('button', { name: 'Reset progress' })
    .click()
  await expect.poll(async () => (await readStore(page, 'cards')).length).toBe(1)
  expect(await readStore(page, 'cards')).toEqual([forward])
  expect(dialogText).toContain('Reset recall progress')
  await expect(page.getByTestId('reverse-card-row')).toContainText('Not created yet')
  await expect(page.getByTestId('forward-card-row')).toContainText('Known · stability 30d')

  // Marker disappears in Browse; the forward card is still intact.
  await page.getByRole('button', { name: '← Back' }).click()
  await expect(dayCell.getByTestId('reverse-marker')).toHaveCount(0)
})
