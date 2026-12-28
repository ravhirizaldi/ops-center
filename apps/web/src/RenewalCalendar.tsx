import FullCalendar from '@fullcalendar/react'
import { useCalendarSize } from './useCalendarSize'
import dayGrid from '@fullcalendar/daygrid'
import list from '@fullcalendar/list'
import { renewalExpiry, type Renewal } from '@ops/shared'
import { useOps } from './store'
import { usePageURL } from './navigation'
import './calendar.css'

export default function RenewalCalendar({
  rows,
  inspect,
}: {
  rows: Renewal[]
  inspect: (id: string) => void
}) {
  const { today, mobile } = useOps()
  const { container, calendar } = useCalendarSize()
  const url = usePageURL()
  const [mode] = url.field('calendar', 'dayGridMonth', ['dayGridMonth', 'dayGridWeek', 'listMonth'])
  const date = url.date('date', today)
  return (
    <div ref={container} className="surface renewalCalendar">
      <FullCalendar
        ref={calendar}
        plugins={[dayGrid, list]}
        initialView={mode}
        initialDate={date}
        now={today}
        firstDay={1}
        height="100%"
        dayMaxEvents={true}
        headerToolbar={{
          left: 'prev,next today',
          center: mobile ? '' : 'title',
          right: 'dayGridMonth,dayGridWeek,listMonth',
        }}
        footerToolbar={mobile ? { left: 'title', right: '' } : false}
        buttonText={{ today: 'Today', month: 'Month', week: 'Week', list: 'List' }}
        datesSet={({ view }) => {
          const current = view.calendar.getDate()
          const next = [
            current.getFullYear(),
            String(current.getMonth() + 1).padStart(2, '0'),
            String(current.getDate()).padStart(2, '0'),
          ].join('-')
          if (view.type !== mode || next !== date) url.update({ calendar: view.type, date: next }, true)
        }}
        events={rows.map((r) => {
          const state = renewalExpiry(r, today)
          const tone =
            state === 'Expired'
              ? 'red'
              : state === 'Cancelled'
                ? 'gray'
                : state === 'Expiring Soon'
                  ? 'orange'
                  : r.status === 'Renewed'
                    ? 'green'
                    : 'blue'
          return {
            id: r.id,
            title: `${r.name} · ${state === 'Active' ? r.status : state}`,
            start: r.end,
            allDay: true,
            classNames: ['renewEvent', tone],
          }
        })}
        eventClick={({ event }) => inspect(event.id)}
      />
    </div>
  )
}
