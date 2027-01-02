import { Drawer, Input, Pagination, Progress, Segmented } from 'antd'
import { ChevronRight, MapPin, Search } from 'lucide-react'
import { Link } from 'react-router'
import { people, type Data, type DayReport, type Row } from '@ops/shared'
import { Due, MemberAvatar, Person, Status } from './Collection'
import { countText } from './Count'
import { duration } from './daily'
import { drawerSize, Loading } from './Feedback'
import { usePageURL } from './navigation'
import { Select } from './Pickers'
import { currentStatus, includes, useOps } from './store'

const size = 8
const views = ['Team today', 'Workload']
const filters = ['All members', 'Overdue', 'Blocked', 'No open tasks']

export default function Workload({
  tasks,
  reports,
  loading,
  visits,
  onsite,
}: {
  tasks: Data['tasks']
  reports?: DayReport[]
  loading: boolean
  visits: Row[]
  onsite: Row[]
}) {
  const { data, today, now, settings, open, project, mobile } = useOps()
  const url = usePageURL('roster.')
  const [view, choose] = url.field('view', views[0], views)
  const [query, search] = url.field('q')
  const [team, selectTeam] = url.field('team')
  const [filter, selectFilter] = url.field('filter', filters[0], filters)
  const workload = view === 'Workload'
  const term = query.trim().toLowerCase()
  const byMember = new Map<string, Data['tasks']>()
  for (const task of tasks)
    for (const id of people(task)) {
      const list = byMember.get(id) ?? []
      list.push(task)
      byMember.set(id, list)
    }
  const byUser = new Map(reports?.map((r) => [r.member, r]))
  const teamNames = new Map(data.teams.map((t) => [t.id, t.name]))
  const members = data.users
    .filter((u) => (workload ? u.active && !u.archived : byUser.has(u.id)))
    .map((user) => {
      const assigned = byMember.get(user.id) ?? []
      return {
        user,
        assigned,
        overdue: assigned.filter((t) => t.end < today).length,
        blocked: assigned.filter((t) => t.status === 'Blocked').length,
      }
    })
  const selected = members.find((m) => m.user.id === url.params.get('member'))
  const matches = members.filter(
    ({ user, assigned, overdue, blocked }) =>
      (!team || user.team === team) &&
      user.name.toLowerCase().includes(term) &&
      (!workload ||
        filter === 'All members' ||
        (filter === 'Overdue' ? overdue : filter === 'Blocked' ? blocked : !assigned.length)),
  )
  if (workload)
    matches.sort(
      (a, b) =>
        b.overdue - a.overdue ||
        b.assigned.length - a.assigned.length ||
        a.user.name.localeCompare(b.user.name),
    )
  const page = Math.min(url.page, Math.ceil(matches.length / size) || 1)
  const max = matches.reduce((n, m) => Math.max(n, m.assigned.length), 1)
  const due = reports?.filter((r) => !['Day off', 'On leave'].includes(r.status)) ?? []
  const submitted = due.filter((r) => r.submittedAt).length
  const inspect = (id: string) => url.update({ member: id, taskPage: '' })
  const taskPage = Math.min(
    url.number('taskPage'),
    Math.ceil((selected?.assigned.length ?? 0) / size) || 1,
  )
  return (
    <section className="surface teamRoster">
      <div className="rosterHeading">
        <Segmented aria-label="Team view" options={views} value={view} onChange={choose} />
        {workload ? (
          <small>Most overdue first</small>
        ) : (
          reports && (
            <Link to="/submissions">
              {due.length ? `${submitted} of ${due.length} submitted` : 'No reports due'}
              {!!due.length && (
                <Progress percent={(100 * submitted) / due.length} showInfo={false} size="small" />
              )}
            </Link>
          )
        )}
      </div>
      <div className="rosterFilters">
        <Input
          allowClear
          prefix={<Search />}
          aria-label="Search members"
          placeholder="Search members"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <Select
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          aria-label="Team"
          placeholder="All teams"
          value={team || undefined}
          onChange={selectTeam}
          options={data.teams.filter((t) => !t.archived).map((t) => ({ label: t.name, value: t.id }))}
        />
        {workload && (
          <Select
            aria-label="Task load"
            value={filter}
            onChange={selectFilter}
            options={filters.map((value) => ({ value, label: value }))}
          />
        )}
      </div>
      {!workload && loading ? (
        <Loading compact />
      ) : !matches.length ? (
        <p className="rosterEmpty">No matching members</p>
      ) : (
        <>
          <div className={workload ? 'rosterLine rosterLabels loadLine' : 'rosterLine rosterLabels'}>
            <span>Team member</span>
            {workload ? (
              <>
                <span>Open tasks</span>
                <span>Overdue</span>
                <span>Blocked</span>
                <span />
              </>
            ) : (
              <>
                <span>Location now</span>
                <span>Activities</span>
                <span>Work time</span>
                <span>Open tasks</span>
                <span>Daily report</span>
              </>
            )}
          </div>
          {matches.slice((page - 1) * size, page * size).map(({ user, assigned, overdue, blocked }) => {
            const id = user.id
            if (workload)
              return (
                <button key={id} className="rosterLine loadLine" onClick={() => inspect(id)}>
                  <span className="loadName">
                    <MemberAvatar user={user} size={28} />
                    <span>
                      {user.name}
                      <small className="muted">{user.team && teamNames.get(user.team)}</small>
                    </span>
                  </span>
                  <span className="loadVolume">
                    <b>
                      {assigned.length}
                      <span className="rosterMobile"> open</span>
                    </b>
                    <span aria-hidden>
                      <i style={{ width: `${(100 * assigned.length) / max}%` }} />
                    </span>
                  </span>
                  <span className={overdue ? 'late' : 'muted'}>
                    {overdue}
                    <span className="rosterMobile"> overdue</span>
                  </span>
                  <span className={blocked ? 'loadBlocked' : 'muted'}>
                    {blocked}
                    <span className="rosterMobile"> blocked</span>
                  </span>
                  <ChevronRight />
                </button>
              )
            const r = byUser.get(id)!
            const location = currentStatus(data, id, now, settings)
            const visit =
              visits.find((v) => includes(v, now) && people(v).includes(id)) ??
              onsite.find((v) => includes(v, now) && v.member === id)
            return (
              <div className="rosterLine" key={id}>
                <Person id={id} />
                <span className="rosterLocation">
                  {location === 'Onsite' && visit?.location ? (
                    <Link to="/duty">
                      <MapPin /> {visit.location}
                    </Link>
                  ) : (
                    location
                  )}
                </span>
                <Link to={'/team-activities?member=' + id}>
                  {countText(r.count)}
                  <span className="rosterMobile"> activities</span>
                </Link>
                <span>{duration(r.duration)}</span>
                <button className="plain link" onClick={() => inspect(id)}>
                  {countText(assigned.length)}
                  <span className="rosterMobile"> open</span>
                  {!!overdue && <span className="late"> · {overdue} overdue</span>}
                </button>
                <Link to={'/submissions?review=' + id}>
                  <Status value={r.status} />
                </Link>
              </div>
            )
          })}
          <footer className="rosterPages">
            <small>
              {(page - 1) * size + 1}–{Math.min(page * size, matches.length)} of {matches.length}
            </small>
            <Pagination
              size="small"
              simple={mobile}
              hideOnSinglePage
              showLessItems
              showSizeChanger={false}
              current={page}
              pageSize={size}
              total={matches.length}
              onChange={url.go}
            />
          </footer>
        </>
      )}
      {selected && (
        <Drawer
          open
          title={selected.user.name}
          size={drawerSize.preview}
          onClose={() => url.update({ member: '', taskPage: '' }, true)}
          footer={
            <Link to={'/tasks?person=' + selected.user.id}>
              View all tasks <ChevronRight />
            </Link>
          }
        >
          <h3>
            {selected.assigned.length} open · {selected.overdue} overdue · {selected.blocked} blocked
          </h3>
          {selected.assigned.slice((taskPage - 1) * size, taskPage * size).map((task) => (
            <button key={task.id} className="listitem" onClick={() => open('tasks', task.id)}>
              <span className="grow">
                <strong>{task.title}</strong>
                <small>
                  {project(task.project)} · <Due row={task} />
                </small>
              </span>
              <Status value={task.status} />
            </button>
          ))}
          <Pagination
            size="small"
            simple={mobile}
            hideOnSinglePage
            showSizeChanger={false}
            current={taskPage}
            pageSize={size}
            total={selected.assigned.length}
            onChange={(taskPage) => url.update({ taskPage })}
          />
        </Drawer>
      )}
    </section>
  )
}
