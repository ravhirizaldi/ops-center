import { ChevronRight } from 'lucide-react'
import { PreviewLink as Link } from './PreviewLink'
import type { Row } from '@ops/shared'
import { dayjs, useOps } from './store'
import { dateKey } from './daily'

export function AgendaItem({ row, dated = false }: { row: Row; dated?: boolean }) {
  const { fmt, settings, project } = useOps()
  const visit = row.status === 'Onsite'
  const start = dayjs(row.start).tz(settings.timezone)
  const end = dayjs(row.end)
    .tz(settings.timezone)
    .subtract(row.allDay ? 1 : 0, 'millisecond')
  const multiDay = start.format(dateKey) !== end.format(dateKey)
  const when = row.allDay ? 'All day' : fmt(row.start, 'time')
  const until = multiDay
    ? `${end.format('D MMM')}${row.allDay ? '' : ' ' + fmt(row.end, 'time')}`
    : !row.allDay && fmt(row.end, 'time')
  const place = row.location || (row.project && project(row.project))
  return (
    <Link
      className={dated ? 'phoneItem' : 'listitem event'}
      to={`/${visit ? 'availability' : 'schedules'}/${row.id}`}
    >
      <time dateTime={row.start}>
        {dated ? (
          <>
            {start.format('MMM')}
            <b>{start.date()}</b>
          </>
        ) : (
          when
        )}
      </time>
      <div className="grow">
        {dated && (
          <small>
            {row.type} · {row.archived ? 'Archived' : row.status}
          </small>
        )}
        <strong>{visit ? row.location || row.client : row.title}</strong>
        {dated ? (
          <span>
            {when}
            {until && ` – ${until}`}
            {place && ` · ${place}`}
          </span>
        ) : (
          <small>
            {visit ? 'Onsite' : place || row.type}
            {until && ` · Ends ${until}`}
          </small>
        )}
      </div>
      <ChevronRight aria-hidden />
    </Link>
  )
}
