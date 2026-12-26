import { countText } from './Count'
import { Progress, Tag } from 'antd'
import { contractStatus, progress, type Row } from '@ops/shared'
import { pending, useOps } from './store'

export function serviceUsage(row: Row) {
  if (!row.allocatedHours) return '—'
  const minutes = row.usedMinutes ?? 0
  return (
    <span className={minutes > row.allocatedHours * 60 ? 'late' : ''}>
      {Math.floor(minutes / 60)}h {minutes % 60}m / {row.allocatedHours}h
    </span>
  )
}

export function ProjectWork({ row, compact = false }: { row: Row; compact?: boolean }) {
  const { data, today } = useOps()
  const tasks = data.tasks.filter((t) => t.project === row.id)
  if (row.deliveryModel !== 'Recurring service')
    return <Progress size={compact ? 'small' : 'medium'} percent={progress(tasks)} />
  const open = tasks.filter(pending)
  const overdue = open.filter((t) => t.end < today).length
  const blocked = open.filter((t) => t.status === 'Blocked').length
  return (
    <span>
      {countText(open.length)} open ·{' '}
      <span className={overdue ? 'late' : ''}>{countText(overdue)} overdue</span>
      {!compact && ` · ${blocked} blocked`}
    </span>
  )
}
export function Contract({ row }: { row: Row }) {
  const { settings, today, fmt } = useOps()
  const status = contractStatus(row, today, settings.contractExpiryDays)
  const color = {
    'Not Specified': 'default',
    Upcoming: 'blue',
    Active: 'green',
    'Expiring Soon': 'orange',
    Expired: 'red',
  }[status]
  return (
    <div>
      <Tag color={color}>{status}</Tag>
      {status !== 'Not Specified' && (
        <small>
          {row.contractStart ? fmt(row.contractStart) : 'Open start'} –{' '}
          {row.contractEnd ? fmt(row.contractEnd) : 'Open end'}
        </small>
      )}
    </div>
  )
}
