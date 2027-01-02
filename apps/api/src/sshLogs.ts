import { z } from 'zod'
import { sshRecording, sshRetention, type SSHLog } from '@ops/shared'
import { body, fail, log, throttled, uuid, type Ctx } from './core'
import { seal, unlocked, unseal, vault } from './ssh'

const create = z.strictObject({
  title: z.string().trim().min(1).max(128),
  retention: sshRetention,
  recording: sshRecording,
})
const change = z.strictObject({ version: z.int().positive(), shared: z.boolean() })
const keyFor = (id: string) => 'ssh-logs/' + id
export async function sshLogs(c: Ctx) {
  const key = vault(c),
    db = c.env.DB,
    owner = c.var.me.id,
    now = Date.now()
  const audit = (action: string, id: string) =>
    log(db, owner, action, 'ssh', id, undefined, undefined, true)
  if (c.req.method === 'POST') {
    if (!c.var.config.enableUploads) fail(403, 'Uploads disabled.')
    if (!(await c.env.ACTION_LIMIT.limit({ key: 'ssh-logs:' + owner })).success) throttled(c, 60)
    const { title, retention, recording } = create.parse(await body(c))
    const id = uuid()
    await c.env.FILES.put(keyFor(id), seal(key, owner, id, recording))
    try {
      await db.batch([
        db
          .prepare('INSERT INTO ssh_logs(id,owner,title,created,expires) VALUES(?,?,?,?,?)')
          .bind(id, owner, title, now, now + retention * 86400000),
        audit('Saved SSH recording', id),
      ])
    } catch (e) {
      await c.env.FILES.delete(keyFor(id))
      throw e
    }
    return c.json({ id }, 201)
  }
  unlocked(c)
  const param = c.req.param('id')
  if (!param) {
    const { results } = await db
      .prepare(
        `SELECT * FROM ssh_logs WHERE (owner=? OR shared=1) AND expires>? ORDER BY created DESC LIMIT 500`,
      )
      .bind(owner, now)
      .all<SSHLog>()
    return c.json(results.map((r) => ({ ...r, shared: !!r.shared })))
  }
  const id = z.uuid().parse(param)
  const row = await db
    .prepare('SELECT * FROM ssh_logs WHERE id=? AND expires>? AND (owner=? OR shared=1)')
    .bind(id, now, owner)
    .first<SSHLog>()
  if (!row) fail(404, 'Recording unavailable.')
  if (c.req.method === 'GET') {
    const object = await c.env.FILES.get(keyFor(id))
    if (!object) fail(404, 'Recording unavailable.')
    return c.json(sshRecording.parse(unseal(key, row.owner, id, await object.text())))
  }
  const { version, shared } = change.parse(await body(c))
  if (row.owner !== owner || row.version !== version)
    fail(409, 'Unavailable or changed. Reload recordings.')
  const remove = c.req.method === 'DELETE'
  await db.batch([
    db
      .prepare(
        'UPDATE ssh_logs SET shared=?,expires=?,version=CASE WHEN owner=? AND version=? AND expires>? THEN version+1 END WHERE id=?',
      )
      .bind(+(!remove && shared), remove ? now : row.expires, owner, version, now, id),
    audit(
      remove ? 'Removed SSH recording' : shared ? 'Shared SSH recording' : 'Unshared SSH recording',
      id,
    ),
  ])
  if (remove) await c.env.FILES.delete(keyFor(id))
  return c.json({ id })
}

export async function expireSSHLogs(env: Env) {
  if (!env.SSH_VAULT_KEY) return
  const { results } = await env.DB.prepare('SELECT id FROM ssh_logs WHERE expires<=? LIMIT 500')
    .bind(Date.now())
    .all<{ id: string }>()
  if (!results.length) return
  await env.FILES.delete(results.map(({ id }) => keyFor(id)))
  await env.DB.prepare(
    'DELETE FROM ssh_logs WHERE id IN (SELECT value FROM json_each(?)) AND expires<=?',
  )
    .bind(JSON.stringify(results.map(({ id }) => id)), Date.now())
    .run()
}
