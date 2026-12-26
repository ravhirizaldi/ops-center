import { countText } from './Count'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { viewIcon, viewOption } from './viewIcons'
import { LabShortcut } from './LabShortcut'
import { PhoneAdd, PhoneWeek } from './PhoneWeek'
import { Dropdown, Popconfirm, Popover, Select } from './Pickers'
import {
  Button,
  DatePicker,
  Modal,
  Drawer,
  Pagination,
  Input,
  Progress,
  Segmented,
  Table,
  Tag,
  Tooltip,
  type TableColumnsType,
} from 'antd'
import { dailyStates, minutes, overlappingEvents, summarize } from '@ops/shared'
import {
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Copy,
  CornerUpRight,
  Download,
  FileText,
  FolderKanban,
  Funnel,
  Hash,
  Inbox,
  LayoutGrid,
  ListChecks,
  MapPin,
  NotebookPen,
  Paperclip,
  Plus,
  Search,
  Link2,
  Pencil,
  Trash2,
  Users,
} from 'lucide-react'
import { Link } from 'react-router'
import { Notes, plain } from './Notes'
import { FileLabel } from './FileLabel'
import { api, dayjs, options, projectGroups, useOps, useUI } from './store'
import {
  chronological,
  assignedEvents,
  eventFields,
  onDate,
  dateKey,
  distributions,
  duration,
  enrich,
  groups,
  metrics,
  monday,
  useDaily,
  type Entry,
} from './daily'
import { Person, Status } from './Collection'
import { usePageURL, useTableURL } from './navigation'
import { DayPicker, SignDay, useDay } from './DayReports'
import { EmptyWork, Loading, Retry, useFeedback } from './Feedback'
import './activities.css'

const Preview = lazy(() => import('./Preview'))
const factIcons = {
  Event: CalendarDays,
  Project: FolderKanban,
  Task: ListChecks,
  Client: Building2,
  Location: MapPin,
  'Work mode': BriefcaseBusiness,
  Category: LayoutGrid,
  Source: Inbox,
  Reference: Hash,
}
const titles = {
  daily: 'My Daily Activities',
  'team-activities': 'Team Activities',
  weekly: 'Weekly Activity Report',
  monthly: 'Monthly Activity Report',
  related: 'Activities',
}
type Filter =
  | 'member'
  | 'project'
  | 'clientName'
  | 'team'
  | 'source'
  | 'category'
  | 'status'
  | 'location'
  | 'required'
