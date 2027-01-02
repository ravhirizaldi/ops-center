import {
  renewalCurrencies,
  renewalInput,
  renewalSchema,
  renewalWindowDays,
  type Renewal,
} from '@ops/shared'
import { z } from 'zod'
import { admin, body, fail, log, multipart, page, storeFile, uuid, type Ctx } from './core'
import { documentMime, validateUpload } from './documents'
import { mentioned, notify } from './notifications'

function unpack(raw: Record<string, unknown>) {
  return renewalSchema.parse({ ...raw, ...JSON.parse(String(raw.details)) })
}
async function current(c: Ctx, id: string, write = false) {
  const row = await c.env.DB.prepare('SELECT * FROM renewals WHERE id=? AND deleted=0')
    .bind(z.uuid().parse(id))
    .first()
  if (!row) fail(404, 'Renewal not found')
  const record = unpack(row)
  if (write && (record.pic !== c.var.me.id || record.status === 'Archived')) admin(c)
  return record
}
export async function listRenewals(c: Ctx) {
  if (c.req.query('view') === 'count') {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: c.var.config.timezone }).format(
      Date.now(),
    )
    const count = await c.env.DB.prepare(
      `SELECT count(*) AS n FROM renewals WHERE deleted=0 AND status NOT IN ('Archived','Cancelled')
       AND end BETWEEN ?1 AND date(?1, ?2)`,
    )
      .bind(today, `+${renewalWindowDays} days`)
      .first<number>('n')
    return c.json({ count })
  }
  const { page: n, limit } = page.parse(c.req.query())
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM renewals WHERE deleted=0 ORDER BY end,id LIMIT ? OFFSET ?',
  )
    .bind(limit + 1, (n - 1) * limit)
    .all<Record<string, unknown>>()
  return c.json({ items: results.slice(0, limit).map(unpack), more: results.length > limit })
}
export async function renewalDetails(c: Ctx) {
  const row = await current(c, c.req.param('id')!)
  const db = c.env.DB
  const [periods, files] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT * FROM renewal_periods WHERE renewal=? ORDER BY period DESC').bind(row.id),
    db
      .prepare(
        `SELECT id,name,name title,mime,size,actor,version,period,category,description,createdAt,createdAt updatedAt FROM attachments WHERE renewal=? AND deleted=0 ORDER BY createdAt DESC`,
      )
      .bind(row.id),
  ])
  return c.json({
    row,
    files: files.results,
    periods: periods.results.map((p) => ({
      ...p,
      before: JSON.parse(String(p.before)),
      after: JSON.parse(String(p.after)),
    })),
  })
}
const renewalAction = z.object({
  start: z.iso.date(),
  end: z.iso.date(),
  cost: renewalInput.shape.cost.optional(),
  currency: renewalInput.shape.currency.optional(),
  vendor: renewalInput.shape.vendor.optional(),
  reference: z.string().trim().max(250).default(''),
  notes: z.string().trim().max(6000).default(''),
})
export async function saveRenewal(c: Ctx, statusOnly = false) {
  const db = c.env.DB,
    actor = c.var.me.id
  const id = c.req.param('id'),
    old = id ? await current(c, id, true) : undefined
  const data = await body(c)
  const raw = statusOnly
    ? {
        ...old,
        ...z
          .strictObject({ version: z.int().positive(), status: renewalInput.shape.status })
          .parse(data),
      }
    : data
  if (old && old.version !== raw.version) fail(409, 'Renewal changed. Reopen it first.')
  const remove = c.req.method === 'DELETE',
    renew = c.req.path.endsWith('/renew')
  if (remove) admin(c)
  const period = renew ? renewalAction.parse(raw) : null
  if (period && old && (period.end <= old.end || ['Cancelled', 'Archived'].includes(old.status)))
    fail(409, 'Renew an open record with a later expiry.')
  const input = renewalInput.parse(
    remove
      ? old
      : period
        ? {
            ...old,
            start: period.start,
            end: period.end,
            cost: period.cost ?? old?.cost,
            currency: period.currency ?? old?.currency,
            vendor: period.vendor ?? old?.vendor,
            status: 'Renewed',
          }
        : raw,
  )
  if (input.status === 'Archived' || old?.status === 'Archived') admin(c)
  if (!renew && input.status === 'Renewed' && old?.status !== 'Renewed')
    fail(400, 'Use Renew to record a new period.')
  if (
    !remove &&
    input.category !== old?.category &&
    !c.var.config.renewalCategories.includes(input.category)
  )
    fail(400, 'Choose a configured renewal category.')
  const { name, customer, project, pic, team, category, status, start, end, ...details } = input
  if (!remove) {
    if (input.currency !== old?.currency && !renewalCurrencies.some((code) => code === input.currency))
      fail(400, 'Choose IDR or USD.')
    if (input.billing !== old?.billing && !c.var.config.renewalBillingCycles.includes(input.billing))
      fail(400, 'Choose a configured billing cycle.')
    if (input.renewalType !== old?.renewalType && !c.var.config.renewalTypes.includes(input.renewalType))
      fail(400, 'Choose a configured renewal type.')
    const refs = await db
      .prepare(
        `SELECT 1 WHERE
      (?1 IS NULL OR EXISTS(SELECT 1 FROM users WHERE id=?1 AND active=1))
      AND (?2 IS NULL OR EXISTS(SELECT 1 FROM clients WHERE id=?2 AND archived=0))
      AND (?3 IS NULL OR EXISTS(SELECT 1 FROM projects WHERE id=?3 AND clientId=?5 AND archived=0))
      AND (?4 IS NULL OR EXISTS(SELECT 1 FROM teams WHERE id=?4 AND archived=0))`,
      )
      .bind(
        pic === old?.pic ? null : pic,
        customer === old?.customer ? null : customer,
        project === old?.project && customer === old.customer ? null : project,
        team === old?.team ? null : team,
        customer,
      )
      .first()
    if (!refs)
      fail(400, 'Choose active directory records and a project belonging to the selected customer.')
  }
  const changed =
    old &&
    (renew ||
      old.start !== start ||
      old.end !== end ||
      old.cost !== input.cost ||
      old.currency !== input.currency)
  const now = new Date().toISOString()
  const row: Renewal = {
    ...input,
    id: old?.id ?? uuid(),
    version: (old?.version ?? 0) + 1,
    period: (old?.period ?? 1) + (changed ? 1 : 0),
    updatedAt: now,
    renewedAt: renew ? now : (old?.renewedAt ?? null),
  }
  const values = [
    name,
    customer,
    project,
    pic,
    team,
    category,
    status,
    start,
    end,
    JSON.stringify(details),
    row.period,
    now,
    row.renewedAt,
    +remove,
    row.id,
  ]
  const action = remove
    ? 'Deleted renewal'
    : !old
      ? 'Created renewal'
      : renew
        ? 'Renewal completed'
        : status === old.status
          ? 'Updated renewal'
          : status === 'Archived'
            ? 'Archived renewal'
            : status === 'Renewal in Progress'
              ? 'Renewal initiated'
              : 'Changed renewal status'
  const writes = [
    old
      ? db
          .prepare(
            `UPDATE renewals SET name=?,customer=?,project=?,pic=?,team=?,category=?,status=?,start=?,end=?,details=?,period=?,updatedAt=?,renewedAt=?,deleted=?,version=CASE WHEN version=?16 AND deleted=0 THEN version+1 END WHERE id=?15`,
          )
          .bind(...values, old.version)
      : db
          .prepare(
            `INSERT INTO renewals(name,customer,project,pic,team,category,status,start,end,details,period,updatedAt,renewedAt,deleted,id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .bind(...values),
    log(db, actor, action, 'renewals', row.id, old, remove ? undefined : row),
  ]
  if (changed && old)
    writes.push(
      db
        .prepare(
          'INSERT INTO renewal_periods(renewal,period,actor,before,after,reference,notes) VALUES(?,?,?,?,?,?,?)',
        )
        .bind(
          row.id,
          row.period,
          actor,
          JSON.stringify(old),
          JSON.stringify(row),
          period?.reference ?? '',
          period?.notes ?? 'Period corrected',
        ),
    )
  if (!remove) {
    const text = (r?: Renewal) => [r?.description, r?.notes, r?.payment].join('\n')
    const tags = await mentioned(c, text(row) + '\n' + (period?.notes ?? ''), text(old))
    writes.push(...notify(c, 'renewals', row, tags, 'mentioned you', 'mention'))
    if (!tags.includes(pic))
      writes.push(
        ...notify(
          c,
          'renewals',
          row,
          [pic],
          old?.pic === pic ? action.toLowerCase() : 'assigned you a renewal',
          old?.pic === pic ? 'update' : 'assignment',
        ),
      )
    if (old && pic !== old.pic && !tags.includes(old.pic))
      writes.push(...notify(c, 'renewals', row, [old.pic], 'reassigned renewal'))
  }
  await db.batch(writes)
  return c.json(row, old ? 200 : 201)
}

function guard(db: D1Database, row: Renewal) {
  return db
    .prepare('UPDATE renewals SET version=CASE WHEN version=? AND deleted=0 THEN version END WHERE id=?')
    .bind(row.version, row.id)
}
export async function uploadRenewal(c: Ctx) {
  const row = await current(c, c.req.param('id')!, true)
  const { file, version } = await multipart(c)
  if (Number(version) !== row.version) fail(409, 'Renewal changed. Reload before attaching files.')
  validateUpload(c, file)
  const mime = await documentMime(file),
    key = uuid(),
    db = c.env.DB
  await storeFile(c.env, key, file, mime)
  await db.batch([
    guard(db, row),
    db
      .prepare('INSERT INTO attachments(id,renewal,period,actor,name,mime,size) VALUES(?,?,?,?,?,?,?)')
      .bind(key, row.id, row.period, c.var.me.id, file.name, mime, file.size),
    log(db, c.var.me.id, 'Uploaded attachment', 'renewals', row.id, undefined, {
      key,
      name: file.name,
      period: row.period,
    }),
  ])
  return c.json({ id: key }, 201)
}
export async function renewalFile(c: Ctx, id: string, key: string) {
  const remove = c.req.method === 'DELETE'
  const row = await current(c, id, remove)
  if (remove) {
    const db = c.env.DB,
      version = z.coerce.number().int().positive().parse(c.req.query('version'))
    await db.batch([
      guard(db, row),
      db
        .prepare(
          'UPDATE attachments SET deleted=1,version=CASE WHEN version=? AND deleted=0 THEN version+1 END WHERE id=? AND renewal=?',
        )
        .bind(version, key, id),
      log(db, c.var.me.id, 'Removed attachment', 'renewals', id, { key }),
    ])
    return c.json({ ok: true })
  }
}
