import { inboxFilters, people, type Kind } from '@ops/shared'
import { Buffer } from 'node:buffer'
import { z } from 'zod'
import { admin, body, fail, log, multipart, page, uuid, storeFile, type Ctx } from './core'
import { authorize, kind, read } from './records'
import { mentioned, notify } from './notifications'
import {
  autoRevision,
  documentMime,
  fileModified,
  metadata,
  revision,
  validateUpload,
} from './documents'
import { ownedDaily } from './daily'
import { activeAlertCount } from './alertConfig'
import { renewalFile } from './renewals'
import { dayBounds, reopen } from './reports'
import { requirePermanent, rights, uploadPolicy, shareWrites } from './documentAccess'

export async function projectCounts(c: Ctx) {
  const counts = await c.env.DB.prepare(
    `SELECT
      (SELECT count(*) FROM daily_activities WHERE project=?1 AND archived=0) Activities,
      (SELECT count(*) FROM tasks WHERE project=?1 AND archived=0) Tasks,
      (${activeAlertCount} AND a.project=?1) Alerts,
      (SELECT count(*) FROM task_comments WHERE project=?1) Comments,
      (SELECT count(*) FROM attachments WHERE project=?1 AND deleted=0) Documents
     FROM projects WHERE id=?1`,
  )
    .bind(z.uuid().parse(c.req.param('id')))
    .first()
  if (!counts) fail(404, 'Project not found')
  return c.json(counts)
}

