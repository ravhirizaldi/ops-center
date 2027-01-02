import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

test('members share event minutes live and retain the finalized revision', async ({ page, browser }) => {
  const member = await browser.newPage({
    baseURL: 'http://localhost:5174',
    viewport: { width: 768, height: 900 },
  })
  const login = JSON.parse(readFileSync('apps/api/.wrangler/demo.json', 'utf8'))
  const headers = { 'X-Ops': '1' }
  const sent = new Set<string>()
  await member.addInitScript(() =>
    localStorage.setItem('ops-ui', JSON.stringify({ state: { dark: true }, version: 0 })),
  )
  for (const [p, username] of [
    [page, login.username],
    [member, 'arif'],
  ] as const) {
    await p.request.post('/api/login', { headers, data: { ...login, username } })
    p.on('websocket', (ws) =>
      ws.on('framesent', (frame) => {
        if (frame.payload.toString().includes('"type":"minutes"')) sent.add(username)
      }),
    )
  }
  const { me } = await (await page.request.get('/api/me')).json()
  const data = {
    title: `Minutes ${Date.now()}`,
    type: 'Meeting',
    status: 'Scheduled',
    organizer: me.id,
    participants: [],
    start: '2026-01-09T01:00:00.000Z',
    end: '2026-01-09T02:00:00.000Z',
  }
  const event = await (await page.request.post('/api/schedules', { headers, data })).json()
  const path = `/schedules/${event.id}/minutes`
  try {
    await Promise.all([page.goto(path), member.goto(path)])
    await expect(page.getByText('Create Minutes of Meeting')).toBeVisible()
    await member.getByText('Create Minutes of Meeting').click()
    await member.getByRole('textbox', { name: 'Discussion' }).fill('Phase one')
    await expect(page.getByText('Phase one')).toBeVisible({ timeout: 12000 })
    await page.getByText('Edit document').click()
    await page.getByRole('textbox', { name: 'Discussion' }).press('Control+a')
    await page.keyboard.insertText('Phase two')
    await expect(member.getByRole('textbox', { name: 'Discussion' })).toHaveText('Phase two', {
      timeout: 12000,
    })
    expect(sent.size).toBe(2)
    await page.getByRole('button', { name: 'Table', exact: true }).click()
    await page.getByLabel('Row 1 column 1').fill('Budget')
    await expect(member.getByLabel('Row 1 column 1')).toHaveValue('Budget')
    await page.getByText('Finalize', { exact: true }).click()
    await expect(member.getByText('New revision')).toBeVisible()
    for (const [label, signature] of [
      ['PDF', '%PDF'],
      ['Word (.docx)', 'PK'],
    ]) {
      await page.getByRole('button', { name: 'Download' }).click()
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByText(label, { exact: true }).click(),
      ])
      expect(
        readFileSync(await download.path())
          .subarray(0, signature.length)
          .toString(),
      ).toBe(signature)
    }
    await member.getByText('New revision').click()
    await member.getByRole('textbox', { name: 'Discussion' }).press('Control+a')
    await member.keyboard.insertText('New draft')
    await expect(page.getByText('New draft')).toBeVisible({ timeout: 10000 })
    await expect(page.getByRole('cell', { name: 'Budget' })).toBeVisible()
    expect(
      (await (await page.request.get(`/api/minutes/${event.id}?revision=1`)).json()).record.document
        .discussion,
    ).toContain('Phase two')
    await page.getByText('Edit document').click()
    const local = page.getByRole('textbox', { name: 'Discussion' })
    await local.press('Control+a')
    await page.keyboard.insertText('Keep this draft')
    const remote = (await (await member.request.get(`/api/minutes/${event.id}`)).json()).record
    const saved = await member.request.put('/api/minutes', {
      headers,
      data: {
        event: event.id,
        version: remote.version,
        action: 'save',
        document: { ...remote.document, discussion: 'Other edit' },
      },
    })
    expect(saved.ok()).toBeTruthy()
    await expect(page.getByText('Discard mine & reload')).toBeVisible()
    await expect(local).toHaveText('Keep this draft')
    await page.getByText('Discard mine & reload').click()
    await expect(page.getByText('Other edit')).toBeVisible()
  } finally {
    await member.close()
    await page.request.put(`/api/schedules/${event.id}`, { headers, data: { ...event, archived: true } })
  }
})
