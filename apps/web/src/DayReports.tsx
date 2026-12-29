import { countText } from './Count'
import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, DatePicker, Drawer, Empty, Input, Progress } from 'antd'
import { Popconfirm, Select } from './Pickers'
import { Loading, Retry } from './Feedback'
import {
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  FilePenLine,
  Headset,
  Moon,
  Search,
  Send,
  TreePalm,
  Users,
} from 'lucide-react'
import { dayReport, reportStates, minutes, type DayReport } from '@ops/shared'
import { api, dayjs, useOps } from './store'
import { dateKey, duration, enrich, useDaily } from './daily'
import { MemberAvatar, Status } from './Collection'
import { usePageURL } from './navigation'
import { useWorkSidebar } from './WorkSidebar'
import { plain } from './Notes'
import './submissions.css'

const Detail = lazy(() => import('./Activities').then((m) => ({ default: m.Detail })))
const path = (date: string) => 'day-reports?date=' + date
export function useDay(date: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['day-reports', date],
    queryFn: async () => dayReport.array().parse(await api(path(date))),
  })
}

export function SignDay({ row, review = false }: { row: DayReport; review?: boolean }) {
  const { run, fmt } = useOps()
  const [busy, set] = useState(false)
  const label = review ? 'Mark reviewed' : 'Submit day'
  if (!review && (row.submittedAt || (!row.count && !row.coverage))) return <Status value={row.status} />
  return (
    <Popconfirm
      title={`${label}?`}
      okText={label}
      description={
        <div className="dayConfirmation">
          <time dateTime={row.date}>
            {dayjs(row.date).format('dddd')}, {fmt(row.date)}
          </time>
          <dl>
            <div>
              <dt>Activities</dt>
              <dd>{countText(row.count)}</dd>
            </div>
            <div>
              <dt>Time worked</dt>
              <dd>{duration(row.duration)}</dd>
            </div>
            {!!row.coverage && (
              <div>
                <dt>Standby coverage</dt>
                <dd>{duration(row.coverage)}</dd>
              </div>
            )}
          </dl>
          <p>Later changes reopen this report.</p>
        </div>
      }
      onConfirm={async () => {
        set(true)
        try {
          await run(
            () =>
              api(path(row.date), 'POST', {
                member: row.member,
                version: row.version,
                action: review ? 'review' : 'submit',
              }),
            review ? 'Report reviewed' : 'Day submitted',
          )
        } catch {
          /* run displays the server message */
        } finally {
          set(false)
        }
      }}
    >
      <Button
        type={review ? 'primary' : 'default'}
        loading={busy}
        icon={review ? <CheckCheck /> : <Send />}
      >
        {label}
      </Button>
    </Popconfirm>
  )
}
export function DayPicker({ date, pick }: { date: string; pick: (date: string) => void }) {
  const { today, settings, mobile } = useOps()
  const day = dayjs(date)
  return (
    <div className="dayPicker">
      <Button
        aria-label="Previous day"
        icon={<ChevronLeft />}
        onClick={() => pick(day.subtract(1, 'day').format(dateKey))}
      />
      {mobile ? (
        <Input
          type="date"
          aria-label="Reporting date"
          max={today}
          value={date}
          onChange={(e) => {
            if (e.target.value && e.target.validity.valid) pick(e.target.value)
          }}
        />
      ) : (
        <DatePicker
          allowClear={false}
          value={day}
          format={settings.dateFormat}
          aria-label="Reporting date"
          disabledDate={(d) => d.format(dateKey) > today}
          onChange={(d) => d && pick(d.format(dateKey))}
        />
      )}
      <Button
        aria-label="Next day"
        disabled={date >= today}
        icon={<ChevronRight />}
        onClick={() => pick(day.add(1, 'day').format(dateKey))}
      />
    </div>
  )
}

