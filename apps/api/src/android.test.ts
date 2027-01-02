import { SELF } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { expect, test, vi } from 'vitest'
import { admin, create, plan, request, password, member, login } from './testWorkspace'
import { bootIssue, trustedApp } from './android'
import { androidRelease } from './androidUpdate'
import { sendFirebase } from './firebase'
import { KeyDescription, RootOfTrust } from '@peculiar/asn1-android'
import { OctetString } from '@peculiar/asn1-schema'

const hash = (s: string) => createHash('sha256').update(s).digest('hex')
test('only the matching stable GitHub ARM64 release with a SHA-256 digest can be offered', () => {
  const asset = {
    name: 'Orbitail-1.2.0-3-arm64.apk',
    state: 'uploaded',
    size: 24000000,
    digest: `sha256:${'a'.repeat(64)}`,
    browser_download_url:
      'https://github.com/ravhirizaldi/ops-center/releases/download/android-v1.2.0-3/Orbitail-1.2.0-3-arm64.apk',
  }
  const release = {
    draft: false,
    prerelease: false,
    tag_name: 'android-v1.2.0-3',
    body: 'Intro\n- Pager improvements',
    assets: [asset],
  }
  expect(androidRelease(release)).toEqual({
    versionName: '1.2.0',
    versionCode: 3,
    size: asset.size,
    sha256: 'a'.repeat(64),
    changes: ['Pager improvements'],
  })
  for (const change of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'android-v1.2.0-4' },
    { assets: [{ ...asset, digest: null }] },
    { assets: [{ ...asset, browser_download_url: 'https://example.org/app.apk' }] },
  ])
    expect(() => androidRelease({ ...release, ...change })).toThrow()
})
test('decodes DER Android application IDs and requires the release signer', () => {
  const identity = Uint8Array.from(
    Buffer.from(
      '30463120301e041969642e636f646966696564746563682e6f707363656e74657202010131220420' +
        '3309856018d1733c17eb61d6470003607b3236e9fd4bb996784b9a16d503ef2c',
      'hex',
    ),
  )
  expect(trustedApp(identity.buffer)).toBe(true)
  identity[identity.length - 1] ^= 1
  expect(trustedApp(identity.buffer)).toBe(false)
})
test('requires hardware, locked verified boot, current patches and this challenge', () => {
  const code = 'aa'.repeat(32)
  const desc = new KeyDescription()
  desc.attestationSecurityLevel = desc.keymasterSecurityLevel = 1
  desc.attestationChallenge = new OctetString(Buffer.from(code, 'hex'))
  const hw = desc.teeEnforced
  hw.osPatchLevel = 202611
  hw.osVersion = 170000
  hw.origin = 0
  const root = (hw.rootOfTrust = new RootOfTrust({ deviceLocked: true, verifiedBootState: 0 }))
  const check = () => bootIssue(desc, code, new Date('2026-12-01')) === null
  expect(check()).toBe(true)
  root.deviceLocked = false
  expect(check()).toBe(false)
  expect(bootIssue(desc, '00'.repeat(32), new Date('2026-12-01'))).toBe('challenge')
  root.deviceLocked = true
  root.verifiedBootState = 1
  expect(check()).toBe(false)
  root.verifiedBootState = 0
  hw.osPatchLevel = 202510
  expect(check()).toBe(false)
  hw.osPatchLevel = 202611
  desc.keymasterSecurityLevel = 0
  expect(check()).toBe(false)
})
test('native login issues no cookie, rejects untrusted attestation and consumes the grant once', async () => {
  const grant = await request('android/challenge', {}, 'POST', '')
  expect(grant.status).toBe(200)
  expect(grant.headers.has('set-cookie')).toBe(false)
  const { code } = await grant.json<{ code: string }>()
  const input = { username: 'admin', password, code, chain: ['invalid', 'chain'], signature: 'invalid' }
  expect((await request('android/login', input, 'POST', '')).status).toBe(403)
  expect((await request('android/login', input, 'POST', '')).status).toBe(401)
  expect((await request('android/pager')).status).toBe(403)
})
async function phone(user = admin, restrictedPhone?: string) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const token = hash(crypto.randomUUID()),
    session = hash('android:' + token)
  await env.DB.prepare('INSERT INTO sessions(hash,user,expires,androidKey) VALUES(?,?,?,?)')
    .bind(
      session,
      user,
      Date.now() + 60000,
      publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    )
    .run()
  if (restrictedPhone)
    await env.DB.prepare('UPDATE sessions SET phone=?,pagerOnly=1 WHERE hash=?')
      .bind(restrictedPhone, session)
      .run()
  const stamp = String(Date.now())
  function signature(signedPath: string, method: string, body = '') {
    const payload = [session, stamp, method, '/api/' + signedPath, hash(body ?? '')].join('\n')
    return sign('sha256', Buffer.from(payload), privateKey).toString('base64')
  }
  function call(path: string, body?: string, signedPath = path, method = body ? 'POST' : 'GET') {
    return SELF.fetch('https://ops.test/api/' + path, {
      method,
      body,
      headers: {
        Authorization: 'Bearer ' + token,
        'X-Ops': '1',
        'X-Ops-Time': stamp,
        'Content-Type': 'application/json',
        'X-Ops-Signature': signature(signedPath, method, body),
        ...(path === 'live' ? { Upgrade: 'websocket', Origin: 'https://ops.test' } : {}),
      },
    })
  }
  return Object.assign(call, { signature, stamp })
}
test('device approvals require another admin and grant only pager access until revoked', async () => {
  const id = crypto.randomUUID(),
    identity = crypto.randomUUID()
  await env.DB.prepare(
    "INSERT INTO phones(id,user,identity,state,issues) VALUES(?,?,?,'Pending','Root detected')",
  )
    .bind(id, member, identity)
    .run()
  const path = `admin/phones/${id}`,
    approve = { action: 'Approve', version: 1, days: 1 }
  expect((await request(path, approve, 'PUT', await login('member'))).status).toBe(403)
  expect((await request(path, approve, 'PUT')).status).toBe(200)
  expect((await request(path, approve, 'PUT')).status).toBe(409)
  const call = await phone(member, id)
  expect((await call('android/pager')).status).toBe(200)
  for (const page of ['workspace', 'me', 'live', 'admin/phones'])
    expect((await call(page)).status).toBe(403)
  expect(await (await request('admin/phones')).text()).not.toContain(identity)
  expect((await request(path, { version: 2, action: 'Revoke' }, 'PUT')).status).toBe(200)
  expect((await call('android/pager')).status).toBe(401)
  await env.DB.prepare(
    "INSERT INTO phones(id,user,identity,state,issues) VALUES(?,?,?,'Pending','Root detected')",
  )
    .bind(id.replaceAll('-', ''), admin, identity)
    .run()
  expect((await request(`admin/phones/${id.replaceAll('-', '')}`, approve, 'PUT')).status).toBe(403)
})
test('signed phone updates reach the workspace and private read state only reaches the same member', async () => {
  const task = await create('tasks', {
    ...plan,
    title: 'Inspect uplink',
    assignee: member,
    status: 'To Do',
    checklist: [{ label: 'Measure', done: false }],
  })
  const call = await phone(member)
  const sockets = await Promise.all(
    [call, await phone(member), await phone(admin)].map(async (connect) => {
      const ws = (await connect('live')).webSocket!
      ws.accept()
      return ws
    }),
  )
  const [source, same, other] = sockets
  const receive = (socket: WebSocket) =>
    new Promise<string>((resolve) =>
      socket.addEventListener('message', (e) => resolve(String(e.data)), { once: true }),
    )
  async function send(path: string, changes: object) {
    const id = crypto.randomUUID()
    const body = JSON.stringify(changes)
    const frame = path.startsWith('tasks/')
      ? { type: 'move', payload: { kind: 'tasks', record: task.id, changes: body } }
      : { type: 'notice', record: 'all', payload: body }
    const result = receive(source)
    source.send(
      JSON.stringify({ ...frame, id, time: call.stamp, signature: call.signature(path, 'PUT', body) }),
    )
    return JSON.parse(await result)
  }
  try {
    const privateUpdate = receive(same),
      workspaceUpdate = receive(other)
    expect(await send('notifications/all', {})).toMatchObject({ result: { ok: true } })
    expect(await privateUpdate).toMatch(/^notice:/)
    const path = `tasks/${task.id}`
    expect(await send(path, { version: 1, status: 'In Progress' })).toMatchObject({
      result: { version: 2 },
    })
    const delta = {
      kind: 'tasks',
      id: task.id,
      version: 2,
      status: 'In Progress',
      start: plan.start,
      end: plan.end,
      done: [false],
    }
    expect(JSON.parse((await workspaceUpdate).slice('move:'.length))).toEqual(delta)
    const toggled = receive(other)
    const checklist = [{ label: 'Measure', done: true }]
    expect(await send(path, { version: 2, checklist })).toMatchObject({ result: { version: 3 } })
    expect(JSON.parse((await toggled).slice('move:'.length))).toEqual({
      ...delta,
      version: 3,
      done: [true],
    })
    expect(await send(path, { version: 3, checklist: [] })).toHaveProperty('error')
    expect(await send(path, { version: 1, status: 'Done' })).toHaveProperty('error')
    expect(await (await request(path)).json()).toMatchObject({
      status: 'In Progress',
      version: 3,
      checklist,
    })
  } finally {
    for (const socket of sockets) socket.close()
  }
})
test('phone minutes preview receives web changes and rejects signed edits and replay', async () => {
  const event = await create('schedules', {
    title: 'Handover',
    type: 'Meeting',
    organizer: admin,
    status: 'Scheduled',
    start: '2026-02-01T00:00:00Z',
    end: '2026-02-01T01:00:00Z',
  })
  const call = await phone(member)
  const socket = (await call('live')).webSocket!
  socket.accept()
  const document = {
    language: 'ID',
    title: 'Handover',
    company: 'Ops',
    logo: '',
    when: '',
    location: '',
    project: '',
    task: '',
    client: '',
    parties: [],
    discussion: '!md\n**Uplink** · 1 Gb/s',
    sections: [],
    actions: [],
    signatures: false,
  }
  const body = JSON.stringify({ event: event.id, version: 0, action: 'save', document })
  const signature = call.signature('minutes', 'PUT', body)
  function send(payload: string) {
    const id = crypto.randomUUID()
    return new Promise((resolve) => {
      socket.addEventListener('close', (e) => resolve(e.code), { once: true })
      socket.addEventListener('message', (e) => {
        if (!String(e.data).startsWith('{')) return
        const reply = JSON.parse(String(e.data))
        if (reply.id === id) resolve(reply)
      })
      socket.send(JSON.stringify({ id, type: 'minutes', time: call.stamp, signature, payload }))
    })
  }
  try {
    expect(await send(body)).toMatchObject({ error: 'Edit meeting minutes on the web.' })
    expect(await send(body)).toMatchObject({ error: 'Duplicate request' })
    expect((await call('minutes', body + ' ', 'minutes', 'PUT')).status).toBe(403)
    const update = new Promise((resolve) =>
      socket.addEventListener('message', (e) => resolve(e.data), { once: true }),
    )
    expect((await request('minutes', JSON.parse(body), 'PUT')).status).toBe(200)
    expect(await update).toMatch(/^minutes:/)
    expect(await (await call('minutes/' + event.id)).json()).toMatchObject({
      record: { document, version: 1 },
    })
    expect(await send(body.replace('Uplink', 'Changed'))).toBe(1008)
    expect(await (await request('minutes/' + event.id)).json()).toMatchObject({
      record: { document, version: 1 },
    })
  } finally {
    socket.close()
  }
})
test('standby drills are isolated, targeted, time limited and acknowledged only by the assigned phone', async () => {
  const call = await phone(member)
  const other = await phone()
  const engineer = member
  const cookie = await login('member')
  expect((await request('drills', { engineer }, 'POST', cookie)).status).toBe(403)
  expect((await request('drills', undefined, 'GET', cookie)).status).toBe(403)
  expect((await request('drills', { engineer })).status).toBe(409)
  expect(
    (
      await call(
        'android/push',
        JSON.stringify({ token: 'phone-drill-registration-1234' }),
        'android/push',
        'PUT',
      )
    ).status,
  ).toBe(200)
  const start = async () => (await create('drills', { engineer })).id
  const id = await start()
  expect((await request('drills', { engineer })).status).toBe(409)
  const snapshot = async () =>
    (await call('android/pager')).json<{ drill?: { id: string }; pages: unknown[] }>()
  expect(await snapshot()).toMatchObject({ drill: { id }, pages: [] })
  expect(await (await other('android/pager')).json()).not.toHaveProperty('drill')
  expect(
    await env.DB.prepare('SELECT pending FROM android_push WHERE token=?')
      .bind('phone-drill-registration-1234')
      .first('pending'),
  ).toBe(id)
  const path = `drills/${id}`
  const ack = { action: 'acknowledge', version: 1 }
  expect((await request(path, ack, 'PUT')).status).toBe(403)
  expect((await other(path, JSON.stringify(ack), path, 'PUT')).status).toBe(403)
  expect((await call(path, JSON.stringify(ack), path, 'PUT')).status).toBe(200)
  expect((await request(path, { action: 'cancel', version: 1 }, 'PUT')).status).toBe(409)
  expect(await snapshot()).not.toHaveProperty('drill')
  expect(await (await request('drills')).json()).toMatchObject({
    history: [{ id, engineer, acknowledgedAt: expect.any(String) }],
  })
  const next = await start()
  expect((await request(`drills/${next}`, { action: 'cancel', version: 1 }, 'PUT')).status).toBe(200)
  expect(await snapshot()).not.toHaveProperty('drill')
  const expired = await start()
  await env.DB.prepare('UPDATE pager_drills SET deadline=? WHERE id=?')
    .bind('2020-01-01T00:00:00Z', expired)
    .run()
  expect(await snapshot()).not.toHaveProperty('drill')
})
test('device sessions require signatures bound to the route, method and body and reject replay', async () => {
  const call = await phone()
  expect((await call('me', undefined, 'android/pager')).status).toBe(401)
  const me = await call('me')
  expect(me.status).toBe(200)
  expect(await me.text()).not.toContain('androidKey')
  expect((await call('android/pager')).status).toBe(200)
  const data = JSON.stringify({ title: 'Android test activity' })
  expect((await call('daily', data)).status).toBe(201)
  expect((await call('daily', data)).status).toBe(409)
})
test('a routed page survives reading the inbox but stops on mute and web acknowledgement', async () => {
  const call = await phone()
  const tokenData = JSON.stringify({ token: 'phone-test-registration-1234' })
  expect((await call('android/push', tokenData, 'android/push', 'PUT')).status).toBe(200)
  const project = await create('projects', {
    ...plan,
    code: 'PHONE',
    name: 'Mobile test',
    status: 'Active',
    owner: admin,
    clientId: (await create('clients', { name: 'Mobile test' })).id,
  })
  const path = `projects/${project.id}/alerts/sources`
  const { token, id } = await (
    await request(path, { name: 'Mobile', provider: 'JSON' })
  ).json<{ token: string; id: string }>()
  const hook = await SELF.fetch('https://ops.test/api/hooks/json', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sensorId: '42', status: 'down', severity: 'P1', title: 'Offline' }),
  })
  expect(hook.status).toBe(200)
  const pages = async () =>
    (await (await call('android/pager')).json<{ pages: { id: string; severity: string }[] }>()).pages
  const current = await pages()
  expect(current).toMatchObject([{ severity: 'P1' }])
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const sender = {
    ...env,
    DB: env.DB,
    FCM_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  }
  const spy = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ access_token: 'mock' }))
    .mockResolvedValueOnce(Response.json({ name: 'sent' }))
  try {
    await sendFirebase(sender)
    await sendFirebase(sender)
    expect(spy).toHaveBeenCalledTimes(2)
    const message = JSON.parse(String(spy.mock.calls[1][1]?.body)).message
    expect(message.data).toEqual({ wake: 'page' })
    expect(message.android.priority).toBe('HIGH')
  } finally {
    spy.mockRestore()
  }
  await env.DB.prepare('UPDATE notifications SET seen=1 WHERE user=?').bind(admin).run()
  expect(await pages()).toEqual(current)
  await env.DB.prepare('UPDATE alert_sources SET muteUntil=? WHERE id=?')
    .bind(new Date(Date.now() + 3600000).toISOString(), id)
    .run()
  expect(await pages()).toEqual([])
  await env.DB.prepare('UPDATE alert_sources SET muteUntil=NULL WHERE id=?').bind(id).run()
  expect(await pages()).toEqual(current)
  const detail = `alerts/${current[0].id}`
  const { alert } = await (await request(detail)).json<{ alert: { version: number } }>()
  const socket = (await call('live')).webSocket!
  socket.accept()
  const update = new Promise((resolve) =>
    socket.addEventListener('message', (event) => resolve(event.data), { once: true }),
  )
  expect((await request(detail, { version: alert.version, action: 'acknowledge' }, 'PUT')).status).toBe(
    200,
  )
  expect(await update).toMatch(/^alerts:/)
  socket.close()
  expect(await pages()).toEqual([])
})
