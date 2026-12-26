import { lazy, Suspense } from 'react'
import { viewIcon } from './viewIcons'
import { Button, DatePicker, Grid, Input, Modal, Segmented, Spin } from 'antd'
import { Dropdown, Popover, Select } from './Pickers'
import {
  CalendarDays,
  ChevronDown,
  Layers,
  Users,
  ChevronLeft,
  ChevronRight,
  Flag,
  FolderKanban,
  Headset,
  MapPin,
  NotebookPen,
  Plus,
  Search,
  SlidersHorizontal,
  SquareCheckBig,
  Table2,
  UserRoundMinus,
} from 'lucide-react'
import FullCalendar from '@fullcalendar/react'
import type { EventInput } from '@fullcalendar/core'
import dayGrid from '@fullcalendar/daygrid'
import timeGrid from '@fullcalendar/timegrid'
import list from '@fullcalendar/list'
import interaction from '@fullcalendar/interaction'
import { overlappingEvents, people, type Kind, type Row } from '@ops/shared'
import { Loading, Retry } from './Feedback'
import { dayjs, live, projectGroups, useOps } from './store'
import { usePageURL } from './navigation'
import { dateKey, enrich, monday, useDaily } from './daily'
import './calendar.css'

const Detail = lazy(() => import('./Activities').then((m) => ({ default: m.Detail })))
const layers = {
  Visits: MapPin,
  Events: CalendarDays,
  Tasks: SquareCheckBig,
  Projects: FolderKanban,
  Milestones: Flag,
  Activities: NotebookPen,
  'Time away': UserRoundMinus,
  'On call': Headset,
}
type Layer = keyof typeof layers
const modes = { dayGridMonth: 'Month', timeGridWeek: 'Week', timeGridDay: 'Day', listWeek: 'Agenda' }
type Props = { projectId?: string; tasks?: Row[] }
export default function Planning({ projectId, tasks }: Props) {
  const unified = !tasks
  const { settings, open, save, edit, can, today, data, name, project, logWork, me, mobile } = useOps()
  const url = usePageURL()
  const compact = Grid.useBreakpoint().md === false
  const [mode, setMode] = url.field(
    'calendar',
    compact ? 'listWeek' : 'dayGridMonth',
    Object.keys(modes),
  )
  const [layer, choose] = url.field('layer', 'All', Object.keys(layers))
  const [person, who] = url.field('person'),
    [projectFilter, relate] = url.field('project'),
    [q, search] = url.field('q')
  const [activity, select] = url.field('activity')
  const date = url.date('date', today),
    day = dayjs(date)
  const month = mode === 'dayGridMonth',
    single = mode === 'timeGridDay'
  const from = month ? monday(day.startOf('month').format(dateKey)) : single ? date : monday(date)
  const to = dayjs(from)
    .add(month ? 41 : single ? 0 : 6, 'day')
    .format(dateKey)
  const daily = useDaily({ from, to }, unified && (layer === 'All' || layer === 'Activities'))
  const entries = enrich(daily.data ?? [], data)
  const selected = entries.find((a) => a.id === activity)
  const wall = (v: string) => dayjs(v).tz(settings.timezone).format('YYYY-MM-DDTHH:mm:ss')
  const iso = (v: string) => dayjs.tz(v.slice(0, 19), settings.timezone).toISOString()
  const move = (n: number) =>
    url.update({ date: day.add(n, month ? 'month' : single ? 'day' : 'week').format(dateKey) })
  const events: (EventInput & {
    start: string
    end?: string
    extendedProps: { group: Layer; kind: Kind | 'daily'; record: string; crew: string }
  })[] = []
  const term = q.trim().toLowerCase()
  const overlaps = overlappingEvents(data.schedules, person || undefined)
  function add(
    kind: Kind | 'daily',
    r: Row,
    group: Layer,
    title: string,
    start: string,
    end?: string,
    allDay = true,
  ) {
    if (unified && (!live(r) || (layer !== 'All' && group !== layer))) return
    const pid =
      kind === 'projects'
        ? r.id
        : r.project || (r.task && data.tasks.find((t) => t.id === r.task)?.project)
    const ids = kind === 'milestones' ? people(data.projects.find((p) => p.id === pid) ?? {}) : people(r)
    const crew = ids.map(name).join(', ')
    const client = r.client || (group === 'Visits' && data.projects.find((p) => p.id === pid)?.client)
    if (
      unified &&
      ((person && !ids.includes(person)) ||
        (projectFilter && pid !== projectFilter) ||
        (term &&
          ![title, crew, r.location, client, pid && project(pid)]
            .join(' ')
            .toLowerCase()
            .includes(term)))
    )
      return
    const editable = kind === 'schedules' || (!unified && kind === 'tasks')
    const overlap = kind === 'schedules' && overlaps.has(r.id)
    const label = group === 'Visits' ? [r.location, client, title].filter(Boolean).join(' · ') : title
    events.push({
      id: kind + ':' + r.id + ':' + start + ':' + title,
      title: overlap ? `Overlap · ${label}` : label,
      start,
      end,
      allDay,
      editable: editable && can(kind, r),
      classNames: ['calItem', 'cal' + group.replace(' ', ''), ...(overlap ? ['calOverlap'] : [])],
      extendedProps: {
        kind,
        record: r.id,
        group,
        crew,
        firstNames: ids.map((i) => name(i).split(' ')[0]).join(', '),
        row: r,
        priority: group === 'Visits' ? 0 : 1,
      },
    })
  }
  if (tasks) {
    for (const r of tasks)
      add('tasks', r, 'Tasks', r.title!, r.start!, dayjs(r.end).add(1, 'day').format(dateKey))
  } else {
    for (const r of data.schedules)
      add(
        'schedules',
        r,
        r.type === 'Onsite Visit' ? 'Visits' : 'Events',
        r.title,
        wall(r.start),
        wall(r.end),
        !!r.allDay,
      )
    for (const r of data.tasks) add('tasks', r, 'Tasks', r.title, r.end)
    for (const r of data.milestones) add('milestones', r, 'Milestones', r.title, r.end)
    for (const r of data.projects) {
      if (r.deliveryModel !== 'Recurring service' || r.start !== r.contractStart)
        add('projects', r, 'Projects', 'Start · ' + r.name, r.start)
      if (r.deliveryModel !== 'Recurring service' || r.end !== r.contractEnd)
        add('projects', r, 'Projects', 'Target · ' + r.name, r.end)
      if (r.contractStart) add('projects', r, 'Projects', 'Contract starts · ' + r.name, r.contractStart)
      if (r.contractEnd) add('projects', r, 'Projects', 'Contract ends · ' + r.name, r.contractEnd)
    }
    for (const r of data.availability)
      if (r.status !== 'Office')
        add(
          'availability',
          r,
          r.status === 'Onsite' ? 'Visits' : 'Time away',
          r.status,
          wall(r.start),
          wall(r.end),
          false,
        )
    for (const r of data.standby)
      add('standby', r, 'On call', r.category, wall(r.start), wall(r.end), false)
    for (const r of entries)
      add(
        'daily',
        {
          id: r.id,
          version: r.version,
          member: r.member,
          project: r.project,
          location: r.location,
          client: r.clientName,
        },
        'Activities',
        r.title,
        r.startTime ? `${r.date}T${r.startTime}` : r.date,
        r.endTime ? `${r.date}T${r.endTime}` : undefined,
        !r.startTime,
      )
  }
  const visit = (when: string) => {
    const allDay = when.length === 10
    const start = iso(allDay ? `${when}T${settings.hours.start}` : when)
    edit('schedules', undefined, {
      start,
      end: dayjs(start).add(1, 'hour').toISOString(),
      type: 'Onsite Visit',
      allDay,
      participants: person ? [person] : [],
      project: projectFilter || undefined,
    })
  }
  const drill = (d: string) => url.update({ date: d, calendar: 'timeGridDay', agenda: '' })
  const agenda = url.date('agenda', '')
  const tomorrow = dayjs(agenda).add(1, 'day').format(dateKey)
  const dayItems = agenda
    ? events
        .filter(
          ({ start, end }) =>
            start < tomorrow && (end ? end > agenda + 'T00:00:00' : start.slice(0, 10) === agenda),
        )
        .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start))
    : []
  function viewRecord(kind: Kind | 'daily', record: string) {
    if (kind === 'daily') select(record)
    else open(kind, record)
  }
  // FullCalendar opens its native popover even when a moreLinkClick handler returns void.
  function expandDay(e: React.MouseEvent | React.KeyboardEvent) {
    if ('key' in e && e.key !== 'Enter' && e.key !== ' ') return
    const date = (e.target as Element).closest('.fc-more-link')?.closest<HTMLElement>('[data-date]')
      ?.dataset.date
    if (!date) return
    e.preventDefault()
    e.stopPropagation()
    url.update({ agenda: date })
  }
  const LayerIcon = layers[layer as Layer] ?? Layers
  const engineers = data.users
    .filter((u) => u.active)
    .map((u) => ({ value: u.id, label: u.id === me.id ? `${u.name} (me)` : u.name }))
  const filters = (
    <div className="stack calFilters">
      <Input
        aria-label="Search calendar"
        allowClear
        value={q}
        prefix={<Search />}
        onChange={(e) => search(e.target.value)}
        placeholder="Search calendar"
      />
      {mobile && (
        <>
          <Select
            aria-label="Event type"
            value={layer}
            options={['All', ...Object.keys(layers)].map((value) => ({
              value,
              label: value === 'All' ? 'All types' : value,
            }))}
            onChange={choose}
          />
          <Select
            aria-label="Engineer"
            allowClear
            placeholder="All engineers"
            value={person || undefined}
            onChange={who}
            options={engineers}
          />
        </>
      )}
      <Select
        allowClear
        aria-label="Project"
        placeholder="All projects"
        showSearch={{ optionFilterProp: 'label' }}
        value={projectFilter || undefined}
        onChange={relate}
        options={projectGroups(data.projects.filter(live))}
      />
      <Button onClick={() => url.update({ q: '', person: '', project: '', layer: '' })}>
        Clear filters
      </Button>
    </div>
  )
  const filterButton = (
    <Popover
      trigger="click"
      title={mobile ? 'Calendar filters' : undefined}
      placement="bottomRight"
      content={filters}
    >
      <Button
        aria-label="Calendar filters"
        type={q || projectFilter || (mobile && (person || layer !== 'All')) ? 'primary' : 'text'}
        icon={<SlidersHorizontal />}
      >
        {mobile && 'Filters'}
      </Button>
    </Popover>
  )
  return (
    <section className="page calendarPage">
      {unified && (
        <div className="toolbar calTitle">
          <h1>Calendar</h1>
          {projectFilter && <small className="calendarProject">{project(projectFilter)}</small>}
          <div className="spacer" />
          <Button
            icon={<Table2 />}
            aria-label={mobile ? 'Events list' : 'Events table'}
            onClick={() => url.update({ view: 'Table' })}
          >
            {!compact && 'Events table'}
          </Button>
          {!mobile && (
            <Button icon={<MapPin />} onClick={() => visit(date)}>
              Plan visit
            </Button>
          )}
          <Dropdown
            sheetTitle="Add"
            trigger={['click']}
            menu={{
              items: [
                ...(mobile ? [{ key: 'visit', icon: <MapPin />, label: 'Plan visit' }] : []),
                { key: 'event', icon: <CalendarDays />, label: 'New event' },
                { key: 'activity', icon: <NotebookPen />, label: 'Add activity' },
                { key: 'task', icon: <SquareCheckBig />, label: 'New task' },
              ],
              onClick: ({ key }) => {
                if (key === 'visit') visit(date)
                else if (key === 'activity')
                  logWork({
                    project: projectFilter || undefined,
                    initial: { date: date > today ? today : date },
                  })
                else if (key === 'task')
                  edit('tasks', undefined, {
                    start: date,
                    end: date,
                    project: projectFilter || undefined,
                  })
                else
                  edit('schedules', undefined, {
                    start: iso(`${date}T${settings.hours.start}`),
                    end: dayjs(iso(`${date}T${settings.hours.start}`))
                      .add(1, 'hour')
                      .toISOString(),
                    project: projectFilter || undefined,
                  })
              },
            }}
          >
            <Button type="primary" icon={<Plus />}>
              Add
            </Button>
          </Dropdown>
        </div>
      )}
      <div className="calControls">
        <div className="row calRange">
          {mobile ? (
            <label className="calDate">
              {day.format(month ? 'MMM YYYY' : 'D MMM YYYY')} <ChevronDown />
              <input
                type="date"
                aria-label="Calendar date"
                value={date}
                onChange={(e) => {
                  if (e.target.value) url.update({ date: e.target.value })
                }}
              />
            </label>
          ) : (
            <DatePicker
              aria-label="Calendar date"
              variant="borderless"
              suffix={<ChevronDown />}
              allowClear={false}
              inputReadOnly
              value={day}
              format={
                month
                  ? 'MMMM YYYY'
                  : single
                    ? 'DD MMM YYYY'
                    : () => `${dayjs(from).format('D MMM')} – ${dayjs(to).format('D MMM YYYY')}`
              }
              onChange={(d) => d && url.update({ date: d.format(dateKey) })}
            />
          )}
          <Button
            type="text"
            aria-label="Previous period"
            icon={<ChevronLeft />}
            onClick={() => move(-1)}
          />
          <Button onClick={() => url.update({ date: today })}>Today</Button>
          <Button type="text" aria-label="Next period" icon={<ChevronRight />} onClick={() => move(1)} />
        </div>
        {unified && !mobile && (
          <div className="row calPeople">
            <Dropdown
              sheetTitle="Event type"
              trigger={['click']}
              menu={{
                selectable: true,
                selectedKeys: [layer],
                onClick: ({ key }) => choose(key === 'All' ? '' : key),
                items: [
                  { key: 'All', label: 'All types', icon: <Layers /> },
                  ...Object.entries(layers).map(([key, Icon]) => ({
                    key,
                    label: key,
                    icon: (
                      <Icon className={'cal' + key.replace(' ', '')} style={{ color: 'var(--tone)' }} />
                    ),
                  })),
                ],
              }}
            >
              <Button
                type="text"
                className={'layerMenu cal' + layer.replace(' ', '')}
                icon={daily.isFetching ? <Spin size="small" /> : <LayerIcon />}
              >
                {layer === 'All' ? 'All types' : layer}
                <ChevronDown />
              </Button>
            </Dropdown>
            <Select
              aria-label="Engineer"
              variant="borderless"
              prefix={<Users />}
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              placeholder="All engineers"
              value={person || undefined}
              onChange={who}
              options={engineers}
            />
            {filterButton}
          </div>
        )}
        {mobile ? (
          <>
            <Select
              aria-label="Calendar view"
              options={Object.entries(modes).map(([value, label]) => ({ value, label }))}
              value={mode}
              onChange={setMode}
            />
            {unified && filterButton}
          </>
        ) : (
          <Segmented
            value={mode}
            onChange={setMode}
            options={Object.entries(modes).map(([value, label]) => ({
              value,
              label,
              icon: viewIcon(label),
            }))}
          />
        )}
      </div>
      {unified && daily.error && <Retry error={daily.error} retry={daily.refetch} />}
      <div className="surface calendar scroll" onClickCapture={expandDay} onKeyDownCapture={expandDay}>
        <FullCalendar
          key={mode + date}
          plugins={[dayGrid, timeGrid, list, interaction]}
          initialView={mode}
          initialDate={date}
          now={wall(new Date().toISOString())}
          timeZone="UTC"
          headerToolbar={false}
          height="100%"
          firstDay={1}
          fixedWeekCount={false}
          navLinks={month || mode === 'timeGridWeek'}
          navLinkDayClick={(date) => drill(dayjs.utc(date).format(dateKey))}
          nowIndicator
          eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          dayHeaderContent={
            mode === 'timeGridWeek' ? (info) => dayjs.utc(info.date).format('ddd DD/MM') : undefined
          }
          eventOrder={month ? 'priority,start,-duration,title' : 'start,-duration,title'}
          eventOrderStrict
          eventDisplay="block"
          dayMaxEvents={month ? 2 : 1}
          eventMaxStack={single ? 4 : compact ? 1 : 2}
          slotEventOverlap={false}
          businessHours={{
            daysOfWeek: settings.workingDays,
            startTime: settings.hours.start,
            endTime: settings.hours.end,
          }}
          events={events}
          eventContent={({ event, timeText, view }) => {
            const { group, firstNames, crew } = event.extendedProps
            const Icon = layers[group as Layer]
            const agenda = view.type === 'listWeek'
            const description = [group, timeText, event.title, crew].filter(Boolean).join(' · ')
            return (
              <div className="calContent" title={description} aria-label={description}>
                <Icon />
                <span>
                  {!agenda && timeText && <b>{timeText} </b>}
                  {event.title}
                  {crew && <small>{agenda || single ? crew : firstNames}</small>}
                </span>
              </div>
            )
          }}
          eventClick={({ event }) => {
            const { kind, record } = event.extendedProps
            viewRecord(kind, record)
          }}
          dateClick={(e) => {
            const d = e.dateStr.slice(0, 10)
            if (month) return drill(d)
            if (tasks) edit('tasks', undefined, { start: d, end: d, project: projectId })
            else if (layer === 'Visits') visit(e.dateStr)
            else
              edit('schedules', undefined, {
                start: iso(e.dateStr),
                end: dayjs(iso(e.dateStr))
                  .add(1, e.allDay ? 'day' : 'hour')
                  .toISOString(),
                allDay: e.allDay,
                project: projectFilter || undefined,
              })
          }}
          selectable
          selectMinDistance={6}
          select={(e) =>
            edit(
              tasks ? 'tasks' : 'schedules',
              undefined,
              tasks
                ? {
                    start: e.startStr.slice(0, 10),
                    end: dayjs.utc(e.endStr).subtract(1, 'ms').format(dateKey),
                    project: projectId,
                  }
                : {
                    start: iso(e.startStr),
                    end: iso(e.endStr),
                    allDay: e.allDay,
                    project: projectFilter || undefined,
                    ...(layer === 'Visits'
                      ? { type: 'Onsite Visit', participants: person ? [person] : [] }
                      : {}),
                  },
            )
          }
          eventChange={async ({ event, revert }) => {
            const { row, kind } = event.extendedProps
            if (!event.endStr || (tasks && !event.allDay)) return revert()
            try {
              await save(kind, {
                ...row,
                ...(tasks
                  ? {
                      start: event.startStr.slice(0, 10),
                      end: dayjs(event.endStr).subtract(1, 'day').format(dateKey),
                    }
                  : { start: iso(event.startStr), end: iso(event.endStr), allDay: event.allDay }),
              })
            } catch {
              revert()
            }
          }}
        />
      </div>
      <Modal
        open={!!agenda && !selected}
        centered
        width={560}
        onCancel={() => url.update({ agenda: '' }, true)}
        title={agenda && dayjs(agenda).format('dddd, D MMMM YYYY')}
        footer={
          <div className="row">
            <div className="spacer" />
            <Button type="primary" onClick={() => drill(agenda)}>
              View by hour
            </Button>
          </div>
        }
      >
        <div className="calSummary">
          {dayItems.map(
            ({ id, title, start, end, allDay, extendedProps: { group, crew, kind, record } }) => {
              const Icon = layers[group]
              return (
                <button
                  key={id}
                  className={
                    'listitem cal' +
                    group.replace(' ', '') +
                    (kind === 'schedules' && overlaps.has(record) ? ' calOverlap' : '')
                  }
                  onClick={() => viewRecord(kind, record)}
                >
                  <time>
                    {allDay ? 'All day' : start.slice(0, 10) < agenda ? '00:00' : start.slice(11, 16)}
                    {!allDay && end && (
                      <small>{end.slice(0, 10) > agenda ? '24:00' : end.slice(11, 16)}</small>
                    )}
                  </time>
                  <Icon />
                  <span className="grow">
                    <strong>{title}</strong>
                    <small>{[group, crew].filter(Boolean).join(' · ')}</small>
                  </span>
                  <ChevronRight />
                </button>
              )
            },
          )}
          {daily.isFetching ? (
            <Loading rows={2} />
          ) : (
            !dayItems.length && <p>No matching items for this day.</p>
          )}
        </div>
      </Modal>
      {selected && (
        <Suspense fallback={<Loading />}>
          <Detail r={selected} close={() => select('')} />
        </Suspense>
      )}
    </section>
  )
}
