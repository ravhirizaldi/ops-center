import { useLayoutEffect, useState } from 'react'
import { WorkGroup } from './WorkGroup'
import { viewIcon } from './viewIcons'
import { Button, DatePicker, Drawer, Grid, Input, Segmented } from 'antd'
import { Dropdown, Popover, Select } from './Pickers'
import {
  CalendarDays,
  ChevronDown,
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
  UserRoundMinus,
} from 'lucide-react'
import FullCalendar from '@fullcalendar/react'
import { useCalendarSize } from './useCalendarSize'
import { useWorkSidebar } from './WorkSidebar'
import type { EventContentArg, EventInput } from '@fullcalendar/core'
import { h } from '@fullcalendar/core/preact'
import dayGrid from '@fullcalendar/daygrid'
import timeGrid from '@fullcalendar/timegrid'
import list from '@fullcalendar/list'
import interaction from '@fullcalendar/interaction'
import { overlappingEvents, people, type Kind, type Row } from '@ops/shared'
import { drawerSize, Loading, Retry } from './Feedback'
import { dayjs, live, pending, projectGroups, useOps } from './store'
import { usePageURL } from './navigation'
import { dateKey, enrich, monday, useDaily } from './daily'
import './calendar.css'

import { ActivityDetail } from './ActivityDetail'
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
// Use FullCalendar's own renderer instead of mounting a React portal per event segment.
function eventContent({ event, timeText, view }: EventContentArg) {
  const { group, firstNames, crew } = event.extendedProps
  const agenda = view.type === 'listWeek'
  const description = [group, timeText, event.title, crew].filter(Boolean).join(' · ')
  return h(
    'div',
    { class: 'calContent', title: description, 'aria-label': description },
    h(
      'svg',
      { 'aria-hidden': true, viewBox: '0 0 24 24' },
      h('use', { href: '#cal-' + group.replace(' ', '') }),
    ),
    h(
      'span',
      null,
      !agenda && timeText && h('b', null, timeText + ' '),
      event.title,
      crew && h('small', null, agenda || view.type.endsWith('Day') ? crew : firstNames),
    ),
  )
}
const modes = { dayGridMonth: 'Month', timeGridWeek: 'Week', timeGridDay: 'Day', listWeek: 'Agenda' }
type Props = { projectId?: string; tasks?: Row[] }
export default function Planning({ projectId, tasks }: Props) {
  const unified = !tasks
  const side = useWorkSidebar('calendar')
  const { container, calendar } = useCalendarSize()
  const {
    settings,
    open,
    move: reschedule,
    edit,
    can,
    today,
    data,
    name,
    project,
    logWork,
    me,
    mobile,
  } = useOps()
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
  const calendarView = tasks ? mode.replace('timeGrid', 'dayGrid') : mode
  useLayoutEffect(() => {
    const api = calendar.current?.getApi()
    if (!api) return
    if (api.view.type !== calendarView) api.changeView(calendarView, date)
    else if (dayjs.utc(api.getDate()).format(dateKey) !== date) api.gotoDate(date)
  }, [calendar, calendarView, date])
  const month = mode === 'dayGridMonth',
    single = mode === 'timeGridDay'
  const deadlines = !!tasks && (month || mode === 'listWeek')
  const from = month ? monday(day.startOf('month').format(dateKey)) : single ? date : monday(date)
  const to = dayjs(from)
    .add(month ? 41 : single ? 0 : 6, 'day')
    .format(dateKey)
  const daily = useDaily({ from, to }, unified && (layer === 'All' || layer === 'Activities'))
  const entries = enrich(daily.data ?? [], data)
  const [groupId, setGroup] = useState('')
  const contributions = new Map<string, typeof entries>()
  const selected = entries.find((a) => a.id === activity)
  const wall = (v: string) => dayjs(v).tz(settings.timezone).format('YYYY-MM-DDTHH:mm:ss')
  const iso = (v: string) => dayjs.tz(v.slice(0, 19), settings.timezone).toISOString()
  const rangeStart = iso(`${from}T00:00:00`)
  const rangeEnd = iso(dayjs(to).add(1, 'day').format('YYYY-MM-DD[T]00:00:00'))
  const inRange = (r: { start: string; end: string }) => r.start < rangeEnd && r.end > rangeStart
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
    if (start.slice(0, 10) > to || (end ?? start).slice(0, 10) < from) return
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
      editable: editable && !r.archived && can(kind, r),
      durationEditable: deadlines ? false : undefined,
      classNames: [
        'calItem',
        'cal' + group.replace(' ', ''),
        ...(overlap ? ['calOverlap'] : []),
        ...(tasks ? [!pending(r) ? 'taskClosed' : r.end! < today ? 'taskLate' : 'taskOpen'] : []),
      ],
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
      add(
        'tasks',
        r,
        'Tasks',
        r.title!,
        deadlines ? r.end! : r.start!,
        dayjs(r.end).add(1, 'day').format(dateKey),
      )
  } else {
    for (const r of data.schedules)
      if (inRange(r))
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
      if (r.status !== 'Office' && inRange(r))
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
      if (inRange(r)) add('standby', r, 'On call', r.category, wall(r.start), wall(r.end), false)
    const parents = new Map(
      events
        .filter((e) => ['schedules', 'tasks'].includes(e.extendedProps.kind))
        .map((e) => [e.extendedProps.record, e]),
    )
    for (const r of entries) {
      const parent = [r.event, r.task]
        .map((id) => id && parents.get(id))
        .find(
          (e) =>
            e &&
            e.start.slice(0, 10) <= r.date &&
            (e.end ? e.end > r.date + 'T00:00:00' : e.start.slice(0, 10) === r.date),
        )
      if (
        parent &&
        (!person || person === r.member) &&
        (!projectFilter || projectFilter === r.project)
      ) {
        const id = parent.extendedProps.record
        const rows = contributions.get(id) ?? []
        rows.push(r)
        contributions.set(id, rows)
        continue
      }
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
    for (const [id, rows] of contributions) {
      const parent = parents.get(id)!
      parent.title = `${parent.title} · ${rows.length} ${rows.length === 1 ? 'activity' : 'activities'}`
    }
  }
  const groupedEvent = data.schedules.find((r) => r.id === groupId)
  const grouped = groupedEvent ?? data.tasks.find((r) => r.id === groupId)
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
    else if (contributions.has(record)) setGroup(record)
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
  const engineers = data.users
    .filter((u) => u.active)
    .map((u) => ({ value: u.id, label: u.id === me.id ? `${u.name} (me)` : u.name }))
  const clear = (
    <Button onClick={() => url.update({ q: '', person: '', project: '', layer: '' })}>
      Clear filters
    </Button>
  )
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
        <Select
          aria-label="Event type"
          value={layer}
          options={['All', ...Object.keys(layers)].map((value) => ({
            value,
            label: value === 'All' ? 'All types' : value,
          }))}
          onChange={choose}
        />
      )}
      <Select
        showSearch={{ optionFilterProp: 'label' }}
        aria-label="Engineer"
        allowClear
        placeholder="All engineers"
        value={person || undefined}
        onChange={who}
        options={engineers}
      />
      <Select
        allowClear
        aria-label="Project"
        placeholder="All projects"
        showSearch={{ optionFilterProp: 'label' }}
        value={projectFilter || undefined}
        onChange={relate}
        options={projectGroups(data.projects.filter(live))}
      />
      {mobile && clear}
    </div>
  )
  const filterCount = [q, person, projectFilter, layer !== 'All'].filter(Boolean).length
  const filterButton = !mobile ? (
    side.trigger('Calendar filters', filterCount)
  ) : (
    <Popover trigger="click" title="Calendar filters" placement="bottomRight" content={filters}>
      <Button
        aria-label="Calendar filters"
        type={q || projectFilter || person || layer !== 'All' ? 'primary' : 'text'}
        icon={<SlidersHorizontal />}
        title={
          [projectFilter && project(projectFilter), person && name(person), layer !== 'All' && layer, q]
            .filter(Boolean)
            .join(' · ') || 'Calendar filters'
        }
      />
    </Popover>
  )
  return (
    <section
      className={
        tasks
          ? 'page calendarPage taskCalendar'
          : !mobile
            ? 'page calendarPage workDesk calendarDesk'
            : 'page calendarPage'
      }
    >
      <svg width="0" height="0" aria-hidden style={{ position: 'absolute' }}>
        <defs>
          {Object.entries(layers).map(([group, Icon]) => (
            <Icon key={group} id={'cal-' + group.replace(' ', '')} size={24} />
          ))}
        </defs>
      </svg>
      <div className={unified ? 'calControls workOrbit' : 'calControls'}>
        <div className="row calRange">
          {unified && filterButton}
          {unified && <img src="/orbi-clock.svg" alt="" />}
          {tasks && <CalendarDays aria-hidden />}
          {mobile ? (
            <label className="calDate">
              {day.format(month ? 'MMM YYYY' : 'D MMM YYYY')} <ChevronDown />
              <input
                type={month ? 'month' : 'date'}
                aria-label="Calendar date"
                value={month ? date.slice(0, 7) : date}
                onChange={(e) => {
                  if (e.target.value) url.update({ date: e.target.value + (month ? '-01' : '') })
                }}
              />
            </label>
          ) : (
            <DatePicker
              className={month || single ? 'shortDate' : undefined}
              aria-label="Calendar date"
              picker={month ? 'month' : 'date'}
              classNames={{ popup: { root: month ? 'calendarMonths' : '' } }}
              showNow={false}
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
              onChange={(d) =>
                d && url.update({ date: (month ? d.startOf('month') : d).format(dateKey) })
              }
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
        {tasks && <span className="calBasis">{deadlines ? 'Due dates' : 'Work periods'}</span>}
        <Segmented
          block={mobile}
          aria-label="Calendar view"
          value={mode}
          onChange={setMode}
          options={Object.entries(modes).map(([value, label]) => ({
            value,
            label,
            icon: mobile || tasks ? undefined : viewIcon(label),
          }))}
        />
        {unified && (
          <Dropdown
            sheetTitle="Add"
            trigger={['click']}
            menu={{
              items: [
                { key: 'visit', icon: <MapPin />, label: 'Plan visit' },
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
            <Button className="calendarAdd" type="primary" icon={<Plus />} aria-label="Add">
              Add
            </Button>
          </Dropdown>
        )}
      </div>
      {unified &&
        !mobile &&
        side.sidebar(
          'Calendar filters',
          <>
            {filters}
            <div className="workChoices" role="group" aria-label="Calendar layers">
              <button aria-pressed={layer === 'All'} onClick={() => choose('')}>
                {viewIcon('All')}All types
              </button>
              {Object.entries(layers).map(([label, Icon]) => (
                <button
                  key={label}
                  className={'cal' + label.replace(' ', '')}
                  aria-pressed={layer === label}
                  onClick={() => choose(layer === label ? '' : label)}
                >
                  <Icon aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          </>,
          clear,
        )}
      {unified && daily.error && <Retry error={daily.error} retry={daily.refetch} />}
      <div
        ref={container}
        className="surface calendar scroll"
        onClickCapture={expandDay}
        onKeyDownCapture={expandDay}
      >
        <FullCalendar
          ref={calendar}
          // Batch date, view and event changes outside React's layout commit.
          rerenderDelay={1}
          plugins={[dayGrid, timeGrid, list, interaction]}
          initialView={calendarView}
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
          dayMaxEvents={tasks ? month : month ? 2 : 1}
          eventMaxStack={single ? 4 : compact ? 1 : 2}
          slotEventOverlap={false}
          businessHours={{
            daysOfWeek: settings.workingDays,
            startTime: settings.hours.start,
            endTime: settings.hours.end,
          }}
          events={events}
          eventContent={eventContent}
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
              await reschedule(kind, row, {
                ...(tasks
                  ? {
                      start: deadlines
                        ? dayjs(row.start)
                            .add(dayjs(event.startStr).diff(dayjs(row.end), 'day'), 'day')
                            .format(dateKey)
                        : event.startStr.slice(0, 10),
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
      <Drawer
        open={!!agenda && !selected}
        size={mobile ? '100%' : drawerSize.preview}
        styles={{ body: { padding: 0 } }}
        onClose={() => url.update({ agenda: '' }, true)}
        title={agenda && dayjs(agenda).format('dddd, D MMMM YYYY')}
        footer={
          <div className="row">
            <div className="spacer" />
            <Button type="primary" onClick={() => drill(agenda)}>
              {tasks ? 'View day' : 'View by hour'}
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
                    {deadlines
                      ? 'Due'
                      : allDay
                        ? 'All day'
                        : start.slice(0, 10) < agenda
                          ? '00:00'
                          : start.slice(11, 16)}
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
            <Loading compact />
          ) : (
            !dayItems.length && <p>No matching items for this day.</p>
          )}
        </div>
      </Drawer>
      {grouped && (
        <WorkGroup
          kind={groupedEvent ? 'schedules' : 'tasks'}
          row={grouped}
          rows={contributions.get(groupId) ?? []}
          close={() => setGroup('')}
        />
      )}
      {selected && <ActivityDetail r={selected} close={() => select('')} />}
    </section>
  )
}