type Show = (r: Entry) => void
export function Detail({ r, close }: { r: Entry; close: () => void }) {
  const { logWork, me, admin, fmt, run, edit, data, mobile } = useOps()
  const Panel = mobile ? Drawer : Modal
  const { file, preview } = usePageURL()
  const doc = r.files.find((d) => d.id === file)
  const writable = admin || r.member === me.id
  const finished = r.status === 'Completed' || r.status === 'Cancelled'
  const related = (path: string, label: string) => (
    <Link to={path}>
      {label}
      {mobile && <ChevronRight aria-hidden />}
    </Link>
  )
  return (
    <Panel
      open
      {...(mobile
        ? {
            rootClassName: 'activitySheet',
            placement: 'bottom' as const,
            size: 'auto',
            push: false,
            closable: { placement: 'end' as const },
            onClose: close,
          }
        : { centered: true, width: 720, onCancel: close })}
      className="activityDetail"
      title={
        <time className="activityDate" dateTime={r.date}>
          <CalendarDays aria-hidden />
          {dayjs(r.date).format('dddd')}, {fmt(r.date)}
        </time>
      }
      footer={
        <div className="activityActions">
          <LabShortcut href={`/team-activities?date=${r.date}&activity=${r.id}`} />
          {writable && (
            <Popconfirm
              danger
              title="Remove activity and evidence?"
              description="This entry will leave all activity reports."
              okText="Remove"
              onConfirm={async () => {
                if (
                  await run(
                    () => api(`daily/${r.id}?version=${r.version}`, 'DELETE'),
                    'Activity removed',
                  ).catch(() => null)
                )
                  close()
              }}
            >
              <Button danger type="text" aria-label="Remove" title="Remove activity" icon={<Trash2 />} />
            </Popconfirm>
          )}
          <Button
            icon={finished ? <Copy /> : <CornerUpRight />}
            onClick={() => {
              close()
              logWork({ copy: r })
            }}
          >
            {finished ? 'Duplicate' : 'Continue today'}
          </Button>
          {writable && (
            <Button
              type="primary"
              icon={<Pencil />}
              onClick={() => {
                close()
                logWork({ row: r })
              }}
            >
              Edit activity
            </Button>
          )}
        </div>
      }
    >
      <div className="activityStamp">
        <h2>{r.title}</h2>
        {r.startTime && (
          <div className="activityInterval">
            {!r.endTime && <Clock aria-hidden />}
            <time dateTime={r.startTime}>{r.startTime}</time>
            {r.endTime && (
              <>
                <span>{duration(minutes(r))}</span>
                <time dateTime={r.endTime}>{r.endTime}</time>
              </>
            )}
          </div>
        )}
      </div>
      <div className="activityByline">
        <Person id={r.member} />
        <Status value={r.status} />
        {r.required && <Tag color="orange">Follow-up required</Tag>}
        {r.chargeable && <Tag color="blue">Chargeable</Tag>}
      </div>
      <dl className="activityFacts">
        {Object.entries({
          Event:
            r.event &&
            related(
              '/schedules/' + r.event,
              data.schedules.find((e) => e.id === r.event)?.title ?? 'View event',
            ),
          Project: r.project ? related('/projects/' + r.project, r.projectName) : r.projectName,
          Task: r.task && related('/tasks/' + r.task, r.taskName),
          Client: r.clientName,
          Location: r.location,
          'Work mode': r.workMode,
          Category: r.category,
          Source: r.source,
          Reference: r.ticket,
        }).map(([label, value]) => {
          const Icon = factIcons[label as keyof typeof factIcons]
          return (
            value && (
              <div key={label}>
                <dt>
                  <Icon aria-hidden />
                  {label}
                </dt>
                <dd>{value}</dd>
              </div>
            )
          )
        })}
      </dl>
      {Object.entries({
        Request: r.request,
        'Work performed': r.performed,
        'Result or remarks': r.result,
        'Follow-up actions': r.followUp,
      }).map(
        ([key, v]) =>
          v && (
            <section key={key}>
              <h3>{key}</h3>
              <Notes text={v} />
            </section>
          ),
      )}
      {writable && !r.task && (r.required || !finished) && (
        <Button
          type="link"
          className="activityFollowUp"
          icon={<CornerUpRight />}
          onClick={() => {
            close()
            edit(
              'tasks',
              undefined,
              {
                title: (plain(r.followUp) || r.title).slice(0, 150),
                description: [r.title, plain(r.followUp), plain(r.result)]
                  .filter(Boolean)
                  .join('\n')
                  .slice(0, 6000),
                assignee: r.member,
                project: r.project,
                status: 'To Do',
              },
              { id: r.id, version: r.version },
            )
          }}
        >
          Create follow-up task
        </Button>
      )}
      {!!r.evidence && (
        <section className="evidenceFiles">
          <h3>Evidence and references · {r.evidence}</h3>
          {r.files.map((f) => (
            <div className="row" key={f.id}>
              <button className="record fileOpen" aria-label={f.name} onClick={() => preview(f.id)}>
                {!f.mime.startsWith('image/') && <FileText />}
                <FileLabel file={f} />
              </button>
              <Button
                type="text"
                href={'/api/files/' + f.id}
                download={f.name}
                aria-label={'Download ' + f.name}
                icon={<Download />}
              />
              {writable && (
                <Popconfirm
                  danger
                  title="Remove evidence?"
                  description={f.name}
                  onConfirm={() =>
                    run(
                      () => api(`files/${f.id}?version=${f.version}`, 'DELETE'),
                      'Evidence removed',
                    ).catch(() => null)
                  }
                >
                  <Button danger type="text" aria-label={'Remove ' + f.name} icon={<Trash2 />} />
                </Popconfirm>
              )}
            </div>
          ))}
          {r.links.map((url) => (
            <div className="row" key={url}>
              <Link2 />
              <a href={url} target="_blank" rel="noreferrer">
                {url}
              </a>
            </div>
          ))}
        </section>
      )}
      {doc && (
        <Suspense fallback={<Loading />}>
          <Preview doc={doc} close={() => preview(undefined)} gallery={r.files} />
        </Suspense>
      )}
    </Panel>
  )
}

