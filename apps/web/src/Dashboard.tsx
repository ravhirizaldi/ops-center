import { countText } from './Count'
import { lazy, Suspense, type ReactNode } from 'react'
import { viewOption } from './viewIcons'
import { usePageURL } from './navigation'
import { plain } from './Notes'
import { Button, Progress, Segmented } from 'antd'
import {
  ArrowUpRight,
  CalendarDays,
  Plus,
  Clock3,
  NotebookPen,
  ListChecks,
  CornerUpRight,
  Headset,
  ArrowRight,
  MapPin,
  ClipboardCheck,
} from 'lucide-react'
import { Link } from 'react-router'
import { contractStatus, people, type Row } from '@ops/shared'
import { Contract } from './ProjectSummary'
import { currentStatus, dayjs, includes, live, pending, useOps } from './store'
import { GridTable, Person, Status } from './Collection'
import { useDaily, duration, enrich, chronological } from './daily'
import { summarize, minutes } from '@ops/shared'
import { EmptyWork, Loading, Retry } from './Feedback'
import { AgendaItem } from './AgendaItem'
import { useDay, SignDay } from './DayReports'
const Detail = lazy(() => import('./Activities').then((m) => ({ default: m.Detail })))
const Workload = lazy(() => import('./Workload'))
function Panel({
  heading,
  to,
  extra,
  children,
}: {
  heading: string
  to?: string
  extra?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="panel">
      <div className="row">
        <h2>{heading}</h2>
        {extra}
        {to && (
          <Link to={'/' + to} aria-label={'Open ' + heading}>
            <ArrowUpRight />
          </Link>
        )}
      </div>
      <div className="panelBody">{children}</div>
    </section>
  )
}
export function Dashboard({ team = false }: { team?: boolean }) {
  const { data, me, today, now, fmt, open, settings, edit, logWork, mobile } = useOps()
  const { field } = usePageURL()
  const [current, select] = field('activity')
  const reports = useDay(today)
  const own = reports.data?.find((r) => r.member === me.id)
  const dueReports = reports.data?.filter((r) => !['Day off', 'On leave'].includes(r.status)) ?? []
  const submitted = dueReports.filter((r) => r.submittedAt).length
  const follow = useDaily({ member: team ? undefined : me.id, to: today, required: '1' })
  const [filter, choose] = field('tasks', 'Open', ['Open', 'Today', 'Overdue', 'Upcoming'])
  const todayWork = useDaily({ from: today, to: today, member: team ? undefined : me.id })
  const summary = todayWork.data && summarize(todayWork.data)
  const entries = enrich(todayWork.data ?? [], data).sort(chronological)
  const followUps = enrich(follow.data ?? [], data)
  const selected = entries.find((r) => r.id === current) ?? followUps.find((r) => r.id === current)
  const assigned = (r: Row) => live(r) && (team || people(r).includes(me.id))
  const tasks = data.tasks.filter(assigned),
    active = tasks.filter(pending).sort((a, b) => a.end.localeCompare(b.end))
  const projects = data.projects.filter(assigned),
    late = active.filter((r) => r.end < today),
    due = active.filter((r) => r.end === today),
    future = active.filter((r) => r.end > today)
  const renewals = projects
    .filter((p) =>
      ['Expired', 'Expiring Soon'].includes(contractStatus(p, today, settings.contractExpiryDays)),
    )
    .sort((a, b) => a.contractEnd!.localeCompare(b.contractEnd!))
  const standby = data.standby
    .filter(assigned)
    .filter((s) => (team ? includes(s, now) : s.end > now))
    .sort((a, b) => a.start.localeCompare(b.start))
  const onDay = (r: Row) =>
    assigned(r) &&
    dayjs(r.start).tz(settings.timezone).format('YYYY-MM-DD') <= today &&
    dayjs(r.end).subtract(1, 'ms').tz(settings.timezone).format('YYYY-MM-DD') >= today
  const onsite = data.availability
    .filter((r) => r.status === 'Onsite' && onDay(r))
    .sort((a, b) => a.start.localeCompare(b.start))
  const events = data.schedules.filter(onDay).sort((a, b) => a.start.localeCompare(b.start))
  const visits = events.filter((e) => e.type === 'Onsite Visit')
  const agenda = team
    ? events.filter((e) => e.type !== 'Onsite Visit')
    : [...events, ...onsite].sort((a, b) => a.start.localeCompare(b.start))
  const [queue, setQueue] = field('queue', 'Tasks', ['Tasks', 'Projects'])
  const log = team ? '/team-activities' : '/daily'
  const stats = [
    { label: 'Activities', value: summary?.total, icon: <NotebookPen />, to: log },
    {
      label: mobile && !team ? 'Time' : 'Work time',
      value: summary && duration(summary.duration),
      icon: <Clock3 />,
      to: log,
    },
    {
      label: 'Open tasks',
      value: active.length,
      icon: <ListChecks />,
      to: team ? '/tasks' : '/tasks?scope=Mine',
    },
    {
      label: 'Follow-ups',
      value: follow.data?.length,
      icon: <CornerUpRight />,
      to: log + '?period=Follow-ups',
    },
    {
      label: 'Visits',
      value: onsite.length + visits.length,
      icon: <MapPin />,
      to: team ? '/duty' : '/duty?scope=Mine',
    },
  ]
  return (
    <div className={team ? 'page dashboard teamDesk' : 'page dashboard'}>
      <div className="toolbar">
        <h1>{team ? 'Team Overview' : 'My Workspace'}</h1>
        <span className="muted">
          <CalendarDays /> {dayjs(today).format('dddd')}, {fmt(today)}
        </span>
        <div className="spacer" />
        {!team && own && <SignDay row={own} />}
        {team ? (
          <Link className="teamReview" to="/submissions">
            <ClipboardCheck />
            Daily submissions
          </Link>
        ) : (
          <Button type="primary" onClick={() => logWork()} icon={<Plus />}>
            Add activity
          </Button>
        )}
      </div>
      {team ? (
        <section className="surface teamRoster">
          <div className="rosterHeading">
            <h2>Team today</h2>
            {reports.data && (
              <Link to="/submissions">
                {dueReports.length
                  ? `${countText(submitted)} of ${countText(dueReports.length)} submitted`
                  : 'No reports due'}
                {!!dueReports.length && (
                  <Progress
                    percent={(100 * submitted) / dueReports.length}
                    showInfo={false}
                    size="small"
                  />
                )}
              </Link>
            )}
          </div>
          {reports.isPending ? (
            <Loading rows={4} />
          ) : (
            reports.data && (
              <div className="rosterRows">
                <div className="rosterLine rosterLabels">
                  <span>Team member</span>
                  <span>Location now</span>
                  <span>Activities</span>
                  <span>Work time</span>
                  <span>Open tasks</span>
                  <span>Daily report</span>
                </div>
                {reports.data.map((r) => {
                  const location = currentStatus(data, r.member, now, settings)
                  const visit =
                    visits.find((v) => includes(v, now) && people(v).includes(r.member)) ??
                    onsite.find((v) => includes(v, now) && v.member === r.member)
                  const tasks = active.filter((t) => people(t).includes(r.member))
                  const overdue = tasks.filter((t) => t.end < today).length
                  return (
                    <div className="rosterLine" key={r.member}>
                      <Person id={r.member} />
                      <span className="rosterLocation">
                        {location === 'Onsite' && visit?.location ? (
                          <Link to="/duty">
                            <MapPin /> {visit.location}
                          </Link>
                        ) : (
                          location
                        )}
                      </span>
                      <Link to={'/team-activities?member=' + r.member}>
                        {countText(r.count)}
                        <span className="rosterMobile"> activities</span>
                      </Link>
                      <span>{duration(r.duration)}</span>
                      <Link to={'/tasks?person=' + r.member}>
                        {countText(tasks.length)}
                        <span className="rosterMobile"> open</span>
                        {!!overdue && <span className="late"> · {countText(overdue)} overdue</span>}
                      </Link>
                      <Link to={'/submissions?review=' + r.member}>
                        <Status value={r.status} />
                      </Link>
                    </div>
                  )
                })}
              </div>
            )
          )}
          <div className="teamTotals">
            {stats.map(({ to, label, value }) => (
              <Link to={to} key={label}>
                {label} <b>{typeof value === 'number' ? countText(value) : (value ?? '—')}</b>
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <div className="metrics">
          {stats.map(({ label, value, icon, to }) => (
            <Link to={to} key={label}>
              <span>
                {icon}
                {label}
              </span>
              <b>{typeof value === 'number' ? countText(value) : (value ?? '—')}</b>
            </Link>
          ))}
        </div>
      )}
      {reports.error && <Retry error={reports.error} retry={reports.refetch} />}
      {follow.error && <Retry error={follow.error} retry={follow.refetch} />}
      <div className="dashGrid">
        <Panel
          heading={team ? 'Team activities today' : 'Today’s activities'}
          to={log.slice(1)}
          extra={team ? null : <small>Due {settings.hours.end}</small>}
        >
          {todayWork.error ? (
            <Retry error={todayWork.error} retry={todayWork.refetch} />
          ) : todayWork.isPending ? (
            <Loading rows={3} />
          ) : entries.length ? (
            entries.map((r) => (
              <button className="listitem workEntry" key={r.id} onClick={() => select(r.id)}>
                <time>{r.startTime || '—'}</time>
                <div className="grow">
                  <strong>{r.title}</strong>
                  <small>
                    {team ? r.reporter : r.category} · {r.projectName}
                  </small>
                </div>
                <Status value={r.status} />
                <span>{r.endTime ? duration(minutes(r)) : '—'}</span>
              </button>
            ))
          ) : (
            <EmptyWork icon={NotebookPen} title="No activities logged today">
              {!mobile && (
                <span>
                  Record meetings, client work or internal coordination.
                  <br />A project or task is optional.
                </span>
              )}
            </EmptyWork>
          )}
        </Panel>
        <Panel heading="Today’s schedule" to="schedules" extra={<small>{settings.timezone}</small>}>
          {agenda.map((row) => (
            <AgendaItem key={row.id} row={row} />
          ))}
          {!agenda.length && (
            <EmptyWork icon={CalendarDays} title={team ? 'No other events today' : 'No events today'} />
          )}
          {!!standby.length && <h3>On-call coverage</h3>}
          {standby.map((s) => (
            <button key={s.id} className="listitem" onClick={() => open('standby', s.id)}>
              <Headset />
              <div>
                {s.category}
                <small>
                  {team ? data.users.find((u) => u.id === s.member)?.name + ' · ' : ''}
                  {includes(s, now) ? 'Now' : fmt(s.start)} – {fmt(s.end)}
                </small>
              </div>
            </button>
          ))}
        </Panel>
        {team ? (
          <Panel heading="Onsite duty" to="duty">
            {!onsite.length && !visits.length && (
              <EmptyWork icon={MapPin} title="No field assignments today" />
            )}
            {visits.map((v) => (
              <button key={v.id} className="listitem" onClick={() => open('schedules', v.id)}>
                <div>
                  {v.location} · {v.title}
                  <small>
                    {people(v)
                      .map((id) => data.users.find((u) => u.id === id)?.name)
                      .join(', ')}{' '}
                    · {v.allDay ? 'All day' : `${fmt(v.start, 'time')} – ${fmt(v.end, 'time')}`}
                  </small>
                </div>
              </button>
            ))}
            {onsite.map((r) => (
              <div key={r.id} className="line">
                <Person id={r.member} />
                <span>
                  {[r.location, data.projects.find((p) => p.id === r.project)?.name ?? r.client]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <span>
                  {fmt(r.start, 'time')} – {fmt(r.end, 'time')}
                </span>
              </div>
            ))}
          </Panel>
        ) : null}
        {team ? (
          <Panel heading="Project deadlines" to="projects">
            <h3>Contract renewals · {countText(renewals.length)}</h3>
            {renewals.map((p) => (
              <button key={p.id} className="listitem" onClick={() => open('projects', p.id)}>
                {p.name}
                <Contract row={p} />
              </button>
            ))}
            <h3>Upcoming milestones</h3>
            {data.milestones
              .filter(pending)
              .sort((a, b) => a.end.localeCompare(b.end))
              .map((r) => (
                <button className="listitem" key={r.id} onClick={() => open('milestones', r.id)}>
                  {r.title}
                  <small>{fmt(r.end)}</small>
                </button>
              ))}
          </Panel>
        ) : (
          <Panel
            heading="My work"
            to={queue === 'Tasks' ? 'tasks?scope=Mine' : 'projects'}
            extra={
              <>
                <Segmented
                  size="small"
                  options={['Tasks', 'Projects'].map(viewOption)}
                  value={queue}
                  onChange={setQueue}
                />
                {queue === 'Tasks' && (
                  <Button
                    size="small"
                    aria-label="New task"
                    icon={<Plus />}
                    onClick={() => edit('tasks')}
                  >
                    {!mobile && 'New task'}
                  </Button>
                )}
              </>
            }
          >
            {queue === 'Tasks' ? (
              <>
                <div className="taskTabs">
                  <Segmented
                    size="small"
                    options={['Open', 'Today', 'Overdue', 'Upcoming'].map((value) => ({
                      ...viewOption(value),
                      label: value === 'Overdue' ? `Overdue (${countText(late.length)})` : value,
                    }))}
                    value={filter}
                    onChange={choose}
                  />
                </div>
                <GridTable
                  short
                  kind="tasks"
                  rows={
                    filter === 'Open'
                      ? active
                      : filter === 'Today'
                        ? due
                        : filter.startsWith('Overdue')
                          ? late
                          : future
                  }
                />
              </>
            ) : (
              <GridTable
                short
                kind="projects"
                rows={projects.filter((p) => pending(p) || renewals.includes(p))}
              />
            )}
          </Panel>
        )}
        {team ? (
          <Panel heading="Open tasks by team member" to="tasks">
            <Suspense fallback={<Loading rows={3} />}>
              <Workload />
            </Suspense>
          </Panel>
        ) : (
          <Panel heading="Follow-ups">
            {follow.isPending ? (
              <Loading rows={3} />
            ) : followUps.length ? (
              followUps.map((r) => (
                <button className="listitem" key={r.id} onClick={() => select(r.id)}>
                  <div className="grow">
                    {plain(r.followUp) || r.title}
                    <small>
                      {fmt(r.date)} · {r.projectName}
                    </small>
                  </div>
                  <ArrowRight />
                </button>
              ))
            ) : (
              <EmptyWork icon={ClipboardCheck} title="No outstanding follow-ups" />
            )}
          </Panel>
        )}
      </div>
      {selected && (
        <Suspense fallback={<Loading />}>
          <Detail r={selected} close={() => select('')} />
        </Suspense>
      )}
    </div>
  )
}
