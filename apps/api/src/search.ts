import { z } from 'zod'
import { type Ctx } from './core'
import { accessArgs, accessQuery } from './documentAccess'
import { labVisibility } from './labs'

// Only search metadata the caller can read. Keep the search fields out of the response.
export async function search(c: Ctx) {
  const q = z.string().trim().min(1).max(150).parse(c.req.query('q'))
  const terms = q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[./_#-]/g, ''))
    .filter(Boolean)
  if (!terms.length) return c.json([])
  const { results } = await c.env.DB.prepare(
    `${accessQuery},
  records(kind,id,label,detail,fields,project,locked,stamp,page) AS (
    SELECT 'document',v.id,v.name,p.name,
      v.category||' '||p.code||' '||CASE WHEN v.permanent IS NULL THEN '' ELSE v.title||' '||v.description END,
      v.project,v.access IN ('locked','pending'),v.updatedAt,1
    FROM visible v JOIN projects p ON p.id=v.project
    UNION ALL
    SELECT 'lab',e.id,e.title,coalesce(json_extract(e.content,'$.content.platform'),json_extract(e.content,'$.content.tool')),
      json_extract(e.content,'$.tags'),NULL,0,e.updatedAt,1
    FROM lab_entries e WHERE ?5 AND e.archived=0 AND (${labVisibility})
    UNION ALL
    SELECT 'renewal',r.id,r.name,coalesce(json_extract(r.details,'$.vendor'),''),
      r.category||' '||r.status||' '||r.start||' '||r.end||' '||coalesce(c.name,'')||' '||
      (SELECT group_concat(value,' ') FROM json_each(r.details) WHERE key NOT IN ('articles','vault')),
      r.project,0,r.updatedAt,1 FROM renewals r LEFT JOIN clients c ON c.id=r.customer WHERE r.deleted=0
    UNION ALL
    SELECT 'activity',d.id,d.title,d.date,
      d.ticket||' '||d.client||' '||d.category||' '||d.source||' '||d.location||' '||d.request||' '||
      d.performed||' '||d.result||' '||d.followUp||' '||d.status||' '||u.name,d.project,0,d.date,1
    FROM daily_activities d JOIN users u ON u.id=d.member WHERE d.archived=0
  ), candidates AS (
    SELECT * FROM records
    UNION ALL
    SELECT 'attachment',a.id,a.name,coalesce(t.title,s.title,r.name,d.title), '',
      coalesce('tasks/'||t.id,'schedules/'||s.id,'renewals/'||r.id,'team-activities?date='||d.date||'&activity='||d.id),
      0,a.createdAt,1+(row_number() OVER(PARTITION BY a.task,a.schedule ORDER BY a.createdAt DESC,a.rowid DESC)-1)/50 FROM attachments a
      LEFT JOIN tasks t ON t.id=a.task LEFT JOIN schedules s ON s.id=a.schedule
      LEFT JOIN renewals r ON r.id=a.renewal AND r.deleted=0
      LEFT JOIN daily_activities d ON d.id=a.activity AND d.archived=0
      WHERE a.deleted=0 AND a.project IS NULL AND coalesce(t.id,s.id,r.id,d.id) IS NOT NULL
    UNION ALL
    SELECT 'comment',m.id,coalesce(p.name,t.title,s.title),substr(m.text,1,100),m.text,
      coalesce('projects/'||p.id,'tasks/'||t.id,'schedules/'||s.id),0,m.createdAt,
      1+(row_number() OVER(PARTITION BY m.project,m.task,m.schedule ORDER BY m.createdAt DESC,m.rowid DESC)-1)/50
      FROM task_comments m LEFT JOIN projects p ON p.id=m.project
      LEFT JOIN tasks t ON t.id=m.task LEFT JOIN schedules s ON s.id=m.schedule
  ), matches AS (
    SELECT kind,id,label,detail,project,locked,stamp,page,
      row_number() OVER(PARTITION BY kind ORDER BY stamp DESC) AS position
    FROM candidates WHERE NOT EXISTS(SELECT 1 FROM json_each(?4) term
      WHERE instr(lower(replace(replace(replace(replace(replace(replace(
        label||' '||detail||' '||coalesce(fields,''),' ',''),'-',''),'/',''),'.',''),'_',''),'#','')),term.value)=0)
  )
  SELECT kind,id,label,detail,project,locked,page FROM matches WHERE position<=8 ORDER BY position,stamp DESC`,
  )
    .bind(...accessArgs(c), JSON.stringify(terms), +(c.req.query('labs') === '1'))
    .all()
  return c.json(results)
}
