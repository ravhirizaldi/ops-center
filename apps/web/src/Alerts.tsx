import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Button, Drawer, Input, Segmented } from 'antd'
import {
  Activity,
  BellRing,
  BookOpen,
  CircleCheck,
  Clock3,
  FolderKanban,
  History,
  MessageSquareText,
  Plug,
  Siren,
  UserCheck,
  Waves,
} from 'lucide-react'
import {
  people,
  severities,
  severityNames,
  type MonitoringAlert,
  type AlertEvent,
  type AlertSource,
} from '@ops/shared'
import { api, options, projectGroups, useOps } from './store'
import { usePageURL } from './navigation'
import { Select } from './Pickers'
import { EmptyWork, Loading, Retry } from './Feedback'
import { MemberAvatar, Person } from './Collection'
import { useDaily } from './daily'
import AlertSettings from './AlertSettings'
import { Count } from './Count'
import { AlertGuide, ProviderIcon } from './AlertGuide'
import './alerts.css'

const views = [
  { value: 'active', label: 'Active alerts', icon: <BellRing /> },
  { value: 'history', label: 'History', icon: <History /> },
  { value: 'integrations', label: 'Integrations', icon: <Plug /> },
  { value: 'documentation', label: 'Documentation', icon: <BookOpen /> },
]
type AlertRow = MonitoringAlert & { muteUntil: string | null }
const priorities = severities.map((value) => ({ value, label: `${value} ${severityNames[value]}` }))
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
function Queue({ params, open }: { params: URLSearchParams; open: (id: string) => void }) {
  const { project, fmt, now, name } = useOps()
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
      <div className="surface alertQueue">
        {!data.items.length && (
          <EmptyWork
            icon={Siren}
            title={params.get('view') === 'active' ? 'No active alerts' : 'No recovered alerts'}
          >
            {params.size > 3
              ? 'No alerts match these filters.'
              : 'Monitoring events appear here when an integration reports a problem.'}
          </EmptyWork>
        )}
        {data.items.map((a) => {
          const muted = a.muteUntil && a.muteUntil > now
          const overdue = !a.responder && !a.recoveredAt && !muted && a.deadline < now
          return (
            <article className="alertItem" key={a.id}>
              <Severity alert={a} />
              <div>
                <button className="plain link" onClick={() => open(a.id)}>
                  {a.title}
                </button>
                <small>
                  {project(a.project)} · <Count value={a.occurrences} />{' '}
                  {a.occurrences === 1 ? 'event' : 'events'}
                </small>
              </div>
              <div>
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
                  {fmt(
                    a.closedAt ||
                      a.recoveredAt ||
                      a.acknowledgedAt ||
                      (muted ? a.muteUntil : a.deadline),
                  )}
                </small>
              </div>
              <div>
                {a.responder ? (
                  <Person id={a.responder} />
                ) : (
                  <>Unacknowledged{a.routedTo && <small>Paged: {name(a.routedTo)}</small>}</>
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
  const { fmt, project, now, data } = useOps()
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
        <Link to={`/projects/${a.project}?tab=alerts`}>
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
  const { run } = useOps()
  const [writing, write] = useState<boolean>()
  const [page, go] = useState(1)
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
    )
      .then(() => go(1))
      .catch(() => refetch())
      .finally(() => setBusy(false))
  }
  return (
    <Drawer
      title={
        <span className="alertReference">
          Alert <span>#{id.slice(0, 8)}</span>
        </span>
      }
      open
      onClose={close}
      size={560}
      push={false}
      extra={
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
      }
    >
      {error ? (
        <Retry error={error} retry={refetch} />
      ) : !a || !data ? (
        <Loading />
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
  const { data, me, admin, mobile } = useOps()
  const projects = data.projects
  const project = projects.find((p) => p.id === scope)
  const available =
    !scope || admin || (project && people(project).includes(me.id))
      ? views
      : views.filter((v) => v.value !== 'integrations')
  const url = usePageURL(),
    navigate = useNavigate(),
    params = useParams()
  const [view, setView] = url.field(
    'view',
    'active',
    available.map((v) => v.value),
  )
  const selected = (!scope && params.id) || url.params.get('alert')
  const customer = url.params.get('customer')
  const query = new URLSearchParams({ view, page: String(url.page) })
  for (const key of ['customer', 'project', 'severity', 'ack', 'responder']) {
    const value = url.params.get(key)
    if (value && (!scope || !['customer', 'project'].includes(key))) query.set(key, value)
  }
  if (scope) query.set('project', scope)
  function filter(
    key: string,
    label: string,
    choices: ReturnType<typeof options> | ReturnType<typeof projectGroups>,
  ) {
    return (
      <Select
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
  return (
    <section className="page alertCenter">
      <div className="toolbar">
        {!scope && !mobile && <h1>Alert Center</h1>}
        <Segmented
          aria-label="Alert view"
          value={view}
          onChange={setView}
          options={
            mobile
              ? available.map((v) => ({
                  ...v,
                  label:
                    v.value === 'documentation' ? 'Docs' : v.value === 'active' ? 'Active' : v.label,
                }))
              : available
          }
        />
      </div>
      {view === 'documentation' ? (
        <AlertGuide scope={scope} />
      ) : view === 'integrations' ? (
        <AlertSettings project={project} />
      ) : (
        <>
          <div className="alertFilters">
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
            ])}
            {filter(
              'responder',
              'Responder',
              data.users.map((u) => ({ value: u.id, label: u.name })),
            )}
            {query.size > (scope ? 3 : 2) && (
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
                  })
                }
              >
                Clear filters
              </Button>
            )}
          </div>
          <Queue params={query} open={(alert) => url.update({ alert })} />
        </>
      )}
      {selected && (
        <AlertDrawer
          key={selected}
          id={selected}
          scope={scope}
          close={() =>
            !scope && params.id
              ? navigate('/alerts' + location.search, { replace: true })
              : url.update({ alert: '' }, true)
          }
        />
      )}
    </section>
  )
}
