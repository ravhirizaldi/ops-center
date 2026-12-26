import { commentMention, type Kind, type Row } from '@ops/shared'
import { uuid, type Ctx } from './core'

export async function mentioned(c: Ctx, text: string, previous = '') {
  if (!c.var.config.notifications) return []
  const handles = (value: string) =>
    new Set(Array.from(value.matchAll(commentMention), ([match]) => match.slice(1).toLowerCase()))
  const names = handles(text)
  for (const name of handles(previous)) names.delete(name)
  if (!names.size) return []
  const { results } = await c.env.DB.prepare(
    'SELECT id FROM users WHERE active=1 AND username IN (SELECT value FROM json_each(?))',
  )
    .bind(JSON.stringify([...names]))
    .all<{ id: string }>()
  return results.map((u) => u.id)
}

export function notify(
  c: Ctx,
  k: Kind | 'daily' | 'renewals',
  r: Pick<Row, 'id' | 'title' | 'name' | 'category' | 'location'> & { status?: string },
  users: string[],
  message: string,
  event = 'update',
) {
  const targets = [...new Set(users)].filter((id) => id && id !== c.var.me.id)
  if (!c.var.config.notifications || !targets.length) return []
  const rows = targets.map((user) => ({ user, id: uuid() }))
  return [
    c.env.DB.prepare(
      `INSERT INTO notifications(id,user,kind,entity,text,dedup)
       SELECT j.value->>'id',u.id,?,?,?,?||':'||(j.value->>'id')
       FROM json_each(?) j JOIN users u ON u.id=j.value->>'user' WHERE u.active=1`,
    ).bind(
      k,
      r.id,
      `${c.var.me.name} ${message}: ${r.title ?? r.name ?? r.category ?? (r.location || r.status)}`,
      `${event}:${c.var.me.id}`,
      JSON.stringify(rows),
    ),
  ]
}
