import { countText } from './Count'
import { usePageURL } from './navigation'
import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { useState, type CSSProperties } from 'react'
import { Avatar, Button, Pagination, Tooltip } from 'antd'
import { Dropdown } from './Pickers'
import {
  CheckSquare,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CirclePause,
  CircleX,
  Clock,
  Ellipsis,
  Eye,
  GripVertical,
  Plus,
} from 'lucide-react'
import { states, type Row } from '@ops/shared'
import { useOps, useUI } from './store'
import { Due, MemberAvatar, Priority } from './Collection'
import './board.css'

type Stage = (typeof states.tasks)[number]
const donePageSize = 4
const stages = {
  Backlog: [CircleDashed, '#75869e'],
  'To Do': [Circle, 'var(--blue)'],
  'In Progress': [CircleDot, '#dd900e'],
  'In Review': [Eye, '#9661da'],
  Blocked: [CirclePause, '#e45656'],
  Done: [CircleCheck, '#17a47c'],
  Cancelled: [CircleX, '#978693'],
} as const
type Options = { hidden: string[]; projectId: string }

function Card({ row, hidden, move }: { hidden: string[]; row: Row; move: (stage: Stage) => void }) {
  const { data, open, edit, can, admin } = useOps()
  const writable = !row.archived && can('tasks', row)
  const drag = useDraggable({ id: row.id, disabled: !writable })
  const drop = useDroppable({ id: row.id })
  const list = row.checklist ?? []
  const done = list.filter((item) => item.done).length
  const users = [...new Set([row.assignee, ...(row.collaborators ?? [])])]
    .map((id) => data.users.find((u) => u.id === id))
    .filter((u) => !!u)
  return (
    <div ref={drop.setNodeRef} className={drop.isOver && !drag.isDragging ? 'cardInsert' : ''}>
      <article
        ref={drag.setNodeRef}
        className={`ticket${drag.isDragging ? ' moving' : ''}`}
        {...drag.listeners}
        onClick={() => open('tasks', row.id)}
      >
        <div className="cardHeading">
          {!hidden.includes('Priority') && <Priority row={row} />}
          {writable && (
            <div
              className="cardMenu"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <Dropdown
                trigger={['click']}
                menu={{
                  items: [
                    { key: 'edit', label: 'Edit task' },
                    {
                      key: 'move',
                      label: 'Move to',
                      children: states.tasks
                        .filter((s) => admin || s !== 'Cancelled')
                        .map((s) => ({ key: s, label: s, disabled: s === row.status })),
                    },
                  ],
                  onClick: ({ key }) => (key === 'edit' ? edit('tasks', row) : move(key as Stage)),
                }}
              >
                <Button
                  size="small"
                  type="text"
                  icon={<Ellipsis />}
                  aria-label={`Actions for ${row.title}`}
                />
              </Dropdown>
            </div>
          )}
        </div>
        <button
          className="record"
          onClick={(e) => {
            e.stopPropagation()
            open('tasks', row.id)
          }}
        >
          {row.title}
        </button>
        {!hidden.includes('Checklist') && list.length > 0 && (
          <div className="cardProgress">
            <CheckSquare /> {countText(done)}/{countText(list.length)}
            <progress value={done} max={list.length} aria-label="Checklist progress" />
          </div>
        )}
        <div className="cardMeta">
          {!hidden.includes('Due date') && (
            <span aria-label="Due date">
              <Clock aria-hidden />
              <Due row={row} />
            </span>
          )}
          {!hidden.includes('People') && !!users.length && (
            <Avatar.Group size={26} max={{ count: 3 }}>
              {users.map((u) => (
                <Tooltip key={u.id} title={`${u.name}${u.id === row.assignee ? ' · Assignee' : ''}`}>
                  <span>
                    <MemberAvatar user={u} size={26} />
                  </span>
                </Tooltip>
              ))}
            </Avatar.Group>
          )}
        </div>
      </article>
    </div>
  )
}

