import { renderAlertEmail } from '@ops/shared/alert-email'
import { createExecutionContext, SELF } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { it, expect, vi } from 'vitest'
import { WorkerMailer } from 'worker-mailer'
import { alertEmailDefaults, type MonitoringAlert } from '@ops/shared'
import { admin, member, cookie, login, request, create, plan } from './testWorkspace'
import worker from './index'
import { uuid } from './core'
import { alertTick } from './alerts'
import { deliverAlerts, telegramText } from './alertDelivery'
import { httpStatus } from './httpCheck'

async function monitoring() {
  const code = 'MON' + uuid().slice(0, 8).toUpperCase()
  const project = await create('projects', {
    ...plan,
    code,
    name: 'Support',
    status: 'Active',
    owner: admin,
    members: [member],
    clientId: (await create('clients', { name: code })).id,
  })
  const path = `projects/${project.id}/alerts`
  const source = async (provider: string) =>
    (await request(path + '/sources', { name: 'Monitoring', provider })).json<{
      token: string
      id: string
    }>()
  const hook = (token: string, status = 'down', prtg = false) => {
    const data = { sensorId: '42', status, severity: 'P1', title: 'Router offline' }
    return SELF.fetch('https://ops.test/api/hooks/' + (prtg ? 'prtg' : 'json'), {
      method: 'POST',
      headers: prtg
        ? { 'Content-Type': 'application/x-www-form-urlencoded' }
        : { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: prtg ? new URLSearchParams({ ...data, token }) : JSON.stringify(data),
    })
  }
  const list = async (query = '', auth = cookie) =>
    (
      await (
        await request(`alerts?project=${project.id}&` + query, undefined, 'GET', auth)
      ).json<{ items: MonitoringAlert[] }>()
    ).items
  return { path, source, hook, list, project }
}
it('follows redirects before deciding health, deduplicates failures and recovers only on 200', async () => {
  const { path, list } = await monitoring()
  const input = {
    name: 'Customer portal',
    provider: 'HTTP',
    checkUrl: 'http://app.example.org/health',
    checkSeverity: 'P1',
  }
  const endpoint = path + '/sources'
  for (const checkUrl of [
    'http://localhost/',
    'http://127.1',
    'https://user:pass@example.org',
    'https://app.example.org/?token=test',
    'file:///status',
  ]) {
    expect((await request(endpoint, { ...input, checkUrl })).status).toBe(400)
  }
  const res = await request(endpoint, input)
  expect(res.status).toBe(201)
  const data = await res.json<{ id: string }>()
  expect(data).not.toHaveProperty('token')
  let status = 200
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    if (url === input.checkUrl) return Response.redirect('https://www.example.org/app/', 301)
    if (url === 'https://www.example.org/app/')
      return new Response(null, { status: 302, headers: { location: '../health' } })
    return new Response(null, { status })
  })
  const now = Date.now()
  const tick = (minute: number) => alertTick(env, now + minute * 60000)
  const count = async () => (await (await request('alerts?view=count')).json<{ count: number }>()).count
  const before = await count()
  try {
    await tick(0)
    await tick(0)
    expect(spy.mock.calls.map(([url]) => url)).toEqual([
      input.checkUrl,
      'https://www.example.org/app/',
      'https://www.example.org/health',
    ])
    expect(await list()).toEqual([])
    expect((await (await request(path)).json<{ sources: unknown[] }>()).sources[0]).toMatchObject({
      result: 'HTTP 200',
    })
    status = 503
    await tick(1)
    const [incident] = await list()
    expect(incident).toMatchObject({ severity: 'P1', message: expect.stringContaining('HTTP 503') })
    await tick(2)
    expect(await count()).toBe(before + 1)
    expect(await list()).toMatchObject([
      { id: incident.id, deadline: incident.deadline, occurrences: 2 },
    ])
    const source = endpoint + '/' + data.id
    expect((await request(source, { action: 'disable', version: 1 }, 'PUT')).status).toBe(200)
    status = 200
    await tick(3)
    expect(spy).toHaveBeenCalledTimes(9)
    expect(await list()).toHaveLength(1)
    expect((await request(source, { action: 'resume', version: 2 }, 'PUT')).status).toBe(200)
    await tick(4)
    expect(await count()).toBe(before)
    expect(await list()).toHaveLength(0)
    expect(await list('view=history')).toMatchObject([{ id: incident.id, closedAt: null }])
    status = 503
    await tick(5)
    expect((await list())[0].id).not.toBe(incident.id)
    await request(source, { action: 'disable', version: 3 }, 'PUT')
  } finally {
    spy.mockRestore()
  }
})
it('filters isolated P2 failures and keeps ACK, history and SLA within one fixed flap window', async () => {
  const { path, list } = await monitoring()
  const endpoint = path + '/sources'
  const { id } = await (
    await request(endpoint, {
      name: 'Portal',
      provider: 'HTTP',
      checkUrl: 'https://app.example.org/',
      checkSeverity: 'P2',
    })
  ).json<{ id: string }>()
  const start = Date.parse('2026-12-29T10:00:00+07:00')
  const spy = vi.spyOn(globalThis, 'fetch')
  const tick = async (minute: number, status = 503) => {
    spy.mockResolvedValueOnce(new Response(null, { status }))
    await alertTick(env, start + minute * 60000)
  }
  try {
    await tick(0)
    expect((await (await request(path)).json<{ sources: unknown[] }>()).sources[0]).toMatchObject({
      result: 'HTTP 503',
      pendingFailures: 1,
    })
    await tick(1, 200)
    await tick(2, 502)
    expect(await list()).toEqual([])
    expect(await list('view=history')).toEqual([])
    await tick(3)
    const [first] = await list()
    expect(first).toMatchObject({
      openedAt: new Date(start + 2 * 60000).toISOString(),
      occurrences: 2,
    })
    const notices = () =>
      env.DB.prepare('SELECT count(*) n FROM notifications WHERE entity=?')
        .bind(first.id)
        .first<number>('n')
    const initial = await notices()
    expect(initial).toBeGreaterThan(0)
    const url = 'alerts/' + first.id
    expect((await request(url, { action: 'acknowledge', version: first.version }, 'PUT')).status).toBe(
      200,
    )
    await tick(4, 200)
    expect(await list()).toEqual([])
    await tick(14)
    expect(await list()).toEqual([])
    await tick(15)
    expect(await list()).toMatchObject([
      {
        id: first.id,
        responder: admin,
        deadline: first.deadline,
        occurrences: 4,
      },
    ])
    expect(await notices()).toBe(initial)
    const details = await (await request(url)).json<{ events: { action: string; note: string }[] }>()
    expect(details.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'HTTP check failed', note: 'HTTP 502' }),
        expect.objectContaining({ action: 'Recovered' }),
        expect.objectContaining({ action: 'Problem returned' }),
      ]),
    )
    await tick(16, 200)
    await tick(18)
    await tick(19)
    const [second] = await list()
    expect(second.id).not.toBe(first.id)
    expect(second.responder).toBeNull()
    await tick(20, 200)
    const recovered = (await list('view=history')).find((a) => a.id === second.id)!
    expect(
      (await request('alerts/' + second.id, { action: 'close', version: recovered.version }, 'PUT'))
        .status,
    ).toBe(200)
    await tick(21)
    await tick(22)
    const [third] = await list()
    expect(third.id).not.toBe(second.id)
    await tick(23, 200)
    await tick(24)
    await tick(25)
    expect(await list()).toMatchObject([{ id: third.id, responder: null, stage: 1 }])
    // With no backup, a recurrence must not page the PIC early or lose the escalation.
    await tick(39)
    expect((await list())[0].stage).toBe(1)
    await tick(51)
    expect((await list())[0]).toMatchObject({ stage: 3, routedTo: admin })
  } finally {
    spy.mockRestore()
    await request(endpoint + '/' + id, { action: 'disable', version: 1 }, 'PUT')
  }
})
it.each(['P3', 'P4'])(
  'requires three consecutive %s failures after resuming a check',
  async (checkSeverity) => {
    const { path, list } = await monitoring()
    const { id } = await (
      await request(path + '/sources', {
        name: 'Portal',
        provider: 'HTTP',
        checkUrl: 'https://app.example.org/',
        checkSeverity,
      })
    ).json<{ id: string }>()
    const source = path + '/sources/' + id
    const start = Date.now()
    const spy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    const tick = (minute: number) => alertTick(env, start + minute * 60000)
    try {
      await tick(0)
      await request(source, { action: 'disable', version: 1 }, 'PUT')
      await request(source, { action: 'resume', version: 2 }, 'PUT')
      await tick(1)
      await tick(2)
      expect(await list()).toEqual([])
      await tick(3)
      expect(await list()).toMatchObject([{ severity: checkSeverity, occurrences: 3 }])
    } finally {
      spy.mockRestore()
      await request(source, { action: 'disable', version: 3 }, 'PUT')
    }
  },
)
it('stops HTTP checks on loops, unsafe redirects, excessive hops and network errors', async () => {
  const site = 'https://app.example.org/'
  let hops = 0
  const spy = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.redirect(site, 307))
    .mockResolvedValueOnce(Response.redirect('http://169.254.169.254/', 308))
    .mockRejectedValueOnce(new Error('network'))
    .mockImplementation(async () => Response.redirect(site + ++hops, 303))
  try {
    expect(await httpStatus(site)).toBe('Redirect loop')
    expect(await httpStatus(site)).toBe('Invalid or blocked destination')
    expect(await httpStatus(site)).toBe('Connection failed')
    expect(await httpStatus(site)).toBe('More than 5 redirects')
    expect(hops).toBe(6)
  } finally {
    spy.mockRestore()
  }
})
it('isolates monitoring sources, preserves the clock, claims once and distinguishes recovery from closure', async () => {
  const { source, hook, list, path, project } = await monitoring()
  const { token } = await source('JSON'),
    prtg = await source('PRTG')
  expect(await (await request(path)).text()).not.toContain(token)
  expect((await hook('invalid')).status).toBe(403)
  expect((await hook(token, 'Down', true)).status).toBe(403)
  expect((await hook(token)).status).toBe(200)
  const [first] = await list(`customer=${project.code}&severity=P1`)
  expect(Date.parse(first.deadline) - Date.parse(first.openedAt)).toBe(900000)
  expect((await hook(token)).status).toBe(200)
  const [repeat] = await list()
  expect(repeat).toMatchObject({ occurrences: 2, deadline: first.deadline })
  expect((await hook(prtg.token, 'Down', true)).status).toBe(200)
  expect(await list()).toHaveLength(2)
  const reader = await login('other'),
    engineer = await login('member')
  expect(await list('', reader)).toHaveLength(2)
  const url = 'alerts/' + first.id,
    ack = { action: 'acknowledge', version: repeat.version }
  expect(await (await request(url, undefined, 'GET', reader)).json()).toMatchObject({
    assigned: false,
    canClaim: true,
  })
  expect((await request(url, { ...ack, action: 'note', note: 'test' }, 'PUT', reader)).status).toBe(403)
  expect((await request(url, { ...ack, note: 'test' }, 'PUT', reader)).status).toBe(400)
  const second = (await list()).find((a) => a.id !== first.id)!
  expect(
    (await request('alerts/' + second.id, { ...ack, version: second.version }, 'PUT', reader)).status,
  ).toBe(200)
  const claims = await Promise.all([request(url, ack, 'PUT', engineer), request(url, ack, 'PUT')])
  expect(claims.map((r) => r.status).sort()).toEqual([200, 409])
  const owned = (await list('ack=owned')).find((a) => a.id === first.id)!
  expect((await request(url, { action: 'close', version: owned.version }, 'PUT')).status).toBe(409)
  const task = await create('tasks', {
    ...plan,
    project: project.id,
    title: 'Repair',
    assignee: member,
    status: 'To Do',
  })
  expect(
    (
      await request(
        url,
        { action: 'note', note: 'Investigating', task: task.id, version: owned.version },
        'PUT',
      )
    ).status,
  ).toBe(200)
  await hook(token, 'up')
  await hook(prtg.token, 'Up', true)
  expect(await list()).toHaveLength(0)
  const recovered = (await list('view=history&ack=owned', reader)).find((a) => a.id === first.id)!
  expect(
    (await request(url, { action: 'close', version: recovered.version }, 'PUT', reader)).status,
  ).toBe(403)
  expect(recovered.closedAt).toBeNull()
  expect((await request(url, { action: 'close', version: recovered.version }, 'PUT')).status).toBe(200)
  const details = await (await request(url)).json<{ events: { action: string }[] }>()
  expect(details.events.filter((e) => e.action === 'Acknowledged')).toHaveLength(1)
  expect(details.events).toContainEqual(
    expect.objectContaining({ note: 'Investigating', task: task.id }),
  )
  await hook(token)
  expect((await list())[0].id).not.toBe(first.id)
})
it('formats event names as data, not markup, in email', () => {
  const mail = renderAlertEmail(alertEmailDefaults, {
    event: '<img src=x> **test**',
    id: '12345678',
    severity: 'P1',
    route: 'L1',
    deadline: 'today',
    link: 'https://example.org/alerts/12345678',
  })
  expect(mail.html).toContain('<strong>&lt;img src=x&gt; **test**</strong>')
  expect(mail.html).toContain('Incident #12345678')
  expect(mail.html).toContain('Powered by <b>Orbitail</b>')
  expect(mail.text).not.toContain('!md')
})
it('keeps collecting muted events while another integration pages normally', async () => {
  const { path, source, hook, list, project } = await monitoring()
  const count = async () =>
    (await (await request('alerts?view=count', undefined, 'GET')).json<{ count: number }>()).count
  const projectCount = async () =>
    (await (await request(`projects/${project.id}/counts`, undefined, 'GET')).json<{ Alerts: number }>())
      .Alerts
  const before = await count()
  const staging = await source('JSON'),
    live = await source('JSON')
  const mute = (minutes: number, version: number) =>
    request(`${path}/sources/${staging.id}`, { action: 'mute', minutes, version }, 'PUT')
  expect((await mute(60, 1)).status).toBe(200)
  await hook(staging.token)
  await hook(staging.token)
  await hook(live.token)
  const rows = await list()
  expect(rows.find((a) => a.integration === staging.id)).toMatchObject({ stage: 0, occurrences: 2 })
  expect(rows.find((a) => a.integration === live.id)?.stage).toBeGreaterThan(0)
  expect(await count()).toBe(before + 1)
  expect(await projectCount()).toBe(1)
  // The current second (bucket 24) and earlier minutes (bucket 23) share the last bar.
  await env.DB.prepare('UPDATE alerts SET openedAt=? WHERE integration=?')
    .bind(new Date(Date.now() - 60000).toISOString(), staging.id)
    .run()
  const overview = await (
    await request(`alerts?view=overview&project=${project.id}`)
  ).json<{ open: unknown[]; hours: { opened: number }[] }>()
  expect(overview.open).toMatchObject([{ severity: 'P1', waiting: 1, muted: 1, owned: 0 }])
  expect(overview.hours).toHaveLength(24)
  expect(overview.hours.reduce((n, h) => n + h.opened, 0)).toBe(2)
  expect(await list('ack=muted')).toMatchObject([{ integration: staging.id }])
  expect(await list('ack=pending')).toMatchObject([{ integration: live.id }])
  expect((await mute(0, 1)).status).toBe(409)
  expect((await mute(0, 2)).status).toBe(200)
  expect(await count()).toBe(before + 2)
  expect(await projectCount()).toBe(2)
  await alertTick(env, Date.now() + 1000)
  expect((await list()).find((a) => a.integration === staging.id)?.stage).toBeGreaterThan(0)
})
it('rechecks muted problems, escalates once and stops paging after recovery', async () => {
  const { source, hook, list, path } = await monitoring()
  const now = Date.now(),
    muteUntil = new Date(now + 60000).toISOString()
  expect((await request(path, { muteUntil, backup: member, pic: admin }, 'PUT')).status).toBe(200)
  const { token } = await source('JSON')
  await hook(token)
  const [a] = await list()
  expect(a.stage).toBe(0)
  const count = () =>
    env.DB.prepare('SELECT count(*) n FROM notifications WHERE entity=?').bind(a.id).first<number>('n')
  expect(await count()).toBe(0)
  await alertTick(env, now + 61000)
  expect(await count()).toBeGreaterThan(0)
  await alertTick(env, Date.parse(a.backupAt))
  expect((await list())[0]).toMatchObject({ stage: 2, routedTo: member })
  const before = await count()
  await alertTick(env, Date.parse(a.deadline))
  await alertTick(env, Date.parse(a.deadline))
  expect(await count()).toBe(before! + 1)
  expect((await list())[0]).toMatchObject({ stage: 3, routedTo: admin })
  const inboxText = async () => {
    const { items } = await (
      await request('notifications')
    ).json<{ items: { entity: string; text: string }[] }>()
    return items.find((item) => item.entity === a.id)?.text
  }
  expect(await inboxText()).toBe('P1 · Monitoring · PM/PIC')
  await env.DB.prepare('UPDATE notifications SET text=? WHERE entity=? AND user=?')
    .bind(`P1 monitoring alert · PM/PIC · ${a.id.slice(0, 8)}`, a.id, admin)
    .run()
  expect(await inboxText()).toBe('P1 · Monitoring · PM/PIC')
  await hook(token, 'up')
  expect(
    await env.DB.prepare('SELECT nextAt FROM alerts WHERE id=?').bind(a.id).first('nextAt'),
  ).toBeNull()
})
it('formats Telegram updates in workspace time and escapes responder names', () => {
  const alert = {
    id: 'abcdef01',
    chat: '-1',
    messageId: 1,
    provider: 'HTTP',
    severity: 'P1' as const,
    openedAt: '2026-12-26T17:07:00Z',
    deadline: '2026-12-26T17:22:00Z',
    stage: 2,
    routedName: 'A & B',
    telegram: '123',
    owner: null,
    acknowledgedAt: null,
    recoveredAt: null,
  }
  const open = telegramText(alert, 'Asia/Jakarta')
  expect(open).toContain('27 Dec, 00:22')
  expect(open).toContain('tg://user?id=123">A &amp; B</a>')
  const claimed = { ...alert, owner: '<Alex>', acknowledgedAt: alert.deadline }
  expect(telegramText(claimed, 'Asia/Jakarta')).toContain('&lt;Alex&gt;')
  const recovered = telegramText({ ...claimed, recoveredAt: '2026-12-27T17:12:00Z' }, 'Asia/Jakarta')
  expect(recovered).toContain('Downtime: 24h 5m')
  expect(recovered).not.toContain('Acknowledge by')
})

