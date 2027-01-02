import { env } from 'cloudflare:workers'
import { it, expect } from 'vitest'
import type { Row } from '@ops/shared'
import { admin, member, other, login, request, create } from './testWorkspace'
import { eventTick } from './jobs'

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

it('keeps shared minutes independent of event permissions, versions and final snapshots', async () => {
  const event = await create('schedules', {
    title: 'Handover',
    organizer: admin,
    participants: [],
    type: 'Meeting',
    start: '2026-02-10T10:00:00.000Z',
    end: '2026-02-10T11:00:00.000Z',
    minutes: 'Original notes',
    status: 'Completed',
  })
  const author = await login('member')
  const document = {
    language: 'EN',
    title: 'Handover',
    company: 'Ops',
    logo: '',
    when: '10 Feb',
    location: '',
    project: '',
    task: '',
    client: '',
    parties: [],
    discussion: 'Original notes',
    sections: [],
    actions: [],
    signatures: false,
  }
  const input = { event: event.id, document, action: 'save', version: 0 }
  expect((await request('minutes', input, 'PUT', '')).status).toBe(401)
  expect((await request('minutes', input, 'PUT', author)).status).toBe(200)
  expect((await request('minutes', input, 'PUT')).status).toBe(409)
  expect((await request('minutes', { ...input, version: 1, action: 'finalize' }, 'PUT')).status).toBe(
    200,
  )
  expect((await request('minutes', { ...input, version: 2 }, 'PUT', author)).status).toBe(409)
  expect(
    (await request('minutes', { ...input, version: 2, action: 'revise' }, 'PUT', author)).status,
  ).toBe(200)
  expect(
    (
      await request(
        'minutes',
        { ...input, version: 3, document: { ...document, discussion: 'Updated' } },
        'PUT',
      )
    ).status,
  ).toBe(200)
  expect(await (await request(`minutes/${event.id}?revision=1`)).json()).toMatchObject({
    record: { author: member, finalized: true, document },
  })
  expect(await (await request(`schedules/${event.id}`)).json()).toMatchObject({
    version: event.version,
    minutes: 'Original notes',
  })
  expect((await request(`schedules/${event.id}`, { ...event, archived: true }, 'PUT')).status).toBe(200)
  expect((await request('minutes', { ...input, version: 4 }, 'PUT', author)).status).toBe(409)
})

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
