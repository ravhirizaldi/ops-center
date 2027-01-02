import { countText } from './Count'
import { useNavigate } from 'react-router'
import { PreviewLink as Link } from './PreviewLink'
import { Button, Tag } from 'antd'
import { Clock, MapPin, NotebookPen, Users } from 'lucide-react'
import { conflicts, people, type Entity, type Row } from '@ops/shared'
import { dayjs, useOps } from './store'
import { Person, Status } from './Collection'
import { Notes } from './Notes'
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
  const { data } = useOps()
  const navigate = useNavigate()
  const project = data.projects.find((p) => p.id === e.project)
  const task = data.tasks.find((t) => t.id === e.task)
  const attendees = people(e)
  const others = data.schedules.filter((other) => conflicts(e, other))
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
        <section className="eventMinutes">
          <Button
            icon={<NotebookPen />}
            onClick={() => navigate(`/schedules/${e.id}/minutes`, { state: { minutesFrom: 'event' } })}
          >
            Minutes of Meeting
          </Button>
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
