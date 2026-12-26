import { Tooltip } from 'antd'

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
