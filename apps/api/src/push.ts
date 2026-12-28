import { buildPushPayload } from '@block65/webcrypto-web-push'
import { Buffer } from 'node:buffer'
import { z } from 'zod'
import { admin, body, fail, log, type Ctx } from './core'

const publicKey = z.string().regex(/^B[A-Za-z0-9_-]{86}$/)
const config = z.object({ publicKey, privateKey: z.string().regex(/^[\w-]{43}$/) })
export async function pushKeys(env: Env, storage: DurableObjectStorage) {
  const value = (env as Env & { VAPID_KEYS?: string }).VAPID_KEYS
  if (!value) return storage.get<z.infer<typeof config>>('vapid')
  try {
    return config.parse(JSON.parse(value))
  } catch {
    throw new Error('Invalid VAPID configuration')
  }
}

export async function createKeys(storage: DurableObjectStorage) {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair
  const raw = (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey
  const keys = config.parse({ publicKey: Buffer.from(raw).toString('base64url'), privateKey: jwk.d })
  return storage.transaction(async (tx) => {
    if (await tx.get('vapid')) return false
    await tx.put('vapid', keys)
    return true
  })
}

export async function generatePushKeys(c: Ctx) {
  admin(c)
  const created = await c.env.ROOM.getByName('operations').generateVapid(c.var.me.id)
  if (!created) fail(409, 'VAPID keys are already configured.')
  return c.json({ ok: true }, 201)
}
const subscription = z.object({
  endpoint: z
    .string()
    .max(2048)
    .url()
    .refine((value) => {
      if (!URL.canParse(value)) return false
      const url = new URL(value)
      return (
        url.protocol === 'https:' &&
        !url.port &&
        !url.username &&
        !url.password &&
        !url.hash &&
        (url.hostname === 'fcm.googleapis.com' ||
          url.hostname === 'updates.push.services.mozilla.com' ||
          url.hostname === 'web.push.apple.com' ||
          url.hostname.endsWith('.push.apple.com') ||
          url.hostname.endsWith('.notify.windows.com'))
      )
    }, 'Unsupported push provider'),
  keys: z.object({ p256dh: publicKey, auth: z.string().regex(/^[\w-]{22}$/) }),
})

export async function pushSettings(c: Ctx) {
  const db = c.env.DB
  const key = c.req.method === 'DELETE' ? null : await c.env.ROOM.getByName('operations').pushPublicKey()
  if (c.req.method === 'GET') {
    const enabled = !!(await db
      .prepare('SELECT 1 FROM push_subscriptions WHERE session=?')
      .bind(c.var.hash)
      .first())
    return c.json({ enabled, publicKey: key })
  }
  const remove = db.prepare('DELETE FROM push_subscriptions WHERE session=?').bind(c.var.hash)
  if (c.req.method === 'DELETE') {
    await remove.run()
    return c.json({ ok: true })
  }
  if (!key || !c.var.config.notifications)
    fail(409, 'Push notifications are not enabled for this workspace.')
  const input = await body(c)
  if (input.member !== c.var.me.id) fail(409, 'Sign in again before enabling notifications.')
  const { endpoint, keys: client } = subscription.parse(input)
  const [, saved] = await db.batch([
    remove,
    db
      .prepare(
        `INSERT INTO push_subscriptions(endpoint,session,p256dh,auth)
    VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET session=excluded.session,pending=NULL,retryAt=0
    WHERE p256dh=excluded.p256dh AND auth=excluded.auth`,
      )
      .bind(endpoint, c.var.hash, client.p256dh, client.auth),
  ])
  if (!saved.meta.changes) fail(409, 'Subscription changed. Reset browser permissions and try again.')
  return c.json({ ok: true })
}

type Delivery = {
  endpoint: string
  p256dh: string
  auth: string
  pending: string
  delivery?: number
  kind?: 'alerts' | 'renewals'
  entity?: string
  text?: string
}
export async function deliverPush(env: Env, storage: DurableObjectStorage) {
  const vapid = await pushKeys(env, storage)
  if (!vapid) return
  await sendPending(env.DB, vapid)
}
export async function sendPending(db: D1Database, vapid: z.infer<typeof config>) {
  const credentials = { ...vapid, subject: 'https://office.codifiedtech.id' }
  const now = Date.now()
  // Claim pending devices atomically; a newer notification supersedes an in-flight delivery.
  const { results } = await db
    .prepare(
      `UPDATE push_subscriptions SET retryAt=?1
    WHERE pending IS NOT NULL AND retryAt<=?2 AND session IN
      (SELECT s.hash FROM sessions s JOIN users u ON u.id=s.user WHERE s.expires>?2 AND u.active=1)
    AND EXISTS (SELECT 1 FROM notifications WHERE id=push_subscriptions.pending AND seen=0)
    RETURNING endpoint,p256dh,auth,pending`,
    )
    .bind(now + 60000, now)
    .all<Delivery>()
  const claimed = await db
    .prepare(
      `UPDATE push_deliveries SET retryAt=?1 WHERE id IN (
    SELECT d.id FROM push_deliveries d JOIN notifications n ON n.id=d.notification
    JOIN push_subscriptions p ON p.endpoint=d.endpoint JOIN sessions s ON s.hash=p.session
    JOIN users u ON u.id=s.user
    WHERE d.retryAt<=?2 AND s.expires>?2 AND s.user=n.user AND u.active=1
    AND coalesce((SELECT value FROM app_settings WHERE key='notifications'),'true')='true'
    AND ((n.kind='renewals' AND EXISTS(SELECT 1 FROM renewals WHERE id=n.entity AND deleted=0)
      AND coalesce((SELECT value FROM app_settings WHERE key='renewalPush'),'true')='true')
      OR (n.kind='alerts' AND EXISTS(SELECT 1 FROM alerts a JOIN projects p ON p.id=a.project
        JOIN alert_sources src ON src.id=a.integration AND coalesce(src.muteUntil,'')<=strftime('%Y-%m-%dT%H:%M:%fZ','now')
        LEFT JOIN alert_policies g ON g.project=p.id WHERE a.id=n.entity AND p.archived=0
        AND (p.owner=u.id OR EXISTS(SELECT 1 FROM project_members WHERE project=p.id AND user=u.id))
        AND coalesce(g.policy->>'muteUntil','')<=strftime('%Y-%m-%dT%H:%M:%fZ','now'))))
    ORDER BY d.retryAt,d.id LIMIT 24) RETURNING id`,
    )
    .bind(now + 120000, now)
    .all<{ id: number }>()
  if (claimed.results.length) {
    const devices = await db
      .prepare(
        `SELECT d.id delivery,n.id pending,n.kind,n.entity,n.text,p.endpoint,p.p256dh,p.auth
      FROM push_deliveries d JOIN notifications n ON n.id=d.notification
      JOIN push_subscriptions p ON p.endpoint=d.endpoint JOIN sessions s ON s.hash=p.session AND s.user=n.user
      WHERE d.id IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(claimed.results.map((d) => d.id)))
      .all<Delivery>()
    results.push(...devices.results)
  }
  let writes: D1PreparedStatement[] = []
  async function send(device: Delivery) {
    let status = 0
    try {
      const payload = await buildPushPayload(
        device.entity
          ? {
              data: {
                [device.kind === 'alerts' ? 'alert' : 'renewal']: device.entity,
                id: device.pending,
                text: device.text!,
              },
              options: { ttl: 300, topic: device.pending.replaceAll('-', '') },
            }
          : { data: 'inbox', options: { ttl: 300, topic: 'ops-inbox' } },
        { endpoint: device.endpoint, expirationTime: null, keys: device },
        credentials,
      )
      const res = await fetch(device.endpoint, {
        ...payload,
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      })
      status = res.status
      await res.body?.cancel().catch(() => {})
      if (device.delivery) {
        if (res.status === 404 || res.status === 410)
          writes.push(
            db
              .prepare(
                'DELETE FROM push_subscriptions WHERE endpoint=? AND EXISTS(SELECT 1 FROM push_deliveries WHERE id=?)',
              )
              .bind(device.endpoint, device.delivery),
          )
        else if (res.ok)
          writes.push(db.prepare('DELETE FROM push_deliveries WHERE id=?').bind(device.delivery))
        return
      }
      if (res.status === 404 || res.status === 410)
        writes.push(
          db
            .prepare('DELETE FROM push_subscriptions WHERE endpoint=? AND pending=?')
            .bind(device.endpoint, device.pending),
        )
      else if (res.ok)
        writes.push(
          db
            .prepare('UPDATE push_subscriptions SET pending=NULL WHERE endpoint=? AND pending=?')
            .bind(device.endpoint, device.pending),
        )
      else console.warn({ event: 'push_rejected', status: res.status })
    } catch {
      console.warn({ event: 'push_delivery_failed' })
    } finally {
      if (device.entity)
        writes.push(
          log(
            db,
            null,
            status >= 200 && status < 300 ? 'Notification delivered' : 'Notification failed',
            device.kind!,
            device.entity,
            undefined,
            { channel: 'Web Push', notification: device.pending, status },
            device.kind === 'alerts',
          ),
        )
    }
  }
  for (let i = 0; i < results.length; i += 6) {
    await Promise.all(results.slice(i, i + 6).map(send))
    if (writes.length) await db.batch(writes)
    writes = []
  }
}