function Report({ rows, show }: { rows: Entry[]; show: Show }) {
  const { fmt, mobile } = useOps()
  const explanation = (
    <small>
      Open includes in progress, pending and blocked. Completion rate is completed divided by all
      activities, including cancellations.
    </small>
  )
  const weeks = groups(rows, (r) => monday(r.date))
  return (
    <div className="surface reportBody">
      <div className="reportSummary">
        {Object.entries(metrics(rows)).map(([label, n]) => (
          <div key={label}>
            <span className="muted">{label}</span>
            <strong>{typeof n === 'number' ? countText(n) : n}</strong>
          </div>
        ))}
      </div>
      {mobile ? (
        <details>
          <summary>How totals are calculated</summary>
          {explanation}
        </details>
      ) : (
        explanation
      )}
      {rows.length > 0 && (
        <>
          <h3>Weekly trends</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="weeklyTrend">
              <thead>
                <tr>
                  <th>Week of</th>
                  {['Total', ...dailyStates, 'Duration'].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map(([date, entries]) => {
                  const s = summarize(entries)
                  return (
                    <tr key={date}>
                      <td>{fmt(date)}</td>
                      <td>{countText(s.total)}</td>
                      {dailyStates.map((k) => (
                        <td key={k}>{countText(s.counts[k])}</td>
                      ))}
                      <td>{duration(s.duration)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="distributions">
            {Object.entries(distributions(rows)).map(([label, items]) => (
              <section key={label}>
                <h3>{label}</h3>
                {items.map(({ label, count }, i) => (
                  <div className="distribution" key={i}>
                    <span title={label}>{label}</span>
                    <Progress percent={(100 * count) / rows.length} size="small" showInfo={false} />
                    <b>{countText(count)}</b>
                  </div>
                ))}
              </section>
            ))}
          </div>
          <div className="distributions">
            {['Issues and obstacles', 'Outstanding follow-ups'].map((label, i) => {
              const list = rows.filter((r) =>
                i ? r.required : r.status === 'Blocked' || r.status === 'Pending',
              )
              return (
                <section key={label}>
                  <h3>
                    {label} · {countText(list.length)}
                  </h3>
                  {list.map((r) => (
                    <button key={r.id} className="listitem" onClick={() => show(r)}>
                      {r.title}
                      <small>
                        {r.reporter} ·{' '}
                        {plain(
                          i
                            ? r.followUp || r.result || 'Follow-up required'
                            : r.result || r.request || r.status,
                        )}
                      </small>
                    </button>
                  ))}
                </section>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

function Records({
  overlaps,
  prefix,
  rows,
  show,
  report,
  mine,
  journal,
  mobile,
}: {
  overlaps: Set<string>
  prefix: string
  rows: Entry[]
  show: Show
  report: boolean
  mine: boolean
  journal: boolean
  mobile: boolean
}) {
  const { fmt } = useOps(),
    compact = useUI((s) => s.compact)
  const columns: TableColumnsType<Entry> = []
  const table = useTableURL<Entry>(prefix)
  const { update } = usePageURL()
  if (mobile || journal) {
    const page = Math.min(table.current, Math.ceil(rows.length / 30))
    return (
      <>
        {rows.slice((page - 1) * 30, page * 30).map((r) =>
          journal ? (
            <button key={r.id} className="journalEntry" aria-label={r.title} onClick={() => show(r)}>
              <span className="journalTime">
                <time>{r.startTime || 'No time'}</time>
                {r.endTime && <small>{r.endTime}</small>}
              </span>
              <span className="journalText">
                <strong>{r.title}</strong>
                {r.event && overlaps.has(r.event) && <Tag color="orange">Overlap</Tag>}
                <small>
                  {[r.category, r.projectName, r.taskName, r.location].filter(Boolean).join(' · ')}
                </small>
                {r.result && <span className="journalResult">{plain(r.result)}</span>}
                {r.required && (
                  <span className="actionNote">
                    <CornerUpRight /> {plain(r.followUp) || 'Follow-up required'}
                  </span>
                )}
              </span>
              <span className="journalState">
                <Status value={r.status} />
                <small>
                  {r.endTime && duration(minutes(r))}
                  {!!r.evidence && (
                    <>
                      {' '}
                      <Paperclip /> {r.evidence}
                    </>
                  )}
                </small>
              </span>
            </button>
          ) : (
            <button className="mobileActivity" key={r.id} onClick={() => show(r)} aria-label={r.title}>
              <span>
                <strong>{r.title}</strong>
                <Status value={r.status} />
              </span>
              <small>
                {r.reporter} · {r.category} · {r.projectName}
              </small>
              <span>
                {fmt(r.date)} {r.startTime} {r.endTime && `– ${r.endTime}`}
                <b>{r.endTime && duration(minutes(r))}</b>
              </span>
              {(r.required || !!r.evidence) && (
                <small className="actionNote">
                  {r.required && 'Follow-up required '}
                  {!!r.evidence && (
                    <>
                      <Paperclip /> {r.evidence}
                    </>
                  )}
                </small>
              )}
            </button>
          ),
        )}
        <Pagination
          simple
          current={page}
          hideOnSinglePage
          showSizeChanger={false}
          total={rows.length}
          pageSize={30}
          onChange={(n) => update({ [prefix + 'page']: n })}
        />
      </>
    )
  }
  function add(title: string, key: keyof Entry, width: number, render?: (r: Entry) => ReactNode) {
    columns.push({
      title,
      key,
      fixed: key === (mine || report ? 'title' : 'reporter') ? 'start' : undefined,
      sortOrder: table.order(key),
      width,
      sorter: (a, b) =>
        key === 'endTime'
          ? minutes(a) - minutes(b)
          : String(a[key]).localeCompare(String(b[key]), undefined, { numeric: true }),
      render: (_, r) => (render ? render(r) : String(r[key] || '—')),
    })
  }
  if (!mine && !report) add('Member', 'reporter', 175, (r) => <Person id={r.member} />)
  add('Activity', 'title', 242, (r) => (
    <>
      <button className="record" onClick={() => show(r)}>
        {r.title}
      </button>
      {r.event && overlaps.has(r.event) && <Tag color="orange">Overlap</Tag>}
      <small>
        {r.category}{' '}
        {r.evidence > 0 && (
          <>
            <Paperclip /> {r.evidence}
          </>
        )}
      </small>
    </>
  ))
  add('Date', 'date', 135, (r) => (
    <>
      {fmt(r.date)}
      <small>{r.startTime && `${r.startTime} – ${r.endTime || '…'}`}</small>
    </>
  ))
  if (report) add('Member', 'reporter', 160)
  add('Status', 'status', 136, (r) => <Status value={r.status} />)
  add('Duration', 'endTime', 116, (r) => (r.endTime ? duration(minutes(r)) : '—'))
  add('Project', 'projectName', 206, (r) => (
    <>
      {r.projectName}
      <small>{r.taskName}</small>
    </>
  ))
  add('Result / follow-up', 'result', 220, (r) => (
    <>
      {plain(r.result) || '—'}
      {r.required && <small className="actionNote">{plain(r.followUp) || 'Follow-up required'}</small>}
    </>
  ))
  if (report) {
    add('Source', 'source', 165)
    add('Ticket', 'ticket', 140)
    add('Client', 'clientName', 150)
    add('Site', 'location', 160, (r) => (
      <>
        {r.location || '—'}
        <small>{r.workMode}</small>
      </>
    ))
    add('Request', 'request', 220, (r) => plain(r.request))
    add('Work performed', 'performed', 240, (r) => plain(r.performed))
  }
  return (
    <Table<Entry>
      rowKey="id"
      size={compact ? 'small' : 'middle'}
      dataSource={rows}
      columns={columns}
      scroll={{ x: columns.reduce((n, c) => n + Number(c.width), 0) }}
      sticky
      onChange={table.onChange}
      pagination={{
        current: table.current,
        pageSize: 30,
        hideOnSinglePage: true,
        showSizeChanger: false,
      }}
    />
  )
}
export default function Activities({
  view,
  project,
  task,
}: {
  view: keyof typeof titles
  project?: string
  task?: string
}) {
  const { me, data, settings, today, fmt, logWork, mobile: phone } = useOps()
  const message = useFeedback()
  const url = usePageURL()
  const requested = url.date('date', today)
  const day = requested <= today ? requested : today
  const mine = view === 'daily',
    team = view === 'team-activities',
    related = view === 'related',
    report = view === 'weekly' || view === 'monthly'
  const periods = [
    ...(related ? ['All dates'] : []),
    'Today',
    'This week',
    'This month',
    'Custom range',
    'Follow-ups',
  ]
  const period = report
    ? view === 'monthly'
      ? 'This month'
      : 'This week'
    : url.field('period', periods[0], periods)[0]
  const range = [url.date('from', today), url.date('to', today)]
  const [layout, changeLayout] = url.field('layout', 'Journal', ['Journal', 'Table'])
  const journal = mine && (phone || layout === 'Journal')
  const [search, find] = url.field('q'),
    [group, groupBy] = url.field('group', 'Ungrouped', ['Ungrouped', 'Project', 'Date', 'Member']),
    [selected, open] = url.field('activity'),
    [working, work] = useState(false)
  const date = report ? requested : today
  const [from, to] =
    period === 'All dates'
      ? []
      : period === 'Custom range'
        ? range
        : period === 'This month'
          ? [dayjs(date).startOf('month').format(dateKey), dayjs(date).endOf('month').format(dateKey)]
          : period === 'This week'
            ? [monday(date), dayjs(monday(date)).add(6, 'day').format(dateKey)]
            : period === 'Follow-ups'
              ? [undefined, today]
              : [day, day]
  const daily = mine && period === 'Today'
  const phoneLog = phone && mine
  const [showTools, setTools] = useState(false)
  const planned = daily
    ? assignedEvents(data, me.id).filter((e) => onDate(e, day, settings.timezone))
    : []
  const overlaps = overlappingEvents(data.schedules, mine ? me.id : undefined)
  const reports = useDay(day, daily)
  const own = reports.data?.find((r) => r.member === me.id)
  const query = useDaily({
    from,
    to,
    member: mine ? me.id : undefined,
    project,
    task,
    required: period === 'Follow-ups' ? '1' : undefined,
  })
  const all = enrich(query.data ?? [], data)
  const record = all.find((r) => r.id === selected)
  const labels = {
    member: 'Member',
    team: 'Team',
    project: 'Project',
    clientName: 'Client',
    category: 'Category',
    source: 'Request source',
    location: 'Location',
    status: 'Status',
    required: 'Follow-up',
  }
  const keys = (Object.keys(labels) as Filter[]).filter(
    (k) =>
      !(mine && ['member', 'team'].includes(k)) &&
      !(project && k === 'project') &&
      (!report || ['member', 'team', 'project', 'clientName'].includes(k)),
  )
  const filters = Object.fromEntries(keys.map((k) => [k, url.params.get(k) || undefined]))
  const clear = () => url.update({ ...Object.fromEntries(keys.map((k) => [k, ''])), page: '' })
  function opts(k: Filter) {
    if (k === 'member') return data.users.map((u) => ({ value: u.id, label: u.name }))
    if (k === 'team') return data.teams.map((t) => ({ value: t.id, label: t.name }))
    if (k === 'project')
      return data.projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))
    if (k === 'required')
      return [
        { value: 'true', label: 'Required' },
        { value: 'false', label: 'Not required' },
      ]
    const choices =
      k === 'status'
        ? dailyStates
        : k === 'category'
          ? settings.activityCategories
          : k === 'source'
            ? settings.requestSources
            : []
    return options([
      ...new Set([
        ...choices,
        ...all.map((r) => r[k]).filter(Boolean),
        ...(filters[k] ? [filters[k]!] : []),
      ]),
    ])
  }
  const term = search.trim().toLowerCase()
  const rows = all
    .filter(
      (r) =>
        keys.every((k) => !filters[k] || String(r[k]) === filters[k]) &&
        (!term ||
          [
            r.title,
            r.reporter,
            r.projectName,
            r.taskName,
            r.ticket,
            r.category,
            r.source,
            r.clientName,
            r.location,
            r.request,
            r.performed,
            r.result,
            r.followUp,
          ]
            .join(' ')
            .toLowerCase()
            .includes(term)),
    )
    .sort((a, b) =>
      report || (journal && a.date === b.date) ? chronological(a, b) : chronological(b, a),
    )
  const summary = summarize(rows)
  const batches = groups(rows, (r) =>
    journal
      ? r.date
      : group === 'Member'
        ? r.member
        : group === 'Project'
          ? r.projectName
          : group === 'Date'
            ? r.date
            : '',
  )
  const active = keys.filter((k) => filters[k])
  const secondary = keys.filter((k) => phone || !team || k !== 'member')
  const filterCount = secondary.filter((k) => filters[k]).length
  const show = (r: Entry) => open(r.id)
  const select = (k: Filter) => (
    <Select<string>
      key={k}
      aria-label={labels[k]}
      placeholder={labels[k]}
      allowClear
      showSearch={{ optionFilterProp: 'label' }}
      options={k === 'project' ? projectGroups(data.projects, undefined, true) : opts(k)}
      value={filters[k]}
      onChange={(v) => url.update({ [k]: v, page: '' })}
    />
  )
  const filterButton = (
    <Popover
      trigger="click"
      placement="bottomRight"
      content={
        <div className="stack dailyFilters">
          {secondary.map((k) => (
            <label key={k}>
              {(!phone || filters[k]) && <small>{labels[k]}</small>}
              {select(k)}
            </label>
          ))}
          <Button onClick={clear}>Clear filters</Button>
        </div>
      }
    >
      <Button icon={<Funnel />}>Filters{filterCount ? ` (${filterCount})` : ''}</Button>
    </Popover>
  )
  async function download(format: string) {
    work(true)
    try {
      const { exportReport } = await import('./exportReport')
      const scope =
        active
          .map((k) => `${labels[k]}: ${opts(k).find((o) => o.value === filters[k])?.label}`)
          .join(' · ') || 'All members'
      await exportReport(
        format,
        rows.map((r) => ({
          ...r,
          request: plain(r.request),
          performed: plain(r.performed),
          result: plain(r.result),
          followUp: plain(r.followUp),
        })),
        settings,
        titles[view],
        from!,
        to!,
        scope,
      )
      message.success('Report exported')
    } catch (e) {
      message.error(`Export failed: ${(e as Error).message}`)
    } finally {
      work(false)
    }
  }
  return (
    <section className={phoneLog ? 'page activityPage phoneLog' : 'page activityPage'}>
      {!related && (
        <div className="toolbar">
          <h1>{phoneLog ? 'Daily log' : titles[view]}</h1>
          <div className="spacer" />
          {report ? (
            <>
              {phone ? (
                <Input
                  type={view === 'monthly' ? 'month' : 'date'}
                  aria-label="Report period"
                  value={view === 'monthly' ? date.slice(0, 7) : date}
                  onChange={(e) => {
                    if (e.target.value)
                      url.update({ date: e.target.value + (view === 'monthly' ? '-01' : ''), page: '' })
                  }}
                />
              ) : (
                <DatePicker
                  allowClear={false}
                  aria-label="Report period"
                  picker={view === 'monthly' ? 'month' : 'date'}
                  value={dayjs(date)}
                  onChange={(d) => d && url.update({ date: d.format(dateKey), page: '' })}
                  format={view === 'monthly' ? 'MMMM YYYY' : settings.dateFormat}
                />
              )}
              <Dropdown
                disabled={!rows.length || !!query.error || query.isFetching || working}
                trigger={['click']}
                menu={{
                  items: [
                    { key: 'xlsx', label: 'Excel (.xlsx)' },
                    { key: 'pdf', label: 'PDF' },
                  ],
                  onClick: ({ key }) => download(key),
                }}
              >
                <Button type="primary" loading={working} icon={<Download />}>
                  Export
                </Button>
              </Dropdown>
            </>
          ) : team ? (
            <Link className="teamReview" to={'/submissions?date=' + day}>
              <ClipboardCheck />
              Daily submissions
            </Link>
          ) : (
            <>
              {phoneLog && (
                <Button
                  type="text"
                  aria-label="Search and filter activities"
                  aria-expanded={showTools}
                  icon={<Search />}
                  onClick={() => setTools(!showTools)}
                />
              )}
              {daily && own && !phoneLog && <SignDay row={own} />}
              {phoneLog ? (
                <PhoneAdd date={daily ? day : today} />
              ) : (
                <Button
                  type="primary"
                  icon={<Plus />}
                  onClick={() => logWork({ initial: { date: daily ? day : today } })}
                >
                  Add activity
                </Button>
              )}
            </>
          )}
        </div>
      )}
      {phoneLog && daily && (
        <PhoneWeek pastOnly date={day} pick={(date) => url.update({ date, page: '' })} />
      )}
      {(!phoneLog || showTools || !daily || !!search || active.length > 0) && (
        <div
          className={related ? 'toolbar activityControls relatedControls' : 'toolbar activityControls'}
        >
          {report ? (
            <>
              <b>
                {fmt(from)} – {fmt(to)}
              </b>
              {phone ? filterButton : keys.map(select)}
              {!phone && active.length > 0 && <Button onClick={clear}>Clear</Button>}
            </>
          ) : (
            <>
              {phone || related ? (
                <Select
                  aria-label="Activity period"
                  options={periods.map((value) => ({
                    value,
                    label: value === 'Today' && day !== today ? 'Day' : value,
                  }))}
                  value={period}
                  onChange={(period) => url.update({ period, date: '', page: '' })}
                />
              ) : (
                <Segmented
                  options={periods.map((p) => ({
                    value: p,
                    icon: viewIcon(p),
                    label: p === 'Today' && day !== today ? 'Day' : p,
                  }))}
                  value={period}
                  onChange={(period) => url.update({ period, date: '', page: '' })}
                />
              )}
              {((!phoneLog && daily) || (team && period === 'Today')) && (
                <DayPicker date={day} pick={(date) => url.update({ date, page: '' })} />
              )}
              {period === 'Custom range' &&
                (phone ? (
                  <div className="phoneRange">
                    {['From', 'To'].map((label, i) => (
                      <label key={label}>
                        {label}
                        <Input
                          type="date"
                          value={range[i]}
                          min={i === 1 ? range[0] : undefined}
                          max={i === 0 ? range[1] : undefined}
                          onChange={(e) => {
                            if (e.target.value && e.target.validity.valid)
                              url.update({ [label.toLowerCase()]: e.target.value, page: '' })
                          }}
                        />
                      </label>
                    ))}
                  </div>
                ) : (
                  <DatePicker.RangePicker
                    allowClear={false}
                    format={settings.dateFormat}
                    value={[dayjs(range[0]), dayjs(range[1])]}
                    onChange={(v) => {
                      if (v?.[0] && v[1])
                        url.update({ from: v[0].format(dateKey), to: v[1].format(dateKey), page: '' })
                    }}
                  />
                ))}
              {team && !phone && select('member')}
              <Input
                prefix={<Search />}
                placeholder="Search activities"
                allowClear
                value={search}
                onChange={(e) => find(e.target.value)}
              />
              {filterButton}
              {!mine && (
                <Select
                  aria-label="Group by"
                  value={group}
                  onChange={groupBy}
                  options={['Ungrouped', 'Member', 'Project', 'Date'].map((value) => ({
                    value,
                    label: value === 'Ungrouped' ? value : 'By ' + value.toLowerCase(),
                  }))}
                />
              )}
            </>
          )}
        </div>
      )}
      {daily && reports.error && <Retry error={reports.error} retry={reports.refetch} />}
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <Retry error={query.error} retry={query.refetch} />
      ) : (
        <>
          {phoneLog && (
            <div className="phoneTotals">
              <div>
                <strong>{countText(rows.length)}</strong>
                {rows.length === 1 ? 'Activity' : 'Activities'}
              </div>
              <div>
                <strong>{duration(summary.duration)}</strong>Logged
              </div>
              {daily && own ? (
                <SignDay row={own} />
              ) : (
                <div>
                  <strong>{countText(summary.followUps)}</strong>Follow-ups
                </div>
              )}
            </div>
          )}
          {!report && !phoneLog && (!related || rows.length > 0) && (
            <div className="toolbar dailyCounts">
              {team && (
                <span className="memberCount">
                  <Users /> {countText(new Set(rows.map((r) => r.member)).size)} reporting
                </span>
              )}
              <strong>
                {countText(rows.length)} {rows.length === 1 ? 'activity' : 'activities'}
              </strong>
              <span>{duration(summary.duration)}</span>
              {related && (
                <Tooltip title={[...new Set(rows.map((r) => r.reporter))].join(', ')}>
                  <span>Members · {countText(new Set(rows.map((r) => r.member)).size)}</span>
                </Tooltip>
              )}
              {dailyStates
                .filter((s) => summary.counts[s])
                .map((s) => (
                  <Tag key={s}>
                    {s} · {countText(summary.counts[s])}
                  </Tag>
                ))}
              {!!summary.followUps && (
                <span>
                  {countText(summary.followUps)} {summary.followUps === 1 ? 'follow-up' : 'follow-ups'}
                </span>
              )}
              {daily && !!own?.coverage && <span>{duration(own.coverage)} standby</span>}
              {mine && !phone && (
                <Segmented
                  className="journalMode"
                  size="small"
                  options={['Journal', 'Table'].map(viewOption)}
                  value={layout}
                  onChange={changeLayout}
                />
              )}
            </div>
          )}
          <div className="scroll dailyScroll">
            {!!planned.length && (
              <section className="surface plannedEvents">
                <h3>Scheduled events · {countText(planned.length)}</h3>
                {planned.map((e) => {
                  const logged = all.find((a) => a.event === e.id && a.status !== 'Cancelled')
                  const collision = overlaps.has(e.id)
                  return (
                    <div className={collision ? 'plannedEvent overlapping' : 'plannedEvent'} key={e.id}>
                      <div>
                        <time>
                          {e.allDay ? 'All day' : `${fmt(e.start, 'time')} – ${fmt(e.end, 'time')}`}
                        </time>
                        {collision && <Tag color="orange">Overlap</Tag>}
                        <Link to={'/schedules/' + e.id}>{e.title}</Link>
                        {e.location && <small>{e.location}</small>}
                      </div>
                      {logged ? (
                        <Button size="small" onClick={() => open(logged.id)}>
                          View activity
                        </Button>
                      ) : (
                        <Button
                          size="small"
                          onClick={() => logWork({ initial: eventFields(e, data, settings, day) })}
                        >
                          Record results
                        </Button>
                      )}
                    </div>
                  )
                })}
              </section>
            )}
            {report && (
              <>
                <Report rows={rows} show={show} />
                <h3>Detailed activity report · {countText(rows.length)}</h3>
              </>
            )}
            {!rows.length && (!planned.length || active.length > 0 || !!term) && (
              <div className="surface">
                {daily && !active.length && !term ? (
                  <EmptyWork icon={NotebookPen} title="No activities logged">
                    <span>Log work or meetings, then submit the day. A task is optional.</span>
                  </EmptyWork>
                ) : (
                  <EmptyWork icon={Search} title="No activities match this period and filters." />
                )}
              </div>
            )}
            {batches.map(([label, entries], i) => (
              <div
                className={journal ? 'surface flush dailyTable journal' : 'surface flush dailyTable'}
                key={label}
              >
                {label && (
                  <h3>
                    {journal
                      ? dayjs(label).format('dddd, D MMMM YYYY')
                      : group === 'Member'
                        ? entries[0].reporter
                        : group === 'Date'
                          ? fmt(label)
                          : label}{' '}
                    · {countText(entries.length)} · {duration(summarize(entries).duration)}
                  </h3>
                )}
                <Records
                  overlaps={overlaps}
                  prefix={label ? `${i}-` : ''}
                  rows={entries}
                  show={show}
                  report={report}
                  mine={mine}
                  journal={journal}
                  mobile={phone}
                />
              </div>
            ))}
          </div>
        </>
      )}
      {record && <Detail r={record} close={() => open('')} />}
    </section>
  )
}
