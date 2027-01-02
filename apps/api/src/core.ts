import { drizzle } from 'drizzle-orm/d1'
import { defaults, settingsSchema, type Settings, type User } from '@ops/shared'
import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { settings } from './db/schema'
import { z } from 'zod'

export type Bind = {
  Bindings: Env
  Variables: {
    me: User
    hash: string
    config: Settings
    androidKey?: string
    phone?: string
    pagerOnly?: boolean
    phoneCommand?: string
  }
}
export type Ctx = Context<Bind>
export function fail(status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503, message: string): never {
  throw new HTTPException(status, { message })
}
export function throttled(c: Ctx, seconds: number): never {
  c.header('Retry-After', String(seconds))
  fail(429, `Too many requests. Try again in ${seconds} seconds.`)
}
export function admin(c: Ctx) {
  if (c.var.me.role !== 'Administrator') fail(403, 'Administrator required')
}
export const uuid = () => crypto.randomUUID()
export async function storeFile(env: Env, key: string, file: File, mime: string) {
  if (mime.startsWith('image/')) {
    const thumbnail = await env.IMAGES.input(file.stream())
      .transform({ width: 384, height: 384, fit: 'scale-down' })
      .output({ format: 'image/webp', quality: 82, anim: false })
      .catch(() => fail(400, 'Unable to process this image. Check the file or try a smaller image.'))
    await env.FILES.put('thumb/' + key, await thumbnail.response().arrayBuffer())
  }
  await env.FILES.put(key, file.stream())
}
export async function body(c: Ctx) {
  if (c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    fail(400, 'Expected JSON')
  return z.record(z.string(), z.unknown()).parse(await c.req.json().catch(() => null))
}
export async function multipart(c: Ctx) {
  if (!c.req.header('Content-Type')?.startsWith('multipart/form-data;'))
    fail(400, 'Expected a file upload')
  return c.req.parseBody().catch(() => fail(400, 'Invalid file upload'))
}
export function log(
  db: D1Database,
  actor: string | null,
  action: string,
  kind: string,
  entity: string,
  before?: unknown,
  after?: unknown,
  privateEntry = false,
) {
  return db
    .prepare(
      'INSERT INTO activity_logs(id,actor,action,kind,entity,before,after,private) VALUES(?,?,?,?,?,?,?,?)',
    )
    .bind(
      uuid(),
      actor,
      action,
      kind,
      entity,
      JSON.stringify(before) ?? null,
      JSON.stringify(after) ?? null,
      +(privateEntry || ['users', 'teams', 'settings', 'auth'].includes(kind)),
    )
}
export async function configuration(db: D1Database): Promise<Settings> {
  const rows = await drizzle(db).select({ key: settings.key, value: settings.value }).from(settings)
  const result = { ...defaults }
  for (const { key, value } of rows)
    if (Object.hasOwn(defaults, key)) {
      const k = key as keyof Settings
      try {
        Object.assign(result, { [k]: settingsSchema.shape[k].parse(JSON.parse(value)) })
      } catch {
        console.warn({ event: 'invalid_setting', key })
      }
    }
  return result
}
export async function logoAttachment(c: Ctx, file: unknown, branding = false) {
  if (!(file instanceof File) || file.size > 1048576 || file.size < 33)
    fail(400, 'Choose a PNG logo up to 1 MB')
  const header = new DataView(await file.slice(0, 24).arrayBuffer())
  if (
    header.getUint32(0) !== 0x89504e47 ||
    header.getUint32(4) !== 0x0d0a1a0a ||
    header.getUint32(12) !== 0x49484452 ||
    header.getUint32(16) !== 384 ||
    header.getUint32(20) !== 384
  )
    fail(400, 'Expected a cropped 384 × 384 PNG')
  const id = uuid()
  const insert = c.env.DB.prepare(
    "INSERT INTO attachments(id,actor,branding,name,mime,size) VALUES(?,?,?,'logo.png','image/png',?)",
  ).bind(id, c.var.me.id, +branding, file.size)
  return { id, insert, store: () => storeFile(c.env, id, file, 'image/png') }
}
export async function updateConfig(c: Ctx) {
  admin(c)
  const form = c.req.header('Content-Type')?.startsWith('multipart/form-data')
    ? await multipart(c)
    : null
  const { settings: input, previous } = form
    ? z
        .object({ settings: z.unknown(), previous: z.unknown() })
        .parse(await new Response(z.string().parse(form.data)).json().catch(() => null))
    : await body(c)
  const next = settingsSchema.parse(input)
  const old = settingsSchema.parse(previous)
  const db = c.env.DB
  const writes: D1PreparedStatement[] = []
  if (next.logo && next.logo !== old.logo) fail(400, 'Upload an image to change the logo')
  const logo = form && (await logoAttachment(c, form.logo, true))
  if (logo) {
    next.logo = logo.id
    writes.push(logo.insert)
  }
  if (old.logo && old.logo !== next.logo)
    writes.push(
      db
        .prepare(
          `UPDATE attachments SET deleted=1 WHERE id=?1 AND branding=1
      AND NOT EXISTS(SELECT 1 FROM meeting_minutes WHERE json_extract(document,'$.logo')=?1)`,
        )
        .bind(old.logo),
    )
  for (const key of Object.keys(next) as (keyof Settings)[]) {
    const val = JSON.stringify(next[key]),
      prior = JSON.stringify(old[key])
    if (val === prior) continue
    if (JSON.stringify(c.var.config[key]) !== prior) fail(409, 'Settings changed. Reload first.')
    const category = ['company', 'logo', 'appName'].includes(key)
      ? 'Branding'
      : ['hours', 'workingDays', 'timezone', 'dateFormat', 'timeFormat'].includes(key)
        ? 'Regional'
        : 'Operations'
    writes.push(
      db
        .prepare(
          `INSERT INTO app_settings(key,value,data_type,category,description,updated_by) VALUES(?,?,?,?,?,?)
 ON CONFLICT(key) DO UPDATE SET value=CASE WHEN value=? THEN excluded.value END,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_by=excluded.updated_by`,
        )
        .bind(
          key,
          val,
          Array.isArray(next[key]) ? 'array' : typeof next[key],
          category,
          key.replace(/[A-Z]/g, (l) => ' ' + l.toLowerCase()),
          c.var.me.id,
          prior,
        ),
      log(db, c.var.me.id, 'Changed setting', 'settings', key, old[key], next[key]),
    )
  }
  await logo?.store()
  if (writes.length) await db.batch(writes)
  return c.json(await configuration(db))
}
export const page = z.object({
  page: z.coerce.number().int().positive().max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(250).default(50),
  q: z.string().trim().max(100).default(''),
  order: z.enum(['asc', 'desc']).default('desc'),
})
