import { configuration, uuid } from './core'
import { reminders } from './reports'
import type { Settings } from '@ops/shared'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
dayjs.extend(utc)
dayjs.extend(timezone)
const notificationId = `lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))`
export async function eventTick(env: Env, now: number) {
  const instant = new Date(now).toISOString()
  // Evaluate both statements in one transaction so a manual cancellation always wins.
  const due = `archived=0 AND ((status IN ('Scheduled','Confirmed') AND start<=?1)
    OR (status='In Progress' AND end<=?1))`
  const next = `CASE WHEN end<=?1 THEN 'Completed' ELSE 'In Progress' END`
  const [, updated] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO activity_logs(id,actor,action,kind,entity,before,after,private)
      SELECT ${notificationId},NULL,'Automatic status change','schedules',id,
        json_object('status',status,'version',version),json_object('status',${next},'version',version+1),0
      FROM schedules WHERE ${due}`,
    ).bind(instant),
    env.DB.prepare(`UPDATE schedules SET status=${next},version=version+1 WHERE ${due}`).bind(instant),
  ])
  if (updated.meta.changes) await env.ROOM.getByName('operations').broadcast(uuid())
}
export async function checkRenewals(db: D1Database, config: Settings, now: number) {
  const local = dayjs(now).tz(config.timezone),
    date = local.format('YYYY-MM-DD')
  if (
    local.format('HH:mm') < config.renewalCheck ||
    (await db.prepare('SELECT 1 FROM renewal_checks WHERE day=?').bind(date).first())
  )
    return false
  const intervals = config.notifications && config.renewalReminders ? config.renewalIntervals : []
  let changed = false
  for (;;) {
    const batch = uuid()
    // Only rows won by this invocation can fan out, even if two schedulers race.
    const [inserted] = await db.batch([
      db
        .prepare(
          `WITH due AS (
        SELECT id,end,CAST(julianday(end)-julianday(?1) AS INTEGER) days
        FROM renewals WHERE deleted=0 AND status NOT IN ('Cancelled','Archived') AND end<=date(?1,?2)
      ), candidates AS (
        SELECT id,end,CASE WHEN days<0 THEN 'expired' ELSE 'due:'||days END event FROM due
        WHERE days<0 OR days IN (SELECT value FROM json_each(?3))
      )
      INSERT OR IGNORE INTO renewal_events(id,renewal,expiry,event)
      SELECT ?4||c.id,c.id,c.end,c.event FROM candidates c WHERE NOT EXISTS
        (SELECT 1 FROM renewal_events e WHERE e.renewal=c.id AND e.expiry=c.end AND e.event=c.event)
      ORDER BY c.end,c.id LIMIT 25`,
        )
        .bind(date, `+${Math.max(0, ...intervals)} days`, JSON.stringify(intervals), batch),
      db
        .prepare(
          `INSERT INTO activity_logs(id,actor,action,kind,entity,after,private)
        SELECT ${notificationId},NULL,CASE WHEN event='expired' THEN 'Expiration detected' ELSE 'Reminder generated' END,
        'renewals',renewal,json_object('expiry',expiry,'event',event,'day',?2),0
        FROM renewal_events WHERE substr(id,1,36)=?1`,
        )
        .bind(batch, date),
      db
        .prepare(
          `INSERT INTO notifications(id,user,kind,entity,text,dedup)
        SELECT ${notificationId},u.id,'renewals',r.id,
        CASE WHEN e.event='expired' THEN 'Renewal Expired: ' ELSE 'Renewal reminder: ' END ||
        r.name||coalesce(' for '||c.name,' (Internal)')||CASE WHEN e.event='expired' THEN ' expired on ' ELSE ' expires on ' END||
        e.expiry||' ('||CAST(abs(julianday(e.expiry)-julianday(?2)) AS INTEGER)||
        CASE WHEN abs(julianday(e.expiry)-julianday(?2))=1 THEN ' day' ELSE ' days' END||
        CASE WHEN e.event='expired' THEN ' overdue' ELSE ' remaining' END||'). Assigned PIC: '||p.name||'.',
        'renewal:'||r.id||':'||e.expiry||':'||e.event||':'||u.id
        FROM renewal_events e JOIN renewals r ON r.id=e.renewal LEFT JOIN clients c ON c.id=r.customer
        JOIN users p ON p.id=r.pic CROSS JOIN users u
        WHERE substr(e.id,1,36)=?1 AND u.active=1 AND (e.event!='expired' OR ?3=1)`,
        )
        .bind(batch, date, +(config.notifications && config.renewalExpiration)),
      db
        .prepare(
          `INSERT INTO activity_logs(id,actor,action,kind,entity,after,private)
        SELECT ${notificationId},NULL,'Notification delivered','renewals',renewal,
        json_object('channel','Inbox','event',event,'recipients',(SELECT count(*) FROM users WHERE active=1)),0
        FROM renewal_events WHERE substr(id,1,36)=?1 AND (event!='expired' OR ?2=1)`,
        )
        .bind(batch, +(config.notifications && config.renewalExpiration)),
    ])
    if (inserted.meta.changes) changed = true
    if (inserted.meta.changes < 25) break
  }
  await db.prepare('INSERT OR IGNORE INTO renewal_checks(day) VALUES(?)').bind(date).run()
  return changed
}

export async function renewalTick(env: Env, now: number) {
  try {
    const config = await configuration(env.DB)
    const room = env.ROOM.getByName('operations')
    if (await checkRenewals(env.DB, config, now)) await room.broadcast(uuid())
    if (
      config.notifications &&
      (await env.DB.prepare(
        `SELECT 1 FROM push_deliveries d JOIN notifications n ON n.id=d.notification
        WHERE d.retryAt<=? AND (n.kind='alerts' OR ?=1) LIMIT 1`,
      )
        .bind(Date.now(), +config.renewalPush)
        .first())
    )
      await room.sendPush()
  } catch (error) {
    console.error({
      event: 'renewal_tick_failed',
      error: error instanceof Error ? error.name : 'unknown',
    })
    throw error
  }
}
export async function runJobs(env: Env) {
  const db = env.DB,
    config = await configuration(db),
    now = Date.now()
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: config.timezone }).format(now)
  const writes = [
    db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM login_windows WHERE expires<=?').bind(now),
  ]
  if (config.notifications) {
    writes.push(
      await reminders(db, config, now),
      db
        .prepare(
          `INSERT OR IGNORE INTO notifications(id,user,kind,entity,text,dedup)
 SELECT ${notificationId},
 assignee,'tasks',id,(CASE WHEN end<?1 THEN 'Overdue: ' ELSE 'Due '||end||': ' END)||title,
 id||':'||assignee||':'||end||':'||max(-1,CAST(julianday(end)-julianday(?1) AS INTEGER))
 FROM tasks WHERE archived=0 AND status NOT IN ('Cancelled','Done') AND
 (end<?1 OR julianday(end)-julianday(?1) IN (SELECT value FROM json_each(?2)))`,
        )
        .bind(today, JSON.stringify(config.reminders)),
      db
        .prepare(
          `WITH recipients(project,user) AS (
        SELECT id,owner FROM projects UNION SELECT project,user FROM project_members
      ) INSERT OR IGNORE INTO notifications(id,user,kind,entity,text,dedup)
      SELECT ${notificationId},u.id,'projects',p.id,
        (CASE WHEN p.contractEnd<?1 THEN 'Contract expired ' ELSE 'Contract expires ' END)||p.contractEnd||': '||p.name,
        'contract:'||p.id||':'||u.id||':'||p.contractEnd||':'||(p.contractEnd<?1)
      FROM projects p JOIN recipients r ON r.project=p.id JOIN users u ON r.user=u.id
      WHERE u.active=1 AND p.archived=0 AND p.status!='Cancelled'
        AND (p.contractStart IS NULL OR p.contractStart<=?1) AND p.contractEnd<=date(?1,?2)`,
        )
        .bind(today, `+${config.contractExpiryDays} days`),
    )
  }
  const result = await db.batch(writes)
  if (result.slice(2).some((r) => r.meta.changes))
    await env.ROOM.getByName('operations').broadcast(uuid())
  if (config.notifications) await env.ROOM.getByName('operations').sendPush()
  await cleanFiles(env, now)
}
export async function cleanFiles(env: Env, now: number) {
  const db = env.DB
  const cursor = await env.CACHE.get('cleanup-position')
  const batch = await env.FILES.list({ limit: 200, cursor: cursor ?? undefined })
  // SSH recordings have their own retention and cleanup job.
  const keys = batch.objects
    .filter((o) => !o.key.startsWith('ssh-logs/') && o.uploaded.getTime() < now - 86400000)
    .map((o) => o.key)
  if (keys.length) {
    const source = (key: string) => key.replace(/^thumb\//, '')
    const { results } = await db
      .prepare(
        `WITH keys AS (SELECT value FROM json_each(?))
         SELECT coalesce(objectKey,id) id,deleted,createdAt FROM attachments
         WHERE objectKey IN keys OR (objectKey IS NULL AND id IN keys)
         UNION ALL SELECT v.objectKey,a.deleted,a.createdAt FROM document_versions v
         JOIN attachments a ON a.id=v.attachment WHERE v.objectKey IN keys`,
      )
      .bind(JSON.stringify(keys.map(source)))
      .all<{ id: string; deleted: number; createdAt: string }>()
    const keep = new Set(
      results
        .filter((r) => !r.deleted || Date.parse(r.createdAt) > now - 30 * 86400000)
        .map((r) => r.id),
    )
    const remove = keys.filter((key) => !keep.has(source(key)))
    if (remove.length) await env.FILES.delete(remove)
  }
  if (batch.truncated) await env.CACHE.put('cleanup-position', batch.cursor)
  else if (cursor) await env.CACHE.delete('cleanup-position')
}
