import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import { minutes, type DayReport, type Settings, type Row } from '@ops/shared'
import { z } from 'zod'
import { admin, body, fail, log, uuid, type Ctx } from './core'
import { notify } from './notifications'

dayjs.extend(utc)
dayjs.extend(timezone)
const key = 'YYYY-MM-DD'

export function dayBounds(date: string, zone: string) {
  const tomorrow = dayjs.utc(date).add(1, 'day').format(key)
  return { date, start: dayjs.tz(date, zone).toISOString(), end: dayjs.tz(tomorrow, zone).toISOString() }
}

export async function system(c: Ctx) {
  admin(c)
  const db = c.env.DB,
    zone = c.var.config.timezone,
    now = Date.now(),
    today = dayjs(now).tz(zone)
  // Use workspace midnights, including days where the UTC offset changes.
  const days = Array.from({ length: 30 }, (_, i) =>
    dayBounds(today.subtract(29 - i, 'day').format(key), zone),
  )
  const [sessions, files, activity] = await db.batch([
    db
      .prepare(
        `SELECT count(*) total, count(DISTINCT s.user) accounts
         FROM sessions s JOIN users u ON u.id=s.user WHERE s.expires>? AND u.active=1`,
      )
      .bind(now),
    db.prepare(
      `WITH stored AS (
         SELECT coalesce(objectKey,id) AS object,project,task,activity,schedule,size FROM attachments WHERE deleted=0
         UNION SELECT v.objectKey,a.project,NULL,NULL,NULL,json_extract(v.snapshot,'$.size')
         FROM document_versions v JOIN attachments a ON a.id=v.attachment WHERE a.deleted=0
       )
       SELECT CASE WHEN project IS NOT NULL THEN 'projects' WHEN task IS NOT NULL THEN 'tasks'
         WHEN activity IS NOT NULL THEN 'daily' WHEN schedule IS NOT NULL THEN 'schedules' ELSE 'images' END AS category,
         count(*) count, sum(size) bytes FROM stored GROUP BY 1`,
    ),
    db
      .prepare(
        `SELECT json_extract(d.value,'$.date') date, count(l.id) events,
           count(*) FILTER (WHERE l.kind='auth' AND l.action='Signed in') signedIn,
           count(*) FILTER (WHERE l.kind='auth' AND l.action='Sign-in failed') failed
         FROM json_each(?) d LEFT JOIN activity_logs l ON l.private IN (0,1)
           AND l.createdAt>=json_extract(d.value,'$.start') AND l.createdAt<json_extract(d.value,'$.end')
         GROUP BY d.key ORDER BY d.key`,
      )
      .bind(JSON.stringify(days)),
  ])
  return c.json({ sessions: sessions.results[0], files: files.results, days: activity.results })
}

// Every change to the contents invalidates sign-off, including late evidence uploads.
export function reopen(db: D1Database, { member, date }: Pick<DayReport, 'member' | 'date'>) {
  return db
    .prepare(
      `INSERT INTO daily_reports(member,date,version) VALUES(?,?,1)
    ON CONFLICT(date,member) DO UPDATE SET version=version+1,submittedAt=NULL,reviewedAt=NULL,reviewer=NULL`,
    )
    .bind(member, date)
}

export function reopenCoverage(c: Ctx, shift: Row) {
  const day = (value: string, subtract = 0) =>
    dayjs(value).subtract(subtract, 'ms').tz(c.var.config.timezone).format(key)
  return c.env.DB.prepare(
    `UPDATE daily_reports SET version=version+1,submittedAt=NULL,reviewedAt=NULL,reviewer=NULL
    WHERE member=? AND date BETWEEN ? AND ?`,
  ).bind(shift.member, day(shift.start!), day(shift.end!, 1))
}

