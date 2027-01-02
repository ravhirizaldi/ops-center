import { Button, Empty, Input } from 'antd'
import {
  CalendarDays,
  CalendarPlus,
  ChevronRight,
  CircleCheck,
  FolderKanban,
  Plus,
  Search,
  UserRound,
} from 'lucide-react'
import { PreviewLink as Link } from './PreviewLink'
import { people, type Kind, type Row } from '@ops/shared'
import {
  Collection,
  CompanyLogo,
  Due,
  MemberAvatar,
  Priority,
  ProjectCard,
  Status,
  TaskStatus,
} from './Collection'
import { AgendaItem } from './AgendaItem'
import { EmptyWork } from './Feedback'
import { currentStatus, dayjs, live, pending, titleOf, useOps } from './store'
import { dateKey } from './daily'
import { milestonePath, usePageURL } from './navigation'
import { PhoneAdd, PhoneWeek } from './PhoneWeek'
import { HomeTabs } from './PhoneNav'
import { Select } from './Pickers'

function Task({ row, showAssignee }: { row: Row; showAssignee?: boolean }) {
  const { project, name } = useOps()
  return (
    <article className="phoneItem workCard">
      <header>
        <span>
          {showAssignee ? <UserRound aria-hidden /> : <FolderKanban aria-hidden />}
          {showAssignee ? name(row.assignee) : project(row.project)}
        </span>
        <TaskStatus row={row} />
      </header>
      <Link to={'/tasks/' + row.id}>
        <strong>{row.title}</strong>
      </Link>
      <footer>
        <Due row={row} labeled />
        <Priority row={row} />
      </footer>
    </article>
  )
}

