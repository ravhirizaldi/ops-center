import { pbkdf2Sync, randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { pbkdf2 } from '@noble/hashes/pbkdf2.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { eq, and, gt } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import { z } from 'zod'
import { demoHostname, login, password, phoneSessionDays, schemas, type User } from '@ops/shared'
import { verifyPhone } from './android'
import { sessions, users, phones } from './db/schema'
import { enrollment } from './phones'
import { admin, body, configuration, fail, log, throttled, type Bind, type Ctx } from './core'
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
export function hashPassword(value: string, salt = randomBytes(16).toString('hex')) {
  const iterations = 600000
  try {
    return salt + ':' + pbkdf2Sync(value, salt, iterations, 32, 'sha256').toString('hex')
  } catch (error) {
    // Hosted Workers can cap native PBKDF2 below our work factor even when local Wrangler accepts it.
    if (!(error instanceof DOMException && error.name === 'NotSupportedError')) throw error
    return (
      salt + ':' + Buffer.from(pbkdf2(sha256, value, salt, { c: iterations, dkLen: 32 })).toString('hex')
    )
  }
}
function verify(value: string, hash: string) {
  const computed = hashPassword(value, hash.split(':')[0])
  return computed.length === hash.length && timingSafeEqual(Buffer.from(computed), Buffer.from(hash))
}
const secure = (c: Ctx) => new URL(c.req.url).protocol === 'https:'
const cookie = (c: Ctx) => (secure(c) ? '__Host-ops' : 'ops')
async function checkAttempts(c: Ctx, limits: [string, number][]) {
  const now = Date.now()
  const results = await c.env.DB.batch<{ attempts: number; expires: number }>(
    limits.map(([key]) =>
      c.env.DB.prepare(
        `INSERT INTO login_windows(key,attempts,expires) VALUES(?1,1,?2)
           ON CONFLICT(key) DO UPDATE SET
             attempts=CASE WHEN expires<=?3 THEN 1 ELSE attempts+1 END,
             expires=CASE WHEN expires<=?3 THEN excluded.expires ELSE expires END
           RETURNING attempts,expires`,
      ).bind(digest(key), now + 600000, now),
    ),
  )
  let retryAt = now
  results.forEach(({ results: [row] }, i) => {
    if (row.attempts > limits[i][1]) retryAt = Math.max(retryAt, row.expires)
  })
  if (retryAt > now) throttled(c, Math.ceil((retryAt - now) / 1000))
}
const productionHost = 'office.codifiedtech.id'
export async function confirmSSH(c: Ctx, password: string) {
  const id = c.var.me.id
  await checkAttempts(c, [[`ssh:${id}`, 6]])
  const row = await c.env.DB.prepare('SELECT password FROM users WHERE id=? AND active=1')
    .bind(id)
    .first<{ password: string }>()
  if (!row || !verify(password, row.password)) fail(403, 'Current password is incorrect')
}
export async function signIn(c: Ctx) {
  const raw = await body(c)
  const input = login.parse(raw),
    db = c.env.DB
  const phone = c.req.path === '/api/android/login' ? await verifyPhone(c, raw) : null
  const androidKey = phone?.key ?? null
  const hostname = new URL(c.req.url).hostname
  if (
    !androidKey &&
    (c.env.TURNSTILE_SITEKEY || hostname === productionHost || hostname === demoHostname)
  ) {
    const secret = (c.env as Env & { TURNSTILE_SECRET?: string }).TURNSTILE_SECRET
    if (!secret || !c.env.TURNSTILE_SITEKEY) fail(503, 'Sign-in verification is unavailable.')
    const token = z.string().min(1).max(2048).safeParse(raw['cf-turnstile-response'])
    if (!token.success) fail(403, 'Complete the security check and try again.')
    const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ secret, response: token.data }),
    })
      .then(async (res) =>
        res.ok
          ? ((await res.json()) as { success?: boolean; action?: string; hostname?: string })
          : null,
      )
      .catch(() => null)
    if (!result) fail(503, 'Sign-in verification is unavailable. Try again shortly.')
    if (result.success !== true || result.action !== 'login' || result.hostname !== hostname)
      fail(403, 'Security check failed. Try again.')
  }
  // Only verified requests can consume another member's account allowance.
  const ip = c.req.header('CF-Connecting-IP') ?? 'local'
  const pair = ip + ':' + input.username,
    account = 'account:' + input.username
  await checkAttempts(c, [
    [ip, 100],
    [pair, 10],
    [account, 25],
  ])
  const [u] = await drizzle(db).select().from(users).where(eq(users.username, input.username))
  if (!verify(input.password, u?.password ?? '00000000000000000000000000000000:') || !u?.active) {
    await log(db, u?.id ?? null, 'Sign-in failed', 'auth', u?.id ?? 'unknown').run()
    fail(401, 'Invalid username or password')
  }
  const registration = phone ? await enrollment(c, u.id, phone) : null
  if (registration && 'review' in registration) return c.json(registration)
  const token = randomBytes(32).toString('hex'),
    duration = (androidKey ? phoneSessionDays * 24 : (await configuration(db)).sessionHours) * 3600,
    expires = Math.min(Date.now() + duration * 1000, registration?.until ?? Infinity)
  await db.batch([
    ...(registration?.writes ?? []),
    db
      .prepare(
        `INSERT INTO sessions(hash,user,expires,androidKey,phone,pagerOnly)
    VALUES(?,(SELECT id FROM users WHERE id=? AND password=? AND version=? AND active=1),?,?,?,?)`,
      )
      .bind(
        digest(androidKey ? 'android:' + token : token),
        u.id,
        u.password,
        u.version,
        expires,
        androidKey,
        registration?.id ?? null,
        registration?.until ? 1 : 0,
      ),
    log(db, u.id, androidKey ? 'Connected Android pager' : 'Signed in', 'auth', u.id),
    db.prepare('DELETE FROM login_windows WHERE key IN (?,?)').bind(digest(pair), digest(account)),
  ])
  if (androidKey) return c.json({ token, expires, pagerOnly: !!registration?.until })
  setCookie(c, cookie(c), token, {
    httpOnly: true,
    secure: secure(c),
    sameSite: 'Strict',
    maxAge: duration,
    path: '/',
  })
  return c.json({ ok: true })
}
export const authenticate = createMiddleware<Bind>(async (c, next) => {
  const header = c.req.header('Authorization')
  const token =
    header === undefined ? getCookie(c, cookie(c)) : /^Bearer ([0-9a-f]{64})$/.exec(header)?.[1]
  if (!token || !/^[0-9a-f]{64}$/.test(token)) fail(401, 'Sign in required')
  const hash = digest(header ? 'android:' + token : token)
  await loadSession(c, hash, !!header)
  await next()
})
export async function loadSession(c: Ctx, hash: string, android: boolean) {
  const [row] = await drizzle(c.env.DB)
    .select({
      id: users.id,
      name: users.name,
      username: users.username,
      role: users.role,
      version: users.version,
      position: users.position,
      superior: users.superior,
      active: users.active,
      team: users.team,
      contact: users.contact,
      androidKey: sessions.androidKey,
      phone: sessions.phone,
      pagerOnly: sessions.pagerOnly,
      command: phones.command,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.user))
    .leftJoin(phones, eq(phones.id, sessions.phone))
    .where(and(eq(sessions.hash, hash), gt(sessions.expires, Date.now()), eq(users.active, true)))
  if (!row) fail(401, 'Session expired')
  if (c.req.path !== '/api/logout') {
    const delta = c.req.method === 'GET' ? 1 : 5
    if (!(await c.env.MEMBER_LIMIT.limit({ key: row.id, delta })).success) throttled(c, 60)
  }
  const { androidKey, phone, pagerOnly, command, ...me } = row
  if (!!androidKey !== android) fail(401, 'Wrong session type')
  if (androidKey) c.set('androidKey', androidKey)
  if (phone) c.set('phone', phone)
  if (command) c.set('phoneCommand', command)
  if (pagerOnly) {
    c.set('pagerOnly', true)
    const route = `${c.req.method} ${c.req.path}`
    if (
      ![
        'GET /api/android/pager',
        'GET /api/android/update',
        'PUT /api/android/push',
        'DELETE /api/android/push',
        'POST /api/logout',
      ].includes(route) &&
      !/^(GET|PUT) \/api\/(alerts|drills)\/[0-9a-f-]{36}$/.test(route)
    )
      fail(403, 'Pager-only access')
  }
  c.set('me', me as User)
  c.set('hash', hash)
  c.set('config', await configuration(c.env.DB))
}
export async function logout(c: Ctx) {
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(c.var.hash),
    log(c.env.DB, c.var.me.id, 'Signed out', 'auth', c.var.me.id),
  ])
  deleteCookie(c, cookie(c), { path: '/', secure: secure(c) })
  return c.json({ ok: true })
}
export async function editProfile(c: Ctx) {
  const { name, contact, version } = schemas.users
    .pick({ name: true, contact: true })
    .extend({ version: z.int().positive() })
    .strict()
    .parse(await body(c))
  const { me } = c.var
  if (me.version !== version) fail(409, 'Profile changed. Refresh and try again.')
  const db = c.env.DB
  await db.batch([
    db
      .prepare(
        'UPDATE users SET name=?,contact=?,version=CASE WHEN version=? THEN version+1 END WHERE id=?',
      )
      .bind(name, contact, version, me.id),
    log(
      db,
      me.id,
      'Updated profile',
      'users',
      me.id,
      { name: me.name, contact: me.contact },
      { name, contact },
    ),
  ])
  return c.json({ ok: true })
}

