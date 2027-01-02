import { lazy, Suspense, useState, useEffect } from 'react'
import { viewOption } from './viewIcons'
import { Navigate, useNavigate, useParams } from 'react-router'
import { PreviewLink as Link } from './PreviewLink'
import { Drawer } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { TeamLog } from './TeamWork'
import { countText } from './Count'
import {
  Alert,
  Button,
  Checkbox,
  Descriptions,
  Empty,
  Input,
  Modal,
  Result,
  Segmented,
  Tabs,
  Tooltip,
} from 'antd'
import { FileDrop } from './FileDrop'
import {
  detailSchema,
  fileSchema,
  kinds,
  labels,
  people,
  type Data,
  type Kind,
  type Row,
} from '@ops/shared'
import './member.css'
import { z } from 'zod'
import { api, dayjs, includes, live, pending, titleOf, useGuard, useOps, currentStatus } from './store'
import { drawerSize, Loading, Retry, useFeedback } from './Feedback'
import {
  ArrowLeft,
  Building2,
  CalendarCheck,
  CalendarClock,
  Repeat2,
  SquareCheck,
  Siren,
  CalendarDays,
  Camera,
  Crop,
  Contact,
  UserRoundCheck,
  ShieldCheck,
  Search,
  MapPin,
  Copy,
  ChartGantt,
  Check,
  ChevronRight,
  Download,
  Ellipsis,
  FileText,
  FolderKanban,
  History,
  ListChecks,
  MessageSquare,
  NotebookPen,
  Paperclip,
  PanelsTopLeft,
  Plus,
  Send,
  Trash2,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { directoryPath, directoryTabs, milestonePath, usePageURL } from './navigation'
import { Notes, TextBox } from './Notes'
import { FileLabel } from './FileLabel'
import { LabShortcut } from './LabShortcut'
import {
  Actions,
  Collection,
  CompanyLogo,
  Due,
  GridTable,
  MemberAvatar,
  Person,
  Priority,
  Status,
  TaskStatus,
} from './Collection'
import { Feed } from './Feed'
import { Password } from './Password'
import { WorkOverview } from './WorkOverview'
import { Contract, ProjectWork, serviceUsage } from './ProjectSummary'
import { duration, eventFields, useDaily } from './daily'
import './dutyBrief.css'
import './workOrbit.css'
import { EventOverview, EventWhen } from './EventOverview'
import { MeetingRooms } from './MeetingRooms'
import { PhoneSheet, Popconfirm } from './Pickers'
import { PhoneAdd } from './PhoneWeek'
const tabIcons: Record<string, LucideIcon> = {
  Overview: PanelsTopLeft,
  Activities: NotebookPen,
  MoM: NotebookPen,
  Tasks: ListChecks,
  Projects: FolderKanban,
  Timeline: ChartGantt,
  Members: Users,
  Schedule: CalendarDays,
  Comments: MessageSquare,
  Discussion: MessageSquare,
  Documents: FileText,
  Alerts: Siren,
  Files: Paperclip,
  'Change log': History,
}
const Documents = lazy(() => import('./Documents'))
const Alerts = lazy(() => import('./Alerts'))
const Activities = lazy(() => import('./Activities'))
const Preview = lazy(() => import('./Preview'))
const ImageCrop = lazy(() => import('./Logo').then((m) => ({ default: m.ImageCrop })))
const Timeline = lazy(() => import('./Gantt'))
const PhoneTimeline = lazy(() => import('./PhoneTimeline'))

function sectionLabel(key: string, counts?: Record<string, number>) {
  const count = counts?.[key]
  if (!count) return key
  const title = `${count.toLocaleString('en')} ${key === 'Alerts' ? 'active alerts' : key.toLowerCase()}`
  return (
    <span className="sectionLabel">
      {key}
      <span
        className={key === 'Alerts' && count ? 'sectionCount activeAlerts' : 'sectionCount'}
        title={title}
      >
        {countText(count)}
      </span>
    </span>
  )
}

function PhoneSections({
  counts,
  items,
  activeKey,
  onChange,
}: {
  items: Record<string, React.ReactNode>
  counts?: Record<string, number>
  activeKey: string
  onChange: (key: string) => void
}) {
  const keys = Object.keys(items)
  const visible = keys.length > 4 ? keys.slice(0, 3) : keys
  const more = keys.slice(visible.length)
  const secondary = more.includes(activeKey)
  return (
    <div className="detailTabs">
      {keys.length > 1 && (
        <nav className="phoneSections" aria-label="Record sections">
          {visible.map((key) => {
            const Icon = tabIcons[key]
            return (
              <button
                key={key}
                aria-current={key === activeKey ? 'page' : undefined}
                onClick={() => onChange(key)}
              >
                <span className="phoneSectionIcon">
                  <Icon aria-hidden />
                  {counts?.[key] !== undefined && (
                    <span className="sectionCount" title={counts[key].toLocaleString('en')}>
                      {countText(counts[key])}
                    </span>
                  )}
                </span>
                {key}
              </button>
            )
          })}
          {!!more.length && (
            <PhoneSheet
              title="More sections"
              trigger={
                <button aria-current={secondary ? 'page' : undefined}>
                  <Ellipsis aria-hidden />
                  More
                </button>
              }
            >
              {(close) => (
                <div className="phoneOptions">
                  {more.map((key) => {
                    const Icon = tabIcons[key]
                    return (
                      <Button
                        key={key}
                        type="text"
                        icon={<Icon />}
                        aria-pressed={key === activeKey}
                        onClick={() => {
                          close()
                          if (key !== activeKey) onChange(key)
                        }}
                      >
                        {sectionLabel(key, counts)}
                        {key === activeKey && <Check aria-hidden />}
                      </Button>
                    )
                  })}
                </div>
              )}
            </PhoneSheet>
          )}
        </nav>
      )}
      {secondary && activeKey !== 'Documents' && <h2 className="phoneSectionTitle">{activeKey}</h2>}
      <div key={activeKey} className="page">
        <Suspense fallback={<Loading />}>{items[activeKey]}</Suspense>
      </div>
    </div>
  )
}
function Thread({ kind, row, files = false }: { kind: Kind; row: Row; files?: boolean }) {
  const { run, name, fmt, can, admin, me, settings, mobile, data: workspace } = useOps()
  const [posting, post] = useState(false)
  const [cropSource, cropPhoto] = useState<File | string>()
  const [text, set] = useState('')
  const url = usePageURL()
  const { file, preview } = url
  const photo = kind === 'users'
  const page = photo ? url.number('photo') : url.page
  const go = (n: number) => url.update(photo ? { photo: n } : { page: n })
  useGuard(!!text)
  const path = kind + '/' + row.id
  const section = files ? 'files' : 'discussion'
  function upload(file: File) {
    const input = new FormData()
    input.append('file', file)
    post(true)
    void run(() => api(path + '/files', 'POST', input), photo ? 'Profile photo updated' : 'Uploaded')
      .then(() => {
        if (page !== 1) go(1)
      })
      .catch(() => {})
      .finally(() => post(false))
  }
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['details', path, page, section],
    queryFn: async () =>
      z
        .object({ comments: detailSchema.array(), files: fileSchema.array(), more: z.boolean() })
        .parse(await api(`${path}/details?page=${page}&section=${section}${photo ? '&limit=6' : ''}`)),
  })
  const writable = !row.archived && (can(kind, row) || (kind === 'users' && me.id === row.id))
  if (isPending) return <Loading />
  if (error) return <Retry error={error} retry={refetch} />
  const selected = data.files.find((f) => f.id === file)
  const members = new Map(workspace.users.map((u) => [u.username.toLowerCase(), u.id]))
  async function submitComment() {
    if (posting || !text.trim() || text.length > 4000) return
    post(true)
    const ok = await run(() => api(path + '/comments', 'POST', { text }), 'Comment posted').catch(
      () => null,
    )
    post(false)
    if (ok) {
      set('')
      if (page !== 1) go(1)
    }
  }
  return (
    <div
      className={
        photo ? 'profilePhotos' : files ? 'surface scroll recordFiles' : 'surface commentThread'
      }
    >
      {files ? (
        <>
          {writable && settings.enableUploads && (
            <FileDrop
              label={photo ? 'Upload avatar' : 'Upload file'}
              busy={posting}
              image={photo}
              onFile={photo ? cropPhoto : upload}
            />
          )}
          {cropSource && (
            <Suspense fallback={<Loading floating />}>
              <ImageCrop
                avatar
                source={cropSource}
                title="Crop profile photo"
                save={upload}
                close={() => cropPhoto(undefined)}
              />
            </Suspense>
          )}
          {photo && !!data.files.length && <h3>Photo library</h3>}
          <div className={photo ? 'photoLibrary' : 'threadFileList'}>
            {data.files.map((f) => (
              <div
                className={photo ? 'photoTile' : 'line'}
                key={f.id}
                data-current={photo && row.avatar === f.id}
              >
                <button
                  className="plain link fileOpen"
                  aria-label={f.name}
                  onClick={() => preview(f.id)}
                >
                  {photo ? (
                    <>
                      <img src={`/api/files/${f.id}?thumbnail=1`} alt="" />
                      <span title={f.name}>{f.name}</span>
                    </>
                  ) : (
                    <FileLabel file={f} />
                  )}
                </button>
                <small>
                  {name(f.actor)} · {Math.ceil(f.size / 1024)} KB · {fmt(f.createdAt)}
                </small>
                {photo &&
                  (row.avatar === f.id ? (
                    <span className="photoActive">
                      <Check /> Current
                    </span>
                  ) : (
                    writable && (
                      <Button
                        type="primary"
                        disabled={posting}
                        onClick={async () => {
                          post(true)
                          try {
                            await run(
                              () => api(path + '/avatar', 'PUT', { photo: f.id, version: row.version }),
                              'Profile photo updated',
                            ).catch(() => null)
                          } finally {
                            post(false)
                          }
                        }}
                      >
                        Use photo
                      </Button>
                    )
                  ))}
                {photo && writable && settings.enableUploads && (
                  <Button
                    type="text"
                    disabled={posting}
                    icon={<Crop />}
                    aria-label={'Crop ' + f.name}
                    title="Crop photo"
                    onClick={() => cropPhoto(`/api/files/${f.id}?preview=1`)}
                  />
                )}
                {photo || mobile ? (
                  <Button
                    type="text"
                    icon={<Download />}
                    aria-label={'Download ' + f.name}
                    href={'/api/files/' + f.id}
                    download={f.name}
                  />
                ) : (
                  <a href={'/api/files/' + f.id}>Download</a>
                )}
                {writable && (admin || me.id === f.actor) && (
                  <Popconfirm
                    danger
                    title={photo ? 'Remove photo?' : 'Remove file?'}
                    description={f.name}
                    onConfirm={() =>
                      run(() => api('files/' + f.id, 'DELETE'), 'File removed').catch(() => null)
                    }
                  >
                    {photo || mobile ? (
                      <Button danger type="text" icon={<Trash2 />} aria-label={'Remove ' + f.name} />
                    ) : (
                      <Button danger type="text">
                        Remove
                      </Button>
                    )}
                  </Popconfirm>
                )}
              </div>
            ))}
          </div>
          {!photo && !data.files.length && (
            <Empty description="No files" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          )}
          {selected && (
            <Suspense fallback={<Loading floating />}>
              <Preview
                doc={{
                  ...selected,
                  title: selected.name,
                  category:
                    kind === 'users' ? 'Avatar' : kind === 'schedules' ? 'Event file' : 'Task file',
                  version: 1,
                  description: '',
                  updatedAt: selected.createdAt,
                }}
                gallery={data.files}
                close={() => preview()}
              />
            </Suspense>
          )}
        </>
      ) : (
        <>
          {!row.archived && (
            <div className="commentComposer">
              <Link to={`/users/${me.id}`} aria-label="My profile">
                <MemberAvatar user={workspace.users.find((u) => u.id === me.id) ?? me} size={38} />
              </Link>
              <TextBox
                label="Comment"
                comment
                value={text}
                disabled={posting}
                onChange={set}
                action={
                  <Button
                    className="commentPost"
                    type="primary"
                    shape="round"
                    icon={<Send />}
                    loading={posting}
                    disabled={!text.trim() || text.length > 4000}
                    onClick={submitComment}
                  >
                    Post
                  </Button>
                }
              />
            </div>
          )}
          {data.comments.map((r) => {
            const author = workspace.users.find((u) => u.id === r.actor)
            const profile = `/users/${r.actor}`
            return (
              <article className="commentEntry" key={r.id}>
                <Link to={profile} aria-label={`Profile of ${name(r.actor)}`}>
                  <MemberAvatar user={author ?? { id: r.actor, name: name(r.actor) }} size={38} />
                </Link>
                <div className="commentContent">
                  <header>
                    <Link to={profile}>{name(r.actor)}</Link>
                    {author && <span>@{author.username}</span>}
                    <time dateTime={r.createdAt}>{fmt(r.createdAt)}</time>
                  </header>
                  <Notes text={r.text} members={members} />
                </div>
              </article>
            )
          })}
          {!data.comments.length && (
            <Empty description="No comments" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          )}
        </>
      )}
      <div className="row">
        {page > 1 && <Button onClick={() => go(page - 1)}>Previous</Button>}
        {data.more && <Button onClick={() => go(page + 1)}>More</Button>}
      </div>
    </div>
  )
}
function memberWork(data: Data, id: string, now: string) {
  const assigned = (v: Row) => people(v).includes(id) && live(v)
  const projects = data.projects.filter((p) => assigned(p) && pending(p))
  const tasks = data.tasks.filter(assigned)
  const events = data.schedules
    .filter((s) => assigned(s) && s.end > now)
    .sort((a, b) => a.start.localeCompare(b.start))
  return { projects, tasks, events }
}

