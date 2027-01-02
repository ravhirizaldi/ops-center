import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { z } from 'zod'
import {
  demoHostname,
  sshAccess,
  sshAppearance,
  sshDefaults,
  sshHostInput,
  sshNetworkDefaults,
  sshProfile,
  sshRoute,
  type SSHHost,
  type SSHCredential,
} from '@ops/shared'
import { confirmSSH } from './auth'
import { body, fail, log, throttled, uuid, type Ctx } from './core'

const revision = { id: z.uuid(), version: z.int().positive() }
const input = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('host'),
    ...sshHostInput.shape,
    previous: z.strictObject(revision).optional(),
  }),
  z.strictObject({
    action: z.literal('credential'),
    project: z.uuid().nullish(),
    name: z.string().trim().min(1).max(80),
    previous: z.strictObject(revision).optional(),
    auth: z.union([
      z.strictObject({ password: z.string().min(1).max(1024) }),
      z.strictObject({
        privateKey: z.string().trim().min(1).max(32768),
        passphrase: z.string().max(1024),
      }),
    ]),
  }),
  z.strictObject({ action: z.literal('link'), ...revision, project: z.uuid().nullable() }),
  z.strictObject({
    action: z.literal('pin'),
    ...revision,
    fingerprint: z
      .string()
      .regex(/^SHA256:[A-Za-z0-9+/]{43}$/)
      .nullable(),
  }),
  z.strictObject({ action: z.literal('archive'), ...revision, kind: z.enum(['host', 'credential']) }),
])

export function vault(c: Ctx) {
  if (c.var.androidKey || new URL(c.req.url).hostname === demoHostname)
    fail(403, 'Desktop workspace only')
  const key = Buffer.from(c.env.SSH_VAULT_KEY ?? '', 'base64')
  if (
    key.length !== 32 ||
    !['ssh-dev.avior.id', 'ssh-gateway.avior.id'].includes(c.env.SSH_GATEWAY_HOST ?? '') ||
    !c.env.SSH_ACCESS_ID ||
    !c.env.SSH_ACCESS_SECRET ||
    Buffer.from(c.env.SSH_BRIDGE_SECRET ?? '', 'base64').length !== 32 ||
    c.env.SSH_BRIDGE_SECRET === c.env.SSH_VAULT_KEY
  )
    fail(503, 'SSH gateway is not configured.')
  return key
}
function sign(c: Ctx, value: string) {
  return signature(vault(c), c.var.hash, value)
}
function signature(key: Buffer, hash: string, value: string) {
  const signingKey = createHmac('sha256', key).update('orbitail-ssh-session-v1').digest()
  return createHmac('sha256', signingKey).update(`${hash}:${value}`).digest('base64url')
}
export async function sshUnlock(c: Ctx) {
  vault(c)
  const password = z
    .string()
    .min(1)
    .max(128)
    .parse((await body(c)).password)
  await confirmSSH(c, password)
  const until = Date.now() + 900000
  return c.json({ until, grant: `${until}.${sign(c, `unlock:${until}`)}` })
}
export function unlocked(c: Ctx) {
  const [until, signature] = (c.req.header('X-SSH-Grant') ?? '').split('.')
  const expected = Buffer.from(sign(c, `unlock:${until}`))
  const given = Buffer.from(signature ?? '')
  if (
    !(Number(until) > Date.now() + (c.req.path.endsWith('/resume') ? 840000 : 0)) ||
    given.length !== expected.length ||
    !timingSafeEqual(given, expected)
  )
    fail(403, 'Unlock SSH again.')
}

export function seal(key: Buffer, owner: string, id: string, secret: unknown) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(`${owner}:${id}`))
  const data = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(secret))), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
}
export function unseal(key: Buffer, owner: string, id: string, sealed: string) {
  const data = Buffer.from(sealed, 'base64')
  const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
  cipher.setAAD(Buffer.from(`${owner}:${id}`))
  cipher.setAuthTag(data.subarray(12, 28))
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString())
}