it('links Telegram callbacks to the right group, message and assigned active responder', async () => {
  const { source, hook, list, path } = await monitoring()
  const { token } = await source('JSON')
  const bindings = Object.assign({}, env, {
    TELEGRAM_BOT_TOKEN: 'bot',
    TELEGRAM_WEBHOOK_SECRET: 'test',
    RESEND_API_KEY: 'test',
    ALERT_FROM: 'test@example.org',
  })
  expect(
    (
      await request(
        'alerts/contacts',
        { user: member, version: 0, telegram: '123', email: 'member@example.org' },
        'PUT',
      )
    ).status,
  ).toBe(200)
  expect(
    (
      await request(
        path,
        { nightGroup: '-123', officeGroup: '-123', recipients: [member], backup: member, email: true },
        'PUT',
      )
    ).status,
  ).toBe(200)
  await hook(token)
  const [a] = await list()
  const callback = (secret: string, chat = -123) =>
    worker.fetch(
      new Request('https://ops.test/api/hooks/telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
        body: JSON.stringify({
          callback_query: {
            id: 'q',
            from: { id: 123 },
            data: a.id,
            message: { chat: { id: chat }, message_id: 99 },
          },
        }),
      }),
      bindings,
      createExecutionContext(),
    )
  const send = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => Response.json({ ok: true, result: { message_id: 99 } }))
  try {
    await deliverAlerts(bindings)
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[0][1]?.body).not.toContain('Router offline')
    expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toMatchObject({
      to: ['member@example.org'],
      subject: expect.stringContaining(a.id.slice(0, 8)),
      text: expect.stringContaining('/alerts/' + a.id),
    })
    expect((await callback('wrong')).status).toBe(403)
    expect((await callback('test', -222)).status).toBe(200)
    expect(
      await env.DB.prepare('SELECT responder FROM alerts WHERE id=?').bind(a.id).first('responder'),
    ).toBeNull()
    expect((await callback('test')).status).toBe(200)
    expect(
      await env.DB.prepare('SELECT responder FROM alerts WHERE id=?').bind(a.id).first('responder'),
    ).toBe(member)
  } finally {
    send.mockRestore()
  }
})
it('renders the project template for night standby and retries the same email over TLS', async () => {
  const { source, hook, list, path, project } = await monitoring()
  const { token } = await source('JSON')
  const now = Date.now()
  const tomorrow = (new Date(now + 7 * 3600000).getUTCDay() + 1) % 7
  await env.DB.prepare(
    "INSERT OR REPLACE INTO app_settings(key,value,data_type,category) VALUES('workingDays',?,'array','Regional')",
  )
    .bind(JSON.stringify([tomorrow]))
    .run()
  await create('standby', {
    project: project.id,
    category: 'Support',
    member: admin,
    start: new Date(now - 60000).toISOString(),
    end: new Date(now + 3600000).toISOString(),
  })
  expect(
    (
      await request(
        'alerts/contacts',
        { user: admin, version: 0, telegram: null, email: 'admin@example.org' },
        'PUT',
      )
    ).status,
  ).toBe(200)
  for (const emailSubject of ['{{title}}', 'Alert\r\nBcc: someone@example.org']) {
    expect((await request(path, { email: true, emailSubject }, 'PUT')).status).toBe(400)
  }
  const policy = {
    email: true,
    backup: member,
    emailSubject: '[{{severity}}] {{route}} #{{id}}',
    emailBody: 'Claim by {{deadline}}',
  }
  expect((await request(path, policy, 'PUT')).status).toBe(200)
  expect((await hook(token)).status).toBe(200)
  const [a] = await list()
  expect(a).toMatchObject({ stage: 1, routedTo: admin })
  const smtp = vi
    .spyOn(WorkerMailer, 'send')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(undefined)
  const bindings = {
    ...env,
    SMTP_HOST: 'smtp.example.org',
    SMTP_USER: 'test',
    SMTP_PASSWORD: 'test',
    ALERT_FROM: 'ops@example.org',
    RESEND_API_KEY: 'unused',
  }
  try {
    await deliverAlerts(bindings)
    expect(smtp).toHaveBeenCalledWith(expect.objectContaining({ port: 465, secure: true }), {
      from: 'ops@example.org',
      to: ['admin@example.org'],
      subject: `[P1] L1 #${a.id.slice(0, 8)}`,
      html: expect.stringContaining(`/alerts/${a.id}`),
      text: `Claim by ${a.deadline.slice(0, 16).replace('T', ' ')} UTC\n\nhttps://office.codifiedtech.id/alerts/${a.id}\n\nPowered by Orbitail`,
    })
    expect((await request(path, { ...policy, version: 1, emailSubject: 'Updated' }, 'PUT')).status).toBe(
      200,
    )
    await env.DB.prepare('UPDATE alert_mail SET retryAt=0 WHERE alert=?').bind(a.id).run()
    await deliverAlerts(bindings)
    expect(smtp.mock.calls[1]).toEqual(smtp.mock.calls[0])
    expect(await env.DB.prepare('SELECT 1 FROM alert_mail WHERE alert=?').bind(a.id).first()).toBeNull()
  } finally {
    smtp.mockRestore()
    await env.DB.prepare("DELETE FROM app_settings WHERE key='workingDays'").run()
  }
})