function MemberHeader({ row, children }: { row: Row; children?: React.ReactNode }) {
  const { data, now, settings, me, admin, mobile } = useOps()
  const url = usePageURL()
  const Title = children ? 'h1' : 'h2'
  const avatar = <MemberAvatar user={row} size={children && mobile ? 78 : 48} />
  const location = row.archived
    ? 'Deleted user'
    : row.active
      ? currentStatus(data, row.id, now, settings)
      : 'Inactive'
  return (
    <header className="memberHeader">
      <div className={children && !mobile ? 'memberSky workOrbit' : 'memberSky'}>
        <div className="memberPhoto">
          {children ? (
            <button
              className="plain photoButton"
              aria-label="Profile photo"
              title="Profile photo"
              onClick={() => url.update({ photo: 1 })}
            >
              {avatar}
              {!row.archived && (admin || row.id === me.id) && settings.enableUploads && <Camera />}
            </button>
          ) : (
            avatar
          )}
        </div>
        <div>
          <small>@{row.username}</small>
          <Title>{row.name}</Title>
          <span>{row.position || 'Position not set'}</span>
        </div>
        {children && <img className="memberPilot" src="/orbi-pilot.svg" alt="" />}
      </div>
      <div className="memberStrip">
        <span>
          <MapPin />
          {location}
        </span>
        {row.archived && <small>Retained for project history</small>}
        {children && <div className="memberActions">{children}</div>}
      </div>
    </header>
  )
}

