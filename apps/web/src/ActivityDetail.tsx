import { lazy, Suspense } from 'react'
import { Button, Drawer, Tag } from 'antd'
import { minutes } from '@ops/shared'
import {
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  ChevronRight,
  Clock,
  Copy,
  CornerUpRight,
  Download,
  FileText,
  FolderKanban,
  Hash,
  Inbox,
  LayoutGrid,
  ListChecks,
  MapPin,
  Link2,
  Pencil,
  Trash2,
} from 'lucide-react'
import { LabShortcut } from './LabShortcut'
import { Popconfirm } from './Pickers'
import { PreviewLink as Link } from './PreviewLink'
import { Notes, plain } from './Notes'
import { FileLabel } from './FileLabel'
import { api, dayjs, useOps } from './store'
import { duration, type Entry } from './daily'
import { Person, Status } from './Collection'
import { usePageURL } from './navigation'
import { drawerSize, Loading } from './Feedback'
import './activities.css'

const Preview = lazy(() => import('./Preview'))
const factIcons = {
  Event: CalendarDays,
  Project: FolderKanban,
  Task: ListChecks,
  Client: Building2,
  Location: MapPin,
  'Work mode': BriefcaseBusiness,
  Category: LayoutGrid,
  Source: Inbox,
  Reference: Hash,
}
export function useActivityDetail(r: Entry | undefined, close: () => void) {
  const { logWork, me, admin, fmt, run, edit, data, mobile } = useOps()
  const { file, preview } = usePageURL()
  if (!r) return null
  const doc = r.files.find((d) => d.id === file)
  const writable = admin || r.member === me.id
  const finished = r.status === 'Completed' || r.status === 'Cancelled'
  const related = (path: string, label: string) => (
    <Link to={path}>
      {label}
      {mobile && <ChevronRight aria-hidden />}
    </Link>
  )
  return {
    footer: (
      <div className="activityActions">
        <LabShortcut href={`/team-activities?date=${r.date}&activity=${r.id}`} />
        {writable && (
          <Popconfirm
            danger
            title="Remove activity and evidence?"
            description="This entry will leave all activity reports."
            okText="Remove"
            onConfirm={async () => {
              if (
                await run(
                  () => api(`daily/${r.id}?version=${r.version}`, 'DELETE'),
                  'Activity removed',
                ).catch(() => null)
              )
                close()
            }}
          >
            <Button danger type="text" aria-label="Remove" title="Remove activity" icon={<Trash2 />} />
          </Popconfirm>
        )}
        <div className="spacer" />
        <Button
          icon={finished ? <Copy /> : <CornerUpRight />}
          onClick={() => {
            close()
            logWork({ copy: r })
          }}
        >
          {finished ? 'Duplicate' : 'Continue today'}
        </Button>
        {writable && (
          <Button
            type="primary"
            icon={<Pencil />}
            onClick={() => {
              close()
              logWork({ row: r })
            }}
          >
            Edit activity
          </Button>
        )}
      </div>
    ),
    body: (
      <>
        <div className="projectBrief activityStamp">
          <header>
            <time className="activityDate" dateTime={r.date}>
              <CalendarDays aria-hidden />
              {dayjs(r.date).format('dddd')}, {fmt(r.date)}
            </time>
            <h2>{r.title}</h2>
          </header>
          {r.startTime && (
            <div className="activityInterval">
              {!r.endTime && <Clock aria-hidden />}
              <time dateTime={r.startTime}>{r.startTime}</time>
              {r.endTime && (
                <>
                  <span>{duration(minutes(r))}</span>
                  <time dateTime={r.endTime}>{r.endTime}</time>
                </>
              )}
            </div>
          )}
        </div>
        <div className="activityByline">
          <Person id={r.member} />
          <Status value={r.status} />
          {r.required && <Tag color="orange">Follow-up required</Tag>}
          {r.chargeable && <Tag color="blue">Chargeable</Tag>}
        </div>
        <dl className="activityFacts">
          {Object.entries({
            Event:
              r.event &&
              related(
                '/schedules/' + r.event,
                data.schedules.find((e) => e.id === r.event)?.title ?? 'View event',
              ),
            Project: r.project && related('/projects/' + r.project, r.projectName),
            Task: r.task && related('/tasks/' + r.task, r.taskName),
            Client: r.clientName,
            Location: r.location,
            'Work mode': r.workMode !== 'Unspecified' && r.workMode,
            Category: r.category !== 'Other' && r.category,
            Source: r.source !== 'Other' && r.source,
            Reference: r.ticket,
          }).map(([label, value]) => {
            const Icon = factIcons[label as keyof typeof factIcons]
            return (
              value && (
                <div key={label}>
                  <dt>
                    <Icon aria-hidden />
                    {label}
                  </dt>
                  <dd>{value}</dd>
                </div>
              )
            )
          })}
        </dl>
        {Object.entries({
          Request: r.request,
          'Work performed': r.performed,
          'Result or remarks': r.result,
          'Follow-up actions': r.followUp,
        }).map(
          ([key, v]) =>
            v && (
              <section key={key}>
                <h3>{key}</h3>
                <Notes text={v} />
              </section>
            ),
        )}
        {writable && !r.task && r.status !== 'Cancelled' && (
          <Button
            type="link"
            className="activityFollowUp"
            icon={<CornerUpRight />}
            onClick={() => {
              close()
              edit(
                'tasks',
                undefined,
                {
                  title: (plain(r.followUp) || r.title).slice(0, 150),
                  description: [r.title, plain(r.followUp), plain(r.result)]
                    .filter(Boolean)
                    .join('\n')
                    .slice(0, 6000),
                  assignee: r.member,
                  project: r.project,
                  status: 'To Do',
                },
                { id: r.id, version: r.version },
              )
            }}
          >
            Create follow-up task
          </Button>
        )}
        {!!r.evidence && (
          <section className="evidenceFiles">
            <h3>Evidence and references · {r.evidence}</h3>
            {r.files.map((f) => (
              <div className="row" key={f.id}>
                <button className="record fileOpen" aria-label={f.name} onClick={() => preview(f.id)}>
                  {!f.mime.startsWith('image/') && <FileText />}
                  <FileLabel file={f} />
                </button>
                <Button
                  type="text"
                  href={'/api/files/' + f.id}
                  download={f.name}
                  aria-label={'Download ' + f.name}
                  icon={<Download />}
                />
                {writable && (
                  <Popconfirm
                    danger
                    title="Remove evidence?"
                    description={f.name}
                    onConfirm={() =>
                      run(
                        () => api(`files/${f.id}?version=${f.version}`, 'DELETE'),
                        'Evidence removed',
                      ).catch(() => null)
                    }
                  >
                    <Button danger type="text" aria-label={'Remove ' + f.name} icon={<Trash2 />} />
                  </Popconfirm>
                )}
              </div>
            ))}
            {r.links.map((url) => (
              <div className="row" key={url}>
                <Link2 />
                <a href={url} target="_blank" rel="noreferrer">
                  {url}
                </a>
              </div>
            ))}
          </section>
        )}
        {doc && (
          <Suspense fallback={<Loading floating />}>
            <Preview doc={doc} close={() => preview(undefined)} gallery={r.files} />
          </Suspense>
        )}
      </>
    ),
  }
}

export function ActivityDetail({ r, close }: { r: Entry; close: () => void }) {
  const { mobile } = useOps()
  const detail = useActivityDetail(r, close)
  return (
    <Drawer
      open
      {...(mobile
        ? {
            rootClassName: 'activitySheet',
            placement: 'bottom' as const,
            size: 'auto',
            push: false,
            closable: { placement: 'end' as const },
          }
        : { size: drawerSize.preview })}
      onClose={close}
      className="activityDetail"
      title="Daily activity"
      footer={detail?.footer}
    >
      {detail?.body}
    </Drawer>
  )
}