export function PhoneRecords({
  kind,
  rows,
  projectTasks,
}: {
  kind: Kind
  rows: Row[]
  projectTasks?: boolean
}) {
  const { data, fmt, now, settings, project } = useOps()
  if (!rows.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
  const list =
    kind === 'schedules' || kind === 'milestones'
      ? [...rows].sort((a, b) => (a.start ?? a.end!).localeCompare(b.start ?? b.end!))
      : rows
  return (
    <div className="phoneList">
      {list.map((row) => {
        if (kind === 'tasks') return <Task key={row.id} row={row} showAssignee={projectTasks} />
        if (kind === 'projects') return <ProjectCard key={row.id} row={row} />
        if (kind === 'schedules') return <AgendaItem key={row.id} row={row} dated />
        const user = kind === 'users'
        const status = row.archived
          ? user
            ? 'Deleted user'
            : 'Archived'
          : user
            ? row.active
              ? currentStatus(data, row.id, now, settings)
              : 'Inactive'
            : row.status
        return (
          <Link
            className="phoneItem"
            key={row.id}
            to={kind === 'milestones' ? milestonePath(row.project, row.id) : `/${kind}/${row.id}`}
          >
            {user && <MemberAvatar user={row} size={38} />}
            {row.logo && <CompanyLogo logo={row.logo} size={38} />}
            <div>
              <strong>{titleOf(row)}</strong>
              {kind === 'milestones' ? (
                <span>
                  {fmt(row.end)} · {project(row.project)}
                </span>
              ) : (
                <span>
                  {[row.position, row.username && '@' + row.username, row.contactPerson, row.email]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
              {status && <Status value={status} />}
            </div>
            <ChevronRight />
          </Link>
        )
      })}
    </div>
  )
}

export default function PhoneWork({
  view,
  home = false,
}: {
  view: 'tasks' | 'events' | 'schedule'
  home?: boolean
}) {
  const { data, today, now, me, edit, settings, fmt, project, name } = useOps()
  const url = usePageURL(home ? 'events.' : '')
  const date = url.date('date', today)
  const schedule = view === 'schedule',
    tasks = view === 'tasks'
  const choices = tasks ? ['Open', 'Today', 'Overdue', 'Done'] : ['Upcoming', 'Past', 'All']
  const [filter, choose] = url.field('filter', choices[0], choices)
  const [q, search] = url.field('q')
  const [scope, setScope] = url.field('scope', tasks ? 'Team' : 'Mine', ['Mine', 'Team'])
  // Preserve filters in links from desktop, projects and On duty.
  const fullView = schedule
    ? ['calendar', 'layer', 'person', 'project', 'activity', 'agenda', 'q']
    : ['person', 'project', 'priority', 'status', 'archived']
  if (fullView.some((key) => url.params.has(key)))
    return <Collection kind={tasks ? 'tasks' : 'schedules'} />

  const inScope = (r: Row) => scope === 'Team' || people(r).includes(me.id)
  const term = q.trim().toLowerCase()
  const matches = (...fields: unknown[]) => fields.join(' ').toLowerCase().includes(term)
  const time = (day: string, hour: string) => dayjs.tz(`${day} ${hour}`, settings.timezone).toISOString()
  const from = time(date, '00:00'),
    to = time(dayjs(date).add(1, 'day').format(dateKey), '00:00')
  const onDay = (r: { start: string; end: string }) => r.start < to && r.end > from
  const taskRows =
    view === 'events'
      ? []
      : data.tasks
          .filter((r) => {
            if (!inScope(r) || !live(r)) return false
            if (schedule) return r.end === date && pending(r)
            if (
              term &&
              !matches(r.title, project(r.project), r.priority, r.status, ...people(r).map(name))
            )
              return false
            if (filter === 'Done') return r.status === 'Done'
            if (filter === 'Today' && r.end !== today) return false
            if (filter === 'Overdue' && r.end >= today) return false
            return pending(r)
          })
          .sort((a, b) => a.end.localeCompare(b.end) * (filter === 'Done' ? -1 : 1))
  const events = tasks
    ? []
    : data.schedules
        .filter((r) => {
          if (r.archived || !inScope(r)) return false
          if (schedule) return live(r) && onDay(r)
          if (filter === 'Upcoming' && (r.end <= now || !pending(r))) return false
          if (filter === 'Past' && r.end > now) return false
          return (
            !term || matches(r.title, r.location, r.type, project(r.project), ...people(r).map(name))
          )
        })
        .sort((a, b) => a.start.localeCompare(b.start) * (filter === 'Upcoming' || schedule ? 1 : -1))
  const duty = schedule
    ? [
        ...data.availability
          .filter((r) => live(r) && inScope(r) && onDay(r))
          .map((r) => ({ row: r, title: r.status, kind: 'availability' })),
        ...data.standby
          .filter((r) => live(r) && inScope(r) && onDay(r))
          .map((r) => ({ row: r, title: 'On call · ' + r.category, kind: 'standby' })),
      ]
    : []
  const title = tasks ? 'Tasks' : schedule ? 'Schedule' : 'Events'
  return (
    <section key={view} className="page phoneWork">
      <div className={tasks || schedule ? 'toolbar phoneOrbit' : 'toolbar'}>
        {(tasks || schedule) && <img src={tasks ? '/orbi-logbook.svg' : '/orbi-clock.svg'} alt="" />}
        <h1>{home ? 'Home' : title}</h1>
        {schedule && (
          <Link className="phoneEventsLink" to="/daily?home=events">
            Events
          </Link>
        )}
        {view === 'events' && !home && (
          <Link className="phoneEventsLink" to="/schedules">
            Schedule
          </Link>
        )}
        {schedule && (
          <Link
            className="phoneMonth"
            aria-label="Month calendar"
            to={`/schedules?calendar=dayGridMonth&date=${date}`}
          >
            <CalendarDays />
          </Link>
        )}
        {tasks ? (
          <Button type="primary" icon={<Plus />} onClick={() => edit('tasks')}>
            New task
          </Button>
        ) : (
          <PhoneAdd date={schedule ? date : undefined} />
        )}
      </div>
      {home && <HomeTabs events />}
      {schedule ? (
        <PhoneWeek date={date} pick={(date) => url.update({ date })} />
      ) : (
        <Input
          type="search"
          prefix={<Search />}
          allowClear
          value={q}
          aria-label={'Search ' + title}
          placeholder={'Search ' + title.toLowerCase()}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <div className="phoneScope">
        {schedule ? (
          <h2>{date === today ? 'Today' : dayjs(date).format('dddd')}</h2>
        ) : (
          <div>
            {choices.map((k) => (
              <button key={k} aria-pressed={k === filter} onClick={() => choose(k)}>
                {k}
              </button>
            ))}
          </div>
        )}
        <Select
          aria-label="Show records for"
          value={scope}
          onChange={setScope}
          options={[{ value: 'Mine' }, { value: 'Team' }]}
        />
      </div>
      <div className="phoneList">
        {events.map((r) => (
          <AgendaItem key={r.id} row={r} dated />
        ))}
        {duty.map(({ row, title, kind }) => (
          <Link key={row.id} className="phoneItem" to={`/${kind}/${row.id}`}>
            <div>
              <small>{people(row).map(name).join(' · ')}</small>
              <strong>{title}</strong>
              <span>
                {fmt(row.start)} – {fmt(row.end)}
              </span>
            </div>
            <ChevronRight />
          </Link>
        ))}
        {schedule && !!taskRows.length && <h2>Tasks due</h2>}
        {taskRows.map((r) => (
          <Task key={r.id} row={r} />
        ))}
        {!events.length && !taskRows.length && !duty.length && (
          <div className="surface">
            <EmptyWork
              icon={tasks ? CircleCheck : CalendarPlus}
              title={
                q
                  ? 'No matches'
                  : schedule
                    ? 'Nothing scheduled for this day'
                    : filter === 'Today'
                      ? 'No tasks due today'
                      : filter === 'Done'
                        ? 'No completed tasks'
                        : `No ${filter === 'All' ? '' : filter.toLowerCase() + ' '}${title.toLowerCase()}`
              }
            >
              {!q && view === 'events' && (
                <span>
                  {filter === 'Past'
                    ? 'Previous meetings and visits will appear here.'
                    : 'Tap Add to schedule a meeting or an onsite visit.'}
                </span>
              )}
              {q && (
                <button className="plain link" onClick={() => search('')}>
                  Clear search
                </button>
              )}
            </EmptyWork>
          </div>
        )}
      </div>
    </section>
  )
}
