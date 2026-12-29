import { Tooltip } from 'antd'
import { CalendarClock, Siren } from 'lucide-react'
import { Link } from 'react-router'
import { useOps } from './store'

export function WorkspaceCounts() {
  const { activeAlerts, expiringRenewals } = useOps()
  return (
    <div className="workspaceCounts">
      <Link to="/alerts?view=active" title="Active alerts" data-active={!!activeAlerts}>
        <Siren aria-hidden /> Alerts <b>{activeAlerts === undefined ? '—' : countText(activeAlerts)}</b>
      </Link>
      <Link
        to="/renewals?status=Within+30+days"
        title="Renewals expiring within 30 days"
        data-active={!!expiringRenewals}
      >
        <CalendarClock aria-hidden /> Renewals{' '}
        <b>{expiringRenewals === undefined ? '—' : countText(expiringRenewals)}</b>
      </Link>
    </div>
  )
}

export const countText = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
  .format

export function Count({ value }: { value: number }) {
  if (value < 1000) return value
  const exact = value.toLocaleString('en')
  return (
    <Tooltip title={exact} trigger={['hover', 'focus', 'click']}>
      <span tabIndex={0} aria-label={exact}>
        {countText(value)}
      </span>
    </Tooltip>
  )
}
