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
  moveDelta,
  type Data,
  type Daily,
  type User,
  type Settings,
  type Kind,
  type Row,
  type MinutesWrite,
  type MinutesRecord,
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
  filterPanels?: Record<string, boolean>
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
export async function api(
  path: string,
  method = 'GET',
  data?: unknown,
  headers?: Record<string, string>,
) {
  const form = data instanceof FormData
  const res = await fetch('/api/' + path, {
    method,
    headers: { ...headers, 'X-Ops': '1', ...(form ? {} : { 'Content-Type': 'application/json' }) },
    body: form ? data : JSON.stringify(data),
  })
  if (res.status === 401 && path !== 'login' && path !== 'me') client.setQueryData(['me'], null)
  if (res.status === 401 && path === 'me') return null
  const result = await res.json()
  if (!res.ok) throw new Error(result.error ?? 'Unable to complete request')
  return result
}
export const refresh = () => client.invalidateQueries()
let alertTimer: number | undefined
export function refreshAlerts() {
  // A local HTTP acknowledgement and its socket notification describe the same change.
  alertTimer ??= window.setTimeout(() => {
    alertTimer = undefined
    void client.invalidateQueries({
      predicate: ({ queryKey: [key] }) =>
        typeof key === 'string' &&
        (key === 'alert' ||
          key === 'drills' ||
          key === 'workspace-search' ||
          key.startsWith('alerts?') ||
          key.endsWith('/alerts') ||
          key === 'project-counts' ||
          key === 'notices'),
    })
  }, 100)
}
const refreshMoveExtras = () =>
  client.invalidateQueries({
    predicate: ({ queryKey: [key] }) =>
      ['notices', 'log', 'workspace-search', 'project-counts'].includes(String(key)),
  })
