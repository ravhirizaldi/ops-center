import { countText } from './Count'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { PreviewLink as Link } from './PreviewLink'
import { discardChanges } from './Feedback'
import { App, Button, Tag } from 'antd'
import { Clock, MapPin, NotebookPen, Pencil, Plus, Users } from 'lucide-react'
import { conflicts, people, type Entity, type Row } from '@ops/shared'
import { api, dayjs, useGuard, useOps } from './store'
import { Person, Status } from './Collection'
import { Notes, TextBox } from './Notes'
import { MeetingRooms } from './MeetingRooms'
import './event.css'

type Event = Entity<'schedules'>

export function EventWhen({ event: e }: { event: Row }) {
  const { settings, fmt } = useOps()
  const start = dayjs(e.start).tz(settings.timezone)
  const end = dayjs(e.end)
    .subtract(e.allDay ? 1 : 0, 'ms')
    .tz(settings.timezone)
  return (
    <div className="eventWhen">
      <time dateTime={e.start}>
        <span>{start.format('MMM')}</span>
        <strong>{start.format('DD')}</strong>
      </time>
      <div>
        <div className="eventLine">
          <h3>
            {start.format('dddd')}, {fmt(e.start, 'date')}
            {!start.isSame(end, 'day') && ` – ${fmt(end.toISOString(), 'date')}`}
          </h3>
          <Status value={e.archived ? 'Archived' : e.status} />
        </div>
        <div className="eventLine muted">
          <Clock />
          {e.allDay ? 'All day' : `${fmt(e.start, 'time')} – ${fmt(e.end, 'time')}`}
        </div>
        {e.location && (
          <div className="eventLine">
            <MapPin />
            {e.location}
          </div>
        )}
      </div>
    </div>
  )
}

export function EventOverview({ event: e }: { event: Event }) {
  const { data, can, run } = useOps()
  const { modal } = App.useApp()
  const editable = !e.archived && can('schedules', e)
  const minutes = useRef<HTMLElement>(null)
  const direct = useLocation().hash === '#minutes'
  const [draft, setDraft] = useState(() =>
    direct && editable ? { original: e, text: e.minutes } : undefined,
  )
  useEffect(() => {
    if (!direct) return
    const frame = requestAnimationFrame(() => minutes.current?.scrollIntoView({ block: 'center' }))
    return () => cancelAnimationFrame(frame)
  }, [direct])
  const [busy, setBusy] = useState(false)
  const dirty = !!draft && draft.text !== draft.original.minutes
  useGuard(dirty)
  const project = data.projects.find((p) => p.id === e.project)
  const task = data.tasks.find((t) => t.id === e.task)
  const attendees = people(e)
  const others = data.schedules.filter((other) => conflicts(e, other))
  async function save() {
    if (!draft || busy || !editable) return
    setBusy(true)
    try {
      const result = await run(
        () =>
          api('schedules/' + e.id, 'PUT', {
            ...(e.minutes === draft.original.minutes ? e : draft.original),
            minutes: draft.text,
          }),
        'Meeting minutes saved',
      ).catch(() => null)
      if (result) setDraft(undefined)
    } finally {
      setBusy(false)
    }
  }
  async function cancel() {
    if (!dirty || (await modal.confirm(discardChanges))) setDraft(undefined)
  }
  return (
    <div className="eventLayout">
      <section className="surface eventMain">
        <EventWhen event={e} />
        {!!others.length && (
          <div className="eventConflicts">
            <Tag color="orange">Overlap</Tag> Shared participants with{' '}
            {others.map((other, i) => (
              <span key={other.id}>
                {i > 0 && ', '}
                <Link to={'/schedules/' + other.id}>{other.title}</Link>
              </span>
            ))}
          </div>
        )}
        <MeetingRooms value={e.meetingLinks} />
        {e.description && (
          <div className="eventDescription">
            <Notes text={e.description} />
          </div>
        )}
        <section className="eventMinutes" id="minutes" ref={minutes}>
          <div className="eventLine">
            <NotebookPen />
            <h2>Minutes of meeting</h2>
            {!draft && editable && (
              <Button
                size="small"
                type={e.minutes ? 'default' : 'primary'}
                icon={e.minutes ? <Pencil /> : <Plus />}
                onClick={() => setDraft({ original: e, text: e.minutes })}
              >
                {e.minutes ? 'Edit minutes' : 'Add minutes'}
              </Button>
            )}
          </div>
          {draft ? (
            <>
              <TextBox
                label="Minutes of meeting"
                autoFocus
                showCount={false}
                disabled={busy}
                value={draft.text}
                onChange={(text) => setDraft({ ...draft, text })}
              />
              <div className="eventLine">
                <div className="spacer" />
                <Button disabled={busy} onClick={cancel}>
                  Cancel
                </Button>
                <Button type="primary" loading={busy} disabled={!dirty || !editable} onClick={save}>
                  Save minutes
                </Button>
              </div>
            </>
          ) : e.minutes ? (
            <Notes
              text={e.minutes}
              members={new Map(data.users.map((u) => [u.username.toLowerCase(), u.id]))}
            />
          ) : (
            <p className="muted">
              {editable
                ? 'Capture decisions, action items and who will follow up.'
                : 'No minutes have been added.'}
            </p>
          )}
        </section>
      </section>
      <aside className="surface eventPeople">
        <dl>
          <dt>Event type</dt>
          <dd>{e.type}</dd>
          <dt>Organizer</dt>
          <dd>
            <Person id={e.organizer} />
          </dd>
          {project?.client && (
            <>
              <dt>Client</dt>
              <dd>{project.client}</dd>
            </>
          )}
          {project && (
            <>
              <dt>Project</dt>
              <dd>
                <Link to={'/projects/' + project.id}>{project.name}</Link>
              </dd>
            </>
          )}
          {task && (
            <>
              <dt>Related task</dt>
              <dd>
                <Link to={'/tasks/' + task.id}>{task.title}</Link>
              </dd>
            </>
          )}
        </dl>
        <h3 className="eventLine">
          <Users />
          Participants · {countText(attendees.length)}
        </h3>
        <div className="eventRoster">
          {attendees.map((id) => (
            <Person key={id} id={id} />
          ))}
        </div>
      </aside>
    </div>
  )
}