export async function devices(c: Ctx) {
  const db = c.env.DB
  const { me, hash } = c.var
  if (c.req.method === 'DELETE') {
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE user=? AND hash<>?').bind(me.id, hash),
      log(db, me.id, 'Signed out other devices', 'auth', me.id),
    ])
    return c.json({ ok: true })
  }
  const rows = await db
    .prepare(
      `SELECT androidKey IS NOT NULL AS android,hash=? AS current,expires FROM sessions
      WHERE user=? AND expires>? ORDER BY current DESC,expires DESC`,
    )
    .bind(hash, me.id, Date.now())
    .all()
  return c.json(rows.results)
}

export async function changePassword(c: Ctx) {
  if (new URL(c.req.url).hostname === demoHostname)
    fail(403, 'The shared demo password cannot be changed.')
  const input = z
    .object({ user: z.uuid(), password, current: z.string().max(128).optional() })
    .parse(await body(c))
  const self = input.user === c.var.me.id,
    db = c.env.DB
  if (!self) admin(c)
  await checkAttempts(c, [[self ? `password:${input.user}` : `reset:${c.var.me.id}`, self ? 5 : 20]])
  const row = await db
    .prepare('SELECT password,version FROM users WHERE id=?')
    .bind(input.user)
    .first<{ password: string; version: number }>()
  if (!row) fail(404, 'Member not found')
  if (self && !verify(input.current ?? '', row.password)) fail(403, 'Current password is incorrect')
  await db.batch([
    db
      .prepare('UPDATE users SET password=?,version=CASE WHEN version=? THEN version+1 END WHERE id=?')
      .bind(hashPassword(input.password), row.version, input.user),
    db.prepare('DELETE FROM sessions WHERE user=?').bind(input.user),
    log(db, c.var.me.id, self ? 'Changed password' : 'Reset password', 'auth', input.user),
  ])
  if (self) deleteCookie(c, cookie(c), { path: '/', secure: secure(c) })
  return c.json({ ok: true })
}