export const refreshMoves = () =>
  client.invalidateQueries({
    predicate: ({ queryKey: [key] }) =>
      !['me', 'minutes', 'renewals', 'directory'].includes(String(key)) &&
      !String(key).startsWith('alerts?'),
  })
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
  const data = Object.fromEntries(entries) as Data
  data.users.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  return data
}
export const workspaceQuery = (userId: string) => ({
  queryKey: ['workspace', userId],
  queryFn: workspace,
})
function applyMoveDelta(userId: string, delta: unknown) {
  const queryKey = workspaceQuery(userId).queryKey
  const state = client.getQueryState<Data>(queryKey)
  if (!state?.data || state.fetchStatus !== 'idle') return false
  const parsed = moveDelta.safeParse(delta)
  if (!parsed.success) return false
  const { kind, ...patch } = parsed.data
  const rows = state.data[kind]
  const current = rows.find((row) => row.id === patch.id)
  if (!current) return false
  if (patch.version <= current.version) return true
  if (patch.version !== current.version + 1) return false
  let next
  if ('done' in patch) {
    const { done, ...fields } = patch
    if (!('checklist' in current) || done.length !== current.checklist.length) return false
    const checklist = current.checklist.map((item, i) => ({ ...item, done: done[i] }))
    next = { ...current, ...fields, checklist }
  } else next = { ...current, ...patch }
  client.setQueryData<Data>(queryKey, {
    ...state.data,
    [kind]: rows.map((row) => (row === current ? next : row)),
  })
  return true
}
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
type MinutesAck = Omit<MinutesRecord, 'document'>
export const useConnection = create<{ socket?: WebSocket }>(() => ({}))
const pendingWrites = new Map<string, (reply: { result?: unknown; error?: string }) => void>()
export function writeMinutes(payload: MinutesWrite): Promise<MinutesAck> {
  return liveWrite('minutes', payload)
}
export async function moveRecord(userId: string, kind: Kind, row: Row, previous: Row) {
  const changes =
    kind === 'tasks' && row.checklist !== previous.checklist
      ? { version: row.version, checklist: row.checklist }
      : kind === 'tasks' && row.status !== previous.status
        ? { version: row.version, status: row.status }
        : {
            version: row.version,
            start: row.start,
            end: row.end,
            ...(kind === 'schedules' ? { allDay: row.allDay } : {}),
          }
  const queryKey = workspaceQuery(userId).queryKey
  function display(next: Row) {
    if (kind !== 'tasks') return
    client.setQueryData<Data>(
      queryKey,
      (current) =>
        current && {
          ...current,
          tasks: current.tasks.map((task) =>
            task.id === row.id && task.version === row.version
              ? {
                  ...task,
                  start: next.start ?? task.start,
                  end: next.end ?? task.end,
                  status: next.status as typeof task.status,
                  checklist: next.checklist ?? task.checklist,
                  version: next.version,
                }
              : task,
          ),
        },
    )
  }
  display(row)
  try {
    const result = await liveWrite<{ version: number }>('move', { kind, record: row.id, changes })
    const saved = { ...row, version: result.version }
    if (applyMoveDelta(userId, result)) {
      void refreshMoveExtras()
    } else {
      display(saved)
      void refreshMoves()
    }
    return saved
  } catch (error) {
    display(previous)
    throw error
  }
}
export function liveWrite<T>(
  type: 'minutes' | 'move' | 'notice' | 'star',
  payload: unknown,
  record?: string,
): Promise<T> {
  const ws = useConnection.getState().socket
  if (ws?.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Reconnecting. Please retry.'))
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID()
    const timeout = window.setTimeout(
      () => pendingWrites.get(id)?.({ error: 'Save timed out. Check the latest version.' }),
      12000,
    )
    pendingWrites.set(id, ({ result, error }) => {
      clearTimeout(timeout)
      pendingWrites.delete(id)
      if (result) resolve(result as T)
      else reject(new Error(error))
    })
    ws.send(JSON.stringify({ id, type, payload, record }))
  })
}
export function useLive(userId: string) {
  useEffect(() => {
    let disposed = false,
      ws: WebSocket,
      timer: number,
      delay = 1000
    const seen = new Set<string>()
    let moveTimer: number | undefined
    let needsSnapshot = false
    function connect() {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live`)
      ws.onopen = () => {
        delay = 1000
        if (disposed) return ws.close()
        useConnection.setState({ socket: ws })
        void refresh()
      }
      ws.onmessage = (e) => {
        if (disposed || typeof e.data !== 'string') return
        if (e.data.startsWith('{')) {
          const reply = JSON.parse(e.data)
          pendingWrites.get(reply.id)?.(reply)
          return
        }
        if (!seen.has(e.data)) {
          seen.add(e.data)
          if (seen.size > 250) seen.clear()
          if (e.data.startsWith('minutes:')) {
            const [, event, version] = e.data.split(':')
            void client.invalidateQueries({ queryKey: version ? ['minutes', event] : ['minutes'] })
            if (version === '1') void client.invalidateQueries({ queryKey: ['minutes', 'index'] })
          } else if (e.data.startsWith('notice:')) {
            void client.invalidateQueries({ queryKey: ['notices'] })
          } else if (e.data.startsWith('star:')) {
            void client.invalidateQueries({ queryKey: ['lab-stars'] })
          } else if (e.data.startsWith('ssh:')) {
            void client.invalidateQueries({ queryKey: ['ssh'] })
          } else if (e.data.startsWith('renewal:')) {
            void client.invalidateQueries({
              predicate: ({ queryKey: [key] }) =>
                ['renewals', 'notices', 'log', 'workspace-search'].includes(String(key)),
            })
          } else if (e.data.startsWith('move:')) {
            try {
              if (!e.data.startsWith('move:{') || !applyMoveDelta(userId, JSON.parse(e.data.slice(5))))
                needsSnapshot = true
            } catch {
              needsSnapshot = true
            }
            moveTimer ??= window.setTimeout(() => {
              moveTimer = undefined
              if (needsSnapshot) void refreshMoves()
              else void refreshMoveExtras()
              needsSnapshot = false
            }, 120)
          } else if (e.data.startsWith('alerts:')) {
            refreshAlerts()
          } else void refresh()
        }
      }
      ws.onclose = () => {
        if (useConnection.getState().socket === ws) {
          useConnection.setState({ socket: undefined })
          pendingWrites.forEach((finish) =>
            finish({ error: 'Connection lost. Check the latest version.' }),
          )
        }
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
      alertTimer = undefined
      clearTimeout(moveTimer)
      ws?.close()
    }
  }, [userId])
}
export interface Editor {
  kind: Kind
  row?: Row
  initial?: Partial<Row>
  followUpOf?: Pick<Daily, 'id' | 'version'>
}
export type DailyDraft = {
  invitation?: string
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
  save: (
    kind: Kind,
    row: Partial<Row>,
    followUpOf?: Editor['followUpOf'],
    logo?: File,
    previous?: Row,
  ) => Promise<Row>
  move: (
    kind: Kind,
    row: Row,
    changes: Pick<Row, 'status' | 'start' | 'end' | 'allDay' | 'checklist'>,
  ) => Promise<Row>
  run: <T>(work: () => Promise<T>, success?: string, scope?: string) => Promise<T>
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
export const useDraftPending = create<boolean>(() => false)
export function useGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const key = Symbol()
    drafts.add(key)
    useDraftPending.setState(true)
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => {
      drafts.delete(key)
      useDraftPending.setState(drafts.size > 0)
      window.removeEventListener('beforeunload', guard)
    }
  }, [dirty])
}
