import { onsiteDuty, people, type Kind, type Row } from '@ops/shared'
import dayjs from 'dayjs'
import { z } from 'zod'
import { body, fail, log, uuid, type Ctx } from './core'
import { authorize, read } from './records'
import { notify } from './notifications'

const eligible = `t.archived=0 AND t.status!='Cancelled' AND (t.assignee=w.member OR EXISTS(SELECT 1 FROM task_collaborators WHERE task=t.id AND user=w.member))`
export async function teamWork(c: Ctx) {
  const db = c.env.DB
  if (c.req.method === 'GET') {
    const rows = await db
      .prepare(
        `SELECT w.id,w.date,w.title,w.task,w.startTime,w.endTime,t.project,w.onsite,u.name sender FROM team_work w JOIN tasks t ON t.id=w.task JOIN users u ON w.sender=u.id WHERE w.member=? AND ${eligible}
 AND NOT EXISTS(SELECT 1 FROM daily_activities a WHERE a.member=w.member AND a.date=w.date AND a.task=w.task AND a.archived=0) ORDER BY w.date`,
      )
      .bind(c.var.me.id)
      .all()
    return c.json(rows.results)
  }
  const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  const v = z
    .object({
      task: z.uuid(),
      version: z.int(),
      members: z.array(z.uuid()).min(1).max(100),
      title: z.string().trim().min(1).max(150),
      date: z.iso.date(),
      startTime: clock,
      endTime: clock,
    })
    .parse(await body(c))
  const t = await read(db, 'tasks', v.task)
  await authorize(c, 'tasks', t)
  if (t.archived || t.status === 'Cancelled' || t.version !== v.version)
    fail(409, 'Reopen the active task first.')
  const members = [...new Set(v.members)]
  if (v.endTime <= v.startTime || members.some((m) => !people(t).includes(m)))
    fail(400, 'Choose assigned engineers and valid hours.')
  const items = members.map((member) => ({ member, id: uuid() }))
  const conflict = await db
    .prepare(
      `SELECT 1 FROM team_work WHERE task=?1 AND date=?2 AND member IN (SELECT value FROM json_each(?3))
 UNION ALL SELECT 1 FROM daily_activities WHERE task=?1 AND date=?2 AND archived=0 AND member IN (SELECT value FROM json_each(?3)) LIMIT 1`,
    )
    .bind(t.id, v.date, JSON.stringify(members))
    .first()
  if (conflict)
    fail(
      409,
      'Someone selected already has an invitation or activity for this task and date. Select only remaining engineers.',
    )
  await db.batch([
    db
      .prepare(
        `INSERT INTO team_work(id,task,member,date,title,startTime,endTime,sender)
 SELECT j.value->>'id',CASE WHEN t.version=? AND u.active=1 AND NOT EXISTS(SELECT 1 FROM daily_activities a WHERE a.task=t.id AND a.member=u.id AND a.date=? AND a.archived=0) THEN t.id END,u.id,?,?,?,?,?
 FROM json_each(?) j JOIN users u ON u.id=j.value->>'member' JOIN tasks t ON t.id=?`,
      )
      .bind(
        t.version,
        v.date,
        v.date,
        v.title,
        v.startTime,
        v.endTime,
        c.var.me.id,
        JSON.stringify(items),
        t.id,
      ),
    log(db, c.var.me.id, 'Requested team activity', 'tasks', t.id, undefined, { date: v.date, members }),
    ...notify(c, 'tasks', t, members, 'requested activity confirmation in Daily'),
  ])
  return c.json({ ok: true })
}

