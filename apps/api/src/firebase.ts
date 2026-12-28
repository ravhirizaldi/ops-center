import { Buffer } from 'node:buffer'
import { sign } from 'node:crypto'
import { z } from 'zod'
import { body, fail, throttled, type Ctx } from './core'

const project = 'ops-center-codifiedtech'
const oauth = 'https://oauth2.googleapis.com/token'
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
async function accessToken(env: Env) {
  const key = env.FCM_PRIVATE_KEY
  if (!key) throw new Error('FCM unavailable')
  const iat = Math.floor(Date.now() / 1000)
  const assertion =
    encode({ alg: 'RS256', typ: 'JWT' }) +
    '.' +
    encode({
      iss: `ops-pager@${project}.iam.gserviceaccount.com`,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: oauth,
      iat,
      exp: iat + 900,
    })
  const signature = sign('RSA-SHA256', Buffer.from(assertion), key).toString('base64url')
  const result = await fetch(oauth, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: assertion + '.' + signature,
    }),
  })
  if (!result.ok) throw new Error('FCM authorization failed')
  return z.object({ access_token: z.string().min(1) }).parse(await result.json()).access_token
}
async function wake(bearer: string, token: string, urgent: boolean, test = false) {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        data: { wake: test ? 'test' : 'page' },
        android: {
          priority: urgent ? 'HIGH' : 'NORMAL',
          ttl: test ? '30s' : '120s',
          collapse_key: test ? 'sample' : urgent ? 'pager' : 'work',
          restricted_package_name: 'id.codifiedtech.opscenter',
        },
      },
    }),
  })
  if (res.status === 404) {
    const data = await res.json<{ error?: { details?: { errorCode?: string }[] } }>()
    if (data.error?.details?.some((d) => d.errorCode === 'UNREGISTERED')) return 'expired'
  } else await res.body?.cancel()
  return res.ok ? 'sent' : 'retry'
}
export async function androidPush(c: Ctx) {
  if (!c.var.androidKey) fail(403, 'Android session required')
  const db = c.env.DB,
    session = c.var.hash
  if (c.req.method === 'DELETE') {
    await db.prepare('DELETE FROM android_push WHERE session=?').bind(session).run()
  } else if (c.req.method === 'PUT') {
    const { token } = z.object({ token: z.string().regex(/^[\w:.-]{20,4096}$/) }).parse(await body(c))
    await db
      .prepare('INSERT OR REPLACE INTO android_push(session,token) VALUES(?,?)')
      .bind(session, token)
      .run()
  } else {
    if (!c.var.config.notifications) fail(403, 'Notifications disabled')
    if (!(await c.env.ACTION_LIMIT.limit({ key: `test:${c.var.me.id}`, delta: 10 })).success)
      throttled(c, 60)
    const token = await db
      .prepare('SELECT token FROM android_push WHERE session=?')
      .bind(session)
      .first<string>('token')
    if (!token) fail(409, 'Restart the pager to register this phone.')
    const result = await accessToken(c.env)
      .then((b) => wake(b, token, true, true))
      .catch(() => 'retry')
    if (result !== 'sent') fail(503, 'Firebase test failed. Restart the pager and try again.')
  }
  return c.json({ ok: true })
}

export async function sendFirebase(env: Env) {
  if (!env.FCM_PRIVATE_KEY) return
  const now = Date.now()
  const { results } = await env.DB.prepare(
    `UPDATE android_push SET retryAt=?1 WHERE session IN (
    SELECT d.session FROM android_push d JOIN sessions s ON s.hash=d.session
    JOIN users u ON u.id=s.user AND u.active=1 LEFT JOIN notifications n ON n.id=d.pending AND n.user=s.user
    LEFT JOIN pager_drills r ON r.id=d.pending AND r.engineer=s.user
    WHERE d.retryAt<=?2 AND s.expires>?2 AND s.androidKey IS NOT NULL
      AND (n.createdAt>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-5 minutes')
        OR (r.deadline>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND r.cancelledAt IS NULL AND r.acknowledgedAt IS NULL))
      AND coalesce((SELECT value FROM app_settings WHERE key='notifications'),'true')='true'
    ORDER BY d.retryAt LIMIT 32
  ) RETURNING token,pending,coalesce((SELECT kind FROM notifications WHERE id=android_push.pending),'drill') kind`,
  )
    .bind(now + 45000, now)
    .all<{ token: string; pending: string; kind: string }>()
  if (!results.length) return
  const bearer = await accessToken(env)
  for (let i = 0; i < results.length; i += 5) {
    await Promise.all(
      results.slice(i, i + 5).map(async (row) => {
        const result = await wake(
          bearer,
          row.token,
          row.kind === 'alerts' || row.kind === 'drill',
        ).catch(() => 'retry')
        if (result === 'retry') return
        const statement =
          result === 'expired'
            ? 'DELETE FROM android_push WHERE token=? AND pending=?'
            : 'UPDATE android_push SET pending=NULL WHERE token=? AND pending=?'
        await env.DB.prepare(statement).bind(row.token, row.pending).run()
      }),
    )
  }
}
