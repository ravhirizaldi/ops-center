import { dailyInput, dailySchema, people, states, type Daily } from '@ops/shared'
import { z } from 'zod'
import { body, fail, log, page, uuid, type Ctx } from './core'
import { authorize, read } from './records'
import { mentioned, notify } from './notifications'
import { dayBounds, reopen } from './reports'

const query = `SELECT a.*,a.rowid cursor,
 (SELECT json_group_array(url) FROM daily_references WHERE activity=a.id) links,
 (SELECT json_group_array(json_object('id',id,'name',name,'title',name,'size',size,'mime',mime,'createdAt',createdAt,'updatedAt',createdAt,'actor',actor,'version',version,'category','Evidence','description','')) FROM attachments WHERE activity=a.id AND deleted=0) files
 FROM daily_activities a WHERE a.archived=0`
function unpack(r: Record<string, unknown>) {
  return dailySchema.parse({
    ...r,
    required: !!r.required,
    chargeable: !!r.chargeable,
    links: JSON.parse(String(r.links)),
    files: JSON.parse(String(r.files)),
  })
}
export async function dailyList(c: Ctx) {
  const { id, from, to, member, project, task, event, before, limit, required } = page
    .extend({
      id: z.uuid().optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      member: z.uuid().optional(),
      project: z.uuid().optional(),
      task: z.uuid().optional(),
      event: z.uuid().optional(),
      required: z.literal('1').optional(),
      before: z.coerce.number().int().positive().optional(),
    })
    .parse(c.req.query())
  if (from && to && from > to) fail(400, 'Invalid date range')
  const filters: string[] = [],
    args: (number | string)[] = []
  for (const [condition, value] of [
    ['a.id=?', id],
    ['date>=?', from],
    ['date<=?', to],
    ['member=?', member],
    ['project=?', project],
    ['task=?', task],
    ['event=?', event],
    ['required=?', required],
    ['a.rowid<?', before],
  ] as const) {
    if (value) {
      filters.push(condition)
      args.push(value)
    }
  }
  const { results } = await c.env.DB.prepare(
    [query, ...filters].join(' AND ') + ' ORDER BY a.rowid DESC LIMIT ?',
  )
    .bind(...args, limit + 1)
    .all()
  return c.json({
    items: results.slice(0, limit).map(unpack),
    before: results.length > limit ? results[limit - 1].cursor : null,
  })
}
export async function ownedDaily(c: Ctx, id: string) {
  const row = await c.env.DB.prepare(query + ' AND a.id=?')
    .bind(z.uuid().parse(id))
    .first()
  if (!row) fail(404, 'Activity not found')
  if (row.member !== c.var.me.id && c.var.me.role !== 'Administrator')
    fail(403, 'Only the reporter or an administrator can change this activity')
  return unpack(row)
}
export async function saveDaily(c: Ctx) {
  const { me, config } = c.var,
    db = c.env.DB
  const old = c.req.param('id') ? await ownedDaily(c, c.req.param('id')!) : undefined
  const raw = await body(c)
  if (old && old.version !== raw.version) fail(409, 'Activity changed. Reopen it before editing.')
  const data = dailyInput.parse({
    date: new Intl.DateTimeFormat('sv-SE', { timeZone: config.timezone }).format(Date.now()),
    source: config.requestSources.includes('Other') ? 'Other' : config.requestSources[0],
    category: config.activityCategories.includes('Other') ? 'Other' : config.activityCategories[0],
    event: old?.event,
    chargeable: old?.chargeable,
    ...raw,
  })
  if (data.source !== old?.source && !config.requestSources.includes(data.source))
    fail(400, 'Choose a configured request source')
  if (data.category !== old?.category && !config.activityCategories.includes(data.category))
    fail(400, 'Choose a configured activity category')
  if (data.event && !data.task) {
    const auto = await db
      .prepare(
        "SELECT d.task FROM duty_tasks d JOIN tasks t ON t.id=d.task WHERE duty=? AND date=? AND t.archived=0 AND t.status!='Cancelled'",
      )
      .bind(data.event, data.date)
      .first<string>('task')
    if (auto) data.task = auto
  }
  const task = data.task ? await read(db, 'tasks', data.task) : null
  const invitation = raw.invitation ? z.string().max(36).parse(raw.invitation) : null
  if (
    invitation &&
    (old ||
      !task ||
      task.archived ||
      task.status === 'Cancelled' ||
      !people(task).includes(me.id) ||
      !(await db
        .prepare('SELECT 1 FROM team_work WHERE id=? AND member=? AND task=? AND date=?')
        .bind(invitation, me.id, task.id, data.date)
        .first()))
  )
    fail(409, 'Reopen the invitation and keep its task and date.')
  if (invitation) {
    const event = await db
      .prepare(
        "SELECT s.id FROM duty_tasks d JOIN schedules s ON s.id=d.duty WHERE d.task=? AND d.date=? AND s.archived=0 AND s.status!='Cancelled'",
      )
      .bind(data.task, data.date)
      .first<string>('id')
    if (event) data.event = event
    if (dayBounds(data.date, config.timezone).start > new Date().toISOString())
      fail(400, 'Wait until the work date.')
  }
  if (task && (task.id !== old?.task || data.project !== old?.project)) {
    if (task.archived) fail(409, 'Archived task')
    if (data.project && data.project !== task.project) fail(400, 'Task does not belong to this project')
    data.project = task.project ?? null
  }
  if (data.chargeable && !data.project) fail(400, 'Choose a service to charge hours.')
  if (
    data.project &&
    (data.chargeable || data.project !== old?.project || data.client !== old?.client)
  ) {
    const project = await read(db, 'projects', data.project)
    if (
      data.chargeable &&
      (!old?.chargeable || old.project !== data.project || old.date !== data.date) &&
      (project.deliveryModel !== 'Recurring service' ||
        !project.allocatedHours ||
        !project.contractStart ||
        !project.contractEnd ||
        data.date < project.contractStart ||
        data.date > project.contractEnd)
    )
      fail(400, 'Choose an hour-based service within its contract period.')
    if (data.chargeable && (!data.startTime || !data.endTime))
      fail(400, 'Enter actual start and end times to charge hours.')
    if (project.archived && data.project !== old?.project) fail(409, 'Archived project')
    if (data.client && data.client !== project.client)
      fail(400, 'Project does not belong to this client')
  }
  const id = old?.id ?? uuid(),
    member = old?.member ?? me.id
  if (data.event && (data.event !== old?.event || data.date !== old?.date)) {
    const event = await read(db, 'schedules', data.event)
    if (!people(event).includes(member)) fail(403, 'Choose an event assigned to this member')
    if (event.archived || event.status === 'Cancelled') fail(409, 'This event is no longer scheduled')
    const { start, end } = dayBounds(data.date, config.timezone)
    if (event.start! >= end || event.end! <= start)
      fail(400, 'Choose a reporting date during this event.')
    if (Date.parse(start) > Date.now() || Date.parse(event.start!) > Date.now())
      fail(400, 'Wait until the event starts before confirming attendance.')
    if (raw.eventVersion !== undefined && raw.eventVersion !== event.version)
      fail(409, 'Event changed. Reopen it to check the schedule.')
  }
  const row: Daily = { ...data, id, member, version: (old?.version ?? 0) + 1, files: old?.files ?? [] }
  const content = (v?: Daily) => [v?.request, v?.performed, v?.result, v?.followUp].join('\n')
  const tags = await mentioned(c, content(row), content(old))
  const { links, ...fields } = data
  const keys = Object.keys(fields).map((k) => `"${k}"`),
    values = Object.values(fields).map((v) => (typeof v === 'boolean' ? +v : v))
  const writes = [
    old
      ? db
          .prepare(
            `UPDATE daily_activities SET ${keys.map((k) => k + '=?')},version=CASE WHEN version=? AND archived=0 THEN version+1 END WHERE id=?`,
          )
          .bind(...values, old.version, id)
      : db
          .prepare(
            `INSERT INTO daily_activities(id,member,${keys}) VALUES(?,CASE WHEN ? IS NULL OR EXISTS(SELECT 1 FROM team_work w JOIN tasks t ON t.id=w.task WHERE w.id=? AND w.member=? AND w.task=? AND w.date=? AND t.version=? AND NOT EXISTS(SELECT 1 FROM daily_activities a WHERE a.member=w.member AND a.task=w.task AND a.date=w.date AND a.archived=0)) THEN ? END,${keys.map(() => '?')})`,
          )
          .bind(
            id,
            invitation,
            invitation,
            member,
            data.task ?? null,
            data.date,
            task?.version ?? null,
            member,
            ...values,
          ),
    log(db, me.id, old ? 'Edited activity' : 'Logged work', 'daily', id, old, row),
    ...notify(
      c,
      'daily',
      { id: row.date, title: row.title },
      tags,
      'mentioned you in an activity',
      `mention:activity:${id}`,
    ),
    reopen(db, row),
  ]
  if (data.task)
    writes.push(
      db
        .prepare('DELETE FROM team_work WHERE member=? AND task=? AND date=?')
        .bind(member, data.task, data.date),
    )
  if (old && old.date !== row.date) writes.push(reopen(db, old))
  if (old) writes.push(db.prepare('DELETE FROM daily_references WHERE activity=?').bind(id))
  if (links.length)
    writes.push(
      db
        .prepare('INSERT INTO daily_references(activity,url) SELECT ?,value FROM json_each(?)')
        .bind(id, JSON.stringify(links)),
    )
  if (raw.taskStatus !== undefined) {
    const status = z.enum(states.tasks).parse(raw.taskStatus)
    if (!task) fail(400, 'Choose a task to update')
    await authorize(c, 'tasks', task)
    if (status === 'Cancelled' && me.role !== 'Administrator')
      fail(403, 'Only administrators can cancel tasks')
    if (task.archived || raw.taskVersion !== task.version)
      fail(409, 'Task changed. Review the current status first.')
    if (task.status !== status)
      writes.push(
        db
          .prepare('UPDATE tasks SET status=?,version=CASE WHEN version=? THEN version+1 END WHERE id=?')
          .bind(status, task.version, task.id),
        log(db, me.id, 'Changed status from daily activity', 'tasks', task.id, task, {
          ...task,
          status,
          version: task.version + 1,
        }),
        ...notify(c, 'tasks', task, [...people(task), task.creator!], `changed status to ${status}`),
      )
  }
  await db.batch(writes)
  return c.json(row, old ? 200 : 201)
}
export async function removeDaily(c: Ctx) {
  const old = await ownedDaily(c, c.req.param('id')!),
    db = c.env.DB
  const version = z.coerce.number().int().positive().parse(c.req.query('version'))
  if (version !== old.version) fail(409, 'Activity changed. Refresh and try again.')
  await db.batch([
    db
      .prepare(
        'UPDATE daily_activities SET archived=1,version=CASE WHEN version=? AND archived=0 THEN version+1 END WHERE id=?',
      )
      .bind(version, old.id),
    db
      .prepare('UPDATE attachments SET deleted=1,version=version+1 WHERE activity=? AND deleted=0')
      .bind(old.id),
    log(db, c.var.me.id, 'Removed activity', 'daily', old.id, old),
    reopen(db, old),
  ])
  return c.json({ ok: true })
}
