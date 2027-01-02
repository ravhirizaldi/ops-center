import { countText } from './Count'
import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Dropdown, MultiChoice, PhoneSheet, Popover, Select } from './Pickers'
import { Link, useNavigate } from 'react-router'
import { directoryTabs, milestonePath, usePageURL, useTableURL } from './navigation'
import {
  App,
  Avatar,
  Button,
  Checkbox,
  ConfigProvider,
  DatePicker,
  Form,
  InputNumber,
  Modal,
  Empty,
  Input,
  Popconfirm,
  Segmented,
  Space,
  Table,
  Progress,
  Tag,
  Tooltip,
  type TableColumnsType,
} from 'antd'
import {
  Archive,
  ArchiveRestore,
  ArrowRightLeft,
  Building2,
  CalendarDays,
  ChevronDown,
  Clock,
  Ellipsis,
  Eye,
  Flag,
  FolderKanban,
  Funnel,
  Handshake,
  Pencil,
  Plus,
  Repeat2,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react'
import { viewIcon, viewOption } from './viewIcons'
import {
  canDelete,
  contractStates,
  contractStatus,
  deliveryModels,
  salesChannels,
  serviceCoverage,
  labels,
  onsiteDuty,
  people,
  priorities,
  progress,
  states,
  type Kind,
  type Row,
} from '@ops/shared'
import { Contract, ProjectWork, serviceUsage } from './ProjectSummary'
import { ServiceCounts } from './WorkGroup'
import { PhoneDate } from './Clock'
import {
  currentStatus,
  api,
  dayjs,
  options,
  pending,
  projectGroups,
  records,
  titleOf,
  useDelay,
  useOps,
  useUI,
} from './store'
import { Loading, PageLoader, Retry } from './Feedback'
import { RecordMenu } from './LabShortcut'
import './portfolio.css'
import { useWorkSidebar } from './WorkSidebar'
const Board = lazy(() => import('./Board'))
const Planning = lazy(() => import('./Planning'))
const PhoneRecords = lazy(() => import('./PhoneWork').then((m) => ({ default: m.PhoneRecords })))
const colors: Record<string, string> = {
  Missing: 'red',
  Draft: 'gold',
  Submitted: 'blue',
  Reviewed: 'green',
  'Due today': 'orange',
  'On leave': 'purple',
  'In Progress': 'blue',
  'In Review': 'purple',
  Blocked: 'red',
  Pending: 'gold',
  Done: 'green',
  Completed: 'green',
  Active: 'blue',
  High: 'orange',
  Critical: 'red',
  Medium: 'gold',
  Low: 'cyan',
  Onsite: 'geekblue',
  Remote: 'purple',
  Office: 'green',
  'At Risk': 'red',
  Leave: 'orange',
  Confirmed: 'green',
  Achieved: 'green',
  Delayed: 'red',
  Sick: 'red',
}
export function Status({ value }: { value?: string }) {
  return (
    <Tag className="stateTag" variant="filled" color={colors[value ?? '']}>
      {value ?? 'Not set'}
    </Tag>
  )
}
export function CompanyLogo({ logo, size }: { logo: string; size: number }) {
  return (
    <img
      className="companyLogo"
      loading="lazy"
      width={size}
      height={size}
      alt=""
      src={`/api/files/${logo}?thumbnail=1`}
    />
  )
}
export function MemberAvatar({
  user,
  size,
}: {
  user: Pick<Row, 'id' | 'name' | 'avatar'>
  size: number
}) {
  let hue = 0
  for (const char of user.id) hue = (hue * 31 + char.charCodeAt(0)) % 360
  return (
    <Avatar
      size={size}
      src={user.avatar && `/api/files/${user.avatar}?thumbnail=1`}
      style={{
        backgroundColor: `light-dark(hsl(${hue} 75% 91%), hsl(${hue} 45% 23%))`,
        color: `light-dark(hsl(${hue} 75% 23%), hsl(${hue} 85% 85%))`,
      }}
    >
      {user.name
        ?.split(' ')
        .map((s) => s[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()}
    </Avatar>
  )
}
export function Person({ id }: { id?: string | null }) {
  const { data, open } = useOps(),
    u = data.users.find((u) => u.id === id)
  if (!u) return <>—</>
  return (
    <button className="person" onClick={() => open('users', u.id)}>
      <MemberAvatar user={u} size={24} />
      {u.name}
      {u.archived && <Tag>Deleted user</Tag>}
    </button>
  )
}
export function TaskStatus({ row }: { row: Row }) {
  const { can, move, admin, mobile } = useOps()
  if (row.archived || !can('tasks', row)) return <Status value={row.status} />
  const choices = states.tasks.filter((s) => admin || s !== 'Cancelled')
  return (
    <Dropdown
      sheetTitle="Change status"
      trigger={['click']}
      menu={{
        selectable: true,
        selectedKeys: row.status ? [row.status] : [],
        items: choices.map((s) => ({ key: s, label: s })),
        onClick: ({ key }) => {
          const status = choices.find((choice) => choice === key)
          if (status && status !== row.status) void move('tasks', row, { status }).catch(() => {})
        },
      }}
    >
      <button
        className={mobile ? 'plain phoneSheetTrigger' : 'plain taskStatus'}
        aria-label={`Change status of ${row.title}, currently ${row.status}`}
      >
        {mobile ? row.status : <Status value={row.status} />}
        <ChevronDown aria-hidden />
      </button>
    </Dropdown>
  )
}
export function Priority({ row }: { row: Row }) {
  return (
    <span className="cardPriority" data-level={row.priority}>
      <Flag aria-hidden />
      {row.priority ?? 'Not set'}
    </span>
  )
}
export function Due({ row, labeled = false }: { row: Row; labeled?: boolean }) {
  const { today, fmt } = useOps()
  const late = row.deliveryModel !== 'Recurring service' && pending(row) && row.end! < today
  return (
    <span className={late ? 'late' : ''}>
      {labeled && <Clock aria-hidden />}
      {labeled && (late ? 'Overdue · ' : 'Due ')}
      {row.end === today ? (labeled ? 'today' : 'Today') : fmt(row.end)}
    </span>
  )
}
function MoveProject({ row, close }: { row: Row; close: () => void }) {
  const { settings, run, mobile } = useOps()
  const navigate = useNavigate()
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)
  const service = row.deliveryModel === 'Project-based'
  const destination = service ? 'Recurring Services' : 'Projects'
  const coverage: string[] = Form.useWatch('coverage', form) ?? row.coverage ?? []
  return (
    <Modal
      open
      centered
      title={`Move to ${destination}`}
      okText={mobile ? 'Move' : `Move to ${destination}`}
      confirmLoading={saving}
      onCancel={() => {
        if (!saving) close()
      }}
      onOk={() => form.submit()}
    >
      <strong>
        {row.name} · {row.code}
      </strong>
      <p>
        The record, documents, permissions and activity history stay together.{' '}
        {service
          ? 'This corrects the classification without creating a linked service.'
          : 'Service terms will be retained, but new hours cannot be charged to this project.'}
      </p>
      <Form
        form={form}
        layout="vertical"
        disabled={saving}
        initialValues={{
          projectType: row.projectType,
          coverage: row.coverage,
          allocatedHours: row.allocatedHours,
          serviceHours: row.serviceHours,
          frequency: row.frequency,
          period: [dayjs(row.contractStart || row.start), dayjs(row.contractEnd || row.end)],
        }}
        onFinish={async (values) => {
          setSaving(true)
          try {
            await run(
              () =>
                api(`projects/${row.id}/move`, 'PUT', {
                  version: row.version,
                  projectType: values.projectType,
                  deliveryModel: service ? 'Recurring service' : 'Project-based',
                  ...(service
                    ? {
                        contractStart: values.period[0].format('YYYY-MM-DD'),
                        contractEnd: values.period[1].format('YYYY-MM-DD'),
                        coverage: values.coverage,
                        serviceHours: values.serviceHours ?? '',
                        frequency: coverage.includes('Scheduled maintenance') ? values.frequency : '',
                        allocatedHours: coverage.includes('Hour-based support')
                          ? values.allocatedHours
                          : null,
                      }
                    : {}),
                }),
              `${row.code} moved to ${destination}`,
            )
            close()
            navigate(service ? '/projects?model=Recurring+service' : '/projects')
          } catch {
            setSaving(false)
          }
        }}
      >
        <Form.Item
          name="projectType"
          label={service ? 'Service type' : 'Project type'}
          rules={[{ required: true }]}
        >
          <Select options={options(settings.projectTypes)} />
        </Form.Item>
        {service && (
          <>
            {mobile ? (
              ['Contract start', 'Contract end'].map((label, i) => (
                <Form.Item key={label} name={['period', i]} label={label} rules={[{ required: true }]}>
                  <PhoneDate />
                </Form.Item>
              ))
            ) : (
              <Form.Item name="period" label="Contract period" rules={[{ required: true }]}>
                <DatePicker.RangePicker style={{ width: '100%' }} />
              </Form.Item>
            )}
            <Form.Item name="coverage" label="Coverage">
              <MultiChoice options={options(serviceCoverage)} />
            </Form.Item>
            {coverage.includes('Scheduled maintenance') && (
              <Form.Item
                name="frequency"
                label="Maintenance frequency"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input maxLength={250} placeholder="Monthly" />
              </Form.Item>
            )}
            {coverage.includes('Hour-based support') && (
              <Form.Item
                name="allocatedHours"
                label="Allocated hours per contract"
                rules={[{ required: true }]}
              >
                <InputNumber min={0.01} max={1000000} precision={2} />
              </Form.Item>
            )}
            <Form.Item name="serviceHours" label="Service hours">
              <Input maxLength={250} placeholder="8x5, 24x7 or custom hours" />
            </Form.Item>
          </>
        )}
      </Form>
    </Modal>
  )
}
export function Actions({
  kind,
  row,
  compact = false,
  menu = false,
}: {
  kind: Kind
  row: Row
  compact?: boolean
  menu?: boolean
}) {
  const { can, edit, admin, save, mobile, run, open, me, data } = useOps()
  const { modal } = App.useApp()
  const visit = !row.archived && onsiteDuty(kind, row)
  const [moving, move] = useState<Row>()
  const permitted = can(kind, row)
  const editable = !row.archived && permitted
  const movable = admin && kind === 'projects' && !row.archived
  const client = admin && kind === 'clients' && !row.archived
  const upstreamAction = row.promotedTo ? 'Open upstream' : 'Promote to upstream'
  async function promote() {
    if (row.promotedTo) return open('upstreams', row.promotedTo)
    if (
      await modal.confirm({
        title: `Promote ${row.name} to upstream?`,
        content:
          'Copy the company details and logo to Upstreams. The client and its existing links stay in place. Future edits are separate.',
        okText: 'Promote',
      })
    )
      await run(
        () => api(`clients/${row.id}/promote`, 'POST', { version: row.version }),
        'Added to Upstreams',
      ).catch(() => null)
  }
  const user = kind === 'users'
  const deleting = canDelete(
    me,
    kind,
    row,
    row.project ? data.projects.find((p) => p.id === row.project) : undefined,
  )
  const canArchive = deleting || (admin && (!user || row.archived))
  const destination =
    row.deliveryModel === 'Recurring service' ? 'Move to Projects' : 'Move to Recurring Services'
  const action = row.archived
    ? 'Restore'
    : deleting
      ? visit
        ? 'Delete visit'
        : user
          ? 'Delete user'
          : 'Delete'
      : 'Archive'
  const actionIcon = deleting ? <Trash2 /> : row.archived ? <ArchiveRestore /> : <Archive />
  const title = deleting
    ? `Delete ${visit ? 'onsite visit' : user ? 'user' : labels[kind].toLowerCase()}?`
    : `${action} record?`
  const description = user
    ? row.archived
      ? `Restore ${row.name} as inactive? Enable sign-in separately.`
      : `${row.name} will be signed out. Projects, assignments and history will keep their name marked “Deleted user”. Reassign open work and standby coverage separately.`
    : visit
      ? 'Remove this visit from duty and the calendar for all assigned engineers.'
      : deleting
        ? `${titleOf(row)} will move to the archive. Links and history are kept. An administrator can restore it.`
        : undefined
  const archive = () => save(kind, { ...row, archived: !row.archived }).catch(() => null)
  async function confirmArchive() {
    if (
      await modal.confirm({
        title,
        content: description ?? titleOf(row),
        okText: visit ? 'Delete' : action,
        okButtonProps: { danger: !row.archived },
      })
    )
      await archive()
  }
  if (menu) {
    return (
      <>
        <RecordMenu
          href={kind === 'milestones' ? milestonePath(row.project, row.id) : `/${kind}/${row.id}`}
          items={
            permitted
              ? [
                  editable
                    ? { key: 'edit', label: 'Edit', icon: <Pencil />, onClick: () => edit(kind, row) }
                    : null,
                  client
                    ? { key: 'upstream', label: upstreamAction, icon: <Handshake />, onClick: promote }
                    : null,
                  movable
                    ? {
                        key: 'move',
                        label: destination,
                        icon: <ArrowRightLeft />,
                        onClick: () => move(row),
                      }
                    : null,
                  canArchive ? { type: 'divider' } : null,
                  canArchive
                    ? {
                        key: 'archive',
                        label: action,
                        icon: actionIcon,
                        danger: !row.archived,
                        onClick: confirmArchive,
                      }
                    : null,
                ]
              : []
          }
        />
        {moving && <MoveProject row={moving} close={() => move(undefined)} />}
      </>
    )
  }
  if (!permitted) return null
  if (mobile) {
    return (
      <>
        {editable && (
          <Button
            className="phoneEdit"
            aria-label="Edit"
            icon={<Pencil />}
            onClick={() => edit(kind, row)}
          >
            {!compact && 'Edit'}
          </Button>
        )}
        {canArchive && (
          <PhoneSheet
            trigger={
              <button className="plain phoneSheetTrigger" aria-label="More actions">
                <Ellipsis aria-hidden />
              </button>
            }
          >
            {(close) => (
              <div className="phoneOptions">
                {client && (
                  <Button
                    type="text"
                    icon={<Handshake />}
                    onClick={() => {
                      close()
                      void promote()
                    }}
                  >
                    {upstreamAction}
                  </Button>
                )}
                {movable && (
                  <Button
                    type="text"
                    icon={<ArrowRightLeft />}
                    onClick={() => {
                      close()
                      move(row)
                    }}
                  >
                    {destination}
                  </Button>
                )}
                <Button
                  type="text"
                  danger={!row.archived}
                  icon={actionIcon}
                  onClick={async () => {
                    close()
                    await confirmArchive()
                  }}
                >
                  {action}
                </Button>
              </div>
            )}
          </PhoneSheet>
        )}
        {moving && <MoveProject row={moving} close={() => move(undefined)} />}
      </>
    )
  }
  return (
    <Space size={0}>
      {editable && (
        <Tooltip title="Edit">
          <Button type="text" aria-label="Edit" icon={<Pencil />} onClick={() => edit(kind, row)} />
        </Tooltip>
      )}
      {client && (
        <Tooltip title={upstreamAction}>
          <Button type="text" aria-label={upstreamAction} icon={<Handshake />} onClick={promote}>
            {!compact && upstreamAction}
          </Button>
        </Tooltip>
      )}
      {movable && (
        <>
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                {
                  key: 'move',
                  icon: <ArrowRightLeft />,
                  label: destination,
                  onClick: () => move(row),
                },
              ],
            }}
          >
            <Button aria-label="More actions" type="text" icon={<Ellipsis />} />
          </Dropdown>
          {moving && <MoveProject row={moving} close={() => move(undefined)} />}
        </>
      )}
      {canArchive && (
        <Popconfirm
          title={title}
          description={description}
          okText={deleting ? 'Delete' : undefined}
          okButtonProps={{ danger: deleting }}
          onConfirm={archive}
        >
          <Button type="text" danger={deleting} title={action} aria-label={action} icon={actionIcon}>
            {visit && !compact ? 'Delete' : null}
          </Button>
        </Popconfirm>
      )}
    </Space>
  )
}
const portfolioSlots = Array.from({ length: 12 }, (_, i) => (
  <span className="portfolioSlot" aria-hidden key={`slot-${i}`} />
))

