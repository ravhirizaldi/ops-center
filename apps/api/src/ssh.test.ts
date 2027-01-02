import { expect, it, vi } from 'vitest'
import { createHmac, randomBytes } from 'node:crypto'
import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { Hono } from 'hono'
import { seal, unseal, sshPreferences, sshDirectory, renewSSH } from './ssh'
import {
  sshAccess,
  sshRoute,
  sshRecording,
  sshProfile,
  sshDefaults,
  defaults,
  type User,
  type SSHHost,
} from '@ops/shared'
import { sshLogs, expireSSHLogs } from './sshLogs'
import { cleanFiles } from './jobs'
import { uuid, type Bind } from './core'

it('accepts only ordered output frames', () => {
  const cast = { width: 80, height: 24, events: [[1, 'o', 'ok']] }
  expect(sshRecording.parse(cast)).toEqual(cast)
  for (const frame of [
    [2, 'i', 'input'],
    [0, 'o', 'earlier'],
  ])
    expect(sshRecording.safeParse({ ...cast, events: [...cast.events, frame] }).success).toBe(false)
})

async function workspace() {
  await applyD1Migrations(
    env.DB,
    (env as Env & { MIGRATIONS: Parameters<typeof applyD1Migrations>[1] }).MIGRATIONS,
  )
  const key = randomBytes(32),
    owner = uuid(),
    admin = uuid()
  const bindings = {
    ...env,
    SSH_GATEWAY_HOST: 'ssh-dev.avior.id',
    SSH_ACCESS_ID: 'test',
    SSH_ACCESS_SECRET: 'test',
    SSH_VAULT_KEY: key.toString('base64'),
    SSH_BRIDGE_SECRET: randomBytes(32).toString('base64'),
  } as Env
  for (const id of [owner, admin])
    await env.DB.prepare('INSERT INTO users(id,name,username,role,password) VALUES(?,?,?,?,?)')
      .bind(id, id, id, id === admin ? 'Administrator' : 'Member', 'unused')
      .run()
  return { owner, admin, key, bindings }
}

