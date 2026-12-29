import { countText } from './Count'
import { TeamStrip } from './TeamStrip'
import { useWorkSidebar } from './WorkSidebar'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { viewIcon } from './viewIcons'
import { LabShortcut } from './LabShortcut'
import { PhoneAdd, PhoneWeek } from './PhoneWeek'
import { HomeTabs } from './PhoneNav'
import { Popconfirm, Popover, Select } from './Pickers'
import {
  Button,
  DatePicker,
  Drawer,
  Dropdown,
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
  ChevronLeft,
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
} from 'lucide-react'
import { PreviewLink as Link } from './PreviewLink'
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
  reportTrend,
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
    <Drawer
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
        : { placement: 'right' as const, size: 640, onClose: close })}
      className="activityDetail"
      title="Daily activity"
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
          <div className="spacer" />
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
      <div className="projectBrief activityStamp">
        <header>
          <img src="/orbi-logbook.svg" alt="" />
          <time className="activityDate" dateTime={r.date}>
            <CalendarDays aria-hidden />
            {dayjs(r.date).format('dddd')}, {fmt(r.date)}
          </time>
          <h2>{r.title}</h2>
        </header>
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
          Project: r.project && related('/projects/' + r.project, r.projectName),
          Task: r.task && related('/tasks/' + r.task, r.taskName),
          Client: r.clientName,
          Location: r.location,
          'Work mode': r.workMode !== 'Unspecified' && r.workMode,
          Category: r.category !== 'Other' && r.category,
          Source: r.source !== 'Other' && r.source,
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
      {writable && !r.task && r.status !== 'Cancelled' && (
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
    </Drawer>
  )
}