function Lane({
  stage,
  rows,
  collapsed,
  toggle,
  shift,
  move,
  options,
  dragging,
  donePage,
  setDonePage,
}: {
  stage: Stage
  rows: Row[]
  collapsed: boolean
  toggle: () => void
  shift: (by: number) => void
  move: (row: Row, stage: Stage) => void
  options: Options
  dragging?: Row
  donePage: number
  setDonePage: (page: number) => void
}) {
  const { admin, edit, can } = useOps()
  const drag = useDraggable({ id: stage })
  const drop = useDroppable({ id: stage })
  const [Icon, color] = stages[stage]
  const add = stage !== 'Cancelled' && can('tasks')
  const create = () => edit('tasks', undefined, { project: options.projectId, status: stage })
  const over = drop.isOver && !drag.isDragging && (!dragging || admin || stage !== 'Cancelled')
  const paged = stage === 'Done' && rows.length > donePageSize
  const visible = paged ? rows.slice((donePage - 1) * donePageSize, donePage * donePageSize) : rows
  return (
    <section
      ref={drop.setNodeRef}
      aria-label={stage}
      className={`lane${collapsed ? ' folded' : ''}${over ? ' over' : ''}`}
      style={{ '--stage': color } as CSSProperties}
    >
      <header ref={drag.setNodeRef} {...drag.listeners}>
        <Icon />
        <button className="plain" aria-expanded={!collapsed} onClick={toggle}>
          {stage} <b>{countText(rows.length)}</b>
        </button>
        {!collapsed && add && (
          <Button
            size="small"
            type="text"
            icon={<Plus />}
            onClick={create}
            aria-label={`Add task to ${stage}`}
          />
        )}
        {!collapsed && (
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'collapse', label: 'Collapse column' },
                { key: 'left', label: 'Move left' },
                { key: 'right', label: 'Move right' },
              ],
              onClick: ({ key }) => (key === 'collapse' ? toggle() : shift(key === 'left' ? -1 : 1)),
            }}
          >
            <Button size="small" type="text" aria-label={`${stage} options`} icon={<Ellipsis />} />
          </Dropdown>
        )}
      </header>
      {!collapsed && (
        <div className="laneBody">
          {paged && (
            <Pagination
              aria-label="Completed tasks"
              simple={{ readOnly: true }}
              size="small"
              align="center"
              current={donePage}
              pageSize={donePageSize}
              total={rows.length}
              showSizeChanger={false}
              onChange={setDonePage}
            />
          )}
          {visible.map((row) => (
            <Card key={row.id} row={row} hidden={options.hidden} move={(s) => move(row, s)} />
          ))}
          {!rows.length && (
            <div className="laneEmpty">
              <Icon aria-hidden />
              {dragging && (admin || stage !== 'Cancelled') ? 'Drop here' : 'No tasks'}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export default function Board({
  rows,
  allColumns,
  ...options
}: Options & { rows: Row[]; allColumns: boolean }) {
  const { me, data, move: moveTask, admin } = useOps()
  const { boards, set } = useUI()
  const layout: NonNullable<typeof boards>[string] = boards?.[me.id] ?? {
    columns: [],
    cards: [],
    collapsed: [],
  }
  const update = (change: Partial<typeof layout>) =>
    set({ boards: { ...boards, [me.id]: { ...layout, ...change } } })
  const columns = [...new Set([...layout.columns, ...states.tasks])].filter((s): s is Stage =>
    states.tasks.some((t) => t === s),
  )
  const ranks = new Map(layout.cards.map((id, i) => [id, i]))
  const rank = (r: Row) => ranks.get(r.id) ?? ranks.size
  const ordered = [...rows].sort((a, b) => rank(a) - rank(b))
  const visibleColumns = columns.filter(
    (stage) =>
      allColumns ||
      !['Backlog', 'Blocked', 'Cancelled'].includes(stage) ||
      rows.some((row) => row.status === stage),
  )
  const done = ordered.filter((row) => row.status === 'Done')
  const { page, go: setDonePage } = usePageURL()
  const donePage = Math.min(page, Math.max(1, Math.ceil(done.length / donePageSize)))
  const [active, select] = useState<Row | Stage>()
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  )
  function reorder(stage: Stage, index: number) {
    const next = columns.filter((s) => s !== stage)
    next.splice(Math.max(0, index), 0, stage)
    update({ columns: next })
  }
  async function move(row: Row, stage: Stage, before?: string) {
    if (!admin && stage === 'Cancelled') return
    const cards = data.tasks
      .filter((t) => t.id !== row.id)
      .sort((a, b) => rank(a) - rank(b))
      .map((t) => t.id)
    if (stage === 'Done' && !before) {
      const offset = row.status === 'Done' ? donePage : donePage - 1
      before = done[offset * donePageSize]?.id
    }
    const index = before ? cards.indexOf(before) : -1
    cards.splice(index < 0 ? cards.length : index, 0, row.id)
    update({ cards })
    if (row.status === stage) return
    try {
      await moveTask('tasks', row, { status: stage })
    } catch {
      const latest = useUI.getState().boards?.[me.id]
      if (latest?.cards === cards) update({ cards: layout.cards })
    }
  }
  return (
    <DndContext
      sensors={sensors}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      collisionDetection={(args) => {
        const hits = pointerWithin(args)
        const lane = hits.find((hit) => columns.some((s) => s === hit.id))
        if (!lane || !args.pointerCoordinates) return []
        if (columns.some((s) => s === args.active.id)) return [lane]
        if (!admin && lane.id === 'Cancelled') return []
        const y = args.pointerCoordinates.y
        const before = ordered.find((row) => {
          if (row.status !== lane.id) return false
          const rect = args.droppableRects.get(row.id)
          return rect && y < rect.top + rect.height / 2
        })
        return before ? [{ id: before.id }] : [lane]
      }}
      onDragStart={({ active }) =>
        select(rows.find((r) => r.id === active.id) ?? columns.find((s) => s === active.id))
      }
      onDragCancel={() => select(undefined)}
      onDragEnd={({ over, active: source }) => {
        select(undefined)
        if (!active || !over || source.id === over.id) return
        const target = rows.find((r) => r.id === over.id)
        const stage = columns.find((s) => s === (target?.status ?? over.id))
        if (!stage) return
        if (typeof active === 'string') reorder(active, columns.indexOf(stage))
        else void move(active, stage, target?.id)
      }}
    >
      <div className={active ? 'board dragging' : 'board'}>
        {visibleColumns.map((stage) => (
          <Lane
            key={stage}
            stage={stage}
            rows={stage === 'Done' ? done : ordered.filter((r) => r.status === stage)}
            donePage={donePage}
            setDonePage={setDonePage}
            options={options}
            move={move}
            dragging={typeof active === 'string' ? undefined : active}
            collapsed={layout.collapsed.includes(stage)}
            toggle={() =>
              update({
                collapsed: layout.collapsed.includes(stage)
                  ? layout.collapsed.filter((s) => s !== stage)
                  : [...layout.collapsed, stage],
              })
            }
            shift={(by) => {
              const target = visibleColumns[visibleColumns.indexOf(stage) + by]
              if (target) reorder(stage, columns.indexOf(target))
            }}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {active && (
          <div className="ticket boardGhost">
            <GripVertical />
            {typeof active === 'string' ? active : active.title}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
