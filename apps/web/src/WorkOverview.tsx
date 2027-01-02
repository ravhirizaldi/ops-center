import { countText } from './Count'
import { Fragment } from 'react'
import { Alert, Checkbox } from 'antd'
import { ArrowUpRight, Flag, History, ListChecks, NotebookPen, Waypoints } from 'lucide-react'
import { PreviewLink as Link } from './PreviewLink'
import { minutes, people, type Row } from '@ops/shared'
import { Due, Person, Status } from './Collection'
import { Contract, ProjectWork, serviceUsage } from './ProjectSummary'
import { Loading, Retry } from './Feedback'
import { Notes } from './Notes'
import { chronological, duration, enrich, useDaily } from './daily'
import { milestonePath } from './navigation'
import { live, pending, useOps } from './store'
import './workOverview.css'

function Delivery({ row }: { row: Row }) {
  const { data } = useOps()
  const work = data.tasks.filter((t) => t.project === row.id && live(t))
  const open = work.filter(pending)
  const milestones = data.milestones.filter((m) => m.project === row.id && pending(m))
  const upcoming = [...open, ...milestones].sort((a, b) => a.end.localeCompare(b.end))
  return (
    <>
      <section>
        <h2>
          {row.deliveryModel === 'Recurring service' ? 'Service workload' : 'Delivery progress'}
          <Link to="?tab=tasks">
            {countText(work.length - open.length)} of {countText(work.length)} tasks done{' '}
            <ArrowUpRight />
          </Link>
        </h2>
        <ProjectWork row={row} />
      </section>
      <section>
        <h2>
          Open tasks and milestones
          <Link to="?tab=timeline">
            Timeline <ArrowUpRight />
          </Link>
        </h2>
        {!upcoming.length && <span className="muted">No open tasks or milestones.</span>}
        {upcoming.slice(0, 6).map((item) => {
          const task = 'assignee' in item
          return (
            <Link
              key={item.id}
              className="listitem"
              to={task ? `/tasks/${item.id}` : milestonePath(item.project, item.id)}
            >
              {task ? <ListChecks /> : <Flag />}
              <span className="grow">
                {item.title}
                <small>
                  {task ? data.users.find((u) => u.id === item.assignee)?.name : 'Milestone'}
                </small>
              </span>
              <Status value={item.status} />
              <Due row={item} />
            </Link>
          )
        })}
      </section>
    </>
  )
}

function TaskWork({ row }: { row: Row }) {
  const { data, can, move, fmt } = useOps()
  const checklist = row.checklist ?? []
  const dependencies = data.tasks.filter((t) => row.dependencies?.includes(t.id))
  const events = data.schedules
    .filter((e) => e.task === row.id && !e.archived)
    .sort((a, b) => a.start.localeCompare(b.start))
  const query = useDaily({ task: row.id })
  const recent = enrich(query.data ?? [], data)
    .sort((a, b) => chronological(b, a))
    .slice(0, 3)
  return (
    <>
      {!!events.length && (
        <section>
          <h2>Calendar events</h2>
          {events.map((e) => (
            <Link key={e.id} className="listitem" to={'/schedules/' + e.id}>
              <span className="grow">
                {e.title}
                <small>{fmt(e.start)}</small>
              </span>
              <Status value={e.status} />
            </Link>
          ))}
        </section>
      )}
      {!!checklist.length && (
        <section>
          <h2>
            Checklist{' '}
            <small>
              {countText(checklist.filter((c) => c.done).length)} of {countText(checklist.length)} done
            </small>
          </h2>
          {checklist.map((item, i) => (
            <Checkbox
              key={i}
              disabled={row.archived || !can('tasks', row)}
              checked={item.done}
              onChange={(e) =>
                move('tasks', row, {
                  checklist: checklist.map((c, j) => (i === j ? { ...c, done: e.target.checked } : c)),
                }).catch(() => null)
              }
            >
              {item.label}
            </Checkbox>
          ))}
        </section>
      )}
      {!!dependencies.length && (
        <section>
          <h2>Dependencies</h2>
          {dependencies.map((t) => (
            <Link className="listitem" key={t.id} to={'/tasks/' + t.id}>
              <Waypoints />
              <span className="grow">{t.title}</span>
              <Status value={t.status} />
            </Link>
          ))}
        </section>
      )}
      <section>
        <h2>
          Recent work{' '}
          <Link to="?tab=activities">
            All activities <ArrowUpRight />
          </Link>
        </h2>
        {query.error ? (
          <Retry error={query.error} retry={query.refetch} />
        ) : query.isPending ? (
          <Loading compact />
        ) : !recent.length ? (
          <span className="muted">No activities logged for this task yet.</span>
        ) : (
          recent.map((r) => (
            <Link className="listitem" key={r.id} to={'?tab=activities&activity=' + r.id}>
              <NotebookPen />
              <span className="grow">
                {r.title}
                <small>
                  {r.reporter} · {fmt(r.date)}
                </small>
              </span>
              {r.endTime && duration(minutes(r))}
            </Link>
          ))
        )}
      </section>
    </>
  )
}

