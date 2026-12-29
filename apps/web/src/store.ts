import { createContext, useContext, useEffect, useState } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { QueryClient, useQuery } from '@tanstack/react-query'
import {
  kinds,
  people,
  noticeSchema,
  parseRecord,
  recordFields,
  schemas,
  settingsSchema,
  type Data,
  type Daily,
  type User,
  type Settings,
  type Kind,
  type Row,
} from '@ops/shared'
import { z } from 'zod'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import 'dayjs/locale/id'
dayjs.extend(utc)
dayjs.extend(timezone)
dayjs.tz.setDefault('Asia/Jakarta')
export { dayjs }
type State = {
  dark: boolean
  collapsed: boolean
  compact: boolean
  hidden: Record<string, string[]>
  projectViews?: Record<string, 'Grid' | 'Table'>
  boards?: Record<string, { columns: string[]; cards: string[]; collapsed: string[] }>
  set: (v: Partial<State>) => void
}
export const useUI = create<State>()(
  persist((set) => ({ dark: false, collapsed: false, compact: false, hidden: {}, set }), {
    name: 'ops-ui',
  }),
)
export function useDelay(value: string) {
  const [v, set] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => set(value), 220)
    return () => clearTimeout(id)
  }, [value])
  return v
}
export const options = (values: readonly string[]) => values.map((value) => ({ value, label: value }))
export const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 30000, retry: false, refetchInterval: 90000 } },
})
export async function api(path: string, method = 'GET', data?: unknown) {
  const form = data instanceof FormData
  const res = await fetch('/api/' + path, {
    method,
    headers: { 'X-Ops': '1', ...(form ? {} : { 'Content-Type': 'application/json' }) },
    body: form ? data : JSON.stringify(data),
  })
  if (res.status === 401 && path !== 'login' && path !== 'me') client.setQueryData(['me'], null)
  if (res.status === 401 && path === 'me') return null
  const result = await res.json()
  if (!res.ok) throw new Error(result.error ?? 'Unable to complete request')
  return result
}
export const refresh = () => client.invalidateQueries()
export function clearSession() {
  void navigator.clearAppBadge?.().catch(() => {})
  client.setQueryData(['me'], null)
  client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' })
}
const meSchema = z.object({ me: schemas.users.extend(recordFields), settings: settingsSchema })
export function useSession() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const session = meSchema.nullable().parse(await api('me'))
      dayjs.tz.setDefault(session?.settings.timezone ?? 'Asia/Jakarta')
      return session
    },
  })
}
const pageSchema = z.object({
  items: z.array(
    z.looseObject({
      ...recordFields,
      avatar: z.string().nullish(),
      promotedTo: z.uuid().nullish(),
      resolvedBy: z.uuid().optional(),
      resolvedAt: z.iso.datetime().optional(),
    }),
  ),
  more: z.boolean(),
})
export async function records(k: Kind, first?: unknown) {
  const rows: Row[] = []
  for (let page = 1; ; page++) {
    const result = pageSchema.parse(
      page === 1 && first !== undefined ? first : await api(`${k}?limit=250&page=${page}&order=asc`),
    )
    for (const r of result.items)
      rows.push({
        ...parseRecord(k, r),
        usedMinutes: typeof r.usedMinutes === 'number' ? r.usedMinutes : undefined,
        id: r.id,
        version: r.version,
        creator: r.creator,
        ...(r.resolvedBy && { resolvedBy: r.resolvedBy, resolvedAt: r.resolvedAt }),
        avatar: r.avatar ?? undefined,
        promotedTo: r.promotedTo ?? undefined,
      })
    if (!result.more) return rows
  }
}
export async function workspace() {
  const first = await api('workspace')
  const entries = await Promise.all(kinds.map(async (k) => [k, await records(k, first[k])] as const))
  return Object.fromEntries(entries) as Data
}
export const workspaceQuery = (userId: string) => ({
  queryKey: ['workspace', userId],
  queryFn: workspace,
})
export function useInbox(page: number, filter: string, limit: number) {
  return useQuery({
    queryKey: ['notices', page, filter, limit],
    queryFn: async () =>
      z
        .object({ items: z.array(noticeSchema), more: z.boolean(), unread: z.number() })
        .parse(
          await api(`notifications?page=${page}&limit=${limit}&filter=${encodeURIComponent(filter)}`),
        ),
  })
}
export function useLive() {
  useEffect(() => {
    let disposed = false,
      connected = false,
      ws: WebSocket,
      timer: number,
      delay = 1000
    const seen = new Set<string>()
    let alertTimer: number | undefined
    function refreshAlerts() {
      alertTimer = undefined
      void client.invalidateQueries({
        predicate: ({ queryKey: [key] }) =>
          typeof key === 'string' &&
          (key === 'alert' ||
            key.startsWith('alerts?') ||
            key.endsWith('/alerts') ||
            key === 'project-counts' ||
            key === 'notices'),
      })
    }
    function connect() {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live`)
      ws.onopen = () => {
        delay = 1000
        if (connected) void refresh()
        connected = true
      }
      ws.onmessage = (e) => {
        if (!seen.has(e.data)) {
          seen.add(e.data)
          if (seen.size > 250) seen.clear()
          if (typeof e.data === 'string' && e.data.startsWith('alerts:')) {
            alertTimer ??= window.setTimeout(refreshAlerts, 250)
          } else void refresh()
        }
      }
      ws.onclose = () => {
        if (!disposed) {
          timer = window.setTimeout(connect, delay)
          delay = Math.min(30000, delay * 2)
        }
      }
      ws.onerror = () => ws.close()
    }
    timer = window.setTimeout(connect, 0)
    return () => {
      disposed = true
      clearTimeout(timer)
      clearTimeout(alertTimer)
      ws?.close()
    }
  }, [])
}
export interface Editor {
  kind: Kind
  row?: Row
  initial?: Partial<Row>
  followUpOf?: Pick<Daily, 'id' | 'version'>
}
export type DailyDraft = {
  row?: Daily
  copy?: Daily
  project?: string | null
  task?: string
  initial?: Partial<Daily>
}
export interface Ops {
  activeAlerts?: number
  expiringRenewals?: number
  mobile: boolean
  phone: boolean
  endSession: () => void
  logWork: (draft?: DailyDraft) => void
  me: User
  settings: Settings
  data: Data
  now: string
  today: string
  admin: boolean
  edit: (kind: Kind, row?: Row, initial?: Partial<Row>, followUpOf?: Editor['followUpOf']) => void
  open: (kind: Kind, id: string) => void
  save: (kind: Kind, row: Partial<Row>, followUpOf?: Editor['followUpOf'], logo?: File) => Promise<Row>
  run: <T>(work: () => Promise<T>, success?: string) => Promise<T>
  can: (k: Kind, row?: Row) => boolean
  name: (id?: string | null) => string
  project: (id?: string | null) => string
  fmt: (v?: string | null, type?: 'time' | 'date' | 'full') => string
}
export const Context = createContext<Ops>(null!)
export const useOps = () => useContext(Context)
export function projectGroups(
  projects: Data['projects'],
  recent?: ReadonlySet<string | null>,
  includeArchived = false,
) {
  return ['Projects', 'Recurring Services']
    .map((label, index) => ({
      label,
      options: projects
        .filter((p) => (p.deliveryModel === 'Recurring service') === (index === 1))
        .map((p) => ({
          value: p.id,
          label: `${p.code} · ${p.name}`,
          title: recent?.has(p.id) ? 'Recently used' : p.name,
          disabled: p.archived && !includeArchived,
        })),
    }))
    .filter((group) => group.options.length)
}
export const titleOf = (r: Row) => r.title || r.name || r.category || r.status || 'Record'
export const live = (r: Row) => !r.archived && r.status !== 'Cancelled'
export const pending = (r: Row) => live(r) && !['Completed', 'Done', 'Achieved'].includes(r.status ?? '')
export const includes = (r: Row, now: string) => live(r) && r.start! <= now && r.end! > now
export function currentStatus(data: Data, id: string, now: string, settings: Settings) {
  const status = data.availability.find((a) => a.member === id && includes(a, now))?.status
  if (status && status !== 'Office') return status
  if (
    data.schedules.some((e) => e.type === 'Onsite Visit' && includes(e, now) && people(e).includes(id))
  )
    return 'Onsite'
  if (status) return status
  const local = dayjs(now).tz(settings.timezone),
    time = local.format('HH:mm')
  return settings.workingDays.includes(local.day()) &&
    time >= settings.hours.start &&
    time < settings.hours.end
    ? 'Office'
    : 'Off hours'
}
export const drafts = new Set<symbol>()
export function useGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const key = Symbol()
    drafts.add(key)
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => {
      drafts.delete(key)
      window.removeEventListener('beforeunload', guard)
    }
  }, [dirty])
}
