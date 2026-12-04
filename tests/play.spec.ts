import { expect, test } from '@playwright/test'

test('starts a new game, accepts the main quest and persists progress', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.goto('./')
  await expect(page.getByRole('heading', { name: /the frozen kingdom/i })).toBeVisible()
  await page.getByRole('button', { name: 'New Game' }).click()
  await expect(page.getByRole('meter', { name: 'Health' })).toHaveAttribute('aria-valuenow', '100', { timeout: 30_000 })
  await expect(page.locator('#game canvas')).toBeVisible()
  await page.keyboard.press('KeyE')
  await expect(page.getByRole('heading', { name: 'Warden Eira' })).toBeVisible()
  await page.getByRole('button', { name: 'I’ll go to the Barrow.' }).click()
  await page.getByRole('button', { name: 'Goodbye' }).click()
  await expect(page.locator('#quest-step')).toHaveText('Follow the north road to the Pale Barrow.')

  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1700)
  await page.keyboard.up('KeyW')
  await page.keyboard.press('KeyI')
  await expect(page.getByRole('heading', { name: 'Travel Pack' })).toBeVisible()
  await page.getByRole('button', { name: /Yew bow/ }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('#weapon')).toHaveText('Yew bow')
  await page.keyboard.press('KeyM')
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.locator('#map-canvas')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Save Journey' }).click()
  await expect(page.getByRole('status')).toHaveText('Journey saved')
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('frozen-kingdom-save')!))
  expect(persisted.z).toBeLessThan(21.5)
  expect(persisted.quests.waking).toBe(1)
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.locator('#weapon')).toHaveText('Yew bow')
  expect(pageErrors).toEqual([])
})

test('loads the Russian menu and remembers the language', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Language').selectOption('ru')
  await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Новая игра' })).toBeVisible()
})

test('defeats the Hollow King and turns in the main quest', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 800, height: 540 })
  await page.goto('./')
  await page.evaluate(() => {
    localStorage.setItem('frozen-kingdom-save', JSON.stringify({
      version: 1, x: 0, z: -85.9, yaw: 0, health: 100, gold: 15, potions: 2, arrows: 15, xp: 0, skill: 0,
      weapon: 'sword', quests: { waking: 1, herbal: 0, wolves: 0, heirloom: 0 },
      defeated: ['draugr-a', 'draugr-b'], collected: [], discovered: ['village', 'ruins'],
    }))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('button', { name: 'E Enter the Pale Barrow' })).toBeVisible({ timeout: 30_000 })
  await page.keyboard.press('KeyE')
  await expect(page.locator('#quest-step')).toHaveText('Defeat the Hollow King in the vault.')
  await page.keyboard.press('Digit3')
  await page.keyboard.down('KeyW')
  await expect(page.locator('#enemy')).toHaveText('The Hollow King · 165', { timeout: 45_000 })
  await page.keyboard.up('KeyW')
  for (const health of [121, 77, 33, 0]) {
    await page.keyboard.press('KeyF')
    if (health > 0) {
      await expect(page.locator('#enemy')).toHaveText('The Hollow King · ' + health)
      await page.waitForTimeout(1400)
    }
  }
  await expect(page.locator('#quest-step')).toHaveText('Return to Eira with the crown fragment.')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('frozen-kingdom-save')!))
  expect(saved.defeated).toContain('king')
  expect(saved.quests.waking).toBe(3)

  await page.keyboard.down('KeyS')
  await expect(page.getByRole('button', { name: 'E Return to Frostmarch' })).toBeVisible({ timeout: 45_000 })
  await page.keyboard.up('KeyS')
  await page.keyboard.press('KeyE')
  await page.keyboard.down('KeyW')
  await page.keyboard.down('ShiftLeft')
  await expect(page.getByRole('button', { name: 'E Warden Eira' })).toBeVisible({ timeout: 55_000 })
  await page.keyboard.up('ShiftLeft')
  await page.keyboard.up('KeyW')
  await page.keyboard.press('KeyE')
  await page.getByRole('button', { name: 'The Hollow King has fallen.' }).click()
  await page.getByRole('button', { name: 'Goodbye' }).click()
  await expect(page.locator('#quest-step')).toHaveText('The Hollow King is defeated. Hearthstead is safe.')
})
