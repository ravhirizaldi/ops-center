import { applyD1Migrations, SELF } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeAll, expect } from 'vitest'
import type { Row } from '@ops/shared'
import { uuid } from './core'
import { hashPassword } from './auth'

export const admin = uuid(),
  member = uuid(),
  other = uuid(),
  password = 'Testing credentials 32'
export let cookie = ''
export function request(path: string, input?: unknown, method = input ? 'POST' : 'GET', auth = cookie) {
  return SELF.fetch('https://ops.test/api/' + path, {
    method,
    headers: {
      'X-Ops': '1',
      cookie: auth,
      'Content-Type': 'application/json',
      'CF-Connecting-IP': `fd00::${admin.slice(0, 4)}`,
    },
    body: input ? JSON.stringify(input) : undefined,
  })
}
export async function login(username: string) {
  const res = await request('login', { username, password })
  expect(res.status).toBe(200)
  return res.headers.get('Set-Cookie')!.split(';')[0]
}
beforeAll(async () => {
  await applyD1Migrations(
    env.DB,
    (env as Env & { MIGRATIONS: Parameters<typeof applyD1Migrations>[1] }).MIGRATIONS,
  )
  const hash = hashPassword(password)
  for (const [id, name] of [
    [admin, 'admin'],
    [member, 'member'],
    [other, 'other'],
  ])
    await env.DB.prepare('INSERT INTO users(id,name,username,role,password) VALUES(?,?,?,?,?)')
      .bind(id, name, name, id === admin ? 'Administrator' : 'Member', hash)
      .run()
  cookie = await login('ADMIN')
})
export const plan = { start: '2026-03-01', end: '2026-03-10', priority: 'High' }
export async function create(path: string, input: unknown) {
  const res = await request(path, input)
  expect(res.status).toBe(201)
  return res.json<Row>()
}
