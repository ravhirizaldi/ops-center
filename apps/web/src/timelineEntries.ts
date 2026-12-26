import type { Data, Row } from '@ops/shared'
import { dayjs, live } from './store'

type Entry = {
  row: Row
  k: 'projects' | 'tasks' | 'milestones' | 'schedules'
  start: string
  end: string
  locked?: boolean
}

export function timelineEntries(
  data: Data,
  timezone: string,
  projects: Data['projects'],
  selected: string,
  expanded: string[] = [],
) {
  const entries: Entry[] = []
  if (selected === 'independent') {
    for (const row of data.tasks)
      if (!row.project && live(row)) entries.push({ row, k: 'tasks', start: row.start, end: row.end })
    return entries
  }
  for (const p of projects.filter((p) => !selected || selected === p.id)) {
    const contract = p.deliveryModel === 'Recurring service' && !!p.contractStart && !!p.contractEnd
    entries.push({
      row: p,
      k: 'projects',
      start: contract ? p.contractStart! : p.start,
      end: contract ? p.contractEnd! : p.end,
      locked: contract,
    })
    if (!selected && !expanded.includes(p.id)) continue
    const tasks = new Set(data.tasks.filter((t) => t.project === p.id).map((t) => t.id))
    for (const k of ['tasks', 'milestones'] as const)
      for (const row of data[k])
        if (row.project === p.id && live(row))
          entries.push({ row, k, start: 'start' in row ? row.start : row.end, end: row.end })
    for (const row of data.schedules)
      if (live(row) && (row.project === p.id || (!row.project && row.task && tasks.has(row.task)))) {
        entries.push({
          row,
          k: 'schedules',
          locked: true,
          start: dayjs(row.start).tz(timezone).format('YYYY-MM-DD'),
          end: dayjs(row.end).subtract(1, 'ms').tz(timezone).format('YYYY-MM-DD'),
        })
      }
  }
  return entries
}
