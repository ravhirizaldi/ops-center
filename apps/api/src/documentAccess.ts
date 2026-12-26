import { categoryAccess, sharing, type ProjectDocument, type Sharing } from '@ops/shared'
import { z } from 'zod'
import { admin, body, fail, log, uuid, type Ctx } from './core'

const hour = 3600000
// Use the same effective rights for gallery results, direct links and writes.
export const accessQuery = `WITH rights AS (
  SELECT a.*,a.rowid AS seq,p.archived AS projectArchived,
    CASE WHEN ?2 THEN 'manager'
      WHEN a.visibility='Restricted' THEN s.permission
      WHEN a.visibility IN ('Project members','Workspace') AND
        (p.owner=?1 OR EXISTS(SELECT 1 FROM project_members WHERE project=p.id AND user=?1)) THEN 'contributor'
      WHEN a.visibility='Workspace' THEN 'viewer' END AS permanent,
    r.status AS decision,r.expires AS untilTime
  FROM attachments a JOIN projects p ON p.id=a.project
  LEFT JOIN document_shares s ON s.attachment=a.id AND s.user=?1
  LEFT JOIN document_requests r ON r.id=(SELECT id FROM document_requests
    WHERE attachment=a.id AND user=?1 ORDER BY requested DESC,rowid DESC LIMIT 1)
  WHERE a.deleted=0
), visible AS (
  SELECT *,coalesce(permanent,CASE WHEN untilTime>?3 AND decision='approved' THEN 'temporary'
    WHEN untilTime>?3 AND decision='pending' THEN 'pending' ELSE 'locked' END) AS access
  FROM rights
)`
export const accessArgs = (c: Ctx) => [c.var.me.id, +(c.var.me.role === 'Administrator'), Date.now()]
export const publicFields = `id,actor,name,mime,size,createdAt,coalesce(updatedAt,createdAt) updatedAt,
  CASE WHEN permanent IS NULL THEN name ELSE coalesce(nullif(title,''),name) END title,
  category,CASE WHEN permanent IS NULL THEN '' ELSE description END description,version,
  CASE WHEN permanent IS NOT NULL THEN updatedBy END updatedBy,
  CASE WHEN permanent IS NOT NULL THEN modifiedAt END modifiedAt,visibility,accessVersion,access,
  CASE WHEN access IN ('temporary','pending') THEN untilTime END expires,
  CASE WHEN permanent IS NULL THEN decision END decision`
