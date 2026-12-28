import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
const login = JSON.parse(readFileSync('apps/api/.wrangler/demo.json', 'utf8'))
test('renewal tracker: register, find, calendar, extend and inspect prior cost', async ({ page }) => {
  const headers = { 'X-Ops': '1' }
  const title = 'Renewal ' + Date.now()
  const request = page.request
  expect((await request.post('/api/login', { headers, data: login })).ok()).toBeTruthy()
  const { settings } = await (await request.get('/api/me')).json()
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: settings.timezone }).format(Date.now())
  const day = (offset: number) =>
    new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10)
  await page.goto('/renewals')
  await page.getByRole('button', { name: 'Add renewal' }).click()
  const drawer = page.getByRole('dialog')
  await drawer.getByLabel('Record name').fill(title)
  for (const label of ['Category', 'Customer (optional)']) {
    await drawer.getByLabel(label, { exact: true }).click()
    await page.keyboard.press('Enter')
  }
  await drawer.getByLabel('Contract number').fill('C-12')
  await drawer.getByLabel('Vendor / provider').fill('Test vendor')
  await drawer.getByLabel('Renewal cost').fill('250')
  await drawer.locator('.ant-picker input').first().click()
  const pick = (offset: number) =>
    page
      .locator(`.ant-picker-dropdown:visible td.ant-picker-cell-in-view[title="${day(offset)}"]`)
      .first()
      .click()
  await pick(0)
  await pick(1)
  const created = page.waitForResponse(
    (r) => r.url().endsWith('/api/renewals') && r.request().method() === 'POST',
  )
  await drawer.getByRole('button', { name: 'Save', exact: true }).click()
  const row = await (await created).json()
  expect(row.id).toBeTruthy()
  const path = '/renewals/' + row.id
  try {
    await expect(page).toHaveURL(new RegExp(path))
    await page.goto('/renewals?view=Records')
    await page.getByPlaceholder('Search renewals').fill(title)
    await expect(page.getByRole('button', { name: title })).toBeVisible()
    await page.getByText('Calendar', { exact: true }).last().click()
    await page.locator('.fc-next-button').waitFor()
    if (today.slice(0, 7) !== day(1).slice(0, 7)) await page.locator('.fc-next-button').click()
    await page.locator('.fc-event').filter({ hasText: title }).first().click()
    await drawer.getByRole('button', { name: 'Open full page' }).click()
    await page.getByRole('button', { name: 'Renew', exact: true }).click()
    await drawer.getByLabel('Renewal reference').fill('PO-123')
    await drawer.getByLabel('Renewal cost').fill('325')
    await drawer.locator('.ant-picker input').last().click()
    if (day(2).slice(0, 7) !== day(5).slice(0, 7))
      await page.locator('.ant-picker-dropdown:visible .ant-picker-header-next-btn').click()
    await pick(5)
    await expect(page.locator('.ant-picker-dropdown:visible')).toHaveCount(0)
    await drawer.getByRole('button', { name: 'Confirm renewal' }).click()
    await expect(drawer).toHaveCount(0)
    await page.getByRole('tab', { name: 'History' }).click()
    await expect(page.getByText('Reference: PO-123')).toBeVisible()
    await expect(page.locator('.ant-timeline')).toContainText('250')
    await expect(page.locator('.ant-timeline')).toContainText('325')
  } finally {
    const current = await (await request.get('/api' + path)).json()
    await request.delete('/api' + path, { headers, data: { version: current.row.version } })
  }
})