export async function activity(c: Ctx) {
  const { q, page: n, limit } = page.parse(c.req.query())
  const where: string[] = ['1=1'],
    args: string[] = []
  if (c.req.query('audit') === 'true') admin(c)
  else where.push("private=0 AND NOT (kind='projects' AND lower(action) LIKE '%document%')")
  if (c.req.query('date')) {
    const date = z.iso.date().parse(c.req.query('date'))
    const { start, end } = dayBounds(date, c.var.config.timezone)
    where.push('private IN (0,1) AND createdAt>=? AND createdAt<?')
    args.push(start, end)
  }
  if (q) {
    where.push("(action||kind||entity||coalesce(after,'')||coalesce(before,'')) LIKE ?")
    args.push('%' + q + '%')
  }
  for (const key of ['kind', 'entity', 'actor']) {
    const val = c.req.query(key)
    if (val) {
      where.push(`${key}=?`)
      args.push(val)
    }
  }
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM activity_logs WHERE ${where.join(' AND ')} ORDER BY createdAt DESC,rowid DESC LIMIT ? OFFSET ?`,
  )
    .bind(...args, limit + 1, (n - 1) * limit)
    .all()
  return c.json({ items: results.slice(0, limit), more: results.length > limit })
}
export async function inbox(c: Ctx) {
  const { page: n, limit } = page.parse(c.req.query())
  const filter = z.enum(inboxFilters).default('All').parse(c.req.query('filter'))
  const db = c.env.DB,
    user = c.var.me.id
  const unread = db
    .prepare('SELECT count(*) unread FROM notifications WHERE user=? AND seen=0')
    .bind(user)
  if (c.req.query('view') === 'count') return c.json(await unread.first())
  const [rows, count] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT id,kind,entity,text,createdAt,seen,dedup,
         CASE WHEN kind='alerts' AND text LIKE 'P_ monitoring alert · % · '||substr(entity,1,8)
           THEN (SELECT s.name FROM alerts a JOIN alert_sources s ON s.id=a.integration WHERE a.id=n.entity)
         END AS legacySource
         FROM notifications n WHERE user=?1 AND (?2='All' OR (?2='Unread' AND seen=0)
           OR (?2='Mentions' AND dedup LIKE 'mention:%'))
         ORDER BY createdAt DESC,rowid DESC LIMIT ?3 OFFSET ?4`,
      )
      .bind(user, filter, limit + 1, (n - 1) * limit),
    unread,
  ])
  return c.json({
    items: rows.results.slice(0, limit).map(({ dedup, legacySource, ...row }) => {
      if (legacySource) {
        const [severity, route] = String(row.text).split(' · ')
        row.text = `${severity.split(' ')[0]} · ${legacySource} · ${route}`
      }
      const parts = String(dedup ?? '').split(':')
      const [type, detail, target] = parts
      const personal = ['mention', 'comment', 'assignment', 'report', 'update'].includes(type)
      return {
        ...row,
        document: type === 'document' ? detail : undefined,
        category: personal ? type : type === 'document' ? 'update' : dedup ? 'reminder' : 'update',
        actor: personal ? parts.at(-2) : undefined,
        comment: type === 'comment' || (type === 'mention' && detail === 'comment'),
        activity: type === 'mention' && detail === 'activity' ? target : undefined,
        review: type === 'report' && detail === 'submit' ? target : undefined,
      }
    }),
    more: rows.results.length > limit,
    ...count.results[0],
  })
}
export async function mark(c: Ctx) {
  const id = z.union([z.uuid(), z.literal('all')]).parse(c.req.param('id'))
  await c.env.DB.prepare("UPDATE notifications SET seen=1 WHERE user=? AND (id=? OR ?='all')")
    .bind(c.var.me.id, id, id)
    .run()
  return c.json({ ok: true })
}
const column = (k: Kind) => z.enum(['tasks', 'projects', 'users', 'schedules']).parse(k).slice(0, -1)
export async function details(c: Ctx) {
  const k = kind(c),
    id = z.uuid().parse(c.req.param('id')),
    col = column(k)
  const { page: n, limit } = page.parse(c.req.query())
  const db = c.env.DB
  const [files, comments] = await db.batch([
    db
      .prepare(
        `SELECT id,name,mime,size,actor,createdAt FROM attachments WHERE ${col}=? AND project IS NULL AND deleted=0 ORDER BY createdAt DESC,rowid DESC LIMIT ? OFFSET ?`,
      )
      .bind(id, limit + 1, (n - 1) * limit),
    db
      .prepare(
        `SELECT * FROM task_comments WHERE ${k === 'users' ? 'actor' : col}=? ORDER BY createdAt DESC,rowid DESC LIMIT ? OFFSET ?`,
      )
      .bind(id, limit + 1, (n - 1) * limit),
  ])
  return c.json({
    files: files.results.slice(0, limit),
    comments: k === 'users' ? [] : comments.results.slice(0, limit),
    more:
      c.req.query('section') === 'files'
        ? files.results.length > limit
        : c.req.query('section') === 'discussion'
          ? comments.results.length > limit
          : files.results.length > limit || (k !== 'users' && comments.results.length > limit),
  })
}
export async function comment(c: Ctx) {
  const k = z.enum(['tasks', 'projects', 'schedules']).parse(kind(c)),
    db = c.env.DB
  const r = await read(db, k, c.req.param('id')!)
  if (r.archived) fail(409, 'Archived record')
  const text = z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .parse((await body(c)).text)
  const ids = await mentioned(c, text)
  const commentId = uuid()
  const targets = [...people(r)]
  if (r.organizer && !targets.includes(r.organizer)) targets.push(r.organizer)
  if (r.creator) targets.push(r.creator)
  await db.batch([
    db
      .prepare(`INSERT INTO task_comments(id,${column(k)},actor,text) VALUES(?,?,?,?)`)
      .bind(commentId, r.id, c.var.me.id, text),
    log(db, c.var.me.id, 'Commented', k, r.id, undefined, { text }),
    ...notify(c, k, r, ids, 'mentioned you in a comment', 'mention:comment'),
    ...notify(
      c,
      k,
      r,
      targets.filter((id) => !ids.includes(id)),
      'commented',
      'comment',
    ),
  ])
  return c.json({ ok: true }, 201)
}
async function fileAccess(c: Ctx, k: Kind | 'daily', id: string) {
  if (k === 'daily') return ownedDaily(c, id)
  const row = await read(c.env.DB, k, id)
  if (k === 'projects' && row.archived) fail(409, 'Archived project')
  if (k === 'schedules' && row.archived) fail(409, 'Archived event')
  if (k === 'users') {
    if (id !== c.var.me.id) admin(c)
    if (row.archived) fail(409, 'Archived account')
  } else await authorize(c, k, row)
}
export async function chooseAvatar(c: Ctx) {
  const id = z.uuid().parse(c.req.param('id'))
  const { photo, version } = z
    .object({ photo: z.uuid(), version: z.int().positive() })
    .strict()
    .parse(await body(c))
  const db = c.env.DB
  if (id !== c.var.me.id) admin(c)
  const user = await read(db, 'users', id)
  if (user.archived || user.version !== version) fail(409, 'Profile changed. Refresh and try again.')
  const image = await db
    .prepare(
      `SELECT version FROM attachments WHERE id=? AND user=? AND deleted=0 AND mime IN ('image/png','image/jpeg')`,
    )
    .bind(photo, id)
    .first<{ version: number }>()
  if (!image) fail(404, 'Profile photo not found')
  if (photo === user.avatar) return c.json({ ok: true })
  await db.batch([
    db
      .prepare(
        'UPDATE users SET version=CASE WHEN version=? AND archived=0 THEN version+1 END WHERE id=?',
      )
      .bind(version, id),
    db
      .prepare(
        `UPDATE attachments SET updatedAt=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updatedBy=?,
      version=CASE WHEN version=? AND deleted=0 AND user=? THEN version+1 END WHERE id=?`,
      )
      .bind(c.var.me.id, image.version, id, photo),
    log(
      db,
      c.var.me.id,
      'Changed profile photo',
      'users',
      id,
      { avatar: user.avatar },
      { avatar: photo },
    ),
  ])
  return c.json({ ok: true })
}
export async function upload(c: Ctx) {
  const k = c.req.param('kind') === 'daily' ? 'daily' : kind(c),
    col = k === 'daily' ? 'activity' : column(k),
    id = z.uuid().parse(c.req.param('id')),
    db = c.env.DB
  const activity = k === 'projects' ? undefined : await fileAccess(c, k, id)
  const input = await multipart(c)
  const file = input.file
  validateUpload(c, file)
  const modifiedAt = k === 'projects' ? fileModified(input.modifiedAt) : null
  if (k === 'projects') {
    const revised = await autoRevision(c, id, file, modifiedAt)
    if (revised) return revised
    await fileAccess(c, k, id)
  }
  const categories = c.var.config.documentCategories
  const meta =
    k === 'projects'
      ? metadata(c, {
          title: input.title ?? file.name,
          description: input.description,
          category: input.category ?? (categories.includes('Other') ? 'Other' : categories[0]),
        })
      : { title: '', category: 'Other', description: '' }
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  const prefix = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  const mime =
    k !== 'users'
      ? await documentMime(file)
      : prefix.startsWith('89504e470d0a1a0a')
        ? 'image/png'
        : prefix.startsWith('ffd8ff')
          ? 'image/jpeg'
          : ''
  if (!mime || (k === 'users' && !mime.startsWith('image/')))
    fail(400, 'Use PNG, JPEG or PDF documents; avatars must be images')
  const key = uuid(),
    actor = c.var.me.id
  const policy = k === 'projects' ? uploadPolicy(c, meta.category, input.sharing) : undefined
  await storeFile(c.env, key, file, mime)
  await db.batch([
    ...(activity
      ? [
          reopen(db, activity),
          db
            .prepare(
              'UPDATE daily_activities SET version=CASE WHEN archived=0 AND version=? THEN version END WHERE id=?',
            )
            .bind(activity.version, id),
        ]
      : []),
    db
      .prepare(
        `INSERT INTO attachments(id,${col},actor,name,mime,size,title,category,description,updatedAt,modifiedAt,visibility)
         VALUES(?1,?2,?3,?4,?5,${
           k === 'projects'
             ? `CASE WHEN NOT EXISTS(
           SELECT 1 FROM attachments WHERE project=?2 AND name=?4 COLLATE NOCASE AND deleted=0
         ) THEN ?6 END`
             : '?6'
         },?7,?8,?9,strftime('%Y-%m-%dT%H:%M:%fZ','now'),?10,?11)`,
      )
      .bind(
        key,
        id,
        actor,
        file.name,
        mime,
        file.size,
        meta.title,
        meta.category,
        meta.description,
        modifiedAt,
        policy?.visibility ?? 'Workspace',
      ),
    ...(policy ? shareWrites(c, key, policy) : []),
    log(
      db,
      actor,
      k === 'projects' ? 'Uploaded document' : 'Uploaded file',
      k,
      id,
      undefined,
      {
        key,
        name: file.name,
        mime,
        size: file.size,
        ...meta,
        policy,
      },
      !!policy,
    ),
  ])
  return c.json({ id: key }, 201)
}
export async function file(c: Ctx) {
  const key = z.uuid().parse(c.req.param('key')),
    db = c.env.DB
  const row = await db.prepare('SELECT * FROM attachments WHERE id=? AND deleted=0').bind(key).first<{
    renewal: string | null
    schedule: string | null
    user: string
    project: string
    task: string
    activity: string
    mime: string
    name: string
    actor: string
    objectKey: string | null
    version: number
  }>()
  if (!row) fail(404, 'File not found')
  const permission = row.project ? await rights(c, key) : undefined
  const temporary =
    permission?.access === 'temporary' && c.req.method === 'POST' && !c.req.param('revision')
  if (permission && !temporary) {
    requirePermanent(permission, c.req.method === 'DELETE')
    if (c.req.method === 'DELETE' && permission.visibility === 'Restricted') admin(c)
  }
  if (row.renewal) {
    const result = await renewalFile(c, row.renewal, key)
    if (result) return result
  }
  if (c.req.method === 'DELETE') {
    if (c.var.config.logo === key) fail(409, 'Change the workspace logo before removing this file')
    if (
      row.schedule &&
      (await db
        .prepare(
          `SELECT 1 FROM meeting_minutes m,json_each(m.document,'$.files') f
      WHERE m.event=? AND json_extract(f.value,'$.id')=? LIMIT 1`,
        )
        .bind(row.schedule, key)
        .first())
    )
      fail(409, 'This file is used in meeting minutes.')
    if (!row.schedule && !row.activity && !row.user && !row.task && !row.project)
      fail(409, 'Manage this logo in the directory.')
    const k = row.schedule
        ? 'schedules'
        : row.activity
          ? 'daily'
          : row.user
            ? 'users'
            : row.task
              ? 'tasks'
              : 'projects',
      id = row.schedule || row.activity || row.user || row.task || row.project
    if (!row.activity && row.actor !== c.var.me.id) admin(c)
    const activity = await fileAccess(c, k, id)
    const version = z.coerce.number().int().positive().default(row.version).parse(c.req.query('version'))
    await db.batch([
      ...(activity
        ? [
            db
              .prepare(
                'UPDATE daily_activities SET version=CASE WHEN archived=0 AND version=? THEN version END WHERE id=?',
              )
              .bind(activity.version, id),
            reopen(db, activity),
          ]
        : []),
      db
        .prepare(
          'UPDATE attachments SET deleted=1,version=CASE WHEN version=? AND deleted=0 AND accessVersion=? THEN version+1 END WHERE id=?',
        )
        .bind(version, permission?.accessVersion ?? 1, key),
      log(
        db,
        c.var.me.id,
        row.project ? 'Removed document' : 'Removed file',
        k,
        id,
        row.project ? row : { key, name: row.name },
        undefined,
        !!row.project,
      ),
    ])
    return c.json({ ok: true })
  }
  if (c.req.param('revision')) {
    const previous = await revision(c, key)
    row.objectKey = previous.key
    row.mime = previous.doc.mime
    row.name = previous.doc.name
  }
  const source = row.objectKey ?? key
  if (c.req.method === 'GET' && c.req.query('thumbnail') === '1' && row.mime.startsWith('image/')) {
    const thumb = await c.env.FILES.get('thumb/' + source)
    if (thumb)
      return new Response(thumb.body, {
        headers: {
          'Content-Type': 'image/webp',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      })
  }
  if (c.req.method === 'POST') {
    if (!temporary && !row.mime.startsWith('application/'))
      fail(409, 'File changed. Reopen the preview.')
    z.strictObject({}).parse(await body(c))
  } else if (row.mime === 'application/pdf' && c.req.query('preview'))
    fail(400, 'Open this PDF in the workspace viewer')
  const object = await c.env.FILES.get(source)
  if (!object) fail(404, 'Object missing')
  if (permission) {
    if (temporary && (permission.expires ?? 0) <= Date.now()) fail(403, 'Preview expired')
    const preview = c.req.method === 'POST' || c.req.query('preview') === '1'
    await log(
      db,
      c.var.me.id,
      preview ? 'Previewed document' : 'Downloaded document',
      'projects',
      row.project,
      undefined,
      {
        id: key,
        version: Number(c.req.param('revision') ?? row.version),
        temporary,
      },
      true,
    ).run()
  }
  if (c.req.method === 'POST') {
    const packets = object.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          for (let i = 0; i < chunk.length; i += 49152) {
            const data = Buffer.from(chunk.subarray(i, i + 49152)).toString('base64')
            controller.enqueue(Buffer.from(`"${data}"\n`))
          }
        },
      }),
    )
    return new Response(packets, {
      headers: {
        'Content-Type': 'application/vnd.ops.transfer',
        'X-Document-Bytes': String(object.size),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    })
  }
  const inline =
    row.mime.startsWith('image/') && (c.req.query('preview') === '1' || c.req.query('thumbnail') === '1')
  return new Response(object.body, {
    headers: {
      'Content-Type': row.mime,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(row.name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  })
}
