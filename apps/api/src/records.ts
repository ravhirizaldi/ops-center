import {
  allowed,
  canDelete,
  contractStates,
  eventStatus,
  kinds,
  kindSchema,
  meetingProvider,
  splitMeeting,
  onsiteDuty,
  parseRecord,
  password,
  people,
  schemas,
  type Kind,
  type Row,
} from '@ops/shared'
import { z } from 'zod'
import { hashPassword } from './auth'
import { admin, body, fail, log, logoAttachment, multipart, page, uuid, type Ctx } from './core'
import { ownedDaily } from './daily'
import { mentioned, notify } from './notifications'
import { reopen, reopenCoverage } from './reports'
import { syncDuty } from './teamWork'

const table = (k: Kind) => (k === 'standby' ? 'standby_assignments' : k)
const links = [
  ['projects', 'members', 'project_members', 'project', 'user'],
  ['tasks', 'collaborators', 'task_collaborators', 'task', 'user'],
  ['tasks', 'dependencies', 'task_dependencies', 'task', 'depends'],
  ['schedules', 'participants', 'schedule_participants', 'schedule', 'user'],
] as const
const companySearch = ['name', 'contactPerson', 'email', 'phone', 'address']
const searchFields: Record<Kind, string[]> = {
  users: ['name', 'username', 'position', 'contact'],
  teams: ['name'],
  clients: companySearch,
  upstreams: companySearch,
  projects: [
    'name',
    'client',
    'code',
    'projectType',
    'deliveryModel',
    'salesChannel',
    'quotationNumber',
    'poNumber',
    'customerPic',
    'serviceHours',
  ],
  tasks: ['title', 'description'],
  schedules: ['title', 'location'],
  milestones: ['title'],
  availability: ['location', 'client', 'status'],
  standby: ['category', 'area'],
}
export function kind(c: Ctx) {
  return kindSchema.parse(c.req.param('kind'))
}
function select(k: Kind) {
  const fields = [
    k === 'users'
      ? 'id,name,username,active,archived,role,version,position,superior,team,contact'
      : 'r.*',
    `(SELECT actor FROM activity_logs WHERE kind=? AND entity=r.id
      AND action IN ('Created','Created from client') ORDER BY createdAt,rowid LIMIT 1) AS recordedCreator`,
  ]
  if (k === 'projects')
    fields.push(
      '(SELECT name FROM clients WHERE id=r.clientId) AS linkedClient',
      `CASE WHEN r.deliveryModel='Recurring service' AND r.allocatedHours IS NOT NULL THEN (
      SELECT coalesce(sum((unixepoch(a.endTime)-unixepoch(a.startTime))/60),0)
      FROM daily_activities a WHERE a.project=r.id AND a.archived=0 AND a.chargeable=1
      AND a.status='Completed' AND a.date BETWEEN r.contractStart AND r.contractEnd
    ) ELSE 0 END AS usedMinutes`,
    )
  for (const [target, key, t, f, value] of links)
    if (target === k)
      fields.push(`(SELECT json_group_array(${value}) FROM ${t} WHERE ${f}=r.id) AS ${key}`)
  if (k === 'tasks')
    fields.push(
      `CASE WHEN r.status='Done' THEN (
        SELECT json_object('resolvedBy',actor,'resolvedAt',createdAt) FROM activity_logs
        WHERE kind='tasks' AND entity=r.id AND actor IS NOT NULL
          AND json_extract(after,'$.status')='Done' AND json_extract(before,'$.status') IS NOT 'Done'
        ORDER BY createdAt DESC,rowid DESC LIMIT 1
      ) END AS resolution`,
      `(SELECT json_group_array(json_object('done',done,'label',label) ORDER BY position) FROM task_checklists WHERE task=r.id) AS checklist`,
    )
  if (k === 'users')
    fields.push(
      `(SELECT id FROM attachments WHERE user=r.id AND deleted=0 ORDER BY coalesce(updatedAt,createdAt) DESC,rowid DESC LIMIT 1) AS avatar`,
    )
  return `SELECT ${fields.join()} FROM ${table(k)} r`
}
function decode(raw: Record<string, unknown>) {
  if (raw.resolution) Object.assign(raw, JSON.parse(String(raw.resolution)))
  delete raw.resolution
  if (!raw.creator && raw.recordedCreator) raw.creator = raw.recordedCreator
  delete raw.recordedCreator
  if ('linkedClient' in raw) {
    raw.client = raw.linkedClient ?? raw.client
    delete raw.linkedClient
  }
  for (const k of [
    'members',
    'collaborators',
    'dependencies',
    'participants',
    'checklist',
    'coverage',
    'meetingLinks',
  ])
    if (typeof raw[k] === 'string') raw[k] = JSON.parse(raw[k])
  for (const k of ['archived', 'active', 'allDay']) if (k in raw) raw[k] = !!raw[k]
  if (Array.isArray(raw.checklist)) for (const item of raw.checklist) item.done = !!item.done
  return raw as Row
}
export async function read(db: D1Database, k: Kind, id: string) {
  const row = await db
    .prepare(select(k) + ' WHERE r.id=?')
    .bind(k, z.uuid().parse(id))
    .first()
  if (!row) fail(404, 'Record not found')
  return decode(row)
}
export async function snapshot(c: Ctx) {
  const limit = 250
  const pages = await c.env.DB.batch<Record<string, unknown>>(
    kinds.map((k) => c.env.DB.prepare(`${select(k)} ORDER BY r.rowid LIMIT ?`).bind(k, limit + 1)),
  )
  return c.json(
    Object.fromEntries(
      pages.map(({ results }, i) => [
        kinds[i],
        { items: results.slice(0, limit).map(decode), more: results.length > limit },
      ]),
    ),
  )
}
export async function list(c: Ctx) {
  const k = kind(c),
    { q, page: n, limit, order } = page.parse(c.req.query())
  const filters = ['1=1'],
    params: string[] = []
  if (q) {
    const fields =
      k === 'projects'
        ? [...searchFields[k], 'linkedClient', '(SELECT name FROM upstreams WHERE id=r.upstreamId)']
        : searchFields[k]
    filters.push(`(${fields.map((f) => `${f} LIKE ?`).join(' OR ')})`)
    params.push(...fields.map(() => `%${q}%`))
  }
  for (const key of [
    'status',
    'project',
    'assignee',
    'member',
    'priority',
    'projectType',
    'deliveryModel',
    'clientId',
    'salesChannel',
    'upstreamId',
  ]) {
    const val = c.req.query(key)
    if (val && key in schemas[k].shape) {
      filters.push(`${key}=?`)
      params.push(val)
    }
  }
  if (k === 'projects' && c.req.query('contractStatus')) {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: c.var.config.timezone }).format(
      Date.now(),
    )
    filters.push(`CASE WHEN contractStart IS NULL AND contractEnd IS NULL THEN 'Not Specified'
    WHEN contractStart>? THEN 'Upcoming' WHEN contractEnd<? THEN 'Expired'
    WHEN contractEnd<=date(?,?) THEN 'Expiring Soon' ELSE 'Active' END=?`)
    params.push(
      today,
      today,
      today,
      `+${c.var.config.contractExpiryDays} days`,
      z.enum(contractStates).parse(c.req.query('contractStatus')),
    )
  }
  const sort = c.req.query('sort') ?? ''
  const by = [...searchFields[k], 'id'].includes(sort) ? sort : 'rowid'
  const { results } = await c.env.DB.prepare(
    `${select(k)} WHERE ${filters.join(' AND ')} ORDER BY r.${by} ${order},r.id LIMIT ? OFFSET ?`,
  )
    .bind(k, ...params, limit + 1, (n - 1) * limit)
    .all()
  return c.json({ items: results.slice(0, limit).map(decode), more: results.length > limit })
}
function relations(db: D1Database, k: Kind, r: Row) {
  const writes: D1PreparedStatement[] = []
  for (const [target, key, t, f, value] of links)
    if (target === k) {
      writes.push(
        db.prepare(`DELETE FROM ${t} WHERE ${f}=?`).bind(r.id),
        db
          .prepare(`INSERT INTO ${t}(${f},${value}) SELECT ?,value FROM json_each(?)`)
          .bind(r.id, JSON.stringify(r[key])),
      )
    }
  if (k === 'tasks') {
    writes.push(
      db.prepare('DELETE FROM task_checklists WHERE task=?').bind(r.id),
      db
        .prepare(
          `INSERT INTO task_checklists(id,task,label,done,position) SELECT json_extract(value,'$.id'),?,json_extract(value,'$.label'),json_extract(value,'$.done'),key FROM json_each(?)`,
        )
        .bind(r.id, JSON.stringify(r.checklist?.map((i) => ({ ...i, id: uuid() })))),
    )
  }
  return writes
}
export async function authorize(c: Ctx, k: Kind, r?: Row, newProject?: string | null) {
  const projectId = newProject ?? r?.project
  const p = projectId ? await read(c.env.DB, 'projects', projectId) : undefined
  if (!allowed(c.var.me, k, r, p)) fail(403, 'You cannot modify this record')
  return p
}
function checkService(row: Row, old?: Row) {
  const periodChanged =
    !old || row.contractStart !== old.contractStart || row.contractEnd !== old.contractEnd
  if ((periodChanged || row.allocatedHours) && (!row.contractStart || !row.contractEnd))
    fail(400, 'Choose a service contract period.')
  if (
    row.coverage?.includes('Scheduled maintenance') !== !!row.frequency ||
    row.coverage?.includes('Hour-based support') !== !!row.allocatedHours
  )
    fail(400, 'Check the maintenance frequency and allocated hours for this coverage.')
}

