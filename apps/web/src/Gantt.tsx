import { countText } from './Count'
import Gantt from 'frappe-gantt'
import { viewOption } from './viewIcons'
import '../node_modules/frappe-gantt/dist/frappe-gantt.css'
import { useLayoutEffect, useRef, useState } from 'react'
import { Button, Empty, Segmented } from 'antd'
import { Select } from './Pickers'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { deliveryModels, progress } from '@ops/shared'
import { timelineEntries } from './timelineEntries'
import { WorkButton } from './WorkGroup'
import { dayjs, live, pending, projectGroups, titleOf, useOps } from './store'
import { usePageURL } from './navigation'
import { useFeedback } from './Feedback'
import './workOrbit.css'
export default function Timeline({
  projectId,
  children,
}: {
  projectId?: string
  children?: React.ReactNode
}) {
  const { data, open, move, can, today, fmt, settings, mobile } = useOps()
  const desk = !mobile && !projectId
  const url = usePageURL(),
    message = useFeedback()
  const [filter, set] = url.field('project'),
    [model] = url.field('model', 'All', deliveryModels),
    [mode, zoom] = url.field('scale', 'Day', ['Day', 'Week', 'Month']),
    [expanded, expand] = url.field('expand'),
    [rev, reset] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const selected = projectId || filter
  const projects = data.projects.filter(
    (p) => live(p) && (projectId || model === 'All' || model === p.deliveryModel),
  )
  const ids = expanded.split(',').filter(Boolean)
  const entries = timelineEntries(data, settings.timezone, projects, selected, ids)
  const signature =
    entries.map((e) => `${e.row.id}:${e.row.version}`).join() +
    data.tasks.map((t) => t.version).join(',')
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !entries.length) return
    const bars = entries.map(({ row: r, k, start, end }) => ({
      id: r.id,
      name: `${k === 'milestones' ? '◆ ' : ''}${titleOf(r)} · ${r.deliveryModel === 'Recurring service' ? r.status : fmt(r.end)}${r.actual ? ' / Actual ' + fmt(r.actual) : ''}`,
      start,
      end,
      progress:
        r.deliveryModel === 'Recurring service'
          ? 0
          : k === 'projects'
            ? progress(data.tasks.filter((t) => t.project === r.id))
            : pending(r)
              ? 0
              : 100,
      dependencies: r.dependencies?.filter((id) => entries.some((e) => e.row.id === id)) ?? [],
      custom_class:
        r.deliveryModel === 'Recurring service'
          ? 'recurring'
          : k !== 'schedules' && pending(r) && end < today
            ? 'delayed'
            : k,
    }))
    const anchor = dayjs(today).hour(12).toDate()
    class WorkspaceGantt extends Gantt {
      override setup_gantt_dates(refresh: boolean) {
        super.setup_gantt_dates(refresh)
        // Frappe normally limits the range to the record dates plus fixed padding.
        const width = this.config.column_width
        const center = Math.floor(this.x_of(anchor) / width) * width
        const margin = (Math.ceil(this.$container.clientWidth / (2 * width)) + 1) * width
        const start = this.date_at(center - margin)
        const end = this.date_at(center + margin)
        if (start < this.gantt_start) this.gantt_start = start
        if (end > this.gantt_end) this.gantt_end = end
      }
      override get_closest_date(): [Date, HTMLElement] {
        // The built-in highlight uses the browser's date, which can differ from workspace today.
        const column = Math.floor(this.x_of(anchor) / this.config.column_width)
        return [anchor, this.lowerTexts[column]]
      }
      override scroll_current() {
        // Position both initial load and Today synchronously, before syncing the row list.
        const x = this.x_of(anchor)
        this.$current_highlight.style.left = `${x}px`
        this.$current_ball_highlight.style.left = `${x - this.$current_ball_highlight.offsetWidth / 2}px`
        this.$container.scrollLeft = x - this.$container.clientWidth / 2
        this.update_current_upper()
      }
    }
    const controller = new AbortController()
    const gantt = new WorkspaceGantt(el, bars, {
      signal: controller.signal,
      view_mode: mode,
      readonly_progress: true,
      move_dependencies: false,
      popup: () => false,
      scroll_to: 'today',
      on_click: (t) => {
        const e = entries.find((e) => e.row.id === t.id)
        if (e) open(e.k, t.id)
      },
      on_date_change: async (t, a, b) => {
        const e = entries.find((e) => e.row.id === t.id)
        if (!e || e.locked || !can(e.k, e.row)) {
          message.error(
            e?.locked
              ? 'Edit the contract or schedule to change these dates.'
              : 'You cannot change this record.',
            'Dates unchanged',
          )
          return reset((v) => v + 1)
        }
        try {
          await move(e.k, e.row, {
            start: dayjs(a).format('YYYY-MM-DD'),
            end: dayjs(b).format('YYYY-MM-DD'),
          })
        } catch {
          reset((v) => v + 1)
        }
      },
    })
    const chart = gantt.$container
    const names = list.current!
    let top = names.scrollTop
    let left = chart.scrollLeft
    // Only horizontal gestures need Frappe's infinite date expansion.
    const wheel = (event: WheelEvent) => {
      if (!event.shiftKey && Math.abs(event.deltaY) > Math.abs(event.deltaX))
        event.stopImmediatePropagation()
    }
    const sync = (event: Event) => {
      const source = event.currentTarget === chart ? chart : names
      if (source.scrollTop !== top) {
        top = source.scrollTop
        const other = source === chart ? names : chart
        other.scrollTop = top
      }
      // Frappe recalculates every bar's horizontal bounds even on vertical scrolls.
      if (source === chart) {
        if (chart.scrollLeft === left) event.stopImmediatePropagation()
        left = chart.scrollLeft
      }
    }
    chart.scrollTop = top
    chart.addEventListener('wheel', wheel, { capture: true, passive: true })
    chart.addEventListener('scroll', sync, { capture: true, passive: true })
    names.addEventListener('scroll', sync, { passive: true })
    const resize = new ResizeObserver(() => {
      names.style.height = `${chart.clientHeight}px`
    })
    resize.observe(chart)
    return () => {
      controller.abort()
      resize.disconnect()
      chart.removeEventListener('wheel', wheel, true)
      chart.removeEventListener('scroll', sync, true)
      names.removeEventListener('scroll', sync)
      el.replaceChildren()
    }
  }, [signature, mode, rev, today, settings.timezone, settings.dateFormat])
  return (
    <div className="page timelinePage">
      <div className={desk ? 'workOrbit deskBanner' : 'toolbar'}>
        {children}
        {!projectId && (
          <>
            {desk ? (
              <div className="orbitTitle">
                <img src="/orbi-clock.svg" alt="" />
                <h1>Timeline</h1>
              </div>
            ) : (
              <h1>Timeline</h1>
            )}
            <Segmented
              options={['All', ...deliveryModels].map(viewOption)}
              value={model}
              onChange={(model) => url.update({ model, project: '', expand: '' })}
            />
            <Select
              aria-label="Filter timeline by project"
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              placeholder="All projects"
              value={filter || undefined}
              onChange={set}
              options={[
                ...projectGroups(projects),
                ...(model === 'All' ? [{ value: 'independent', label: 'Independent tasks' }] : []),
              ]}
            />
          </>
        )}
        {!desk && <div className="spacer" />}
        <Segmented options={['Day', 'Week', 'Month'].map(viewOption)} value={mode} onChange={zoom} />
      </div>
      <div className="timelineLegend">
        <span>Project</span>
        <span>Recurring service</span>
        <span>Schedule</span>
        <span>Milestone</span>
        <span>Delayed</span>
      </div>
      {entries.length ? (
        <div className="surface flush portfolio">
          <div className="projectIndex" ref={list}>
            <strong>
              {selected ? 'Project work' : `${countText(projects.length)} projects & services`}
            </strong>
            {entries.map(({ row, k, start, end }) => {
              const shown = ids.includes(row.id)
              return (
                <div key={row.id} className={k === 'projects' ? '' : 'child'}>
                  {!selected && k === 'projects' && (
                    <Button
                      size="small"
                      type="text"
                      aria-label={(shown ? 'Collapse ' : 'Expand ') + titleOf(row)}
                      aria-expanded={shown}
                      onClick={() =>
                        expand((shown ? ids.filter((id) => id !== row.id) : [...ids, row.id]).join(','))
                      }
                      icon={shown ? <ChevronDown /> : <ChevronRight />}
                    />
                  )}
                  {(k === 'tasks' || k === 'schedules') && <WorkButton kind={k} row={row} />}
                  <button className="plain" title={titleOf(row)} onClick={() => open(k, row.id)}>
                    {titleOf(row)}
                    <small>
                      {row.projectType || row.type || (k === 'milestones' ? 'Milestone' : 'Task')} ·{' '}
                      {fmt(start)}
                      {start !== end ? ' – ' + fmt(end) : ''}
                    </small>
                  </button>
                </div>
              )
            })}
          </div>
          <div className="ganttbox" ref={ref} />
        </div>
      ) : (
        <Empty />
      )}
    </div>
  )
}
