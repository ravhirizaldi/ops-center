import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

test('a project and Alert Center share claims, work notes and recovery history', async ({ page }) => {
  const login = JSON.parse(readFileSync('apps/api/.wrangler/demo.json', 'utf8'))
  const headers = { 'X-Ops': '1' },
    request = page.request
  expect((await request.post('/api/login', { headers, data: login })).ok()).toBeTruthy()
  const { me } = await (await request.get('/api/me')).json()
  const { items } = await (await request.get('/api/clients')).json()
  const code = 'OPS' + Date.now()
  const project = await (
    await request.post('/api/projects', {
      headers,
      data: {
        code,
        name: 'Branch network monitoring',
        owner: me.id,
        clientId: items.find((c: { archived: boolean }) => !c.archived).id,
        status: 'Active',
        start: '2026-01-01',
        end: '2027-01-01',
        priority: 'High',
      },
    })
  ).json()
  const path = '/api/projects/' + project.id + '/alerts'
  const title = 'Branch router offline'
  await page.goto('/alerts?view=integrations')
  await page.getByLabel('Search integrations').fill(code)
  await page.getByRole('link', { name: new RegExp(code) }).click()
  const counters = page.locator('.detailTabs .ant-tabs-tab .sectionCount')
  await expect(counters).toHaveText(['0', '0', '0', '0', '0'])
  await page.getByText('Documentation', { exact: true }).click()
  await expect(page.locator('pre').filter({ hasText: 'sensorId=%sensorid&status=Down' })).toBeVisible()
  await page.getByRole('button', { name: 'HTTP status check' }).click()
  await expect(page.getByText(/follows up to five redirects/)).toBeVisible()
  await page.getByRole('button', { name: 'Telegram', exact: true }).click()
  await expect(page.getByText('Telegram webhook settings')).toBeVisible()
  await page.getByRole('link', { name: 'project routing' }).click()
  await expect(page).toHaveURL(new RegExp(project.id + '\\?tab=alerts&view=integrations'))
  await page.getByRole('checkbox', { name: /Email linked recipients/ }).check()
  await page.getByLabel('Email subject').fill('[{{severity}}] Page {{route}}')
  await page.getByLabel('Message body').fill('Please respond by {{deadline}}.')
  await expect(page.locator('.alertEmail .alertExample')).toContainText('[P1] Page L1')
  await expect(page.locator('.alertEmail .alertExample')).toContainText('/alerts/')
  await page.getByRole('button', { name: 'Save routing' }).click()
  await expect(page.getByText('Routing saved')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Email subject')).toHaveValue('[{{severity}}] Page {{route}}')
  await page.getByRole('checkbox', { name: /Email linked recipients/ }).uncheck()
  await page.getByRole('button', { name: 'Save routing' }).click()
  await expect(page.getByText('Routing saved')).toBeVisible()
  await page.getByLabel('Integration name').fill('Customer portal')
  await page.getByLabel('Integration type').click()
  await page.locator('.ant-select-item-option-content').filter({ hasText: 'HTTP status check' }).click()
  await page.getByLabel('Website or health URL').fill('https://app.example.org/health')
  await page.getByRole('button', { name: 'Add HTTP check' }).click()
  await expect(page.getByText('Waiting for first check')).toBeVisible()
  await page.getByRole('button', { name: 'Pause check' }).click()
  await page.getByRole('button', { name: 'OK', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Resume check' })).toBeVisible()
  await page.getByLabel('Integration name').fill('PRTG · Branch network')
  const created = page.waitForResponse((r) => r.url().endsWith(path + '/sources'))
  await page.getByRole('button', { name: 'Add integration' }).click()
  const { token, id } = await (await created).json()
  const send = async (status: string) =>
    expect(
      (
        await request.post('/api/hooks/prtg', {
          form: { token, sensorId: '33', title, severity: 'P1', status },
        })
      ).ok(),
    ).toBeTruthy()
  try {
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await send('Down')
    await page.getByText('Active alerts', { exact: true }).click()
    await expect(counters.nth(2)).toHaveText('1')
    await page.getByRole('button', { name: title }).click()
    const drawer = page.getByRole('dialog')
    await drawer.getByRole('button', { name: 'Acknowledge', exact: true }).click()
    await expect(drawer.getByText('Owned by', { exact: false })).toBeVisible()
    await drawer.getByRole('button', { name: 'Add note' }).click()
    await drawer.getByLabel('Work note').fill('Link checked')
    await drawer.getByRole('button', { name: 'Add work note' }).click()
    await expect(drawer.getByText('Link checked', { exact: true })).toBeVisible()
    await page.goto('/alerts?ack=owned&project=' + project.id)
    await expect(page.getByRole('button', { name: title })).toBeVisible()
    await page.getByRole('button', { name: 'Toggle theme' }).click()
    await page.setViewportSize({ width: 820, height: 1024 })
    await expect(page.locator('.ant-app')).toHaveClass(/dark/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
    await send('Up')
    await page.getByText('History', { exact: true }).click()
    await page.getByRole('button', { name: title }).click()
    await drawer.getByRole('button', { name: 'Confirm closure' }).click()
    await expect(drawer.getByText('Closed', { exact: false })).toBeVisible()
    await expect(drawer.getByText('Link checked')).toBeVisible()
  } finally {
    await send('Up')
    await request.put(path + '/sources/' + id, { headers, data: { action: 'disable', version: 1 } })
    await request.put('/api/projects/' + project.id, { headers, data: { ...project, archived: true } })
  }
})