function Profile({
  row,
  work,
  dismiss,
}: {
  row: Row
  work: ReturnType<typeof memberWork>
  dismiss?: () => void
}) {
  const { data, fmt, today, now } = useOps()
  const message = useFeedback()
  const tasks = work.tasks.filter(pending).sort((a, b) => a.end.localeCompare(b.end))
  const groups: [string, string, Kind, Row[]][] = [
    ['Projects', 'Active projects', 'projects', work.projects],
    ['Tasks', 'Open tasks', 'tasks', tasks],
    ['Schedule', 'Upcoming events', 'schedules', work.events],
  ]
  const contact = row.contact?.trim()
  return (
    <div className="memberOverview">
      <section className="memberInfo">
        <h2>Profile details</h2>
        <dl>
          <dt>
            <Users />
            Team
          </dt>
          <dd>{data.teams.find((t) => t.id === row.team)?.name || 'Unassigned'}</dd>
          <dt>
            <UserRoundCheck />
            Reports to
          </dt>
          <dd>{row.superior ? <Person id={row.superior} /> : 'Unassigned'}</dd>
          <dt>
            <Contact />
            Contact
          </dt>
          <dd className="memberContact">
            {!contact ? (
              'Not set'
            ) : (
              <>
                {/^[^\s@?]+@[^\s@?]+$/.test(contact) ? (
                  <a href={`mailto:${contact}`}>{contact}</a>
                ) : (
                  <span>{contact}</span>
                )}
                <Button
                  type="text"
                  size="small"
                  icon={<Copy />}
                  aria-label="Copy contact"
                  title="Copy contact"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(contact)
                      message.success('Contact copied')
                    } catch {
                      message.error('Could not copy contact')
                    }
                  }}
                />
              </>
            )}
          </dd>
          <dt>
            <ShieldCheck />
            Access
          </dt>
          <dd>
            {row.role} · {row.archived ? 'Deleted user' : row.active ? 'Active' : 'Inactive'}
          </dd>
        </dl>
      </section>
      <section className="memberWork">
        <h2>Current work</h2>
        {groups.map(([tab, label, kind, rows]) => {
          const Icon = tabIcons[tab]
          const next = rows[0]
          return (
            <div className="memberGroup" key={tab} data-kind={kind}>
              <Link to={`/users/${row.id}?tab=${tab.toLowerCase()}`} onClick={dismiss}>
                <Icon />
                <span>{label}</span>
                <strong>{countText(rows.length)}</strong>
                <ChevronRight />
              </Link>
              {next && (
                <Link className="memberNext" to={`/${kind}/${next.id}`}>
                  <span>{titleOf(next)}</span>
                  {kind === 'tasks' ? (
                    <small className={next.end! < today ? 'late' : ''}>Due {fmt(next.end)}</small>
                  ) : kind === 'schedules' ? (
                    <small>{includes(next, now) ? 'Now' : fmt(next.start)}</small>
                  ) : (
                    <small>{next.code}</small>
                  )}
                </Link>
              )}
            </div>
          )
        })}
      </section>
    </div>
  )
}
export function PreviewBody({ kind, row, dismiss }: { kind: Kind; row?: Row; dismiss: () => void }) {
  const { data, now } = useOps()
  return row && kind === 'users' ? (
    <div className="memberPreview">
      <MemberHeader row={row} />
      <Profile row={row} work={memberWork(data, row.id, now)} dismiss={dismiss} />
    </div>
  ) : row && (kind === 'availability' || kind === 'standby') ? (
    <DutyBrief row={row} />
  ) : row && kind === 'projects' ? (
    <ProjectPreview row={row} />
  ) : row && kind === 'tasks' ? (
    <TaskPreview row={row} />
  ) : row && kind === 'schedules' ? (
    <EventPreview row={row} dismiss={dismiss} />
  ) : row ? (
    <DirectoryPreview row={row} kind={kind} />
  ) : (
    <Result status="404" title="Record not found" />
  )
}
function EventPreview({ row, dismiss }: { row: Row; dismiss: () => void }) {
  const { data } = useOps()
  const navigate = useNavigate()
  const task = data.tasks.find((t) => t.id === row.task)
  const participants = people(row).filter((id) => id !== row.organizer)
  const dispatch = row.type === 'Onsite Visit' && !people(row).includes(row.organizer!)
  return (
    <div className="projectBrief">
      <header>
        <strong className="briefKind">
          <CalendarDays />
          {row.type}
        </strong>
        <h2>{row.title}</h2>
        {row.project && <ProjectReference id={row.project} />}
      </header>
      <section>
        <EventWhen event={row} />
        <Button
          icon={<NotebookPen />}
          onClick={() => {
            dismiss()
            navigate(`/schedules/${row.id}/minutes`, { state: { minutesFrom: 'preview' } })
          }}
        >
          Minutes of Meeting
        </Button>
        <MeetingRooms value={row.meetingLinks} />
        {task && (
          <Link className="briefTask" to={'/tasks/' + task.id}>
            <ListChecks />
            <span>{task.title}</span>
            <small>Task</small>
            <ChevronRight />
          </Link>
        )}
        {row.description && <Notes text={row.description} />}
      </section>
      <section>
        <h3>{dispatch ? 'Organizer · not attending' : 'Organizer'}</h3>
        <Person id={row.organizer} />
        {!!participants.length && (
          <>
            <h3>{dispatch ? 'Participants' : 'Other participants'}</h3>
            <div className="tags">
              {participants.map((id) => (
                <Person key={id} id={id} />
              ))}
            </div>
          </>
        )}
        {row.creator && row.creator !== row.organizer && (
          <div className="tags">
            Created by <Person id={row.creator} />
          </div>
        )}
      </section>
    </div>
  )
}

