import { countText } from './Count'
import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, DatePicker, Drawer, Empty, Input, Table } from 'antd'
import { Popconfirm, Select } from './Pickers'
import { Loading, Retry } from './Feedback'
import { CheckCheck, ChevronLeft, ChevronRight, Search, Send } from 'lucide-react'
import { dayReport, reportStates, minutes, type DayReport } from '@ops/shared'
import { api, dayjs, options, useOps, useUI } from './store'
import { dateKey, duration, enrich, useDaily } from './daily'
import { Person, Status } from './Collection'
import { usePageURL, useTableURL } from './navigation'
import { plain } from './Notes'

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
  const entries = enrich(query.data ?? [], data)
  const [id, select] = usePageURL().field('activity')
  const selected = entries.find((a) => a.id === id)
  const allowed =
    member !== me.id && (admin || data.users.find((u) => u.id === member)?.superior === me.id)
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
export default function DayReports() {
  const { today, settings, data, name, fmt, mobile } = useOps()
  const url = usePageURL(),
    table = useTableURL<DayReport>()
  const [text, find] = url.field('q'),
    [status, filter] = url.field('status', '', reportStates),
    [id, select] = url.field('review')
  const chosen = url.date('date', today),
    date = chosen > today ? today : chosen
  const query = useDay(date)
  const rows = query.data ?? []
  const selected = rows.find((r) => r.member === id)
  const compact = useUI((s) => s.compact)
  const due = rows.filter((r) => !['Day off', 'On leave'].includes(r.status))
  const filtered = rows.filter(
    (r) =>
      (!status || r.status === status) &&
      name(r.member).toLowerCase().includes(text.trim().toLowerCase()),
  )
  const reviewer = (r: DayReport) =>
    name(r.reviewer ?? data.users.find((u) => u.id === r.member)?.superior ?? '')
  return (
    <section className="page submissions">
      <div className="toolbar">
        <h1>Daily submissions</h1>
        <div className="spacer" />
        <DayPicker date={date} pick={(date) => url.update({ date })} />
      </div>
      <div className="toolbar activityControls">
        <Input
          allowClear
          prefix={<Search />}
          placeholder="Search members"
          value={text}
          onChange={(e) => find(e.target.value)}
        />
        <Select
          allowClear
          placeholder="All statuses"
          options={options(reportStates)}
          onChange={filter}
          value={status || undefined}
        />
        <div className="spacer" />
        <strong>
          {countText(due.filter((r) => r.submittedAt).length)} of {countText(due.length)} submitted
        </strong>
        <span className="muted">
          Due {settings.hours.end} · {settings.timezone}
        </span>
      </div>
      {query.error ? (
        <Retry error={query.error} retry={query.refetch} />
      ) : query.isPending ? (
        <Loading />
      ) : mobile ? (
        <div className="phoneList">
          {filtered.map((r) => (
            <article className="phoneItem" key={r.member}>
              <div>
                <Person id={r.member} />
                <Status value={r.status} />
                <span>
                  {countText(r.count)} activities · {duration(r.duration)} worked
                </span>
                {!!r.coverage && <span>{duration(r.coverage)} standby</span>}
                <small>
                  {r.submittedAt && `Submitted ${fmt(r.submittedAt, 'time')} · `}Reviewer: {reviewer(r)}
                </small>
              </div>
              <Button onClick={() => select(r.member)} aria-label={`View report for ${name(r.member)}`}>
                View
              </Button>
            </article>
          ))}
          {!filtered.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />}
        </div>
      ) : (
        <div className="surface flush scroll">
          <Table<DayReport>
            sticky
            rowKey="member"
            size={compact ? 'small' : 'middle'}
            pagination={false}
            onChange={table.onChange}
            scroll={{ x: 950 }}
            dataSource={filtered}
            columns={[
              { title: 'Member', key: 'name', width: 210, render: (_, r) => <Person id={r.member} /> },
              { title: 'Report', key: 'status', render: (_, r) => <Status value={r.status} /> },
              {
                title: 'Activities',
                key: 'count',
                dataIndex: 'count',
                render: (value: number) => countText(value),
                align: 'right',
                sortOrder: table.order('count'),
                sorter: (a, b) => a.count - b.count,
              },
              {
                title: 'Work time',
                key: 'time',
                sortOrder: table.order('time'),
                render: (_, r) => duration(r.duration),
                sorter: (a, b) => a.duration - b.duration,
              },
              {
                title: 'Standby',
                key: 'coverage',
                render: (_, r) => (r.coverage ? duration(r.coverage) : '—'),
              },
              {
                title: 'Submitted',
                key: 'submitted',
                render: (_, r) => (r.submittedAt ? fmt(r.submittedAt, 'time') : '—'),
              },
              {
                title: 'Reviewer',
                key: 'reviewer',
                render: (_, r) => reviewer(r),
              },
              {
                title: '',
                key: 'view',
                width: 80,
                fixed: 'end',
                render: (_, r) => (
                  <Button type="link" onClick={() => select(r.member)}>
                    View
                  </Button>
                ),
              },
            ]}
          />
        </div>
      )}
      {selected && <Review row={selected} close={() => select('')} />}
    </section>
  )
}
