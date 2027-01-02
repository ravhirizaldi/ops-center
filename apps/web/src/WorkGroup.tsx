import { useState } from 'react'
import { Button, Drawer, Empty } from 'antd'
import { ActivityDetail } from './ActivityDetail'
import { enrich, useDaily, type Entry } from './daily'
import { drawerSize, Loading, Retry } from './Feedback'
import { dayjs, useOps } from './store'
import type { Row } from '@ops/shared'
import { NotebookPen } from 'lucide-react'

export function WorkButton({ kind, row }: { kind: 'tasks' | 'schedules'; row: Row }) {
  const [visible, set] = useState(false)
  return (
    <>
      <Button
        type="text"
        size="small"
        aria-label={`Activities for ${row.title}`}
        title="Engineer activities"
        icon={<NotebookPen size={16} />}
        onClick={() => set(true)}
      />
      {visible && <WorkGroup kind={kind} row={row} close={() => set(false)} />}
    </>
  )
}

function Contributions({ rows }: { rows: Entry[] }) {
  const [id, select] = useState('')
  const selected = rows.find((r) => r.id === id)
  return (
    <>
      {rows.length ? (
        rows.map((r) => (
          <button key={r.id} className="plain line" onClick={() => select(r.id)}>
            <span>
              <strong>{r.reporter}</strong> · {r.title}
              <br />
              <small>{[r.date, r.startTime, r.endTime].filter(Boolean).join(' · ')}</small>
            </span>
          </button>
        ))
      ) : (
        <Empty description="No activities" />
      )}
      {selected && <ActivityDetail r={selected} close={() => select('')} />}
    </>
  )
}

export function WorkGroup({
  kind,
  row,
  close,
  rows,
}: {
  kind: 'tasks' | 'schedules'
  row: Row
  close: () => void
  rows?: Entry[]
}) {
  const { data, open } = useOps()
  const daily = useDaily(kind === 'tasks' ? { task: row.id } : { event: row.id }, !rows)
  return (
    <Drawer
      open
      title={row.title}
      size={drawerSize.editor}
      onClose={close}
      extra={
        <Button
          onClick={() => {
            close()
            open(kind, row.id)
          }}
        >
          Open {kind === 'tasks' ? 'task' : 'event'}
        </Button>
      }
    >
      {rows ? (
        <Contributions rows={rows} />
      ) : daily.error ? (
        <Retry error={daily.error} retry={daily.refetch} />
      ) : daily.data ? (
        <Contributions rows={enrich(daily.data, data)} />
      ) : (
        <Loading compact />
      )}
    </Drawer>
  )
}

export function ServiceCounts({ row, tasks }: { row: Row; tasks: Row[] }) {
  const { today, open, data } = useOps()
  const [view, set] = useState<'Tasks' | 'Activities'>()
  const from = today.slice(0, 8) + '01',
    to = dayjs(today).endOf('month').format('YYYY-MM-DD')
  const daily = useDaily({ from, to })
  if (daily.error)
    return (
      <Button type="link" onClick={() => daily.refetch()}>
        Retry counts
      </Button>
    )
  if (!daily.data) return <small>Loading month…</small>
  const rows = daily.data.filter((a) => a.project === row.id)
  const ids = new Set(rows.map((a) => a.task))
  const handled = tasks.filter((t) => ids.has(t.id) || (t.start! <= to && t.end! >= from))
  const loose = rows.filter((a) => !a.task)
  return (
    <div className="serviceCounts">
      <button className="plain" onClick={() => set('Tasks')}>
        {handled.length} {handled.length === 1 ? 'task' : 'tasks'}
      </button>{' '}
      ·{' '}
      <button className="plain" title="Activities without a task" onClick={() => set('Activities')}>
        {loose.length} {loose.length === 1 ? 'activity' : 'activities'}
      </button>{' '}
      <small>this month</small>
      {view && (
        <Drawer
          open
          title={`${row.name} · ${view} this month`}
          size={drawerSize.editor}
          onClose={() => set(undefined)}
        >
          {view === 'Tasks' ? (
            handled.length ? (
              handled.map((t) => (
                <button
                  className="plain line"
                  key={t.id}
                  onClick={() => {
                    set(undefined)
                    open('tasks', t.id)
                  }}
                >
                  {t.title}
                  <small>{t.status}</small>
                </button>
              ))
            ) : (
              <Empty description="No tasks" />
            )
          ) : (
            <Contributions rows={enrich(loose, data)} />
          )}
        </Drawer>
      )}
    </div>
  )
}
