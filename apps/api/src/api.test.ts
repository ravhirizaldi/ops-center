import { createExecutionContext, createScheduledController, SELF } from 'cloudflare:test'
import { Buffer } from 'node:buffer'
import { env } from 'cloudflare:workers'
import { afterEach, describe, it, expect, vi } from 'vitest'
import {
  contractStatus,
  zoomInvitation,
  defaults,
  renewalExpiry,
  renewalDays,
  noticeSchema,
  type LabEntry,
  type Renewal,
  conflicts,
  gaps,
  progress,
  summarize,
  dailyStates,
  type Daily,
  type Row,
  type ProjectDocument,
} from '@ops/shared'
import { admin, member, other, password, cookie, login, request, create, plan } from './testWorkspace'
import worker from './index'
import { uuid } from './core'
import { cleanFiles, runJobs, checkRenewals, eventTick } from './jobs'
import { sendPending } from './push'
import { reminders } from './reports'
import { createHash } from 'node:crypto'

it('advances events once per boundary and respects a late organizer cancellation', async () => {
  const start = Date.now() + 3600000
  const end = start + 3600000
  const event = await create('schedules', {
    title: 'Review',
    type: 'Meeting',
    organizer: member,
    participants: [other],
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    status: 'Scheduled',
  })
  const path = 'schedules/' + event.id
  const read = async () => (await request(path)).json<Row>()
  await eventTick(env, start - 1)
  expect(await read()).toMatchObject({ status: 'Scheduled', version: 1 })
  const confirmed = await create('schedules', {
    ...event,
    status: 'Confirmed',
    start: new Date(start + 1000).toISOString(),
  })
  await eventTick(env, start)
  await eventTick(env, start)
  expect(await read()).toMatchObject({ status: 'In Progress', version: 2 })
  await eventTick(env, end)
  expect(await (await request('schedules/' + confirmed.id)).json<Row>()).toMatchObject({
    status: 'Completed',
    version: 2,
  })
  const completed = await read()
  expect(completed).toMatchObject({ status: 'Completed', version: 3 })
  const cancel = { ...completed, status: 'Cancelled' }
  expect((await request(path, cancel, 'PUT', await login('other'))).status).toBe(403)
  expect((await request(path, cancel, 'PUT', await login('member'))).status).toBe(200)
  await eventTick(env, end + 60000)
  expect(await read()).toMatchObject({ status: 'Cancelled', version: 4 })
  expect(
    await env.DB.prepare('SELECT count(*) FROM activity_logs WHERE entity=? AND actor IS NULL')
      .bind(event.id)
      .first('count(*)'),
  ).toBe(2)
})

