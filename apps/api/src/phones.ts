import { demoHostname, phoneHealth, type PhoneRecord } from '@ops/shared'
import { Buffer } from 'node:buffer'
import { z } from 'zod'
import type { verifyPhone } from './android'
import { admin, body, fail, log, uuid, type Ctx } from './core'

export async function enrollment(c: Ctx, user: string, phone: Awaited<ReturnType<typeof verifyPhone>>) {
  const db = c.env.DB,
    now = Date.now()
  const row = await db
    .prepare('SELECT id,state,issues,until,version FROM phones WHERE user=? AND identity=?')
    .bind(user, phone.identity)
    .first<Pick<PhoneRecord, 'id' | 'state' | 'issues' | 'until' | 'version'>>()
  if (!row && phone.identity !== phone.key) fail(403, 'Unknown device enrollment')
  if (row?.state === 'Revoked') fail(403, 'Device access revoked by an administrator.')
  const id = row?.id ?? uuid(),
    issues = phone.issues.join(' · ')
  const approved =
    !!issues && row?.state === 'Approved' && row.issues === issues && (row.until ?? 0) > now
  const pending = !!issues && !approved
  if (pending && row?.state === 'Pending' && row.issues === issues) return { review: 'Pending', issues }
  if (pending && !phone.reason)
    return { review: row?.state === 'Rejected' ? 'Rejected' : 'Required', issues }
  if (pending && phone.reason.length < 8) fail(400, 'Describe why this device needs pager access.')
  const state = pending ? 'Pending' : approved ? 'Approved' : 'Trusted'
  const until = approved ? row!.until : null
  const writes = [
    db
      .prepare(
        `INSERT INTO phones(id,user,identity,model,platform,patch,build,issues,reason,state,until)
      VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      model=excluded.model,platform=excluded.platform,patch=excluded.patch,build=excluded.build,
      issues=excluded.issues,reason=CASE WHEN excluded.state='Approved' THEN phones.reason ELSE excluded.reason END,
      state=excluded.state,until=excluded.until,health=NULL,lastSeen=NULL,command=NULL,
      version=CASE WHEN phones.version=? AND phones.user=excluded.user AND phones.identity=excluded.identity THEN phones.version+1 END`,
      )
      .bind(
        id,
        user,
        phone.identity,
        phone.model,
        phone.platform,
        phone.patch,
        phone.build,
        issues,
        pending ? phone.reason : '',
        state,
        until,
        row?.version ?? 0,
      ),
    db.prepare('DELETE FROM sessions WHERE phone=? AND user=?').bind(id, user),
    log(
      db,
      user,
      pending
        ? 'Requested pager exception'
        : approved
          ? 'Signed in with pager exception'
          : 'Verified Android device',
      'phones',
      id,
      undefined,
      { issues },
      true,
    ),
  ]
  if (pending) {
    await db.batch(writes)
    return { review: 'Pending', issues }
  }
  return { id, until, writes }
}