export async function syncDuty(c: Ctx, k: Kind, r: Row, old?: Row) {
  if (!onsiteDuty(k, r) && !(old && onsiteDuty(k, old))) return []
  if (
    old &&
    onsiteDuty(k, old) === onsiteDuty(k, r) &&
    old.archived === r.archived &&
    (old.status === 'Cancelled') === (r.status === 'Cancelled') &&
    old.start === r.start &&
    old.end === r.end &&
    old.allDay === r.allDay &&
    old.project === r.project &&
    old.title === r.title &&
    old.location === r.location &&
    old.client === r.client &&
    JSON.stringify(people(old)) === JSON.stringify(people(r))
  )
    return []
  const db = c.env.DB,
    zone = c.var.config.timezone
  const prior = await db
    .prepare(
      `SELECT d.date,t.id,t.version,t.status,t.archived,EXISTS(SELECT 1 FROM daily_activities WHERE task=t.id) worked FROM duty_tasks d JOIN tasks t ON t.id=d.task WHERE duty=?`,
    )
    .bind(r.id)
    .all<{
      date: string
      id: string
      version: number
      status: string
      archived: number
      worked: number
    }>()
  const members = [...new Set(people(r))],
    days: string[] = []
  const start = dayjs(r.start).tz(zone),
    end = dayjs(r.end).tz(zone)
  if (onsiteDuty(k, r) && !r.archived && r.status !== 'Cancelled') {
    const last = end.subtract(1, 'millisecond').format('YYYY-MM-DD')
    for (
      let date = start.format('YYYY-MM-DD');
      date <= last;
      date = dayjs.utc(date).add(1, 'day').format('YYYY-MM-DD')
    ) {
      if (days.length >= 366) fail(400, 'Split onsite duties longer than one year.')
      days.push(date)
    }
  }
  const title = (r.title || `Onsite support · ${r.client || r.location || 'Onsite'}`).slice(0, 150)
  const rows = []
  for (const date of new Set([...days, ...prior.results.map((p) => p.date)])) {
    const prev = prior.results.find((p) => p.date === date)
    if (prev && (prev.archived || prev.worked || !['To Do', 'Cancelled'].includes(prev.status))) continue
    const active = days.includes(date)
    if (!active && prev?.status === 'Cancelled') continue
    const task = prev?.id ?? uuid()
    rows.push({
      date,
      task,
      version: prev?.version ?? 0,
      active: +active,
      log: uuid(),
      startTime: !r.allDay && date === start.format('YYYY-MM-DD') ? start.format('HH:mm') : '',
      endTime:
        !r.allDay && date === end.format('YYYY-MM-DD') && date === start.format('YYYY-MM-DD')
          ? end.format('HH:mm')
          : '',
    })
  }
  if (!rows.length) return []
  const list = JSON.stringify(rows),
    team = JSON.stringify(members.map((member) => ({ member })))
  return [
    db
      .prepare(
        `INSERT INTO tasks(id,title,project,creator,assignee,status,start,end,priority)
 SELECT value->>'task',?,?,?,?,'To Do',value->>'date',value->>'date','Medium' FROM json_each(?) WHERE value->>'version'=0`,
      )
      .bind(title, r.project ?? null, c.var.me.id, members[0] ?? c.var.me.id, list),
    db
      .prepare(
        `INSERT INTO duty_tasks(duty,date,task) SELECT ?,value->>'date',value->>'task' FROM json_each(?) WHERE value->>'version'=0`,
      )
      .bind(r.id, list),
    db
      .prepare(
        `UPDATE tasks SET version=CASE WHEN version=j.value->>'version' AND NOT EXISTS(SELECT 1 FROM daily_activities WHERE task=tasks.id) THEN version+1 END,
 status=CASE WHEN j.value->>'active'=1 THEN 'To Do' ELSE 'Cancelled' END,
 title=CASE WHEN j.value->>'active'=1 THEN ? ELSE title END,project=CASE WHEN j.value->>'active'=1 THEN ? ELSE project END,assignee=CASE WHEN j.value->>'active'=1 THEN ? ELSE assignee END
 FROM json_each(?) j WHERE tasks.id=j.value->>'task' AND j.value->>'version'>0`,
      )
      .bind(title, r.project ?? null, members[0] ?? c.var.me.id, list),
    db
      .prepare(
        `DELETE FROM task_collaborators WHERE task IN (SELECT value->>'task' FROM json_each(?) WHERE value->>'active'=1)`,
      )
      .bind(list),
    db
      .prepare(
        `INSERT INTO task_collaborators(task,user) SELECT j.value->>'task',m.value->>'member' FROM json_each(?) j,json_each(?) m WHERE j.value->>'active'=1 AND m.key>0`,
      )
      .bind(list, team),
    db
      .prepare(
        `DELETE FROM team_work WHERE task IN (SELECT value->>'task' FROM json_each(?)) AND onsite=1`,
      )
      .bind(list),
    db
      .prepare(
        `INSERT INTO team_work(id,task,member,date,title,startTime,endTime,onsite,sender) SELECT lower(hex(randomblob(16))),j.value->>'task',m.value->>'member',j.value->>'date',?,j.value->>'startTime',j.value->>'endTime',1,? FROM json_each(?) j,json_each(?) m WHERE j.value->>'active'=1 ON CONFLICT(task,member,date) DO NOTHING`,
      )
      .bind(title, c.var.me.id, list, team),
    db
      .prepare(
        `INSERT INTO activity_logs(id,actor,action,kind,entity) SELECT value->>'log',?,CASE WHEN value->>'version'=0 THEN 'Created' WHEN value->>'active'=0 THEN 'Cancelled from onsite duty' ELSE 'Updated from onsite duty' END,'tasks',value->>'task' FROM json_each(?)`,
      )
      .bind(c.var.me.id, list),
  ]
}
