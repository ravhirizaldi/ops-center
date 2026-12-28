import { countText } from './Count'
import { lazy, Suspense, type ReactNode } from 'react'
import { usePageURL } from './navigation'
import { plain } from './Notes'
import { Button, Drawer, Progress } from 'antd'
import { TeamStrip } from './TeamStrip'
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
import { Due, Person, Priority, Status, TaskStatus } from './Collection'
import { useDaily, duration, enrich, chronological, monday, dateKey, type Entry } from './daily'
import { summarize, minutes } from '@ops/shared'
import { EmptyWork, Loading, Retry } from './Feedback'
import { AgendaItem } from './AgendaItem'
import { useDay, SignDay } from './DayReports'
import './personal.css'
const Detail = lazy(() => import('./Activities').then((m) => ({ default: m.Detail })))
const Workload = lazy(() => import('./Workload'))
function PersonalDesk({
  submission,
  day,
  todayEntries,
  todayEvents,
  todayLoading,
  tasks,
  projects,
  entries,
  followUps,
  agenda,
  standby,
  select,
  loading,
  following,
}: {
  submission: ReactNode
  day: string
  todayEntries: Entry[]
  todayEvents: number
  todayLoading: boolean
  tasks: Row[]
  projects: Row[]
  entries: Entry[]
  followUps: Entry[]
  agenda: Row[]
  standby: Row[]
  select: (id: string) => void
  loading: boolean
  following: boolean
}) {
  const { me, now, today, fmt, data, settings, edit, open, project, logWork } = useOps()
  const { field, update } = usePageURL()
  const tabs = ['Tasks', 'Projects', 'Follow-ups']
  const [tab, switchTab] = field('queue', 'Tasks', tabs)
  const byDate: Record<string, Row[]> = {
    Open: tasks,
    Overdue: tasks.filter((t) => t.end! < today),
    Today: tasks.filter((t) => t.end === today),
    Upcoming: tasks.filter((t) => t.end! > today),
  }
  const [filter, choose] = field('tasks', 'Open', Object.keys(byDate))
  const work = tab === 'Tasks' ? byDate[filter] : projects
  const next = tab === 'Follow-ups'
  const count = next ? followUps.length : work.length
  const log = summarize(todayEntries)
  const start = dayjs(monday(day))
  const timeline = [
    ...agenda.map((row) => ({
      id: row.id,
      time: row.allDay ? '' : dayjs(row.start).tz(settings.timezone).format('HH:mm'),
      content: <AgendaItem row={row} />,
    })),
    ...entries.map((r) => ({
      id: r.id,
      time: r.startTime || '24:00',
      content: (
        <button className="listitem" onClick={() => select(r.id)}>
          <time>
            {r.startTime || '—'}
            {r.endTime && <small>{r.endTime}</small>}
          </time>
          <div className="grow">
            <strong>{r.title}</strong>
            <small>
              {r.projectName} · {r.endTime ? duration(minutes(r)) : r.status}
            </small>
          </div>
          <Status value={r.status} />
        </button>
      ),
    })),
  ].sort((a, b) => a.time.localeCompare(b.time))
  return (
    <div className="dashGrid personalDesk">
      <section className="flightDeck">
        <div>
          <span className="flightLocation">
            <MapPin />
            {currentStatus(data, me.id, now, settings)} · {dayjs(today).format('dddd')}, {fmt(today)}
          </span>
          <h1>Hi, {me.name.split(' ')[0]}!</h1>
          <p>
            {byDate.Overdue.length ? `${byDate.Overdue.length} overdue · ` : ''}
            {byDate.Today.length ? `${byDate.Today.length} due today` : 'No tasks due today'} ·{' '}
            {todayEvents} {todayEvents === 1 ? 'event' : 'events'}
          </p>
        </div>
        <img src="/orbi-pilot.svg" alt="" />
        <div className="flightReport">
          <Link to="/daily" className="flightLog">
            <span>
              Logged today <ArrowUpRight />
            </span>
            <strong>{todayLoading ? '—' : duration(log.duration)}</strong>
            <span>
              {todayLoading
                ? '—'
                : `${todayEntries.length} ${todayEntries.length === 1 ? 'activity' : 'activities'}`}{' '}
              · Due {settings.hours.end}
            </span>
          </Link>
          {submission}
        </div>
      </section>
      <section className="dayTicket">
        <header>
          <h2>My day</h2>
          <span className="muted">{dayjs(day).format('ddd, D MMM')}</span>
          <div className="spacer" />
          {day !== today && (
            <button className="plain link" onClick={() => update({ date: '' })}>
              Today
            </button>
          )}
          <Link to={'/schedules?date=' + day} aria-label="Open calendar" title="Open calendar">
            <CalendarDays />
          </Link>
        </header>
        <div className="ticketDates">
          {Array.from({ length: 7 }, (_, i) => {
            const weekday = start.add(i, 'day'),
              date = weekday.format(dateKey)
            return (
              <button
                type="button"
                key={date}
                aria-pressed={date === day}
                aria-current={date === today ? 'date' : undefined}
                aria-label={fmt(date)}
                onClick={() => update({ date: date === today ? '' : date })}
              >
                {weekday.format('dd')}
                <b>{weekday.date()}</b>
              </button>
            )
          })}
        </div>
        {day <= today && (
          <div className="ticketSummary">
            <Link to={'/daily?date=' + day}>
              <NotebookPen /> Daily activities <ArrowUpRight />
            </Link>
            {!loading && (
              <span>
                {entries.length} {entries.length === 1 ? 'entry' : 'entries'} ·{' '}
                {duration(summarize(entries).duration)}
              </span>
            )}
            <Button type="primary" icon={<Plus />} onClick={() => logWork({ initial: { date: day } })}>
              Add activity
            </Button>
          </div>
        )}
        <div className="ticketTrack" aria-live="polite">
          {loading ? (
            <Loading rows={2} />
          ) : timeline.length ? (
            timeline.map((item) => <div key={item.id}>{item.content}</div>)
          ) : (
            !standby.length && (
              <div className="freeDay">
                <b>{day > today ? 'No events planned' : 'No events or logs yet'}</b>
              </div>
            )
          )}
          {standby.map((s) => (
            <div key={s.id}>
              <button className="listitem" onClick={() => open('standby', s.id)}>
                <Headset />
                <div>
                  {s.category}
                  <small>
                    {includes(s, now) ? 'Now' : fmt(s.start)} – {fmt(s.end)}
                  </small>
                </div>
              </button>
            </div>
          ))}
        </div>
        <footer>
          <Clock3 /> {settings.timezone}
          <div className="spacer" />
          <Link to={'/duty?scope=Mine&date=' + day}>
            Onsite duty <ArrowUpRight />
          </Link>
        </footer>
      </section>
      <section className="flightQueue">
        <div className="workSwitch">
          {tabs.map((label, i) => (
            <button key={label} aria-pressed={tab === label} onClick={() => switchTab(label)}>
              {label}
              <b>{[tasks.length, projects.length, following ? '—' : followUps.length][i]}</b>
            </button>
          ))}
        </div>
        {tab === 'Tasks' && (
          <div className="workFilters">
            {Object.entries(byDate).map(([key, list]) => (
              <button key={key} aria-pressed={filter === key} onClick={() => choose(key)}>
                {key}
                {key !== 'Open' && !!list.length && ` · ${list.length}`}
              </button>
            ))}
            <Button
              type="text"
              aria-label="New task"
              title="New task"
              icon={<Plus />}
              onClick={() => edit('tasks')}
            />
          </div>
        )}
        {next && following ? (
          <Loading rows={3} />
        ) : !count ? (
          <div className="clearOrbit">
            <img src="/quiet-orbit.svg" alt="" />
            <h3>
              {next
                ? 'All caught up'
                : tab === 'Projects'
                  ? 'No active projects'
                  : filter === 'Open'
                    ? 'Your task list is clear'
                    : filter === 'Today'
                      ? 'Nothing due today'
                      : `No ${filter.toLowerCase()} tasks`}
            </h3>
            {tab === 'Tasks' && filter !== 'Open' && (
              <button className="plain link" onClick={() => choose('Open')}>
                Show all open tasks
              </button>
            )}
          </div>
        ) : next ? (
          followUps.map((r) => (
            <button key={r.id} className="listitem" onClick={() => select(r.id)}>
              <CornerUpRight />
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
          work.map((r) => (
            <div className="flightRow" key={r.id}>
              <button onClick={() => open(tab === 'Tasks' ? 'tasks' : 'projects', r.id)}>
                <strong>{r.title || r.name}</strong>
                <small>
                  {tab === 'Tasks' ? project(r.project) : r.code} · <Due row={r} />
                </small>
              </button>
              <Priority row={r} />
              {tab === 'Tasks' ? <TaskStatus row={r} /> : <Status value={r.status} />}
            </div>
          ))
        )}
        <Link
          className="queueLink"
          to={next ? '/daily?period=Follow-ups' : tab === 'Tasks' ? '/tasks?scope=Mine' : '/projects'}
        >
          View all {tab.toLowerCase()} <ArrowRight />
        </Link>
      </section>
    </div>
  )
}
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
  const { data, me, today, now, fmt, open, settings, mobile } = useOps()
  const { field, date } = usePageURL()
  const day = team ? today : date('date', today)
  const [current, select] = field('activity')
  const [review, setReview] = field('review', '', ['', 'Activities', 'Work time', 'Follow-ups'])
  const reports = useDay(today)
  const own = reports.data?.find((r) => r.member === me.id)
  const dueReports = reports.data?.filter((r) => !['Day off', 'On leave'].includes(r.status)) ?? []
  const submitted = dueReports.filter((r) => r.submittedAt).length
  const follow = useDaily({ member: team ? undefined : me.id, to: today, required: '1' })
  const todayWork = useDaily({ from: today, to: today, member: team ? undefined : me.id })
  const otherDay = useDaily({ from: day, to: day, member: me.id }, !team && day !== today)
  const dayWork = day === today ? todayWork : otherDay
  const summary = todayWork.data && summarize(todayWork.data)
  const entries = enrich(todayWork.data ?? [], data).sort(chronological)
  const dayEntries = day === today ? entries : enrich(dayWork.data ?? [], data).sort(chronological)
  const followUps = enrich(follow.data ?? [], data)
  const reviewing = review === 'Follow-ups' ? followUps : entries
  const selected = dayEntries.find((r) => r.id === current) ?? followUps.find((r) => r.id === current)
  const assigned = (r: Row) => live(r) && (team || people(r).includes(me.id))
  const tasks = data.tasks.filter(assigned),
    active = tasks.filter(pending).sort((a, b) => a.end.localeCompare(b.end))
  const projects = data.projects.filter(assigned),
    late = active.filter((r) => r.end < today)
  const renewals = projects
    .filter((p) =>
      ['Expired', 'Expiring Soon'].includes(contractStatus(p, today, settings.contractExpiryDays)),
    )
    .sort((a, b) => a.contractEnd!.localeCompare(b.contractEnd!))
  const onDay = (r: Row, when = day) =>
    assigned(r) &&
    dayjs(r.start).tz(settings.timezone).format(dateKey) <= when &&
    dayjs(r.end).subtract(1, 'ms').tz(settings.timezone).format(dateKey) >= when
  const standby = data.standby
    .filter(assigned)
    .filter((s) => (team ? includes(s, now) : onDay(s)))
    .sort((a, b) => a.start.localeCompare(b.start))
  const onsite = data.availability
    .filter((r) => r.status === 'Onsite' && onDay(r))
    .sort((a, b) => a.start.localeCompare(b.start))
  const events = data.schedules.filter((r) => onDay(r)).sort((a, b) => a.start.localeCompare(b.start))
  const visits = events.filter((e) => e.type === 'Onsite Visit')
  const agenda = team
    ? events.filter((e) => e.type !== 'Onsite Visit')
    : [...events, ...onsite].sort((a, b) => a.start.localeCompare(b.start))
  const log = team ? '/team-activities' : '/daily'
  const stats = [
    { label: 'Activities', value: summary?.total, icon: <NotebookPen />, to: log },
    {
      label: 'Work time',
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
      {team && (
        <div className="toolbar">
          <h1>Team Overview</h1>
          <span className="muted">
            <CalendarDays /> {dayjs(today).format('dddd')}, {fmt(today)}
          </span>
          <div className="spacer" />
          <Link className="teamReview" to="/submissions">
            <ClipboardCheck />
            Daily submissions
          </Link>
        </div>
      )}
      {team && (
        <>
          <TeamStrip
            title={`${countText(standby.length)} on standby`}
            caption={`${countText(late.length)} overdue tasks`}
          >
            {stats.map(({ label, value, icon, to }) => {
              const content = (
                <>
                  {icon}
                  <b>{typeof value === 'number' ? countText(value) : (value ?? '—')}</b>
                  <span>{label}</span>
                </>
              )
              return to.startsWith(log) ? (
                <button key={label} onClick={() => setReview(label)}>
                  {content}
                </button>
              ) : (
                <Link key={label} to={to}>
                  {content}
                </Link>
              )
            })}
          </TeamStrip>
          <Drawer open={!!review && !current} title={review} onClose={() => setReview('')} size={520}>
            {(review === 'Follow-ups' ? follow : todayWork).isPending ? (
              <Loading rows={3} />
            ) : reviewing.length === 0 ? (
              <EmptyWork icon={NotebookPen} title="No activities to show" />
            ) : (
              reviewing.map((r) => (
                <button className="listitem" key={r.id} onClick={() => select(r.id)}>
                  <div>
                    {r.title}
                    <small>
                      {r.reporter} · {fmt(r.date)} · {duration(minutes(r))}
                    </small>
                  </div>
                  <Status value={r.status} />
                </button>
              ))
            )}
          </Drawer>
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
          </section>
        </>
      )}
      {reports.error && <Retry error={reports.error} retry={reports.refetch} />}
      {follow.error && <Retry error={follow.error} retry={follow.refetch} />}
      {team ? (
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
              <EmptyWork
                icon={CalendarDays}
                title={team ? 'No other events today' : 'No events today'}
              />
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
          <Panel heading="Open tasks by team member" to="tasks">
            <Suspense fallback={<Loading rows={3} />}>
              <Workload />
            </Suspense>
          </Panel>
        </div>
      ) : (
        <PersonalDesk
          submission={own && <SignDay row={own} />}
          day={day}
          todayEntries={entries}
          todayLoading={todayWork.isPending}
          todayEvents={
            day === today
              ? agenda.length
              : data.schedules.filter((r) => onDay(r, today)).length +
                data.availability.filter((r) => r.status === 'Onsite' && onDay(r, today)).length
          }
          tasks={active}
          projects={projects.filter((p) => pending(p) || renewals.includes(p))}
          entries={dayEntries}
          followUps={followUps}
          agenda={agenda}
          standby={standby}
          select={select}
          loading={dayWork.isPending}
          following={follow.isPending}
        />
      )}
      {!team && todayWork.error && <Retry error={todayWork.error} retry={todayWork.refetch} />}
      {!team && day !== today && dayWork.error && (
        <Retry error={dayWork.error} retry={dayWork.refetch} />
      )}
      {selected && (
        <Suspense fallback={<Loading />}>
          <Detail r={selected} close={() => select('')} />
        </Suspense>
      )}
    </div>
  )
}
