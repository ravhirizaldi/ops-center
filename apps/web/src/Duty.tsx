import { countText } from './Count'
import { viewOption } from './viewIcons'
import { PhoneWeek } from './PhoneWeek'
import { Button, DatePicker, Input, Pagination, Segmented, Tag, Tabs } from 'antd'
import { Dropdown } from './Pickers'
import {
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  FolderKanban,
  MapPin,
  Plus,
  Search,
  CornerDownRight,
} from 'lucide-react'
import { useNavigate } from 'react-router'
import { overlappingEvents, people, type Row } from '@ops/shared'
import { dayjs, live, useOps } from './store'
import { dateKey } from './daily'
import { Actions, Person, Status } from './Collection'
import { EmptyWork } from './Feedback'
import { usePageURL } from './navigation'
import { plain } from './Notes'
import './workOrbit.css'

export default function Duty() {
  const navigate = useNavigate()
  const { today, settings, me, data, edit, open, name, project, fmt, mobile } = useOps()
  const url = usePageURL(),
    date = url.date('date', today)
  const [text, find] = url.field('q')
  const roster = usePageURL('roster.')
  const [locationTab, setLocationTab] = roster.field('tab', 'office', ['office', 'away'])
  const visibleCount = 5
  const [scope, setScope] = url.field('scope', 'Team', ['Team', 'Mine'])
  const day = dayjs(date)
  const tomorrow = dayjs(today).add(1, 'day').format(dateKey)
  const pick = (date: string) => url.update({ date, 'roster.page': '' })
  const local = (time: string) => dayjs.tz(`${date} ${time}`, settings.timezone).toISOString()
  const from = local('00:00'),
    to = dayjs.tz(day.add(1, 'day').format(dateKey), settings.timezone).toISOString()
  const hours = { start: local(settings.hours.start), end: local(settings.hours.end) }
  const onDay = (r: Row) => live(r) && r.start! < to && r.end! > from
  const assignments = data.availability.filter(onDay)
  const overlaps = overlappingEvents(data.schedules.filter(onDay), scope === 'Mine' ? me.id : undefined)
  const visits = [
    ...assignments
      .filter((a) => a.status === 'Onsite')
      .map((row) => ({ kind: 'availability' as const, row })),
    ...data.schedules
      .filter((e) => e.type === 'Onsite Visit' && onDay(e))
      .map((row) => ({ kind: 'schedules' as const, row })),
  ].sort((a, b) => a.row.start.localeCompare(b.row.start))
  const onsite = new Set(visits.flatMap((v) => people(v.row)))
  const away = assignments.filter((a) => a.status !== 'Office' && a.status !== 'Onsite')
  const workday = settings.workingDays.includes(day.day())
  const office = data.users.filter(
    (u) =>
      u.active &&
      !onsite.has(u.id) &&
      !away.some((a) => a.member === u.id) &&
      (workday || assignments.some((a) => a.member === u.id && a.status === 'Office')),
  )
  const other = assignments.filter((a) => a.status !== 'Onsite')
  const total = locationTab === 'office' ? office.length : away.length
  const page = Math.min(roster.page, Math.ceil(total / visibleCount) || 1)
  const offset = (page - 1) * visibleCount
  const coverage = data.standby.filter(onDay)
  const term = text.trim().toLowerCase()
  const client = (r: Row) => r.client || data.projects.find((p) => p.id === r.project)?.client
  const rows = visits.filter(
    ({ row: r }) =>
      (scope === 'Team' || people(r).includes(me.id)) &&
      [
        r.location,
        r.project && project(r.project),
        client(r),
        'title' in r && r.title,
        ...people(r).map(name),
      ]
        .join(' ')
        .toLowerCase()
        .includes(term),
  )
  const time = (r: Row) =>
    r.allDay
      ? 'All day'
      : `${r.start! < from ? '00:00' : fmt(r.start, 'time')} – ${r.end! >= to ? '24:00' : fmt(r.end, 'time')}`
  const plan = (member?: string) =>
    edit('schedules', undefined, {
      ...hours,
      type: 'Onsite Visit',
      allDay: true,
      participants: member ? [member] : scope === 'Mine' ? [me.id] : [],
    })
  function nextVisit(row: Row) {
    const team = people(row).filter((id) => data.users.some((u) => u.active && u.id === id))
    if (!team.length) return null
    const start = !row.allDay && row.end! < to ? row.end! : hours.start
    const end = dayjs(start).add(1, 'hour').toISOString()
    const next = (participants: string[]) =>
      edit('schedules', undefined, {
        type: 'Onsite Visit',
        participants,
        allDay: false,
        ...(end < to ? { start, end } : hours),
      })
    const button = (
      <Button
        size="small"
        type="link"
        icon={<CornerDownRight />}
        onClick={team.length === 1 ? () => next(team) : undefined}
      >
        Next visit
      </Button>
    )
    return team.length === 1 ? (
      button
    ) : (
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            { key: 'all', label: 'Same team' },
            ...team.map((id) => ({ key: id, label: name(id) })),
          ],
          onClick: ({ key }) => next(key === 'all' ? team : [key]),
        }}
      >
        {button}
      </Dropdown>
    )
  }
  return (
    <section className="page duty">
      <div className={mobile ? 'toolbar' : 'workOrbit deskBanner'}>
        {mobile ? (
          <h1>On duty</h1>
        ) : (
          <div className="orbitTitle">
            <img src="/orbi-pilot.svg" alt="" />
            <div>
              <h1>Onsite duty</h1>
              <span>
                {countText(onsite.size)} onsite · {countText(office.length)} in office ·{' '}
                {countText(new Set(away.map((a) => a.member)).size)} away
              </span>
            </div>
          </div>
        )}
        <div className="spacer" />
        <Button
          icon={<CalendarDays />}
          aria-label="Calendar"
          onClick={() =>
            navigate(
              `/schedules?layer=Visits&date=${date}&calendar=dayGridMonth${scope === 'Mine' ? '&person=' + me.id : ''}`,
            )
          }
        >
          {!mobile && 'Calendar'}
        </Button>
        <Button type="primary" icon={<Plus />} onClick={() => plan()}>
          Plan visit
        </Button>
      </div>
      {mobile && <PhoneWeek date={date} pick={pick} />}
      <div className="toolbar dutyDate">
        {!mobile && (
          <>
            <div className="dayPicker">
              <Button
                aria-label="Previous day"
                icon={<ChevronLeft />}
                onClick={() => pick(day.subtract(1, 'day').format(dateKey))}
              />
              <DatePicker
                aria-label="Duty date"
                allowClear={false}
                format={settings.dateFormat}
                value={day}
                onChange={(d) => d && pick(d.format(dateKey))}
              />
              <Button
                aria-label="Next day"
                icon={<ChevronRight />}
                onClick={() => pick(day.add(1, 'day').format(dateKey))}
              />
            </div>
            <Button type={date === today ? 'primary' : 'default'} onClick={() => pick(today)}>
              Today
            </Button>
            <Button type={date === tomorrow ? 'primary' : 'default'} onClick={() => pick(tomorrow)}>
              Tomorrow
            </Button>
            <div className="spacer" />
          </>
        )}
        <Input
          prefix={<Search />}
          value={text}
          allowClear
          placeholder="Search visits"
          aria-label="Search visits by engineer, destination, client or project"
          onChange={(e) => find(e.target.value)}
        />
        <Segmented value={scope} options={['Team', 'Mine'].map(viewOption)} onChange={setScope} />
      </div>
      <div className="scroll dutyLayout">
        <section className="surface">
          <div className="line">
            <h2>
              {day.format('dddd')} · {countText(rows.length)} {rows.length === 1 ? 'visit' : 'visits'}
            </h2>
          </div>
          {!rows.length && (
            <EmptyWork
              icon={MapPin}
              title={term || scope === 'Mine' ? 'No matching visits' : 'No onsite visits planned'}
            >
              <span>
                {term || scope === 'Mine'
                  ? 'Try another date or filter.'
                  : 'Only add engineers who are visiting a site.'}
              </span>
            </EmptyWork>
          )}
          {rows.map(({ row: r, kind }) => {
            const customer = client(r)
            const purpose = 'title' in r ? r.title : undefined
            const heading = purpose || r.location || customer || 'Onsite visit'
            return (
              <article key={r.id} className="visit">
                <time>
                  {mobile && <Clock aria-hidden />}
                  {time(r)}
                  {overlaps.has(r.id) && <Tag color="orange">Overlap</Tag>}
                </time>
                <div>
                  <button className="record" onClick={() => open(kind, r.id)}>
                    {heading}
                  </button>
                  <dl className="visitFacts">
                    {r.location && r.location !== heading && (
                      <>
                        <dt>
                          <MapPin aria-hidden />
                          Destination
                        </dt>
                        <dd>{r.location}</dd>
                      </>
                    )}
                    {customer && customer !== heading && customer !== r.location && (
                      <>
                        <dt>
                          <Building2 aria-hidden />
                          Client
                        </dt>
                        <dd>{customer}</dd>
                      </>
                    )}
                    {r.project && (
                      <>
                        <dt>
                          <FolderKanban aria-hidden />
                          Project
                        </dt>
                        <dd>{project(r.project)}</dd>
                      </>
                    )}
                  </dl>
                  <div className="tags">
                    {people(r).map((id) => (
                      <Person key={id} id={id} />
                    ))}
                  </div>
                  {'notes' in r && r.notes && <div className="docExcerpt muted">{plain(r.notes)}</div>}
                </div>
                <div className="visitActions">
                  <Actions kind={kind} row={r} compact={mobile} />
                  {nextVisit(r)}
                </div>
              </article>
            )
          })}
        </section>
        <aside className="surface dutyRoster">
          <Tabs
            activeKey={locationTab}
            onChange={setLocationTab}
            tabBarGutter={4}
            items={[
              {
                key: 'office',
                label: (
                  <span>
                    <Building2 /> Office <b>{countText(office.length)}</b>
                  </span>
                ),
                children: (
                  <>
                    {office.slice(offset, offset + visibleCount).map((u) => (
                      <div className="line dutyEngineer" key={u.id}>
                        <Person id={u.id} />
                        <Button
                          size="small"
                          type="text"
                          aria-label={'Plan visit for ' + u.name}
                          icon={<Plus />}
                          onClick={() => plan(u.id)}
                        />
                      </div>
                    ))}
                    {!workday ? (
                      <p className="muted">Non-working day</p>
                    ) : (
                      !office.length && <p className="muted">No members in the office</p>
                    )}
                  </>
                ),
              },
              {
                key: 'away',
                label: (
                  <span title="Other locations & leave">
                    <MapPin /> Away <b>{countText(away.length)}</b>
                  </span>
                ),
                children: (
                  <>
                    {away.slice(offset, offset + visibleCount).map((a) => (
                      <div key={a.id} className="line dutyEngineer">
                        <Person id={a.member} />
                        <button
                          className="plain dutyAway"
                          aria-label={`${name(a.member)} · ${a.status} · ${time(a)}`}
                          onClick={() => open('availability', a.id)}
                        >
                          <Status value={a.status} />
                          <small>{time(a)}</small>
                        </button>
                      </div>
                    ))}
                    {!away.length && <p className="muted">No other locations or leave</p>}
                  </>
                ),
              },
            ]}
          />
          <Pagination
            simple
            hideOnSinglePage
            size="small"
            current={page}
            total={total}
            pageSize={visibleCount}
            onChange={roster.go}
          />
          <details
            open={url.params.has('more')}
            onToggle={(e) => {
              if (e.currentTarget.open !== url.params.has('more'))
                url.update({ more: e.currentTarget.open ? 1 : '' }, true)
            }}
          >
            <summary>Other assignments</summary>
            {other
              .filter((a) => a.status === 'Office')
              .map((a) => (
                <button key={a.id} className="listitem" onClick={() => open('availability', a.id)}>
                  {name(a.member)} · Office <small>{time(a)}</small>
                </button>
              ))}
            <Button
              type="link"
              onClick={() => edit('availability', undefined, { ...hours, status: 'Leave' })}
            >
              Set location or leave
            </Button>
            {coverage.map((s) => (
              <button key={s.id} className="listitem" onClick={() => open('standby', s.id)}>
                {name(s.member)} · On call{' '}
                <small>
                  {s.category} · {time(s)}
                </small>
              </button>
            ))}
            <Button type="link" onClick={() => edit('standby', undefined, hours)}>
              Plan on-call coverage
            </Button>
          </details>
        </aside>
      </div>
    </section>
  )
}