export async function reports(db: D1Database, config: Settings, date: string, now = Date.now()) {
  const local = (time: string) => dayjs.tz(`${date} ${time}`, config.timezone).toISOString()
  const { start: from, end: to } = dayBounds(date, config.timezone)
  const workday = config.workingDays.includes(dayjs.utc(date).day())
  const due = new Date(now).toISOString() >= local(config.hours.end)
  const [members, work, shifts] = await db.batch([
    db
      .prepare(
        `SELECT u.id member,u.superior,r.version,r.submittedAt,r.reviewedAt,r.reviewer,
      (SELECT status FROM availability WHERE member=u.id AND archived=0 AND status IN ('Sick','Leave','Off Duty')
        AND start<=? AND end>=? LIMIT 1) absence
      FROM users u LEFT JOIN daily_reports r ON r.member=u.id AND r.date=? WHERE u.active=1 ORDER BY u.name`,
      )
      .bind(local(config.hours.start), local(config.hours.end), date),
    db
      .prepare('SELECT member,startTime,endTime FROM daily_activities WHERE archived=0 AND date=?')
      .bind(date),
    db
      .prepare(
        'SELECT member,start,end FROM standby_assignments WHERE archived=0 AND start<? AND end>? ORDER BY start',
      )
      .bind(to, from),
  ])
  return (members.results as (DayReport & { superior: string | null; absence: string | null })[]).map(
    (r) => {
      const rows = (work.results as { member: string; startTime: string; endTime: string }[]).filter(
        (a) => a.member === r.member,
      )
      let cursor = Date.parse(from),
        coverage = 0
      // Count simultaneous coverage once, clipped to this local calendar day.
      for (const s of shifts.results as { member: string; start: string; end: string }[])
        if (s.member === r.member) {
          const end = Math.min(Date.parse(to), Date.parse(String(s.end)))
          coverage += Math.max(0, end - Math.max(cursor, Date.parse(String(s.start))))
          cursor = Math.max(cursor, end)
        }
      const count = rows.length
      const status: DayReport['status'] = r.reviewedAt
        ? 'Reviewed'
        : r.submittedAt
          ? 'Submitted'
          : count
            ? 'Draft'
            : !coverage && (r.absence === 'Leave' || r.absence === 'Sick')
              ? 'On leave'
              : !coverage && (!workday || r.absence)
                ? 'Day off'
                : due
                  ? 'Missing'
                  : 'Due today'
      return {
        date,
        member: r.member,
        version: r.version ?? 0,
        submittedAt: r.submittedAt,
        reviewedAt: r.reviewedAt,
        reviewer: r.reviewer,
        count,
        duration: rows.reduce((sum, a) => sum + minutes(a), 0),
        coverage: Math.round(coverage / 60000),
        status,
        superior: r.superior,
        due,
      }
    },
  )
}
export async function dayReports(c: Ctx) {
  const { config, me } = c.var,
    db = c.env.DB
  const date = z.iso.date().parse(c.req.query('date'))
  if (date > dayjs().tz(config.timezone).format(key)) fail(400, 'Choose today or an earlier day')
  const rows = await reports(db, config, date)
  if (c.req.method === 'GET') return c.json(rows)
  const { member, version, action } = z
    .object({ member: z.uuid(), version: z.int().nonnegative(), action: z.enum(['submit', 'review']) })
    .parse(await body(c))
  const r = rows.find((x) => x.member === member)
  if (!r) fail(404, 'Member not found')
  const review = action === 'review'
  if (
    review ? member === me.id || (me.role !== 'Administrator' && r.superior !== me.id) : member !== me.id
  )
    fail(403, 'You cannot sign this report')
  if (r.version !== version || r.reviewedAt || review !== !!r.submittedAt)
    fail(409, 'Report changed. Refresh and check the day again.')
  if (!r.count && !r.coverage) fail(400, 'Log an activity before submitting')
  const stamp = new Date().toISOString()
  const next = {
    ...r,
    status: review ? 'Reviewed' : 'Submitted',
    version: version + 1,
    submittedAt: r.submittedAt ?? stamp,
    reviewer: review ? me.id : null,
    reviewedAt: review ? stamp : null,
  }
  const writes = [
    db
      .prepare(
        `INSERT INTO daily_reports(date,member,version,submittedAt,reviewer,reviewedAt) VALUES(?,?,?,?,?,?)
      ON CONFLICT(date,member) DO UPDATE SET version=CASE WHEN version=? THEN excluded.version END,
      submittedAt=excluded.submittedAt,reviewer=excluded.reviewer,reviewedAt=excluded.reviewedAt`,
      )
      .bind(date, member, next.version, next.submittedAt, next.reviewer, next.reviewedAt, version),
    log(
      db,
      me.id,
      review ? 'Reviewed daily report' : 'Submitted daily report',
      'day-reports',
      member,
      r,
      next,
    ),
    db
      .prepare(
        "UPDATE notifications SET seen=1 WHERE user=? AND kind='daily' AND entity=? AND dedup LIKE 'daily:%'",
      )
      .bind(member, date),
    ...notify(
      c,
      'daily',
      { id: date, title: date },
      review ? [member] : r.superior ? [r.superior] : [],
      review ? 'reviewed your daily report' : 'submitted a report for review',
      review ? 'report:review' : `report:submit:${member}`,
    ),
  ]
  await db.batch(writes)
  return c.json(next)
}
export async function reminders(db: D1Database, config: Settings, now: number) {
  const local = dayjs(now).tz(config.timezone)
  const date = (local.format('HH:mm') >= config.hours.end ? local : local.subtract(1, 'day')).format(key)
  const rows = await reports(db, config, date, now)
  const missing = rows
    .filter((r) => r.status === 'Missing' || r.status === 'Draft')
    .map((r) => ({ id: uuid(), member: r.member }))
  return db
    .prepare(
      `INSERT OR IGNORE INTO notifications(id,user,kind,entity,text,dedup)
    SELECT value->>'id',value->>'member','daily',?1,'Submit your daily report for '||?1,'daily:'||?1||':'||(value->>'member')
    FROM json_each(?2) WHERE NOT EXISTS (SELECT 1 FROM daily_reports WHERE date=?1 AND member=value->>'member' AND submittedAt IS NOT NULL)`,
    )
    .bind(date, JSON.stringify(missing))
}
