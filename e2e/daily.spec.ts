import { test, expect } from '@playwright/test'
import { phonePush } from './phonePush'
import { readFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
const login = JSON.parse(readFileSync('apps/api/.wrangler/demo.json', 'utf8'))
const headers = { 'X-Ops': '1' }

test('daily work context follows client, project and task and resets dependent selections', async ({
  page,
}) => {
  expect((await page.request.post('/api/login', { headers, data: login })).ok()).toBeTruthy()
  await page.goto('/daily')
  await page.getByRole('button', { name: 'Add activity' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('summary').filter({ hasText: 'Work context' }).click()
  const field = (name: string) => dialog.getByRole('combobox', { name, exact: true })
  const project = field('Project'),
    task = field('Related task')
  const option = (text: string) =>
    page
      .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
      .filter({ hasText: text })
  await expect(project).toBeDisabled()
  await expect(task).toBeEnabled()
  await task.click()
  await expect(option('Confirm branch access window')).toHaveCount(0)
  await task.press('Escape')
  await field('Client').click()
  await option('Citra Retail').click()
  await expect(task).toBeEnabled()
  await project.click()
  await expect(option('Branch network rollout')).toBeVisible()
  await expect(option('Warehouse migration')).toHaveCount(0)
  await option('Branch network rollout').click()
  await task.click()
  await expect(option('Confirm branch access window')).toBeVisible()
  await expect(option('Review migration runbook')).toHaveCount(0)
  await option('Confirm branch access window').click()
  await expect(dialog.getByText('Update related task status')).toBeVisible()
  await field('Client').fill('Nusa')
  await option('Nusa Logistics').click()
  await expect(dialog).not.toContainText('Confirm branch access window')
  await expect(dialog).not.toContainText('Branch network rollout')
  await expect(dialog).not.toContainText('Update related task status')
  await project.click()
  await expect(option('Warehouse migration')).toBeVisible()
})

test('phone keyboard inserts meeting links without leaving the field', async ({ page }) => {
  await phonePush(page)
  await page.context().grantPermissions(['notifications'])
  await page.setViewportSize({ width: 390, height: 844 })
  expect((await page.request.post('/api/login', { headers, data: login })).ok()).toBeTruthy()
  await page.goto('/daily')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Add', exact: true })
    .getByRole('button', { name: 'Event' })
    .click()
  const editor = page.getByRole('dialog', { name: 'New event' })
  const description = editor.getByRole('textbox', { name: 'Description' })
  await description.click()
  await page.keyboard.insertText('https://meet.google.com/abc-defg-hij')
  await expect(editor.getByRole('link', { name: 'Join Google Meet' })).toBeVisible()
  await expect(description).toBeFocused()
  await expect(description).toHaveText('')
  await page.keyboard.insertText(
    'Topic: Check-in\nTime: Dec 24, 2026 04:00 PM Jakarta\nhttps://example.zoom.us/j/123456789',
  )
  await expect(editor.getByRole('link', { name: 'Join Zoom' })).toBeVisible()
  await expect(description).toBeFocused()
  await expect(editor.getByPlaceholder('Event title')).toHaveValue('Check-in')
  await expect(editor.getByRole('button', { name: 'Start time' })).toHaveText('16:00')
  await expect(editor.getByRole('button', { name: 'End time' })).toHaveText('17:00')
  const location = editor.getByLabel('Location', { exact: true })
  await location.click()
  await page.keyboard.insertText('https://example.webex.com/meet/review')
  await expect(editor.getByRole('link', { name: 'Join Webex' })).toBeVisible()
  await expect(location).toBeFocused()
  await expect(location).toHaveValue('')
})

test('mobile report uses Jakarta dates, restores links and reopens after a correction', async ({
  browser,
}) => {
  const page = await browser.newPage({
    baseURL: 'http://localhost:5174',
    viewport: { width: 390, height: 844 },
    timezoneId: 'America/Los_Angeles',
  })
  await phonePush(page)
  const req = page.request
  expect(
    (await req.post('/api/login', { headers, data: { ...login, username: 'arif' } })).ok(),
  ).toBeTruthy()
  const { me } = await (await req.get('/api/me')).json()
  const date = '2024-10-16',
    title = 'Phone visit ' + Date.now()
  const existing = await (await req.get(`/api/daily?member=${me.id}&from=${date}&to=${date}`)).json()
  test.skip(!!existing.items.length, 'Keep existing reports intact')
  try {
    await page.addInitScript(() => {
      sessionStorage.testPermission ??= 'default'
    })
    await page.goto('/')
    const dock = page.getByRole('navigation', { name: 'My work' })
    await expect(page.getByRole('heading', { name: 'Notifications required' })).toBeVisible()
    await expect(dock).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Not now' })).toHaveCount(0)
    await page.context().grantPermissions(['notifications'])
    await page.evaluate(() => {
      sessionStorage.testPermission = 'granted'
    })
    await page.reload()
    await expect(dock.getByRole('link')).toHaveText(['Home', /Alerts$/, 'Tasks', 'On duty', 'Schedule'])
    await expect(dock.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    async function addActivity() {
      await page.getByRole('button', { name: 'Add', exact: true }).click()
      const sheet = page.getByRole('dialog', { name: 'Add', exact: true })
      await expect(sheet.getByRole('button', { name: 'Event' })).toBeVisible()
      await sheet.getByRole('button', { name: 'Activity' }).click()
    }
    await addActivity()
    const editor = page.getByRole('dialog', { name: 'Add Activity' })
    await expect(editor).toBeVisible()
    await expect(editor.getByLabel('Ticket or reference')).toBeHidden()
    await editor.getByRole('combobox', { name: 'Work status' }).click()
    const status = page.getByRole('dialog', { name: 'Work status' })
    await expect(status.getByRole('button', { name: 'Completed', pressed: true })).toBeVisible()
    await expect(editor).toBeInViewport({ ratio: 0.98 })
    await status.getByRole('button', { name: 'Completed' }).click()
    await editor.getByRole('button', { name: 'Add evidence' }).click()
    const sources = page.getByRole('dialog', { name: 'Add evidence' })
    await expect(sources.getByRole('button', { name: 'Camera' })).toBeVisible()
    await expect(sources.locator('input[capture="environment"]')).toHaveAttribute('accept', 'image/*')
    await expect(sources.getByRole('button', { name: 'Photo library' })).toBeVisible()
    await expect(sources.getByRole('button', { name: 'Browse files' })).toBeVisible()
    await sources.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByLabel('Activity date')).toHaveValue(
      await page.evaluate(() =>
        new Intl.DateTimeFormat('sv-SE', {
          timeZone: 'Asia/Jakarta',
        }).format(new Date()),
      ),
    )
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.goto('/daily?date=' + date)
    await addActivity()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.ant-notification')).toContainText('Activity not saved')
    await page.getByLabel('Activity title').fill(title)
    const note = page.getByRole('textbox', { name: 'Result or remarks' })
    await note.click()
    await note.press('Control+b')
    await note.pressSequentially('Restored')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('button', { name: 'Submit day' }).click()
    const confirmation = page.getByRole('dialog', { name: 'Submit day?' })
    await expect(confirmation).toContainText('Time worked')
    await confirmation.getByRole('button', { name: 'Submit day' }).click()
    await expect(page.locator('main .stateTag').first()).toHaveText('Submitted')
    await page.getByRole('button', { name: title }).click()
    await expect(page).toHaveURL(/activity=/)
    await page.reload()
    await expect(page.locator('.formatted strong')).toHaveText('Restored')
    await page.getByRole('button', { name: 'Edit activity' }).click()
    await page.getByLabel('Activity title').fill(title + ' corrected')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Submit day' })).toBeVisible()
  } finally {
    const { items } = await (await req.get(`/api/daily?member=${me.id}&from=${date}&to=${date}`)).json()
    for (const r of items)
      if (r.title.startsWith(title))
        await req.delete(`/api/daily/${r.id}?version=${r.version}`, { headers })
    await page.close()
  }
})

test('engineer records sessions and exports the same persisted work from reports', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const req = page.request
  expect(
    (await req.post('/api/login', { headers, data: { ...login, username: 'arif' } })).ok(),
  ).toBeTruthy()
  const title = 'Site inspection ' + Date.now()
  // The seeded engineer can already have a visit during this session.
  const overlap = page.getByRole('dialog', { name: 'Overlapping time' })
  await page.addLocatorHandler(overlap, () =>
    overlap.getByRole('button', { name: 'Save anyway' }).click(),
  )
  const { me } = await (await req.get('/api/me')).json()
  await page.goto('/daily')
  try {
    await page.getByRole('button', { name: 'Quick create' }).click()
    await expect(page.getByRole('menuitem').first()).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Add activity' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Add activity' }).click()
    await page.getByLabel('Activity title').fill(title)
    const context = page.locator('summary').filter({ hasText: 'Work context' })
    await expect(page.getByLabel('Ticket or reference')).toBeHidden()
    await context.click()
    await page.getByLabel('Client', { exact: true }).fill(title)
    await page.getByLabel('Start time').fill('09:10')
    await page.getByLabel('End time').fill('10:25')
    await page.getByLabel('Ticket or reference').fill('INC-A/201')
    await context.click()
    await page.getByLabel('Result or remarks').fill('Router online')
    await page.getByLabel('Follow-up required').check()
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'site.txt', mimeType: 'text/plain', buffer: Buffer.from('Site evidence') })
    await page.getByRole('button', { name: 'Save and add another' }).click()
    await expect(page.getByLabel('Activity title')).toHaveValue('')
    await page.getByLabel('Activity title').fill(title + ' second')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByPlaceholder('Search activities').fill(title)
    await expect(page.locator('.dailyCounts')).toContainText('2 activities')
    await expect(page.locator('.dailyCounts')).toContainText('1h 15m')
    await page.getByRole('button', { name: title, exact: true }).click()
    await page.getByRole('button', { name: 'site.txt', exact: true }).click()
    await expect(page.getByText('Site evidence')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Edit activity' }).click()
    await page.getByLabel('Result or remarks').fill('Service restored')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Service restored')).toBeVisible()
    await page.getByRole('button', { name: title, exact: true }).click()
    await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
    await expect(page.getByLabel('Start time')).toHaveValue('')
    await context.click()
    await expect(page.getByLabel('Ticket or reference')).toHaveValue('INC-A/201')
    await page.getByLabel('Activity title').fill(title + ' copy')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.dailyCounts')).toContainText('3 activities')
    await expect(page.locator('.dailyTable .lucide-paperclip')).toHaveCount(1)
    await page.goto('/team-activities')
    await page.getByPlaceholder('Search activities').fill(title)
    await page.getByRole('combobox', { name: 'Activity period' }).click()
    await page.getByText('This week', { exact: true }).click()
    await page.getByRole('combobox', { name: 'Group by' }).press('Enter')
    await page.getByText('By member', { exact: true }).click()
    await page.reload()
    await expect(page.getByPlaceholder('Search activities')).toHaveValue(title)
    await expect(page.locator('.dailyTable h3')).toHaveText(`${me.name} · 3 · 1h 15m`)
    await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible()
    await page.goto('/weekly')
    await page.getByRole('button', { name: 'Report filters' }).click()
    await page.getByRole('combobox', { name: 'Client' }).fill(title)
    await page.locator('.ant-select-item-option').getByText(title).click()
    await expect(page.locator('.reportSummary strong').first()).toHaveText('3')
    await expect(page.locator('.weeklyTrend tbody')).toContainText('1h 15m')
    await page.goto('/monthly')
    await page.getByRole('button', { name: 'Report filters' }).click()
    await page.getByRole('combobox', { name: 'Client' }).fill(title)
    await page.locator('.ant-select-item-option').getByText(title).click()
    await expect(page.locator('.reportSummary strong').first()).toHaveText('3')
    await expect(page.getByRole('button', { name: title, exact: true }).last()).toBeVisible()
    for (const label of ['Excel', 'Export PDF']) {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 20000 }),
        page.getByRole('button', { name: label }).click(),
      ])
      const bytes = readFileSync(await download.path())
      if (label === 'Export PDF') expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
      else {
        const archive = unzipSync(bytes),
          strings = strFromU8(archive['xl/sharedStrings.xml'])
        expect(archive['xl/media/image1.png'].length).toBeGreaterThan(0)
        for (const text of ['Daily Activity Report', 'Weekly Summary', 'Monthly Summary'])
          expect(strFromU8(archive['xl/workbook.xml'])).toContain(text)
        for (const text of [title, 'INC-A/201', 'Service restored', 'site.txt', '1h 15m'])
          expect(strings).toContain(text)
      }
    }
    expect(errors).toEqual([])
  } finally {
    const { items } = await (await req.get('/api/daily?member=' + me.id)).json()
    for (const row of items.filter((r: { title: string }) => r.title.startsWith(title)))
      await req.delete(`/api/daily/${row.id}?version=${row.version}`, { headers })
  }
})
test('workspace logo can be cropped, saved, previewed and restored', async ({ page }) => {
  const req = page.request
  expect((await req.post('/api/login', { headers, data: login })).ok()).toBeTruthy()
  const { settings } = await (await req.get('/api/me')).json()
  test.skip(!!settings.logo, 'Preserve the configured workspace logo')
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Upload logo' })).toBeVisible()
  const saturday = page.getByRole('checkbox', { name: 'Sat', exact: true })
  await page.getByRole('link', { name: 'Work schedule' }).click()
  await expect(saturday).toBeInViewport()
  await saturday.click()
  await page.getByRole('button', { name: 'Discard', exact: true }).click()
  await expect(saturday).toBeChecked({ checked: settings.workingDays.includes(6) })
  await expect(page.getByRole('button', { name: 'Save settings' })).toBeDisabled()
  await page.getByRole('link', { name: 'Workspace', exact: true }).click()
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fcfcfc'
    ctx.fillRect(0, 0, 256, 256)
    ctx.strokeStyle = '#85234e'
    ctx.lineWidth = 24
    ctx.strokeRect(64, 64, 128, 128)
    return canvas.toDataURL('image/jpeg').split(',')[1]
  })
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'logo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
  await page.getByRole('slider').press('ArrowRight')
  await page.getByRole('checkbox', { name: 'Remove white background' }).check()
  await page.getByRole('button', { name: 'Use crop' }).click()
  await expect(page.getByAltText('Workspace logo preview')).toHaveAttribute('src', /^blob:/)
  const opacity = await page.getByAltText('Workspace logo preview').evaluate(async (el) => {
    const image = el as HTMLImageElement
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 384
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return [10, 192].map((p) => context.getImageData(p, p, 1, 1).data[3])
  })
  expect(opacity).toEqual([0, 255])
  try {
    await page.getByRole('button', { name: 'Save settings' }).click()
    await expect(page.locator('.brand img')).toHaveAttribute('src', /^\/api\/files\//)
    const { settings: updated } = await (await req.get('/api/me')).json()
    expect({ ...updated, logo: settings.logo }).toEqual(settings)
    const manifest = await (await req.get('/manifest.webmanifest')).json()
    expect(manifest.name).toBe(settings.appName)
    expect(manifest.icons[0].src).toBe('/api/brand/icon.png?v=' + updated.logo)
    await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', manifest.icons[0].src)
    await page.reload()
    await expect(page.getByAltText('Workspace logo preview')).toHaveAttribute('src', /^\/api\/files\//)
    await page.getByRole('button', { name: 'Restore default' }).click()
    await page.getByRole('button', { name: 'Save settings' }).click()
    await expect(page.locator('.brand img')).toHaveAttribute('src', '/mark.svg')
  } finally {
    const { settings: previous } = await (await req.get('/api/me')).json()
    if (previous.logo)
      await req.put('/api/settings', {
        headers,
        data: { previous, settings: { ...previous, logo: '' } },
      })
  }
})