async function inventory(db: D1Database, me: { id: string; team?: string | null }) {
  const [rows, teams] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT h.id,h.owner,h.version,h.credential,h.via,h.profile,h.fingerprint
      FROM ssh_hosts h JOIN users u ON h.owner=u.id WHERE h.archived=0 AND u.active=1 AND u.archived=0`),
    db.prepare('SELECT id FROM teams WHERE id=? AND archived=0').bind(me.team ?? null),
  ])
  const hosts = rows.results.map(
    ({ profile, ...row }) => ({ ...row, ...sshProfile.parse(JSON.parse(String(profile))) }) as SSHHost,
  )
  const access = (host: SSHHost) =>
    sshAccess(host, me.id, teams.results.length ? (me.team ?? null) : null)
  return { hosts, access }
}
export async function sshDirectory(c: Ctx) {
  vault(c)
  const { hosts, access } = await inventory(c.env.DB, c.var.me)
  const credentials = await c.env.DB.prepare(
    'SELECT id,version,name,kind,project FROM ssh_credentials WHERE owner=? AND archived=0 ORDER BY name',
  )
    .bind(c.var.me.id)
    .all<SSHCredential>()
  const prefs = await c.env.DB.prepare('SELECT appearance,version FROM ssh_preferences WHERE owner=?')
    .bind(c.var.me.id)
    .first<{ appearance: string; version: number }>()
  return c.json({
    preferences: prefs ? sshAppearance.parse(JSON.parse(prefs.appearance)) : sshDefaults,
    preferenceVersion: prefs?.version ?? 0,
    credentials: credentials.results,
    hosts: hosts.filter(access).map((h) =>
      h.owner === c.var.me.id
        ? h
        : {
            ...h,
            credential: '',
            startup: undefined,
            tmux: undefined,
            terminal: undefined,
            recording: undefined,
            via: null,
            members: [],
            teams: [],
          },
    ),
  })
}

export async function sshPreferences(c: Ctx) {
  vault(c)
  const { appearance, version } = z
    .strictObject({ appearance: sshAppearance, version: z.int().nonnegative() })
    .parse(await body(c))
  const db = c.env.DB,
    owner = c.var.me.id
  const current = await db
    .prepare('SELECT version FROM ssh_preferences WHERE owner=?')
    .bind(owner)
    .first<number>('version')
  if ((current ?? 0) !== version) fail(409, 'Preferences changed. Reopen preferences and try again.')
  await db.batch([
    db
      .prepare(
        `INSERT INTO ssh_preferences(owner,appearance) VALUES(?,?)
      ON CONFLICT(owner) DO UPDATE SET appearance=excluded.appearance,version=CASE WHEN version=? THEN version+1 END`,
      )
      .bind(owner, JSON.stringify(appearance), version),
    log(db, owner, 'Updated terminal preferences', 'ssh', owner, undefined, undefined, true),
  ])
  return c.json({ version: version + 1 })
}

export async function sshSave(c: Ctx) {
  unlocked(c)
  const change = input.parse(await body(c))
  const owner = c.var.me.id,
    db = c.env.DB
  const prior = 'previous' in change ? change.previous : 'id' in change ? change : undefined
  const id = prior?.id ?? uuid(),
    version = prior?.version ?? 0
  const { hosts } = await inventory(db, c.var.me)
  if (
    'project' in change &&
    change.project &&
    !(await db.prepare('SELECT id FROM projects WHERE id=? AND archived=0').bind(change.project).first())
  )
    fail(400, 'Project unavailable.')
  const mine = hosts.filter((h) => h.owner === owner)
  const old = mine.find((h) => h.id === id)
  const credential =
    change.action === 'credential' ||
    change.action === 'link' ||
    (change.action === 'archive' && change.kind === 'credential')
  const existing =
    credential && prior
      ? await db
          .prepare('SELECT version FROM ssh_credentials WHERE id=? AND owner=? AND archived=0')
          .bind(id, owner)
          .first<{ version: number }>()
      : old
  if (prior && existing?.version !== version) fail(409, 'Unavailable or changed. Reload the directory.')
  let write: D1PreparedStatement
  if (change.action === 'link') {
    write = db
      .prepare(
        'UPDATE ssh_credentials SET project=?,version=CASE WHEN owner=? AND version=? AND archived=0 THEN version+1 END WHERE id=?',
      )
      .bind(change.project, owner, version, id)
  } else if (change.action === 'credential') {
    const kind = 'password' in change.auth ? 'password' : 'key'
    const sealed = seal(vault(c), owner, id, change.auth)
    write = prior
      ? db
          .prepare(
            `UPDATE ssh_credentials SET name=?,kind=?,sealed=?,project=?,version=CASE WHEN version=? AND owner=? AND archived=0 THEN version+1 END WHERE id=?`,
          )
          .bind(change.name, kind, sealed, change.project ?? null, version, owner, id)
      : db
          .prepare('INSERT INTO ssh_credentials (id,owner,name,kind,sealed,project) VALUES(?,?,?,?,?,?)')
          .bind(id, owner, change.name, kind, sealed, change.project ?? null)
  } else if (change.action === 'archive') {
    write = credential
      ? db.prepare(
          `UPDATE ssh_credentials SET archived=1,sealed='',version=CASE WHEN version=? AND owner=? AND archived=0 AND NOT EXISTS(SELECT 1 FROM ssh_hosts WHERE credential=? AND archived=0) THEN version+1 END WHERE id=?`,
        )
      : db.prepare(
          `UPDATE ssh_hosts SET archived=1,version=CASE WHEN version=? AND owner=? AND archived=0 AND NOT EXISTS(SELECT 1 FROM ssh_hosts WHERE via=? AND archived=0) THEN version+1 END WHERE id=?`,
        )
    write = write.bind(version, owner, id, id)
  } else if (change.action === 'pin') {
    if (old?.fingerprint && change.fingerprint) fail(409, 'Forget the current host key first.')
    write = db
      .prepare(
        `UPDATE ssh_hosts SET fingerprint=?,version=CASE WHEN version=? AND owner=? AND archived=0 THEN version+1 END WHERE id=?`,
      )
      .bind(change.fingerprint, version, owner, id)
  } else {
    const { credential: ref, via, previous } = change
    const profile = sshProfile.strip().parse(change)
    if (profile.audience !== 'selected') {
      profile.teams = []
      profile.members = []
    }
    if (profile.audience === 'private') profile.connect = false
    if (profile.audience === 'selected' && !profile.members.length && !profile.teams.length)
      fail(400, 'Select teams or members.')
    const fingerprint =
      old && old.address === profile.address && old.port === profile.port && old.via === via
        ? old.fingerprint
        : null
    const next = mine
      .filter((h) => h.id !== id)
      .concat({ ...profile, id, owner, version, credential: ref, via, fingerprint })
    if (next.some((h) => !sshRoute(h, next)))
      fail(400, 'Check the jump hosts. Four hosts maximum, no loops.')
    const valid = `EXISTS(SELECT 1 FROM ssh_credentials WHERE id=?3 AND owner=?2 AND archived=0)
      AND (?4 IS NULL OR EXISTS(SELECT 1 FROM ssh_hosts WHERE id=?4 AND owner=?2 AND archived=0))
      AND NOT EXISTS(SELECT 1 FROM json_each(?5,'$.teams') WHERE value NOT IN (SELECT id FROM teams WHERE archived=0))
      AND NOT EXISTS(SELECT 1 FROM json_each(?5,'$.members') WHERE value NOT IN (SELECT id FROM users WHERE active=1 AND archived=0))`
    const values = [id, owner, ref, via, JSON.stringify(profile)]
    write = previous
      ? db
          .prepare(
            `UPDATE ssh_hosts SET credential=?3,via=?4,profile=?5,fingerprint=?6,
      version=CASE WHEN owner=?2 AND version=?7 AND archived=0 AND ${valid} THEN version+1 END WHERE id=?1`,
          )
          .bind(...values, fingerprint, version)
      : db
          .prepare(
            `INSERT INTO ssh_hosts(id,owner,credential,via,profile,version) VALUES(?1,?2,?3,?4,?5,CASE WHEN ${valid} THEN 1 END)`,
          )
          .bind(...values)
  }
  const audit =
    change.action === 'host'
      ? {
          audience: change.audience,
          connect: change.audience !== 'private' && change.connect,
          teams: change.audience === 'selected' ? change.teams : [],
          members: change.audience === 'selected' ? change.members : [],
        }
      : undefined
  await db.batch([
    write,
    log(
      db,
      owner,
      `SSH ${change.action}`,
      'ssh',
      id,
      undefined,
      { version: version + 1, ...audit },
      true,
    ),
  ])
  c.executionCtx.waitUntil(c.env.ROOM.getByName('operations').broadcast(`ssh:${uuid()}`))
  return c.json({ id })
}

async function routeFor(
  db: D1Database,
  me: { id: string; team?: string | null },
  id: string,
  nonce: string,
  key: Buffer,
  hash: string,
  open = false,
  version?: unknown,
) {
  const { hosts, access } = await inventory(db, me)
  const target = hosts.find((h) => h.id === id)
  if (!target || !['owner', 'connect'].includes(access(target) ?? ''))
    fail(403, 'Connection not permitted.')
  if (open && version !== target.version) fail(409, 'Host changed. Refresh first.')
  const route = sshRoute(target, hosts)
  if (!route) fail(409, 'Jump host unavailable.')
  const credentials = await db.batch<{ sealed: string; version: number }>(
    route.map((h) =>
      db
        .prepare(
          `SELECT version,CASE WHEN ?=1 THEN sealed END sealed FROM ssh_credentials WHERE id=? AND owner=? AND archived=0`,
        )
        .bind(+open, h.credential, h.owner),
    ),
  )
  const path = route.map((h, i) => {
    const cred = credentials[i].results[0]
    if (!cred) fail(409, 'Credential unavailable.')
    if (!h.fingerprint && h.owner !== me.id) fail(409, 'Ask the owner to verify the host keys first.')
    return {
      id: h.id,
      version: h.version,
      credentialVersion: cred.version,
      address: h.address,
      port: h.port,
      username: h.username,
      fingerprint: h.fingerprint,
      auth: open ? unseal(key, h.owner, h.credential, cred.sealed) : undefined,
    }
  })
  const ticket = signature(
    key,
    hash,
    JSON.stringify([nonce, path.map((h) => [h.id, h.version, h.credentialVersion])]),
  )
  return { ticket, path, target }
}
async function bridge(env: Env, resource: string, ticket: string, payload?: string) {
  const stream = resource === '/stream'
  const expires = String(Date.now() + 30000)
  const proof = createHmac('sha256', Buffer.from(env.SSH_BRIDGE_SECRET!, 'base64'))
    .update([resource, expires, ticket, payload].join('\n'))
    .digest('base64url')
  return fetch(`https://${env.SSH_GATEWAY_HOST}${resource}`, {
    method: stream ? 'GET' : 'POST',
    redirect: 'manual',
    headers: {
      'CF-Access-Client-Id': env.SSH_ACCESS_ID!,
      'CF-Access-Client-Secret': env.SSH_ACCESS_SECRET!,
      'X-SSH-Ticket': ticket,
      'X-SSH-Expires': expires,
      'X-SSH-Proof': proof,
      ...(stream ? { Upgrade: 'websocket' } : { 'Content-Type': 'application/json' }),
    },
    body: payload,
  }).catch(() => fail(503, 'Gateway unavailable.'))
}

