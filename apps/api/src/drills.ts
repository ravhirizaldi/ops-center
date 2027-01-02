import { drillState, type PagerDrill } from '@ops/shared'
import { z } from 'zod'
import { admin, body, fail, log, throttled, uuid, type Ctx } from './core'

const registered = `SELECT DISTINCT s.user FROM android_push d JOIN sessions s ON d.session=s.hash
  JOIN users u ON u.id=s.user AND u.active=1 WHERE s.androidKey IS NOT NULL AND s.expires>?`
const pending = `engineer=? AND deadline>? AND cancelledAt IS NULL AND acknowledgedAt IS NULL`

export async function drills(c: Ctx) {
  admin(c)
  const db = c.env.DB,
    now = Date.now()
  if (c.req.method === 'GET') {
    const [devices, history] = await Promise.all([
      db.prepare(registered).bind(now).all<{ user: string }>(),
      db.prepare('SELECT * FROM pager_drills ORDER BY rowid DESC LIMIT 50').all<PagerDrill>(),
    ])
    return c.json({ registered: devices.results.map((r) => r.user), history: history.results })
  }
  if (!c.var.config.notifications) fail(403, 'Workspace notifications are disabled.')
  const { engineer } = z
    .object({ engineer: z.uuid() })
    .strict()
    .parse(await body(c))
  if (!(await c.env.ACTION_LIMIT.limit({ key: `drill:${c.var.me.id}`, delta: 5 })).success)
    throttled(c, 60)
  const id = uuid(),
    sender = c.var.me.id,
    deadline = new Date(now + 300000).toISOString()
  // One open rehearsal per engineer, including concurrent requests from different administrators.
  const [insert] = await db.batch([
    db
      .prepare(
        `INSERT INTO pager_drills(id,engineer,sender,deadline)
      SELECT ?,?,?,? WHERE ? IN (${registered}) AND NOT EXISTS(SELECT 1 FROM pager_drills WHERE ${pending})`,
      )
      .bind(id, engineer, sender, deadline, engineer, now, engineer, new Date(now).toISOString()),
    db
      .prepare(
        `UPDATE android_push SET pending=?, retryAt=0
      WHERE session IN (SELECT hash FROM sessions WHERE user=? AND expires>?)
      AND EXISTS(SELECT 1 FROM pager_drills WHERE id=?)
      AND NOT EXISTS(SELECT 1 FROM notifications WHERE id=android_push.pending AND kind='alerts')`,
      )
      .bind(id, engineer, now, id),
    db
      .prepare(
        `INSERT INTO activity_logs(id,actor,action,kind,entity,private)
      SELECT ?,sender,'Sent standby drill','drills',id,1 FROM pager_drills WHERE id=?`,
      )
      .bind(uuid(), id),
  ])
  if (!insert.meta.changes) fail(409, 'Choose an engineer with a registered phone and no active drill.')
  return c.json({ id }, 201)
}

export async function drill(c: Ctx) {
  const db = c.env.DB,
    actor = c.var.me.id,
    id = z.uuid().parse(c.req.param('id'))
  const row = await db.prepare('SELECT * FROM pager_drills WHERE id=?').bind(id).first<PagerDrill>()
  if (!row) fail(404, 'Drill not found')
  const now = new Date().toISOString()
  const state = drillState(row, now)
  if (c.req.method === 'GET') {
    if (row.engineer !== actor || !c.var.androidKey) fail(403, 'Assigned phone required')
    return c.json({
      alert: {
        id,
        version: row.version,
        severity: 'P1',
        title: 'No live incident. Confirm that you received this page.',
        deadline: row.deadline,
        responder: row.acknowledgedAt ? actor : null,
        recoveredAt:
          state === 'Waiting' ? null : (row.cancelledAt ?? row.acknowledgedAt ?? row.deadline),
      },
      canClaim: state === 'Waiting',
      result: `Drill ${state.toLowerCase()}`,
    })
  }
  const { action, version } = z
    .object({ action: z.enum(['acknowledge', 'cancel']), version: z.int().positive() })
    .parse(await body(c))
  const ack = action === 'acknowledge'
  if (c.var.pagerOnly && !ack) fail(403, 'Pager-only access')
  if (ack) {
    if (row.engineer !== actor || !c.var.androidKey) fail(403, 'Assigned phone required')
  } else admin(c)
  if (state !== 'Waiting' || row.version !== version)
    fail(409, 'Drill ended. Refresh to see the result.')
  await db.batch([
    db
      .prepare(
        `UPDATE pager_drills SET acknowledgedAt=?,cancelledAt=?,
      version=CASE WHEN version=? AND ${pending} THEN version+1 END WHERE id=?`,
      )
      .bind(ack ? now : null, ack ? null : now, version, row.engineer, now, id),
    db.prepare('UPDATE android_push SET pending=NULL WHERE pending=?').bind(id),
    log(
      db,
      actor,
      ack ? 'Acknowledged standby drill' : 'Cancelled standby drill',
      'drills',
      id,
      undefined,
      undefined,
      true,
    ),
  ])
  return c.json({ ok: true })
}