it('checks detached shells against live account, access and credential versions without sending credentials', async () => {
  const { owner, admin, key, bindings } = await workspace()
  const id = uuid(),
    credential = uuid(),
    hash = uuid(),
    nonce = uuid(),
    until = Date.now() + 120000
  const profile = sshProfile
    .strip()
    .parse({ ...host('example'), connect: true, teams: [], members: [admin] })
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions(hash,user,expires) VALUES(?,?,?)').bind(hash, admin, until),
    env.DB.prepare(
      "INSERT INTO ssh_credentials(id,owner,name,kind,sealed) VALUES(?,?,'test','password','unused')",
    ).bind(credential, owner),
    env.DB.prepare(
      "INSERT INTO ssh_hosts(id,owner,profile,credential,fingerprint) VALUES(?,?,?,?,'known')",
    ).bind(id, owner, JSON.stringify(profile), credential),
  ])
  const signer = createHmac('sha256', key).update('orbitail-ssh-session-v1').digest()
  const ticket = createHmac('sha256', signer)
    .update(hash + ':' + JSON.stringify([nonce, [[id, 1, 1]]]))
    .digest('base64url')
  const lease = { id, hash, nonce, until, ticket }
  const requests: string[] = []
  vi.stubGlobal('fetch', async (url: string, opts: RequestInit) => {
    expect(opts.body).toBeUndefined()
    requests.push(new URL(url).pathname)
    return new Response(null, { status: 204 })
  })
  try {
    expect(await renewSSH(bindings, lease)).toBe(true)
    await env.DB.prepare(
      "UPDATE ssh_hosts SET profile=json_set(profile,'$.members',json('[]')) WHERE id=?",
    )
      .bind(id)
      .run()
    expect(await renewSSH(bindings, lease)).toBe(false)
    await env.DB.prepare('UPDATE ssh_hosts SET profile=? WHERE id=?')
      .bind(JSON.stringify(profile), id)
      .run()
    await env.DB.prepare('UPDATE ssh_credentials SET version=2 WHERE id=?').bind(credential).run()
    expect(await renewSSH(bindings, lease)).toBe(false)
    await env.DB.prepare('UPDATE ssh_credentials SET version=1 WHERE id=?').bind(credential).run()
    await env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(hash).run()
    expect(await renewSSH(bindings, lease)).toBe(false)
    expect(requests).toEqual(['/renew', '/close', '/close', '/close'])
  } finally {
    vi.unstubAllGlobals()
  }
})
it('isolates terminal preferences and recordings, including from administrators, until shared', async () => {
  const { owner, admin, key, bindings } = await workspace()
  const app = new Hono<Bind>()
  app.use('*', async (c, next) => {
    const id = c.req.header('Actor')!
    c.set('me', { id, role: id === admin ? 'Administrator' : 'Member' } as User)
    c.set('config', { ...defaults, enableUploads: true })
    c.set('hash', id)
    await next()
  })
  app.all('/logs/:id?', sshLogs)
  app.put('/preferences', sshPreferences)
  app.get('/directory', sshDirectory)
  const request = (id: string, path: string, method = 'GET', data?: unknown) => {
    const until = Date.now() + 900000
    const signer = createHmac('sha256', key).update('orbitail-ssh-session-v1').digest()
    const signature = createHmac('sha256', signer).update(`${id}:unlock:${until}`).digest('base64url')
    return app.request(
      path,
      {
        method,
        headers: {
          Actor: id,
          'X-SSH-Grant': `${until}.${signature}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      },
      bindings,
    )
  }
  const prefs = { appearance: { ...sshDefaults, size: 19 }, version: 0 }
  expect((await request(owner, '/preferences', 'PUT', prefs)).status).toBe(200)
  expect((await request(owner, '/preferences', 'PUT', prefs)).status).toBe(409)
  expect(await (await request(admin, '/directory')).json()).toMatchObject({ preferences: sshDefaults })
  expect(await (await request(owner, '/directory')).json()).toMatchObject({
    preferences: prefs.appearance,
  })
  const recording = { width: 80, height: 24, events: [[0, 'o', 'private output']] }
  const saved = await request(owner, '/logs', 'POST', { recording, title: 'test', retention: 30 })
  expect(saved.status).toBe(201)
  const { id } = await saved.json<{ id: string }>()
  const path = '/logs/' + id,
    object = 'ssh-logs/' + id
  await cleanFiles(bindings, Date.now() + 2 * 86400000)
  const file = await env.FILES.get(object)
  expect(file).toBeTruthy()
  expect(await file!.text()).not.toContain('private output')
  expect(await (await request(admin, '/logs')).json()).toEqual([])
  expect((await request(admin, path)).status).toBe(404)
  expect((await request(owner, path, 'PUT', { version: 1, shared: true })).status).toBe(200)
  expect(await (await request(admin, path)).json()).toEqual(recording)
  expect((await request(admin, path, 'DELETE', { version: 2, shared: false })).status).toBe(409)
  expect((await request(owner, path, 'PUT', { version: 2, shared: false })).status).toBe(200)
  expect((await request(admin, path)).status).toBe(404)
  await env.DB.prepare('UPDATE ssh_logs SET expires=0 WHERE id=?').bind(id).run()
  expect((await request(owner, path)).status).toBe(404)
  await expireSSHLogs(bindings)
  expect(await env.FILES.get(object)).toBeNull()
})

it('round-trips SSH credentials in workerd and binds them to the owner and record', () => {
  const key = randomBytes(32)
  const auth = { privateKey: 'test key\n', passphrase: 'test' }
  const sealed = seal(key, 'owner', 'record', auth)
  expect(unseal(key, 'owner', 'record', sealed)).toEqual(auth)
  expect(() => unseal(key, 'other', 'record', sealed)).toThrow()
  expect(() => unseal(key, 'owner', 'other', sealed)).toThrow()
})

function host(id: string, via: string | null = null): SSHHost {
  return {
    id,
    via,
    name: id,
    owner: 'author',
    version: 1,
    credential: 'key',
    address: 'example.org',
    port: 22,
    username: 'deploy',
    group: '',
    tags: [],
    fingerprint: null,
    audience: 'selected',
    members: ['member'],
    teams: ['ops'],
    connect: false,
  }
}

it('keeps SSH use separate from visibility and evaluates team membership at access time', () => {
  const target = host('target')
  expect(sshAccess(target, 'author', null)).toBe('owner')
  expect(sshAccess(target, 'member', null)).toBe('view')
  expect(sshAccess(target, 'other', 'ops')).toBe('view')
  target.connect = true
  expect(sshAccess(target, 'other', 'ops')).toBe('connect')
  expect(sshAccess(target, 'other', null)).toBeNull()
  expect(sshAccess(target, 'member', null)).toBe('connect')
  target.audience = 'private'
  expect(sshAccess(target, 'member', 'ops')).toBeNull()
  target.audience = 'workspace'
  expect(sshAccess(target, 'other', null)).toBe('connect')
})

it('accepts only bounded SSH chains owned by the same author', () => {
  const edge = host('edge'),
    relay = host('relay', 'edge'),
    target = host('target', 'relay')
  expect(sshRoute(target, [edge, relay])).toEqual([edge, relay, target])
  expect(sshRoute(target, [relay])).toBeNull()
  expect(sshRoute(target, [relay, { ...edge, owner: 'other' }])).toBeNull()
  expect(sshRoute(target, [relay, { ...edge, via: 'relay' }])).toBeNull()
  expect(sshRoute(host('last', 'extra'), [host('extra', 'target'), target, relay, edge])).toBeNull()
})
