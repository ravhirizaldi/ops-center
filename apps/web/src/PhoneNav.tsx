import { CalendarDays, CalendarRange, ListChecks, MapPin, NotebookPen } from 'lucide-react'
import { Link } from 'react-router'

const tabs = [
  { key: 'daily', label: 'Daily', to: '/daily', icon: NotebookPen },
  { key: 'events', label: 'Events', to: '/schedules?view=Table', icon: CalendarRange },
  { key: 'tasks', label: 'Tasks', to: '/tasks?scope=Mine', icon: ListChecks },
  { key: 'duty', label: 'On duty', to: '/duty', icon: MapPin },
  { key: 'schedule', label: 'Schedule', to: '/schedules', icon: CalendarDays },
]

export function phoneSection(path: string, search: string) {
  const [, route, id] = path.split('/')
  if (!route || route === 'home' || route === 'daily') return tabs[0]
  if (route === 'schedules')
    return id || new URLSearchParams(search).get('view') === 'Table' ? tabs[1] : tabs[4]
  if (route === 'mine' || route === 'tasks') return tabs[2]
  if (['duty', 'standby', 'availability'].includes(route)) return tabs[3]
}

export function PhoneNav({ active }: { active: ReturnType<typeof phoneSection> }) {
  return (
    <nav className="phoneDock" aria-label="My work">
      {tabs.map(({ key, label, to, icon: Icon }) => (
        <Link key={key} to={to} aria-current={active?.key === key ? 'page' : undefined}>
          <span>
            <Icon aria-hidden />
          </span>
          {label}
        </Link>
      ))}
    </nav>
  )
}