function Report({
  rows,
  show,
  monthly,
  from,
  to,
}: {
  rows: Entry[]
  show: Show
  monthly: boolean
  from: string
  to: string
}) {
  const { fmt, settings } = useOps()
  const [focus, inspect] = useState('')
  const trend = reportTrend(rows, from, to, monthly)
  const peak = Math.max(1, ...trend.map(([, entries]) => entries.length))
  const selected = trend.find(([date]) => date === focus)?.[1]
  const totals = summarize(rows)
  const explanation = (
    <small>
      Open includes in progress, pending and blocked. Completion rate is completed divided by all
      activities, including cancellations.
    </small>
  )
  return (
    <div className="surface reportBody">
      <div className="reportHero">
        <div className="reportIdentity">
          <div>
            <img alt="" src={settings.logo ? `/api/files/${settings.logo}?thumbnail=1` : '/mark.svg'} />
            <div>
              <b>{settings.company}</b>
              <small>{settings.appName}</small>
            </div>
          </div>
          <div className="reportRate">
            <Progress
              type="circle"
              size={78}
              percent={totals.rate}
              strokeColor="var(--green)"
              railColor="var(--line)"
              format={() => `${totals.rate}%`}
            />
            <div>
              <b>Completed</b>
              <small>
                {totals.counts.Completed} of {totals.total} activities
              </small>
            </div>
          </div>
        </div>
        <section className="reportPlot">
          <div className="row">
            <h3>{monthly ? 'Weekly' : 'Daily'} activity</h3>
            <div className="spacer" />
            <small>{duration(totals.duration)} logged</small>
          </div>
          <div className="reportBars">
            {trend.map(([date, entries]) => {
              const done = entries.filter((r) => r.status === 'Completed').length
              return (
                <button
                  key={date}
                  disabled={!entries.length}
                  aria-label={`${fmt(date)}: ${entries.length} activities, ${done} completed`}
                  onClick={() => inspect(date)}
                >
                  <b>{entries.length}</b>
                  <span style={{ height: `${(72 * entries.length) / peak}px` }}>
                    <i style={{ height: `${(100 * done) / (entries.length || 1)}%` }} />
                  </span>
                  {dayjs(date).format(monthly ? 'D MMM' : 'ddd')}
                </button>
              )
            })}
          </div>
          <div className="chartKey">
            <span>Completed</span>
            <span>Other statuses</span>
          </div>
        </section>
      </div>
      {selected && (
        <Drawer
          open
          title={`${monthly ? 'Week starting ' : ''}${fmt(focus)}`}
          onClose={() => inspect('')}
          size={480}
        >
          {selected.map((r) => (
            <button key={r.id} className="listitem" onClick={() => show(r)}>
              <div>
                {r.title}
                <small>
                  {r.reporter} · {fmt(r.date)}
                </small>
              </div>
              <Tag>{r.status}</Tag>
            </button>
          ))}
        </Drawer>
      )}
      <div className="reportSummary">
        {Object.entries(metrics(rows)).map(([label, n]) => (
          <div key={label}>
            <span className="muted">{label}</span>
            <strong>{typeof n === 'number' ? countText(n) : n}</strong>
          </div>
        ))}
      </div>
      <details>
        <summary>How totals are calculated</summary>
        {explanation}
      </details>
      {rows.length > 0 && (
        <>
          <h3>{monthly ? 'Weekly' : 'Daily'} breakdown</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="weeklyTrend">
              <thead>
                <tr>
                  <th>{monthly ? 'Week of' : 'Date'}</th>
                  {['Total', ...dailyStates, 'Duration'].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {trend.map(([date, entries]) => {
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
  inProject,
  prefix,
  rows,
  show,
  report,
  mine,
  journal,
  mobile,
}: {
  overlaps: Set<string>
  inProject: boolean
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
            <button
              key={r.id}
              className="journalEntry"
              data-status={r.status}
              aria-label={r.title}
              onClick={() => show(r)}
            >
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
                {[r.reporter, r.category, inProject ? r.taskName : r.projectName]
                  .filter(Boolean)
                  .join(' · ')}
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
        {inProject && r.taskName ? r.taskName : r.category}{' '}
        {inProject && r.required && <span className="actionNote"> · Follow-up required</span>}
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
  if (!inProject)
    add('Project', 'projectName', 206, (r) => (
      <>
        {r.projectName}
        <small>{r.taskName}</small>
      </>
    ))
  if (!inProject)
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
  event,
}: {
  view: keyof typeof titles
  project?: string
  task?: string
  event?: string
}) {
  const { me, data, settings, today, now, fmt, logWork, mobile: phone } = useOps()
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
  const groupOptions = project
    ? ['Ungrouped', 'Member', 'Date']
    : ['Ungrouped', 'Member', 'Project', 'Date']
  const [search, find] = url.field('q'),
    [group, groupBy] = url.field('group', 'Ungrouped', groupOptions),
    [selected, open] = url.field('activity'),
    [working, work] = useState<'pdf' | 'xlsx'>()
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
  const planned = daily ? assignedEvents(data, me.id).filter(onDate(day, settings.timezone)) : []
  const overlaps = overlappingEvents(data.schedules, mine ? me.id : undefined)
  const reports = useDay(day, daily)
  const own = reports.data?.find((r) => r.member === me.id)
  const query = useDaily({
    from,
    to,
    member: mine ? me.id : undefined,
    project,
    task,
    event,
    required: period === 'Follow-ups' ? '1' : undefined,
  })
  const all = enrich(query.data ?? [], data)
  const available =
    daily && planned.length ? all.filter((a) => !a.event && a.status !== 'Cancelled') : []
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
  const scoped = all
    .filter(
      (r) =>
        keys.every(
          (k) => ((team || mine) && k === 'status') || !filters[k] || String(r[k]) === filters[k],
        ) &&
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
  const rows =
    (team || mine) && filters.status ? scoped.filter((r) => r.status === filters.status) : scoped
  const overview = summarize(scoped)
  const summary = rows === scoped ? overview : summarize(rows)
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
  const filterCount = active.length
  const side = useWorkSidebar()
  const unit = view === 'monthly' ? 'month' : 'week'
  const shift = (offset: number) =>
    url.update({ date: dayjs(date).add(offset, unit).format(dateKey), page: '' })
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
          {keys.map((k) => (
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
  async function download(format: 'pdf' | 'xlsx') {
    work(format)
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
        view === 'monthly',
      )
      message.success('Report exported')
    } catch (e) {
      message.error(`Export failed: ${(e as Error).message}`)
    } finally {
      work(undefined)
    }
  }
  return (
    <section
      className={
        report
          ? 'page activityPage workDesk reportDesk'
          : phoneLog
            ? 'page activityPage phoneLog'
            : 'page activityPage'
      }
    >
      {!related && (
        <div className={report ? 'workOrbit taskOrbit periodOrbit' : 'toolbar'}>
          {report ? (
            <div className="orbitTitle">
              <img src={view === 'weekly' ? '/orbi-logbook.svg' : '/orbi-survey.svg'} alt="" />
              <div>
                <h1>{titles[view]}</h1>
                <span>
                  {fmt(from)} – {fmt(to)}
                </span>
              </div>
            </div>
          ) : (
            <h1>{phoneLog ? 'Home' : titles[view]}</h1>
          )}
          <div className="spacer" />
          {report ? (
            <>
              {(['xlsx', 'pdf'] as const).map((format) => (
                <Button
                  key={format}
                  type={format === 'pdf' ? 'primary' : 'default'}
                  loading={working === format}
                  disabled={!rows.length || !!query.error || query.isFetching || !!working}
                  icon={<Download />}
                  onClick={() => download(format)}
                >
                  {format === 'pdf' ? 'Export PDF' : 'Excel'}
                </Button>
              ))}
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
      {phoneLog && <HomeTabs />}
      {phoneLog && daily && (
        <PhoneWeek pastOnly date={day} pick={(date) => url.update({ date, page: '' })} />
      )}
      {(!phoneLog || showTools || !daily || !!search || active.length > 0) && (
        <div
          className={`toolbar activityControls${related ? ' relatedControls' : !report && !phone ? ' logTools' : ''}`}
        >
          {report ? (
            <>
              {side.trigger('Report filters', filterCount)}
              <div className="reportScope">
                {!active.length && <span className="muted">All members</span>}
                {active.map((k) => (
                  <Tag key={k} closable onClose={() => url.update({ [k]: '', page: '' })}>
                    {labels[k]}: {opts(k).find((o) => o.value === filters[k])?.label}
                  </Tag>
                ))}
              </div>
              <div className="reportPeriod">
                <Button
                  aria-label={'Previous ' + unit}
                  icon={<ChevronLeft />}
                  onClick={() => shift(-1)}
                />
                {phone ? (
                  <Input
                    type={unit === 'month' ? 'month' : 'date'}
                    aria-label="Report period"
                    value={unit === 'month' ? date.slice(0, 7) : date}
                    onChange={(e) => {
                      if (e.target.value)
                        url.update({ date: e.target.value + (unit === 'month' ? '-01' : ''), page: '' })
                    }}
                  />
                ) : (
                  <DatePicker
                    allowClear={false}
                    aria-label="Report period"
                    picker={unit === 'month' ? 'month' : 'date'}
                    value={dayjs(date)}
                    onChange={(d) => d && url.update({ date: d.format(dateKey), page: '' })}
                    format={unit === 'month' ? 'MMMM YYYY' : settings.dateFormat}
                  />
                )}
                <Button aria-label={'Next ' + unit} icon={<ChevronRight />} onClick={() => shift(1)} />
              </div>
            </>
          ) : (
            <>
              <Select
                className="periodChoice"
                aria-label="Activity period"
                prefix={phone ? undefined : viewIcon(period)}
                options={periods.map((value) => ({
                  value,
                  label: value === 'Today' && day !== today ? 'Day' : value,
                }))}
                value={period}
                onChange={(period) => url.update({ period, date: '', page: '' })}
              />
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
              <Input
                prefix={<Search />}
                placeholder="Search activities"
                allowClear
                value={search}
                onChange={(e) => find(e.target.value)}
              />
              {filterButton}
              {mine && !phone && (
                <Segmented
                  className="journalMode"
                  aria-label="Activity layout"
                  options={['Journal', 'Table'].map((value) => ({
                    value,
                    label: (
                      <Tooltip title={value}>
                        <span role="img" aria-label={value}>
                          {viewIcon(value)}
                        </span>
                      </Tooltip>
                    ),
                  }))}
                  value={layout}
                  onChange={changeLayout}
                />
              )}
              {!mine && (
                <Select
                  aria-label="Group by"
                  value={group}
                  onChange={groupBy}
                  options={groupOptions.map((value) => ({
                    value,
                    label: value === 'Ungrouped' ? value : 'By ' + value.toLowerCase(),
                  }))}
                />
              )}
            </>
          )}
        </div>
      )}
      {report &&
        side.sidebar(
          'Report filters',
          <div className="projectFilters">
            <h3>Report filters</h3>
            {keys.map(select)}
          </div>,
          <Button onClick={clear}>Clear filters</Button>,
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
          {related && rows.length > 0 && (
            <div className="toolbar dailyCounts">
              <strong>
                {countText(rows.length)} {rows.length === 1 ? 'activity' : 'activities'}
              </strong>
              <span>{duration(summary.duration)}</span>
              <Tooltip title={[...new Set(rows.map((r) => r.reporter))].join(', ')}>
                <span>Members · {countText(new Set(rows.map((r) => r.member)).size)}</span>
              </Tooltip>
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
            </div>
          )}
          <div className="scroll dailyScroll">
            {(team || (mine && !phone)) && (
              <TeamStrip
                journal={team}
                personal={mine}
                title={`${countText(scoped.length)} ${scoped.length === 1 ? 'activity' : 'activities'}`}
                caption={`${team ? countText(new Set(scoped.map((r) => r.member)).size) + ' reporting · ' : ''}${duration(overview.duration)} · ${countText(overview.followUps)} follow-ups${daily && own?.coverage ? ' · ' + duration(own.coverage) + ' standby' : ''}`}
              >
                {dailyStates.map((status) => (
                  <button
                    key={status}
                    aria-pressed={filters.status === status}
                    onClick={() =>
                      url.update({ status: filters.status === status ? '' : status, page: '' })
                    }
                  >
                    <b>{countText(overview.counts[status])}</b>
                    <span>{status}</span>
                    <progress
                      aria-label={status}
                      value={overview.counts[status]}
                      max={scoped.length || 1}
                    />
                  </button>
                ))}
              </TeamStrip>
            )}
            {!!planned.length && (
              <section className="surface plannedEvents">
                <h3>Scheduled events · {countText(planned.length)}</h3>
                {planned.map((e) => {
                  const logged = all.find((a) => a.event === e.id)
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
                          {logged.status === 'Cancelled' ? 'View cancelled log' : 'View activity'}
                        </Button>
                      ) : e.start > now ? (
                        <Tag>Upcoming</Tag>
                      ) : (
                        query.isSuccess && (
                          <div className="row attendanceActions">
                            <Tag>Unconfirmed</Tag>
                            {!!available.length && (
                              <Dropdown
                                trigger={['click']}
                                menu={{
                                  items: available.map((a) => ({
                                    key: a.id,
                                    label: [a.startTime, a.title].filter(Boolean).join(' · '),
                                    onClick: () => logWork({ row: a, initial: { event: e.id } }),
                                  })),
                                }}
                              >
                                <Button size="small" type="link">
                                  Link existing
                                </Button>
                              </Dropdown>
                            )}
                            <Button
                              size="small"
                              onClick={() => logWork({ initial: eventFields(e, data, settings, day) })}
                            >
                              Confirm attendance
                            </Button>
                          </div>
                        )
                      )}
                    </div>
                  )
                })}
              </section>
            )}
            {report && (
              <>
                <Report
                  key={from}
                  rows={rows}
                  show={show}
                  monthly={view === 'monthly'}
                  from={from!}
                  to={to!}
                />
                <h3>Detailed activity report · {countText(rows.length)}</h3>
              </>
            )}
            {!rows.length &&
              (!planned.length || active.length > 0 || !!term) &&
              (daily && !active.length && !term ? (
                <section className="blankJournal">
                  <time dateTime={day}>{dayjs(day).format('dddd, D MMMM')}</time>
                  <h2>No activities logged</h2>
                  <button className="plain link" onClick={() => logWork({ initial: { date: day } })}>
                    <NotebookPen /> Start your first entry
                  </button>
                </section>
              ) : (
                <EmptyWork icon={Search} title="No activities match this period and filters." />
              ))}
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
                  inProject={!!project}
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