export async function phoneDirectory(c: Ctx) {
  admin(c)
  if (c.var.androidKey) fail(403, 'Use the web console.')
  const db = c.env.DB,
    now = Date.now()
  if (c.req.method === 'GET') {
    const [phones, history] = await db.batch<Record<string, unknown>>([
      db
        .prepare(
          `SELECT p.id,p.user,p.version,u.name,p.model,p.platform,p.patch,p.build,p.issues,p.reason,p.state,p.until,p.createdAt,
        p.lastSeen,p.health,json_extract(p.command,'$.action') command,
        (SELECT max(expires) FROM sessions WHERE phone=p.id AND expires>? AND u.active=1) expires,
        EXISTS(SELECT 1 FROM standby_assignments WHERE member=p.user AND archived=0 AND start<=?2 AND end>?2) standby
        FROM phones p JOIN users u ON u.id=p.user ORDER BY p.state='Pending' DESC,p.lastSeen DESC,u.name`,
        )
        .bind(now, new Date(now).toISOString()),
      db.prepare(`SELECT l.createdAt,l.action,l.entity,u.name actor FROM activity_logs l LEFT JOIN users u ON u.id=l.actor
        WHERE l.kind='phones' ORDER BY l.rowid DESC LIMIT 200`),
    ])
    return c.json({
      phones: phones.results.map((p) => ({
        ...p,
        health: p.health ? JSON.parse(String(p.health)) : null,
      })),
      history: history.results,
    })
  }
  if (new URL(c.req.url).hostname === demoHostname) fail(403, 'Read-only demo')
  const id = z
    .string()
    .regex(/^(?:[a-f0-9]{32}|[a-f0-9-]{36})$/)
    .parse(c.req.param('id'))
  const { version, action, days } = z
    .object({
      version: z.int().positive(),
      action: z.enum(['Approve', 'Reject', 'Revoke', 'Restore', 'Sign out', 'Recheck', 'Check update']),
      days: z.union([z.literal(1), z.literal(7), z.literal(30)]).default(1),
    })
    .strict()
    .parse(await body(c))
  const row = await db
    .prepare('SELECT user,version,state,until,command FROM phones WHERE id=?')
    .bind(id)
    .first<PhoneRecord>()
  if (!row) fail(404, 'Device not found')
  if (row.version !== version) fail(409, 'Device changed. Refresh first.')
  if (row.user === c.var.me.id && (action === 'Approve' || action === 'Restore'))
    fail(403, 'Another administrator must review your device.')
  const command = action === 'Recheck' || action === 'Check update'
  const decision = action === 'Approve' || action === 'Reject'
  if (
    (decision && row.state !== 'Pending') ||
    (action === 'Restore' && row.state !== 'Revoked') ||
    (row.state === 'Revoked' && action !== 'Restore')
  )
    fail(409, 'Invalid device state')
  if (command || action === 'Sign out') {
    const live = await db
      .prepare('SELECT 1 FROM sessions WHERE phone=? AND user=? AND expires>?')
      .bind(id, row.user, now)
      .first()
    if (!live || (command && row.command)) fail(409, 'Device signed out or a request is already queued.')
  }
  const state =
    action === 'Approve'
      ? 'Approved'
      : action === 'Reject'
        ? 'Rejected'
        : action === 'Revoke'
          ? 'Revoked'
          : action === 'Restore'
            ? 'Rejected'
            : row.state
  const until = action === 'Approve' ? now + days * 86400000 : state === 'Approved' ? row.until : null
  await db.batch([
    db
      .prepare(
        `UPDATE phones SET state=?,until=?,command=?,version=CASE WHEN version=? AND user=? THEN version+1 END WHERE id=?`,
      )
      .bind(
        state,
        until,
        command ? JSON.stringify({ id: uuid(), action }) : null,
        version,
        row.user,
        id,
      ),
    ...(!command
      ? [db.prepare('DELETE FROM sessions WHERE phone=? AND user=?').bind(id, row.user)]
      : []),
    log(
      db,
      c.var.me.id,
      `${action} device${action === 'Approve' ? ` · ${days}d pager only` : ''}`,
      'phones',
      id,
      undefined,
      { state, until },
      true,
    ),
  ])
  return c.json({ ok: true })
}

export function recordHealth(c: Ctx) {
  const raw = c.req.header('X-Ops-Health')
  if (!c.var.phone) return
  let snapshot = null
  if (raw && raw.length < 2048) {
    try {
      snapshot = phoneHealth.parse(JSON.parse(Buffer.from(raw, 'base64').toString()))
    } catch {
      /* Invalid telemetry must not delay a page. */
    }
  }
  const now = Date.now()
  c.executionCtx.waitUntil(
    c.env.DB.prepare(
      `UPDATE phones SET lastSeen=?,health=coalesce(?,health),build=coalesce(?,build),
    model=CASE WHEN model='Android · legacy enrollment' THEN coalesce(?,model) ELSE model END,
    platform=CASE WHEN platform='' THEN coalesce(?,platform) ELSE platform END,
    command=CASE WHEN json_extract(command,'$.id')=? THEN NULL ELSE command END
    WHERE id=? AND (lastSeen IS NULL OR lastSeen<?) AND EXISTS(SELECT 1 FROM sessions WHERE hash=? AND phone=phones.id)`,
    )
      .bind(
        now,
        snapshot ? JSON.stringify(snapshot) : null,
        snapshot?.build ?? null,
        snapshot?.model ?? null,
        snapshot?.platform ?? null,
        snapshot?.completed ?? null,
        c.var.phone,
        now - (snapshot ? 0 : 45000),
        c.var.hash,
      )
      .run(),
  )
}
