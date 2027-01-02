import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import {
  alertContact,
  alertPolicy,
  alertSource,
  demoHostname,
  people,
  type AlertSource,
} from '@ops/shared'
import { admin, body, fail, log, uuid, type Ctx } from './core'
import { read } from './records'
import { emailTransport } from './alertDelivery'

export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
export const activeAlertCount = `SELECT count(*) FROM alerts a
  JOIN alert_sources s ON s.id=a.integration LEFT JOIN alert_policies g ON g.project=a.project
  WHERE a.recoveredAt IS NULL AND max(coalesce(s.muteUntil,''),coalesce(g.policy->>'muteUntil',''))<=strftime('%Y-%m-%dT%H:%M:%fZ','now')`
export const sourceColumns =
  'id,project,name,provider,version,disabled,checkUrl,checkSeverity,checkedAt,result,muteUntil'
export async function policyFor(db: D1Database, project: string) {
  const stored = await db
    .prepare('SELECT policy,version FROM alert_policies WHERE project=?')
    .bind(project)
    .first<{ policy: string; version: number }>()
  return alertPolicy.parse(stored ? { ...JSON.parse(stored.policy), version: stored.version } : {})
}
export async function alertProject(c: Ctx, id: string, manage = false) {
  if (manage && new URL(c.req.url).hostname === demoHostname)
    fail(403, 'Monitoring integrations are read-only in the demo.')
  const project = await read(c.env.DB, 'projects', id)
  if (
    c.var.me.role !== 'Administrator' &&
    !(manage ? project.owner === c.var.me.id : people(project).includes(c.var.me.id))
  )
    fail(403, 'Project access required')
  if (manage && project.archived) fail(409, 'Project is archived')
  return project
}
export async function alertSettings(c: Ctx) {
  const project = await alertProject(c, c.req.param('project')!, c.req.method !== 'GET')
  const db = c.env.DB,
    old = await policyFor(db, project.id)
  if (c.req.method === 'GET') {
    const sources = await db
      .prepare(
        `SELECT ${sourceColumns},coalesce(json_array_length(pendingChecks),0) pendingFailures
        FROM alert_sources WHERE project=? ORDER BY name`,
      )
      .bind(project.id)
      .all<AlertSource>()
    return c.json({ policy: old, sources: sources.results, emailTransport: emailTransport(c.env) })
  }
  const policy = alertPolicy.parse(await body(c))
  if (policy.version !== old.version) fail(409, 'Routing changed. Refresh first.')
  if (old.nightGroup !== policy.nightGroup || old.officeGroup !== policy.officeGroup) admin(c)
  if (policy.category && !c.var.config.standbyCategories.includes(policy.category))
    fail(400, 'Unknown standby category')
  if (policy.muteUntil && Date.parse(policy.muteUntil) <= Date.now())
    fail(400, 'Choose a future mute expiry')
  const ids = [
    ...new Set([...policy.recipients, policy.pic, policy.backup].filter((id): id is string => !!id)),
  ]
  const count = await db
    .prepare('SELECT count(*) FROM users WHERE active=1 AND id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(ids))
    .first<number>('count(*)')
  if (count !== ids.length || ids.some((id) => !people(project).includes(id)))
    fail(400, 'Choose active project members')
  const { version, ...value } = policy
  await db.batch([
    db
      .prepare(
        `INSERT INTO alert_policies(project,version,policy) VALUES(?,1,?)
      ON CONFLICT(project) DO UPDATE SET policy=excluded.policy,version=CASE WHEN version=? THEN version+1 END`,
      )
      .bind(project.id, JSON.stringify(value), version),
    db
      .prepare(
        `UPDATE alerts SET nextAt=? WHERE project=? AND stage=0 AND recoveredAt IS NULL AND responder IS NULL`,
      )
      .bind(policy.muteUntil ?? new Date().toISOString(), project.id),
    log(db, c.var.me.id, 'Changed alert routing', 'projects', project.id, old, policy, true),
  ])
  return c.json({ ok: true })
}
export async function changeSource(c: Ctx) {
  const project = await alertProject(c, c.req.param('project')!, true)
  const db = c.env.DB,
    input = await body(c)
  const token = randomBytes(32).toString('base64url')
  if (c.req.method === 'POST') {
    const source = alertSource.parse(input),
      id = uuid()
    const check = source.provider === 'HTTP' ? source : null
    if (check) admin(c)
    await db.batch([
      db
        .prepare(
          `INSERT INTO alert_sources(id,project,provider,name,digest,checkUrl,checkSeverity,nextCheck)
          VALUES(?,?,?,?,?,?,?,?)`,
        )
        .bind(
          id,
          project.id,
          source.provider,
          source.name,
          digest(token),
          check?.checkUrl ?? null,
          check?.checkSeverity ?? null,
          check ? 0 : null,
        ),
      log(
        db,
        c.var.me.id,
        'Added monitoring integration',
        'projects',
        project.id,
        undefined,
        { ...source, id },
        true,
      ),
    ])
    return c.json(check ? { id } : { id, token }, 201)
  }
  const change = z
    .discriminatedUnion('action', [
      z.object({ version: z.int().positive(), action: z.enum(['disable', 'rotate', 'resume']) }),
      z.object({
        version: z.int().positive(),
        action: z.literal('mute'),
        minutes: z.literal([0, 60, 240, 1440, 10080]),
      }),
    ])
    .parse(input)
  const { version, action } = change
  const id = z.uuid().parse(c.req.param('source'))
  const source = await db
    .prepare(`SELECT ${sourceColumns} FROM alert_sources WHERE id=? AND project=?`)
    .bind(id, project.id)
    .first<AlertSource>()
  if (!source || source.version !== version) fail(409, 'Integration changed. Refresh first.')
  if (action === 'mute') {
    const now = Date.now()
    const muteUntil = change.minutes ? new Date(now + change.minutes * 60000).toISOString() : null
    await db.batch([
      db
        .prepare(
          'UPDATE alert_sources SET muteUntil=?,version=CASE WHEN version=? THEN version+1 END WHERE id=? AND project=?',
        )
        .bind(muteUntil, version, id, project.id),
      db
        .prepare(
          'UPDATE alerts SET nextAt=? WHERE integration=? AND stage=0 AND responder IS NULL AND recoveredAt IS NULL',
        )
        .bind(muteUntil ?? new Date(now).toISOString(), id),
      log(
        db,
        c.var.me.id,
        muteUntil ? 'Muted integration' : 'Unmuted integration',
        'projects',
        project.id,
        { id, muteUntil: source.muteUntil },
        { id, muteUntil },
        true,
      ),
    ])
    return c.json({ id })
  }
  if (source.provider === 'HTTP') {
    admin(c)
    if (action === 'rotate' || (action === 'resume') !== !!source.disabled)
      fail(400, 'Choose pause or resume')
    await db.batch([
      db
        .prepare(
          'UPDATE alert_sources SET disabled=?,nextCheck=?,pendingChecks=NULL,version=CASE WHEN version=? THEN version+1 END WHERE id=?',
        )
        .bind(+(action === 'disable'), action === 'disable' ? null : 0, version, id),
      log(
        db,
        c.var.me.id,
        action === 'disable' ? 'Paused HTTP check' : 'Resumed HTTP check',
        'projects',
        project.id,
        undefined,
        { id },
        true,
      ),
    ])
    return c.json({ id })
  }
  if (action === 'resume') fail(400, 'Rotate the integration token to reactivate')
  if (
    action === 'disable' &&
    (await db
      .prepare('SELECT 1 FROM alerts WHERE integration=? AND recoveredAt IS NULL')
      .bind(id)
      .first())
  )
    fail(409, 'Rotate the token instead while alerts still need recovery events.')
  await db.batch([
    db
      .prepare(
        `UPDATE alert_sources SET disabled=?1,digest=?2,version=CASE WHEN version=?3
         AND (?1=0 OR NOT EXISTS(SELECT 1 FROM alerts WHERE integration=?4 AND recoveredAt IS NULL))
         THEN version+1 END WHERE id=?4`,
      )
      .bind(+(action === 'disable'), digest(token), version, id),
    log(
      db,
      c.var.me.id,
      action === 'disable' ? 'Disabled monitoring integration' : 'Rotated monitoring token',
      'projects',
      project.id,
      undefined,
      { id },
      true,
    ),
  ])
  return c.json({ id, token: action === 'rotate' ? token : undefined })
}
export async function alertContacts(c: Ctx) {
  admin(c)
  const db = c.env.DB
  if (c.req.method === 'GET')
    return c.json(
      (await db.prepare('SELECT user,version,telegram,email FROM alert_contacts').all()).results,
    )
  const { user, telegram, email, version } = alertContact.parse(await body(c))
  const member = await read(db, 'users', user)
  if (!member.active && (telegram || email)) fail(400, 'Inactive responder')
  const current = await db
    .prepare('SELECT version FROM alert_contacts WHERE user=?')
    .bind(user)
    .first<number>('version')
  if ((current ?? 0) !== version) fail(409, 'Responder link changed. Refresh first.')
  await db.batch([
    db
      .prepare(
        `INSERT INTO alert_contacts(user,version,telegram,email) VALUES(?,1,?,?)
    ON CONFLICT(user) DO UPDATE SET telegram=excluded.telegram,email=excluded.email,version=CASE WHEN version=? THEN version+1 END`,
      )
      .bind(user, telegram, email, version),
    log(
      db,
      c.var.me.id,
      'Changed alert contact',
      'users',
      user,
      undefined,
      { telegram: !!telegram, email: !!email },
      true,
    ),
  ])
  return c.json({ ok: true })
}
