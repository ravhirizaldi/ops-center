import { lazy, Suspense, useState } from 'react'
import { Button, Modal, Segmented, Spin } from 'antd'
import { Braces, CalendarDays, Clock3, FileClock, List, UserRound } from 'lucide-react'
import { kinds, type Activity, type Kind } from '@ops/shared'
import { dayjs, titleOf, useOps } from './store'
import { plain } from './Notes'
import './changeDetails.css'

const JsonTree = lazy(() => import('./JsonTree'))

type Fields = Record<string, unknown>
const references: Record<string, Kind> = {
  project: 'projects',
  task: 'tasks',
  dependencies: 'tasks',
  team: 'teams',
  clientId: 'clients',
  upstreamId: 'upstreams',
  promotedTo: 'upstreams',
}
const people = [
  'organizer',
  'participants',
  'assignee',
  'owner',
  'creator',
  'member',
  'members',
  'collaborators',
  'reviewer',
  'superior',
  'backup',
  'actor',
  'user',
]
const captions: Record<string, string> = {
  clientId: 'End client',
  upstreamId: 'Upstream company',
  mime: 'File type',
  fileLimitMB: 'Upload limit (MB)',
  sessionHours: 'Session duration (hours)',
  owner: 'PM/PIC',
}
function caption(key: string) {
  return (
    captions[key] ??
    key
      .replace(/^[a-z]/, (s) => s.toUpperCase())
      .replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`)
  )
}
function parse(raw: string | null): unknown {
  if (raw === null) return null
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}
function fields(value: unknown, key: string): Fields {
  if (value === null) return {}
  return typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : { [key]: value }
}
const empty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length)

export function ChangeDetails({
  entry,
  category,
  close,
}: {
  entry: Activity
  category: string
  close: () => void
}) {
  const { data, fmt, settings, name } = useOps()
  const [view, setView] = useState('details')
  const before = parse(entry.before),
    after = parse(entry.after)
  const key = entry.kind === 'settings' ? entry.entity : 'value'
  const previous = fields(before, key),
    next = fields(after, key)
  const compare = entry.before !== null && entry.after !== null
  const kind = kinds.find((k) => k === entry.kind)
  const record = kind && data[kind].find((r) => r.id === entry.entity)
  const title =
    [next.title, next.name, previous.title, previous.name].find(
      (v): v is string => typeof v === 'string' && !!v.trim(),
    ) ?? (entry.kind === 'settings' ? caption(entry.entity) : record ? titleOf(record) : category)
  const keys = [...new Set([...Object.keys(next), ...Object.keys(previous)])].filter((field) => {
    if (['id', 'version', 'key', 'objectKey', 'avatar', 'updatedAt'].includes(field)) return false
    const from = previous[field],
      to = next[field]
    if (compare) return JSON.stringify(from) !== JSON.stringify(to) && !(empty(from) && empty(to))
    const value = from ?? to
    return !empty(value) && !(field === 'archived' && !value)
  })
  if (!compare && keys.length > 1) {
    const heading = keys.findIndex(
      (field) => (field === 'title' || field === 'name') && (next[field] ?? previous[field]) === title,
    )
    if (heading >= 0) keys.splice(heading, 1)
  }

  function display(field: string, value: unknown, row: Fields): string {
    if (empty(value)) return '—'
    if (Array.isArray(value))
      return value
        .map((item) => display(field, item, row))
        .join(typeof value[0] === 'object' ? '\n' : ', ')
    if (value && typeof value === 'object') {
      if ('label' in value && 'done' in value) return `${value.done ? 'Done' : 'Open'} · ${value.label}`
      return Object.entries(value)
        .filter(([, v]) => !empty(v))
        .map(([k, v]) => `${caption(k)}: ${display(k, v, row)}`)
        .join(' · ')
    }
    if (typeof value === 'boolean') return value ? 'Yes' : 'No'
    if (typeof value === 'number') {
      if (field === 'workingDays')
        return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][value] ?? String(value)
      if (field === 'size') return `${Math.ceil(value / 1024)} KB`
      return String(value)
    }
    if (typeof value !== 'string') return '—'
    if (field === 'logo' && (kind === 'clients' || kind === 'upstreams'))
      return row === previous ? 'Previous logo' : 'New logo'
    const ref = people.includes(field) ? 'users' : Object.hasOwn(references, field) && references[field]
    if (ref) {
      const item = data[ref].find((r) => r.id === value)
      if (item) return titleOf(item)
    }
    if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}.*Z)?$/.test(value) && dayjs(value).isValid()) {
      if (row.allDay && (field === 'start' || field === 'end') && value.length > 10)
        return fmt(
          dayjs(value)
            .subtract(field === 'end' ? 1 : 0, 'ms')
            .toISOString(),
          'date',
        )
      return fmt(value)
    }
    return plain(value)
  }
  const Icon = entry.kind === 'schedules' ? CalendarDays : FileClock
  return (
    <Modal
      open
      centered
      width={compare ? 760 : 640}
      className="changeDetails"
      onCancel={close}
      title={
        <div className="changeHeading">
          <Icon />
          <div>
            <small>
              {category} · {entry.action}
            </small>
            <div title={title}>{title}</div>
          </div>
        </div>
      }
      footer={
        <div className="row">
          <Segmented
            aria-label="Change view"
            value={view}
            onChange={setView}
            options={[
              { value: 'details', label: 'Details', icon: <List /> },
              { value: 'json', label: 'JSON', icon: <Braces /> },
            ]}
          />
          <div className="spacer" />
          <Button type="primary" onClick={close}>
            Close
          </Button>
        </div>
      }
    >
      <div className="changeByline">
        <span>
          <UserRound />
          {name(entry.actor)}
        </span>
        <time dateTime={entry.createdAt}>
          <Clock3 />
          {fmt(entry.createdAt)} · {settings.timezone}
        </time>
      </div>
      {view === 'json' ? (
        <Suspense fallback={<Spin aria-label="Loading JSON viewer" />}>
          <JsonTree data={{ before, after }} />
        </Suspense>
      ) : keys.length ? (
        <table className={compare ? 'changeCompare' : 'changeFields'}>
          {compare && (
            <thead>
              <tr>
                <th>Field</th>
                <th>Before</th>
                <th>After</th>
              </tr>
            </thead>
          )}
          <tbody>
            {keys.map((field) => (
              <tr key={field}>
                <th scope="row">{caption(field)}</th>
                {entry.before !== null && (
                  <td data-label="Before">{display(field, previous[field], previous)}</td>
                )}
                {entry.after !== null && <td data-label="After">{display(field, next[field], next)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">No visible field changes. Open JSON for the full record.</p>
      )}
    </Modal>
  )
}