export async function moveProject(c: Ctx) {
  admin(c)
  const db = c.env.DB
  const old = await read(db, 'projects', c.req.param('id')!)
  const fields = schemas.projects.shape
  const base = { version: z.int().positive(), projectType: fields.projectType }
  const input = z
    .discriminatedUnion('deliveryModel', [
      z.strictObject({ ...base, deliveryModel: z.literal('Project-based') }),
      z.strictObject({
        ...base,
        deliveryModel: z.literal('Recurring service'),
        contractStart: z.iso.date(),
        contractEnd: z.iso.date(),
        coverage: fields.coverage,
        serviceHours: fields.serviceHours,
        frequency: fields.frequency,
        allocatedHours: fields.allocatedHours,
      }),
    ])
    .parse(await body(c))
  if (old.archived || old.version !== input.version || old.deliveryModel === input.deliveryModel)
    fail(409, 'This record changed or is archived. Reopen it before moving.')
  if (
    old.originProject ||
    (await db.prepare('SELECT 1 FROM projects WHERE originProject=? LIMIT 1').bind(old.id).first())
  )
    fail(409, 'Linked maintenance and its original project must stay in their current tabs.')
  if (input.projectType !== old.projectType && !c.var.config.projectTypes.includes(input.projectType))
    fail(400, 'Choose a configured type.')
  const row = { ...schemas.projects.parse({ ...old, ...input }), id: old.id, version: old.version + 1 }
  const service = row.deliveryModel === 'Recurring service'
  if (service) checkService(row)
  const destination = service ? 'Recurring Services' : 'Projects'
  await db.batch([
    db
      .prepare(
        `UPDATE projects SET deliveryModel=?,projectType=?,contractStart=?,contractEnd=?,
      coverage=?,frequency=?,allocatedHours=?,serviceHours=?,
      version=CASE WHEN version=? AND archived=0 AND originProject IS NULL
      AND NOT EXISTS(SELECT 1 FROM projects WHERE originProject=?)
      THEN version+1 END WHERE id=?`,
      )
      .bind(
        row.deliveryModel,
        row.projectType,
        row.contractStart,
        row.contractEnd,
        JSON.stringify(row.coverage),
        row.frequency,
        row.allocatedHours,
        row.serviceHours,
        old.version,
        old.id,
        old.id,
      ),
    log(db, c.var.me.id, `Moved to ${destination}`, 'projects', old.id, old, row),
    ...notify(c, 'projects', row, people(row), `moved to ${destination}`),
  ])
  return c.json(row)
}
export async function promoteClient(c: Ctx) {
  admin(c)
  const db = c.env.DB
  const { version } = z.strictObject({ version: z.int().positive() }).parse(await body(c))
  const client = await read(db, 'clients', c.req.param('id')!)
  if (client.archived || client.version !== version) fail(409, 'Reopen the active client and try again.')
  if (client.promotedTo) fail(409, 'This client has already been promoted.')
  const company = schemas.upstreams.parse(client)
  if (await db.prepare('SELECT id FROM upstreams WHERE lower(name)=lower(?)').bind(company.name).first())
    fail(409, 'An upstream with this name already exists. Check active and archived upstreams.')
  const id = uuid()
  await db.batch([
    db
      .prepare(
        `INSERT INTO upstreams(id,name,contactPerson,phone,email,address,notes,logo)
      SELECT ?,name,contactPerson,phone,email,address,notes,logo FROM clients WHERE id=?`,
      )
      .bind(id, client.id),
    db
      .prepare(
        `UPDATE clients SET promotedTo=?,version=CASE WHEN version=? AND archived=0
      AND promotedTo IS NULL THEN version+1 END WHERE id=?`,
      )
      .bind(id, version, client.id),
    log(db, c.var.me.id, 'Promoted to upstream', 'clients', client.id, client, {
      ...client,
      version: version + 1,
      promotedTo: id,
    }),
    log(db, c.var.me.id, 'Created from client', 'upstreams', id, undefined, {
      ...company,
      id,
      version: 1,
      clientId: client.id,
    }),
  ])
  return c.json({ id }, 201)
}
export async function save(c: Ctx, moveOnly = false) {
  const k = kind(c),
    db = c.env.DB,
    me = c.var.me
  const company = k === 'clients' || k === 'upstreams'
  const form =
    company && c.req.header('Content-Type')?.startsWith('multipart/form-data')
      ? await multipart(c)
      : null
  let raw = form
    ? z
        .record(z.string(), z.unknown())
        .parse(await new Response(z.string().parse(form.data)).json().catch(() => null))
    : await body(c)
  const old = c.req.param('id') ? await read(db, k, c.req.param('id')!) : undefined
  if (moveOnly) {
    if (!old || old.archived) fail(409, 'Record is no longer active')
    const version = z.int().positive()
    const patch =
      k === 'tasks' && 'checklist' in raw
        ? z.object({ version, checklist: schemas.tasks.shape.checklist }).strict().parse(raw)
        : k === 'tasks' && 'status' in raw
          ? z.object({ version, status: schemas.tasks.shape.status }).strict().parse(raw)
          : z
              .object({
                version,
                start: z.string(),
                end: z.string(),
                ...(k === 'schedules' ? { allDay: z.boolean() } : {}),
              })
              .strict()
              .parse(raw)
    raw = { ...old, ...patch }
  }
  if (company && !('logo' in raw)) raw.logo = old?.logo
  const removing = old && !old.archived && raw.archived === true
  const restoringUser = k === 'users' && old?.archived && raw.archived === false
  if (k === 'users' && old?.archived && !restoringUser)
    fail(409, 'Restore this account before editing it.')
  if (removing && form) fail(400, 'Remove the record separately from uploading a logo.')
  const data = parseRecord(
    k,
    removing || restoringUser
      ? { ...old, archived: !!removing, ...(k === 'users' ? { active: false } : {}) }
      : k === 'projects'
        ? {
            projectType:
              old?.projectType ??
              (c.var.config.projectTypes.includes('Other') ? 'Other' : c.var.config.projectTypes[0]),
            deliveryModel: old?.deliveryModel,
            contractStart: old?.contractStart,
            contractEnd: old?.contractEnd,
            client: old?.client,
            clientId: old?.clientId,
            salesChannel: old?.salesChannel,
            upstreamId: old?.upstreamId,
            quotationNumber: old?.quotationNumber,
            poNumber: old?.poNumber,
            customerPic: old?.customerPic,
            serviceHours: old?.serviceHours,
            originProject: old?.originProject,
            coverage: old?.coverage,
            frequency: old?.frequency,
            allocatedHours: old?.allocatedHours,
            ...raw,
          }
        : k === 'schedules'
          ? { minutes: old?.minutes, meetingLinks: old?.meetingLinks, ...raw }
          : k === 'users'
            ? { superior: old?.superior, ...raw }
            : raw,
  )
  if ('meetingLinks' in data && c.var.androidKey && data.minutes !== (old?.minutes ?? ''))
    fail(403, 'Edit meeting minutes on the web.')
  if ('meetingLinks' in data && !data.archived) {
    if (
      old &&
      data.minutes !== old.minutes &&
      (await db.prepare('SELECT 1 FROM meeting_minutes WHERE event=? LIMIT 1').bind(old.id).first())
    )
      fail(409, 'Edit the shared document in Minutes of Meeting.')
    if (
      old?.status === 'Completed' &&
      data.status === 'Completed' &&
      (data.start !== old.start || data.end !== old.end)
    )
      data.status = 'Scheduled'
    data.status = eventStatus(data, new Date().toISOString())
  }
  const id = old?.id ?? uuid()
  const row: Row = { ...data, id, version: (old?.version ?? 0) + 1 }
  const parent = await authorize(c, k, old, old ? undefined : row.project)
  if (k === 'users' && row.superior === id) fail(400, 'Choose another reporting superior')
  if (
    k === 'projects' &&
    row.projectType !== old?.projectType &&
    !c.var.config.projectTypes.includes(row.projectType!)
  )
    fail(400, 'Choose a configured project type')
  if (old && raw.version !== old.version) fail(409, 'This record has changed. Reopen it and try again.')
  if (
    moveOnly &&
    k === 'tasks' &&
    (row.checklist?.length !== old?.checklist?.length ||
      row.checklist?.some((item, i) => item.label !== old?.checklist?.[i]?.label))
  )
    fail(400, 'Edit checklist text in the task form.')
  if (!old && row.archived) fail(400, 'Cannot create a deleted record.')
  if (removing && (k === 'users' || me.role !== 'Administrator') && !canDelete(me, k, old, parent))
    fail(403, 'Only the original creator with edit access can delete this record.')
  if (k === 'users' && old?.id === me.id && (!row.active || row.role !== old.role))
    fail(403, 'You cannot disable or change your own access.')
  if (company && row.logo && row.logo !== old?.logo) fail(400, 'Upload an image to change the logo')
  if (form && !c.var.config.enableUploads) fail(403, 'Uploads disabled')
  const logo = form && (await logoAttachment(c, form.logo))
  if (onsiteDuty(k, row) && !row.archived && row.status !== 'Cancelled') {
    const newVisit = !old || !onsiteDuty(k, old)
    if (row.project && (newVisit || row.project !== old?.project || row.client !== old?.client)) {
      const project = await read(db, 'projects', row.project)
      if (project.archived || !project.client || (k === 'availability' && row.client !== project.client))
        fail(400, 'Choose an active project for this client')
      if (project.clientId && (await read(db, 'clients', project.clientId)).archived)
        fail(409, 'Choose an active client')
    } else if (k === 'schedules' && !row.project && (newVisit || old?.project)) {
      fail(400, 'Choose a client and project for the visit')
    }
  }
  if (k === 'schedules' && !row.archived && row.status !== 'Cancelled') {
    if (
      row.type !== 'Onsite Visit' &&
      row.project &&
      row.project !== old?.project &&
      (await read(db, 'projects', row.project)).archived
    )
      fail(409, 'Choose an active project')
    if (row.task && (row.task !== old?.task || row.project !== old?.project || row.type !== old?.type)) {
      const task = await read(db, 'tasks', row.task)
      if (task.archived || task.project !== row.project)
        fail(400, 'Choose an active task in the selected project')
    }
  }
  if (k === 'schedules' && row.type === 'Onsite Visit' && !row.archived && row.status !== 'Cancelled') {
    if (!row.location && (old?.type !== 'Onsite Visit' || old.location))
      fail(400, 'Enter a visit destination')
  }
  if (!removing && !restoringUser) {
    const assigned = (r: Row) =>
      [...people(r), r.organizer, r.superior].filter((id): id is string => !!id)
    const previous = new Set(old ? assigned(old) : [])
    for (const key of ['assignee', 'owner', 'organizer', 'member', 'backup'] as const) {
      if (row[key] && row[key] !== old?.[key]) previous.delete(row[key])
    }
    const added = [...new Set(assigned(row).filter((id) => !previous.has(id)))]
    if (
      added.length &&
      (await db
        .prepare('SELECT count(*) FROM users WHERE active=1 AND id IN (SELECT value FROM json_each(?))')
        .bind(JSON.stringify(added))
        .first('count(*)')) !== added.length
    )
      fail(409, 'An assigned person is unavailable. Refresh and choose active members.')
  }
  if (k === 'projects') {
    if (old && (row.deliveryModel !== old.deliveryModel || row.originProject !== old.originProject))
      fail(
        400,
        'Use the administrator Move action to correct a classification. Maintenance links cannot be changed.',
      )
    if (row.deliveryModel === 'Recurring service') {
      checkService(row, old)
      if (row.originProject && !old) {
        const origin = await read(db, 'projects', row.originProject)
        await authorize(c, 'projects', origin)
        if (
          origin.archived ||
          origin.status !== 'Completed' ||
          origin.deliveryModel !== 'Project-based' ||
          origin.clientId !== row.clientId
        )
          fail(400, 'Choose a completed project for this client.')
      }
    } else if (
      row.originProject ||
      (row.coverage?.length && JSON.stringify(row.coverage) !== JSON.stringify(old?.coverage)) ||
      (row.frequency && row.frequency !== old?.frequency) ||
      (row.allocatedHours && row.allocatedHours !== old?.allocatedHours)
    )
      fail(400, 'Coverage and origin apply to recurring services only.')
    if (
      old &&
      old.clientId !== row.clientId &&
      (old.originProject ||
        (await db.prepare('SELECT 1 FROM projects WHERE originProject=? LIMIT 1').bind(old.id).first()))
    )
      fail(409, 'Linked projects and services must keep the same client.')
    if (row.deliveryModel !== 'Recurring service' && row.serviceHours !== (old?.serviceHours ?? ''))
      fail(400, 'Service hours apply to recurring services only')
    if (row.salesChannel === null && old?.salesChannel !== null) fail(400, 'Choose a sales channel')
    if (!row.clientId && (!old || old.clientId)) fail(400, 'Choose an end client for the project')
    if (row.clientId) {
      const client = await read(db, 'clients', row.clientId)
      if (client.archived && old?.clientId !== client.id) fail(409, 'Choose an active client')
      row.client = client.name
    }
    if (
      row.upstreamId &&
      row.upstreamId !== old?.upstreamId &&
      (await read(db, 'upstreams', row.upstreamId)).archived
    )
      fail(409, 'Choose an active upstream company')
  }
  if (me.role !== 'Administrator') {
    if (
      row.status === 'Cancelled' &&
      old?.status !== 'Cancelled' &&
      !(k === 'schedules' && old?.organizer === me.id)
    )
      fail(403, 'Only administrators can cancel')
    if (
      (k === 'availability' && row.member !== me.id) ||
      (k === 'schedules' && row.organizer !== me.id) ||
      (k === 'projects' && row.owner !== (old?.owner ?? me.id))
    )
      fail(403, 'Ownership cannot be transferred')
    if (k === 'milestones' && old && row.project !== old.project)
      await authorize(c, k, undefined, row.project)
  }
  if (
    k === 'standby' &&
    !c.var.config.standbyCategories.includes(row.category!) &&
    old?.category !== row.category
  )
    fail(400, 'Unknown standby category')
  if (k === 'tasks' || k === 'standby') row.creator = old?.creator ?? me.id
  const scalar: Record<string, unknown> = Object.fromEntries(
    Object.entries(data).filter(([, v]) => !Array.isArray(v)),
  )
  if (logo) scalar.logo = row.logo = logo.id
  if (old?.promotedTo) row.promotedTo = old.promotedTo
  if (k === 'schedules') scalar.meetingLinks = JSON.stringify(row.meetingLinks)
  if (k === 'projects') {
    scalar.client = row.client
    // Project forms omit inactive service terms. Retain them for a later correction.
    if (old && row.deliveryModel === 'Project-based') {
      row.coverage = old.coverage
      scalar.frequency = row.frequency = old.frequency
      scalar.allocatedHours = row.allocatedHours = old.allocatedHours
    }
    scalar.coverage = JSON.stringify(row.coverage)
  }
  if (k === 'users' && !old) scalar.password = hashPassword(password.parse(raw.password))
  if (row.creator) scalar.creator = row.creator
  const keys = Object.keys(scalar).map((key) => `"${key}"`),
    values = Object.values(scalar).map((v) => (typeof v === 'boolean' ? +v : v))
  // A stale version violates NOT NULL, rolling back the entire D1 batch including child rows.
  const write = old
    ? db
        .prepare(
          `UPDATE ${table(k)} SET ${keys.map((f) => f + '=?')},version=CASE WHEN version=? THEN version+1 END WHERE id=?`,
        )
        .bind(...values, old.version, id)
    : db
        .prepare(
          `INSERT INTO ${table(k)}(id,${keys}) VALUES(${
            row.originProject
              ? `CASE WHEN EXISTS(
          SELECT 1 FROM projects WHERE id=? AND deliveryModel='Project-based' AND archived=0 AND status='Completed' AND clientId IS ?
        ) THEN ? END`
              : '?'
          },${keys.map(() => '?')})`,
        )
        .bind(...(row.originProject ? [row.originProject, row.clientId] : []), id, ...values)
  const action = old
    ? row.archived
      ? k === 'users'
        ? 'Deleted'
        : 'Archived'
      : old.archived
        ? 'Restored'
        : 'Updated'
    : 'Created'
  // Room URLs may contain embedded passcodes. Only keep provider names in history.
  function audit(record?: Row) {
    if (!record?.meetingLinks) return record
    const rooms = splitMeeting(record.description, record.location, record.meetingLinks)
    const redact = (text: string) =>
      text
        .replace(/((?:passcode|password|kode sandi|kata sandi)[*_]*\s*:)[^\r\n]*/gi, '$1 [redacted]')
        .replace(/([?&](?:amp;)?(?:pwd|signature|muid|token|tk)=)[^&\s)]+/gi, '$1[redacted]')
    return {
      ...record,
      description: redact(rooms.description),
      location: redact(rooms.location),
      meetingLinks: rooms.meetingLinks.map(meetingProvider),
    }
  }
  const duties = await syncDuty(c, k, row, old)
  const writes = [
    write,
    ...(removing ? [] : relations(db, k, row)),
    log(db, me.id, action, k, id, audit(old), audit(row)),
    ...duties,
  ]
  if (logo) {
    await logo.store()
    writes.unshift(logo.insert)
  }
  if (company && old?.logo && old.logo !== row.logo)
    writes.push(
      db
        .prepare(
          `UPDATE attachments SET deleted=1 WHERE id=?1 AND branding=0
      AND NOT EXISTS(SELECT 1 FROM clients WHERE logo=?1)
      AND NOT EXISTS(SELECT 1 FROM upstreams WHERE logo=?1)`,
        )
        .bind(old.logo),
    )
  if (
    k === 'standby' &&
    (!old ||
      old.archived !== row.archived ||
      old.member !== row.member ||
      old.start !== row.start ||
      old.end !== row.end)
  ) {
    if (old && !old.archived) writes.push(reopenCoverage(c, old))
    if (!row.archived) writes.push(reopenCoverage(c, row))
  }
  if (k === 'tasks' && !old && raw.followUpOf) {
    const source = z.object({ id: z.uuid(), version: z.int().positive() }).parse(raw.followUpOf)
    const activity = await ownedDaily(c, source.id)
    if (activity.task || activity.project !== row.project || activity.version !== source.version)
      fail(409, 'Check the original activity and keep its project when creating the task.')
    writes.push(
      db
        .prepare(
          'UPDATE daily_activities SET task=?,version=CASE WHEN version=? AND archived=0 AND task IS NULL THEN version+1 END WHERE id=?',
        )
        .bind(id, source.version, activity.id),
      log(db, me.id, 'Linked follow-up task', 'daily', activity.id, activity, {
        ...activity,
        task: id,
        version: source.version + 1,
      }),
      reopen(db, activity),
    )
  }
  if (old && k === 'projects' && old.projectType !== row.projectType)
    writes.push(
      log(
        db,
        me.id,
        'Changed project type',
        k,
        id,
        { projectType: old.projectType },
        { projectType: row.projectType },
      ),
    )
  if (!old && row.originProject)
    writes.push(
      log(db, me.id, 'Started maintenance', 'projects', row.originProject, undefined, {
        service: id,
        name: row.name,
      }),
    )
  if (k === 'users' && old && (!row.active || old.role !== row.role))
    writes.push(db.prepare('DELETE FROM sessions WHERE user=?').bind(id))
  if (k === 'users') {
    if (old && (old.team !== row.team || old.superior !== row.superior || old.role !== row.role))
      writes.push(
        ...notify(c, k, row, [row.id], 'updated your team, reporting or access details', 'assignment'),
      )
    if (row.superior && old?.superior !== row.superior)
      writes.push(
        ...notify(c, k, row, [row.superior], 'assigned you as reporting superior for', 'assignment'),
      )
    if (old?.superior && old.superior !== row.superior)
      writes.push(...notify(c, k, row, [old.superior], 'changed the reporting superior for'))
  }
  if (['projects', 'tasks', 'schedules', 'standby', 'availability', 'milestones'].includes(k)) {
    const content = (v?: Row) =>
      [v?.description, v?.notes, v?.minutes, ...(v?.checklist ?? []).map((item) => item.label)].join(
        '\n',
      )
    const tags = await mentioned(c, content(row), content(old))
    writes.push(...notify(c, k, row, tags, 'mentioned you', 'mention'))
    const involved = (v: Row) => new Set([...people(v), ...(v.organizer ? [v.organizer] : [])])
    const current = involved(row)
    const previous = old ? involved(old) : new Set<string>()
    if (k === 'milestones') {
      for (const id of people(await read(db, 'projects', row.project!))) current.add(id)
      if (old) {
        const prior =
          old.project === row.project ? current : people(await read(db, 'projects', old.project!))
        for (const id of prior) previous.add(id)
      }
    }
    const added = [...current].filter(
      (id) =>
        !tags.includes(id) &&
        (!previous.has(id) ||
          (row.assignee === id && old?.assignee !== id) ||
          (row.owner === id && old?.owner !== id)),
    )
    const removed = [...previous].filter((id) => !current.has(id) && !tags.includes(id))
    const recipients = [...current, ...(row.creator ? [row.creator] : [])].filter(
      (id) => !tags.includes(id) && !added.includes(id) && !removed.includes(id),
    )
    const invitation =
      k === 'milestones'
        ? 'added a milestone'
        : row.type === 'Onsite Visit'
          ? 'planned a visit'
          : k === 'schedules'
            ? 'invited you'
            : 'assigned you'
    const change = row.archived
      ? 'archived'
      : old?.archived
        ? 'restored'
        : old && row.status !== old.status
          ? `changed status to ${row.status}`
          : 'updated'
    writes.push(
      ...notify(c, k, row, added, invitation, 'assignment'),
      ...notify(c, k, row, removed, 'removed you from'),
      ...notify(c, k, row, recipients, change),
    )
  }
  await db.batch(writes)
  if (moveOnly) {
    if (duties.length) c.header('X-Duty-Changed', '1')
    const { version, status, start, end, checklist, allDay } = row
    const delta = { kind: k, id, version, end }
    if (k === 'tasks')
      return c.json({ ...delta, start, status, done: checklist?.map((item) => item.done) })
    if (k === 'schedules') return c.json({ ...delta, start, status, allDay })
    return c.json(k === 'milestones' ? delta : { ...delta, start })
  }
  return c.json(row, old ? 200 : 201)
}
