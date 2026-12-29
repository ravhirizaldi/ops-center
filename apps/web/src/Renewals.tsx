import { countText } from './Count'
import { lazy, Suspense, useState } from 'react'
import { viewOption } from './viewIcons'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  Button,
  ConfigProvider,
  DatePicker,
  Drawer,
  Input,
  Pagination,
  Segmented,
  Table,
  Tag,
  type TableColumnsType,
} from 'antd'
import { PageSize, Select } from './Pickers'
import { CalendarClock, ChevronRight, Download, Plus, Search } from 'lucide-react'
import { useWorkSidebar } from './WorkSidebar'
import { renewalDays, renewalExpiry, renewalSchema, renewalStates, type Renewal } from '@ops/shared'
import { z } from 'zod'
import { api, dayjs, options, projectGroups, useOps } from './store'
import { usePageURL, useTableURL } from './navigation'
import { EmptyWork, Loading, Retry } from './Feedback'
import { Person, Status } from './Collection'
import { RenewalEditor, RenewalDetails } from './RenewalDetails'
import './renewals.css'

const Calendar = lazy(() => import('./RenewalCalendar'))
const views = ['Records', 'Calendar']
const quickQueues = ['All', 'Within 30 days', 'Expired']
const legacyQueues: Record<string, string> = {
  Upcoming: 'Valid',
  Expired: 'Expired',
  'In progress': 'Renewal in Progress',
  Renewed: 'Previously renewed',
}
const response = z.object({ items: renewalSchema.array(), more: z.boolean() })
async function records() {
  const rows: Renewal[] = []
  for (let page = 1; ; page++) {
    const data = response.parse(await api(`renewals?limit=100&page=${page}`))
    rows.push(...data.items)
    if (!data.more) return rows
  }
}
export default function Renewals() {
  const { id } = useParams()
  return id ? <RenewalDetails key={id} id={id} /> : <Tracker />
}
function Tracker() {
  const { data, me, name, fmt, settings, today, mobile, project } = useOps()
  const query = useQuery({ queryKey: ['renewals', me.id], queryFn: records })
  const [adding, add] = useState(false)
  const [previewId, inspect] = useState<string>()
  const url = usePageURL(),
    table = useTableURL<Renewal>(),
    navigate = useNavigate()
  const [view, setView] = url.field('view', 'Records', views)
  const calendar = view === 'Calendar'
  const [q, search] = url.field('q')
  const side = useWorkSidebar()
  if (query.error) return <Retry error={query.error} retry={query.refetch} />
  if (!query.data) return <Loading />
  const all = query.data
  const preview = all.find((r) => r.id === previewId)
  const clients = new Map(data.clients.map((r) => [r.id, r.name]))
  const customer = (r: Renewal) => (r.customer ? (clients.get(r.customer) ?? '—') : 'Internal')
  const days = (r: Renewal) => renewalDays(r.end, today)
  const expiry = (r: Renewal) => renewalExpiry(r, today)
  const eligible = (r: Renewal) => !['Archived', 'Cancelled'].includes(r.status)
  const distinct = (field: 'vendor' | 'category') =>
    options([...new Set(all.map((r) => r[field]))].sort())
  const filters = [
    ['category', 'Category', distinct('category')],
    [
      'customer',
      'Customer',
      [
        { value: 'internal', label: 'Internal (no customer)' },
        ...data.clients.map((r) => ({ value: r.id, label: r.name })),
      ],
    ],
    ['project', 'Project', projectGroups(data.projects, undefined, true)],
    ['pic', 'Assigned PIC', data.users.map((r) => ({ value: r.id, label: r.name }))],
    ['vendor', 'Vendor', distinct('vendor')],
    ['auto', 'Auto-renewal', options(['Yes', 'No'])],
  ] as const
  const from = url.date('from', ''),
    to = url.date('to', '')
  const count = filters.filter(([k]) => url.params.get(k)).length + Number(!!(from || to))
  const matches = all.filter((r) => {
    if (calendar && r.status === 'Archived') return false
    if ((from && r.end < from) || (to && r.end > to)) return false
    if (
      q &&
      ![r.name, customer(r), r.vendor, r.contract, r.description, ...r.tags]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase())
    )
      return false
    return filters.every(([key]) => {
      const v = url.params.get(key)
      if (!v) return true
      if (key === 'customer' && v === 'internal') return !r.customer
      return key === 'auto' ? r.auto === (v === 'Yes') : r[key] === v
    })
  })
  const [legacy] = url.field('queue', '', Object.keys(legacyQueues))
  const selected = url.params.get('status') || legacyQueues[legacy] || 'All'
  const status =
    calendar && selected === 'Archived'
      ? 'All'
      : selected === 'Expiring Soon'
        ? 'Within 30 days'
        : selected
  function inQueue(r: Renewal, value: string) {
    switch (value) {
      case 'All':
        return true
      case 'Expired':
        return expiry(r) === 'Expired'
      case 'Within 7 days':
        return eligible(r) && days(r) >= 0 && days(r) <= 7
      case 'Within 30 days':
        return expiry(r) === 'Expiring Soon'
      case 'Valid':
        return eligible(r) && days(r) >= 0
      case 'Previously renewed':
        return eligible(r) && !!r.renewedAt
      default:
        return r.status === value
    }
  }
  const choice = (value: string, label = value) => ({
    value,
    label: `${label} (${countText(matches.filter((r) => inQueue(r, value)).length)})`,
  })
  const queues = [
    choice('All', 'All renewals'),
    {
      label: 'Expiry',
      options: [
        choice('Expired'),
        choice('Within 7 days'),
        choice('Within 30 days'),
        choice('Valid', 'Upcoming'),
      ],
    },
    {
      label: 'Workflow',
      options: renewalStates
        .filter((s) => !calendar || s !== 'Archived')
        .map((s) => choice(s, s === 'Renewal in Progress' ? 'In progress' : s)),
    },
    { label: 'History', options: [choice('Previously renewed')] },
  ]
  const rows = matches.filter((r) => inQueue(r, status))
  const soon = all.filter((r) => expiry(r) === 'Expiring Soon').length
  const expired = all.filter((r) => expiry(r) === 'Expired').length
  const next = all.find((r) => eligible(r) && days(r) >= 0)
  const selectQueue = (value: string) =>
    url.update({ status: value === 'All' ? '' : value, queue: '', page: '' })
  const history = status === 'Previously renewed'
  function exportRows() {
    const values = [
      [
        'Service',
        'Customer',
        'Category',
        'Vendor',
        'Contract',
        'Project',
        'PIC',
        'Start',
        'Expiry',
        'Expiry status',
        'Workflow',
        'Cost',
        'Currency',
        'Auto-renewal',
        'Tags',
        'Updated',
      ],
      ...rows.map((r) => [
        r.name,
        customer(r),
        r.category,
        r.vendor,
        r.contract,
        r.project ? project(r.project) : '',
        name(r.pic),
        r.start,
        r.end,
        expiry(r),
        r.status,
        String(r.cost),
        r.currency,
        r.auto ? 'Yes' : 'No',
        r.tags.join(', '),
        r.updatedAt,
      ]),
    ]
    const csv = values
      .map((line) =>
        line.map((v) => `"${(/^\s*[=+\-@]/.test(v) ? "'" : '') + v.replaceAll('"', '""')}"`).join(','),
      )
      .join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `renewals-${today}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const sorts: [string, string, (r: Renewal) => string][] = [
    ['end', 'Expiry', (r) => r.end],
    ['name', 'Service', (r) => r.name],
    ['category', 'Category', (r) => r.category],
    ['customer', 'Customer', customer],
    ['pic', 'Assigned PIC', (r) => name(r.pic)],
    ['status', 'Workflow', (r) => r.status],
    ['updatedAt', 'Updated', (r) => r.updatedAt],
  ]
  const sorted = sorts.find(([key]) => table.order(key))
  if (sorted) {
    const [key, , get] = sorted
    const direction = table.order(key) === 'ascend' ? 1 : -1
    rows.sort((a, b) => direction * get(a).localeCompare(get(b)))
  } else if (history) rows.sort((a, b) => b.renewedAt!.localeCompare(a.renewedAt!))
  else if (status === 'Expired') rows.reverse()
  else rows.sort((a, b) => Number(eligible(b)) - Number(eligible(a)))
  const sort = (key: string) => ({ key, sorter: true, sortOrder: table.order(key) })
  function expiryLabel(r: Renewal) {
    if (!eligible(r)) return null
    const n = days(r)
    const length = `${Math.abs(n)} ${Math.abs(n) === 1 ? 'day' : 'days'}`
    return (
      <small className={n < 0 ? 'late' : n <= 30 ? 'renewSoon' : undefined}>
        {n < 0 ? `${length} overdue` : n === 0 ? 'Today' : `${length} left`}
      </small>
    )
  }
  const lastChange = (r: Renewal) => (
    <small>
      {history ? 'Renewed' : 'Updated'} {fmt(history ? r.renewedAt : r.updatedAt, 'date')}
    </small>
  )
  const columns: TableColumnsType<Renewal> = [
    {
      title: 'Service',
      width: '25%',
      ...sort('name'),
      render: (_, r) => (
        <>
          <button className="plain link" onClick={() => inspect(r.id)}>
            <strong>{r.name}</strong>
          </button>
          <small>{r.category}</small>
        </>
      ),
    },
    {
      title: 'Expiry',
      width: '18%',
      ...sort('end'),
      render: (_, r) => (
        <>
          {fmt(r.end)}
          {expiryLabel(r)}
        </>
      ),
    },
    { title: 'Customer', ...sort('customer'), render: (_, r) => customer(r) },
    { title: 'PIC', ...sort('pic'), render: (_, r) => <Person id={r.pic} /> },
    {
      title: 'Workflow',
      width: '20%',
      ...sort('status'),
      render: (_, r) => (
        <>
          <Tag color={r.status === 'Renewal in Progress' ? 'blue' : eligible(r) ? 'green' : 'default'}>
            {r.status === 'Renewal in Progress' ? 'In progress' : r.status}
          </Tag>
          {lastChange(r)}
        </>
      ),
    },
  ]
  const size = table.size
  const current = Math.min(table.current, Math.ceil(rows.length / size) || 1)
  const empty = (
    <EmptyWork icon={CalendarClock} title={all.length ? 'No matching renewals' : 'No renewals yet'}>
      {!!all.length && <Link to="/renewals">Show all renewals</Link>}
    </EmptyWork>
  )
  return (
    <section className="page renewals workDesk taskDesk">
      {preview && (
        <Drawer
          open
          title="Renewal"
          onClose={() => inspect(undefined)}
          size={480}
          footer={
            <Button type="primary" onClick={() => navigate('/renewals/' + preview.id)}>
              Open full page
            </Button>
          }
        >
          <div className="projectBrief" data-service="true">
            <header>
              <img src="/orbi-service.svg" alt="" />
              <div className="tags">
                <strong>{preview.category}</strong>
                <Status value={preview.status} />
              </div>
              <h2>{preview.name}</h2>
              {customer(preview)}
            </header>
            <section>
              <div className="line">
                <h3>{expiry(preview)}</h3>
                {expiryLabel(preview)}
              </div>
              <div className="briefDates">
                <div>
                  <small>Start date</small>
                  {fmt(preview.start)}
                </div>
                <div>
                  <small>Expiry date</small>
                  {fmt(preview.end)}
                </div>
              </div>
            </section>
            <section>
              <h3>Assigned PIC</h3>
              <Person id={preview.pic} />
              {preview.vendor && <div>Vendor · {preview.vendor}</div>}
              {preview.project && (
                <Link to={'/projects/' + preview.project}>{project(preview.project)}</Link>
              )}
            </section>
          </div>
        </Drawer>
      )}
      <div className="workOrbit taskOrbit renewalOrbit">
        <div className="orbitTitle">
          <img src="/orbi-service.svg" alt="" />
          <div>
            <h1>Renewal Tracker</h1>
            <span>
              {soon
                ? `${countText(soon)} expiring within 30 days`
                : next
                  ? `Next expiry · ${fmt(next.end)}`
                  : 'No upcoming renewals'}
              {expired > 0 && ` · ${countText(expired)} expired`}
            </span>
          </div>
        </div>
        <div className="spacer" />
        <Segmented
          aria-label="Renewal view"
          options={views.map(viewOption)}
          value={view}
          onChange={setView}
        />
        <Button type="primary" icon={<Plus />} onClick={() => add(true)}>
          {mobile ? 'Add' : 'Add renewal'}
        </Button>
      </div>
      {adding && (
        <RenewalEditor
          close={() => add(false)}
          saved={(r) => {
            add(false)
            navigate('/renewals/' + r.id)
          }}
        />
      )}
      {side.sidebar(
        'Filter renewals',
        <div className="renewalFilters">
          <h3>Renewal queue</h3>
          <Select aria-label="Renewal queue" value={status} options={queues} onChange={selectQueue} />
          <h3>Filters</h3>
          {filters.map(([key, label, choices]) => (
            <Select<string>
              key={key}
              aria-label={label}
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              placeholder={label}
              options={[...choices]}
              value={url.params.get(key) || undefined}
              onChange={(v) => url.update({ [key]: v, page: '' })}
            />
          ))}
          {mobile ? (
            <div className="phoneRange">
              {['from', 'to'].map((key) => (
                <label key={key}>
                  Expiry {key}
                  <Input
                    type="date"
                    value={key === 'from' ? from : to}
                    min={key === 'to' ? from : undefined}
                    max={key === 'from' ? to : undefined}
                    onChange={(e) => url.update({ [key]: e.target.value, page: '' })}
                  />
                </label>
              ))}
            </div>
          ) : (
            <DatePicker.RangePicker
              placeholder={['Expiry from', 'Expiry to']}
              format={settings.dateFormat}
              value={from && to ? [dayjs(from), dayjs(to)] : null}
              onChange={(v) =>
                url.update({
                  from: v?.[0]?.format('YYYY-MM-DD'),
                  to: v?.[1]?.format('YYYY-MM-DD'),
                  page: '',
                })
              }
            />
          )}
          {!calendar && (
            <Select
              aria-label="Sort renewals"
              allowClear
              placeholder="Sort renewals"
              value={url.params.get('sort') || undefined}
              onChange={(v) => url.update({ sort: v, page: '' })}
              options={sorts.flatMap(([key, label]) =>
                ['ascend', 'descend'].map((dir) => ({
                  value: `${key}:${dir}`,
                  label: `${label} ${dir === 'ascend' ? '↑' : '↓'}`,
                })),
              )}
            />
          )}
        </div>,
        <Button onClick={() => navigate('/renewals?view=' + view)}>Clear filters</Button>,
      )}
      <div className={!calendar && !mobile ? 'surface flush recordTable' : 'collectionViews'}>
        <ConfigProvider componentSize={mobile ? 'large' : 'middle'}>
          <div className="toolbar filters renewalTools">
            {side.trigger('Filter renewals', count + Number(!quickQueues.includes(status)))}
            <Input
              allowClear
              prefix={<Search />}
              aria-label="Search renewals"
              placeholder="Search renewals"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <div className="renewalQueues">
              {quickQueues.map((key) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={status === key}
                  onClick={() => selectQueue(key)}
                >
                  {key === 'Within 30 days' ? 'Expiring soon' : key}
                  <span>{countText(matches.filter((r) => inQueue(r, key)).length)}</span>
                </button>
              ))}
              {!quickQueues.includes(status) && (
                <Tag closable onClose={() => selectQueue('All')}>
                  {status}
                </Tag>
              )}
            </div>
            <div className="spacer" />
            <Button
              icon={<Download />}
              aria-label="Export CSV"
              title="Export CSV"
              disabled={!rows.length}
              onClick={exportRows}
            />
          </div>
        </ConfigProvider>
        {calendar ? (
          <Suspense fallback={<Loading />}>
            <Calendar rows={rows} inspect={inspect} />
          </Suspense>
        ) : mobile ? (
          <div className="phoneList">
            {rows.slice((current - 1) * size, current * size).map((r) => (
              <button className="phoneItem" onClick={() => inspect(r.id)} key={r.id}>
                <div>
                  <small>
                    {customer(r)} · {r.category}
                  </small>
                  <strong>{r.name}</strong>
                  <span>
                    {r.status} · {name(r.pic)}
                  </span>
                  <span>
                    Expires {fmt(r.end)} {expiryLabel(r)}
                  </span>
                  {lastChange(r)}
                </div>
                <ChevronRight aria-hidden />
              </button>
            ))}
            {!rows.length && <div className="surface">{empty}</div>}
            <Pagination
              simple={{ readOnly: true }}
              hideOnSinglePage
              total={rows.length}
              current={current}
              pageSize={size}
              showSizeChanger
              components={{ sizeChanger: PageSize }}
              onChange={(page, size) => url.update({ page, size })}
            />
          </div>
        ) : (
          <Table
            className="gridtable"
            scroll={{ x: 630, y: '100%' }}
            rowKey="id"
            columns={columns}
            dataSource={rows}
            tableLayout="fixed"
            size="middle"
            onChange={(pagination, filters, sorter, extra) => {
              if (extra.action === 'paginate')
                url.update({ page: pagination.current, size: pagination.pageSize })
              else table.onChange(pagination, filters, sorter, extra)
            }}
            pagination={{
              current,
              pageSize: size,
              showSizeChanger: true,
              hideOnSinglePage: true,
            }}
            locale={{ emptyText: empty }}
          />
        )}
      </div>
    </section>
  )
}
