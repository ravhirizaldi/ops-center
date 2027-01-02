import { lazy, Suspense, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { PreviewLink as Link } from './PreviewLink'
import { useQuery } from '@tanstack/react-query'
import { Button, Drawer, Input, Segmented, Tooltip } from 'antd'
import {
  Activity,
  BellRing,
  BellOff,
  TimerOff,
  Radio,
  Building2,
  BookOpen,
  CircleCheck,
  Clock3,
  FolderKanban,
  SlidersHorizontal,
  ChevronRight,
  History,
  MessageSquareText,
  Plug,
  Siren,
  UserCheck,
  Waves,
} from 'lucide-react'
import {
  people,
  drillState,
  type PagerDrill,
  phoneReadiness,
  type PhoneDirectory,
  severities,
  severityNames,
  type MonitoringAlert,
  demoHostname,
  type AlertEvent,
  type AlertSource,
  type AlertOverview,
} from '@ops/shared'
import { api, options, projectGroups, useOps } from './store'
import { usePageURL } from './navigation'
import { PhoneSheet, Select } from './Pickers'
import { DrawerLoader, drawerSize, EmptyWork, Loading, Retry } from './Feedback'
import { MemberAvatar, Person } from './Collection'
import { useDaily } from './daily'
import { Count } from './Count'
import { AlertGuide, ProviderIcon } from './AlertGuide'
import './workOrbit.css'
import './alerts.css'

const AlertSettings = lazy(() => import('./AlertSettings'))

const views = [
  { value: 'active', label: 'Active alerts', icon: <BellRing /> },
  { value: 'history', label: 'History', icon: <History /> },
  { value: 'integrations', label: 'Integrations', icon: <Plug /> },
  { value: 'documentation', label: 'Documentation', icon: <BookOpen /> },
]
type AlertRow = MonitoringAlert & {
  muteUntil: string | null
  source: string
  provider: AlertSource['provider']
}
const priorities = severities.map((value) => ({ value, label: `${value} ${severityNames[value]}` }))
function StandbyDrills({ close }: { close: () => void }) {
  const { data: workspace, run, name, fmt, now, settings } = useOps()
  const fleet = useQuery<PhoneDirectory>({
    queryKey: ['admin', 'phones'],
    queryFn: () => api('admin/phones'),
    refetchInterval: 60000,
  })
  const onDuty = [
    ...new Set(
      workspace.standby.filter((s) => !s.archived && s.start <= now && s.end > now).map((s) => s.member),
    ),
  ]
  const uncovered = onDuty.filter(
    (member) =>
      !fleet.data?.phones.some(
        (p) => p.user === member && phoneReadiness(p, Date.parse(now)) === 'Ready',
      ),
  )
  const [engineer, choose] = useState<string>()
  const [busy, setBusy] = useState(false)
  const { data, error, refetch } = useQuery<{ registered: string[]; history: PagerDrill[] }>({
    queryKey: ['drills'],
    queryFn: () => api('drills'),
    refetchInterval: 5000,
    staleTime: 0,
  })
  const waiting = new Set(
    data?.history.filter((d) => drillState(d, now) === 'Waiting').map((d) => d.engineer),
  )
  const eligible = workspace.users.filter((u) => u.active && data?.registered.includes(u.id))
  const available = eligible.some((u) => u.id === engineer) && engineer && !waiting.has(engineer)
  async function send(cancel?: PagerDrill) {
    if (busy) return
    setBusy(true)
    try {
      await run(
        () =>
          cancel
            ? api(`drills/${cancel.id}`, 'PUT', { action: 'cancel', version: cancel.version })
            : api('drills', 'POST', { engineer }),
        cancel ? 'Drill cancelled' : 'Standby drill queued',
        'alerts',
      )
      if (!cancel) choose(undefined)
    } catch {
      // run displays the server's response.
    } finally {
      await refetch()
      setBusy(false)
    }
  }
  return (
    <Drawer open title="Standby drills" size={drawerSize.editor} onClose={close}>
      {error ? (
        <Retry error={error} retry={refetch} />
      ) : !data ? (
        <DrawerLoader />
      ) : (
        <div className="alertDetail">
          <h3>Standby readiness</h3>
          {fleet.data ? (
            <p>
              {onDuty.length - uncovered.length} of {onDuty.length} engineers on standby have a ready
              phone.
              {uncovered.length > 0 && (
                <> Check coverage for {uncovered.map((id) => name(id)).join(', ')}.</>
              )}{' '}
              <Link to="/administration?tab=devices">View devices</Link>
            </p>
          ) : (
            <p>{fleet.error ? 'Device health unavailable.' : 'Checking devices…'}</p>
          )}
          <h3>Send a P1 drill</h3>
          <p>
            The engineer’s registered Android phones will sound a repeating alarm marked{' '}
            <strong>DRILL</strong>. They have five minutes to acknowledge. Drills don’t open incidents or
            escalate to other responders.
          </p>
          <div className="stack">
            <label htmlFor="drill-engineer">Engineer</label>
            <Select
              id="drill-engineer"
              value={engineer}
              onChange={choose}
              disabled={busy || !settings.notifications}
              showSearch={{ optionFilterProp: 'label' }}
              placeholder="Choose a registered engineer"
              options={eligible.map((u) => ({
                value: u.id,
                label: waiting.has(u.id) ? `${u.name} · Drill active` : u.name,
                disabled: waiting.has(u.id),
              }))}
            />
            {!settings.notifications ? (
              <small>Workspace notifications are disabled.</small>
            ) : (
              !eligible.length && (
                <small>No registered phones. Sign in on Android and allow notifications.</small>
              )
            )}
            <Button
              type="primary"
              icon={<BellRing />}
              disabled={!available || !settings.notifications}
              loading={busy}
              onClick={() => send()}
            >
              Send drill
            </Button>
          </div>
          <h3 className="drillHeading">Recent drills</h3>
          {!data.history.length && <small>No drills sent yet.</small>}
          {data.history.map((d) => {
            const state = drillState(d, now)
            const seconds =
              d.acknowledgedAt &&
              Math.max(0, Math.round((Date.parse(d.acknowledgedAt) - Date.parse(d.createdAt)) / 1000))
            return (
              <article className="drillRow" key={d.id}>
                <div>
                  <Person id={d.engineer} />
                  <small>
                    {fmt(d.createdAt)} · Sent by {name(d.sender)}
                  </small>
                </div>
                <div>
                  <strong
                    className={
                      state === 'Acknowledged' ? 'alertResolved' : state === 'Expired' ? 'alertLate' : ''
                    }
                  >
                    {state}
                  </strong>
                  {seconds !== null && <small>Response: {seconds}s</small>}
                  {state === 'Waiting' && (
                    <>
                      <small>Due {fmt(d.deadline, 'time')}</small>
                      <Button size="small" disabled={busy} onClick={() => send(d)}>
                        Cancel drill
                      </Button>
                    </>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </Drawer>
  )
}
function Severity({ alert }: { alert: MonitoringAlert }) {
  return (
    <span className="alertSeverity" data-priority={alert.severity}>
      {alert.severity} {severityNames[alert.severity]}
    </span>
  )
}
function Pager({ page, more, go }: { page: number; more: boolean; go: (value: number) => void }) {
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
function elapsed(ms: number) {
  const minutes = Math.floor(Math.abs(ms) / 60000)
  if (minutes < 1) return '<1m'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`
}
const signals = [
  { value: 'pending', label: 'Needs ACK', icon: BellRing, key: 'waiting' },
  { value: 'overdue', label: 'Overdue', icon: TimerOff, key: 'overdue' },
  { value: 'responding', label: 'In response', icon: UserCheck, key: 'owned' },
  { value: 'muted', label: 'Muted', icon: BellOff, key: 'muted' },
] as const

function IncidentPulse({ hours, asOf }: AlertOverview) {
  const { fmt } = useOps()
  const peak = Math.max(1, ...hours.flatMap((h) => [h.opened, h.recovered]))
  const totals = hours.reduce(
    (sum, h) => ({ opened: sum.opened + h.opened, recovered: sum.recovered + h.recovered }),
    { opened: 0, recovered: 0 },
  )
  const stamp = (i: number) =>
    fmt(new Date(Date.parse(asOf) - (hours.length - i) * 3600000).toISOString(), 'time')
  return (
    <section className="incidentPulse surface">
      <header>
        <h2>Incident activity</h2>
        <span>Last 24h</span>
      </header>
      <div className="pulseLegend">
        <span>
          <b>{totals.opened}</b> Opened
        </span>
        <span>
          <b>{totals.recovered}</b> Recovered
        </span>
      </div>
      <div className="pulsePlot">
        {hours.map((hour, i) => {
          const text = `${stamp(i)} – ${stamp(i + 1)} · ${hour.opened} opened, ${hour.recovered} recovered`
          return (
            <Tooltip key={i} title={text} trigger={['hover', 'focus', 'click']}>
              <span
                aria-label={text}
                role="img"
                tabIndex={hour.opened || hour.recovered ? 0 : undefined}
              >
                <i style={{ height: `${(100 * hour.opened) / peak}%` }} />
                <i style={{ height: `${(100 * hour.recovered) / peak}%` }} />
              </span>
            </Tooltip>
          )
        })}
      </div>
      <footer>
        <span>24h ago</span>
        <span>12h ago</span>
        <span>{stamp(24)}</span>
      </footer>
    </section>
  )
}

function AlertDashboard({ params }: { params: URLSearchParams }) {
  const { update } = usePageURL()
  const { fmt } = useOps()
  const scope = new URLSearchParams({ view: 'overview' })
  for (const key of ['customer', 'project']) {
    const value = params.get(key)
    if (value) scope.set(key, value)
  }
  const path = 'alerts?' + scope
  const { data, error, refetch } = useQuery<AlertOverview>({
    queryKey: [path],
    queryFn: () => api(path),
  })
  if (error) return <Retry error={error} retry={refetch} />
  if (!data) return <Loading compact />
  const sum = (key: (typeof signals)[number]['key']) => data.open.reduce((n, row) => n + row[key], 0)
  const active = sum('waiting') + sum('owned')
  const total = active + sum('muted')
  function focus(key: 'ack' | 'severity', value: string) {
    update({
      ack: '',
      severity: '',
      responder: '',
      q: '',
      page: '',
      [key]: params.get(key) === value ? '' : value,
    })
  }
  return (
    <div className="alertDashboard">
      <section className="signalConsole" aria-label="Current response">
        <div className="signalSky">
          <div className="signalTotal">
            <Radio /> Active incidents
          </div>
          <strong>
            <Count value={active} />
          </strong>
          <div className="signalStamp">Updated {fmt(data.asOf, 'time')}</div>
          <img src="/orbi.svg" alt="" />
        </div>
        <div className="signalButtons">
          {signals.map(({ value, key, label, icon: Icon }) => (
            <button
              key={key}
              data-signal={key}
              aria-pressed={params.get('ack') === value}
              onClick={() => focus('ack', value)}
            >
              <Icon />
              <b>{sum(key)}</b>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </section>
      <IncidentPulse {...data} />
      <section className="priorityMix surface">
        <header>
          <h2>Open by severity</h2>
          <span>Incl. muted</span>
        </header>
        {severities.map((level) => {
          const row = data.open.find((r) => r.severity === level)
          const n = row ? row.waiting + row.owned + row.muted : 0
          return (
            <button
              key={level}
              data-priority={level}
              aria-pressed={params.get('severity') === level}
              onClick={() => focus('severity', level)}
            >
              <strong>{level}</strong>
              {severityNames[level]}
              <span>
                <i style={{ width: `${total ? (100 * n) / total : 0}%` }} />
              </span>
              <b>{n}</b>
            </button>
          )
        })}
      </section>
    </div>
  )
}

function Claim({ alert: a }: { alert: AlertRow }) {
  const { run } = useOps()
  const [busy, setBusy] = useState(false)
  return (
    <Button
      type="primary"
      loading={busy}
      icon={<UserCheck />}
      onClick={() => {
        setBusy(true)
        run(
          () => api(`alerts/${a.id}`, 'PUT', { action: 'acknowledge', version: a.version }),
          'Acknowledged',
          'alerts',
        )
          .catch(() => {})
          .finally(() => setBusy(false))
      }}
    >
      Acknowledge
    </Button>
  )
}
function PhoneIncident({
  alert: a,
  open,
  archived,
}: {
  alert: AlertRow
  open: () => void
  archived: boolean
}) {
  const { now, project, name, fmt } = useOps()
  const remaining = Date.parse(a.deadline) - Date.parse(now)
  const muted = a.muteUntil && a.muteUntil > now
  const waiting = !a.recoveredAt && !a.responder
  const http = a.provider === 'HTTP'
  const duration = elapsed(Date.parse(a.recoveredAt || now) - Date.parse(a.openedAt))
  const state = a.closedAt
    ? 'Closed'
    : a.recoveredAt
      ? 'Recovered'
      : muted
        ? 'Muted'
        : a.responder
          ? 'Acknowledged'
          : remaining <= 0
            ? 'Overdue'
            : 'Unacknowledged'
  return (
    <article className="surface phoneIncident">
      <div className="incidentLine">
        <Severity alert={a} />
        <strong className={a.recoveredAt ? 'alertResolved' : waiting && !muted ? 'alertLate' : ''}>
          {state}
        </strong>
      </div>
      <button className="plain incidentTitle" onClick={open}>
        <span>{http ? a.source : a.title}</span>
        <ChevronRight />
      </button>
      <div className="incidentContext">
        {project(a.project)} · {http ? a.message.split(' · ').at(-1) : a.source}
      </div>
      <div className="incidentLine incidentStats">
        <Clock3 /> {a.recoveredAt ? 'Duration' : http ? 'Down for' : 'Open for'} {duration}
        <span>·</span> <Count value={a.occurrences} />{' '}
        {http
          ? a.occurrences === 1
            ? 'failed check'
            : 'failed checks'
          : a.occurrences === 1
            ? 'event'
            : 'events'}
      </div>
      <div className="incidentLine incidentOwner">
        {a.recoveredAt ? (
          <>
            <CircleCheck />
            {fmt(a.recoveredAt)}
          </>
        ) : a.responder ? (
          <>
            <UserCheck />
            {name(a.responder)}
          </>
        ) : muted ? (
          <>Muted until {fmt(a.muteUntil!)}</>
        ) : (
          <>
            <BellRing />
            {remaining <= 0
              ? `Overdue by ${elapsed(remaining)}`
              : `Acknowledge in ${elapsed(remaining)}`}
          </>
        )}
      </div>
      <div className="incidentActions">
        <Button onClick={open}>Details</Button>
        {waiting && !archived && <Claim alert={a} />}
      </div>
    </article>
  )
}
function Queue({
  params,
  open,
  scroll,
}: {
  params: URLSearchParams
  open: (id: string) => void
  scroll: boolean
}) {
  const { project, fmt, now, name, phone, data: workspace } = useOps()
  const { page, go } = usePageURL()
  const path = 'alerts?' + params
  const { data, error, refetch } = useQuery<{ items: AlertRow[]; more: boolean }>({
    queryKey: [path],
    queryFn: () => api(path),
  })
  if (error) return <Retry error={error} retry={refetch} />
  if (!data) return <Loading />
  return (
    <>
      <div
        className={phone && data.items.length ? 'phoneIncidents' : 'surface alertQueue'}
        key={scroll ? path : undefined}
        role={scroll ? 'region' : undefined}
        aria-label={scroll ? 'Recovered alerts' : undefined}
        tabIndex={scroll ? 0 : undefined}
      >
        {!phone && data.items.length > 0 && (
          <div className="incidentColumns" aria-hidden>
            <span>Severity</span>
            <span>Incident & source</span>
            <span>Response</span>
            <span>Responder</span>
            <span>Actions</span>
          </div>
        )}
        {!data.items.length && (
          <EmptyWork
            icon={Siren}
            title={params.get('view') === 'active' ? 'No active alerts' : 'No recovered alerts'}
          >
            <span>
              {params.size > (phone ? 3 : 2)
                ? 'No alerts match these filters.'
                : params.get('view') === 'history'
                  ? 'Recovered incidents will appear here.'
                  : 'New alerts will appear here when monitoring detects a problem.'}
            </span>
          </EmptyWork>
        )}
        {data.items.map((a) => {
          if (phone)
            return (
              <PhoneIncident
                key={a.id}
                alert={a}
                open={() => open(a.id)}
                archived={!!workspace.projects.find((p) => p.id === a.project)?.archived}
              />
            )
          const muted = a.muteUntil && a.muteUntil > now
          const overdue = !a.responder && !a.recoveredAt && !muted && a.deadline <= now
          const canClaim =
            !a.responder &&
            !a.recoveredAt &&
            !workspace.projects.find((p) => p.id === a.project)?.archived
          return (
            <article className="alertItem" key={a.id} data-priority={a.severity}>
              <Severity alert={a} />
              <div>
                <button className="plain link" onClick={() => open(a.id)}>
                  {a.title}
                </button>
                <small>
                  <ProviderIcon provider={a.provider} /> {a.source} · {project(a.project)} ·{' '}
                  <Count value={a.occurrences} /> {a.occurrences === 1 ? 'event' : 'events'}
                </small>
              </div>
              <div className="incidentResponse">
                {a.recoveredAt ? (
                  a.closedAt ? (
                    'Closed'
                  ) : (
                    'Recovered'
                  )
                ) : muted ? (
                  'Muted'
                ) : a.responder ? (
                  'Acknowledged'
                ) : (
                  <span className={overdue ? 'alertLate' : ''}>
                    {overdue ? 'Overdue' : 'Acknowledge by'}
                  </span>
                )}
                <small>
                  {overdue ? `${elapsed(Date.parse(now) - Date.parse(a.deadline))} late · ` : ''}
                  {fmt(
                    a.closedAt ||
                      a.recoveredAt ||
                      (muted ? a.muteUntil : a.acknowledgedAt || a.deadline),
                  )}
                </small>
              </div>
              <div>
                {a.responder ? (
                  <Person id={a.responder} />
                ) : (
                  <span className="muted">
                    {a.routedTo ? `Paged: ${name(a.routedTo)}` : 'Unassigned'}
                  </span>
                )}
              </div>
              <div className="incidentControls">
                {canClaim ? (
                  <Claim alert={a} />
                ) : (
                  <Button onClick={() => open(a.id)}>
                    Details <ChevronRight />
                  </Button>
                )}
              </div>
            </article>
          )
        })}
      </div>
      <Pager page={page} more={data.more} go={go} />
    </>
  )
}
function Note({ alert }: { alert: MonitoringAlert }) {
  const { data, run } = useOps()
  const daily = useDaily({ project: alert.project })
  const [note, setNote] = useState('')
  const [task, setTask] = useState<string>()
  const [activity, setActivity] = useState<string>()
  const [busy, setBusy] = useState(false)
  function save() {
    setBusy(true)
    run(
      () =>
        api('alerts/' + alert.id, 'PUT', {
          action: 'note',
          version: alert.version,
          note,
          task,
          activity,
        }),
      'Work note added',
      'alerts',
    )
      .then(() => {
        setNote('')
        setTask(undefined)
        setActivity(undefined)
      })
      .catch(() => {})
      .finally(() => setBusy(false))
  }
  return (
    <div className="alertComposer">
      <Input.TextArea
        aria-label="Work note"
        placeholder="Add a work note"
        value={note}
        maxLength={4000}
        autoSize={{ minRows: 2 }}
        onChange={(e) => setNote(e.target.value)}
      />
      <Select
        allowClear
        aria-label="Related task"
        placeholder="Link a task"
        value={task}
        onChange={setTask}
        options={data.tasks
          .filter((t) => t.project === alert.project && !t.archived)
          .map((t) => ({ value: t.id, label: t.title }))}
      />
      <Select
        allowClear
        aria-label="Related Daily Activity"
        placeholder="Link a Daily Activity"
        loading={daily.isPending}
        value={activity}
        onChange={setActivity}
        options={daily.data?.map((d) => ({ value: d.id, label: `${d.date} · ${d.title}` }))}
      />
      {daily.error && <Retry error={daily.error} retry={daily.refetch} />}
      <div className="wide">
        <Button onClick={save} loading={busy} disabled={!note.trim() && !task && !activity}>
          Add work note
        </Button>
      </div>
    </div>
  )
}
type Details = {
  alert: MonitoringAlert
  source: string
  provider: AlertSource['provider']
  assigned: boolean
  canClaim: boolean
  events: AlertEvent[]
  more: boolean
}
function AlertSummary({ alert: a, source, provider }: Pick<Details, 'alert' | 'source' | 'provider'>) {
  const { fmt, project, now, data, phone } = useOps()
  const owner = data.users.find((u) => u.id === a.responder)
  const complete = a.closedAt || a.recoveredAt
  const state = a.closedAt
    ? 'Closed'
    : a.recoveredAt
      ? 'Recovered'
      : a.responder
        ? 'Acknowledged'
        : 'Active'
  const Status = complete ? CircleCheck : a.responder ? UserCheck : Activity
  const late = (a.acknowledgedAt ?? a.recoveredAt ?? now) > a.deadline
  const target = Math.round((Date.parse(a.deadline) - Date.parse(a.openedAt)) / 60000)
  return (
    <>
      <header className="alertHeading">
        <div className="alertState">
          <Severity alert={a} />
          <span className={complete ? 'alertResolved' : ''}>
            <Status />
            {state}
          </span>
        </div>
        <h2>{a.title}</h2>
        <Link to={`/projects/${a.project}?tab=${phone ? 'overview' : 'alerts'}`}>
          <FolderKanban />
          {project(a.project)}
        </Link>
        {a.message && <p className="alertText">{a.message}</p>}
      </header>
      <div className="alertResponse">
        <div>
          {owner ? <MemberAvatar user={owner} size={36} /> : <UserCheck />}
          <div>
            <small>{owner ? 'Owned by' : 'Owner'}</small>
            <strong>{owner?.name ?? 'Unassigned'}</strong>
          </div>
        </div>
        <div>
          <Clock3 />
          <div>
            <small>
              {a.acknowledgedAt
                ? 'Acknowledged'
                : a.recoveredAt
                  ? 'Acknowledgement'
                  : late
                    ? 'Overdue since'
                    : 'Acknowledge by'}
            </small>
            <strong className={!complete && late && !owner ? 'alertLate' : ''}>
              {a.acknowledgedAt
                ? fmt(a.acknowledgedAt, 'time')
                : a.recoveredAt
                  ? 'Not claimed'
                  : fmt(a.deadline, 'time')}
            </strong>
            {owner && (
              <span className={late ? 'alertLate' : 'alertResolved'}>{late ? 'Late' : 'On time'}</span>
            )}
          </div>
        </div>
      </div>
      <dl className="alertFacts">
        <dt>Opened</dt>
        <dd>{fmt(a.openedAt)}</dd>
        <dt>Response target</dt>
        <dd>
          {target % 60 === 0 ? `${target / 60} hr` : `${target} min`} · {fmt(a.deadline)}
        </dd>
        <dt>Source</dt>
        <dd className="alertBrand">
          <ProviderIcon provider={provider} />
          {source}
        </dd>
        <dt>{provider === 'HTTP' ? 'Failed checks' : 'Sensor'}</dt>
        <dd>
          {provider !== 'HTTP' && `#${a.sensorId} · `}
          <Count value={a.occurrences} />
          {provider !== 'HTTP' && (a.occurrences === 1 ? ' occurrence' : ' occurrences')}
        </dd>
      </dl>
    </>
  )
}
function AlertTimeline({ events }: { events: AlertEvent[] }) {
  const { name, fmt, data } = useOps()
  return (
    <ol className="alertEvents">
      {events.map((e, i) => {
        const resolved = e.action === 'Closure confirmed' || e.action === 'Recovered'
        const Icon = resolved
          ? CircleCheck
          : e.action.startsWith('Acknowledged')
            ? UserCheck
            : e.action.startsWith('Problem')
              ? Waves
              : e.action === 'Added work note'
                ? MessageSquareText
                : BellRing
        const date = fmt(e.createdAt, 'date')
        return (
          <li key={e.id}>
            <time dateTime={e.createdAt}>
              {fmt(e.createdAt, 'time')}
              {(!i || date !== fmt(events[i - 1].createdAt, 'date')) && <small>{date}</small>}
            </time>
            <span className={resolved ? 'alertResolved' : ''}>
              {e.action === 'Acknowledged in Telegram' ? <ProviderIcon provider="Telegram" /> : <Icon />}
            </span>
            <div>
              <strong>{e.action}</strong>
              {e.actor && <small>{name(e.actor)}</small>}
              {e.note && <div className="alertText">{e.note}</div>}
              {e.task && (
                <div>
                  <Link to={'/tasks/' + e.task}>
                    {data.tasks.find((t) => t.id === e.task)?.title || 'Related task'}
                  </Link>
                </div>
              )}
              {e.activity && (
                <Link to={`/team-activities?date=${e.activityDate}&activity=${e.activity}`}>
                  {e.activityTitle}
                </Link>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
function AlertDrawer({ id, scope, close }: { id: string; scope?: string; close: () => void }) {
  const { run, phone } = useOps()
  const [writing, write] = useState<boolean>()
  const { page, go } = usePageURL('incident.')
  const [busy, setBusy] = useState(false)
  const { data, error, refetch } = useQuery<Details>({
    queryKey: ['alert', id, page],
    queryFn: () => api(`alerts/${id}?page=${page}`),
  })
  const a = data?.alert
  function act(action: string) {
    setBusy(true)
    run(
      () => api('alerts/' + id, 'PUT', { action, version: a?.version }),
      action === 'close' ? 'Closure confirmed' : 'Acknowledged',
      'alerts',
    )
      .then(() => go(1))
      .catch(() => refetch())
      .finally(() => setBusy(false))
  }
  const action =
    data &&
    (a?.recoveredAt ? data.assigned : data.canClaim) &&
    a &&
    !a.closedAt &&
    (!scope || scope === a.project) &&
    (a.recoveredAt ? (
      <Button loading={busy} onClick={() => act('close')}>
        Confirm closure
      </Button>
    ) : (
      !a.responder && (
        <Button type="primary" loading={busy} onClick={() => act('acknowledge')}>
          Acknowledge
        </Button>
      )
    ))
  return (
    <Drawer
      title={
        phone ? (
          'Incident details'
        ) : (
          <span className="alertReference">
            Alert <span>#{id.slice(0, 8)}</span>
          </span>
        )
      }
      open
      onClose={close}
      size={phone ? '100%' : drawerSize.editor}
      push={false}
      extra={phone ? undefined : action}
      footer={phone && action ? <div className="phoneIncidentFooter">{action}</div> : undefined}
    >
      {error ? (
        <Retry error={error} retry={refetch} />
      ) : !a || !data ? (
        <DrawerLoader />
      ) : scope && scope !== a.project ? (
        'Alert belongs to another project.'
      ) : (
        <div className="alertDetail">
          <AlertSummary alert={a} source={data.source} provider={data.provider} />
          <div className="alertLogTitle">
            <h3>Timeline</h3>
            {data.assigned && !a.closedAt && (
              <Button
                icon={<MessageSquareText />}
                aria-expanded={writing}
                onClick={() => write(!writing)}
              >
                {writing ? 'Hide editor' : 'Add note'}
              </Button>
            )}
          </div>
          {data.assigned && !a.closedAt && writing !== undefined && (
            <div hidden={!writing}>
              <Note alert={a} />
            </div>
          )}
          <AlertTimeline events={data.events} />
          <Pager page={page} more={data.more} go={go} />
        </div>
      )}
    </Drawer>
  )
}
export default function Alerts({ scope }: { scope?: string }) {
  const { data, me, admin, phone } = useOps()
  const desk = !scope && !phone
  const demo = location.hostname === demoHostname
  const [drills, showDrills] = useState(false)
  const projects = data.projects
  const project = projects.find((p) => p.id === scope)
  const available = views.filter(({ value }) => {
    if (value === 'documentation') return !phone && !scope
    if (value === 'integrations')
      return (demo || !phone) && (!scope || admin || (project && people(project).includes(me.id)))
    return true
  })
  const url = usePageURL(),
    navigate = useNavigate(),
    params = useParams()
  const [view] = url.field(
    'view',
    'active',
    available.map((v) => v.value),
  )
  const historyDesk = desk && view === 'history'
  const bounded = desk && view !== 'active'
  const selected = (!scope && params.id) || url.params.get('alert')
  const customer = url.params.get('customer')
  const integrationProject =
    project ?? (demo && !scope ? projects.find((p) => p.id === url.params.get('project')) : undefined)
  const query = new URLSearchParams({ view, page: String(url.page) })
  for (const key of ['customer', 'project', 'severity', 'ack', 'responder', 'q']) {
    const value = url.params.get(key)
    if (value && (!scope || !['customer', 'project'].includes(key))) query.set(key, value)
  }
  if (scope) query.set('project', scope)
  const filterCount = query.size - (scope ? 3 : 2)
  if (phone) query.set('limit', '10')
  const filterIcons = {
    customer: Building2,
    project: FolderKanban,
    severity: Siren,
    ack: CircleCheck,
    responder: UserCheck,
  }
  function filter(
    key: keyof typeof filterIcons,
    label: string,
    choices: ReturnType<typeof options> | ReturnType<typeof projectGroups>,
  ) {
    const Icon = filterIcons[key]
    return (
      <Select
        prefix={<Icon aria-hidden />}
        aria-label={label}
        placeholder={label}
        allowClear
        showSearch={{ optionFilterProp: 'label' }}
        value={query.get(key) ?? undefined}
        options={choices}
        onChange={(value) =>
          url.update({ [key]: value, page: '', ...(key === 'customer' ? { project: '' } : {}) })
        }
      />
    )
  }
  function fields(close?: () => void) {
    return (
      <div className={close ? 'stack phoneAlertFilters' : 'alertFilters'}>
        <Input.Search
          key={query.get('q') ?? ''}
          aria-label="Search incidents"
          placeholder="Search incidents"
          allowClear
          maxLength={150}
          defaultValue={query.get('q') ?? ''}
          onSearch={(text) => url.update({ q: text.trim(), page: '' })}
        />
        {!scope && (
          <>
            {filter(
              'customer',
              'Customer',
              options([...new Set(projects.map((p) => p.client).filter(Boolean))].sort()),
            )}
            {filter(
              'project',
              'Project or service',
              projectGroups(
                projects.filter((p) => !customer || p.client === customer),
                undefined,
                true,
              ),
            )}
          </>
        )}
        {filter('severity', 'Severity', priorities)}
        {filter('ack', 'Acknowledgement', [
          { value: 'waiting', label: 'Unacknowledged' },
          { value: 'owned', label: 'Acknowledged' },
          ...(view === 'active' ? signals.map(({ value, label }) => ({ value, label })) : []),
        ])}
        {filter(
          'responder',
          'Responder',
          data.users.map((u) => ({ value: u.id, label: u.name })),
        )}
        {filterCount > 0 && (
          <Button
            type="text"
            onClick={() =>
              url.update({
                customer: '',
                project: '',
                severity: '',
                ack: '',
                responder: '',
                page: '',
                q: '',
              })
            }
          >
            Clear filters
          </Button>
        )}
        {close && (
          <Button type="primary" onClick={close}>
            Done
          </Button>
        )}
      </div>
    )
  }
  return (
    <section
      className={`page alertCenter ${phone ? 'phoneAlerts' : 'alertDesk'}${bounded ? ' alertViewport' : ''}`}
      data-view={view}
    >
      <div className={desk ? 'workOrbit deskBanner' : 'toolbar'}>
        {desk ? (
          <div className="orbitTitle">
            <img src="/orbi-lookout.svg" alt="" />
            <h1>Alert Center</h1>
          </div>
        ) : (
          !scope && <h1>Alert Center</h1>
        )}
        {phone && view !== 'integrations' && (
          <PhoneSheet
            inlineChoices
            title="Filters"
            trigger={
              <Button icon={<SlidersHorizontal />}>
                Filters{filterCount ? ` (${filterCount})` : ''}
              </Button>
            }
          >
            {fields}
          </PhoneSheet>
        )}
        <Segmented
          block={phone}
          aria-label="Alert view"
          value={view}
          onChange={(next) =>
            url.update({
              view: next,
              page: '',
              ...(signals.some((s) => s.value === query.get('ack')) ? { ack: '' } : {}),
            })
          }
          options={available}
        />
        {admin && !scope && (
          <Button icon={<BellRing />} onClick={() => showDrills(true)}>
            Standby drills
          </Button>
        )}
      </div>
      {admin && !scope && drills && <StandbyDrills close={() => showDrills(false)} />}
      {view === 'documentation' ? (
        <AlertGuide scope={projects.find((p) => p.id === query.get('project'))?.id} />
      ) : view === 'integrations' ? (
        <div className="alertIntegrationsScroll" role="region" aria-label="Integrations" tabIndex={0}>
          <Suspense fallback={<Loading />}>
            <AlertSettings project={integrationProject} />
          </Suspense>
        </div>
      ) : (
        <>
          {view === 'active' && <AlertDashboard params={query} />}
          {phone && query.has('project') && (
            <Button className="incidentScope" onClick={() => url.update({ project: '', page: '' })}>
              {projects.find((p) => p.id === query.get('project'))?.name} ×
            </Button>
          )}
          {!phone && (
            <div className="queueTools">
              {view === 'active' && <h2>Incident queue</h2>}
              {fields()}
            </div>
          )}
          <Queue
            params={query}
            scroll={historyDesk}
            open={(alert) => url.update({ alert, 'incident.page': '' })}
          />
        </>
      )}
      {selected && (
        <AlertDrawer
          key={selected}
          id={selected}
          scope={scope}
          close={() => {
            if (scope || !params.id) return url.update({ alert: '', 'incident.page': '' }, true)
            const search = new URLSearchParams(url.params)
            search.delete('incident.page')
            navigate({ pathname: '/alerts', search: search.toString() }, { replace: true })
          }}
        />
      )}
    </section>
  )
}