it('enforces private, team and workspace Labs visibility and author-only edits and history', async () => {
  const team = uuid()
  await env.DB.prepare('INSERT INTO teams(id,name) VALUES(?,?)').bind(team, 'Storage').run()
  await env.DB.prepare('UPDATE users SET team=? WHERE id IN (?,?)').bind(team, member, other).run()
  const author = await login('member'),
    peer = await login('other')
  const created = await request(
    'labs',
    {
      title: 'Diskcheck',
      team: null,
      notes: '',
      tags: [],
      links: [{ href: '/directory?tab=clients', label: 'Clients' }],
      content: { tool: 'cookbook', platform: 'Linux', impact: 'Read-only', code: 'df -h', expected: '' },
    },
    'POST',
    author,
  )
  expect(created.status).toBe(201)
  const item = await created.json<LabEntry>()
  const path = `labs/${item.id}`
  const get = async (path: string) => (await request(path, undefined, 'GET', peer)).json()
  const search = 'search?labs=1&q=Diskcheck'
  expect(await get(search)).toEqual([])
  expect((await request(path, { ...item, team }, 'PUT', author)).status).toBe(200)
  expect(await get(search)).toMatchObject([{ id: item.id, kind: 'lab' }])
  expect(await get('labs')).toMatchObject({ items: [{ id: item.id, links: item.links }] })
  expect(await get(`${path}/history`)).toMatchObject({ items: [] })
  expect((await request(path, { ...item, version: 2, owner: other }, 'PUT', peer)).status).toBe(404)
  expect((await request(path, item, 'PUT', author)).status).toBe(409)
  await env.DB.prepare('UPDATE users SET team=NULL WHERE id=?').bind(other).run()
  expect(await get(search)).toEqual([])
  expect(await get('labs')).toMatchObject({ items: [] })
  const shared = { ...item, version: 2, workspace: true }
  expect((await request(path, { ...shared, team }, 'PUT', author)).status).toBe(400)
  expect((await request(path, shared, 'PUT', author)).status).toBe(200)
  expect(await get(search)).toMatchObject([{ id: item.id, kind: 'lab' }])
  expect(await get('labs')).toMatchObject({ items: [{ id: item.id, workspace: true, team: null }] })
  expect(await get(`${path}/history`)).toMatchObject({ items: [] })
  expect((await request(path, { ...item, version: 3 }, 'PUT', peer)).status).toBe(404)
  expect((await request(path, { ...item, version: 3 }, 'PUT', author)).status).toBe(200)
  expect(await get(search)).toEqual([])
  expect(await get('labs')).toMatchObject({ items: [] })
})
it('never serves cacheable SPA HTML for a stale module', async () => {
  const res = await SELF.fetch('https://ops.test/assets/Shell-expired.js')
  expect(res.status).toBe(404)
  expect(res.headers.get('Cache-Control')).toContain('no-store')
  expect(await res.text()).toBe('')
})
it('serves only current workspace branding to signed-out devices', async () => {
  const config = await (await SELF.fetch('https://ops.test/api/login/config')).json()
  expect(config).toEqual({ appName: defaults.appName, logo: '', sitekey: env.TURNSTILE_SITEKEY ?? '' })
  const id = uuid()
  await env.DB.prepare(
    "INSERT INTO attachments(id,actor,name,mime,size) VALUES(?,?,'private.png','image/png',5)",
  )
    .bind(id, admin)
    .run()
  await env.FILES.put(id, 'bytes')
  const icon = await SELF.fetch(`https://ops.test/api/brand/icon.png?v=${id}`, { redirect: 'manual' })
  expect(icon.status).toBe(302)
  expect(icon.headers.get('Location')).toContain('/icon-512.png')
})
it('limits profile changes and other-device revocation to the signed-in member', async () => {
  const own = await login('member'),
    second = await login('member')
  const profile = { name: 'Member', contact: 'Ext 41', version: 1 }
  expect((await request('me', { ...profile, role: 'Administrator' }, 'PUT', own)).status).toBe(400)
  expect((await request('me', profile, 'PUT', own)).status).toBe(200)
  expect((await request('me', profile, 'PUT', own)).status).toBe(409)
  const rows = await (await request('me/devices', undefined, 'GET', own)).json<unknown[]>()
  expect(rows.length).toBeGreaterThanOrEqual(2)
  expect(rows).toEqual(
    rows.map((_, i) => ({ current: i ? 0 : 1, android: 0, expires: expect.any(Number) })),
  )
  expect((await request('me/devices', undefined, 'DELETE', own)).status).toBe(200)
  expect((await request('me', undefined, 'GET', second)).status).toBe(401)
  expect((await request('me', undefined, 'GET', own)).status).toBe(200)
  expect((await request('me')).status).toBe(200)
})
it('rejects invalid credentials, CSRF, bad inputs and revoked sessions', async () => {
  expect((await request('login', { username: 'admin', password: 'wrong' })).status).toBe(401)
  expect(
    (await SELF.fetch('https://ops.test/api/logout', { method: 'POST', headers: { cookie } })).status,
  ).toBe(403)
  expect((await request('tasks', {})).status).toBe(400)
  const auth = await login('other')
  await request('logout', {}, 'POST', auth)
  expect((await request('me', undefined, 'GET', auth)).status).toBe(401)
})
it('protects browser reads, rejected requests and HTTPS session cookies', async () => {
  const denied = await SELF.fetch('https://ops.test/api/me', {
    headers: { cookie, 'Sec-Fetch-Site': 'same-site', Origin: 'https://other.ops.test' },
  })
  expect(denied.status).toBe(403)
  for (const res of [denied, await request('me'), await request('me', undefined, 'GET', '')]) {
    expect(res.headers.get('Cache-Control')).toContain('no-store')
    expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(res.headers.get('Strict-Transport-Security')).toContain('max-age=')
  }
  const signed = await request('login', { username: 'member', password })
  const header = signed.headers.get('Set-Cookie')!
  expect(header).toMatch(/^__Host-ops=[a-f0-9]{64};/)
  for (const flag of ['HttpOnly', 'SameSite=Strict', 'Secure', 'Path=/']) expect(header).toContain(flag)
  expect(header).not.toContain('Domain=')
})
it('applies backoff before database access and bounds sign-in payloads', async () => {
  const limited = await worker.fetch(
    new Request('https://ops.test/api/me', { headers: { cookie } }),
    { ...env, API_BURST: { limit: async () => ({ success: false }) } },
    createExecutionContext(),
  )
  expect(limited.status).toBe(429)
  expect(limited.headers.get('Retry-After')).toBe('10')
  expect(limited.headers.get('Cache-Control')).toContain('no-store')
  expect(
    (await request('login', { username: 'member', password, extra: 'a'.repeat(8192) })).status,
  ).toBe(413)
})
it('keeps account and password windows separate, with a fixed expiry', async () => {
  const expires = Date.now() + 120000
  for (const [key, attempts] of [
    ['account:member', 25],
    [`password:${admin}`, 5],
  ] as const) {
    await env.DB.prepare('INSERT INTO login_windows(key,attempts,expires) VALUES(?,?,?)')
      .bind(createHash('sha256').update(key).digest('hex'), attempts, expires)
      .run()
  }
  const blocked = await request('login', { username: 'MEMBER', password })
  expect(blocked.status).toBe(429)
  expect(blocked.headers.get('Set-Cookie')).toBeNull()
  expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0)
  expect(Number(blocked.headers.get('Retry-After'))).toBeLessThanOrEqual(120)
  expect((await request('password', { user: admin, current: password, password })).status).toBe(429)
  expect((await request('me')).status).toBe(200)
  await env.DB.prepare('UPDATE login_windows SET expires=0 WHERE expires=?').bind(expires).run()
  await login('member')
})
it('requires the login challenge for the production host before counting password attempts', async () => {
  const hostname = 'office.codifiedtech.id'
  const bindings = Object.assign({}, env, { TURNSTILE_SITEKEY: 'test', TURNSTILE_SECRET: 'test' })
  const submit = (config: typeof env) =>
    worker.fetch(
      new Request(`https://${hostname}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Ops': '1' },
        body: JSON.stringify({ username: 'member', password, 'cf-turnstile-response': 'test' }),
      }),
      config,
      createExecutionContext(),
    )
  const verify = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('Unexpected network request'))
    .mockResolvedValueOnce(Response.json({ success: true, action: 'login', hostname: 'other.test' }))
    .mockResolvedValueOnce(Response.json({ success: true, action: 'signup', hostname }))
    .mockResolvedValueOnce(Response.json({ success: false }))
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce(Response.json({ success: true, action: 'login', hostname }))
  try {
    expect((await submit(env)).status).toBe(503)
    for (const status of [403, 403, 403, 503]) {
      const denied = await submit(bindings)
      expect(denied.status).toBe(status)
      expect(denied.headers.get('Set-Cookie')).toBeNull()
    }
    const key = createHash('sha256').update('account:member').digest('hex')
    expect(
      await env.DB.prepare('SELECT attempts FROM login_windows WHERE key=?').bind(key).first(),
    ).toBeNull()
    expect((await submit(bindings)).status).toBe(200)
  } finally {
    verify.mockRestore()
  }
})
it('signs the whole day, enforces review permissions and reopens corrections', async () => {
  const date = '2025-04-08',
    path = 'day-reports?date=' + date
  const author = await login('member'),
    manager = await login('other')
  const sign = (action: string, version: number, auth: string) =>
    request(path, { action, version, member }, 'POST', auth)
  expect((await sign('submit', 0, author)).status).toBe(400)
  const entry = await (
    await request('daily', { date, title: 'Router repair', required: true }, 'POST', author)
  ).json<Daily>()
  expect((await sign('submit', 1, manager)).status).toBe(403)
  expect((await sign('submit', 1, author)).status).toBe(200)
  expect((await sign('review', 2, author)).status).toBe(403)
  expect((await sign('review', 2, manager)).status).toBe(403)
  await env.DB.prepare('UPDATE users SET superior=? WHERE id=?').bind(other, member).run()
  expect((await sign('review', 2, manager)).status).toBe(200)
  const follow = {
    ...plan,
    title: 'Replace router',
    assignee: member,
    status: 'To Do',
    followUpOf: { id: entry.id, version: 1 },
  }
  expect((await request('tasks', follow, 'POST', manager)).status).toBe(403)
  expect((await request('tasks', follow, 'POST', author)).status).toBe(201)
  expect((await request('tasks', follow, 'POST', author)).status).toBe(409)
  expect((await sign('submit', 1, author)).status).toBe(409)
  expect(await (await request(path)).json()).toContainEqual(
    expect.objectContaining({ member, version: 4, status: 'Draft', reviewer: null }),
  )
})
it('separates overlapping standby hours from work, excuses leave and reminds once', async () => {
  const date = '2025-04-09',
    path = 'day-reports?date=' + date
  const span = { start: date + 'T01:00:00.000Z', end: date + 'T13:00:00.000Z' }
  await create('availability', { ...span, member: other, status: 'Leave' })
  for (const start of [span.start, date + 'T04:00:00.000Z'])
    await create('standby', { ...span, start, member, category: defaults.standbyCategories[0] })
  const list = await (await request(path)).json()
  expect(list).toContainEqual(expect.objectContaining({ member: other, status: 'On leave' }))
  expect(list).toContainEqual(expect.objectContaining({ member, coverage: 720, duration: 0 }))
  const auth = await login('member')
  expect((await request(path, { member, action: 'submit', version: 0 }, 'POST', auth)).status).toBe(200)
  for (let i = 0; i < 2; i++) await (await reminders(env.DB, defaults, Date.parse(span.end))).run()
  expect(
    (
      await env.DB.prepare(
        "SELECT user FROM notifications WHERE kind='daily' AND entity=? AND dedup LIKE 'daily:%'",
      )
        .bind(date)
        .all()
    ).results,
  ).toEqual([{ user: admin }])
  await create('standby', {
    ...span,
    end: date + 'T15:00:00.000Z',
    member,
    category: defaults.standbyCategories[0],
  })
  expect(await (await request(path)).json()).toContainEqual(
    expect.objectContaining({ member, submittedAt: null, coverage: 840, duration: 0 }),
  )
})
it('counts each service status once and excludes unrecorded time', () => {
  const rows = dailyStates.map((status) => ({
    status,
    startTime: '08:15',
    endTime: status === 'Pending' ? '' : '09:20',
    required: status === 'Blocked',
  }))
  expect(summarize(rows)).toEqual({
    total: 5,
    counts: { Completed: 1, Pending: 1, Blocked: 1, Cancelled: 1, 'In Progress': 1 },
    duration: 260,
    rate: 20,
    open: 3,
    followUps: 1,
  })
  expect(summarize([]).rate).toBe(0)
})
it('links an existing log once per event, participant and local day and tracks resolution separately', async () => {
  const author = await login('member')
  const task = await create('tasks', {
    ...plan,
    title: 'Demo',
    assignee: admin,
    collaborators: [member],
    status: 'To Do',
  })
  const event = await create('schedules', {
    title: 'Demo',
    type: 'Training',
    organizer: admin,
    participants: [member],
    task: task.id,
    start: '2025-01-01T03:00:00.000Z',
    end: '2025-01-01T05:00:00.000Z',
    status: 'Scheduled',
  })
  const input = {
    title: 'Presented',
    date: '2025-01-01',
    task: task.id,
    startTime: '10:30',
    endTime: '11:30',
  }
  const item = await (await request('daily', input, 'POST', author)).json<Daily>()
  const link = { ...input, event: event.id, eventVersion: event.version }
  expect(
    (await request('daily/' + item.id, { ...link, version: item.version }, 'PUT', author)).status,
  ).toBe(200)
  expect(
    (await request('daily', { ...link, taskVersion: task.version, taskStatus: 'Done' }, 'POST', author))
      .status,
  ).toBe(409)
  expect((await (await request('tasks/' + task.id)).json<Row>()).status).toBe('To Do')
  expect((await request('daily', link)).status).toBe(201)
  expect((await request('daily', { ...link, date: '2025-01-02' }, 'POST', author)).status).toBe(400)
  expect((await request('daily', link, 'POST', await login('other'))).status).toBe(403)
  const list = await (
    await request(`daily?event=${event.id}&member=${member}`)
  ).json<{ items: Daily[] }>()
  expect(list.items).toMatchObject([{ ...input, id: item.id }])
  expect(
    (
      await request(
        'daily',
        { title: 'Verified', task: task.id, taskVersion: task.version, taskStatus: 'Done' },
        'POST',
        author,
      )
    ).status,
  ).toBe(201)
  expect(await (await request('tasks/' + task.id)).json<Row>()).toMatchObject({
    assignee: admin,
    resolvedBy: member,
    resolvedAt: expect.any(String),
  })
})

it('keeps daily work independent, protects ownership, and batches explicit task changes', async () => {
  const author = await login('member'),
    reader = await login('other')
  const project = await create('projects', {
    ...plan,
    code: 'DAILY',
    clientId: (await create('clients', { name: 'Daily client' })).id,
    owner: admin,
    name: 'Support',
    status: 'Active',
  })
  const task = await create('tasks', {
    ...plan,
    project: project.id,
    assignee: member,
    title: 'Investigate',
    status: 'To Do',
  })
  const input = {
    title: 'Check logs',
    date: '2026-01-01',
    ticket: 'INC-29/4',
    task: task.id,
    member: other,
    source: 'Email',
    links: ['https://example.org/report'],
  }
  for (const invalid of [
    { date: '2026-02-30' },
    { links: ['javascript:alert(1)'] },
    { source: 'unknown' },
    { category: 'unknown' },
    { startTime: '10:30', endTime: '09:30' },
    { project: uuid() },
  ])
    expect((await request('daily', { ...input, ...invalid }, 'POST', author)).status).toBe(400)
  const item = await (await request('daily', input, 'POST', author)).json<Daily>()
  expect(item).toMatchObject({ member, project: project.id, status: 'Completed' })
  expect((await (await request('tasks/' + task.id)).json<Row>()).status).toBe('To Do')
  const path = 'daily/' + item.id
  expect((await request(path, item, 'PUT', reader)).status).toBe(403)
  expect((await request(path + '?version=1', undefined, 'DELETE', reader)).status).toBe(403)
  const change = { ...input, taskStatus: 'In Progress', taskVersion: task.version }
  expect((await request('daily', change, 'POST', reader)).status).toBe(403)
  expect((await request('daily', change, 'POST', author)).status).toBe(201)
  expect((await request('daily', change, 'POST', author)).status).toBe(409)
  expect((await request('daily', input, 'POST', reader)).status).toBe(201)
  expect((await request('daily', { title: 'Independent' }, 'POST', author)).status).toBe(201)
  expect((await (await request('tasks/' + task.id)).json<Row>()).status).toBe('In Progress')
  const list = await (
    await request(`daily?from=2026-01-01&to=2026-01-01&task=${task.id}`, undefined, 'GET', reader)
  ).json<{ items: Daily[] }>()
  expect(list.items).toHaveLength(3)
  expect(list.items[0].links).toEqual(input.links)
  expect((await request(path, { ...item, required: true, member: admin }, 'PUT')).status).toBe(200)
  expect((await request(path, item, 'PUT', author)).status).toBe(409)
  const evidence = new FormData()
  evidence.append('file', new File(['%PDF-1.7\\n' + 'a'.repeat(90000)], 'test.pdf'))
  const send = (cookie: string) =>
    SELF.fetch(`https://ops.test/api/${path}/files`, {
      method: 'POST',
      headers: { cookie, 'X-Ops': '1' },
      body: evidence,
    })
  expect((await send(reader)).status).toBe(403)
  const key = (await (await send(author)).json<{ id: string }>()).id
  const url = 'files/' + key
  expect((await request(url + '/transfer', {}, 'POST', '')).status).toBe(401)
  const transfer = await request(url + '/transfer', {}, 'POST', reader)
  expect(transfer.headers.get('Content-Type')).toBe('application/vnd.ops.transfer')
  expect(transfer.headers.get('Content-Disposition')).toBeNull()
  const content = new TextDecoder()
    .decode(await transfer.arrayBuffer())
    .trim()
    .split('\n')
    .map((s) => atob(JSON.parse(s)))
    .join('')
  expect(content).toBe('%PDF-1.7\\n' + 'a'.repeat(90000))
  expect((await request(url, undefined, 'DELETE', reader)).status).toBe(403)
  expect((await request(path + '?version=2', undefined, 'DELETE', author)).status).toBe(200)
  expect((await request(url)).status).toBe(404)
})
it('reuses a member’s own photo without changing upload history or accepting stale selections', async () => {
  const auth = await login('member')
  const path = `users/${member}`
  const profile = async () => (await request(path)).json<Row>()
  const old = uuid(),
    recent = uuid(),
    foreign = uuid()
  for (const [id, owner, date] of [
    [old, member, '2025-01-01'],
    [recent, member, '2025-02-01'],
    [foreign, other, '2025-03-01'],
  ]) {
    await env.DB.prepare(
      "INSERT INTO attachments(id,user,actor,name,mime,size,createdAt) VALUES(?,?,?,'portrait.png','image/png',100,?)",
    )
      .bind(id, owner, owner, date + 'T00:00:00.000Z')
      .run()
  }
  const { version, avatar } = await profile()
  expect(avatar).toBe(recent)
  const choose = (photo: string) => request(`${path}/avatar`, { photo, version }, 'PUT', auth)
  expect((await request(`users/${other}/avatar`, { photo: foreign, version }, 'PUT', auth)).status).toBe(
    403,
  )
  expect((await choose(foreign)).status).toBe(404)
  expect((await choose(old)).status).toBe(200)
  expect((await choose(recent)).status).toBe(409)
  expect((await profile()).avatar).toBe(old)
  const history = await (
    await request(`${path}/details?section=files`)
  ).json<{ files: { id: string }[] }>()
  expect(history.files.map((f) => f.id)).toEqual([recent, old])
})
it('keeps original images and thumbnails private and reconciles both keys', async () => {
  const form = new FormData()
  const png = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
    (c) => c.charCodeAt(0),
  )
  const name = 'long-name-'.repeat(22) + 'photo.png'
  form.append('file', new File([png], name, { type: 'image/png' }))
  const upload = await SELF.fetch(`https://ops.test/api/users/${admin}/files`, {
    method: 'POST',
    headers: { cookie, 'X-Ops': '1' },
    body: form,
  })
  expect(upload.status).toBe(201)
  const { id } = await upload.json<{ id: string }>()
  const path = `files/${id}`,
    thumb = path + '?thumbnail=1'
  expect((await request(thumb, undefined, 'GET', '')).status).toBe(401)
  await cleanFiles(env, Date.now() + 2 * 86400000)
  const result = await request(thumb)
  expect(result.headers.get('Content-Type')).toBe('image/webp')
  expect(new TextDecoder().decode((await result.arrayBuffer()).slice(8, 12))).toBe('WEBP')
  const original = await request(path)
  expect(original.headers.get('Content-Disposition')).toContain(name)
  expect(new Uint8Array(await original.arrayBuffer())).toEqual(png)
  expect((await request(path, undefined, 'DELETE')).status).toBe(200)
  expect((await request(thumb)).status).toBe(404)
  await cleanFiles(env, Date.now() + 32 * 86400000)
  expect(await env.FILES.head('thumb/' + id)).toBeNull()
})
it('uses inclusive contract ends, handles partial periods and respects configured thresholds', () => {
  const status = (r: Partial<Row>, days = 30) => contractStatus(r, '2026-02-28', days)
  expect(status({})).toBe('Not Specified')
  expect(status({ contractStart: '2026-03-01', contractEnd: '2026-03-05' })).toBe('Upcoming')
  expect(status({ contractStart: '2026-02-28' })).toBe('Active')
  expect(status({ contractEnd: '2026-03-30' })).toBe('Expiring Soon')
  expect(status({ contractEnd: '2026-03-30' }, 29)).toBe('Active')
  expect(status({ contractEnd: '2026-02-28' }, 0)).toBe('Expiring Soon')
  expect(status({ contractEnd: '2026-02-27' })).toBe('Expired')
})
it('reads English and Indonesian Zoom times without guessing invalid dates or zones', () => {
  expect(zoomInvitation('Topic: Site review\nTime: Dec 24, 2026 04:00 PM Jakarta')).toMatchObject({
    topic: 'Site review',
    start: '2026-12-24T16:00',
    timezone: 'Asia/Jakarta',
  })
  expect(zoomInvitation('Topik: Rapat\nWaktu: 24 Desember 2026 pukul 23.30 WIB')).toMatchObject({
    topic: 'Rapat',
    start: '2026-12-24T23:30',
    timezone: 'Asia/Jakarta',
  })
  expect(zoomInvitation('Waktu: 1 Okt 2026 12:00 AM WITA').start).toBe('2026-10-01T00:00')
  expect(zoomInvitation('Time: Feb 31, 2026 01:00 PM Jakarta').start).toBeUndefined()
  expect(zoomInvitation('Time: May 8, 2026 10:00 Unknown').start).toBeUndefined()
})
it('separates online rooms from meeting notes and redacts join URLs in history', async () => {
  const zoom = 'https://company.zoom.us/j/123456789?pwd=a%2Bb'
  const meet = 'https://meet.google.com/abc-defg-hij'
  const teams = 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_123/0?context=%7B%7D'
  const event = await create('schedules', {
    title: 'Review',
    type: 'Meeting',
    organizer: admin,
    status: 'Scheduled',
    start: '2026-02-01T00:00:00Z',
    end: '2026-02-01T01:00:00Z',
    description: `!md\n**Review** [agenda](https://example.org/docs)\n\n[${zoom}](${zoom})\n${meet}\n${teams}`,
    location: meet,
    meetingLinks: [zoom, zoom + '&mynotes=on'],
  })
  const path = 'schedules/' + event.id
  expect(await (await request(path)).json()).toMatchObject({
    description: '!md\n**Review** [agenda](https://example.org/docs)',
    location: '',
    meetingLinks: [zoom, meet, teams],
  })
  const history = await env.DB.prepare('SELECT after FROM activity_logs WHERE entity=?')
    .bind(event.id)
    .first<string>('after')
  expect(history).toContain('Google Meet')
  expect(history).not.toContain('pwd=')
  expect(
    (
      await request(
        path,
        { ...event, meetingLinks: ['https://meet.google.com.example.org/abc-defg-hij'] },
        'PUT',
      )
    ).status,
  ).toBe(400)
  expect(await (await request(path, { ...event, meetingLinks: [] }, 'PUT')).json()).toMatchObject({
    meetingLinks: [],
  })
})
describe('Renewal Tracker', () => {
  afterEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DROP TRIGGER IF EXISTS fail_once'),
      env.DB.prepare('DELETE FROM push_subscriptions'),
      env.DB.prepare("DELETE FROM notifications WHERE kind='renewals'"),
      env.DB.prepare('DELETE FROM renewal_checks'),
      env.DB.prepare('DELETE FROM renewal_events'),
      env.DB.prepare('UPDATE renewals SET deleted=1'),
      env.DB.prepare('UPDATE users SET active=1 WHERE id=?').bind(other),
    ])
  })
  async function sampleRenewal(end = '2028-02-29', status = 'Active', pic = admin) {
    const customer = await create('clients', { name: 'Customer ' + uuid() })
    const result = await request('renewals', {
      name: 'Mail hosting',
      category: 'Cloud Subscription',
      customer: customer.id,
      pic,
      vendor: 'Provider',
      start: '2027-01-01',
      end,
      contract: 'C1',
      renewalType: 'Manual',
      billing: 'Annual',
      cost: 250,
      currency: 'USD',
      status,
    })
    expect(result.status).toBe(201)
    return result.json<Renewal>()
  }
  it('counts active renewals from today through day 30 in workspace time', async () => {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: defaults.timezone }).format(Date.now())
    const row = await sampleRenewal()
    for (const [days, status, deleted, expected] of [
      [-1, 'Active', 0, 0],
      [0, 'Active', 0, 1],
      [30, 'Renewal in Progress', 0, 1],
      [31, 'Active', 0, 0],
      [5, 'Archived', 0, 0],
      [5, 'Cancelled', 0, 0],
      [5, 'Active', 1, 0],
    ] as const) {
      await env.DB.prepare('UPDATE renewals SET end=date(?,?),status=?,deleted=? WHERE id=?')
        .bind(today, `${days} days`, status, deleted, row.id)
        .run()
      expect(await (await request('renewals?view=count')).json()).toEqual({ count: expected })
    }
  })
  it('protects renewal versions, files and period history across edits, renewal, archive and soft deletion', async () => {
    const row = await sampleRenewal(undefined, 'Active', member)
    const path = 'renewals/' + row.id,
      owner = await login('member'),
      reader = await login('other')
    expect((await request(path, { ...row, pic: other }, 'PUT', reader)).status).toBe(403)
    expect((await request(path, { ...row, status: 'Archived' }, 'PUT', owner)).status).toBe(403)
    expect((await request(path, { ...row, status: 'Renewal in Progress' }, 'PUT', owner)).status).toBe(
      200,
    )
    expect((await request(path, row, 'PUT')).status).toBe(409)
    const file = async (auth: string, filename = 'invoice.txt') => {
      const body = new FormData()
      body.append('file', new File(['invoice'], filename))
      body.append('version', '2')
      return SELF.fetch(`https://ops.test/api/${path}/files`, {
        method: 'POST',
        headers: { cookie: auth, 'X-Ops': '1' },
        body,
      })
    }
    expect((await file(reader)).status).toBe(403)
    expect((await file(owner, 'invoice.pdf')).status).toBe(400)
    const attachment = await file(owner)
    expect(attachment.status).toBe(201)
    const key = 'files/' + (await attachment.json<{ id: string }>()).id
    expect((await request(key, undefined, 'GET', '')).status).toBe(401)
    expect(await (await request(key)).text()).toBe('invoice')
    expect((await request(key + '?version=1', {}, 'DELETE', reader)).status).toBe(403)
    const input = {
      version: 2,
      start: '2028-03-01',
      end: '2029-02-28',
      cost: 300,
      reference: 'PO2',
      notes: 'Annual',
    }
    expect((await request(path + '/renew', input, 'POST', reader)).status).toBe(403)
    const res = await request(path + '/renew', input, 'POST', owner)
    expect(res.status).toBe(200)
    const next = await res.json<Renewal>()
    expect(next).toMatchObject({ version: 3, period: 2, status: 'Renewed' })
    expect(await (await request(path)).json()).toMatchObject({
      files: [{ period: 1 }],
      periods: [
        {
          before: { cost: 250, end: row.end },
          after: { cost: 300, end: input.end },
          actor: member,
          reference: 'PO2',
          notes: 'Annual',
        },
      ],
    })
    expect((await request(path, { ...next, status: 'Archived' }, 'PUT')).status).toBe(200)
    expect((await request(path, { version: 4 }, 'DELETE', owner)).status).toBe(403)
    expect((await request(path, { version: 4 }, 'DELETE')).status).toBe(200)
    expect((await request(path)).status).toBe(404)
    expect((await request(key)).status).toBe(404)
    expect(
      await env.DB.prepare('SELECT period FROM renewal_periods WHERE renewal=?')
        .bind(row.id)
        .first('period'),
    ).toBe(2)
  })
  it('uses Jakarta dates including leap day, runs once and sends every interval to active accounts only', async () => {
    const r = await sampleRenewal(undefined, 'Renewal in Progress')
    await sampleRenewal('2027-01-03', 'Cancelled')
    await sampleRenewal('2027-01-04', 'Archived')
    await env.DB.prepare('UPDATE users SET active=0 WHERE id=?').bind(other).run()
    expect(renewalExpiry(r, '2028-02-28')).toBe('Expiring Soon')
    expect(renewalDays(r.end, '2028-02-28')).toBe(1)
    expect(renewalExpiry(r, r.end)).toBe('Expiring Soon')
    expect(renewalExpiry(r, '2028-03-01')).toBe('Expired')
    const due = Date.parse('2028-02-28T17:05Z')
    for (const days of defaults.renewalIntervals) {
      const now = due - days * 86400000
      await checkRenewals(env.DB, defaults, now)
      await checkRenewals(env.DB, defaults, now)
    }
    await checkRenewals(env.DB, defaults, due)
    const count = () => env.DB.prepare('SELECT count(*) n FROM renewal_events').first('n')
    expect(await count()).toBe(6)
    const now = due + 86400000
    await checkRenewals(env.DB, defaults, now - 60000)
    expect(await count()).toBe(6)
    const tick = () =>
      worker.scheduled(createScheduledController({ scheduledTime: now, cron: '5-59/5 * * * *' }), env)
    await tick()
    await env.DB.prepare('DELETE FROM renewal_checks').run()
    await tick()
    expect(await count()).toBe(7)
    const recipients = await env.DB.prepare(
      'SELECT user,count(*) n FROM notifications WHERE entity=? GROUP BY user',
    )
      .bind(r.id)
      .all()
    expect(recipients.results).toHaveLength(2)
    expect(recipients.results).toEqual(
      expect.arrayContaining([
        { user: member, n: 7 },
        { user: admin, n: 7 },
      ]),
    )
    const inbox = await (
      await request('notifications', undefined, 'GET', await login('member'))
    ).json<{ items: unknown[] }>()
    const alert = noticeSchema.parse(inbox.items[0])
    expect(alert).toMatchObject({
      kind: 'renewals',
      entity: r.id,
      text: expect.stringContaining('Renewal Expired: Mail hosting for Customer'),
    })
    expect(alert.text).toContain('2028-02-29 (1 day overdue). Assigned PIC: admin')
  })
  it('uses the configured local time and respects disabled alert types', async () => {
    const row = await sampleRenewal()
    const config = {
      ...defaults,
      timezone: 'America/New_York',
      renewalCheck: '08:30',
      renewalIntervals: [2],
      renewalExpiration: false,
    }
    const alerts = () =>
      env.DB.prepare('SELECT count(*) n FROM notifications WHERE entity=?').bind(row.id).first('n')
    await checkRenewals(env.DB, config, Date.parse('2028-02-27T13:29Z'))
    expect(await alerts()).toBe(0)
    await checkRenewals(env.DB, config, Date.parse('2028-02-27T13:30Z'))
    expect(await alerts()).toBe(3)
    await checkRenewals(
      env.DB,
      { ...config, renewalIntervals: [1], renewalReminders: false },
      Date.parse('2028-02-28T13:30Z'),
    )
    await checkRenewals(env.DB, config, Date.parse('2028-03-01T13:30Z'))
    expect(await alerts()).toBe(3)
    expect(
      await env.DB.prepare(
        "SELECT count(*) n FROM activity_logs WHERE entity=? AND action='Expiration detected'",
      )
        .bind(row.id)
        .first('n'),
    ).toBe(1)
  })
  it('batches simultaneous expiries and recovers after a rolled-back notification insert', async () => {
    const r = await sampleRenewal()
    const now = Date.parse('2028-03-01T01:00Z')
    await env.DB.prepare(
      `INSERT INTO renewals(id,name,pic,customer,category,status,start,end,details)
    SELECT value,name,pic,customer,category,status,start,end,details FROM renewals,json_each(?) WHERE renewals.id=?`,
    )
      .bind(JSON.stringify(Array.from({ length: 26 }, uuid)), r.id)
      .run()
    await env.DB.prepare(
      `CREATE TRIGGER fail_once BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT,'Unavailable'); END`,
    ).run()
    await expect(checkRenewals(env.DB, defaults, now)).rejects.toThrow()
    expect(await env.DB.prepare('SELECT count(*) n FROM renewal_events').first('n')).toBe(0)
    await env.DB.prepare('DROP TRIGGER fail_once').run()
    await checkRenewals(env.DB, defaults, now)
    expect(await env.DB.prepare('SELECT count(*) n FROM renewal_events').first('n')).toBe(27)
    expect(
      await env.DB.prepare("SELECT count(*) n FROM notifications WHERE kind='renewals'").first('n'),
    ).toBe(81)
  })
  it('uses the Web Push sender for every subscribed device, retires gone endpoints and retries failures independently', async () => {
    const r = await sampleRenewal()
    await sampleRenewal()
    const pair = async () => {
      const keys = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
        'sign',
        'verify',
      ])) as CryptoKeyPair
      return {
        publicKey: Buffer.from(
          (await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer,
        ).toString('base64url'),
        privateKey: ((await crypto.subtle.exportKey('jwk', keys.privateKey)) as JsonWebKey).d!,
      }
    }
    const configured = (env as Env & { VAPID_KEYS?: string }).VAPID_KEYS
    const vapid = configured ? JSON.parse(configured) : await pair()
    for (const device of ['ok', 'gone', 'retry']) {
      const auth = await login(device === 'retry' ? 'admin' : 'member')
      const hash = createHash('sha256').update(auth.split('=')[1]).digest('hex')
      await env.DB.prepare(
        'INSERT INTO push_subscriptions(endpoint,session,auth,p256dh) VALUES(?,?,?,?)',
      )
        .bind(
          `https://fcm.googleapis.com/${device}`,
          hash,
          Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
          (await pair()).publicKey,
        )
        .run()
    }
    await checkRenewals(env.DB, defaults, Date.parse('2028-02-28T01:00Z'))
    const pending = () => env.DB.prepare('SELECT count(*) n FROM push_deliveries').first('n')
    expect(await pending()).toBe(6)
    const transport = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async (url) =>
        new Response(null, {
          status: String(url).endsWith('gone') ? 410 : String(url).endsWith('retry') ? 503 : 201,
        }),
    )
    try {
      await sendPending(env.DB, vapid)
      expect(transport).toHaveBeenCalledTimes(6)
      for (const [, options] of transport.mock.calls) {
        const headers = new Headers(options?.headers)
        expect(headers.get('authorization')).toContain('vapid t=')
        expect(headers.get('content-encoding')).toBe('aes128gcm')
        expect(options?.redirect).toBe('manual')
        expect(options?.body).toBeInstanceOf(Uint8Array)
      }
      expect(await pending()).toBe(2)
      expect(
        await env.DB.prepare(
          "SELECT count(*) n FROM push_subscriptions WHERE endpoint LIKE '%gone'",
        ).first('n'),
      ).toBe(0)
      await sendPending(env.DB, vapid)
      expect(transport).toHaveBeenCalledTimes(6)
      await env.DB.prepare('UPDATE renewals SET end=? WHERE id=?').bind('2029-02-28', r.id).run()
      expect(await pending()).toBe(1)
      await env.DB.prepare('UPDATE push_deliveries SET retryAt=0').run()
      transport.mockResolvedValue(new Response(null, { status: 201 }))
      await sendPending(env.DB, vapid)
      expect(await pending()).toBe(0)
      expect(transport).toHaveBeenCalledTimes(7)
    } finally {
      transport.mockRestore()
    }
  })
})
it('promotes an active client once and keeps its logo until both companies release it', async () => {
  const client = await create('clients', { name: 'Dual role', contactPerson: 'Anita' })
  const logo = uuid()
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO attachments(id,actor,name,mime,size) VALUES(?,?,'logo.png','image/png',100)",
    ).bind(logo, admin),
    env.DB.prepare('UPDATE clients SET logo=? WHERE id=?').bind(logo, client.id),
  ])
  expect((await request('upstreams', { name: 'Other', logo })).status).toBe(400)
  const promote = `clients/${client.id}/promote`
  expect((await request(promote, { version: 1 }, 'POST', await login('member'))).status).toBe(403)
  expect((await request(promote, { version: 2 })).status).toBe(409)
  const { id } = await create(promote, { version: 1 })
  expect((await request(promote, { version: 2 })).status).toBe(409)
  const source = await (await request('clients/' + client.id)).json<Row>()
  const upstream = await (await request('upstreams/' + id)).json<Row>()
  expect(source).toMatchObject({ archived: false, promotedTo: id, version: 2 })
  expect(upstream).toMatchObject({ name: client.name, contactPerson: 'Anita', logo })
  const deleted = () =>
    env.DB.prepare('SELECT deleted FROM attachments WHERE id=?').bind(logo).first('deleted')
  expect((await request('clients/' + client.id, { ...source, logo: null }, 'PUT')).status).toBe(200)
  expect(await deleted()).toBe(0)
  expect((await request('upstreams/' + id, { ...upstream, logo: null }, 'PUT')).status).toBe(200)
  expect(await deleted()).toBe(1)
})
it('links end clients and subcontractors without changing old assignments on archive', async () => {
  const auth = await login('member')
  expect((await request('clients', { name: 'Example' }, 'POST', auth)).status).toBe(403)
  const client = await create('clients', { name: 'Example', contactPerson: 'Anita' })
  const upstream = await create('upstreams', { name: 'Prime' })
  expect((await request('clients', { name: 'EXAMPLE' })).status).toBe(409)
  const input = {
    ...plan,
    name: 'Installation',
    code: 'NET',
    owner: admin,
    status: 'Active',
    clientId: client.id,
    salesChannel: 'Upstream subcontract',
  }
  expect((await request('projects', input)).status).toBe(400)
  expect((await request('projects', { ...input, upstreamId: client.id })).status).toBe(404)
  const p = await create('projects', { ...input, upstreamId: upstream.id })
  expect(p.client).toBe('Example')
  const mismatch = await request('daily', { title: 'Visit', project: p.id, client: 'Different client' })
  expect(await mismatch.text()).toContain('Project does not belong to this client')
  expect((await request('clients/' + client.id, { ...client, name: 'Retail' }, 'PUT')).status).toBe(200)
  expect(
    (await request('upstreams/' + upstream.id, { ...upstream, archived: true }, 'PUT')).status,
  ).toBe(200)
  expect((await request('projects', { ...p, code: 'SUB2' })).status).toBe(409)
  expect(
    (await (await request('projects?upstreamId=' + upstream.id + '&q=Retail')).json<{ items: Row[] }>())
      .items[0],
  ).toMatchObject({ id: p.id, client: 'Retail' })
  expect(
    (await request('projects/' + p.id, { ...p, salesChannel: 'Internal sales' }, 'PUT')).status,
  ).toBe(400)
  expect(
    (
      await request(
        'projects/' + p.id,
        { ...p, salesChannel: 'Internal sales', upstreamId: null },
        'PUT',
      )
    ).status,
  ).toBe(200)
})
it('preserves delivery history when starting maintenance and issues one reminder per recipient', async () => {
  const project = await create('projects', {
    ...plan,
    name: 'Operations',
    owner: admin,
    members: [admin, member],
    status: 'Completed',
    code: 'SVC',
    poNumber: 'DELIVERY-PO',
    clientId: (await create('clients', { name: 'Service client' })).id,
    projectType: 'Application Development',
  })
  const path = 'projects/' + project.id
  expect(project.deliveryModel).toBe('Project-based')
  const task = await create('tasks', {
    ...plan,
    assignee: member,
    title: 'Review',
    project: project.id,
    status: 'Done',
  })
  await create('schedules', {
    title: 'Kickoff',
    project: project.id,
    type: 'Meeting',
    organizer: admin,
    status: 'Scheduled',
    start: '2026-02-01T00:00:00Z',
    end: '2026-02-01T01:00:00Z',
  })
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(Date.now())
  for (const invalid of [
    { contractStart: '2026-06-01', contractEnd: '2026-05-01' },
    { projectType: 'Unknown' },
    { deliveryModel: 'Custom' },
    { deliveryModel: 'Recurring service', contractStart: today, contractEnd: today },
    { serviceHours: '24x7' },
  ])
    expect((await request(path, { ...project, ...invalid }, 'PUT')).status).toBe(400)
  const service = await create('projects', {
    ...project,
    code: 'SVC-M',
    poNumber: '',
    name: 'Maintenance',
    status: 'Active',
    deliveryModel: 'Recurring service',
    originProject: project.id,
    contractStart: today,
    contractEnd: today,
    coverage: ['Hour-based support', 'Remote support'],
    allocatedHours: 120,
  })
  const servicePath = 'projects/' + service.id
  expect(service.originProject).toBe(project.id)
  expect(
    (
      await request(
        path + '/move',
        {
          version: project.version,
          deliveryModel: 'Recurring service',
          projectType: project.projectType,
          contractStart: today,
          contractEnd: today,
        },
        'PUT',
      )
    ).status,
  ).toBe(409)
  expect(
    (
      await request(
        servicePath + '/move',
        { version: service.version, deliveryModel: 'Project-based', projectType: service.projectType },
        'PUT',
      )
    ).status,
  ).toBe(409)
  await create('daily', {
    date: today,
    title: 'Support',
    project: service.id,
    chargeable: true,
    startTime: '09:00',
    endTime: '10:15',
  })
  await create('daily', {
    date: today,
    title: 'Internal',
    project: service.id,
    startTime: '11:00',
    endTime: '12:00',
  })
  expect((await (await request(servicePath)).json<Row>()).usedMinutes).toBe(75)
  const res = await request(
    servicePath,
    {
      ...service,
      serviceHours: '24x7',
      customerPic: 'Ika',
      quotationNumber: 'QT-001',
      poNumber: '0007/PO',
      projectType: 'Application Maintenance',
    },
    'PUT',
  )
  expect(res.status).toBe(200)
  const next = await res.json<Row>()
  expect(next.id).toBe(service.id)
  expect(next.members).toContain(member)
  expect(
    (await (await request('projects?q=0007%2FPO')).json<{ items: Row[] }>()).items[0],
  ).toMatchObject({
    id: service.id,
    serviceHours: '24x7',
    customerPic: 'Ika',
    quotationNumber: 'QT-001',
    poNumber: '0007/PO',
  })
  expect((await (await request('tasks/' + task.id)).json<Row>()).project).toBe(project.id)
  expect(
    await env.DB.prepare('SELECT count(*) FROM schedules WHERE project=?')
      .bind(project.id)
      .first('count(*)'),
  ).toBe(1)
  const history = await env.DB.prepare(
    "SELECT before,after FROM activity_logs WHERE entity=? AND action='Changed project type'",
  )
    .bind(service.id)
    .first<{ before: string; after: string }>()
  expect(JSON.parse(history!.before).projectType).toBe('Application Development')
  expect(JSON.parse(history!.after).projectType).toBe('Application Maintenance')
  await runJobs(env)
  await runJobs(env)
  const count = () =>
    env.DB.prepare("SELECT count(*) n FROM notifications WHERE entity=? AND dedup LIKE 'contract:%'")
      .bind(service.id)
      .first('n')
  expect(await count()).toBe(2)
  const expired = await request(
    servicePath,
    { ...next, contractStart: '2000-01-01', contractEnd: '2001-01-01' },
    'PUT',
  )
  expect(expired.status).toBe(200)
  await runJobs(env)
  expect(await count()).toBe(4)
  expect(await (await request(path)).json<Row>()).toMatchObject({
    status: 'Completed',
    poNumber: 'DELIVERY-PO',
  })
  expect(
    (await (await request('projects?contractStatus=Expired')).json<{ items: Row[] }>()).items.some(
      (p) => p.id === service.id,
    ),
  ).toBe(true)
})
it('limits classification corrections to administrators and preserves service terms and references', async () => {
  const project = await create('projects', {
    ...plan,
    name: 'Classification',
    code: 'CLASS',
    owner: member,
    members: [other],
    status: 'Active',
    poNumber: 'PO-401',
    quotationNumber: 'QUOT-21',
    clientId: (await create('clients', { name: 'Move client' })).id,
  })
  const path = `projects/${project.id}/move`
  const service = {
    version: 1,
    deliveryModel: 'Recurring service',
    projectType: project.projectType,
    contractStart: '2026-01-01',
    contractEnd: '2026-12-31',
    coverage: ['Hour-based support'],
    allocatedHours: 75,
  }
  expect((await request(path, service, 'PUT', await login('member'))).status).toBe(403)
  expect((await request(path, service, 'PUT')).status).toBe(200)
  const back = { deliveryModel: 'Project-based', projectType: project.projectType, version: 2 }
  expect((await request(path, { ...back, version: 1 }, 'PUT')).status).toBe(409)
  expect(await (await request(path, back, 'PUT')).json()).toMatchObject({
    id: project.id,
    owner: member,
    members: [other],
    poNumber: 'PO-401',
    quotationNumber: 'QUOT-21',
    allocatedHours: 75,
    version: 3,
    deliveryModel: 'Project-based',
  })
})
it('keeps commercial files locked for project owners and limits one-hour approvals to the current preview', async () => {
  const project = await create('projects', {
    ...plan,
    owner: member,
    members: [],
    name: 'Private project',
    code: 'PRIVATE',
    status: 'Active',
    clientId: (await create('clients', { name: 'Private client' })).id,
  })
  const owner = await login('member')
  const url = `projects/${project.id}/files`
  const data = new FormData()
  data.append('category', 'Purchase Order (PO)')
  data.append('description', 'Confidential notes')
  data.append('file', new File(['Private'], 'po.txt'))
  const { id } = await (
    await SELF.fetch('https://ops.test/api/' + url, {
      method: 'POST',
      headers: { 'X-Ops': '1', cookie },
      body: data,
    })
  ).json<{ id: string }>()
  const path = `files/${id}`
  const list = await (await request(url, undefined, 'GET', owner)).json<{ items: ProjectDocument[] }>()
  expect(list.items[0]).toMatchObject({ access: 'locked', name: 'po.txt', description: '' })
  const find = async (q: string, auth: string) =>
    (await request('search?q=' + encodeURIComponent(q), undefined, 'GET', auth)).json<
      { id: string; locked: number }[]
    >()
  expect(await find('po.txt', owner)).toContainEqual(expect.objectContaining({ id, locked: 1 }))
  expect(await find('Confidential notes', owner)).not.toContainEqual(expect.objectContaining({ id }))
  expect(await find('Confidential notes', cookie)).toContainEqual(
    expect.objectContaining({ id, locked: 0 }),
  )
  const preview = () => request(path + '/transfer', {}, 'POST', owner)
  const ask = () => request(path + '/requests', { reason: 'Verify equipment' }, 'POST', owner)
  const latest = async () =>
    (await (await request(path + '/access')).json<{ requests: { id: string }[] }>()).requests[0].id
  const decide = (key: string, status: string) => request('document-requests/' + key, { status }, 'PUT')
  expect((await preview()).status).toBe(403)
  expect((await ask()).status).toBe(201)
  expect((await ask()).status).toBe(409)
  const first = await latest()
  expect(
    (await request(`document-requests/${first}`, { status: 'approved' }, 'PUT', owner)).status,
  ).toBe(403)
  expect((await decide(first, 'approved')).status).toBe(200)
  expect((await decide(first, 'rejected')).status).toBe(409)
  expect((await preview()).status).toBe(200)
  for (const suffix of ['', '?preview=1', '?thumbnail=1', '/versions', '/versions/1'])
    expect((await request(path + suffix, undefined, 'GET', owner)).status).toBe(403)
  expect((await decide(first, 'revoked')).status).toBe(200)
  expect((await preview()).status).toBe(403)
  await ask()
  const next = await latest()
  await env.DB.prepare('UPDATE document_requests SET expires=0 WHERE id=?').bind(next).run()
  expect((await decide(next, 'approved')).status).toBe(409)
  await ask()
  const last = await latest()
  await decide(last, 'approved')
  await env.DB.prepare('UPDATE document_requests SET expires=0 WHERE id=?').bind(last).run()
  expect((await preview()).status).toBe(403)
})
it('protects project documents and atomically replaces content behind stable links', async () => {
  const p = await create('projects', {
    ...plan,
    name: 'Documents',
    owner: admin,
    members: [member],
    status: 'Active',
    code: 'DOC',
    clientId: (await create('clients', { name: 'Document client' })).id,
  })
  const url = `projects/${p.id}/files`,
    author = await login('member'),
    reader = await login('other')
  const upload = (
    path: string,
    auth: string,
    name: string,
    content: string,
    category = 'Technical Documentation',
    version?: number,
    modifiedAt?: number,
  ) => {
    const data = new FormData()
    data.append('file', new File([content], name, { type: 'text/plain' }))
    data.append('category', category)
    if (version) data.append('version', String(version))
    if (modifiedAt !== undefined) data.append('modifiedAt', String(modifiedAt))
    return SELF.fetch('https://ops.test/api/' + path, {
      method: version ? 'PUT' : 'POST',
      headers: { 'X-Ops': '1', cookie: auth },
      body: data,
    })
  }
  expect((await upload(url, reader, 'report.txt', 'Read only')).status).toBe(403)
  expect((await upload(url, author, 'report.txt', 'Invalid', 'Unconfigured')).status).toBe(400)
  expect((await upload(url, author, 'fake.xlsx', 'PK\u0003\u0004bad')).status).toBe(400)
  expect((await upload(url, author, 'bad.txt', 'bad\0text')).status).toBe(400)
  const auto = (time: number) => upload(url, author, 'auto.txt', String(time), 'Other', undefined, time)
  const original = await (await auto(1000)).json<{ id: string }>()
  expect((await auto(1000)).status).toBe(409)
  expect((await auto(2000)).status).toBe(200)
  expect((await auto(1500)).status).toBe(409)
  expect(await (await request(`files/${original.id}`)).text()).toBe('2000')
  expect(await (await request(`files/${original.id}/versions/1`)).text()).toBe('1000')
  const created = await upload(url, author, 'review.txt', 'Version one')
  expect(created.status).toBe(201)
  const { id } = await created.json<{ id: string }>()
  const path = 'files/' + id
  expect((await request(path, undefined, 'GET', reader)).status).toBe(403)
  const allowWorkspace = { targets: [{ id, version: 1, accessVersion: 1 }], visibility: 'Workspace' }
  expect((await request(`projects/${p.id}/document-access`, allowWorkspace, 'PUT', author)).status).toBe(
    403,
  )
  expect((await request(`projects/${p.id}/document-access`, allowWorkspace, 'PUT')).status).toBe(200)
  const edit = {
    title: 'Quarterly maintenance',
    category: 'Maintenance Report',
    description: 'Example',
    version: 1,
  }
  expect((await request(path, edit, 'PUT', reader)).status).toBe(403)
  expect((await request(path, edit, 'PUT', author)).status).toBe(200)
  expect((await request(path, edit, 'PUT', author)).status).toBe(409)
  expect((await upload(path + '/content', reader, 'new.txt', 'Rejected', 'Proposal', 2)).status).toBe(
    403,
  )
  expect((await upload(path + '/content', author, 'new.txt', 'Version two', 'Proposal', 2)).status).toBe(
    200,
  )
  const list = await (
    await request(url + '?q=quarter&category=Maintenance%20Report', undefined, 'GET', reader)
  ).json<{ items: ProjectDocument[]; total: number }>()
  expect(list.total).toBe(1)
  expect(list.items[0]).toMatchObject({
    id,
    actor: member,
    version: 3,
    name: 'new.txt',
    title: edit.title,
    category: edit.category,
  })
  await cleanFiles(env, Date.now() + 2 * 86400000)
  expect(await env.FILES.head(id)).not.toBeNull()
  expect(await (await request(path + '/versions/1')).text()).toBe('Version one')
  const download = await request(path + '?preview=1', undefined, 'GET', reader)
  expect(download.headers.get('Content-Disposition')).toMatch(/^attachment;/)
  expect(download.headers.get('Content-Security-Policy')).toContain('sandbox')
  expect(download.headers.get('Cache-Control')).toContain('no-store')
  expect(await download.text()).toBe('Version two')
  const restore = path + '/versions/1/restore'
  expect((await request(restore, { version: 3 }, 'PUT', reader)).status).toBe(403)
  expect((await request(restore, { version: 3 }, 'PUT', author)).status).toBe(200)
  expect((await request(restore, { version: 3 }, 'PUT', author)).status).toBe(409)
  expect(await (await request(path)).text()).toBe('Version one')
  expect(await (await request(path + '/versions/3')).text()).toBe('Version two')
  expect((await request(path, undefined, 'DELETE', reader)).status).toBe(403)
  expect((await request(path + '?version=1', undefined, 'DELETE', author)).status).toBe(409)
  expect((await request(path + '?version=4', undefined, 'DELETE', author)).status).toBe(200)
  expect((await request(path + '/versions/1')).status).toBe(404)
  expect((await request(path)).status).toBe(404)
})
it('deletes only a creator-managed account, revokes sessions and retains project membership', async () => {
  const username = 'removed' + uuid().slice(0, 8)
  const account = await create('users', { username, name: 'Former engineer', password, role: 'Member' })
  const session = await login(username)
  const project = await create('projects', {
    ...plan,
    code: 'REM' + uuid().slice(0, 8),
    name: 'Support',
    status: 'Active',
    owner: admin,
    members: [account.id],
    clientId: (await create('clients', { name: username })).id,
  })
  const url = `users/${account.id}`
  const remove = { ...account, archived: true, active: true, name: 'Wrong name' }
  expect((await request(url, remove, 'PUT', session)).status).toBe(403)
  const deleted = await (await request(url, remove, 'PUT')).json<Row>()
  expect(deleted).toMatchObject({ name: 'Former engineer', active: false, archived: true })
  expect((await request('me', undefined, 'GET', session)).status).toBe(401)
  expect((await request(url, remove, 'PUT')).status).toBe(409)
  expect(await (await request('projects/' + project.id)).json()).toMatchObject({ members: [account.id] })
  const restored = await request(url, { ...deleted, archived: false, active: true }, 'PUT')
  expect(await restored.json()).toMatchObject({ active: false, archived: false })
})
it('creates, updates, archives and restores projects; rolls back stale writes and cycles', async () => {
  let p = await create('projects', {
    ...plan,
    owner: admin,
    name: 'Office',
    code: 'abc',
    clientId: (await create('clients', { name: 'Office client' })).id,
    status: 'Active',
    members: [member],
  })
  const url = 'projects/' + p.id
  expect((await request(url)).status).toBe(200)
  for (const archived of [true, false]) {
    const res = await request(url, { ...p, archived }, 'PUT')
    expect(res.status).toBe(200)
    expect((await request(url, p, 'PUT')).status).toBe(409)
    p = await res.json<Row>()
  }
  const a = await create('tasks', {
    ...plan,
    title: 'One',
    project: p.id,
    status: 'Backlog',
    assignee: member,
  })
  const b = await create('tasks', { ...a, title: 'Two', dependencies: [a.id] })
  const path = 'tasks/' + a.id
  expect((await request(path, { ...a, dependencies: [b.id] }, 'PUT')).status).toBe(409)
  expect((await request(path, a, 'PUT', await login('other'))).status).toBe(403)
  const done = await request(path, { ...a, status: 'Done' }, 'PUT', await login('member'))
  expect(done.status).toBe(200)
  expect(progress([await done.json<Row>(), { ...b, weight: 3 }, { ...a, status: 'Cancelled' }])).toBe(25)
  expect(progress([])).toBe(0)
})
it('enforces availability across writes and detects shared participants and standby gaps', async () => {
  const r = await create('availability', {
    member,
    status: 'Office',
    start: '2026-03-01T00:00:00.000Z',
    end: '2026-03-01T02:00:00.000Z',
  })
  expect((await request('availability', r)).status).toBe(409)
  expect(
    conflicts(
      { ...r, member: undefined, organizer: admin, participants: [member] },
      { ...r, id: uuid(), organizer: member },
    ),
  ).toBe(true)
  expect(gaps([r], r.start!, '2026-03-02')).toEqual([[r.end, '2026-03-02']])
})
it('protects settings and member uploads', async () => {
  const auth = await login('member')
  expect((await request('settings', {}, 'PUT', auth)).status).toBe(403)
  expect((await request('settings', { settings: { sessionHours: 999 } }, 'PUT')).status).toBe(400)
  expect(
    (
      await request(
        'settings',
        { settings: { ...defaults, company: 'Test' }, previous: defaults },
        'PUT',
      )
    ).status,
  ).toBe(200)
  expect((await request('users/' + other + '/files', {}, 'POST', auth)).status).toBe(403)
  expect((await request('files/' + uuid(), undefined, 'GET', '')).status).toBe(401)
})
it('expires sessions, blocks member audit reads and revokes other devices on reset', async () => {
  const session = await login('other')
  const token = session.split('=')[1]
  const hash = createHash('sha256').update(token).digest('hex')
  expect(await env.DB.prepare('SELECT hash FROM sessions WHERE hash=?').bind(token).first()).toBeNull()
  expect((await request('activity?audit=true', undefined, 'GET', session)).status).toBe(403)
  await env.DB.prepare('UPDATE sessions SET expires=0 WHERE hash=?').bind(hash).run()
  expect((await request('me', undefined, 'GET', session)).status).toBe(401)
  const active = await login('other')
  expect((await request('password', { user: other, password })).status).toBe(200)
  expect((await request('me', undefined, 'GET', active)).status).toBe(401)
  expect(JSON.stringify(await (await request('activity?audit=true')).json())).not.toContain(password)
})
it('notifies mentioned members once, including nonparticipants, without tagging email addresses', async () => {
  const task = await create('tasks', {
    ...plan,
    title: 'Comment alerts',
    assignee: member,
    status: 'To Do',
  })
  expect(
    (await request(`tasks/${task.id}/comments`, { text: 'Hi @member, @MEMBER. @other! @admin' })).status,
  ).toBe(201)
  await request(`tasks/${task.id}/comments`, { text: 'test@other.example' })
  for (const user of ['member', 'other']) {
    const session = await login(user)
    const result = await request('notifications?filter=Mentions', undefined, 'GET', session)
    const { items, unread } = await result.json<{ items: { entity: string }[]; unread: number }>()
    expect(await (await request('notifications?view=count', undefined, 'GET', session)).json()).toEqual({
      unread,
    })
    expect(items.filter((n) => n.entity === task.id)).toEqual([
      expect.objectContaining({ comment: true, category: 'mention', actor: admin }),
    ])
  }
})
