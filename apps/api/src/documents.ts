import { documentMetadata, documentSchema, textDocuments, type ProjectDocument } from '@ops/shared'
import { archiveListing, officeFormats, officePackage, type OfficeFormat } from '@ops/shared/office'
import { z } from 'zod'
import { body, fail, log, multipart, page, uuid, storeFile, type Ctx } from './core'
import { accessArgs, accessQuery, publicFields, requirePermanent, rights } from './documentAccess'

export async function documentMime(file: File) {
  const ext = file.name.split('.').pop()!.toLowerCase()
  const prefix = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const hex = Array.from(prefix, (b) => b.toString(16).padStart(2, '0')).join('')
  if (ext === 'png' && hex.startsWith('89504e470d0a1a0a')) return 'image/png'
  if (['jpg', 'jpeg'].includes(ext) && hex.startsWith('ffd8ff')) return 'image/jpeg'
  if (ext === 'gif' && /^47494638(37|39)61/.test(hex)) return 'image/gif'
  if (ext === 'webp' && /^52494646.{8}57454250/.test(hex)) return 'image/webp'
  if (ext === 'pdf' && hex.startsWith('255044462d')) return 'application/pdf'
  if (['doc', 'xls', 'ppt'].includes(ext) && hex.startsWith('d0cf11e0a1b11ae1')) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const view = new DataView(bytes.buffer)
    if (
      bytes.length < 1024 ||
      bytes.length % 512 ||
      view.getUint16(28, true) !== 0xfffe ||
      ![9, 12].includes(view.getUint16(30, true))
    )
      fail(400, 'Invalid binary Office file')
    const names = new Set<string>(),
      decoder = new TextDecoder('utf-16le')
    for (let i = 512; i < bytes.length; i += 128) {
      const length = view.getUint16(i + 64, true)
      if (length < 4 || length > 64 || length % 2 || ![1, 2, 5].includes(bytes[i + 66])) continue
      const name = decoder.decode(bytes.subarray(i, i + length - 2))
      // Word 97 writes an empty ObjectPool storage with the CFB NOSTREAM child ID.
      if (name === 'ObjectPool' && bytes[i + 66] === 1 && view.getUint32(i + 76, true) === 0xffffffff)
        continue
      if (/vba|macros|activex|objectpool|encryptedpackage|encryptioninfo/i.test(name))
        fail(400, 'Unsupported embedded, encrypted or macro content')
      names.add(name)
    }
    if (names.has('Root Entry')) {
      if (ext === 'doc' && names.has('WordDocument')) return 'application/msword'
      if (ext === 'xls' && (names.has('Workbook') || names.has('Book')))
        return 'application/vnd.ms-excel'
      if (ext === 'ppt' && names.has('PowerPoint Document')) return 'application/vnd.ms-powerpoint'
    }
  }
  if (ext === 'zip' && hex.startsWith('504b0304')) {
    try {
      archiveListing(new Uint8Array(await file.arrayBuffer()))
      return 'application/zip'
    } catch {
      fail(400, 'Choose a valid ZIP with up to 3,000 entries.')
    }
  }
  if (textDocuments.includes(ext)) {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      if (!text.includes('\0')) return ext === 'csv' ? 'text/csv' : 'text/plain'
    } catch {
      fail(400, 'Use UTF-8 text')
    }
  }
  if (Object.hasOwn(officeFormats, ext) && hex.startsWith('504b0304')) {
    try {
      return officePackage(new Uint8Array(await file.arrayBuffer()), ext as OfficeFormat).mime
    } catch {
      fail(400, 'Invalid, oversized, or unsupported Office package')
    }
  }
  return fail(400, 'Unsupported file or contents do not match the filename')
}
export function validateUpload(c: Ctx, file: unknown): asserts file is File {
  if (!c.var.config.enableUploads) fail(403, 'Uploads disabled')
  if (
    !(file instanceof File) ||
    !file.size ||
    !file.name.trim() ||
    file.name.length > 255 ||
    /[\\/\r\n]/.test(file.name)
  )
    fail(400, 'Select a valid file')
  if (file.size > c.var.config.fileLimitMB * 1048576) fail(413, 'File too large')
}
export function metadata(c: Ctx, input: unknown, previous?: string) {
  const data = documentMetadata.parse(input)
  if (data.category !== previous && !c.var.config.documentCategories.includes(data.category))
    fail(400, 'Choose a configured document category')
  return data
}
const projection = `id,actor,name,mime,size,createdAt,coalesce(updatedAt,createdAt) updatedAt,
  coalesce(nullif(title,''),name) title,category,description,version,updatedBy,modifiedAt`
