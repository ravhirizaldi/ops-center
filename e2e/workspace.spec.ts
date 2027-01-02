import { test, expect, type Page } from '@playwright/test'
import { phonePush } from './phonePush'
import { readFileSync } from 'node:fs'
const login = JSON.parse(readFileSync('apps/api/.wrangler/demo.json', 'utf8'))
async function signIn(page: Page, username = login.username) {
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(login.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.locator('.personalDesk .flightDeck h1')).toBeVisible({ timeout: 15000 })
}
test('Orbi reacts to each failed sign-in and respects reduced motion', async ({ page }) => {
  await page.route('**/api/login/config', (route) => route.fulfill({ json: { sitekey: '' } }))
  await page.route('**/api/login', (route) =>
    route.fulfill({ status: 401, json: { error: 'Invalid username or password' } }),
  )
  await page.goto('/')
  await page.getByLabel('Username').fill('pilot')
  const password = page.getByLabel('Password', { exact: true })
  await password.fill('wrong')
  await expect(page.locator('.pilotPaw').first()).toHaveCSS('transform', 'none')
  await page.evaluate(() => {
    document.addEventListener('animationstart', (event) => {
      if (event.animationName === 'loginShake') {
        document.body.dataset.shakes = String(Number(document.body.dataset.shakes || 0) + 1)
      }
    })
  })
  for (const count of ['1', '2']) {
    await password.press('Enter')
    await expect(page.getByRole('alert')).toHaveText('Invalid username or password')
    await expect(page.locator('body')).toHaveAttribute('data-shakes', count)
  }
  await password.fill('retry')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('.pilotHead')).toHaveCSS('animation-name', 'none')
  await expect(page.locator('.loginRelay')).toHaveCSS('animation-name', 'none')
})
test('phone sign-in fits with verification and field errors in both orientations', async ({ page }) => {
  await page.route('**/api/login/config', (route) => route.fulfill({ json: { sitekey: 'test' } }))
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.turnstile = {
        render(host, options) {
          host.style.minWidth = '300px'
          host.style.height = '65px'
          options.callback('test')
          return 'test'
        },
        remove() {}
      }`,
    }),
  )
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  const submit = page.getByRole('button', { name: 'Sign in' })
  await submit.click()
  await expect(page.getByText('Enter your password.')).toBeVisible()
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(submit).toBeInViewport({ ratio: 1 })
    await expect(page.getByLabel('Username')).toBeInViewport({ ratio: 1 })
    const bounds = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.scrollHeight,
    ])
    expect(bounds).toEqual([width, height])
  }
})
test('board is scoped to a project and can reveal empty stages', async ({ page }) => {
  await signIn(page)
  await page.goto('/tasks?view=Board')
  await expect(page.locator('.taskDesk .gridtable')).toBeVisible()
  await expect(page.locator('.taskDesk').getByText('Calendar', { exact: true })).toBeVisible()
  await expect(page.locator('.taskDesk').getByText('Board', { exact: true })).toHaveCount(0)
  const { items } = await (await page.request.get('/api/projects')).json()
  await page.goto(`/projects/${items[0].id}?tab=tasks&view=Board&q=empty-${Date.now()}`)
  await expect(page.locator('.board .lane')).toHaveCount(4)
  await expect(page.locator('.projectBoard').getByText('Calendar', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Card details' }).click()
  await page.getByText('Show all columns').click()
  await expect(page.locator('.board .lane')).toHaveCount(7)
})
test('two sessions receive task creates, comments, files and archive changes', async ({
  page,
  browser,
}) => {
  const member = await browser.newPage({ baseURL: 'http://localhost:5174' })
  const errors: string[] = []
  for (const p of [page, member]) p.on('pageerror', (e) => errors.push(e.message))
  await Promise.all([signIn(page), signIn(member, 'arif')])
  await expect(member.getByText('Administration', { exact: true })).toHaveCount(0)
  await member.getByRole('button', { name: 'Profile', exact: true }).click()
  await member.getByRole('menuitem', { name: 'My profile' }).click()
  await expect(member.getByRole('tab', { name: 'Avatar' })).toHaveCount(0)
  await member.getByRole('button', { name: 'Profile photo' }).click()
  await expect(member.getByRole('button', { name: 'Upload avatar' })).toBeVisible()
  await member.keyboard.press('Escape')
  await expect(member.getByRole('dialog')).toHaveCount(0)
  await expect(member.getByRole('heading', { name: 'Profile details' })).toBeVisible()
  await member.getByRole('menuitem', { name: 'Tasks', exact: true }).click()
  const title = `Network retest ${Date.now()}`
  await page.getByRole('button', { name: 'New task' }).click()
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('.ant-drawer')).toHaveCount(0)
  await expect(member.getByText(title)).toBeVisible({ timeout: 8000 })
  await member.getByText(title).click()
  await member.getByRole('button', { name: 'Open full page' }).click()
  await member.getByRole('tab', { name: 'Comments' }).click()
  await expect(member).toHaveURL(/tab=comments/)
  await member.reload()
  const composer = member.getByRole('textbox', { name: 'Comment', exact: true })
  await composer.click()
  await composer.pressSequentially('Ready for @may')
  await member.getByRole('option', { name: /@maya/ }).click()
  await member.getByRole('button', { name: 'Post' }).click()
  const comment = member.locator('.commentEntry').filter({ hasText: 'Ready for @maya' }).first()
  await expect(comment.getByRole('link', { name: '@maya', exact: true })).toHaveAttribute(
    'href',
    /^\/users\//,
  )
  await page.getByText(title).click()
  await page.getByRole('button', { name: 'Open full page' }).click()
  await expect(page.locator('h1')).toHaveText(title)
  const session = 'Field work ' + Date.now()
  await page.getByRole('button', { name: 'Add activity' }).click()
  await expect(page.getByRole('dialog')).toContainText(title)
  await page.getByLabel('Activity title').fill(session)
  await page.locator('summary').filter({ hasText: 'Work context' }).click()
  await page.getByLabel('Update related task status').press('Enter')
  await page
    .locator('.ant-select-item-option-content')
    .filter({ hasText: /^In Progress$/ })
    .click()
  const [saved] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/daily') && r.request().method() === 'POST'),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ])
  expect(saved.status()).toBe(201)
  const activity = await saved.json()
  try {
    expect((await (await page.request.get('/api/tasks/' + activity.task)).json()).status).toBe(
      'In Progress',
    )
    await member.getByRole('tab', { name: 'Activities', exact: true }).click()
    await member.getByRole('button', { name: session }).click()
    await expect(member.getByRole('dialog')).toContainText(session)
    await expect(member.getByRole('button', { name: 'Edit activity' })).toHaveCount(0)
    await member.keyboard.press('Escape')
  } finally {
    await page.request.delete(`/api/daily/${activity.id}?version=${activity.version}`, {
      headers: { 'X-Ops': '1' },
    })
  }
  await page.getByRole('tab', { name: 'Files' }).click()
  const buffer = await page.screenshot()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'evidence.png', mimeType: 'image/png', buffer })
  const link = page.getByText('Download', { exact: true })
  await expect(link).toBeVisible()
  const url = await link.getAttribute('href')
  expect((await member.request.get(url!)).headers()['content-type']).toBe('image/png')
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: 'Delete' }).click()
  await member.getByRole('tab', { name: 'Overview' }).click()
  await expect(member.getByText('Archived', { exact: true })).toBeVisible()
  expect(errors).toEqual([])
  await member.close()
})
test('two engineers share a morning visit, then split into separate Jakarta visits', async ({
  page,
}) => {
  await phonePush(page)
  await page.context().grantPermissions(['notifications'])
  await signIn(page)
  const headers = { 'X-Ops': '1' }
  const date = '2031-05-14'
  const prefix = 'Network maintenance ' + Date.now()
  const names = ['Arif Wijaya', 'Bima Setiawan']
  const { users } = await (await page.request.get('/api/workspace')).json()
  const engineers = names.map((name) => users.items.find((u: { name: string }) => u.name === name).id)
  const form = page.getByRole('dialog')
  page.setDefaultTimeout(7000)
  const visits = page.locator('.visit').filter({ hasText: prefix })
  async function save(site: string, start?: string, end?: string) {
    await form.getByLabel('Visit purpose').fill(prefix)
    await form.getByLabel('Destination').fill(site)
    const project = form.getByLabel('Project', { exact: true })
    const task = form.getByLabel('Related task (optional)')
    const choose = async (text: string) =>
      page
        .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
        .filter({ hasText: text })
        .click()
    await expect(project).toBeDisabled()
    await form.getByLabel('Client', { exact: true }).click()
    await choose('Citra Retail')
    await expect(task).toBeDisabled()
    await project.click()
    await choose('Branch network rollout')
    if (start === '10:00') {
      await task.click()
      await choose('Confirm branch access window')
    }
    await expect(form.getByLabel('Destination')).toHaveValue(site)
    if (start && end) {
      await form.getByLabel('From').fill(start)
      await form.getByLabel('Until').fill(end)
      await form.getByLabel('Visit purpose').click()
    }
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith('/api/schedules') && r.request().method() === 'POST',
        { timeout: 10000 },
      ),
      form.getByRole('button', { name: 'Save', exact: true }).click(),
    ])
    expect(response.status()).toBe(201)
    await expect(form).toHaveCount(0)
    return response.json()
  }
  try {
    await page.goto('/duty?date=' + date)
    await page.getByRole('button', { name: 'Plan visit', exact: true }).click()
    for (const name of names) {
      await form.getByLabel('Engineers').fill(name)
      await page.locator('.ant-select-item-option-content').getByText(name, { exact: true }).click()
    }
    await form.getByLabel('Engineers').press('Escape')
    await form.getByLabel('All day').click()
    const shared = await save('DJKI', '10:00', '12:00')
    expect(shared.participants.sort()).toEqual([...engineers].sort())
    expect(shared.start).toBe(date + 'T03:00:00.000Z')
    const sharedRow = visits.filter({ hasText: 'DJKI' })
    expect(shared.task).toBeTruthy()
    await expect(sharedRow).toContainText('Citra Retail')
    await sharedRow.getByRole('button', { name: 'Edit' }).click()
    await expect(form).toContainText('Confirm branch access window')
    await form.getByLabel('Client', { exact: true }).click()
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
      .filter({ hasText: 'Nusa Logistics' })
      .click()
    await expect(form).not.toContainText('Branch network rollout')
    await expect(form.getByLabel('Related task (optional)')).toBeDisabled()
    await expect(form.getByLabel('Destination')).toHaveValue('DJKI')
    await page.reload()
    await expect(sharedRow).toBeVisible()
    for (const [i, site, start, end] of [
      [0, 'DPR', '13:00', '14:00'],
      [1, 'TTME', '15:00', '17:00'],
    ] as const) {
      await sharedRow.getByRole('button', { name: 'Next visit' }).click()
      await page.getByRole('menuitem', { name: names[i] }).click()
      const next = await save(site, start, end)
      expect(next.participants).toEqual([engineers[i]])
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    await expect(visits).toHaveCount(3)
    for (const [i, time] of ['10:00 – 12:00', '13:00 – 14:00', '15:00 – 17:00'].entries())
      await expect(visits.nth(i)).toContainText(time)
    await page.getByRole('button', { name: 'Calendar', exact: true }).click()
    await expect(page.locator('.fc-dayGridMonth-view')).toBeVisible()
    const cell = page.locator(`.fc-daygrid-day[data-date="${date}"]`)
    await cell.locator('.fc-more-link').click()
    await expect(form.locator('.calSummary button').filter({ hasText: prefix })).toHaveCount(3)
    await expect(form).toContainText('TTME')
    await page.reload()
    await expect(form).toContainText('DJKI')
    await page.keyboard.press('Escape')
    await expect(form).toHaveCount(0)
    await cell.locator('.fc-daygrid-day-number').click()
    await expect(page.locator('.fc-timeGridDay-view')).toBeVisible()
    await expect(page).toHaveURL(/layer=Visits/)
    await page.getByText('Agenda', { exact: true }).click()
    const itinerary = page.locator('.fc-list-event').filter({ hasText: prefix })
    await expect(itinerary).toHaveCount(3)
    await expect(itinerary.first()).toContainText('DJKI')
    for (const name of names) await expect(itinerary.first()).toContainText(name)
    await page.getByRole('button', { name: 'Calendar filters' }).click()
    await page.getByRole('combobox', { name: 'Engineer', exact: true }).click()
    await page.locator('.phoneOptions').getByRole('button', { name: names[0] }).click()
    await expect(page).toHaveURL(/person=/)
    await page.reload()
    await expect(itinerary).toHaveCount(2)
    await expect(itinerary.last()).toContainText('DPR')
    await page.getByText('Week', { exact: true }).click()
    await expect(
      page.locator('.fc-timeGridWeek-view .calVisits').filter({ hasText: prefix }),
    ).toHaveCount(2)
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('/duty?date=' + date)
    await page.getByPlaceholder('Search visits').pressSequentially('Arif')
    await expect(visits).toHaveCount(2)
    await page.getByRole('button', { name: 'Next day' }).click()
    await expect(page).toHaveURL(/date=2031-05-15/)
    await page.getByRole('button', { name: 'Plan visit', exact: true }).click()
    await form.getByLabel('Engineers').fill(names[0])
    await page.locator('.ant-select-item-option-content').getByText(names[0], { exact: true }).click()
    await form.getByLabel('Engineers').press('Escape')
    const full = await save('DJKI')
    expect(full.start).toBe('2031-05-14T17:00:00.000Z')
    expect(full.end).toBe('2031-05-15T17:00:00.000Z')
    await expect(visits).toHaveCount(1)
    await expect(visits).toContainText('All day')
    await visits.getByRole('button', { name: 'Delete visit' }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(visits).toHaveCount(0)
    await page.reload()
    await expect(page.getByText('No matching visits')).toBeVisible()
  } finally {
    const { items } = await (
      await page.request.get('/api/schedules?q=' + encodeURIComponent(prefix))
    ).json()
    for (const r of items)
      if (r.title === prefix)
        await page.request.put('/api/schedules/' + r.id, { headers, data: { ...r, archived: true } })
  }
})
test('all main routes fit desktop and tablet viewports', async ({ page }) => {
  await phonePush(page)
  await page.context().grantPermissions(['notifications'])
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page)
  for (const [route, selector] of Object.entries({
    home: '.dashGrid',
    overview: '.dashGrid',
    projects: '.portfolioSwitch',
    mine: '.gridtable',
    tasks: '.gridtable',
    daily: '.dailyScroll',
    'team-activities': '.dailyScroll',
    weekly: '.reportBody',
    monthly: '.reportBody',
    submissions: '.reportCards',
    schedules: '.fc',
    timeline: '.gantt',
    renewals: '.renewalTools',
    'directory?tab=users': '.gridtable',
    'directory?tab=teams': '.gridtable',
    'directory?tab=clients': '.gridtable',
    'directory?tab=upstreams': '.gridtable',
    duty: '.dutyLayout',
    notifications: '.surface',
    activity: '.surface',
    administration: '.detailTabs',
    settings: '.fields',
  })) {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.evaluate((route) => {
      history.pushState(null, '', '/' + route)
      dispatchEvent(new PopStateEvent('popstate'))
    }, route)
    await expect(page.locator('main ' + selector).first(), route).toBeVisible()
    if (route === 'schedules') {
      await page.getByLabel('Calendar date').click()
      await expect(page.locator('.ant-picker-month-panel:visible td')).toHaveCount(12)
      await page.keyboard.press('Escape')
      const mounted = await page.locator('.calendar .fc').elementHandle()
      await page.getByRole('button', { name: 'Next period' }).click()
      await expect(page.locator('.calendar .fc')).toBeVisible()
      expect(await mounted.evaluate((el) => el.isConnected)).toBe(true)
      const grid = page.locator('.calendar .fc-col-header')
      const initial = await grid.evaluate((el) => el.clientWidth)
      const toggle = page.getByRole('button', { name: 'Toggle sidebar' })
      await toggle.click()
      await expect.poll(() => grid.evaluate((el) => el.clientWidth)).toBeGreaterThan(initial + 150)
      await toggle.click()
      await expect.poll(() => grid.evaluate((el) => el.clientWidth)).toBe(initial)
    }
    for (const [width, height] of [
      [1280, 720],
      [1366, 768],
      [1440, 900],
      [1920, 1080],
      [768, 1024],
      [1024, 768],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      const overflow = () =>
        page.evaluate(() => {
          const el = document.documentElement,
            m = document.querySelector('main')!
          return [el.scrollWidth - el.clientWidth, m.scrollWidth - m.clientWidth]
        })
      await expect.poll(overflow, { message: route + ': ' + width }).toEqual([0, 0])
      if (route === 'submissions' && width >= 700) {
        const nestedScroll = await page
          .locator('main .reportCards')
          .first()
          .evaluate((body) => {
            for (let el: HTMLElement | null = body; el && el !== document.body; el = el.parentElement) {
              const y = getComputedStyle(el).overflowY
              if (y === 'scroll' || (y === 'auto' && el.scrollHeight > el.clientHeight)) return true
            }
            return false
          })
        expect(nestedScroll).toBe(false)
      }
      if ((route === 'schedules' && width >= 700) || route.startsWith('directory?')) {
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight))
          .toBe(0)
      }
      if (width === 390) {
        await expect(page.locator('.phoneDock')).toBeInViewport()
        if (route === 'home')
          await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible()
        if (route === 'schedules')
          await expect(page.getByRole('region', { name: 'Choose a day' })).toBeVisible()
        if (route === 'notifications') {
          const widths = await page
            .locator('.inboxList .ant-segmented-item')
            .evaluateAll((items) => items.map((item) => item.clientWidth))
          expect(widths).toHaveLength(3)
          expect(Math.min(...widths)).toBeGreaterThan(90)
          expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
        }
      }
    }
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('button', { name: 'Toggle theme' }).click()
  await expect(page.locator('.ant-app')).toHaveClass(/dark/)
  expect(errors).toEqual([])
})
