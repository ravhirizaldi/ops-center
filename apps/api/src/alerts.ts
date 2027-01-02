import { renderAlertEmail } from '@ops/shared/alert-email'
import { timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { z } from 'zod'
import {
  monitorEvent,
  alertRecipients,
  httpFailureThreshold,
  httpFlapMinutes,
  people,
  responseTimes,
  severities,
  type AlertSource,
  type AlertOverview,
  type MonitoringAlert,
  type Settings,
} from '@ops/shared'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import { activeAlertCount, digest, policyFor, sourceColumns } from './alertConfig'
import { alertUrl, deliverAlerts, stamp, telegram, type AlertEnv } from './alertDelivery'
import { body, configuration, fail, log, page, uuid, type Ctx } from './core'
import { read } from './records'
import { httpStatus } from './httpCheck'
import { pendingPages } from './android'

dayjs.extend(utc)
dayjs.extend(timezone)

const access = `(?1=1 OR p.owner=?2 OR EXISTS(SELECT 1 FROM project_members WHERE project=p.id AND user=?2))`
const columns = `a.id,a.version,a.project,a.integration,a.sensorId,a.title,a.message,a.severity,a.occurrences,
  a.openedAt,a.lastAt,a.deadline,a.backupAt,a.responder,a.acknowledgedAt,a.recoveredAt,a.closedAt,a.stage,a.routedTo`
const muteEnd = `max(coalesce(s.muteUntil,''),coalesce(g.policy->>'muteUntil',''))`
const alertJoins = `FROM alerts a JOIN projects p ON p.id=a.project
    JOIN alert_sources s ON s.id=a.integration
    LEFT JOIN clients cl ON cl.id=p.clientId LEFT JOIN alert_policies g ON g.project=p.id`

async function overview(c: Ctx, filters: string[], args: (string | number)[]) {
  const db = c.env.DB
  const now = Date.now()
  const asOf = new Date(now).toISOString()
  const start = new Date(now - 86400000).toISOString()
  const scope = filters.length ? ` AND ${filters.join(' AND ')}` : ''
  // One snapshot for the open queue and both edges of each incident.
  const hourly = (field: 'openedAt' | 'recoveredAt') =>
    db
      .prepare(
        `SELECT CAST((unixepoch(a.${field})-unixepoch(?))/3600 AS INTEGER) bucket, count(*) total
      ${alertJoins} WHERE a.${field}>=? AND a.${field}<=?${scope} GROUP BY bucket`,
      )
      .bind(start, start, asOf, ...args)
  const [active, opened, recovered] = await db.batch([
    db
      .prepare(
        `SELECT severity, sum(muted) muted,
      sum(NOT muted AND responder IS NULL) waiting,
      sum(NOT muted AND responder IS NOT NULL) owned,
      sum(NOT muted AND responder IS NULL AND deadline<=?) overdue
      FROM (SELECT a.severity,a.responder,a.deadline,${muteEnd}>? muted
        ${alertJoins} WHERE a.recoveredAt IS NULL${scope}) GROUP BY severity`,
      )
      .bind(asOf, asOf, ...args),
    hourly('openedAt'),
    hourly('recoveredAt'),
  ])
  const hours = Array.from({ length: 24 }, () => ({ opened: 0, recovered: 0 }))
  for (const [key, result] of [
    ['opened', opened],
    ['recovered', recovered],
  ] as const) {
    for (const row of result.results as { bucket: number; total: number }[])
      hours[Math.min(23, row.bucket)][key] += row.total
  }
  return c.json({ asOf, open: active.results as AlertOverview['open'], hours } satisfies AlertOverview)
}
export async function listAlerts(c: Ctx) {
  const db = c.env.DB,
    me = c.var.me
  const args: (string | number)[] = []
  if (c.req.query('view') === 'count') {
    const count = await db.prepare(activeAlertCount).first<number>('count(*)')
    return c.json({ count })
  }
  if (c.req.query('view') === 'integrations') {
    const rows = await db
      .prepare(
        `SELECT p.id,count(s.id) sources FROM projects p LEFT JOIN alert_sources s ON s.project=p.id AND s.disabled=0
      WHERE ${access} GROUP BY p.id ORDER BY p.archived,p.name`,
      )
      .bind(+(me.role === 'Administrator'), me.id)
      .all()
    return c.json(rows.results)
  }
  const query = page
    .extend({
      view: z.enum(['active', 'history', 'overview']).default('active'),
      q: z.string().trim().max(150).optional(),
      project: z.uuid().optional(),
      customer: z.string().max(250).optional(),
      severity: z.enum(severities).optional(),
      ack: z.enum(['waiting', 'owned', 'overdue', 'muted', 'pending', 'responding']).optional(),
      responder: z.uuid().optional(),
    })
    .parse(c.req.query())
  const history = query.view === 'history'
  const conditions: string[] = []
  if (query.q) {
    conditions.push(
      `instr(lower(a.id||' '||a.title||' '||a.message||' '||s.name||' '||p.name||' '||coalesce(a.sensorId,'')),lower(?))>0`,
    )
    args.push(query.q)
  }
  if (query.project) {
    conditions.push('p.id=?')
    args.push(query.project)
  }
  if (query.customer) {
    conditions.push('coalesce(cl.name,p.client)=?')
    args.push(query.customer)
  }
  if (query.view === 'overview') return overview(c, conditions, args)
  conditions.push(history ? 'a.recoveredAt IS NOT NULL' : 'a.recoveredAt IS NULL')
  if (query.severity) {
    conditions.push('a.severity=?')
    args.push(query.severity)
  }
  if (query.ack) {
    const now = new Date().toISOString()
    if (query.ack === 'muted') {
      conditions.push(`${muteEnd}>?`)
      args.push(now)
    } else {
      conditions.push(
        query.ack === 'owned' || query.ack === 'responding'
          ? 'a.responder IS NOT NULL'
          : 'a.responder IS NULL',
      )
      if (query.ack !== 'owned' && query.ack !== 'waiting') {
        conditions.push(`${muteEnd}<=?`)
        args.push(now)
      }
      if (query.ack === 'overdue') {
        conditions.push('a.deadline<=?')
        args.push(now)
      }
    }
  }
  if (query.responder) {
    conditions.push('coalesce(a.responder,a.routedTo)=?')
    args.push(query.responder)
  }
  const rows = await db
    .prepare(
      `SELECT ${columns},s.name source,s.provider,nullif(${muteEnd},'') muteUntil ${alertJoins}
    WHERE ${conditions.join(' AND ')} ORDER BY ${history ? 'a.recoveredAt DESC' : 'a.responder IS NOT NULL,a.deadline'},a.id LIMIT ? OFFSET ?`,
    )
    .bind(...args, query.limit + 1, (query.page - 1) * query.limit)
    .all()
  return c.json({ items: rows.results.slice(0, query.limit), more: rows.results.length > query.limit })
}
async function findAlert(db: D1Database, id: string) {
  const alert = await db
    .prepare(`SELECT ${columns} FROM alerts a WHERE a.id=?`)
    .bind(z.uuid().parse(id))
    .first<MonitoringAlert>()
  if (!alert) fail(404, 'Alert not found')
  return alert
}
async function checkPage(c: Ctx, alert: MonitoringAlert) {
  const routed = await c.env.DB.prepare(`SELECT 1 FROM (${pendingPages}) WHERE id=?3`)
    .bind(c.var.me.id, new Date().toISOString(), alert.id)
    .first()
  if (!c.var.config.notifications || !routed || alert.responder || alert.recoveredAt)
    fail(403, 'Pending page required')
}
export async function alertDetails(c: Ctx) {
  const db = c.env.DB,
    alert = await findAlert(db, c.req.param('id')!)
  const project = await read(db, 'projects', alert.project)
  if (c.var.pagerOnly) {
    await checkPage(c, alert)
    if (project.archived || !people(project).includes(c.var.me.id))
      fail(403, 'Assigned engineer required')
    return c.json({
      alert: { id: alert.id, severity: alert.severity, version: alert.version },
      assigned: true,
      canClaim: true,
    })
  }
  const { page: n, limit } = page.parse(c.req.query())
  const rows = await db
    .prepare(
      `SELECT e.*,d.date activityDate,d.title activityTitle FROM alert_events e
    LEFT JOIN daily_activities d ON d.id=e.activity WHERE e.alert=? ORDER BY e.createdAt DESC,e.rowid DESC LIMIT ? OFFSET ?`,
    )
    .bind(alert.id, limit + 1, (n - 1) * limit)
    .all()
  const source = await db
    .prepare('SELECT name,provider FROM alert_sources WHERE id=?')
    .bind(alert.integration)
    .first<Pick<AlertSource, 'name' | 'provider'>>()
  return c.json({
    alert,
    source: source?.name,
    provider: source?.provider,
    assigned: people(project).includes(c.var.me.id) && !project.archived,
    canClaim: !project.archived,
    events: rows.results.slice(0, limit),
    more: rows.results.length > limit,
  })
}
function timeline(
  db: D1Database,
  id: string,
  action: string,
  actor: string | null = null,
  note = '',
  task: string | null = null,
  activity: string | null = null,
) {
  return [
    db
      .prepare(
        'INSERT INTO alert_events(id,alert,action,actor,note,task,activity) VALUES(?,?,?,?,?,?,?)',
      )
      .bind(uuid(), id, action, actor, note, task, activity),
    log(db, actor, action, 'alerts', id, undefined, undefined, true),
  ]
}
const actionSchema = z.object({
  version: z.int().positive(),
  action: z.enum(['acknowledge', 'close', 'note']),
  note: z.string().trim().max(4000).default(''),
  task: z.uuid().nullish(),
  activity: z.uuid().nullish(),
})
async function act(
  db: D1Database,
  alert: MonitoringAlert,
  actor: string,
  input: z.infer<typeof actionSchema>,
  bot = false,
) {
  const { action, version, note, task, activity } = input
  if (version !== alert.version) fail(409, 'Alert changed. Refresh first.')
  if (alert.closedAt) fail(409, 'Alert already closed')
  const writes: D1PreparedStatement[] = []
  const now = new Date().toISOString()
  let label: string
  // Only acknowledgement is workspace-wide. Recheck permission in the same write.
  const membership =
    action === 'acknowledge'
      ? ''
      : `AND (p.owner=u.id OR EXISTS(SELECT 1 FROM project_members WHERE project=p.id AND user=u.id))`
  const guard = `version=CASE WHEN version=? AND EXISTS(
    SELECT 1 FROM projects p JOIN users u ON u.id=? AND u.active=1 WHERE p.id=alerts.project AND p.archived=0
    ${membership}
    ) THEN version+1 END WHERE id=?`
  if (action === 'acknowledge') {
    if (note || task || activity) fail(400, 'Add work separately after acknowledgement')
    if (alert.responder || alert.recoveredAt) fail(409, 'Alert already acknowledged or recovered')
    label = bot ? 'Acknowledged in Telegram' : 'Acknowledged'
    writes.push(
      db
        .prepare(
          `UPDATE alerts SET responder=?,acknowledgedAt=?,nextAt=NULL,
      telegramDue=CASE WHEN chat IS NOT NULL THEN 0 END,${guard}`,
        )
        .bind(actor, now, version, actor, alert.id),
    )
  } else if (action === 'close') {
    if (!alert.recoveredAt) fail(409, 'Wait for recovery before confirming closure')
    label = 'Closure confirmed'
    writes.push(db.prepare(`UPDATE alerts SET closedAt=?,${guard}`).bind(now, version, actor, alert.id))
  } else {
    if (!note && !task && !activity) fail(400, 'Add a note or related work')
    label = 'Added work note'
    writes.push(db.prepare(`UPDATE alerts SET ${guard}`).bind(version, actor, alert.id))
  }
  if (
    task &&
    !(await db
      .prepare('SELECT 1 FROM tasks WHERE id=? AND project=? AND archived=0')
      .bind(task, alert.project)
      .first())
  )
    fail(400, 'Choose a task from this project')
  if (
    activity &&
    !(await db
      .prepare('SELECT 1 FROM daily_activities WHERE id=? AND project=? AND archived=0')
      .bind(activity, alert.project)
      .first())
  )
    fail(400, 'Choose a Daily Activity from this project')
  await db.batch([...writes, ...timeline(db, alert.id, label, actor, note, task, activity)])
}
export async function changeAlert(c: Ctx) {
  const alert = await findAlert(c.env.DB, c.req.param('id')!)
  const project = await read(c.env.DB, 'projects', alert.project)
  const input = actionSchema.parse(await body(c))
  if (c.var.pagerOnly) {
    if (input.action !== 'acknowledge' || !people(project).includes(c.var.me.id))
      fail(403, 'Pager-only access')
    await checkPage(c, alert)
  }
  if (project.archived || (input.action !== 'acknowledge' && !people(project).includes(c.var.me.id)))
    fail(403, 'Assigned engineer required')
  await act(c.env.DB, alert, c.var.me.id, input)
  c.executionCtx.waitUntil(deliverAlerts(c.env))
  return c.json({ ok: true })
}

function pageMinute(at: string) {
  return new Date(Math.floor(Date.parse(at) / 60000) * 60000).toISOString()
}

// Stages: 0 muted, 1 first page, 2 backup, 3 PM/PIC. A repeat never changes either clock.
async function route(
  env: AlertEnv,
  settings: Settings,
  a: Pick<
    MonitoringAlert,
    'project' | 'id' | 'title' | 'stage' | 'severity' | 'deadline' | 'backupAt' | 'version'
  >,
  now: number,
  sourceMute?: string | null,
) {
  const db = env.DB,
    policy = await policyFor(db, a.project),
    iso = new Date(now).toISOString()
  if (sourceMute && sourceMute > (policy.muteUntil ?? '')) policy.muteUntil = sourceMute
  if (policy.muteUntil && policy.muteUntil > iso) {
    return [
      db
        .prepare(
          `UPDATE alerts SET nextAt=? WHERE id=? AND version=? AND responder IS NULL AND recoveredAt IS NULL`,
        )
        .bind(policy.muteUntil, a.id, a.version),
      ...(!a.stage && a.version === 1
        ? timeline(db, a.id, 'Muted for maintenance', null, policy.muteUntil)
        : []),
    ]
  }
  const project = await read(db, 'projects', a.project)
  if (project.archived) return [db.prepare('UPDATE alerts SET nextAt=NULL WHERE id=?').bind(a.id)]
  const team = (
    await db
      .prepare('SELECT id,name FROM users WHERE active=1 AND id IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(people(project)))
      .all<{ id: string; name: string }>()
  ).results
  const members = team.map((r) => r.id)
  const local = dayjs(now).tz(settings.timezone),
    clock = local.format('HH:mm')
  const office =
    settings.workingDays.includes(local.day()) &&
    clock >= settings.hours.start &&
    clock < settings.hours.end
  const shift = office
    ? null
    : await db
        .prepare(
          `SELECT member,backup FROM standby_assignments
    WHERE project=? AND archived=0 AND start<=? AND end>? AND (?='' OR category=?)
    AND member IN (SELECT value FROM json_each(?)) ORDER BY start DESC,id LIMIT 1`,
        )
        .bind(a.project, iso, iso, policy.category, policy.category, JSON.stringify(members))
        .first<{ member: string; backup: string | null }>()
  const { backup, pic, officeRecipients } = alertRecipients(policy, members, project.owner, shift)
  // A returning incident rechecks coverage at backup time, even if no backup was assigned.
  if (a.stage === 1 && !backup && iso < pageMinute(a.deadline)) {
    return [
      db
        .prepare(
          'UPDATE alerts SET nextAt=? WHERE id=? AND version=? AND stage=1 AND responder IS NULL AND recoveredAt IS NULL',
        )
        .bind(pageMinute(a.deadline), a.id, a.version),
    ]
  }
  let stage = a.stage + 1
  if (stage === 1 && !office && !shift) stage = backup ? 2 : 3
  if (stage === 2 && !backup) stage = 3
  if (now >= Date.parse(a.deadline) - 59999) stage = 3
  const target = stage === 3 ? pic : stage === 2 ? backup : (shift?.member ?? null)
  const recipients = target ? [target] : stage === 1 && office ? officeRecipients : []
  const chat = office ? policy.officeGroup : policy.nightGroup
  const label = stage === 3 ? 'PM/PIC' : stage === 2 ? 'Backup' : office ? 'Project team' : 'L1'
  const next = stage === 3 ? null : pageMinute(stage === 1 && backup ? a.backupAt : a.deadline)
  const writes = [
    db
      .prepare(
        `UPDATE alerts SET stage=?,nextAt=?,routedTo=?,mention=?,chat=coalesce(chat,?),
      telegramDue=CASE WHEN coalesce(chat,?) IS NOT NULL THEN 0 END,
      version=CASE WHEN version=? AND responder IS NULL AND recoveredAt IS NULL AND stage=? THEN version END WHERE id=?`,
      )
      .bind(stage, next, target, target, chat || null, chat || null, a.version, a.stage, a.id),
    ...timeline(
      db,
      a.id,
      `Routed to ${label}`,
      null,
      team
        .filter((u) => recipients.includes(u.id))
        .map((u) => u.name)
        .join(', ') || 'No eligible direct recipient',
    ),
  ]
  if (settings.notifications && recipients.length) {
    const rows = JSON.stringify(recipients.map((user) => ({ user, id: uuid() })))
    writes.push(
      db
        .prepare(
          `INSERT INTO notifications(id,user,kind,entity,text,dedup)
      SELECT j.value->>'id',j.value->>'user','alerts',a.id,a.severity||' · '||s.name||' · '||?,
        'alert:'||a.id||':'||?||':'||(j.value->>'user')
      FROM alerts a JOIN alert_sources s ON s.id=a.integration CROSS JOIN json_each(?) j WHERE a.id=?`,
        )
        .bind(label, stage, rows, a.id),
    )
    if (policy.email) {
      const email = renderAlertEmail(policy, {
        event: a.title,
        id: a.id.slice(0, 8),
        severity: a.severity,
        route: label,
        deadline: stamp(a.deadline),
        link: alertUrl(env, a.id),
      })
      writes.push(
        db
          .prepare(
            `INSERT INTO alert_mail(id,alert,user,subject,body,html)
      SELECT j.value->>'id',?,c.user,?,?,? FROM json_each(?) j JOIN alert_contacts c ON c.user=j.value->>'user' WHERE c.email IS NOT NULL`,
          )
          .bind(a.id, email.subject, email.text, email.html, rows),
      )
    }
  }
  return writes
}

export async function receiveAlert(c: Ctx) {
  const db = c.env.DB,
    prtg = c.req.path.endsWith('/prtg')
  if (
    prtg &&
    c.req.header('Content-Type')?.split(';')[0].toLowerCase() !== 'application/x-www-form-urlencoded'
  )
    fail(400, 'Expected form data')
  const raw = prtg ? Object.fromEntries(new URLSearchParams(await c.req.text())) : await body(c)
  const token = prtg ? raw.token : c.req.header('Authorization')?.match(/^Bearer (\S+)$/)?.[1]
  if (typeof token !== 'string' || !token) fail(401, 'Missing integration token')
  const key = digest(token)
  const source = await db
    .prepare(
      `SELECT ${sourceColumns} FROM alert_sources WHERE disabled=0 AND digest=? AND provider=?
    AND EXISTS(SELECT 1 FROM projects WHERE id=alert_sources.project AND archived=0)`,
    )
    .bind(key, prtg ? 'PRTG' : 'JSON')
    .first<AlertSource>()
  if (!source) fail(403, 'Invalid integration')
  const event = monitorEvent.parse(raw)
  const settings = await configuration(db)
  c.set('config', settings)
  await recordEvent(c.env, settings, source, event, Date.now())
  c.executionCtx.waitUntil(deliverAlerts(c.env))
  return c.json({ ok: true })
}

type FailedCheck = { at: string; result: string }

async function recordEvent(
  env: Env,
  settings: Settings,
  source: AlertSource,
  event: z.infer<typeof monitorEvent>,
  now: number,
  check?: { failures: FailedCheck[]; save: (pending?: FailedCheck[]) => D1PreparedStatement },
) {
  const db = env.DB,
    up = event.status === 'up' || event.status === 'recovery'
  for (let attempt = 0; ; attempt++) {
    const old = await db
      .prepare(
        `SELECT ${columns} FROM alerts a WHERE integration=? AND sensorId=? AND recoveredAt IS NULL`,
      )
      .bind(source.id, event.sensorId)
      .first<MonitoringAlert>()
    if (up && !old) {
      await check?.save().run()
      return
    }
    const iso = new Date(now).toISOString()
    const failures = check?.failures ?? []
    const openedAt = failures[0]?.at ?? iso
    let returning: MonitoringAlert | null = null
    if (check && !old) {
      if (failures.length < httpFailureThreshold[event.severity]) {
        await db.batch([
          check.save(failures),
          log(
            db,
            null,
            'HTTP check awaiting confirmation',
            'alert_sources',
            source.id,
            undefined,
            failures.at(-1),
            true,
          ),
        ])
        return
      }
      if (event.severity !== 'P1') {
        // Anchor the window to the original opening: repeated flaps cannot extend an ACK forever.
        const since = new Date(Date.parse(openedAt) - httpFlapMinutes * 60000).toISOString()
        const last = await db
          .prepare(
            `SELECT ${columns} FROM alerts a WHERE integration=? AND sensorId=?
            AND recoveredAt>=? ORDER BY recoveredAt DESC LIMIT 1`,
          )
          .bind(source.id, event.sensorId, since)
          .first<MonitoringAlert>()
        if (last && !last.closedAt && last.openedAt >= since && last.severity === event.severity) {
          returning = last
        }
      }
    }
    const writes: D1PreparedStatement[] = check ? [check.save()] : []
    const id = old?.id ?? returning?.id ?? uuid()
    const attempts = Math.max(1, failures.length)
    const samples = failures.slice(0, -1).map((sample) =>
      db
        .prepare(
          `INSERT INTO alert_events(id,alert,action,note,createdAt)
          VALUES(?,?,'HTTP check failed',?,?)`,
        )
        .bind(uuid(), id, sample.result, sample.at),
    )
    if (returning) {
      // Reuse the original routing and inbox rows. Resume escalation only for an unclaimed page.
      const next =
        returning.responder || returning.stage === 3
          ? null
          : returning.stage === 0
            ? iso
            : pageMinute(returning.stage === 1 ? returning.backupAt : returning.deadline)
      writes.push(
        db
          .prepare(
            `UPDATE alerts SET recoveredAt=NULL,lastAt=?,message=?,occurrences=occurrences+?,
          nextAt=?,telegramDue=CASE WHEN chat IS NOT NULL THEN 0 END,
          version=CASE WHEN version=? AND recoveredAt IS NOT NULL AND closedAt IS NULL THEN version+1 END WHERE id=?`,
          )
          .bind(iso, event.message, attempts, next, returning.version, id),
        ...samples,
        ...timeline(db, id, 'Problem returned', null, event.message),
      )
    } else if (!old) {
      const times = responseTimes(
        Date.parse(openedAt),
        event.severity,
        await policyFor(db, source.project),
      )
      writes.push(
        db
          .prepare(
            `INSERT INTO alerts(id,project,integration,sensorId,severity,title,message,openedAt,lastAt,deadline,backupAt,occurrences)
        VALUES(?,?,(SELECT id FROM alert_sources WHERE id=? AND version=? AND disabled=0),?,?,?,?,?,?,?,?,?)`,
          )
          .bind(
            id,
            source.project,
            source.id,
            source.version,
            event.sensorId,
            event.severity,
            event.title || event.sensorId,
            event.message,
            openedAt,
            iso,
            times.deadline,
            times.backupAt,
            attempts,
          ),
        ...samples,
        ...timeline(db, id, 'Problem detected', null, event.message),
        ...(await route(
          env,
          settings,
          {
            id,
            title: event.title || event.sensorId,
            project: source.project,
            version: 1,
            stage: 0,
            severity: event.severity,
            ...times,
          },
          now,
          source.muteUntil,
        )),
      )
    } else {
      const guard = `version=CASE WHEN version=? AND recoveredAt IS NULL THEN version+1 END WHERE id=?`
      writes.push(
        up
          ? db
              .prepare(
                `UPDATE alerts SET recoveredAt=?,lastAt=?,nextAt=NULL,
          telegramDue=CASE WHEN chat IS NOT NULL THEN 0 END,${guard}`,
              )
              .bind(iso, iso, old.version, id)
          : db
              .prepare(`UPDATE alerts SET occurrences=occurrences+1,lastAt=?,message=?,${guard}`)
              .bind(iso, event.message, old.version, id),
        ...(check && !up && old.message === event.message
          ? []
          : timeline(db, id, up ? 'Recovered' : 'Problem repeated', null, event.message)),
      )
    }
    try {
      await db.batch(writes)
      break
    } catch (error) {
      if (
        attempt >= 3 ||
        !/UNIQUE constraint failed: alerts.integration|NOT NULL constraint failed: alerts.version/.test(
          String(error),
        )
      )
        throw error
    }
  }
}

export async function telegramCallback(c: Ctx) {
  const env: AlertEnv = c.env,
    secret = env.TELEGRAM_WEBHOOK_SECRET
  if (
    !secret ||
    !env.TELEGRAM_BOT_TOKEN ||
    !timingSafeEqual(
      Buffer.from(digest(secret)),
      Buffer.from(digest(c.req.header('X-Telegram-Bot-Api-Secret-Token') ?? '')),
    )
  )
    fail(403, 'Invalid Telegram webhook')
  const callback = z
    .object({
      id: z.string(),
      from: z.object({ id: z.int().positive() }),
      data: z.string(),
      message: z.object({ chat: z.object({ id: z.int().negative() }), message_id: z.int().positive() }),
    })
    .safeParse((await body(c)).callback_query)
  if (!callback.success) return c.json({ ok: true })
  const { id, from, data, message } = callback.data
  const db = c.env.DB
  const match = await db
    .prepare(
      `SELECT c.user,a.id FROM alerts a JOIN alert_contacts c ON c.telegram=?
    JOIN users u ON u.id=c.user AND u.active=1 JOIN alert_policies g ON g.project=a.project
    WHERE a.id=? AND a.chat=? AND a.messageId=? AND a.chat IN (g.policy->>'officeGroup',g.policy->>'nightGroup')`,
    )
    .bind(String(from.id), data, String(message.chat.id), message.message_id)
    .first<{ id: string; user: string }>()
  let text = 'Not authorized or no longer active'
  if (match) {
    const alert = await findAlert(db, match.id),
      project = await read(db, 'projects', alert.project)
    if (!project.archived && !alert.responder && !alert.recoveredAt) {
      try {
        await act(
          db,
          alert,
          match.user,
          { version: alert.version, action: 'acknowledge', note: '' },
          true,
        )
        text = 'Acknowledged'
        c.executionCtx.waitUntil(deliverAlerts(env))
        c.executionCtx.waitUntil(env.ROOM.getByName('operations').broadcast('alerts:' + uuid()))
      } catch (error) {
        if (!String(error).includes('NOT NULL constraint failed: alerts.version')) throw error
      }
    }
  }
  c.executionCtx.waitUntil(
    telegram(env, 'answerCallbackQuery', { callback_query_id: id, text }).catch(() => {}),
  )
  return c.json({ ok: true })
}

async function checkSites(env: Env, now: number) {
  const db = env.DB,
    next = now + 60000
  const checks = await db
    .prepare(
      `UPDATE alert_sources SET nextCheck=? WHERE id IN (
    SELECT s.id FROM alert_sources s JOIN projects p ON p.id=s.project
    WHERE s.nextCheck<=? AND s.provider='HTTP' AND s.disabled=0 AND p.archived=0
    ORDER BY s.nextCheck,s.id LIMIT 20) RETURNING ${sourceColumns},pendingChecks`,
    )
    .bind(next, now)
    .all<AlertSource & { pendingChecks: string | null }>()
  if (!checks.results.length) return
  const settings = await configuration(db)
  let changed = false
  for (let i = 0; i < checks.results.length; i += 5) {
    await Promise.all(
      checks.results.slice(i, i + 5).map(async (source) => {
        const result = await httpStatus(source.checkUrl!)
        const at = new Date(now).toISOString()
        const save = (pending?: FailedCheck[]) =>
          db
            .prepare(
              `UPDATE alert_sources SET checkedAt=?,result=?,pendingChecks=?,
        version=CASE WHEN version=? AND disabled=0 AND nextCheck=? AND
        EXISTS(SELECT 1 FROM projects WHERE id=alert_sources.project AND archived=0) THEN version END WHERE id=?`,
            )
            .bind(at, result, pending ? JSON.stringify(pending) : null, source.version, next, source.id)
        const healthy = result === 'HTTP 200'
        const failures: FailedCheck[] = source.pendingChecks ? JSON.parse(source.pendingChecks) : []
        if (!healthy) failures.push({ at, result })
        try {
          if (healthy && (!source.result || source.result === result || source.pendingChecks))
            await save().run()
          else
            await recordEvent(
              env,
              settings,
              source,
              {
                sensorId: 'http',
                severity: source.checkSeverity!,
                status: healthy ? 'up' : 'down',
                title: `${source.name} · HTTP check failed`,
                message: `${source.checkUrl} · ${result}`,
              },
              now,
              { failures, save },
            )
          if (!healthy || result !== source.result) changed = true
        } catch (error) {
          // Pausing or archiving during a request invalidates the whole result batch.
          if (!String(error).includes('NOT NULL constraint failed: alert_sources.version')) throw error
        }
      }),
    )
  }
  return changed ? settings : undefined
}
export async function alertTick(env: Env, now: number) {
  const db = env.DB
  const checkSettings = await checkSites(env, now)
  const due = await db
    .prepare(
      `SELECT ${columns} FROM alerts a LEFT JOIN alert_policies g ON g.project=a.project
    JOIN alert_sources s ON s.id=a.integration
    WHERE a.nextAt<=?1 AND coalesce(g.policy->>'muteUntil','')<=?1 AND coalesce(s.muteUntil,'')<=?1 ORDER BY a.nextAt LIMIT 40`,
    )
    .bind(new Date(now).toISOString())
    .all<MonitoringAlert>()
  if (checkSettings || due.results.length) {
    const settings = checkSettings ?? (await configuration(db))
    for (const alert of due.results) {
      try {
        await db.batch(await route(env, settings, alert, now))
      } catch (error) {
        if (!String(error).includes('NOT NULL constraint failed: alerts.version')) throw error
      }
    }
    await env.ROOM.getByName('operations').broadcast('alerts:' + uuid())
    if (settings.notifications) await env.ROOM.getByName('operations').sendPush()
  }
  await deliverAlerts(env)
}