function ProjectReference({ id }: { id: string }) {
  const { data, project } = useOps()
  const parent = data.projects.find((p) => p.id === id)
  const service = parent?.deliveryModel === 'Recurring service'
  return (
    <Link className="briefParent" data-service={service} to={`/projects/${id}`}>
      {service ? <Repeat2 /> : <FolderKanban />}
      <span>
        <small>
          {service ? 'Service' : 'Project'}
          {parent?.code && ` · ${parent.code}`}
        </small>
        {project(id)}
      </span>
      <ChevronRight />
    </Link>
  )
}

function DirectoryPreview({ row, kind }: { row: Row; kind: Kind }) {
  const { data, fmt } = useOps()
  const members = kind === 'teams' ? data.users.filter((u) => u.team === row.id && u.active) : []
  return (
    <div className="projectBrief">
      <header>
        {row.logo && <CompanyLogo logo={row.logo} size={44} />}
        <div className="tags">
          <strong>{labels[kind]}</strong>
          {(row.archived || row.status) && <Status value={row.archived ? 'Archived' : row.status} />}
        </div>
        <h2>{titleOf(row)}</h2>
        {row.project && <ProjectReference id={row.project} />}
      </header>
      {row.end && (
        <section>
          <h3>Target date</h3>
          {fmt(row.end)}
        </section>
      )}
      {kind === 'teams' && (
        <section>
          <h3>Active members · {countText(members.length)}</h3>
          <div className="tags">
            {members.map((u) => (
              <Person key={u.id} id={u.id} />
            ))}
          </div>
        </section>
      )}
      {(row.contactPerson || row.email || row.phone || row.address) && (
        <section>
          <h3>Contact</h3>
          {row.contactPerson}
          {row.email && <a href={'mailto:' + row.email}>{row.email}</a>}
          {row.phone && <a href={'tel:' + row.phone}>{row.phone}</a>}
          {row.address && <div>{row.address}</div>}
        </section>
      )}
      {row.notes && (
        <section>
          <h3>Notes</h3>
          <Notes text={row.notes} />
        </section>
      )}
      {row.creator && (
        <section>
          <div className="tags">
            Created by <Person id={row.creator} />
          </div>
        </section>
      )}
    </div>
  )
}

