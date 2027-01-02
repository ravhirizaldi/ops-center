import { countText } from './Count'
import { Empty } from 'antd'
import { CalendarDays, ChevronRight, Flag, FolderKanban, ListChecks } from 'lucide-react'
import { PreviewLink as Link } from './PreviewLink'
import { deliveryModels, labels } from '@ops/shared'
import { Status } from './Collection'
import { Select } from './Pickers'
import { milestonePath, usePageURL } from './navigation'
import { dayjs, live, options, pending, projectGroups, titleOf, useOps } from './store'
import { timelineEntries } from './timelineEntries'
import { WorkButton } from './WorkGroup'

const icons = { projects: FolderKanban, tasks: ListChecks, milestones: Flag, schedules: CalendarDays }

export default function PhoneTimeline({ projectId }: { projectId?: string }) {
  const { data, settings, fmt, today } = useOps()
  const url = usePageURL()
  const [model] = url.field('model', 'All', deliveryModels)
  const [filter, select] = url.field('project')
  const projects = data.projects.filter(
    (p) => live(p) && (projectId || model === 'All' || model === p.deliveryModel),
  )
  const entries = timelineEntries(data, settings.timezone, projects, projectId || filter)
  const work = entries
    .filter((e) => !projectId || e.k !== 'projects')
    .sort(
      (a, b) => a.start.localeCompare(b.start) || (a.row.start ?? '').localeCompare(b.row.start ?? ''),
    )
  const plan = projectId && entries[0]
  const earlier = work.filter((e) => e.end < today)
  const current = work.filter((e) => e.start <= today && today <= e.end)
  const upcoming = work.filter((e) => e.start > today)
  function agenda(rows: typeof work, groupByMonth = true) {
    return rows.map(({ row, k, start, end }, i) => {
      const Icon = icons[k]
      const overdue = k !== 'schedules' && pending(row) && end < today
      return (
        <div key={row.id}>
          {groupByMonth && start.slice(0, 7) !== rows[i - 1]?.start.slice(0, 7) && (
            <h3>{dayjs(start).format('MMMM YYYY')}</h3>
          )}
          <div className="row">
            <Link
              className="phoneItem"
              to={
                k === 'milestones'
                  ? milestonePath(row.project, row.id)
                  : `/${k}/${row.id}${k === 'projects' ? '?tab=timeline' : ''}`
              }
            >
              <Icon aria-hidden />
              <div>
                <small>{row.type || row.deliveryModel || labels[k]}</small>
                <strong>{titleOf(row)}</strong>
                <span className={overdue ? 'late' : undefined}>
                  {overdue ? 'Overdue · ' : ''}
                  {fmt(start)}
                  {end !== start && ` – ${fmt(end)}`}
                  {k === 'schedules' && !row.allDay && ` · ${fmt(row.start, 'time')}`}
                </span>
                <Status value={row.status} />
              </div>
              <ChevronRight aria-hidden />
            </Link>
            {(k === 'tasks' || k === 'schedules') && <WorkButton kind={k} row={row} />}
          </div>
        </div>
      )
    })
  }
  return (
    <section className="page phoneTimeline">
      {!projectId && (
        <>
          <h1>Timeline</h1>
          <Select
            aria-label="Delivery model"
            value={model}
            options={options(['All', ...deliveryModels])}
            onChange={(model) => url.update({ model, project: '', expand: '' })}
          />
          <Select
            aria-label="Project"
            placeholder="All projects"
            allowClear
            value={filter || undefined}
            onChange={select}
            options={[
              ...projectGroups(projects),
              ...(model === 'All' ? [{ value: 'independent', label: 'Independent tasks' }] : []),
            ]}
          />
        </>
      )}
      {plan && (
        <div className="phonePeriod">
          <small>{plan.locked ? 'Contract period' : 'Project dates'}</small>
          <strong>
            {fmt(plan.start)} – {fmt(plan.end)}
          </strong>
        </div>
      )}
      {work.length ? (
        <>
          {!!earlier.length && (
            <details>
              <summary>Earlier ({countText(earlier.length)})</summary>
              {agenda(earlier)}
            </details>
          )}
          <h2>Today · {fmt(today)}</h2>
          {current.length ? (
            agenda(current, false)
          ) : (
            <span className="muted">Nothing scheduled today</span>
          )}
          {agenda(upcoming)}
        </>
      ) : (
        <Empty description="No timeline entries" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      )}
    </section>
  )
}
