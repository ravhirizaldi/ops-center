import { minutesWrite, type MinutesRecord } from '@ops/shared'
import { z } from 'zod'
import { fail, log, type Ctx } from './core'

type Stored = Omit<MinutesRecord, 'document' | 'finalized'> & { document: string; finalized: number }
export async function minutes(c: Ctx) {
  const event = z.uuid().parse(c.req.param('id'))
  const revision = z.coerce.number().int().positive().optional().parse(c.req.query('revision'))
  const [history, current] = await c.env.DB.batch([
    c.env.DB.prepare(
      'SELECT revision,updatedAt,updatedBy,finalized FROM meeting_minutes WHERE event=? ORDER BY revision DESC',
    ).bind(event),
    c.env.DB.prepare(
      'SELECT * FROM meeting_minutes WHERE event=?1 AND (?2 IS NULL OR revision=?2) ORDER BY revision DESC LIMIT 1',
    ).bind(event, revision ?? null),
  ])
  const row = current.results[0] as Stored | undefined
  if (revision && !row) fail(404, 'Revision not found')
  return c.json({
    history: history.results,
    record: row ? { ...row, document: JSON.parse(row.document), finalized: !!row.finalized } : null,
  })
}

export async function saveMinutes(db: D1Database, actor: string, raw: unknown) {
  const { event, version, document, action } = minutesWrite.parse(raw)
  const content = JSON.stringify(document)
  if (new TextEncoder().encode(content).length > 200000) fail(413, 'Minutes exceed 200 KB')
  const entry = await db
    .prepare(
      `SELECT s.archived,m.revision,m.version,m.finalized,m.author,m.document
    FROM schedules s LEFT JOIN meeting_minutes m ON s.id=m.event
    WHERE s.id=? ORDER BY m.revision DESC LIMIT 1`,
    )
    .bind(event)
    .first<Stored & { archived: number }>()
  if (!entry) fail(404, 'Event not found')
  if (entry.archived) fail(409, 'Archived event')
  if ((entry.version ?? 0) !== version) fail(409, 'Minutes changed. Review the latest version.')
  if (!!entry.finalized !== (action === 'revise')) fail(409, 'Check the current revision.')
  if (
    document.logo &&
    !(await db
      .prepare('SELECT 1 FROM attachments WHERE id=? AND branding=1 AND deleted=0')
      .bind(document.logo)
      .first())
  )
    fail(409, 'Workspace logo changed. Refresh the meeting information.')
  if (document.files?.length) {
    const invalid = await db
      .prepare(
        `SELECT 1 FROM json_each(?1) f WHERE NOT EXISTS(
      SELECT 1 FROM attachments a WHERE a.schedule=?2 AND a.deleted=0 AND a.id=json_extract(f.value,'$.id')
      AND a.name=json_extract(f.value,'$.name') AND a.mime=json_extract(f.value,'$.mime')) LIMIT 1`,
      )
      .bind(JSON.stringify(document.files), event)
      .first()
    if (invalid) fail(409, 'Select available files from this event.')
  }
  if (document.tables?.some((table) => table.some((row) => row.length !== table[0].length)))
    fail(400, 'Check the table columns.')
  const create = !version || action === 'revise'
  const revision = create ? (entry.revision ?? 0) + 1 : entry.revision
  const finalized = action === 'finalize'
  const updatedAt = new Date().toISOString()
  const author = create ? actor : entry.author
  // A failed version or archive check violates NOT NULL and rolls back the audit too.
  const write = create
    ? db
        .prepare(
          `INSERT INTO meeting_minutes(event,revision,version,document,finalized,author,updatedBy,updatedAt)
      VALUES((SELECT id FROM schedules WHERE id=? AND archived=0),?,?,?,?,?,?,?)`,
        )
        .bind(
          event,
          revision,
          version + 1,
          action === 'revise' ? entry.document : content,
          +finalized,
          author,
          actor,
          updatedAt,
        )
    : db
        .prepare(
          `UPDATE meeting_minutes SET version=CASE WHEN version=? AND finalized=0
        AND EXISTS(SELECT 1 FROM schedules WHERE id=? AND archived=0) THEN version+1 END,
        document=?,finalized=?,updatedBy=?,updatedAt=? WHERE event=? AND revision=?`,
        )
        .bind(version, event, content, +finalized, actor, updatedAt, event, revision)
  try {
    await db.batch([
      write,
      log(
        db,
        actor,
        finalized ? 'Finalized MoM' : create ? 'Created MoM revision' : 'Edited MoM',
        'schedules',
        event,
        undefined,
        { revision, version: version + 1 },
      ),
    ])
  } catch (error) {
    if (/NOT NULL|UNIQUE constraint/.test(String(error)))
      fail(409, 'Minutes changed. Review the latest version.')
    throw error
  }
  return { event, revision, version: version + 1, finalized, updatedBy: actor, author, updatedAt }
}