export async function rights(c: Ctx, id: string) {
  const doc = await c.env.DB.prepare(
    `${accessQuery} SELECT ${publicFields},project,projectArchived FROM visible WHERE id=?4`,
  )
    .bind(...accessArgs(c), id)
    .first<ProjectDocument & { project: string; projectArchived: number }>()
  if (!doc) fail(404, 'Document not found')
  return doc
}
export function requirePermanent(doc: ProjectDocument, write = false) {
  if (doc.access === 'manager' || doc.access === 'contributor' || (!write && doc.access === 'viewer'))
    return
  fail(403, 'Document access required')
}
export function uploadPolicy(c: Ctx, category: string, input: unknown) {
  const visibility = categoryAccess(c.var.config, category)
  if (input === undefined) return sharing.parse({ visibility })
  admin(c)
  const raw = z.string().parse(input)
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    fail(400, 'Invalid access settings')
  }
  return validateSharing(parsed)
}
function validateSharing(input: unknown) {
  const value = sharing.parse(input)
  if (value.visibility !== 'Restricted') return { ...value, viewers: [], contributors: [] }
  const ids = [...value.viewers, ...value.contributors]
  if (new Set(ids).size !== ids.length) fail(400, 'Choose one permission per person.')
  return value
}
export function shareWrites(c: Ctx, id: string, value: Sharing) {
  const grants = [
    ...value.viewers.map((user) => ({ user, permission: 'viewer' })),
    ...value.contributors.map((user) => ({ user, permission: 'contributor' })),
  ]
  return grants.length
    ? [
        c.env.DB.prepare(
          `INSERT INTO document_shares(attachment,user,permission)
    SELECT ?,(SELECT id FROM users WHERE id=json_extract(j.value,'$.user') AND active=1 AND role='Member'),
    json_extract(j.value,'$.permission') FROM json_each(?) j`,
        ).bind(id, JSON.stringify(grants)),
      ]
    : []
}
async function grants(c: Ctx, id: string) {
  const { results } = await c.env.DB.prepare(
    'SELECT user,permission FROM document_shares WHERE attachment=?',
  )
    .bind(id)
    .all<{ user: string; permission: string }>()
  return {
    viewers: results.filter((x) => x.permission === 'viewer').map((x) => x.user),
    contributors: results.filter((x) => x.permission === 'contributor').map((x) => x.user),
  }
}
export async function accessInfo(c: Ctx) {
  admin(c)
  const doc = await rights(c, z.uuid().parse(c.req.param('key')))
  const requests = await c.env.DB.prepare(
    `SELECT * FROM document_requests WHERE attachment=? ORDER BY requested DESC,rowid DESC`,
  )
    .bind(doc.id)
    .all()
  return c.json({ doc, ...(await grants(c, doc.id)), requests: requests.results })
}
export async function changeAccess(c: Ctx) {
  admin(c)
  const raw = await body(c)
  const policy = validateSharing(raw)
  const targets = z
    .array(z.object({ id: z.uuid(), version: z.int().positive(), accessVersion: z.int().positive() }))
    .min(1)
    .max(25)
    .parse(raw.targets)
  const db = c.env.DB,
    now = Date.now(),
    actor = c.var.me.id
  const project = z.uuid().parse(c.req.param('id'))
  const writes: D1PreparedStatement[] = []
  const { results } = await db
    .prepare(
      `SELECT id,version,accessVersion,visibility,
    (SELECT json_group_object(user,permission) FROM document_shares WHERE attachment=a.id) AS shares
    FROM attachments a WHERE project=? AND deleted=0 AND id IN (SELECT value FROM json_each(?))`,
    )
    .bind(project, JSON.stringify(targets.map((t) => t.id)))
    .all<{ id: string; version: number; accessVersion: number; visibility: string; shares: string }>()
  if (results.length !== targets.length) fail(409, 'Document selection has changed.')
  for (const target of targets) {
    const doc = results.find((d) => d.id === target.id)
    if (!doc || doc.version !== target.version || doc.accessVersion !== target.accessVersion)
      fail(409, 'Document changed. Reopen access settings.')
    if (doc.id === c.var.config.logo && policy.visibility !== 'Workspace')
      fail(409, 'Change the workspace logo first.')
    writes.push(
      db
        .prepare(
          `UPDATE attachments SET visibility=?,accessVersion=CASE WHEN accessVersion=? AND version=? AND deleted=0 THEN accessVersion+1 END WHERE id=?`,
        )
        .bind(policy.visibility, target.accessVersion, target.version, doc.id),
      db.prepare('DELETE FROM document_shares WHERE attachment=?').bind(doc.id),
      ...shareWrites(c, doc.id, policy),
      db
        .prepare(
          `UPDATE document_requests SET status='revoked',revokedBy=?,revoked=? WHERE attachment=? AND status IN ('pending','approved') AND expires>?`,
        )
        .bind(actor, now, doc.id, now),
      log(
        db,
        actor,
        'Changed document access',
        'projects',
        project,
        { id: doc.id, visibility: doc.visibility, shares: JSON.parse(doc.shares) },
        { id: doc.id, ...policy },
        true,
      ),
    )
  }
  await db.batch(writes)
  return c.json({ ok: true })
}
export async function requestAccess(c: Ctx) {
  const reason = z
    .string()
    .trim()
    .min(1)
    .max(500)
    .parse((await body(c)).reason)
  const doc = await rights(c, z.uuid().parse(c.req.param('key')))
  if (doc.access !== 'locked') fail(409, 'Access is already available or pending.')
  const db = c.env.DB,
    me = c.var.me,
    id = uuid(),
    now = Date.now()
  await db.batch([
    db
      .prepare(
        `INSERT INTO document_requests(id,attachment,user,reason,requested,status,expires)
      VALUES(?1,?2,?3,?4,?5,CASE WHEN EXISTS(SELECT 1 FROM attachments WHERE id=?2 AND accessVersion=?6 AND deleted=0)
      AND NOT EXISTS(SELECT 1 FROM document_requests WHERE attachment=?2 AND user=?3 AND status IN ('approved','pending') AND expires>?5)
      THEN 'pending' END,?7)`,
      )
      .bind(id, doc.id, me.id, reason, now, doc.accessVersion, now + hour),
    db
      .prepare(
        `INSERT INTO notifications(id,user,kind,entity,text,dedup)
      SELECT lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))),
      id,'projects',?,?,?||id FROM users WHERE active=1 AND role='Administrator'`,
      )
      .bind(
        doc.project,
        `${me.name} requested preview access to ${doc.name}. Review within one hour.`,
        `document:${doc.id}:${id}:`,
      ),
    log(
      db,
      me.id,
      'Requested document preview',
      'projects',
      doc.project,
      undefined,
      { id, attachment: doc.id, reason, expires: now + hour },
      true,
    ),
  ])
  return c.json({ ok: true }, 201)
}
export async function decideAccess(c: Ctx) {
  admin(c)
  const { status, response } = z
    .object({
      status: z.enum(['approved', 'rejected', 'revoked']),
      response: z.string().trim().max(500).default(''),
    })
    .parse(await body(c))
  const id = z.uuid().parse(c.req.param('request'))
  const db = c.env.DB,
    actor = c.var.me.id
  const row = await db
    .prepare('SELECT * FROM document_requests WHERE id=?')
    .bind(id)
    .first<{ attachment: string; user: string; status: string; expires: number }>()
  if (!row) fail(404, 'Request not found')
  const doc = await rights(c, row.attachment)
  const revoke = status === 'revoked',
    expected = revoke ? 'approved' : 'pending',
    now = Date.now()
  if (row.status !== expected || row.expires <= now) fail(409, 'Request already resolved or expired.')
  const expires = status === 'approved' ? now + hour : now
  await db.batch([
    db
      .prepare(
        `UPDATE document_requests SET status=CASE WHEN status=?1 AND expires>?2 AND EXISTS(
      SELECT 1 FROM attachments WHERE id=attachment AND deleted=0 AND accessVersion=?3) THEN ?4 END,
      ${revoke ? 'revokedBy=?5,revoked=?2 WHERE id=?6' : 'decidedBy=?5,decided=?2,response=?6,expires=?7 WHERE id=?8'}`,
      )
      .bind(expected, now, doc.accessVersion, status, actor, ...(revoke ? [] : [response, expires]), id),
    db
      .prepare(`INSERT INTO notifications(id,user,kind,entity,text,dedup) VALUES(?,?,'projects',?,?,?)`)
      .bind(
        uuid(),
        row.user,
        doc.project,
        `Preview ${status} for ${doc.name}${status === 'approved' ? ' for one hour' : status === 'rejected' && response ? `: ${response}` : ''}`,
        `document:${doc.id}:${id}:${status}`,
      ),
    log(
      db,
      actor,
      `Document preview ${status}`,
      'projects',
      doc.project,
      row,
      { id, status, response, expires },
      true,
    ),
  ])
  return c.json({ ok: true })
}
