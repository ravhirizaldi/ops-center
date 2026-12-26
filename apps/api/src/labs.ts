import { labEntry, labInput, labTarget, type LabEntry } from '@ops/shared'
import { z } from 'zod'
import { body, fail, log, page, uuid, type Ctx } from './core'

export const labVisibility = `e.owner=?1 OR (e.archived=0 AND (e.workspace=1 OR e.team IN
  (SELECT t.id FROM users u JOIN teams t ON t.id=u.team WHERE u.id=?1 AND u.active=1 AND t.archived=0)))`
const select = `SELECT e.*, (SELECT json_group_array(json_object('href',href,'label',label) ORDER BY rowid)
  FROM lab_links WHERE entry=e.id) links FROM lab_entries e`
type Stored = Omit<LabEntry, 'content' | 'tags' | 'notes' | 'links' | 'archived' | 'workspace'> & {
  content: string
  links: string
  archived: number
  workspace: number
}
function decode(row: Stored) {
  return labEntry.parse({
    ...row,
    ...JSON.parse(row.content),
    archived: !!row.archived,
    workspace: !!row.workspace,
    links: JSON.parse(row.links),
  })
}
export async function listLabs(c: Ctx) {
  const { limit, page: n } = page.parse(c.req.query())
  const { results } = await c.env.DB.prepare(
    `${select} WHERE ${labVisibility} ORDER BY e.updatedAt DESC,e.id LIMIT ?2 OFFSET ?3`,
  )
    .bind(c.var.me.id, limit + 1, (n - 1) * limit)
    .all<Stored>()
  return c.json({ items: results.slice(0, limit).map(decode), more: results.length > limit })
}
export async function labStars(c: Ctx) {
  const db = c.env.DB,
    user = c.var.me.id
  if (c.req.method === 'PUT') {
    const { target, starred } = z
      .strictObject({ target: labTarget, starred: z.boolean() })
      .parse(await body(c))
    if (
      starred &&
      z.uuid().safeParse(target).success &&
      !(await db
        .prepare(`SELECT id FROM lab_entries e WHERE (${labVisibility}) AND id=?2`)
        .bind(user, target)
        .first())
    )
      fail(404, 'Item not found')
    await db
      .prepare(
        starred
          ? 'INSERT OR IGNORE INTO lab_stars(user,target) VALUES(?,?)'
          : 'DELETE FROM lab_stars WHERE user=? AND target=?',
      )
      .bind(user, target)
      .run()
  }
  const { results } = await db
    .prepare('SELECT target FROM lab_stars WHERE user=?')
    .bind(user)
    .all<{ target: string }>()
  return c.json(results.map((row) => row.target))
}
export async function labHistory(c: Ctx) {
  const { limit, page: n } = page.parse(c.req.query())
  const { results } = await c.env.DB.prepare(
    `SELECT h.snapshot FROM lab_history h JOIN lab_entries e ON e.id=h.entry
    WHERE h.entry=? AND e.owner=? ORDER BY h.version DESC LIMIT ? OFFSET ?`,
  )
    .bind(z.uuid().parse(c.req.param('id')), c.var.me.id, limit + 1, (n - 1) * limit)
    .all<{ snapshot: string }>()
  return c.json({
    items: results.slice(0, limit).map((r) => JSON.parse(r.snapshot)),
    more: results.length > limit,
  })
}
export async function saveLab(c: Ctx) {
  const db = c.env.DB,
    owner = c.var.me.id
  const raw = await body(c)
  const input = labInput.parse(raw)
  const updating = c.req.method === 'PUT'
  const id = updating ? z.uuid().parse(c.req.param('id')) : uuid()
  let old: LabEntry | undefined
  if (updating) {
    const row = await db.prepare(`${select} WHERE e.id=? AND e.owner=?`).bind(id, owner).first<Stored>()
    if (!row) fail(404, 'Only the author can change this item.')
    old = decode(row)
    if (old.version !== raw.version) fail(409, 'This item has changed. Reopen it and try again.')
    if (input.content.tool !== old.content.tool) fail(400, 'Save as a new item to change tools.')
  }
  const { title, team, workspace, archived, links, ...details } = input
  if (team && team !== c.var.me.team) fail(403, 'Choose your current team or keep this private.')
  const item = {
    ...input,
    id,
    owner,
    version: (old?.version ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  }
  // Recheck membership inside the batch in case the directory changed during editing.
  const allowed = `(?1 IS NULL OR EXISTS(SELECT 1 FROM teams t JOIN users u ON u.team=t.id
    WHERE t.id=?1 AND t.archived=0 AND u.active=1 AND u.id=?2))`
  const args = [team, owner, title, JSON.stringify(details), +archived, item.updatedAt, id, +workspace]
  const write = old
    ? db
        .prepare(
          `UPDATE lab_entries SET team=?1,title=?3,content=?4,archived=?5,updatedAt=?6,workspace=?8,
      version=CASE WHEN version=?9 AND owner=?2 AND ${allowed} THEN version+1 END WHERE id=?7`,
        )
        .bind(...args, old.version)
    : db
        .prepare(
          `INSERT INTO lab_entries(team,owner,title,content,archived,updatedAt,id,workspace,version)
      VALUES(?1,?2,?3,?4,?5,?6,?7,?8,CASE WHEN ${allowed} THEN 1 END)`,
        )
        .bind(...args)
  const action = !old ? 'Created' : archived ? 'Archived' : old.archived ? 'Restored' : 'Updated'
  const audit = (r: LabEntry) => ({
    version: r.version,
    team: r.team,
    workspace: r.workspace,
    tool: r.content.tool,
    archived: r.archived,
  })
  const writes = [write]
  if (old)
    writes.push(
      db
        .prepare('INSERT INTO lab_history(entry,version,snapshot) VALUES(?,?,?)')
        .bind(id, old.version, JSON.stringify(old)),
      db.prepare('DELETE FROM lab_links WHERE entry=?').bind(id),
    )
  await db.batch([
    ...writes,
    db
      .prepare(
        `INSERT INTO lab_links(entry,href,label) SELECT ?,json_extract(value,'$.href'),json_extract(value,'$.label') FROM json_each(?)`,
      )
      .bind(id, JSON.stringify(links)),
    log(db, owner, action, 'labs', id, old && audit(old), audit(item), true),
  ])
  return c.json(item, old ? 200 : 201)
}
