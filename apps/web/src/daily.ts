import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  dailySchema,
  dailyStates,
  summarize,
  people,
  type Settings,
  type Daily,
  type Data,
} from '@ops/shared'
import { z } from 'zod'
import { api, dayjs, live } from './store'

export function useDaily(
  scope: {
    from?: string
    to?: string
    member?: string
    project?: string
    task?: string
    event?: string
    recent?: boolean
    required?: '1'
  },
  enabled = true,
  keepRows = false,
) {
  return useQuery({
    enabled,
    placeholderData: keepRows ? keepPreviousData : undefined,
    queryKey: ['daily', scope],
    queryFn: async () => {
      const params = new URLSearchParams({ limit: scope.recent ? '50' : '150' })
      for (const [k, v] of Object.entries(scope)) if (typeof v === 'string') params.set(k, v)
      const rows: Daily[] = []
      for (;;) {
        const batch = z
          .object({ items: dailySchema.array(), before: z.number().nullable() })
          .parse(await api('daily?' + params))
        rows.push(...batch.items)
        if (!batch.before || scope.recent) return rows
        params.set('before', String(batch.before))
      }
    },
  })
}
export function duration(n: number) {
  return `${Math.floor(n / 60)}h ${String(n % 60).padStart(2, '0')}m`
}
export const dateKey = 'YYYY-MM-DD'
type EventRow = Data['schedules'][number]
export function assignedEvents(data: Data, member: string) {
  return data.schedules
    .filter((e) => live(e) && people(e).includes(member))
    .sort((a, b) => a.start.localeCompare(b.start))
}
export function onDate(date: string, zone: string) {
  const start = dayjs.tz(date + ' 00:00', zone).toISOString()
  const end = dayjs.tz(dayjs(date).add(1, 'day').format(dateKey) + ' 00:00', zone).toISOString()
  return (event: EventRow) => event.start < end && event.end > start
}
export function eventFields(
  event: EventRow,
  data: Data,
  settings: Settings,
  day?: string,
): Partial<Daily> {
  const start = dayjs(event.start).tz(settings.timezone),
    end = dayjs(event.end).tz(settings.timezone)
  const date = day && onDate(day, settings.timezone)(event) ? day : start.format(dateKey)
  const task = data.tasks.find((t) => t.id === event.task && !t.archived)
  const project = data.projects.find((p) => p.id === (task?.project ?? event.project) && !p.archived)
  const from = start.format(dateKey) === date ? start.format('HH:mm') : '00:00'
  const to = end.format(dateKey) === date ? end.format('HH:mm') : ''
  return {
    event: event.id,
    title: event.title,
    date,
    startTime: event.allDay ? '' : from,
    endTime: !event.allDay && to > from ? to : '',
    project: project?.id ?? null,
    task: task && task.project === (project?.id ?? null) ? task.id : null,
    client: project?.client ?? '',
    location: event.location,
    request: event.description,
    workMode: event.type === 'Onsite Visit' ? 'Onsite' : 'Unspecified',
    category: settings.activityCategories.includes(event.type)
      ? event.type
      : settings.activityCategories.includes('Other')
        ? 'Other'
        : settings.activityCategories[0],
  }
}
export function monday(date: string) {
  const d = dayjs(date)
  return d.subtract((d.day() + 6) % 7, 'day').format(dateKey)
}
export function enrich(rows: Daily[], data: Data) {
  const users = new Map(data.users.map((u) => [u.id, u])),
    projects = new Map(data.projects.map((p) => [p.id, p])),
    tasks = new Map(data.tasks.map((t) => [t.id, t.title]))
  return rows.map((r) => {
    const user = users.get(r.member),
      p = r.project && projects.get(r.project)
    return {
      ...r,
      reporter: user?.archived ? `${user.name} (Deleted user)` : (user?.name ?? '—'),
      position: user?.position || '—',
      superior: users.get(user?.superior ?? '')?.name ?? '—',
      team: user?.team,
      projectName: p ? `${p.code} · ${p.name}` : 'Independent',
      projectCode: p ? p.code : '',
      projectTitle: p ? p.name : 'Independent',
      taskName: r.task ? (tasks.get(r.task) ?? '') : '',
      clientName: r.client || (p && p.client) || '',
      evidence: r.links.length + r.files.length,
    }
  })
}
export type Entry = ReturnType<typeof enrich>[number]
export function groups(rows: Entry[], key: (r: Entry) => string) {
  const map = new Map<string, Entry[]>()
  for (const r of rows) {
    const k = key(r)
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(r)
  }
  return [...map]
}
export function reportTrend(rows: Entry[], from: string, to: string, monthly: boolean) {
  const periods = new Map<string, Entry[]>()
  const key = (date: string) => (monthly ? (monday(date) < from ? from : monday(date)) : date)
  for (let date = from; date <= to; date = dayjs(date).add(1, 'day').format(dateKey)) {
    periods.set(key(date), [])
  }
  for (const row of rows) periods.get(key(row.date))?.push(row)
  return [...periods]
}
export function metrics(rows: Entry[]) {
  const s = summarize(rows)
  return {
    Total: s.total,
    ...s.counts,
    Open: s.open,
    'Completion rate': `${s.rate}%`,
    Duration: duration(s.duration),
    'Follow-ups': s.followUps,
  }
}
export function distributions(rows: Entry[]) {
  const split = (key: keyof Entry) =>
    groups(rows, (r) => String(r[key]))
      .map(([k, v]) => ({ label: k, count: v.length }))
      .sort((a, b) => b.count - a.count)
  const counts = summarize(rows).counts
  return {
    'Work status': dailyStates.map((label) => ({ label, count: counts[label] })),
    'Request source': split('source'),
    Project: split('projectName'),
    Category: split('category'),
    'Team member': groups(rows, (r) => r.member).map(([, v]) => ({
      label: v[0].reporter,
      count: v.length,
    })),
    'Work mode': split('workMode'),
  }
}
export const chronological = (a: Entry, b: Entry) =>
  a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