function Review({ row, close }: { row: DayReport; close: () => void }) {
  const { admin, data, me, name, fmt, mobile } = useOps()
  const { date, member } = row
  const query = useDaily({ from: date, to: date, member })
  const superior = data.users.find((u) => u.id === member)?.superior
  const entries = enrich(query.data ?? [], data)
  const [id, select] = usePageURL().field('activity')
  const selected = entries.find((a) => a.id === id)
  const allowed = member !== me.id && (admin || superior === me.id)
  return (
    <Drawer
      open
      onClose={close}
      push={!mobile}
      size={mobile ? '100%' : 620}
      title={name(member) + ' · ' + fmt(date)}
      extra={<Status value={row.status} />}
      footer={
        allowed &&
        row.status === 'Submitted' &&
        query.isSuccess &&
        !query.isFetching &&
        entries.length === row.count ? (
          <SignDay row={row} review />
        ) : null
      }
    >
      <div className="dayStats">
        <strong>{duration(row.duration)} worked</strong>
        <span>{duration(row.coverage)} standby</span>
      </div>
      {row.submittedAt && <p>Submitted {fmt(row.submittedAt)}</p>}
      {!row.reviewedAt && superior && <p>Reviewer: {name(superior)}</p>}
      {row.reviewedAt && (
        <p>
          Reviewed by {name(row.reviewer!)} · {fmt(row.reviewedAt)}
        </p>
      )}
      {query.error ? (
        <Retry error={query.error} retry={query.refetch} />
      ) : query.isPending ? (
        <Loading />
      ) : !entries.length ? (
        <p>No activities recorded.</p>
      ) : (
        entries.map((r) => (
          <button className="listitem" key={r.id} onClick={() => select(r.id)}>
            <div className="grow">
              <strong>{r.title}</strong>
              <small>
                {r.projectName} · {r.category}
              </small>
              {plain(r.result)}
              <small>
                {r.required && 'Follow-up required · '}
                {r.evidence} evidence
              </small>
            </div>
            <Status value={r.status} />
            <span>{r.endTime ? duration(minutes(r)) : '—'}</span>
          </button>
        ))
      )}
      {selected && (
        <Suspense fallback={<Loading />}>
          <Detail r={selected} close={() => select('')} />
        </Suspense>
      )}
    </Drawer>
  )
}
const reportIcons = {
  Missing: CircleAlert,
  Draft: FilePenLine,
  'Due today': Clock3,
  Submitted: Send,
  Reviewed: CheckCheck,
  'On leave': TreePalm,
  'Day off': Moon,
}
const reportOrder = {
  '': 'By status',
  'count:descend': 'Most activities',
  'count:ascend': 'Fewest activities',
  'time:descend': 'Most work time',
  'time:ascend': 'Least work time',
}

