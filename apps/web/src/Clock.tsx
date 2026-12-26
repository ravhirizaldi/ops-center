import { useLayoutEffect, useRef, useState } from 'react'
import { Button, ConfigProvider, Input, TimePicker } from 'antd'
import { CalendarDays, Clock3 } from 'lucide-react'
import { PhoneSheet } from './Pickers'
import { dayjs, useOps } from './store'

const digits = (n: number) => String(n).padStart(2, '0')

function Wheel({
  label,
  value,
  min = 0,
  max,
  change,
}: {
  label: string
  value: number
  min?: number
  max: number
  change: (value: number) => void
}) {
  const wheel = useRef<HTMLDivElement>(null)
  const clamp = (n: number) => Math.max(min, Math.min(max, n))
  function pick(n: number) {
    const node = wheel.current!
    node.scrollTop = (clamp(n) - min) * node.children[0].clientHeight
    change(clamp(n))
  }
  useLayoutEffect(() => {
    const node = wheel.current!
    node.scrollTop = (value - min) * node.children[0].clientHeight
  }, [])
  return (
    <div className="timeColumn">
      <span>{label}</span>
      <div
        className="timeWheel"
        ref={wheel}
        role="spinbutton"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onKeyDown={(e) => {
          const keys: Record<string, number> = {
            ArrowUp: value + 1,
            ArrowDown: value - 1,
            PageUp: value + 5,
            PageDown: value - 5,
            Home: min,
            End: max,
          }
          if (Object.hasOwn(keys, e.key)) {
            e.preventDefault()
            pick(keys[e.key])
          }
        }}
        onScroll={({ currentTarget: node }) => {
          const next = clamp(min + Math.round(node.scrollTop / node.children[0].clientHeight))
          if (next !== value) change(next)
        }}
      >
        {Array.from({ length: max - min + 1 }, (_, i) => i + min).map((n) => (
          <div key={n} aria-hidden data-selected={n === value} onClick={() => pick(n)}>
            {digits(n)}
          </div>
        ))}
      </div>
    </div>
  )
}

function TimeChoices({
  value,
  clearable,
  commit,
}: {
  value?: string
  clearable: boolean
  commit: (v: string) => void
}) {
  const { settings } = useOps()
  const twelve = settings.timeFormat === 'hh:mm A'
  const [h, m] = (value || dayjs().tz(settings.timezone).format('HH:mm')).split(':').map(Number)
  const [hour, setHour] = useState(h)
  const [minute, setMinute] = useState(m)
  const pm = hour >= 12
  return (
    <>
      <div className="timeChoices">
        <Wheel
          label="Hour"
          value={twelve ? hour % 12 || 12 : hour}
          min={twelve ? 1 : 0}
          max={twelve ? 12 : 23}
          change={(v) => setHour(twelve ? (v % 12) + (pm ? 12 : 0) : v)}
        />
        <b aria-hidden>:</b>
        <Wheel label="Minute" value={minute} max={59} change={setMinute} />
        {twelve && (
          <div className="timePeriod">
            {['AM', 'PM'].map((label, i) => (
              <Button
                type="text"
                key={label}
                aria-pressed={pm === !!i}
                onClick={() => setHour((hour % 12) + i * 12)}
              >
                {label}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="phoneChoiceActions">
        {clearable && (
          <Button type="text" disabled={!value} onClick={() => commit('')}>
            Clear
          </Button>
        )}
        <Button
          block={!clearable}
          type="primary"
          onClick={() => commit(`${digits(hour)}:${digits(minute)}`)}
        >
          Done
        </Button>
      </div>
    </>
  )
}

function PhoneTime({
  id,
  value,
  onChange,
  label,
  disabled,
}: {
  id?: string
  value?: string
  onChange?: (v: string) => void
  label?: string
  disabled?: boolean
}) {
  const { settings } = useOps()
  const { componentDisabled } = ConfigProvider.useConfig()
  return (
    <PhoneSheet
      trigger={
        <button
          type="button"
          id={id}
          className="phonePicker phoneTime"
          aria-label={label}
          disabled={disabled || componentDisabled}
        >
          <Clock3 aria-hidden />
          <span className={!value ? 'muted' : undefined}>
            {value ? dayjs('2000-01-01T' + value).format(settings.timeFormat) : 'HH:mm'}
          </span>
        </button>
      }
    >
      {(close) => (
        <TimeChoices
          value={value}
          clearable={!label}
          commit={(v) => {
            if (v !== value) onChange?.(v)
            close()
          }}
        />
      )}
    </PhoneSheet>
  )
}

// Keep the workspace wall time intact even if the phone is in a different time zone.
export function PhoneDate({
  id,
  value,
  onChange,
  timed = false,
  max,
}: {
  id?: string
  value?: dayjs.Dayjs | null
  onChange?: (date: dayjs.Dayjs | null) => void
  timed?: boolean
  max?: string
}) {
  const { settings } = useOps()
  const date = (
    <div className="phonePicker nativeDate">
      <CalendarDays aria-hidden />
      <span aria-hidden className={!value ? 'muted' : undefined}>
        {value?.format(settings.dateFormat) ?? 'Select date'}
      </span>
      <Input
        id={id}
        type="date"
        max={max}
        value={value?.format('YYYY-MM-DD') ?? ''}
        onChange={(e) =>
          onChange?.(
            e.target.value
              ? dayjs.utc(`${e.target.value}T${timed && value ? value.format('HH:mm') : '00:00'}`)
              : null,
          )
        }
      />
    </div>
  )
  if (!timed) return date
  return (
    <div className="phoneDateTime">
      {date}
      <PhoneTime
        label={id === 'end' ? 'End time' : 'Start time'}
        value={value?.format('HH:mm')}
        disabled={!value}
        onChange={(time) => {
          if (value) onChange?.(dayjs.utc(`${value.format('YYYY-MM-DD')}T${time}`))
        }}
      />
    </div>
  )
}
export function Clock({
  id,
  value,
  onChange,
}: {
  id?: string
  value?: string
  onChange?: (v: string) => void
}) {
  const { mobile } = useOps()
  if (mobile) return <PhoneTime id={id} value={value} onChange={onChange} />
  return (
    <TimePicker
      id={id}
      value={value ? dayjs('2000-01-01T' + value) : null}
      format="HH:mm"
      placeholder="HH:mm"
      needConfirm={false}
      style={{ width: '100%' }}
      onChange={(t) => onChange?.(t ? t.format('HH:mm') : '')}
    />
  )
}
