import { countText } from './Count'
import { useState } from 'react'
import { viewOption } from './viewIcons'
import { usePageURL } from './navigation'
import { useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Button, DatePicker, Empty, Input, Segmented, Timeline, Tooltip } from 'antd'
import { Select } from './Pickers'
import {
  AtSign,
  Bell,
  BellRing,
  CheckCheck,
  ClipboardCheck,
  MailOpen,
  MessageCircle,
  Search,
  UserPlus,
} from 'lucide-react'
import { MemberAvatar } from './Collection'
import './inbox.css'
import { PushPreference } from './PushPreference'
import { Loading, Retry } from './Feedback'
import { ChangeDetails } from './ChangeDetails'
import { z } from 'zod'
import { activitySchema, inboxFilters, kinds, labels, type Activity, type Notice } from '@ops/shared'
import { api, dayjs, liveWrite, titleOf, useDelay, useInbox, useOps } from './store'

function Pager({ page, go, more }: { page: number; go: (n: number) => void; more?: boolean }) {
  return page > 1 || more ? (
    <div className="row">
      <Button disabled={page === 1} onClick={() => go(page - 1)}>
        Previous
      </Button>
      {page}
      <Button disabled={!more} onClick={() => go(page + 1)}>
        Next
      </Button>
    </div>
  ) : null
}
const events = {
  assignment: [UserPlus, 'Assignment'],
  mention: [AtSign, 'Mention'],
  comment: [MessageCircle, 'Comment'],
  report: [ClipboardCheck, 'Daily report'],
  reminder: [BellRing, 'Reminder'],
  update: [Bell, 'Update'],
} as const
function NoticeList({ items }: { items: Notice[] }) {
  const navigate = useNavigate()
  const { fmt, run, open, today, settings, data } = useOps()
  const dates = items.map((n) => dayjs(n.createdAt).tz(settings.timezone))
  const yesterday = dayjs(today).subtract(1, 'day').format('YYYY-MM-DD')
  const mark = (n: Notice) => run(() => liveWrite('notice', {}, n.id), '', 'notices').catch(() => null)
  return items.map((n, i) => {
    const day = dates[i].format('YYYY-MM-DD')
    const actor = data.users.find((u) => u.id === n.actor)
    const [Icon, label] = events[n.category]
    return (
      <div key={n.id}>
        {(!i || day !== dates[i - 1].format('YYYY-MM-DD')) && (
          <h2>{day === today ? 'Today' : day === yesterday ? 'Yesterday' : fmt(day)}</h2>
        )}
        <article className={n.seen ? 'notice' : 'notice unread'}>
          <button
            className="plain noticeOpen"
            onClick={async () => {
              if (!n.seen) await mark(n)
              if (n.document) navigate(`/projects/${n.entity}?tab=documents&access=${n.document}`)
              else if (n.kind === 'renewals') navigate('/renewals/' + n.entity)
              else if (n.kind === 'alerts') navigate('/alerts/' + n.entity)
              else if (n.review) navigate(`/submissions?date=${n.entity}&review=${n.review}`)
              else if (n.activity) navigate(`/team-activities?date=${n.entity}&activity=${n.activity}`)
              else if (n.kind === 'daily') navigate('/daily?date=' + n.entity)
              else if (n.comment)
                navigate(
                  `/${n.kind}/${n.entity}?tab=${n.kind === 'schedules' ? 'discussion' : 'comments'}`,
                )
              else open(n.kind, n.entity)
            }}
          >
            <span className="noticeFace" data-event={n.category}>
              {actor && <MemberAvatar user={actor} size={40} />}
              <Icon />
            </span>
            <span className="noticeBody">
              <small>
                {label} ·{' '}
                {n.kind === 'daily'
                  ? 'Daily activity'
                  : n.kind === 'renewals'
                    ? 'Renewal'
                    : n.kind === 'alerts'
                      ? 'Monitoring alert'
                      : labels[n.kind]}
                <time dateTime={n.createdAt}>{dates[i].format(settings.timeFormat)}</time>
              </small>
              <span>{n.text}</span>
            </span>
          </button>
          {!n.seen && (
            <Tooltip title="Mark as read">
              <Button
                aria-label="Mark as read"
                type="text"
                shape="circle"
                onClick={() => mark(n)}
                icon={<MailOpen />}
              />
            </Tooltip>
          )}
        </article>
      </div>
    )
  })
}
export function Notifications() {
  const { page, go, field } = usePageURL(),
    [filter, change] = field('filter', 'All', inboxFilters),
    { run, mobile, phone } = useOps(),
    { data, error, isPending, refetch } = useInbox(page, filter, phone ? 15 : 50)
  return (
    <section className="page inbox">
      <div className="toolbar">
        <h1>Notifications</h1>
        {!!data?.unread && (
          <span className="inboxCount" aria-label={`${data.unread} unread`}>
            {countText(data.unread)}
            {!mobile && ' unread'}
          </span>
        )}
        <div className="spacer" />
        {!!data?.unread && (
          <Button
            type={mobile ? 'text' : 'default'}
            aria-label="Mark all as read"
            icon={<CheckCheck />}
            onClick={() =>
              run(() => liveWrite('notice', {}, 'all'), 'All read', 'notices')
                .then(() => go(1))
                .catch(() => null)
            }
          >
            {mobile ? 'Mark all read' : 'Mark all as read'}
          </Button>
        )}
      </div>
      <div className="surface inboxList">
        <PushPreference />
        <Segmented
          block
          aria-label="Notification filter"
          options={inboxFilters.map(viewOption)}
          value={filter}
          onChange={change}
        />
        {isPending ? (
          <Loading />
        ) : error ? (
          <Retry error={error} retry={refetch} />
        ) : !data.items.length ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              filter === 'Unread'
                ? 'You’re all caught up'
                : filter === 'Mentions'
                  ? 'No mentions yet'
                  : 'No notifications yet'
            }
          />
        ) : (
          <NoticeList items={data.items} />
        )}
      </div>
      <Pager page={page} go={go} more={data?.more} />
    </section>
  )
}
const sharedKinds = [
  { value: 'renewals', label: 'Renewal' },
  { value: 'daily', label: 'Daily activity' },
  { value: 'day-reports', label: 'Daily report' },
  ...kinds
    .filter((k) => k !== 'teams' && k !== 'users')
    .map((value) => ({ value, label: labels[value] })),
]
const auditKinds = [
  { value: 'alerts', label: 'Monitoring alert' },
  { value: 'labs', label: 'Engineering Labs' },
  { value: 'auth', label: 'Authentication' },
  { value: 'phones', label: 'Android device' },
  { value: 'settings', label: 'Settings' },
  { value: 'users', label: labels.users },
  { value: 'teams', label: labels.teams },
  ...sharedKinds,
]