function PortfolioSwitch({ services, select }: { services: boolean; select: (model: string) => void }) {
  const { data, today, settings, mobile } = useOps()
  return (
    <div className="portfolioSwitch" role="group" aria-label="Delivery model">
      {deliveryModels.map((model, i) => {
        const rows = data.projects.filter((r) => r.deliveryModel === model && !r.archived)
        const active = rows.filter((r) => r.status === 'Active').length
        const watch = rows.filter((r) =>
          i
            ? contractStatus(r, today, settings.contractExpiryDays) === 'Expiring Soon'
            : r.status === 'At Risk',
        ).length
        return (
          <button key={model} aria-pressed={services === !!i} onClick={() => select(i ? model : '')}>
            <div>
              <span>{i ? 'Recurring services' : 'Projects'}</span>
              <strong>{countText(rows.length)}</strong>
              <small>
                {active} active · {watch} {i ? 'expiring soon' : 'at risk'}
              </small>
            </div>
            {mobile && <img src={i ? '/orbi-service.svg' : '/orbi-survey.svg'} alt="" />}
          </button>
        )
      })}
    </div>
  )
}
export function ProjectCard({ row }: { row: Row }) {
  const { data, fmt, mobile, open: preview } = useOps()
  const service = row.deliveryModel === 'Recurring service'
  const owner = data.users.find((u) => u.id === row.owner)
  const upstream = row.upstreamId && data.upstreams.find((u) => u.id === row.upstreamId)?.name
  const client = data.clients.find((c) => c.id === row.clientId)
  const tasks = data.tasks.filter((t) => t.project === row.id && !t.archived && t.status !== 'Cancelled')
  const open = tasks.filter(pending)
  const percent = progress(tasks)
  return (
    <article
      data-model={service ? 'service' : 'project'}
      className={mobile ? 'phoneItem workCard' : 'surface workCard projectCard'}
    >
      <header>
        <span>
          {client?.logo ? (
            <CompanyLogo logo={client.logo} size={26} />
          ) : service ? (
            <Repeat2 aria-hidden />
          ) : (
            <FolderKanban aria-hidden />
          )}
          {service ? 'Service · ' : ''}
          {row.code}
        </span>
        <Status value={row.archived ? 'Archived' : row.status} />
      </header>
      <Link className="record" to={'/projects/' + row.id}>
        <strong>{titleOf(row)}</strong>
      </Link>
      {(row.client || !mobile) && (
        <span className="workClient">
          {!mobile && <Building2 aria-hidden />}
          {row.client || 'No client specified'}
        </span>
      )}
      {mobile ? (
        service ? (
          <ServiceCounts row={row} tasks={tasks} />
        ) : (
          <ProjectWork row={row} compact />
        )
      ) : (
        <>
          <span className="cardFact">
            {[row.projectType, upstream || row.salesChannel].filter(Boolean).join(' · ')}
          </span>
          <div className="cardWork">
            {service ? (
              <ServiceCounts row={row} tasks={tasks} />
            ) : (
              <div className="portfolioGauge">
                <strong>{`${tasks.length - open.length}/${tasks.length} tasks done`}</strong>
                <Progress
                  size={{ height: 4 }}
                  percent={Math.min(100, percent)}
                  showInfo={false}
                  strokeColor={percent === 100 ? 'var(--green)' : '#9370e1'}
                  railColor="var(--line)"
                />
                <b>{percent}%</b>
              </div>
            )}
            <small className="portfolioTarget">
              {service ? (
                row.allocatedHours ? (
                  serviceUsage(row)
                ) : null
              ) : (
                <>
                  <CalendarDays /> Target · <Due row={row} />
                </>
              )}
            </small>
            <div className="line">
              {row.contractStart || row.contractEnd ? (
                <Contract row={row} />
              ) : (
                <small className="muted">No contract dates</small>
              )}
            </div>
          </div>
        </>
      )}
      <footer>
        {mobile ? (
          <>
            {owner && (
              <span>
                <MemberAvatar user={owner} size={24} />
                {owner.name}
                {owner.archived && ' (Deleted user)'}
              </span>
            )}
            <span>
              <CalendarDays aria-label={service && row.contractEnd ? 'Contract ends' : 'Target date'} />
              {fmt((service && row.contractEnd) || row.end)}
            </span>
          </>
        ) : (
          <Person id={row.owner} />
        )}
        <div className="row projectQuickActions">
          <Button
            type="text"
            icon={<Eye />}
            aria-label={`Preview ${titleOf(row)}`}
            onClick={() => preview('projects', row.id)}
          >
            Preview
          </Button>
          {!mobile && <Actions compact kind="projects" row={row} />}
        </div>
      </footer>
    </article>
  )
}
export function GridTable({
  kind,
  rows,
  short = false,
  profileWork = false,
  projectTasks = false,
  services = false,
  bounded = false,
}: {
  kind: Kind
  rows: Row[]
  short?: boolean
  profileWork?: boolean
  projectTasks?: boolean
  services?: boolean
  bounded?: boolean
}) {
  const table = useTableURL<Row>('', services ? 'service.' : '')
  const { open, fmt, project, data, now, settings, mobile, today, name, can } = useOps(),
    { hidden, compact } = useUI()
  if (mobile) return <PhoneRecords kind={kind} rows={rows} projectTasks={projectTasks} />
  const cols: TableColumnsType<Row> = []
  function add(
    key: string,
    title: string,
    render: (r: Row) => React.ReactNode,
    width = 155,
    sort: (r: Row) => string | number = (r) => String(r[key as keyof Row] ?? ''),
  ) {
    if (
      !short &&
      !profileWork &&
      hidden[projectTasks ? 'projectTasks' : services ? 'services' : kind]?.includes(key)
    )
      return
    cols.push({
      key,
      fixed: !short && key === 'title' ? 'start' : undefined,
      sortOrder: table.order(key),
      title,
      width: profileWork && key === 'title' ? undefined : width,
      render: (_, r) => render(r),
      sorter: (a, b) => String(sort(a)).localeCompare(String(sort(b)), undefined, { numeric: true }),
    })
  }
  const person = (key: 'member' | 'owner' | 'organizer' | 'assignee' | 'backup', label: string) =>
    add(key, label, (r) => <Person id={r[key]} />, profileWork ? 166 : 188)
  const related = () =>
    add(
      'project',
      'Project',
      (r) =>
        r.project ? (
          <button className="plain" onClick={() => open('projects', r.project!)}>
            {project(r.project)}
          </button>
        ) : (
          '—'
        ),
      210,
    )
  add(
    'title',
    services ? 'Service' : kind === 'standby' ? 'Coverage' : labels[kind],
    (r) =>
      kind === 'projects' ? (
        <div className="row projectName">
          <Link className="record" to={'/projects/' + r.id}>
            {r.logo && <CompanyLogo logo={r.logo} size={32} />}
            <span>
              {titleOf(r)}
              <small className="projectCaption">{[r.code, r.client].filter(Boolean).join(' · ')}</small>
            </span>
          </Link>
          <Button
            type="text"
            icon={<Eye />}
            aria-label={`Preview ${titleOf(r)}`}
            title="Preview"
            onClick={() => open('projects', r.id)}
          />
        </div>
      ) : profileWork ? (
        <div className="memberWorkTitle">
          <button className="record" onClick={() => open(kind, r.id)}>
            {titleOf(r)}
          </button>
          {r.project && (
            <button className="plain" onClick={() => open('projects', r.project!)}>
              <FolderKanban aria-hidden />
              {project(r.project)}
            </button>
          )}
          {r.location && <small>{r.location}</small>}
        </div>
      ) : projectTasks ? (
        <>
          <button className="record" onClick={() => open('tasks', r.id)}>
            {titleOf(r)}
          </button>
          <small>
            <Priority row={r} />
          </small>
        </>
      ) : (
        <button className="record" onClick={() => open(kind, r.id)}>
          {kind === 'users' && <MemberAvatar user={r} size={26} />}
          {r.logo && <CompanyLogo logo={r.logo} size={32} />}
          {titleOf(r)}
        </button>
      ),
    short ? 240 : 265,
    titleOf,
  )
  if (kind === 'users') {
    add('username', 'Username', (r) => r.username)
    add('position', 'Position', (r) => r.position, 180)
    add('team', 'Team', (r) => data.teams.find((t) => t.id === r.team)?.name, 180)
    add('status', 'Availability', (r) => <Status value={currentStatus(data, r.id, now, settings)} />)
    add('contact', 'Contact', (r) => r.contact, 220)
    add('active', 'Account', (r) => (r.archived ? 'Deleted user' : r.active ? r.role : 'Inactive'))
  }
  if (kind === 'teams') {
    const members = (r: Row) => data.users.filter((u) => u.team === r.id).length
    add('members', 'Members', members, 130, members)
  }
  if (kind === 'clients' || kind === 'upstreams') {
    const count = (r: Row) =>
      data.projects.filter(
        (p) => p[kind === 'clients' ? 'clientId' : 'upstreamId'] === r.id && !p.archived,
      ).length
    add('contactPerson', 'Contact person', (r) => r.contactPerson || '—', 186)
    add('phone', 'Phone', (r) => r.phone || '—')
    add('email', 'Email', (r) => r.email || '—', 220)
    add('projects', 'Projects', (r) => countText(count(r)), 110, count)
    add('address', 'Address', (r) => r.address || '—', 235)
  }
  if (kind === 'projects') {
    add('status', 'Status', (r) => <Status value={r.status} />, 110)
    if (!short) person('owner', services ? 'Service manager' : 'PM/PIC')
    if (services) {
      add(
        'remaining',
        'Days left',
        (r) => {
          if (!r.contractEnd) return '—'
          const days = dayjs(r.contractEnd).diff(dayjs(today), 'day')
          return days < 0 ? 'Expired' : days === 0 ? 'Ends today' : days
        },
        120,
        (r) => r.contractEnd ?? '',
      )
      add(
        'hours',
        'Used / allocated',
        (r) => serviceUsage(r),
        155,
        (r) => r.usedMinutes ?? 0,
      )
    }
    add(
      'progress',
      services ? 'Open tasks' : 'Progress / tasks',
      (r) => <ProjectWork row={r} compact />,
      168,
      (r) => {
        const tasks = data.tasks.filter((t) => t.project === r.id)
        return r.deliveryModel === 'Recurring service' ? tasks.filter(pending).length : progress(tasks)
      },
    )
    add(
      'contractEnd',
      services ? 'Contract period' : 'Contract / target',
      (r) => (r.contractStart || r.contractEnd ? <Contract row={r} /> : <Due row={r} />),
      184,
      (r) => r.contractEnd || r.end!,
    )
    if (!short) {
      add('projectType', services ? 'Service type' : 'Project type', (r) => r.projectType, 196)
      add(
        'members',
        services ? 'Engineers' : 'Members',
        (r) => r.members?.map((id) => name(id)).join(', ') || '—',
        210,
      )
      if (!services)
        add(
          'dates',
          'Planned dates',
          (r) => `${fmt(r.start)} – ${fmt(r.end)}`,
          210,
          (r) => r.start!,
        )
    }
  }
  const taskPeople = () => {
    if (!projectTasks && !profileWork) related()
    person('assignee', 'Assignee')
  }
  if (kind === 'tasks' && !short) taskPeople()
  if (kind === 'standby' || kind === 'availability') {
    person('member', kind === 'standby' ? 'Primary' : 'Member')
    if (kind === 'standby') person('backup', 'Backup')
  }
  if (kind === 'schedules') person('organizer', 'Organizer')
  if (['tasks', 'milestones', 'schedules'].includes(kind))
    add(
      'status',
      'Status',
      (r) => (kind === 'tasks' ? <TaskStatus row={r} /> : <Status value={r.status} />),
      kind === 'tasks' ? (short ? 136 : 150) : 128,
    )
  if (kind === 'tasks' && !projectTasks)
    add(
      'priority',
      'Priority',
      (r) => <Priority row={r} />,
      profileWork ? 116 : 106,
      (r) => priorities.indexOf(r.priority!),
    )
  if (profileWork) {
    if (kind === 'tasks') {
      add('start', 'Start date', (r) => fmt(r.start), 128)
      add('end', 'Due date', (r) => <Due row={r} />, 128)
    } else {
      add(
        'start',
        'Date',
        (r) => {
          const start = fmt(r.start, 'date')
          const end = fmt(r.allDay ? dayjs(r.end).subtract(1, 'ms').toISOString() : r.end, 'date')
          return start === end ? (
            start
          ) : (
            <>
              {start}
              <small>to {end}</small>
            </>
          )
        },
        140,
      )
      add(
        'time',
        'Time',
        (r) => (r.allDay ? 'All day' : `${fmt(r.start, 'time')} – ${fmt(r.end, 'time')}`),
        164,
        (r) => (r.allDay ? '' : dayjs(r.start).tz(settings.timezone).format('HH:mm')),
      )
    }
  } else if (!['users', 'teams', 'clients', 'upstreams', 'projects'].includes(kind)) {
    if (!short && kind !== 'milestones' && kind !== 'tasks')
      add('start', 'Start', (r) => fmt(r.start), 190)
    add(
      'end',
      kind === 'tasks' ? 'Due date' : 'End',
      (r) => <Due row={r} />,
      short ? 120 : kind === 'tasks' ? 135 : 190,
    )
    if (!short && kind === 'tasks' && !projectTasks) add('start', 'Start', (r) => fmt(r.start), 135)
  }
  if (!profileWork && ['availability', 'schedules', 'standby', 'milestones'].includes(kind)) {
    related()
    add('location', 'Location / area', (r) => r.location || r.area)
    if (kind === 'availability') add('client', 'Client', (r) => r.client)
  }
  if (!short && !projectTasks && rows.some((row) => can(kind, row)))
    cols.push({
      key: 'edit',
      fixed: 'end',
      title: profileWork ? 'Actions' : undefined,
      align: profileWork ? 'center' : undefined,
      width: kind === 'projects' || kind === 'clients' ? 130 : 106,
      render: (_, row) => <Actions kind={kind} row={row} compact />,
    })
  return (
    <Table<Row>
      size={compact || short ? 'small' : 'middle'}
      rowKey="id"
      className="gridtable"
      sticky={!bounded}
      onChange={table.onChange}
      pagination={
        short
          ? false
          : {
              current: table.current,
              pageSize: table.size,
              showSizeChanger: true,
              hideOnSinglePage: true,
            }
      }
      columns={cols}
      dataSource={rows}
      scroll={{
        x: cols.reduce((n, c) => n + Number(c.width ?? 200), 0),
        y: bounded ? '100%' : undefined,
      }}
    />
  )
}
const columnLabels: Record<string, string> = {
  projectType: 'Type',
  hours: 'Used / allocated',
  remaining: 'Days left',
  dates: 'Planned dates',
  owner: 'PM/PIC',
  contractEnd: 'Contract / target',
}
const views: Partial<Record<Kind, string[]>> = {
  tasks: ['Table', 'Calendar'],
  projects: ['Grid', 'Table'],
  schedules: ['Calendar', 'Table'],
}
const byName = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
export function Collection({ kind, projectId }: { kind: Kind; projectId?: string }) {
  const { data, me, settings, admin, edit, can, name, today, logWork, mobile } = useOps()
  const company = kind === 'clients' || kind === 'upstreams'
  const directory = directoryTabs.some((tab) => tab === kind)
  const tabs = directoryTabs.filter((k) => admin || k !== 'teams')
  const directoryOptions = tabs.map((value) => ({
    value,
    label: value[0].toUpperCase() + value.slice(1),
  }))
  const listing = useQuery({
    queryKey: ['directory', me.id, kind],
    enabled: directory,
    staleTime: 0,
    queryFn: () => records(kind),
    placeholderData: directory ? data[kind] : undefined,
  })
  const pageURL = usePageURL()
  const services = kind === 'projects' && pageURL.params.get('model') === deliveryModels[1]
  const url = usePageURL(services ? 'service.' : '')
  const projectTasks = kind === 'tasks' && !!projectId
  const ui = useUI(),
    choices = projectTasks ? ['Table', 'Board'] : views[kind]
  const [allColumns, showAllColumns] = useState(false)
  const savedView = kind === 'projects' ? ui.projectViews?.[me.id] : undefined
  const [requestedView, setView] = url.field(
    'view',
    savedView === 'Table' ? 'Table' : (choices?.[0] ?? 'Table'),
    choices ?? ['Table'],
  )
  function changeView(value: string) {
    if (kind !== 'projects' || (value !== 'Grid' && value !== 'Table')) return setView(value)
    ui.set({ projectViews: { ...ui.projectViews, [me.id]: value } })
    pageURL.update({ view: value, 'service.view': value, page: '', 'service.page': '' })
  }
  const view = mobile
    ? kind === 'schedules' && requestedView === 'Calendar'
      ? 'Calendar'
      : 'List'
    : requestedView
  const taskQueue = kind === 'tasks' && !projectId
  const taskDesk = taskQueue && !mobile
  const portfolioDesk = kind === 'projects' && !mobile
  const directoryDesk = directory && !mobile
  const banner = taskDesk || portfolioDesk || directoryDesk
  const side = useWorkSidebar(kind)
  const [period, setPeriod] = url.field('filter', 'All', ['Open', 'Overdue', 'Today', 'Done'])
  const [scope] = url.field('scope', 'Team', ['Mine', 'Team'])
  const [q, search] = url.field('q'),
    [status, filter] = url.field('status'),
    [person, who] = url.field('person'),
    [priority, level] = url.field('priority'),
    [project, relate] = url.field('project'),
    [type, setType] = url.field('type'),
    [channel, setChannel] = url.field('channel'),
    [clientId, setClient] = url.field('clientId'),
    [upstreamId, setUpstream] = url.field('upstreamId'),
    [contract, setContract] = url.field('contract')
  const archive = url.params.get('archived') === '1'
  const newProjectId = projectId || ((taskQueue || kind === 'schedules') && project) || undefined
  const delayed = useDelay(q)
  const term = (directory ? q : delayed).toLowerCase()
  const source: Row[] = listing.data ?? data[kind]
  const matches = source.filter((r) => {
    const ids = people(r)
    if (
      !!r.archived !== archive ||
      (projectId && r.project !== projectId) ||
      (taskQueue && scope === 'Mine' && !ids.includes(me.id)) ||
      (person && !ids.includes(person)) ||
      (type && r.projectType !== type) ||
      (kind === 'projects' && (r.deliveryModel === 'Recurring service') !== services) ||
      (channel && r.salesChannel !== channel) ||
      (clientId && r.clientId !== clientId) ||
      (upstreamId && r.upstreamId !== upstreamId) ||
      (contract && contractStatus(r, today, settings.contractExpiryDays) !== contract) ||
      (priority && r.priority !== priority) ||
      (status && r.status !== status) ||
      (project && project !== r.project)
    )
      return false
    if (
      term &&
      ![
        titleOf(r),
        r.client,
        r.quotationNumber,
        r.poNumber,
        r.customerPic,
        r.deliveryModel === 'Recurring service' ? r.serviceHours : '',
        r.salesChannel,
        r.upstreamId && data.upstreams.find((u) => u.id === r.upstreamId)?.name,
        r.contactPerson,
        r.phone,
        r.email,
        r.address,
        r.projectType,
        r.deliveryModel,
        r.description,
        r.location,
        r.code,
        r.username,
        r.contact,
        r.position,
        r.area,
        ...ids.map(name),
      ]
        .join(' ')
        .toLowerCase()
        .includes(term)
    )
      return false
    return true
  })
  const open = taskDesk && !archive ? matches.filter(pending) : []
  const queues = {
    All: matches,
    Open: open,
    Overdue: open.filter((r) => r.end! < today),
    Today: open.filter((r) => r.end === today),
    Done: taskDesk ? matches.filter((r) => r.status === 'Done') : [],
  }
  const rows = taskDesk && !archive ? queues[period as keyof typeof queues] : matches
  if (directory) rows.sort((a, b) => byName.compare(titleOf(a), titleOf(b)))
  const headings: Record<Kind, string> = {
    users: 'Directory',
    clients: 'Directory',
    upstreams: 'Directory',
    projects: 'Projects & services',
    teams: 'Directory',
    tasks: 'Tasks',
    milestones: 'Milestones',
    schedules: 'Events',
    availability: 'Onsite duty',
    standby: 'Onsite duty',
  }
  const allowed =
    kind === 'milestones'
      ? admin ||
        data.projects.some((p) => (!projectId || p.id === projectId) && people(p).includes(me.id))
      : can(kind)
  const statuses = states[kind as keyof typeof states]
  const board = view === 'Board'
  const displayKey = board
    ? `board:${me.id}`
    : projectTasks
      ? 'projectTasks'
      : services
        ? 'services'
        : kind
  const removables =
    kind === 'tasks'
      ? projectTasks
        ? ['assignee', 'end']
        : ['priority', 'project', 'assignee', 'start', 'end']
      : kind === 'users'
        ? ['position', 'team', 'contact', 'username']
        : kind === 'teams'
          ? ['members']
          : company
            ? ['phone', 'email', 'address', 'projects']
            : kind === 'projects'
              ? [
                  'owner',
                  'progress',
                  'contractEnd',
                  'projectType',
                  'members',
                  ...(services ? ['remaining', 'hours'] : ['dates']),
                ]
              : ['project', 'location', 'start']
  if (kind === 'schedules' && view === 'Calendar')
    return (
      <Suspense fallback={<PageLoader label="Loading calendar…" />}>
        <Planning />
      </Suspense>
    )
  const filterCount = [
    status,
    contract,
    person,
    priority,
    project,
    archive,
    channel,
    clientId,
    upstreamId,
    type,
  ].filter(Boolean).length
  const tableView = view === 'Table'
  const primaryFilters = (
    <>
      {statuses && (
        <Select
          allowClear
          placeholder="Status"
          options={options(statuses)}
          value={status || undefined}
          onChange={(v) => filter(v ?? '')}
        />
      )}
      {kind === 'projects' && (
        <Select
          allowClear
          placeholder="Contract status"
          value={contract || undefined}
          options={options(contractStates)}
          onChange={(v) => setContract(v ?? '')}
        />
      )}
      {!directory && kind !== 'milestones' && (
        <Select
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          options={data.users.map((u) => ({ value: u.id, label: u.id === me.id ? 'Me' : u.name }))}
          placeholder="Member"
          value={person || undefined}
          onChange={(v) => who(v ?? '')}
        />
      )}
    </>
  )
  const panel = portfolioDesk || taskDesk
  const filterTitle = taskDesk ? 'Task filters' : services ? 'Service filters' : 'Project filters'
  const clearFilters = (
    <Button
      onClick={() => {
        url.update({
          status: '',
          priority: '',
          project: '',
          channel: '',
          clientId: '',
          upstreamId: '',
          type: '',
          contract: '',
          person: '',
          q: '',
          archived: '',
          ...(taskDesk && { filter: '' }),
          page: '',
        })
      }}
    >
      Clear filters
    </Button>
  )
  const filterButton = (
    <Button
      icon={<Funnel />}
      type={
        (board && filterCount) ||
        priority ||
        project ||
        archive ||
        channel ||
        clientId ||
        upstreamId ||
        type ||
        contract
          ? 'primary'
          : 'default'
      }
    >
      Filters{(mobile || board) && filterCount > 0 ? ` (${filterCount})` : ''}
    </Button>
  )
  const filterFields = (
    <div className={panel ? 'projectFilters' : 'stack recordFilters'}>
      {panel && !taskDesk && <h3>Work</h3>}
      {(mobile || panel || board) && primaryFilters}
      {['projects', 'tasks'].includes(kind) && (
        <Select
          allowClear
          placeholder="Priority"
          options={options(priorities)}
          value={priority || undefined}
          onChange={(v) => level(v ?? '')}
        />
      )}
      {kind === 'projects' && (
        <>
          <Select
            allowClear
            placeholder={services ? 'Service type' : 'Project type'}
            value={type || undefined}
            options={options([
              ...new Set([...settings.projectTypes, ...data.projects.map((r) => r.projectType)]),
            ])}
            onChange={(v) => setType(v ?? '')}
          />
          {panel && <h3>Client & sales</h3>}
          <Select
            allowClear
            placeholder="Sales channel"
            value={channel || undefined}
            options={options(salesChannels)}
            onChange={setChannel}
          />
          <Select
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="End client"
            value={clientId || undefined}
            options={data.clients.map((c) => ({ value: c.id, label: c.name }))}
            onChange={setClient}
          />
          <Select
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="Upstream company"
            value={upstreamId || undefined}
            options={data.upstreams.map((c) => ({ value: c.id, label: c.name }))}
            onChange={setUpstream}
          />
        </>
      )}
      {!projectId && !directory && kind !== 'projects' && (
        <Select
          allowClear
          placeholder="Project"
          options={projectGroups(data.projects, undefined, true)}
          value={project || undefined}
          onChange={(v) => relate(v ?? '')}
        />
      )}
      {(kind !== 'users' || admin) && (
        <Checkbox
          checked={archive}
          onChange={(e) => url.update({ archived: e.target.checked ? 1 : undefined, page: undefined })}
        >
          {kind === 'users' ? 'Deleted users only' : 'Archived only'}
        </Checkbox>
      )}
      {!panel && clearFilters}
    </div>
  )
  return (
    <div
      className={`page${mobile ? ' phoneCollection' : ''}${directory ? ' directoryPage' : ''}${kind === 'projects' ? ' portfolio' : ''}${panel ? ' workDesk' : ''}${taskDesk ? ' taskDesk' : ''}${board ? ' projectBoard' : ''}`}
    >
      {mobile && projectId ? (
        allowed &&
        !data.projects.find((p) => p.id === projectId)?.archived && (
          <Button
            className="projectCreate"
            type="primary"
            shape="circle"
            aria-label={`New ${labels[kind].toLowerCase()}`}
            icon={<Plus />}
            onClick={() => edit(kind, undefined, { project: projectId })}
          />
        )
      ) : (
        <div
          className={`${banner ? 'workOrbit deskBanner' : 'toolbar'}${directory ? ' directoryToolbar' : ''}`}
        >
          {directoryDesk || portfolioDesk ? (
            <div className="orbitTitle">
              <img
                src={
                  directoryDesk
                    ? '/orbi-directory.svg'
                    : services
                      ? '/orbi-service.svg'
                      : '/orbi-survey.svg'
                }
                alt=""
              />
              <h1>{headings[kind]}</h1>
            </div>
          ) : taskDesk ? (
            <div className="orbitTitle">
              <img src="/orbi-logbook.svg" alt="" />
              <div>
                <h1>Tasks</h1>
                <span>
                  {archive
                    ? `${countText(rows.length)} archived`
                    : `${countText(open.length)} open · ${countText(queues.Overdue.length)} overdue`}
                </span>
              </div>
            </div>
          ) : (
            !projectId && <h1>{headings[kind]}</h1>
          )}
          {banner && <div className="spacer" />}
          {taskQueue && (
            <Segmented
              aria-label="Show tasks for"
              options={['Mine', 'Team'].map(viewOption)}
              value={scope}
              onChange={(scope) => url.update({ scope, person: '', page: '' })}
            />
          )}
          {directory &&
            (mobile ? (
              <Select
                aria-label="Directory section"
                value={kind}
                options={directoryOptions}
                onChange={url.tab(tabs).onChange}
              />
            ) : (
              <Segmented
                aria-label="Directory section"
                value={kind}
                options={directoryOptions.map(({ value, label }) => ({
                  value,
                  icon: viewIcon(value),
                  label: (
                    <>
                      {label}
                      <b className="directoryCount">
                        {countText(
                          (value === kind ? source : data[value]).filter((r) => !r.archived).length,
                        )}
                      </b>
                    </>
                  ),
                }))}
                onChange={url.tab(tabs).onChange}
              />
            ))}
          {choices && !mobile && (
            <Segmented value={view} options={choices.map(viewOption)} onChange={changeView} />
          )}
          {!banner && <div className="spacer" />}
          {kind === 'schedules' && (
            <Button onClick={() => logWork({ project: project || undefined })} icon={<Plus />}>
              Add activity
            </Button>
          )}
          {allowed && (
            <Button
              type="primary"
              icon={<Plus />}
              onClick={() => edit(kind, undefined, newProjectId ? { project: newProjectId } : undefined)}
            >
              {`New ${labels[kind].toLowerCase()}`}
            </Button>
          )}
        </div>
      )}
      {kind === 'projects' && (
        <PortfolioSwitch services={services} select={(model) => pageURL.update({ model })} />
      )}
      {panel &&
        side.sidebar(
          filterTitle,
          <>
            {taskDesk && !archive && (
              <div className="workChoices" role="group" aria-label="Filter tasks">
                {Object.entries(queues).map(([label, items]) => (
                  <button
                    key={label}
                    aria-pressed={label === period}
                    onClick={() => setPeriod(label === 'All' ? '' : label)}
                  >
                    {viewIcon(label)}
                    {label}
                    <span>{countText(items.length)}</span>
                  </button>
                ))}
              </div>
            )}
            {filterFields}
          </>,
          clearFilters,
        )}
      <div className={tableView ? 'surface flush recordTable' : 'collectionViews'}>
        <ConfigProvider componentSize={tableView && !mobile && !banner ? 'small' : 'middle'}>
          <div className="toolbar filters">
            {panel && side.trigger(filterTitle, filterCount)}
            <Input
              allowClear
              placeholder={
                taskDesk || board
                  ? 'Search tasks'
                  : kind === 'projects'
                    ? 'Search name, code or client'
                    : 'Search'
              }
              prefix={<Search />}
              aria-label={`Search ${services ? 'recurring services' : labels[kind].toLowerCase()}`}
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            {!mobile && !panel && !board && primaryFilters}
            {!panel && (
              <Popover trigger="click" title="Filters & display" content={filterFields}>
                {filterButton}
              </Popover>
            )}
            <div className="spacer" />
            <span className="muted">
              {taskDesk && !archive && `${period} · `}
              {countText(rows.length)}{' '}
              {taskDesk || board
                ? rows.length === 1
                  ? 'task'
                  : 'tasks'
                : rows.length === 1
                  ? 'record'
                  : 'records'}
            </span>
            {(tableView || board) && (
              <Popover
                trigger="click"
                title={board ? 'Card details' : 'Table display'}
                content={
                  <div className="stack">
                    {!board && (
                      <Checkbox
                        checked={ui.compact}
                        onChange={(e) => ui.set({ compact: e.target.checked })}
                      >
                        Compact rows
                      </Checkbox>
                    )}
                    {board && (
                      <Checkbox checked={allColumns} onChange={(e) => showAllColumns(e.target.checked)}>
                        Show all columns
                      </Checkbox>
                    )}
                    {(board ? ['Priority', 'Due date', 'Checklist', 'People'] : removables).map(
                      (col) => (
                        <Checkbox
                          key={col}
                          checked={!ui.hidden[displayKey]?.includes(col)}
                          onChange={(e) =>
                            ui.set({
                              hidden: {
                                ...ui.hidden,
                                [displayKey]: e.target.checked
                                  ? ui.hidden[displayKey].filter((v) => v !== col)
                                  : [...(ui.hidden[displayKey] ?? []), col],
                              },
                            })
                          }
                        >
                          {projectTasks && col === 'end'
                            ? 'Due date'
                            : services && col === 'owner'
                              ? 'Service manager'
                              : (columnLabels[col] ?? col)}
                        </Checkbox>
                      ),
                    )}
                    {board && (
                      <Button
                        size="small"
                        onClick={() => {
                          showAllColumns(false)
                          ui.set({
                            hidden: { ...ui.hidden, [displayKey]: [] },
                            boards: { ...ui.boards, [me.id]: { columns: [], cards: [], collapsed: [] } },
                          })
                        }}
                      >
                        Reset board layout
                      </Button>
                    )}
                  </div>
                }
              >
                <Button aria-label={board ? 'Card details' : 'Table settings'} icon={<Settings2 />}>
                  {board && !mobile && 'Customize'}
                </Button>
              </Popover>
            )}
          </div>
        </ConfigProvider>
        <Suspense fallback={<Loading />}>
          {directory && listing.error && <Retry error={listing.error} retry={listing.refetch} />}
          {board && projectId ? (
            <Board
              rows={rows}
              projectId={projectId}
              allColumns={allColumns}
              hidden={ui.hidden[displayKey] ?? []}
            />
          ) : view === 'Calendar' ? (
            <Planning projectId={newProjectId} tasks={rows} />
          ) : view === 'Grid' ? (
            <div className="scroll portfolioGrid">
              <div className="cards">
                {rows.map((r) => (
                  <ProjectCard key={r.id} row={r} />
                ))}
                {rows.length > 0 && portfolioSlots}
              </div>
              {rows.length > 0 && <div className="cards portfolioFill">{portfolioSlots}</div>}
              {!rows.length && (
                <Empty
                  image="/quiet-orbit.svg"
                  description={`No matching ${services ? 'services' : 'projects'}`}
                />
              )}
            </div>
          ) : (
            <GridTable
              key={kind}
              kind={kind}
              rows={rows}
              projectTasks={projectTasks}
              services={services}
              bounded={directory || taskDesk}
            />
          )}
        </Suspense>
      </div>
    </div>
  )
}
