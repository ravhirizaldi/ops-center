import { expect, test } from 'vitest'
import { admin, create, login, member, other, plan, request } from './testWorkspace'

test('only assigned engineers can consume their own team invitation once', async () => {
  const task = await create('tasks', {
    ...plan,
    title: 'Network repair',
    assignee: member,
    collaborators: [other],
    status: 'To Do',
  })
  const work = {
    task: task.id,
    version: task.version,
    date: plan.start,
    title: task.title,
    startTime: '10:00',
    endTime: '11:00',
  }
  expect((await request('team-work', { ...work, members: [admin] })).status).toBe(400)
  const send = () => request('team-work', { ...work, members: [member, other] })
  expect((await send()).status).toBe(200)
  expect((await send()).status).toBe(409)
  expect(await (await request('team-work')).json()).toEqual([])
  const auth = await login('member')
  const [invite] = await (await request('team-work', undefined, 'GET', auth)).json<{ id: string }[]>()
  const confirm = (cookie: string) =>
    request('daily', { ...work, invitation: invite.id }, 'POST', cookie)
  expect((await confirm(await login('other'))).status).toBe(409)
  expect((await confirm(auth)).ok).toBe(true)
  expect((await confirm(auth)).status).toBe(409)
})