export function Feed({
  entity,
  audit = false,
  mini = false,
  table = false,
  profile = false,
}: {
  entity?: string
  audit?: boolean
  mini?: boolean
  table?: boolean
  profile?: boolean
}) {
  const [selected, select] = useState<Activity>()
  const categories = audit ? auditKinds : sharedKinds
  const title = audit ? 'Audit log' : 'Change log'
  const url = usePageURL()
  const { page, go, field } = url,
    [search, set] = field('q'),
    [type, setType] = field(
      'kind',
      '',
      categories.map((k) => k.value),
    ),
    q = useDelay(search)
  const date = table || profile ? url.date('date', '') : ''
  const filter = table || profile ? `&kind=${table ? type : ''}&date=${date}` : ''
  const { data: records, name, fmt, open, settings, mobile } = useOps()
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['log', entity, audit, page, q, mini, profile, filter, settings.timezone],
    queryFn: async () =>
      z
        .object({ items: z.array(activitySchema), more: z.boolean() })
        .parse(
          await api(
            `activity?audit=${audit}&page=${page}&entity=${entity ?? ''}&q=${encodeURIComponent(q)}&limit=${profile ? 8 : mini ? 10 : 50}${filter}`,
          ),
        ),
  })
  function target(r: Activity) {
    const k = kinds.find((v) => v === r.kind)
    const row = k && records[k].find((v) => v.id === r.entity)
    if (row && k)
      return (
        <button className="plain link" onClick={() => open(k, r.entity)}>
          {titleOf(row)}
        </button>
      )
    if (r.kind === 'auth' || r.kind === 'day-reports')
      return r.entity === 'unknown' ? 'Unknown account' : name(r.entity)
    return `${auditKinds.find((item) => item.value === r.kind)?.label ?? r.kind}: ${r.entity}`
  }
  function changes(r: Activity) {
    if (mini || (!r.before && !r.after)) return null
    return (
      <Button size="small" type="link" onClick={() => select(r)}>
        Changes
      </Button>
    )
  }
  return (
    <section className={table ? 'page auditPage' : profile ? 'page profileLog' : 'page'}>
      {selected && (
        <ChangeDetails
          entry={selected}
          category={auditKinds.find((k) => k.value === selected.kind)?.label ?? selected.kind}
          close={() => select(undefined)}
        />
      )}
      {!mini && (
        <div className="toolbar">
          {!entity && !table && <h1>{title}</h1>}
          <Input
            allowClear
            prefix={(table || profile) && <Search />}
            placeholder="Search activity"
            maxLength={100}
            value={search}
            onChange={(e) => set(e.target.value)}
          />
          {(table || profile) && (
            <>
              {table && (
                <Select
                  aria-label={`${title} category`}
                  placeholder="All categories"
                  allowClear
                  options={categories}
                  value={type || undefined}
                  onChange={setType}
                />
              )}
              {mobile ? (
                <Input
                  type="date"
                  aria-label={`${title} date`}
                  value={date}
                  onChange={(e) => url.update({ date: e.target.value, page: '' })}
                />
              ) : (
                <DatePicker
                  aria-label={`${title} date`}
                  placeholder="All dates"
                  value={date ? dayjs(date) : null}
                  format={settings.dateFormat}
                  onChange={(d) => url.update({ date: d?.format('YYYY-MM-DD'), page: undefined })}
                />
              )}
              {(type || date || search) && (
                <Button type="text" onClick={() => url.update({ kind: '', date: '', q: '', page: '' })}>
                  Clear filters
                </Button>
              )}
            </>
          )}
        </div>
      )}
      <div className={mini ? '' : 'surface scroll'}>
        {isPending ? (
          <Loading />
        ) : error ? (
          <Retry error={error} retry={refetch} />
        ) : !data.items.length ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
        ) : profile ? (
          <div className="memberHistory">
            {data.items.map((r) => {
              const actor = records.users.find((u) => u.id === r.actor)
              return (
                <article key={r.id}>
                  {actor ? <MemberAvatar user={actor} size={32} /> : <Bell />}
                  <div>
                    <strong>{r.action}</strong>
                    <small>
                      {name(r.actor)} · <time dateTime={r.createdAt}>{fmt(r.createdAt)}</time>
                    </small>
                  </div>
                  {changes(r)}
                </article>
              )
            })}
          </div>
        ) : table ? (
          <div className="auditList" role="table" aria-label={title}>
            <div className="auditLabels" role="row">
              <span role="columnheader">Time</span>
              <span role="columnheader">Actor</span>
              <span role="columnheader">Action</span>
              <span role="columnheader">Target</span>
              <span role="columnheader">Details</span>
            </div>
            {data.items.map((r) => (
              <div role="row" key={r.id}>
                <time role="cell" dateTime={r.createdAt}>
                  {fmt(r.createdAt)}
                </time>
                <strong role="cell">{name(r.actor)}</strong>
                <span role="cell" className={r.action === 'Sign-in failed' ? 'late' : ''}>
                  {r.action}
                </span>
                <span role="cell">{target(r)}</span>
                <div role="cell">{changes(r)}</div>
              </div>
            ))}
          </div>
        ) : (
          <Timeline
            items={data.items.map((r) => ({
              content: (
                <div>
                  <strong>{name(r.actor)}</strong> · {r.action} {target(r)}
                  <small>
                    {fmt(r.createdAt)} {changes(r)}
                  </small>
                </div>
              ),
            }))}
          />
        )}
      </div>
      {!mini && <Pager page={page} go={go} more={data?.more} />}
    </section>
  )
}
