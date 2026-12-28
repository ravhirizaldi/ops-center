import { env } from 'cloudflare:workers'
import { it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { conflicts, type Row } from '@ops/shared'
import { admin, member, other, login, request, create, plan } from './testWorkspace'
import { runJobs } from './jobs'

it('queues push only for the recipient and removes the device on sign-out', async () => {
  const auth = await login('member')
  const hash = createHash('sha256').update(auth.split('=')[1]).digest('hex')
  await env.DB.prepare('INSERT INTO push_subscriptions(endpoint,session,p256dh,auth) VALUES(?,?,?,?)')
    .bind('https://example.invalid/device', hash, 'test', 'test')
    .run()
  const pending = () =>
    env.DB.prepare('SELECT pending FROM push_subscriptions WHERE session=?').bind(hash).first()
  const task = { ...plan, title: 'Push assignment', status: 'To Do' }
  await create('tasks', { ...task, assignee: other })
  expect(await pending()).toEqual({ pending: null })
  await create('tasks', { ...task, assignee: member })
  expect(await pending()).toEqual({ pending: expect.any(String) })
  await request('logout', {}, 'POST', auth)
  expect(await pending()).toBeNull()
})
it('delivers one overdue reminder across repeated cron runs', async () => {
  const task = await create('tasks', {
    ...plan,
    start: '2000-01-01',
    end: '2000-01-02',
    title: 'Overdue',
    assignee: member,
    status: 'To Do',
  })
  await runJobs(env)
  await runJobs(env)
  const result = await env.DB.prepare(
    "SELECT count(*) n FROM notifications WHERE entity=? AND user=? AND text LIKE 'Overdue:%'",
  )
    .bind(task.id, member)
    .first('n')
  expect(result).toBe(1)
})
it('allows schedule overlaps and warns on shared coverage, including different members', async () => {
  const span = { start: '2026-10-01T10:00:00Z', end: '2026-10-01T11:00:00Z' }
  const client = await create('clients', { name: 'Multi-site client' })
  const project = await create('projects', {
    ...plan,
    name: 'Site rollout',
    code: 'SITE',
    owner: admin,
    status: 'Active',
    clientId: client.id,
  })
  const event = await create('schedules', {
    ...span,
    project: project.id,
    title: 'Visit',
    location: 'DJKI',
    organizer: admin,
    participants: [member],
    status: 'Scheduled',
    type: 'Onsite Visit',
  })
  const otherEvent = await create('schedules', { ...event, organizer: member, participants: [] })
  expect(conflicts(event, otherEvent)).toBe(true)
  expect(conflicts(event, { ...otherEvent, organizer: admin, participants: [other] })).toBe(false)
  expect((await request('schedules', { ...event, location: '' })).status).toBe(400)
  expect((await request('schedules', { ...event, project: null })).status).toBe(400)
  const task = await create('tasks', {
    ...plan,
    title: 'Independent',
    assignee: member,
    status: 'To Do',
  })
  expect((await request('schedules', { ...event, task: task.id })).status).toBe(400)
  const auth = await login('member')
  const remove = (r: Row, version = r.version) =>
    request('schedules/' + r.id, { ...r, version, archived: true, title: 'Changed' }, 'PUT', auth)
  expect((await remove(event)).status).toBe(403)
  expect((await remove(otherEvent, 99)).status).toBe(409)
  expect((await remove(otherEvent)).status).toBe(403)
  const ownVisit = await (
    await request('schedules', { ...otherEvent, title: 'My visit' }, 'POST', auth)
  ).json<Row>()
  expect(await (await remove(ownVisit)).json()).toMatchObject({ archived: true, title: 'My visit' })
  const duty = await create('standby', { ...span, category: 'Support', member })
  const second = await create('standby', { ...span, category: 'Support', member: other })
  expect(conflicts(duty, second)).toBe(true)
})