function TaskPreview({ row }: { row: Row }) {
  const { fmt } = useOps()
  const steps = row.checklist ?? []
  return (
    <div className="projectBrief">
      <header>
        <div className="tags">
          <strong className="briefKind">
            <SquareCheck />
            {row.project ? 'Task' : 'Independent task'}
          </strong>
          {row.archived ? <Status value="Archived" /> : <TaskStatus row={row} />}
          <Priority row={row} />
        </div>
        <h2>{row.title}</h2>
        {row.project && <ProjectReference id={row.project} />}
      </header>
      <section>
        <div className="briefDates">
          <div>
            <small>
              <CalendarDays /> Start
            </small>
            {fmt(row.start)}
          </div>
          <div>
            <small>
              <CalendarClock /> Due
            </small>
            <Due row={row} />
          </div>
          {row.actual && (
            <div>
              <small>
                <CalendarCheck /> Completed
              </small>
              {fmt(row.actual)}
            </div>
          )}
          {!!steps.length && (
            <div>
              <small>
                <ListChecks /> Checklist
              </small>
              {steps.filter((s) => s.done).length} of {steps.length}
            </div>
          )}
        </div>
        {row.description && <Notes text={row.description} />}
      </section>
      <section>
        <h3 className="briefKind">
          <UserRoundCheck /> Assignee
        </h3>
        <Person id={row.assignee} />
        {!!row.collaborators?.length && (
          <>
            <h3>Collaborators</h3>
            <div className="tags">
              {row.collaborators.map((id) => (
                <Person key={id} id={id} />
              ))}
            </div>
          </>
        )}
        {row.resolvedBy && (
          <div className="tags">
            Resolved by <Person id={row.resolvedBy} /> {fmt(row.resolvedAt)}
          </div>
        )}
        {row.creator && row.creator !== row.assignee && (
          <div className="tags">
            Created by <Person id={row.creator} />
          </div>
        )}
      </section>
      {(!!row.estimated || !!row.spent || row.weight !== 1) && (
        <section>
          <h3>Effort</h3>
          <div className="line">
            {!!row.estimated && <span>Estimated · {row.estimated} h</span>}
            {!!row.spent && <span>Actual · {row.spent} h</span>}
            {row.weight !== 1 && <span>Progress weight · {row.weight}</span>}
          </div>
        </section>
      )}
    </div>
  )
}
function ProjectPreview({ row }: { row: Row }) {
  const { data, fmt, today } = useOps()
  const service = row.deliveryModel === 'Recurring service'
  const tasks = data.tasks
    .filter((t) => t.project === row.id && pending(t))
    .sort((a, b) => a.end.localeCompare(b.end))
  const members = people(row).filter((id) => id !== row.owner)
  const client = data.clients.find((c) => c.id === row.clientId)
  const upstream = data.upstreams.find((c) => c.id === row.upstreamId)
  return (
    <div className="projectBrief" data-service={service}>
      <header>
        <div className="tags">
          <strong className="briefKind">
            {service ? <Repeat2 /> : <FolderKanban />}
            {service ? 'Service' : 'Project'} · {row.code}
          </strong>
          <Status value={row.archived ? 'Archived' : row.status} />
        </div>
        <h2>{titleOf(row)}</h2>
        {client ? (
          <Link className="briefParent" to={'/clients/' + client.id}>
            <Building2 />
            <span>
              <small>Client</small>
              {client.name}
            </span>
            <ChevronRight />
          </Link>
        ) : (
          row.client && (
            <span className="briefKind">
              <Building2 /> Client · {row.client}
            </span>
          )
        )}
      </header>
      <section>
        <div className="line">
          <h3>{service ? 'Service usage' : 'Task progress'}</h3>
          {service && row.allocatedHours ? serviceUsage(row) : <span>{tasks.length} open</span>}
        </div>
        <ProjectWork row={row} />
        <div className="briefDates">
          <div>
            <small>Start</small>
            {row.start ? fmt(row.start) : '—'}
          </div>
          <div>
            <small>Target</small>
            {row.end ? fmt(row.end) : '—'}
          </div>
          {row.priority && (
            <div>
              <small>Priority</small>
              <Status value={row.priority} />
            </div>
          )}
        </div>
        {(row.contractStart || row.contractEnd) && (
          <div className="tags">
            Contract <Contract row={row} />
          </div>
        )}
      </section>
      {!!tasks.length && (
        <section>
          <h3>Next tasks</h3>
          {tasks.slice(0, 3).map((t) => (
            <Link key={t.id} className="briefTask" to={'/tasks/' + t.id}>
              <ListChecks />
              <span>{titleOf(t)}</span>
              <small className={t.end < today ? 'late' : ''}>{fmt(t.end)}</small>
              <ChevronRight />
            </Link>
          ))}
        </section>
      )}
      <section>
        <h3>{service ? 'Service manager' : 'Project owner'}</h3>
        <Person id={row.owner} />
        {!!members.length && (
          <>
            <h3>Team</h3>
            <div className="tags">
              {members.map((id) => (
                <Person key={id} id={id} />
              ))}
            </div>
          </>
        )}
      </section>
      <section>
        <h3>About</h3>
        <div className="tags">
          {[row.projectType, row.salesChannel].filter(Boolean).join(' · ')}
          {upstream && <Link to={'/upstreams/' + upstream.id}>{upstream.name}</Link>}
        </div>
        <Notes text={row.description || row.notes} />
        <details className="briefMetadata">
          <summary>Contract & project details</summary>
          <Overview row={row} preview />
        </details>
      </section>
    </div>
  )
}
function DutyBrief({ row }: { row: Row }) {
  const { data, fmt, settings, open, name, project } = useOps()
  const member = data.users.find((u) => u.id === row.member)
  const start = dayjs(row.start).tz(settings.timezone)
  const end = dayjs(row.end).tz(settings.timezone)
  const sameDay = start.isSame(end, 'day')
  const away = ['Leave', 'Sick', 'Off Duty'].includes(row.status ?? '')
  return (
    <section className="dutyBrief" data-away={away}>
      <header>
        <button className="plain" onClick={() => row.member && open('users', row.member)}>
          {member && <MemberAvatar user={member} size={52} />}
          <span>
            <strong>{name(row.member)}</strong>
            <small>{row.status || row.category}</small>
          </span>
        </button>
        {away && <img src="/orbi-rest.svg" alt="" />}
      </header>
      {row.archived && <Alert type="warning" title="Archived" />}
      <div className="dutyInterval">
        <div>
          <CalendarDays aria-hidden />
          {sameDay ? `${start.format('dddd')}, ${fmt(row.start, 'date')}` : 'Schedule'}
          <strong>{duration(end.diff(start, 'minute'))}</strong>
        </div>
        <div>
          <time dateTime={row.start}>
            <small>Start</small>
            <b>{fmt(row.start, 'time')}</b>
            {!sameDay && fmt(row.start, 'date')}
          </time>
          <span aria-hidden />
          <time dateTime={row.end}>
            <small>End</small>
            <b>{fmt(row.end, 'time')}</b>
            {!sameDay && fmt(row.end, 'date')}
          </time>
        </div>
        <small>{settings.timezone}</small>
      </div>
      {(row.location || row.area || row.project || row.client || row.backup) && (
        <dl>
          {(row.location || row.area) && (
            <>
              <dt>{row.area ? 'Area' : 'Location'}</dt>
              <dd>{row.location || row.area}</dd>
            </>
          )}
          {row.client && (
            <>
              <dt>Client</dt>
              <dd>{row.client}</dd>
            </>
          )}
          {row.project && (
            <>
              <dt>Project</dt>
              <dd>
                <Link to={`/projects/${row.project}`}>{project(row.project)}</Link>
              </dd>
            </>
          )}
          {row.backup && (
            <>
              <dt>Backup</dt>
              <dd>
                <Person id={row.backup} />
              </dd>
            </>
          )}
        </dl>
      )}
      {row.notes && (
        <div className="dutyNote">
          <h3>
            <NotebookPen aria-hidden /> Notes
          </h3>
          <Notes text={row.notes} />
        </div>
      )}
      {row.creator && (
        <footer>
          Created by <Person id={row.creator} />
        </footer>
      )}
    </section>
  )
}
function Overview({ row: r, preview = false }: { row: Row; preview?: boolean }) {
  const { data, fmt, open, project } = useOps()
  const personKeys = ['creator', 'owner', 'organizer', 'assignee', 'backup', 'member', 'superior']
  const fields = Object.entries(r).filter(
    ([k, v]) =>
      v != null &&
      v !== '' &&
      !(
        preview &&
        [
          'name',
          'title',
          'usedMinutes',
          'start',
          'end',
          'priority',
          'code',
          'status',
          'contractStart',
          'contractEnd',
          'client',
          'clientId',
          'projectType',
          'salesChannel',
          'owner',
        ].includes(k)
      ) &&
      !(preview && k === 'upstreamId' && data.upstreams.some((u) => u.id === r.upstreamId)) &&
      !(k === 'client' && r.clientId) &&
      ![
        'avatar',
        'logo',
        'promotedTo',
        'id',
        'version',
        'description',
        'notes',
        'minutes',
        'archived',
      ].includes(k) &&
      !Array.isArray(v),
  )
  const items = fields.map(([key, v]) => ({
    key,
    label:
      key === 'poNumber'
        ? 'PO number'
        : key === 'customerPic'
          ? 'Customer PIC'
          : key[0].toUpperCase() +
            key
              .slice(1)
              .replace(/Id$/, '')
              .replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase()),
    children:
      typeof v === 'boolean' ? (
        v ? (
          'Yes'
        ) : (
          'No'
        )
      ) : typeof v !== 'string' ? (
        String(v)
      ) : personKeys.includes(key) ? (
        <Person id={v} />
      ) : key === 'clientId' ? (
        <Link to={'/clients/' + v}>{data.clients.find((c) => c.id === v)?.name ?? '—'}</Link>
      ) : key === 'upstreamId' ? (
        <Link to={'/upstreams/' + v}>{data.upstreams.find((c) => c.id === v)?.name ?? '—'}</Link>
      ) : key === 'originProject' ? (
        project(v)
      ) : key === 'team' ? (
        data.teams.find((t) => t.id === v)?.name
      ) : key === 'project' ? (
        <button className="plain link" onClick={() => open('projects', v)}>
          {project(v)}
        </button>
      ) : key === 'task' ? (
        <button className="plain link" onClick={() => open('tasks', v)}>
          {data.tasks.find((t) => t.id === v)?.title}
        </button>
      ) : ['start', 'end', 'actual', 'contractStart', 'contractEnd'].includes(key) ? (
        fmt(v)
      ) : ['status', 'priority'].includes(key) ? (
        <Status value={v} />
      ) : (
        v
      ),
  }))
  if (preview) {
    const commercial = ['quotationNumber', 'poNumber', 'customerPic', 'upstreamId']
    const service = ['coverage', 'serviceHours', 'frequency', 'allocatedHours']
    if (r.coverage?.length)
      items.push({ key: 'coverage', label: 'Coverage', children: r.coverage.join(', ') })
    return [
      { label: 'Commercial', items: items.filter(({ key }) => commercial.includes(key)) },
      { label: 'Service terms', items: items.filter(({ key }) => service.includes(key)) },
      {
        label: 'Record',
        items: items.filter(({ key }) => !commercial.includes(key) && !service.includes(key)),
      },
    ].map(
      ({ label, items }) =>
        items.length > 0 && (
          <div className="briefMetadataGroup" key={label}>
            <h4>{label}</h4>
            <dl>
              {items.map(({ key, label, children }) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{children}</dd>
                </div>
              ))}
            </dl>
          </div>
        ),
    )
  }
  return (
    <div className="scroll surface">
      {r.archived && (
        <Alert
          type="warning"
          title={r.username ? 'Deleted user · Retained for project history' : 'Archived'}
        />
      )}
      <Descriptions
        size="small"
        bordered
        column={{ xs: 1, sm: 1, md: 2, lg: 2, xl: 3, xxl: 3 }}
        items={items}
      />
      <Notes text={r.description || r.notes} />
      {(r.members || r.participants || r.collaborators) && (
        <div className="tags">
          {people(r).map((id) => (
            <Person key={id} id={id} />
          ))}
        </div>
      )}
    </div>
  )
}
export default function Details() {
  const url = usePageURL()
  const params = useParams(),
    navigate = useNavigate(),
    { data, me, admin, now, logWork, settings, today, edit, can, mobile, phone, fmt } = useOps()
  const k = kinds.find((k) => k === (params.projectId ? 'milestones' : params.kind)),
    r: Row | undefined = k && data[k].find((v) => v.id === params.id)
  const [reset, show] = useState(false)
  const event = k === 'schedules' && data.schedules.find((e) => e.id === r?.id)
  const attendance =
    event && live(event) && event.start <= now && people(event).includes(me.id)
      ? eventFields(event, data, settings, today)
      : undefined
  const logged = useDaily(
    {
      member: me.id,
      event: attendance?.event ?? undefined,
      from: attendance?.date,
      to: attendance?.date,
    },
    !!attendance,
  )
  const initialTab = 'Overview'
  const projectTab = k === 'projects' ? url.params.get('tab') : null
  const { data: projectCounts } = useQuery<Record<string, number>>({
    queryKey: ['project-counts', k, r?.id],
    enabled: k === 'projects' && !!r,
    queryFn: () => api(`projects/${r?.id}/counts`),
    refetchInterval: 60000,
  })
  useEffect(() => {
    if (k === 'users' && url.params.get('tab') === 'onsite duty')
      url.update({ tab: 'schedule', visits: 1 }, true)
    else if (k === 'users' && url.params.get('tab') === 'avatar')
      url.update({ tab: 'overview', photo: url.page, page: '' }, true)
    else if (r && k !== 'milestones' && !url.params.has('tab'))
      url.update({ tab: initialTab.toLowerCase() }, true)
  }, [initialTab, r?.id])
  const relatedMinutes = k === 'projects' || k === 'tasks' || k === 'clients'
  const documents = useQuery<string[]>({
    queryKey: ['minutes', 'index'],
    queryFn: () => api('minutes'),
    enabled: relatedMinutes,
  })
  if (!k || !r) return <Result status="404" title="Record not found" />
  if (k === 'milestones') return <Navigate replace to={milestonePath(r.project, r.id)} />
  const ids = new Set(documents.data)
  const meetings = relatedMinutes
    ? data.schedules
        .filter((e) => {
          if (e.archived || !(e.minutes || ids.has(e.id))) return false
          if (k === 'tasks') return e.task === r.id
          const project = e.project ?? data.tasks.find((t) => t.id === e.task)?.project
          return k === 'projects'
            ? project === r.id
            : data.projects.some((p) => p.id === project && p.clientId === r.id)
        })
        .sort((a, b) => b.start.localeCompare(a.start))
    : []
  const counts = relatedMinutes ? { ...projectCounts, MoM: meetings.length } : projectCounts
  if (phone && projectTab === 'alerts') {
    const filters = new URLSearchParams(url.params)
    filters.delete('tab')
    filters.set('project', r.id)
    if (filters.get('view') !== 'history') filters.delete('view')
    return <Navigate replace to={'/alerts?' + filters} />
  }
  if (projectTab === 'schedule') {
    const filters = new URLSearchParams(url.params)
    filters.delete('tab')
    filters.set('project', r.id)
    return <Navigate replace to={`/schedules?${filters}`} />
  }
  const [query, search] = url.field('q')
  const personal = (key: Kind, rows: Row[], filter?: React.ReactNode) => {
    const term = query.trim().toLowerCase()
    const filtered =
      k === 'users' && term
        ? rows.filter((v) =>
            [
              titleOf(v),
              v.code,
              v.status,
              v.location,
              v.client,
              v.project && data.projects.find((p) => p.id === v.project)?.name,
            ].some((value) => value?.toLowerCase().includes(term)),
          )
        : rows
    const label =
      key === 'schedules' ? 'Upcoming events' : key === 'projects' ? 'Active projects' : 'Tasks'
    return (
      <div className={k === 'users' ? 'memberRecords' : mobile ? undefined : 'surface scroll flush'}>
        {k === 'users' && (
          <header>
            <h2>
              {key === 'tasks' ? (
                <ListChecks />
              ) : key === 'schedules' ? (
                <CalendarDays />
              ) : (
                <FolderKanban />
              )}
              {label} <span className="sectionCount">{filtered.length}</span>
            </h2>
            {filter}
            <Input
              allowClear
              prefix={<Search />}
              placeholder={'Search ' + label.toLowerCase()}
              aria-label={'Search ' + label.toLowerCase()}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </header>
        )}
        {k === 'users' && !filtered.length ? (
          <div className="memberEmpty">
            <img src="/quiet-orbit.svg" alt="" />
            <strong>{term ? 'No matches found' : `No ${label.toLowerCase()}`}</strong>
            {term && (
              <Button type="link" onClick={() => search('')}>
                Clear search
              </Button>
            )}
          </div>
        ) : (
          <GridTable kind={key} rows={filtered} profileWork={k === 'users' && key !== 'projects'} />
        )}
      </div>
    )
  }
  const work = k === 'projects' || k === 'tasks'
  const profile = k === 'users'
  const mascot = {
    projects: r.deliveryModel === 'Recurring service' ? 'service' : 'survey',
    tasks: 'logbook',
    schedules: 'clock',
    milestones: 'clock',
    availability: 'pilot',
    standby: 'pilot',
    users: 'directory',
    clients: 'directory',
    upstreams: 'directory',
    teams: 'directory',
  }[k]
  const items: Record<string, React.ReactNode> = {
    Overview:
      k === 'schedules' ? (
        <EventOverview key={r.id} event={data.schedules.find((e) => e.id === r.id)!} />
      ) : k === 'availability' || k === 'standby' ? (
        <DutyBrief row={r} />
      ) : work ? (
        <>
          {phone && k === 'projects' && !!counts?.Alerts && (
            <Link className="projectAlertLink" to={`/alerts?project=${r.id}`}>
              <Siren /> {countText(counts.Alerts)} active {counts.Alerts === 1 ? 'alert' : 'alerts'}{' '}
              <ChevronRight />
            </Link>
          )}
          <WorkOverview row={r} project={k === 'projects'} />
        </>
      ) : (
        <Overview row={r} />
      ),
  }
  if (k === 'clients' || k === 'upstreams')
    items.Projects = personal(
      'projects',
      data.projects.filter((p) => p[k === 'clients' ? 'clientId' : 'upstreamId'] === r.id),
    )
  if (k === 'tasks' || k === 'projects' || k === 'schedules')
    items.Activities = (
      <Activities
        view="related"
        project={k === 'projects' ? r.id : undefined}
        task={k === 'tasks' ? r.id : undefined}
        event={k === 'schedules' ? r.id : undefined}
      />
    )
  if (k === 'projects') {
    items.Tasks = <Collection kind="tasks" projectId={r.id} />
    if (!phone) items.Alerts = <Alerts scope={r.id} />
    const milestones = projectTab === 'milestones'
    const chart = mobile ? 'Agenda' : 'Gantt'
    const switcher = (
      <>
        <Segmented
          block={mobile}
          aria-label="Timeline view"
          options={mobile ? [chart, 'Milestones'] : [chart, 'Milestones'].map(viewOption)}
          value={milestones ? 'Milestones' : chart}
          onChange={(view) => navigate(view === chart ? '?tab=timeline' : '?tab=milestones')}
        />
        <Link className="row" to={`/schedules?project=${r.id}`} aria-label="Open project calendar">
          <CalendarDays />
          {!mobile && 'Calendar'}
        </Link>
      </>
    )
    items.Timeline =
      mobile || milestones ? (
        <div className={mobile ? 'page phoneTimeline' : 'page'}>
          <div className="toolbar">{switcher}</div>
          {milestones ? (
            <Collection kind="milestones" projectId={r.id} />
          ) : (
            <PhoneTimeline projectId={r.id} />
          )}
        </div>
      ) : (
        <Timeline projectId={r.id}>{switcher}</Timeline>
      )
  }
  if (k === 'users' || k === 'teams') {
    if (k === 'teams')
      items.Members = personal(
        'users',
        data.users.filter((u) => u.team === r.id),
      )
    else {
      const member = memberWork(data, r.id, now)
      const { projects, tasks, events } = member
      const visits = events.filter((s) => s.type === 'Onsite Visit')
      const visitsOnly = url.params.get('visits') === '1'
      items.Overview = <Profile row={r} work={member} />
      items.Projects = personal('projects', projects)
      items.Tasks = personal('tasks', tasks)
      items.Schedule = personal(
        'schedules',
        visitsOnly ? visits : events,
        (visitsOnly || (visits.length > 0 && visits.length < events.length)) && (
          <Checkbox
            checked={visitsOnly}
            onChange={(e) => url.update({ visits: e.target.checked ? 1 : '', page: '' })}
          >
            Onsite visits only ({countText(visits.length)})
          </Checkbox>
        ),
      )
    }
  }
  if (relatedMinutes)
    items.MoM = (
      <section className="surface minutesList">
        {documents.error ? (
          <Retry error={documents.error} retry={documents.refetch} />
        ) : documents.isPending ? (
          <Loading compact />
        ) : meetings.length ? (
          meetings.map((e) => (
            <Link
              className="briefTask"
              key={e.id}
              to={`/schedules/${e.id}/minutes`}
              state={{ minutesFrom: 'list' }}
            >
              <NotebookPen />
              <span>{e.title}</span>
              <small>{fmt(e.start, 'date')}</small>
              <ChevronRight />
            </Link>
          ))
        ) : (
          <div className="libraryEmpty">
            <img src="/orbi-logbook.svg" alt="" />
            <h2>No meeting minutes yet</h2>
            <p>Open a linked event to create minutes.</p>
          </div>
        )}
      </section>
    )
  if (k === 'tasks' || k === 'projects' || k === 'schedules') {
    items[k === 'schedules' ? 'Discussion' : 'Comments'] = <Thread kind={k} row={r} />
    if (k === 'projects') items.Documents = <Documents project={r} />
    else items.Files = <Thread files kind={k} row={r} />
  }
  if (!phone && k !== 'projects' && (admin || !['users', 'teams'].includes(k)))
    items['Change log'] = <Feed entity={r.id} audit={admin} profile={profile} />
  const tabs = url.tab(Object.keys(items), initialTab)
  if (projectTab === 'members' || projectTab === 'change log') tabs.activeKey = 'Overview'
  if (projectTab === 'milestones') tabs.activeKey = 'Timeline'
  const heading =
    k === 'projects' ? (
      <div className="workTitle projectHeading">
        <div className="projectHeadline">
          <Tooltip title={titleOf(r)} trigger={['hover', 'focus', 'click']}>
            <h1 tabIndex={0}>{titleOf(r)}</h1>
          </Tooltip>
          <Status value={r.archived ? 'Archived' : r.status} />
          <Priority row={r} />
        </div>
        <small>
          {r.deliveryModel === 'Recurring service' ? 'Recurring service' : 'Project'} · {r.code}
        </small>
      </div>
    ) : k === 'tasks' ? (
      <>
        <div className="workTitle">
          <small>
            {r.project ? (
              <Link to={'/projects/' + r.project}>
                <FolderKanban aria-hidden />
                {data.projects.find((p) => p.id === r.project)?.name}
              </Link>
            ) : (
              'Independent task'
            )}
          </small>
          <h1>{titleOf(r)}</h1>
        </div>
        <TaskStatus row={r} />
        <Priority row={r} />
      </>
    ) : mobile ? (
      <>
        {r.logo && <CompanyLogo logo={r.logo} size={44} />}
        <span className="muted">{r.status === 'Onsite' ? 'Onsite duty' : labels[k]}</span>
        <h1>{titleOf(r)}</h1>
      </>
    ) : (
      <div className="workTitle">
        <h1>{titleOf(r)}</h1>
        <small>{r.status === 'Onsite' ? 'Onsite duty' : labels[k]}</small>
      </div>
    )
  const actions = (
    <>
      {k === 'projects' &&
        r.deliveryModel === 'Project-based' &&
        r.status === 'Completed' &&
        !r.archived &&
        can(k, r) && (
          <Button
            type={mobile ? 'default' : 'primary'}
            disabled={!data.clients.some((c) => c.id === r.clientId && !c.archived)}
            title="Requires an active end client"
            onClick={() => {
              const start = dayjs(r.actual || r.end).add(1, 'day')
              edit('projects', undefined, {
                deliveryModel: 'Recurring service',
                originProject: r.id,
                clientId: r.clientId,
                name: `${r.name?.slice(0, 136)} maintenance`,
                owner: admin ? r.owner : me.id,
                members: r.members,
                customerPic: r.customerPic,
                salesChannel: r.salesChannel,
                upstreamId: r.upstreamId,
                contractStart: start.format('YYYY-MM-DD'),
                contractEnd: start.add(1, 'year').subtract(1, 'day').format('YYYY-MM-DD'),
              })
            }}
          >
            Start maintenance
          </Button>
        )}
      {profile && !r.archived && (admin || r.id === me.id) && (
        <Button onClick={() => show(true)}>
          {r.id === me.id ? 'Change password' : 'Reset password'}
        </Button>
      )}
      {k === 'tasks' && live(r) && can(k, r) && <TeamLog task={r} />}
      {!mobile && k === 'tasks' && live(r) && (
        <Button
          icon={<CalendarDays />}
          onClick={() =>
            edit('schedules', undefined, {
              project: r.project,
              task: r.id,
              title: r.title,
            })
          }
        >
          Schedule event
        </Button>
      )}
      {mobile && work
        ? k === 'tasks' && !r.archived && <PhoneAdd project={r.project} task={r} />
        : !r.archived &&
          (k !== 'schedules' || (attendance && logged.isSuccess)) &&
          (['tasks', 'projects', 'schedules', 'standby'].includes(k) || r.status === 'Onsite') && (
            <Button
              type={work || mobile ? 'primary' : 'default'}
              icon={<Plus />}
              onClick={() => {
                if (k === 'projects') return logWork({ project: r.id })
                if (k === 'tasks')
                  return logWork({ task: r.id, project: r.project, initial: { title: r.title } })
                const start = dayjs(r.start).tz(settings.timezone)
                const date = start.format('YYYY-MM-DD')
                if (k === 'standby')
                  return logWork({
                    project: r.project,
                    initial: {
                      date: includes(r, now) ? today : date,
                      location: r.area,
                      category: 'Troubleshooting',
                      request: r.category,
                    },
                  })
                if (k === 'availability')
                  return logWork({
                    project: r.project,
                    initial: {
                      title: `Visit to ${r.location || r.client || 'site'}`.slice(0, 150),
                      date: includes(r, now) ? today : date,
                      location: r.location,
                      client: r.client,
                      workMode: 'Onsite',
                    },
                  })
                if (logged.data?.length)
                  return navigate(`/daily?date=${attendance?.date}&activity=${logged.data[0].id}`)
                if (attendance) logWork({ initial: attendance })
              }}
            >
              {k === 'standby'
                ? 'Log incident'
                : k === 'schedules'
                  ? logged.data?.length
                    ? 'View activity'
                    : 'Confirm attendance'
                  : k === 'availability'
                    ? 'Record results'
                    : 'Add activity'}
            </Button>
          )}
      {mobile && <LabShortcut href={`/${k}/${r.id}`} />}
      <Actions kind={k} row={r} menu={!mobile} />
    </>
  )
  return (
    <div
      className={[
        'page',
        (work || profile || !mobile) && 'workDetail',
        profile && 'profileDetail',
        !mobile && 'recordDesk',
        k === 'projects' && !mobile && 'projectDetail',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {profile ? (
        <MemberHeader row={r}>
          {!mobile && (
            <Button
              icon={<ArrowLeft />}
              onClick={() => navigate(directoryPath('users'))}
              aria-label="Back"
            >
              Directory
            </Button>
          )}
          {actions}
        </MemberHeader>
      ) : mobile ? (
        <header className="phoneDetailHead">
          {heading}
          <div className="phoneActions">{actions}</div>
        </header>
      ) : (
        <div className="workOrbit deskBanner recordBanner">
          <Button
            icon={<ArrowLeft />}
            aria-label="Back"
            onClick={() =>
              navigate(
                k === 'availability' || k === 'standby' || r.type === 'Onsite Visit'
                  ? '/duty?date=' + dayjs(r.start).tz(settings.timezone).format('YYYY-MM-DD')
                  : r.deliveryModel === 'Recurring service'
                    ? '/projects?model=Recurring+service'
                    : directoryTabs.some((tab) => tab === k)
                      ? directoryPath(k)
                      : '/' + k,
              )
            }
          />
          {r.logo ? <CompanyLogo logo={r.logo} size={44} /> : <img src={`/orbi-${mascot}.svg`} alt="" />}
          {heading}
          <div className="row projectTools">{actions}</div>
        </div>
      )}
      {mobile && k === 'projects' && !r.archived && tabs.activeKey === 'Activities' && (
        <Button
          type="primary"
          shape="circle"
          className="projectCreate"
          aria-label="Add activity"
          icon={<Plus />}
          onClick={() => logWork({ project: r.id })}
        />
      )}
      {mobile ? (
        <PhoneSections items={items} counts={counts} {...tabs} />
      ) : (
        <Tabs
          key={r.id}
          {...tabs}
          className="detailTabs"
          tabBarGutter={4}
          items={Object.entries(items).map(([label, children]) => {
            const Icon = tabIcons[label]
            return {
              key: label,
              label: sectionLabel(label, counts),
              children: <Suspense fallback={<Loading />}>{children}</Suspense>,
              icon: Icon ? <Icon /> : undefined,
            }
          })}
        />
      )}
      {!phone && projectTab === 'change log' && (
        <Drawer
          open
          className="projectHistory"
          size={drawerSize.preview}
          title="Project change log"
          onClose={() => navigate('?tab=overview', { replace: true })}
        >
          <Feed entity={r.id} audit={admin} />
        </Drawer>
      )}
      {reset && <Password user={r.id} close={() => show(false)} />}
      {profile && url.params.has('photo') && (
        <Modal
          open
          centered
          className="memberPhotoModal"
          width={620}
          title={
            <div className="photoTitle">
              <MemberAvatar user={r} size={64} />
              <div>
                Profile photo
                <small>
                  {r.name} · {r.avatar ? 'Current photo' : 'Using initials'}
                </small>
              </div>
            </div>
          }
          footer={null}
          onCancel={() => (url.file ? url.preview() : url.update({ photo: '' }, true))}
        >
          <Thread files kind="users" row={r} />
        </Modal>
      )}
    </div>
  )
}
