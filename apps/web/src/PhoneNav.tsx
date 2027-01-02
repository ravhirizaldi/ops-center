import { CalendarDays, House, ListChecks, MapPin, NotebookPen, Siren } from 'lucide-react'
import { Segmented } from 'antd'
import { usePageURL } from './navigation'
import { countText, WorkspaceCounts } from './Count'
import { Link } from 'react-router'

const tabs = [
  { key: 'daily', label: 'Home', to: '/daily', icon: House },
  { key: 'alerts', label: 'Alerts', to: '/alerts', icon: Siren },
  { key: 'tasks', label: 'Tasks', to: '/tasks?scope=Mine', icon: ListChecks },
  { key: 'duty', label: 'On duty', to: '/duty', icon: MapPin },
  { key: 'schedule', label: 'Schedule', to: '/schedules', icon: CalendarDays },
]

export function HomeTabs({ events = false }: { events?: boolean }) {
  const url = usePageURL()
  return (
    <>
      <WorkspaceCounts />
      <Segmented
        block
        className="homeTabs"
        aria-label="Home view"
        value={events ? 'events' : 'activities'}
        onChange={(value) => url.update({ home: value === 'events' ? 'events' : '' })}
        options={[
          { value: 'activities', label: 'Activities', icon: <NotebookPen /> },
          { value: 'events', label: 'Events', icon: <CalendarDays /> },
        ]}
      />
    </>
  )
}

export function phoneSection(path: string) {
  const [, route] = path.split('/')
  if (!route || route === 'home' || route === 'daily') return tabs[0]
  if (route === 'alerts') return tabs[1]
  if (route === 'schedules') return tabs[4]
  if (route === 'mine' || route === 'tasks') return tabs[2]
  if (['duty', 'standby', 'availability'].includes(route)) return tabs[3]
}

export function PhoneNav({ active, count }: { active: ReturnType<typeof phoneSection>; count: number }) {
  return (
    <nav className="phoneDock" aria-label="My work">
      {tabs.map(({ key, label, to, icon: Icon }) => (
        <Link key={key} to={to} aria-current={active?.key === key ? 'page' : undefined}>
          <span>
            <Icon aria-hidden />
            {key === 'alerts' && count > 0 && (
              <b className="navCount" aria-label={`${count} active alerts`}>
                {countText(count)}
              </b>
            )}
          </span>
          {label}
        </Link>
      ))}
    </nav>
  )
}
