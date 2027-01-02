import { countText, WorkspaceCounts } from './Count'
import { type ReactNode } from 'react'
import { usePageURL } from './navigation'
import { plain } from './Notes'
import { Button, Drawer, Pagination } from 'antd'
import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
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
import { currentStatus, dayjs, includes, live, pending, useOps } from './store'
import { Due, Person, Priority, Status, TaskStatus } from './Collection'
import { useDaily, duration, enrich, chronological, monday, dateKey, type Entry } from './daily'
import { summarize, minutes } from '@ops/shared'
import { DrawerLoader, drawerSize, EmptyWork, Loading, Retry } from './Feedback'
import { AgendaItem } from './AgendaItem'
import { useDay, SignDay } from './DayReports'
import './workOrbit.css'
import './personal.css'
import { ActivityDetail } from './ActivityDetail'
import Workload from './Workload'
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
  function shiftWeek(offset: number) {
    const date = dayjs(day).add(offset, 'week').format(dateKey)
    update({ date: date === today ? '' : date })
  }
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
      <section className="workOrbit flightDeck">
        <img src="/orbi-pilot.svg" alt="" />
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
        <WorkspaceCounts />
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
          <span className="muted">{dayjs(day).format('ddd, D MMM YYYY')}</span>
          <div className="spacer" />
          {day !== today && (
            <button className="plain link" onClick={() => update({ date: '' })}>
              Today
            </button>
          )}
          <Button
            type="text"
            aria-label="Previous week"
            icon={<ChevronLeft />}
            onClick={() => shiftWeek(-1)}
          />
          <Link to={'/schedules?date=' + day} aria-label="Open calendar" title="Open calendar">
            <CalendarDays />
          </Link>
          <Button
            type="text"
            aria-label="Next week"
            icon={<ChevronRight />}
            onClick={() => shiftWeek(1)}
          />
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
            <Loading compact />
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
          <Loading compact />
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
function Deadlines({ renewals }: { renewals: Row[] }) {
  const { data, today, open, fmt, project } = useOps()
  const url = usePageURL('deadlines.')
  const groups: Record<string, Row[]> = {
    'Expiring soon': renewals.filter((r) => r.contractEnd! >= today),
    Expired: renewals.filter((r) => r.contractEnd! < today).reverse(),
    Milestones: data.milestones.filter(pending).sort((a, b) => a.end.localeCompare(b.end)),
  }
  const tabs = Object.keys(groups)
  const [tab, choose] = url.field('group', tabs.find((key) => groups[key].length) || tabs[0], tabs)
  const rows = groups[tab]
  const milestone = tab === 'Milestones'
  const size = 5
  const page = Math.min(url.page, Math.ceil(rows.length / size) || 1)
  return (
    <Panel heading="Project deadlines" to="projects">
      <div className="deadlineTabs">
        {tabs.map((key) => (
          <button key={key} aria-pressed={tab === key} onClick={() => choose(key)}>
            {key} <b>{countText(groups[key].length)}</b>
          </button>
        ))}
      </div>
      {rows.slice((page - 1) * size, page * size).map((r) => {
        const due = (milestone ? r.end : r.contractEnd)!
        return (
          <button
            className="deadlineEntry"
            key={r.id}
            onClick={() => open(milestone ? 'milestones' : 'projects', r.id)}
          >
            <time dateTime={due} className={due < today ? 'late' : ''}>
              {dayjs(due).format('DD')}
              <small>{dayjs(due).format('MMM')}</small>
            </time>
            <span>
              <strong>{milestone ? r.title : r.name}</strong>
              <small>
                {[milestone ? project(r.project) : r.client || r.code, fmt(due)]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
            <ArrowRight />
          </button>
        )
      })}
      {!rows.length && (
        <p className="muted">
          {milestone
            ? 'No open milestones'
            : tab === 'Expired'
              ? 'No expired contracts'
              : 'No contracts expiring soon'}
        </p>
      )}
      <Pagination
        size="small"
        hideOnSinglePage
        showSizeChanger={false}
        current={page}
        pageSize={size}
        total={rows.length}
        onChange={url.go}
      />
    </Panel>
  )
}
export function Dashboard({ team = false }: { team?: boolean }) {
  const { data, me, today, now, fmt, open, settings } = useOps()
  const { field, date } = usePageURL()
  const day = team ? today : date('date', today)
  const [current, select] = field('activity')
  const [review, setReview] = field('review', '', ['', 'Activities', 'Work time', 'Follow-ups'])
  const reports = useDay(today)
  const own = reports.data?.find((r) => r.member === me.id)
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
        <div className="workOrbit deskBanner">
          <div className="orbitTitle">
            <img src="/orbi-lookout.svg" alt="" />
            <div>
              <h1>Team Overview</h1>
              <span>
                {dayjs(today).format('dddd')}, {fmt(today)} · {countText(standby.length)} on standby ·{' '}
                {countText(late.length)} overdue tasks
              </span>
            </div>
          </div>
          <Link className="teamReview" to="/submissions">
            <ClipboardCheck />
            Daily submissions
          </Link>
        </div>
      )}
      {team && (
        <>
          <div className="crewStats">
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
          </div>
          <Drawer
            open={!!review && !current}
            title={review}
            onClose={() => setReview('')}
            size={drawerSize.preview}
          >
            {(review === 'Follow-ups' ? follow : todayWork).isPending ? (
              <DrawerLoader />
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
          <Workload
            tasks={active}
            reports={reports.data}
            loading={reports.isPending}
            visits={visits}
            onsite={onsite}
          />
        </>
      )}
      {reports.error && <Retry error={reports.error} retry={reports.refetch} />}
      {follow.error && <Retry error={follow.error} retry={follow.refetch} />}
      {team ? (
        <div className="dashGrid">
          <div className="teamColumn">
            <Panel heading="Team activities today" to={log.slice(1)}>
              {todayWork.error ? (
                <Retry error={todayWork.error} retry={todayWork.refetch} />
              ) : todayWork.isPending ? (
                <Loading compact />
              ) : entries.length ? (
                entries.map((r) => (
                  <button className="listitem workEntry" key={r.id} onClick={() => select(r.id)}>
                    <time>{r.startTime || '—'}</time>
                    <div className="grow">
                      <strong>{r.title}</strong>
                      <small>
                        {r.reporter} · {r.projectName}
                      </small>
                    </div>
                    <Status value={r.status} />
                    <span>{r.endTime ? duration(minutes(r)) : '—'}</span>
                  </button>
                ))
              ) : (
                <EmptyWork icon={NotebookPen} title="No activities logged today" />
              )}
            </Panel>

            <Deadlines renewals={renewals} />
          </div>
          <div className="teamColumn">
            <Panel heading="Today’s schedule" to="schedules" extra={<small>{settings.timezone}</small>}>
              {agenda.map((row) => (
                <AgendaItem key={row.id} row={row} />
              ))}
              {!agenda.length && !standby.length && (
                <EmptyWork icon={CalendarDays} title="No other events today" />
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
              <Link className="onsiteSummary" to="/duty">
                <MapPin /> Onsite duty
                <small>{onsite.length + visits.length || 'No assignments today'}</small>
                <ArrowUpRight />
              </Link>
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
          </div>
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
      {selected && <ActivityDetail r={selected} close={() => select('')} />}
    </div>
  )
}