export function fileModified(value: unknown) {
  return (
    z.coerce
      .number()
      .int()
      .min(0)
      .max(Date.now() + 300000)
      .optional()
      .parse(value) ?? null
  )
}
export async function autoRevision(c: Ctx, project: string, file: File, modifiedAt: number | null) {
  const { results } = await c.env.DB.prepare(
    `SELECT ${projection},project FROM attachments
    WHERE project=? AND deleted=0 AND name=? COLLATE NOCASE LIMIT 2`,
  )
    .bind(project, file.name)
    .all<ProjectDocument & { project: string }>()
  if (!results.length) return
  if (results.length > 1)
    fail(409, 'Several documents have this filename. Use Replace on the intended document.')
  const old = results[0]
  requirePermanent(await rights(c, old.id), true)
  if (modifiedAt === null || modifiedAt <= (old.modifiedAt ?? Date.parse(old.updatedAt)))
    fail(
      409,
      'This filename already exists and the file is not newer. Use Replace to override or rename the file.',
    )
  return saveDocument(c, old, { file, version: old.version, modifiedAt }, true)
}
export async function versions(c: Ctx) {
  const id = z.uuid().parse(c.req.param('key'))
  requirePermanent(await rights(c, id))
  const { results } = await c.env.DB.prepare(
    `SELECT v.snapshot FROM document_versions v
    JOIN attachments a ON a.id=v.attachment WHERE a.id=? AND a.project IS NOT NULL AND a.deleted=0
    ORDER BY v.version DESC`,
  )
    .bind(id)
    .all<{ snapshot: string }>()
  return c.json(results.map((r) => documentSchema.parse(JSON.parse(r.snapshot))))
}
export async function revision(c: Ctx, id: string) {
  const version = z.coerce.number().int().positive().parse(c.req.param('revision'))
  const record = await c.env.DB.prepare(
    `SELECT v.snapshot,v.objectKey FROM document_versions v
    JOIN attachments a ON a.id=v.attachment WHERE a.id=? AND a.project IS NOT NULL AND a.deleted=0 AND v.version=?`,
  )
    .bind(id, version)
    .first<{ snapshot: string; objectKey: string }>()
  if (!record) fail(404, 'Version not found')
  return { doc: documentSchema.parse(JSON.parse(record.snapshot)), key: record.objectKey }
}
export async function documents(c: Ctx) {
  const id = z.uuid().parse(c.req.param('id'))
  const { q, page: n, limit } = page.parse(c.req.query())
  const category = z.string().max(150).default('').parse(c.req.query('category'))
  const db = c.env.DB
  const where = `project=?4 AND (?5='' OR category=?5)
    AND instr(lower(name||CASE WHEN permanent IS NULL THEN '' ELSE ' '||title||' '||description END),lower(?6))>0`
  const target = z.uuid().optional().parse(c.req.query('target'))
  const args = [...accessArgs(c), id, category, q, target ?? null]
  const filter = where + ' AND (?7 IS NULL OR id=?7)'
  const [items, count, categories] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `${accessQuery} SELECT ${publicFields} FROM visible WHERE ${filter} ORDER BY updatedAt DESC,seq DESC LIMIT ?8 OFFSET ?9`,
      )
      .bind(...args, limit, (n - 1) * limit),
    db.prepare(`${accessQuery} SELECT count(*) total FROM visible WHERE ${filter}`).bind(...args),
    db.prepare('SELECT DISTINCT category FROM attachments WHERE project=? AND deleted=0').bind(id),
  ])
  return c.json({
    serverTime: Date.now(),
    items: items.results,
    total: count.results[0].total,
    categories: categories.results.map((r) => r.category),
  })
}
export async function updateDocument(c: Ctx) {
  const id = z.uuid().parse(c.req.param('key')),
    db = c.env.DB
  const old = await db
    .prepare(
      `SELECT ${projection},project FROM attachments WHERE id=? AND project IS NOT NULL AND deleted=0`,
    )
    .bind(id)
    .first<ProjectDocument & { project: string }>()
  if (!old) fail(404, 'Document not found')
  const replace = c.req.path.endsWith('/content')
  const input = replace ? await multipart(c) : await body(c)
  return saveDocument(c, old, input, replace)
}
async function saveDocument(
  c: Ctx,
  old: ProjectDocument & { project: string },
  input: Record<string, unknown>,
  replace: boolean,
) {
  const db = c.env.DB,
    id = old.id
  const restore = !!c.req.param('revision')
  const permission = await rights(c, id)
  requirePermanent(permission, true)
  if (permission.projectArchived) fail(409, 'Archived project')
  if (permission.visibility === 'Restricted' && permission.access !== 'manager' && !replace)
    fail(403, 'Only administrators can change restricted metadata or restore revisions.')
  if (z.coerce.number().int().positive().parse(input.version) !== old.version)
    fail(409, 'Document changed. Reopen it and retry.')
  let write: D1PreparedStatement, after: ProjectDocument
  const stamp = new Date().toISOString()
  const guard = `updatedBy=?,updatedAt=?,version=CASE WHEN version=? AND accessVersion=? AND deleted=0 THEN version+1 END WHERE id=?`
  const args = [c.var.me.id, stamp, old.version, permission.accessVersion, id]
  if (restore) {
    const { doc, key } = await revision(c, id)
    if (id === c.var.config.logo && !['image/png', 'image/jpeg'].includes(doc.mime))
      fail(409, 'The workspace logo must be PNG or JPEG')
    if (!(await c.env.FILES.head(key))) fail(404, 'Version file missing')
    write = db
      .prepare(
        `UPDATE attachments SET objectKey=?,name=?,mime=?,size=?,title=?,category=?,description=?,modifiedAt=?,${guard}`,
      )
      .bind(
        key,
        doc.name,
        doc.mime,
        doc.size,
        doc.title,
        doc.category,
        doc.description,
        doc.modifiedAt ?? Date.parse(doc.updatedAt),
        ...args,
      )
    after = {
      ...old,
      ...doc,
      modifiedAt: doc.modifiedAt ?? Date.parse(doc.updatedAt),
      updatedAt: stamp,
      version: old.version + 1,
    }
  } else if (replace) {
    const file = input.file
    const modifiedAt = fileModified(input.modifiedAt) ?? Date.now()
    validateUpload(c, file)
    const mime = await documentMime(file)
    if (id === c.var.config.logo && !['image/png', 'image/jpeg'].includes(mime))
      fail(409, 'The workspace logo must be PNG or JPEG')
    const key = uuid()
    await storeFile(c.env, key, file, mime)
    write = db
      .prepare(`UPDATE attachments SET objectKey=?,name=?,mime=?,size=?,modifiedAt=?,${guard}`)
      .bind(key, file.name, mime, file.size, modifiedAt, ...args)
    after = {
      ...old,
      name: file.name,
      modifiedAt,
      mime,
      size: file.size,
      updatedAt: stamp,
      version: old.version + 1,
    }
  } else {
    const meta = metadata(c, input, old.category)
    write = db
      .prepare(`UPDATE attachments SET title=?,category=?,description=?,${guard}`)
      .bind(meta.title, meta.category, meta.description, ...args)
    after = { ...old, ...meta, updatedAt: stamp, version: old.version + 1 }
  }
  after.updatedBy = c.var.me.id
  await db.batch([
    db
      .prepare(
        `INSERT INTO document_versions(attachment,version,objectKey,snapshot)
      SELECT id,version,coalesce(objectKey,id),? FROM attachments WHERE id=? AND version=? AND deleted=0`,
      )
      .bind(JSON.stringify(documentSchema.parse(old)), id, old.version),
    write,
    log(
      db,
      c.var.me.id,
      restore
        ? `Restored document version ${c.req.param('revision')}`
        : replace
          ? 'Replaced document'
          : 'Edited document',
      'projects',
      old.project,
      old,
      after,
      true,
    ),
  ])
  return c.json(after)
}