export default function DayReports() {
  const { today, settings, data, name, open } = useOps()
  const url = usePageURL()
  const side = useWorkSidebar()
  const [text, find] = url.field('q'),
    [status, filter] = url.field('status', '', reportStates),
    [sort, order] = url.field('sort', '', Object.keys(reportOrder)),
    [id, select] = url.field('review')
  const chosen = url.date('date', today),
    date = chosen > today ? today : chosen
  const query = useDay(date)
  const rows = query.data ?? []
  const selected = rows.find((r) => r.member === id)
  const due = rows.filter((r) => !['Day off', 'On leave'].includes(r.status))
  const submitted = due.filter((r) => r.submittedAt).length
  const waiting = due.filter((r) => r.status === 'Submitted').length
  const term = text.trim().toLowerCase()
  const matches = rows.filter((r) => name(r.member).toLowerCase().includes(term))
  const groups = reportStates.map((state) => ({
    state,
    members: matches.filter((r) => r.status === state),
  }))
  const filtered = groups.flatMap(({ state, members }) => (!status || state === status ? members : []))
  if (sort) {
    const field = sort.startsWith('count:') ? 'count' : 'duration'
    const direction = sort.endsWith(':ascend') ? 1 : -1
    filtered.sort((a, b) => direction * (a[field] - b[field]))
  }
  function cards() {
    return (
      <div className="reportCards">
        {filtered.map((r) => {
          const user = data.users.find((u) => u.id === r.member)
          const Icon = reportIcons[r.status]
          return (
            <article className="surface reportCard" key={r.member} data-status={r.status}>
              {user && (
                <button
                  className="plain reportAvatar"
                  aria-label={`Open profile for ${user.name}`}
                  onClick={() => open('users', user.id)}
                >
                  <MemberAvatar user={user} size={46} />
                </button>
              )}
              <button
                className="plain reportLink"
                onClick={() => select(r.member)}
                aria-label={`View report for ${name(r.member)}`}
              >
                <span className="reportName">
                  <strong>{name(r.member)}</strong>
                  <span>
                    <Icon aria-hidden />
                    {r.status}
                  </span>
                </span>
                {(!!r.count || !!r.coverage) && (
                  <span className="reportWork">
                    {!!r.duration && <strong>{duration(r.duration)}</strong>}
                    {!!r.count && (
                      <span>
                        {countText(r.count)} {r.count === 1 ? 'activity' : 'activities'}
                      </span>
                    )}
                    {!!r.coverage && (
                      <span>
                        <Headset /> {duration(r.coverage)} standby
                      </span>
                    )}
                  </span>
                )}
                <ChevronRight aria-hidden />
              </button>
            </article>
          )
        })}
      </div>
    )
  }
  return (
    <section className="page workDesk submissions">
      <header className="workOrbit reportOrbit">
        <div>
          <h1>Daily submissions</h1>
          <DayPicker date={date} pick={(date) => url.update({ date })} />
        </div>
        <img src="/orbi-lookout.svg" alt="" />
        {query.isSuccess && (
          <div className="reportCompletion">
            {!!due.length && (
              <Progress
                type="circle"
                strokeColor="#8ef1d7"
                railColor="#ffffff36"
                size={82}
                percent={Math.floor((100 * submitted) / due.length)}
                format={(value) => <b>{value}%</b>}
              />
            )}
            <div>
              <strong>
                {due.length
                  ? `${countText(submitted)} of ${countText(due.length)} submitted`
                  : 'No reports due'}
              </strong>
              {!!due.length && (
                <span>
                  {countText(due.length - submitted)} pending · {countText(waiting)} awaiting review
                </span>
              )}
              {!!due.length && (
                <span>
                  Due {settings.hours.end} · {settings.timezone}
                </span>
              )}
            </div>
          </div>
        )}
      </header>
      {side.sidebar(
        'Submission filters',
        <div className="workChoices" role="group" aria-label="Report status">
          <button aria-pressed={!status} onClick={() => filter('')}>
            <Users />
            All members<span>{countText(matches.length)}</span>
          </button>
          {groups.map(({ state, members }) => {
            const Icon = reportIcons[state]
            return (
              <button
                key={state}
                aria-pressed={status === state}
                onClick={() => filter(status === state ? '' : state)}
              >
                <Icon />
                {state}
                <span>{countText(members.length)}</span>
              </button>
            )
          })}
        </div>,
        <Button onClick={() => url.update({ q: '', status: '' })}>Clear filters</Button>,
      )}
      <div className="reportRoster">
        <div className="reportTools">
          {side.trigger('Submission filters', status ? 1 : 0)}
          <Input
            allowClear
            prefix={<Search />}
            aria-label="Search members"
            placeholder="Search members"
            value={text}
            onChange={(e) => find(e.target.value)}
          />
          <Select
            aria-label="Sort reports"
            placeholder="By status"
            value={sort}
            onChange={order}
            options={Object.entries(reportOrder).map(([value, label]) => ({ value, label }))}
          />
        </div>
        {query.error ? (
          <Retry error={query.error} retry={query.refetch} />
        ) : query.isPending ? (
          <Loading />
        ) : !filtered.length ? (
          <Empty
            image="/quiet-orbit.svg"
            description={status ? `No matching members · ${status}` : 'No matching members'}
          />
        ) : (
          cards()
        )}
      </div>
      {selected && <Review row={selected} close={() => select('')} />}
    </section>
  )
}
