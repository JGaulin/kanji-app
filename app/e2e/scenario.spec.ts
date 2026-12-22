import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Content, KanjiEntry, Sequence, WordEntry } from '../src/content/types'
import { buildEverythingScenario } from '../src/dev/scenario'

function loadContent(): Content {
  const dir = resolve(process.cwd(), 'public/content')
  const read = <T,>(name: string) => JSON.parse(readFileSync(resolve(dir, name), 'utf8')) as T
  const kanji = read<KanjiEntry[]>('kanji.json')
  const words = read<WordEntry[]>('words.json')
  const sequence = read<Sequence>('sequence.json')
  const pairs = read<[string, string][]>('confusable-pairs.json')
  return {
    kanji,
    words,
    sequence,
    kanjiById: new Map(kanji.map((k) => [k.id, k])),
    wordById: new Map(words.map((w) => [w.id, w])),
    kanjiByChar: new Map(kanji.map((k) => [k.char, k])),
    confusablePairs: new Set(pairs.map(([a, b]) => [a, b].sort().join('|'))),
  }
}

// The Dev panel's scenario loader imports this same synthetic backup; here we
// feed it through the normal Import flow (the e2e build is a production build).
test('Everything scenario: home, next lesson, review queue, confusion card', async ({ page }) => {
  const backup = buildEverythingScenario(loadContent(), Date.now())
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  await page.getByTestId('import-input').setInputFiles({
    name: 'everything.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')

  await expect(page.getByRole('button', { name: /New Lesson \(133 left in N4 · 13%\)/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Review \(15 due\)/ })).toBeVisible()
  await expect(page.locator('.home-screen')).toContainText('Due later today: 2 · Due tomorrow: 3')
  await expect(page.locator('.home-screen')).toContainText('Retention (30d):')

  // Next lesson = N4 items 80..83: 京, 目, 目 (め), 通.
  await page.getByRole('button', { name: /New Lesson/ }).click()
  await expect(page.getByTestId('lesson-teach')).toContainText('京')
  await page.getByRole('button', { name: '← Back' }).click()

  // Review starts with the most overdue card (日), with multi-definition options.
  await page.getByRole('button', { name: /Review \(15 due\)/ }).click()
  await expect(page.locator('.prompt-stage')).toContainText('日')
  await expect(page.locator('.quiz-option').filter({ hasText: /^day · sun/ })).toHaveCount(1)
  await page.getByRole('button', { name: '← Back' }).click()

  // 下げる has 4 visible forward rows sorted by weight; trivial rows are hidden.
  await page.getByRole('button', { name: 'Browse' }).click()
  await page.getByTestId('browse-search').fill('下げる')
  await page.getByRole('button', { name: 'Words', exact: true }).click()
  await page.locator('button.word-row').filter({ hasText: '下げる' }).first().click()
  const card = page.getByTestId('confusions-card')
  const rows = page.getByTestId('confusions-forward').locator('.confusion-row')
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(0)).toContainText('下りる')
  await expect(rows.nth(0)).toContainText('Mixed up 2/5 times')
  await expect(rows.nth(0)).toContainText('weight 2')
  await expect(rows.nth(1)).toContainText('上がる')
  await expect(rows.nth(1)).toContainText('weight 1.5')
  await expect(rows.nth(2)).toContainText('下がる')
  await expect(rows.nth(2)).toContainText('weight 1')
  await expect(rows.nth(3)).toContainText('十分')
  await expect(rows.nth(3)).toContainText('weight 0.5')
  await expect(page.getByTestId('confusions-forward')).not.toContainText('中々')
  await expect(page.getByTestId('confusions-forward')).not.toContainText('聞こえる')
  // Reverse confusions are a separate list (Recall): 下げる ↔ 下りる 3/6 · weight 3.
  const reverseRows = page.getByTestId('confusions-reverse').locator('.confusion-row')
  await expect(reverseRows).toHaveCount(1)
  await expect(reverseRows.nth(0)).toContainText('下りる')
  await expect(reverseRows.nth(0)).toContainText('Mixed up 3/6 times')
  await expect(reverseRows.nth(0)).toContainText('weight 3')
  // Two per-card rows: Recognize and Recall, each with its own actions.
  const forwardCardRow = page.getByTestId('forward-card-row')
  const reverseCardRow = page.getByTestId('reverse-card-row')
  await expect(forwardCardRow).toContainText('Recognize')
  await expect(forwardCardRow.getByRole('button', { name: 'Suspend' })).toBeVisible()
  await expect(reverseCardRow).toContainText('Recall')
  await expect(reverseCardRow.getByRole('button', { name: 'Suspend' })).toBeVisible()
  await expect(card).toBeVisible()
})

test('Everything scenario: Statistics most confused list ranks by weight and opens items', async ({
  page,
}) => {
  const backup = buildEverythingScenario(loadContent(), Date.now())
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  await page.getByTestId('import-input').setInputFiles({
    name: 'everything.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByTestId('message')).toHaveText('Backup imported.')

  await page.getByRole('button', { name: 'Statistics' }).click()
  const list = page.getByTestId('most-confused')
  await expect(list).toContainText('Most confused')
  // Most confused is the last card on the Statistics page.
  await expect(page.locator('.detail-screen > .card').last()).toHaveAttribute(
    'data-testid',
    'most-confused',
  )
  const rows = list.locator('.confused-pair-row')
  await expect(rows).toHaveCount(10)
  // Same red tint as the detail-page confusion rows: strong for weight 4, light for weight 0.5.
  const rowBg = (i: number) =>
    list.locator('.most-confused-row').nth(i).evaluate((el) => getComputedStyle(el).backgroundColor)
  const topBg = await rowBg(0)
  const lastBg = await rowBg(9)
  expect(topBg).toBe('rgba(220, 38, 38, 0.4)')
  expect(lastBg).toBe('rgba(220, 38, 38, 0.13)')
  await expect(rows.nth(0)).toContainText('会う')
  await expect(rows.nth(0)).toContainText('会話')
  await expect(rows.nth(0)).toContainText('Recognize')
  await expect(rows.nth(0)).toContainText('4/6 · weight 4')
  await expect(rows.nth(1)).toContainText('日')
  await expect(rows.nth(1)).toContainText('月')
  await expect(rows.nth(1)).toContainText('3/5 · weight 3')
  // Reverse pairs are listed separately with a Recall tag and reverse ratio.
  await expect(rows.nth(2)).toContainText('下げる')
  await expect(rows.nth(2)).toContainText('下りる')
  await expect(rows.nth(2)).toContainText('Recall')
  await expect(rows.nth(2)).toContainText('3/6 · weight 3')

  await rows.nth(0).click()
  await expect(page.locator('.detail-word')).toHaveText('会う')
})