export function WorkOverview({ row: r, project }: { row: Row; project: boolean }) {
  const { data, fmt, phone } = useOps()
  const peers = r.collaborators?.filter((id) => id !== r.assignee)
  const members = project ? people(r) : []
  const service = r.deliveryModel === 'Recurring service'
  const related = project
    ? data.projects.filter((p) => (service ? p.id === r.originProject : p.originProject === r.id))
    : []
  return (
    <>
      {r.archived && <Alert type="warning" title="Archived" />}
      <div className="workOverview">
        <div className="surface workMain">
          <section>
            <h2>
              {service ? 'Service scope' : project ? 'Project scope' : 'Description'}
              {project && !phone && (
                <Link to="?tab=change+log">
                  <History /> Change log
                </Link>
              )}
            </h2>
            {r.description ? (
              <Notes text={r.description} />
            ) : (
              <span className="muted">No description yet.</span>
            )}
          </section>
          {!!related.length && (
            <section>
              <h2>{service ? 'Originating project' : 'Related services'}</h2>
              {related.map((p) => (
                <Link className="listitem" key={p.id} to={'/projects/' + p.id}>
                  <span className="grow">
                    {p.name}
                    <small>
                      {p.code}
                      {p.poNumber && ` · PO: ${p.poNumber}`}
                    </small>
                  </span>
                  <Status value={p.archived ? 'Archived' : p.status} />
                  <ArrowUpRight />
                </Link>
              ))}
            </section>
          )}
          {project ? <Delivery row={r} /> : <TaskWork row={r} />}
        </div>
        <aside className="surface workFacts">
          <h2>{service ? 'Service details' : project ? 'Project details' : 'Assignment'}</h2>
          <dl>
            {project ? (
              <>
                <dt>{service ? 'Service type' : 'Project type'}</dt>
                <dd>{r.projectType}</dd>
                <dt>Delivery model</dt>
                <dd>{r.deliveryModel}</dd>
              </>
            ) : (
              <>
                <dt>Assignee</dt>
                <dd>
                  <Person id={r.assignee} />
                </dd>
              </>
            )}
            <dt>Start date</dt>
            <dd>{fmt(r.start)}</dd>
            <dt>{project ? 'Target date' : 'Due date'}</dt>
            <dd>
              <Due row={r} />
            </dd>
            {r.actual && (
              <>
                <dt>Completed</dt>
                <dd>{fmt(r.actual)}</dd>
              </>
            )}
            {!project && r.resolvedBy && r.resolvedAt && (
              <>
                <dt>Resolved by</dt>
                <dd>
                  <Person id={r.resolvedBy} /> · {fmt(r.resolvedAt)}
                </dd>
              </>
            )}
            {!project && r.creator && (
              <>
                <dt>Created by</dt>
                <dd>
                  <Person id={r.creator} />
                </dd>
              </>
            )}
            {!!peers?.length && (
              <>
                <dt>Collaborators</dt>
                <dd>
                  {peers.map((id) => (
                    <Person key={id} id={id} />
                  ))}
                </dd>
              </>
            )}
          </dl>
          {project ? (
            <>
              <h2>
                Members <small>{countText(members.length)}</small>
              </h2>
              <dl>
                {members.map((id) => (
                  <Fragment key={id}>
                    <dt>
                      {id === r.owner
                        ? 'PM/PIC'
                        : data.users.find((u) => u.id === id)?.position || 'Member'}
                    </dt>
                    <dd>
                      <Person id={id} />
                    </dd>
                  </Fragment>
                ))}
              </dl>
              <h2>Client and contract</h2>
              <dl>
                <dt>Client</dt>
                <dd>
                  {r.clientId ? <Link to={'/clients/' + r.clientId}>{r.client}</Link> : r.client || '—'}
                </dd>
                <dt>Customer PIC</dt>
                <dd>{r.customerPic || '—'}</dd>
                <dt>Sales channel</dt>
                <dd>{r.salesChannel || '—'}</dd>
                {r.upstreamId && (
                  <>
                    <dt>Upstream</dt>
                    <dd>
                      <Link to={'/upstreams/' + r.upstreamId}>
                        {data.upstreams.find((u) => u.id === r.upstreamId)?.name}
                      </Link>
                    </dd>
                  </>
                )}
                <dt>{service ? 'Service quotation number' : 'Quotation number'}</dt>
                <dd>{r.quotationNumber || '—'}</dd>
                <dt>{service ? 'Service PO number' : 'PO number'}</dt>
                <dd>{r.poNumber || '—'}</dd>
                <dt>Contract period</dt>
                <dd>
                  <Contract row={r} />
                </dd>
                {r.deliveryModel === 'Recurring service' && (
                  <>
                    <dt>Service hours</dt>
                    <dd>{r.serviceHours || '—'}</dd>
                    <dt>Coverage</dt>
                    <dd>{r.coverage?.join(' · ') || '—'}</dd>
                    {r.frequency && (
                      <>
                        <dt>Maintenance frequency</dt>
                        <dd>{r.frequency}</dd>
                      </>
                    )}
                    {r.allocatedHours && (
                      <>
                        <dt>Chargeable / allocated</dt>
                        <dd>{serviceUsage(r)}</dd>
                      </>
                    )}
                  </>
                )}
              </dl>
            </>
          ) : (
            <>
              <h2>Effort</h2>
              <dl>
                <dt>Estimated hours</dt>
                <dd>{r.estimated}</dd>
                <dt>Actual hours</dt>
                <dd>{r.spent}</dd>
                <dt>Progress weight</dt>
                <dd>{r.weight}</dd>
              </dl>
            </>
          )}
        </aside>
      </div>
    </>
  )
}