export type SSHLease = { hash: string; id: string; nonce: string; ticket: string; until: number }
export async function renewSSH(env: Env, lease: SSHLease) {
  const { hash, id, nonce, ticket, until } = lease
  const me = await env.DB.prepare(
    `SELECT u.id,u.team FROM sessions s JOIN users u ON s.user=u.id
    WHERE s.hash=? AND s.expires>? AND s.androidKey IS NULL AND u.active=1 AND u.archived=0`,
  )
    .bind(hash, Date.now())
    .first<{ id: string; team: string | null }>()
  const route =
    me &&
    until > Date.now() &&
    (await routeFor(env.DB, me, id, nonce, Buffer.from(env.SSH_VAULT_KEY!, 'base64'), hash).catch(
      () => null,
    ))
  if (!route || route.ticket !== ticket) {
    await bridge(env, '/close', ticket)
    return false
  }
  return (await bridge(env, '/renew', ticket)).status === 204
}
export async function endSSH(c: Ctx) {
  if (c.var.androidKey || !c.env.SSH_VAULT_KEY) return
  await bridge(c.env, '/logout', sign(c, 'logout'))
}
export async function detachedSSH(c: Ctx) {
  const response = await bridge(c.env, '/detached', sign(c, 'logout'))
  if (!response.ok) fail(503, 'Could not recover sessions.')
  return c.json(
    z
      .array(z.strictObject({ host: z.uuid(), nonce: z.uuid(), started: z.number() }))
      .max(9)
      .parse(await response.json()),
  )
}
export async function sshSession(c: Ctx) {
  const key = vault(c)
  const stream = c.req.method === 'GET',
    open = c.req.path.endsWith('/open')
  if (stream && c.req.header('Upgrade')?.toLowerCase() !== 'websocket') fail(400, 'Expected WebSocket')
  if (open || c.req.path.endsWith('/resume')) {
    unlocked(c)
    if (!(await c.env.ACTION_LIMIT.limit({ key: `ssh:${c.var.me.id}` })).success) throttled(c, 60)
  }
  const request = stream ? c.req.param() : await body(c)
  const id = z.uuid().parse(request.host),
    nonce = open ? uuid() : z.uuid().parse(request.nonce)
  const db = c.env.DB,
    hash = c.var.hash
  const { ticket, path, target } = await routeFor(
    db,
    c.var.me,
    id,
    nonce,
    key,
    hash,
    open,
    request.version,
  )
  const resource = stream
    ? '/stream'
    : open
      ? '/prepare'
      : c.req.path.endsWith('/close')
        ? '/close'
        : '/resume'
  const network = target.network ?? sshNetworkDefaults
  const payload = open
    ? JSON.stringify({
        path,
        nonce,
        network,
        principal: sign(c, 'logout'),
        startup: target.owner === c.var.me.id ? target.startup : undefined,
        tmux: target.owner === c.var.me.id && target.tmux,
      })
    : undefined
  const response = await bridge(c.env, resource, ticket, payload)
  if (stream) {
    if (!response.webSocket) fail(409, 'Session unavailable. Reconnect.')
    return new Response(null, { status: 101, webSocket: response.webSocket })
  }
  if (response.status !== 204) fail(503, 'Gateway unavailable or session expired.')
  if (open) {
    await c.env.ROOM.getByName('ssh:' + nonce).watchSSH({
      hash,
      id,
      nonce,
      ticket,
      until: Date.now() + network.lifetime * 60000,
    })
    await log(
      db,
      c.var.me.id,
      'SSH connection requested',
      'ssh',
      id,
      undefined,
      { hops: path.length },
      true,
    ).run()
  }
  return c.json({ nonce })
}
