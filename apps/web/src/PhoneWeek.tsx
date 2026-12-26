import { Button } from 'antd'
import { CalendarDays, ChevronLeft, ChevronRight, NotebookPen, Plus } from 'lucide-react'
import { PhoneSheet } from './Pickers'
import type { Row } from '@ops/shared'
import { dateKey, monday } from './daily'
import { dayjs, useOps } from './store'

export function PhoneAdd({
  date,
  project,
  task,
}: {
  date?: string
  project?: string | null
  task?: Row
}) {
  const { edit, logWork, today, settings } = useOps()
  function addEvent() {
    const start = date && dayjs.tz(`${date} ${settings.hours.start}`, settings.timezone)
    edit('schedules', undefined, {
      project,
      task: project ? task?.id : undefined,
      title: task?.title,
      ...(start && { start: start.toISOString(), end: start.add(1, 'hour').toISOString() }),
    })
  }
  return (
    <PhoneSheet
      title="Add"
      trigger={
        <Button type="primary" icon={<Plus />}>
          Add
        </Button>
      }
    >
      {(close) => (
        <div className="phoneOptions">
          <Button
            type="text"
            icon={<NotebookPen />}
            onClick={() => {
              close()
              logWork({
                project,
                task: task?.id,
                initial: { title: task?.title, date: date && date < today ? date : today },
              })
            }}
          >
            Activity
          </Button>
          <Button
            type="text"
            icon={<CalendarDays />}
            onClick={() => {
              close()
              addEvent()
            }}
          >
            Event
          </Button>
        </div>
      )}
    </PhoneSheet>
  )
}

export function PhoneWeek({
  date,
  pick,
  pastOnly = false,
}: {
  date: string
  pick: (date: string) => void
  pastOnly?: boolean
}) {
  const { today } = useOps()
  const day = dayjs(date)
  const first = dayjs(monday(date))
  const next = day.add(7, 'day').format(dateKey)
  return (
    <section className="phoneWeek" aria-label="Choose a day">
      <div>
        <label>
          <CalendarDays />
          {day.format('D MMM YYYY')}
          <input
            type="date"
            aria-label="Choose date"
            value={date}
            max={pastOnly ? today : undefined}
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid) pick(e.target.value)
            }}
          />
        </label>
        {date !== today && <button onClick={() => pick(today)}>Today</button>}
        <button aria-label="Previous week" onClick={() => pick(day.subtract(7, 'day').format(dateKey))}>
          <ChevronLeft />
        </button>
        <button
          aria-label="Next week"
          disabled={pastOnly && monday(today) === monday(date)}
          onClick={() => pick(pastOnly && next > today ? today : next)}
        >
          <ChevronRight />
        </button>
      </div>
      <div>
        {Array.from({ length: 7 }, (_, i) => {
          const d = first.add(i, 'day'),
            value = d.format(dateKey)
          return (
            <button
              key={value}
              aria-label={d.format('dddd, D MMMM YYYY')}
              aria-pressed={value === date}
              aria-current={value === today ? 'date' : undefined}
              disabled={pastOnly && value > today}
              onClick={() => pick(value)}
            >
              {d.format('ddd')}
              <b>{d.date()}</b>
            </button>
          )
        })}
      </div>
    </section>
  )
}
