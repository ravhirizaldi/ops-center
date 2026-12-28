import { lazy, Suspense, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router'
import { App, Button, Checkbox, Drawer, Form, Input, InputNumber, Modal, Space, Switch } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import {
  serviceCoverage,
  salesChannels,
  people,
  eventTypes,
  labels,
  parseRecord,
  meetingProvider,
  splitMeeting,
  zoomInvitation,
  priorities,
  schemas,
  states,
  type Row,
} from '@ops/shared'
import { dayjs, projectGroups, useGuard, useOps, api, options, type Editor } from './store'
import { ZodError } from 'zod'
import { Clock, PhoneDate, DrawerDate, DrawerRange } from './Clock'
import { AssignmentPicker, AutoComplete, MultiChoice, Select } from './Pickers'
import { plain, TextBox } from './Notes'
import { MeetingRooms } from './MeetingRooms'

const Logo = lazy(() => import('./Logo'))

export const projectLabels: Record<string, string> = {
  owner: 'PM/PIC',
  quotationNumber: 'Quotation number',
  poNumber: 'PO number',
  customerPic: 'Customer PIC',
  serviceHours: 'Service hours',
}
const captions: Record<string, string> = {
  ...projectLabels,
  end: 'End',
  actual: 'Actual completion',
  code: 'Project code',
  projectType: 'Project type',
  frequency: 'Maintenance frequency',
  allocatedHours: 'Allocated hours per contract',
  contractStart: 'Contract start date',
  contractEnd: 'Contract end date',
  member: 'Member',
  assignees: 'Assign to',
  allDay: 'All day',
  spent: 'Actual hours',
  estimated: 'Estimated hours',
  weight: 'Progress weight',
  type: 'Event type',
  task: 'Related task',
  area: 'Operational area',
  backup: 'Backup member',
  category: 'Coverage category',
  contact: 'Contact information',
  contactPerson: 'Contact person',
  clientId: 'End client',
  upstreamId: 'Upstream company',
  salesChannel: 'Sales channel',
  visitDate: 'Visit date',
  startTime: 'From',
  endTime: 'Until',
  superior: 'Reporting superior',
}
const required = new Set([
  'title',
  'name',
  'code',
  'projectType',
  'upstreamId',
  'owner',
  'username',
  'role',
  'start',
  'end',
  'status',
  'type',
  'priority',
  'organizer',
  'member',
  'category',
  'weight',
  'password',
])
import { discardChanges, useFeedback } from './Feedback'
export function EditDrawer({ kind, row, initial, followUpOf, close }: Editor & { close: () => void }) {
  const navigate = useNavigate()
  const { settings, me, data, admin, today, save, edit, mobile, fmt } = useOps()
  // Keep the same date fields mounted when the phone rotates mid-edit.
  const [nativeTaskDates] = useState(mobile)
  const another = useRef(false)
  const { modal } = App.useApp()
  const message = useFeedback()
  const [form] = Form.useForm(),
    [busy, set] = useState(false),
    [dirty, mark] = useState(false)
  useGuard(dirty)
  const timed = ['schedules', 'availability', 'standby'].includes(kind)
  const event = row ?? initial
  const defaultSelf = kind === 'tasks' && !event?.assignee
  const visit =
    kind === 'schedules' &&
    event?.type === 'Onsite Visit' &&
    dayjs(event.start)
      .tz(settings.timezone)
      .isSame(
        dayjs(event.end)
          .subtract(event.allDay ? 1 : 0, 'ms')
          .tz(settings.timezone),
        'day',
      )
  const subcontract = Form.useWatch('salesChannel', form) === 'Upstream subcontract'
  const recurring = kind === 'projects' && event?.deliveryModel === 'Recurring service'
  const coverage: string[] = Form.useWatch('coverage', form) ?? event?.coverage ?? []
  const origin = data.projects.find((p) => p.id === event?.originProject)
  const clientLocked = !!origin || (!!row && data.projects.some((p) => p.originProject === row.id))
  const serviceLabels: Record<string, string> = {
    code: 'Service code',
    name: 'Service name',
    projectType: 'Service type',
    owner: 'Service manager',
    members: 'Assigned engineers',
    poNumber: 'Service PO number',
    quotationNumber: 'Service quotation number',
  }
  const clientId = Form.useWatch('clientId', form)
  const visitClient = Form.useWatch('client', form)
  const visitProject = Form.useWatch('project', form)
  const eventType = Form.useWatch('type', form)
  const availability = Form.useWatch('status', form)
  const onsite =
    visit ||
    (kind === 'schedules' && (eventType ?? event?.type) === 'Onsite Visit') ||
    (kind === 'availability' && (availability ?? event?.status) === 'Onsite')
  const linkedClient = event?.project && data.projects.find((p) => p.id === event.project)?.client
  const fields = Object.keys(schemas[kind].shape).filter(
    (k) =>
      k !== 'archived' &&
      k !== 'collaborators' &&
      k !== 'assignee' &&
      k !== 'minutes' &&
      k !== 'deliveryModel' &&
      k !== 'originProject' &&
      (k !== 'coverage' || recurring) &&
      (k !== 'frequency' || (recurring && coverage.includes('Scheduled maintenance'))) &&
      (k !== 'allocatedHours' || (recurring && coverage.includes('Hour-based support'))) &&
      !(
        recurring &&
        (!row || (row.start === row.contractStart && row.end === row.contractEnd)) &&
        ['start', 'end'].includes(k)
      ) &&
      !(recurring && !row && k === 'actual') &&
      !(kind === 'tasks' && !nativeTaskDates && k === 'end') &&
      !(kind === 'projects' && k === 'client') &&
      (k !== 'upstreamId' || subcontract) &&
      (k !== 'serviceHours' || recurring),
  )
  if (!row && kind === 'users') fields.push('password')
  if (kind === 'tasks') fields.push('assignees')
  const order = [
    'name',
    'logo',
    'title',
    'code',
    'clientId',
    'salesChannel',
    'upstreamId',
    'client',
    'projectType',
    'coverage',
    'frequency',
    'allocatedHours',
    'serviceHours',
    'quotationNumber',
    'poNumber',
    'owner',
    'customerPic',
    'username',
    'password',
    'description',
    'meetingLinks',
    'project',
    'task',
    'members',
    'assignees',
    'organizer',
    'participants',
    'member',
    'backup',
    'category',
    'type',
    'status',
    'priority',
    'allDay',
    'start',
    'end',
    'contractStart',
    'contractEnd',
    'actual',
  ]
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : 100)
  fields.sort((a, b) => rank(a) - rank(b))
  const moment = dayjs().tz(settings.timezone)
  const start =
    kind === 'availability'
      ? `${today} ${settings.hours.start}`
      : moment.startOf('minute').format('YYYY-MM-DD HH:mm')
  const end =
    kind === 'availability'
      ? `${today} ${settings.hours.end}`
      : moment.add(1, 'hour').format('YYYY-MM-DD HH:mm')
  const r: Partial<Row> = {
    member: me.id,
    owner: me.id,
    organizer: me.id,
    role: 'Member',
    active: true,
    status: kind === 'projects' ? settings.projectStatus : states[kind as keyof typeof states]?.[0],
    priority: settings.defaultPriority,
    projectType:
      (recurring && settings.projectTypes.find((t) => /maintenance|support|managed/i.test(t))) ||
      settings.projectTypes[0],
    deliveryModel: 'Project-based',
    salesChannel: 'Internal sales',
    type: 'Meeting',
    category: settings.standbyCategories[0],
    weight: 1,
    ...initial,
    ...row,
  }
  const local = (v?: string | null) =>
    v
      ? dayjs.utc(v.length === 10 ? v : dayjs(v).tz(settings.timezone).format('YYYY-MM-DD HH:mm:ss'))
      : null
  const values = {
    ...r,
    ...(kind === 'tasks' && {
      assignees: [...new Set([...(r.assignee ? [r.assignee] : []), ...(r.collaborators ?? [])])],
    }),
    ...(kind === 'schedules' || kind === 'availability' ? { client: linkedClient || r.client } : {}),
    start: local(r.start) ?? dayjs.utc(timed ? start : today),
    end: local(r.end) ?? dayjs.utc(timed ? end : today),
    actual: local(r.actual),
    contractStart: local(r.contractStart),
    contractEnd: local(r.contractEnd),
  }
  const allDay = Form.useWatch('allDay', form)
  function collectRooms() {
    if (kind !== 'schedules' || form.getFieldValue('type') !== 'Meeting') return
    const { description, location, meetingLinks = [], title } = form.getFieldsValue()
    const next = splitMeeting(description, location)
    if (!next.meetingLinks.length) return
    form.setFieldsValue({ ...next, meetingLinks: [...new Set([...meetingLinks, ...next.meetingLinks])] })
    const providers = [...new Set(next.meetingLinks.map(meetingProvider))]
    const invite =
      next.description !== description && providers.includes('Zoom')
        ? zoomInvitation(plain(description))
        : undefined
    if (invite?.topic && !title?.trim()) form.setFieldValue('title', invite.topic.slice(0, 150))
    if (!invite?.start) {
      if (mobile) message.success(`${providers.join(', ')} link detected`, 'meeting-link')
      return
    }
    const detected = dayjs.tz(invite.start, invite.timezone ?? settings.timezone)
    const start = detected.toISOString(),
      end = detected.add(1, 'hour').toISOString()
    form.setFieldsValue({ allDay: false, start: local(start), end: local(end) })
    message.success(
      `Zoom: ${fmt(start)} – ${fmt(end, fmt(start, 'date') === fmt(end, 'date') ? 'time' : 'full')} (${settings.timezone})`,
    )
  }
  if (visit)
    fields.splice(
      0,
      fields.length,
      'participants',
      'title',
      'client',
      'project',
      'task',
      'location',
      'visitDate',
      'allDay',
      ...((allDay ?? r.allDay) ? [] : ['startTime', 'endTime']),
      ...(row ? ['status'] : []),
      'description',
    )
  else if (kind === 'schedules') fields.splice(fields.indexOf('project'), 0, 'client')
  async function submit(input: Record<string, unknown>) {
    const repeat = another.current
    another.current = false
    set(true)
    try {
      const out = { ...input, id: row?.id, version: row?.version } as Record<string, unknown>
      const logo = input.logo instanceof File ? input.logo : undefined
      if (logo || input.logo === undefined) out.logo = row?.logo
      else if (input.logo === '') out.logo = null
      if (kind === 'schedules') out.minutes = row?.minutes ?? ''
      if (kind === 'tasks') {
        const [primary, ...collaborators] = input.assignees as string[]
        out.assignee = primary ?? (defaultSelf ? me.id : undefined)
        out.collaborators = collaborators
        delete out.assignees
      }
      if (kind === 'tasks' && input.dateRange) {
        const [start, end] = input.dateRange as [dayjs.Dayjs, dayjs.Dayjs]
        out.start = start
        out.end = end
        delete out.dateRange
      }
      if (kind === 'projects') {
        out.deliveryModel = r.deliveryModel
        out.originProject = r.originProject
        if (recurring && !fields.includes('start')) {
          out.start = input.contractStart
          out.end = input.contractEnd
        }
        if (!subcontract) out.upstreamId = null
        if (!recurring) out.serviceHours = row?.serviceHours ?? ''
        if (!row?.clientId && !input.clientId) out.client = row?.client
      }
      if (visit) {
        const date = input.visitDate as dayjs.Dayjs
        out.type = 'Onsite Visit'
        out.organizer = r.organizer
        out.status = input.status ?? 'Scheduled'
        out.start = dayjs
          .tz(`${date.format('YYYY-MM-DD')} ${allDay ? '00:00' : input.startTime}`, settings.timezone)
          .toISOString()
        out.end = dayjs
          .tz(
            `${date.add(allDay ? 1 : 0, 'day').format('YYYY-MM-DD')} ${allDay ? '00:00' : input.endTime}`,
            settings.timezone,
          )
          .toISOString()
      }
      for (const key of ['start', 'end', 'actual', 'contractStart', 'contractEnd']) {
        const d = out[key]
        if (dayjs.isDayjs(d))
          out[key] = timed
            ? dayjs
                .tz(d.format(allDay ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm'), settings.timezone)
                .toISOString()
            : d.format('YYYY-MM-DD')
      }
      parseRecord(kind, out)
      await save(kind, out, followUpOf, logo)
      if (kind === 'projects' && !row) {
        // Release the draft navigation guard before changing tabs.
        flushSync(close)
        navigate(recurring ? '/projects?model=Recurring+service' : '/projects')
        if (repeat) edit('projects', undefined, { deliveryModel: r.deliveryModel })
        return
      }
      close()
    } catch (e) {
      if (e instanceof ZodError)
        message.error(e.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; '))
    } finally {
      set(false)
    }
  }
  async function cancel() {
    if (!dirty || (await modal.confirm(discardChanges))) close()
  }
  function control(key: string) {
    const choose = (vals: readonly string[]) => <Select options={options(vals)} />
    if (key === 'status')
      return choose(
        states[kind as keyof typeof states].filter((v) => admin || v !== 'Cancelled' || r.status === v),
      )
    if (key === 'type') return choose(eventTypes)
    if (key === 'projectType') return choose(settings.projectTypes)
    if (key === 'coverage') return <MultiChoice options={options(serviceCoverage)} />
    if (key === 'frequency')
      return (
        <AutoComplete
          options={options(['Weekly', 'Monthly', 'Quarterly', 'Semiannual', 'Annual'])}
          placeholder="Select or enter a custom schedule"
          maxLength={250}
        />
      )
    if (key === 'allocatedHours')
      return <InputNumber min={0.01} max={1000000} precision={2} style={{ width: '100%' }} />
    if (key === 'serviceHours')
      return (
        <AutoComplete
          options={options(['24x7', '8x5', '12x7', '8x6'])}
          placeholder="24x7 or custom hours"
          maxLength={250}
        />
      )
    if (key === 'customerPic') {
      const contact = data.clients.find((c) => c.id === clientId)?.contactPerson
      return (
        <AutoComplete
          options={contact ? options([contact]) : []}
          placeholder="Name or client contact"
          maxLength={250}
        />
      )
    }
    if (key === 'quotationNumber' || key === 'poNumber') return <Input maxLength={250} />
    if (key === 'salesChannel')
      return <Select placeholder="Choose sales channel" options={options(salesChannels)} />
    if (key === 'clientId' || key === 'upstreamId') {
      const list = key === 'clientId' ? data.clients : data.upstreams
      return (
        <Select
          allowClear={key !== 'clientId' || (!!row && !row.clientId)}
          disabled={key === 'clientId' && clientLocked}
          showSearch={{ optionFilterProp: 'label' }}
          placeholder={key === 'clientId' ? row?.client || 'Select client' : 'Select upstream company'}
          notFoundContent="Add companies in Directory"
          options={list
            .filter((item) => !item.archived || item.id === row?.[key])
            .map((item) => ({ value: item.id, label: item.name, disabled: item.archived }))}
        />
      )
    }
    if ((onsite || kind === 'schedules') && key === 'client') {
      const clients = new Set(data.clients.filter((c) => !c.archived).map((c) => c.name))
      for (const p of data.projects) if (!p.archived && !p.clientId && p.client) clients.add(p.client)
      return <Select allowClear showSearch placeholder="Select client" options={options([...clients])} />
    }
    if ((onsite || kind === 'schedules') && key === 'project')
      return (
        <Select
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          disabled={!visitClient}
          placeholder={visitClient ? 'Select project' : 'Select a client first'}
          notFoundContent="No matching projects"
          options={projectGroups(
            data.projects.filter(
              (p) => (!p.archived && p.client === visitClient) || p.id === form.getFieldValue('project'),
            ),
          )}
        />
      )
    if (kind === 'schedules' && key === 'task')
      return (
        <Select
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          disabled={!visitProject}
          placeholder={visitProject ? 'Optional' : 'Select a project first'}
          notFoundContent="No matching tasks"
          options={data.tasks
            .filter(
              (t) => (!t.archived && t.project === visitProject) || t.id === form.getFieldValue('task'),
            )
            .map((t) => ({ value: t.id, label: t.title }))}
        />
      )
    if (key === 'client') return <ClientInput />
    if (onsite && key === 'location')
      return <Input maxLength={250} placeholder="Site, branch or street address" />
    if (kind === 'schedules' && key === 'location')
      return (
        <Input
          onBlur={collectRooms}
          onChange={(e) => {
            const input = e.nativeEvent as InputEvent
            if (input.inputType === 'insertFromPaste' || (input.data?.length ?? 0) > 1) collectRooms()
          }}
        />
      )
    if (visit && key === 'title') return <Input maxLength={150} placeholder="e.g. Network maintenance" />
    if (mobile && ['start', 'end', 'visitDate', 'actual', 'contractStart', 'contractEnd'].includes(key))
      return <PhoneDate timed={timed && !allDay && key !== 'visitDate'} />
    if (key === 'visitDate')
      return <DrawerDate allowClear={false} format={settings.dateFormat} style={{ width: '100%' }} />
    if (key === 'startTime' || key === 'endTime') return <Clock />
    if (key === 'priority') return choose(priorities)
    if (key === 'category') return choose(settings.standbyCategories)
    if (key === 'role') return choose(['Member', 'Administrator'])
    if (key === 'password') return <Input.Password autoComplete="new-password" />
    if (['description', 'notes'].includes(key))
      return (
        <TextBox
          label={key === 'notes' ? 'Notes' : 'Description'}
          onCommit={kind === 'schedules' ? collectRooms : undefined}
        />
      )
    if (['start', 'end', 'actual', 'contractStart', 'contractEnd'].includes(key))
      return (
        <DrawerDate
          format={`${settings.dateFormat}${timed && !allDay ? ' ' + settings.timeFormat : ''}`}
          showTime={timed && !allDay ? { format: settings.timeFormat } : false}
          style={{ width: '100%' }}
        />
      )
    if (['estimated', 'spent', 'weight'].includes(key))
      return <InputNumber min={key === 'weight' ? 0.01 : 0} style={{ width: '100%' }} />
    if (['allDay', 'active'].includes(key)) return <Switch />
    if (['members', 'assignees', 'participants'].includes(key))
      return <AssignmentPicker task={key === 'assignees'} defaultSelf={defaultSelf} />
    if (
      [
        'owner',
        'organizer',
        'member',
        'backup',
        'superior',
        'dependencies',
        'team',
        'project',
        'task',
      ].includes(key)
    ) {
      const list =
        key === 'team'
          ? data.teams
          : key === 'dependencies' || key === 'task'
            ? data.tasks
            : key === 'project'
              ? data.projects
              : data.users
      return (
        <Select<string | string[]>
          showSearch={{ optionFilterProp: 'label' }}
          disabled={
            (!!followUpOf && key === 'project') ||
            (!admin &&
              (['owner', 'organizer'].includes(key) || (key === 'member' && kind === 'availability')))
          }
          allowClear
          mode={key === 'dependencies' ? 'multiple' : undefined}
          options={
            key === 'project'
              ? projectGroups(data.projects.filter((p) => !p.archived || p.id === r.project))
              : list
                  .filter(
                    (item) =>
                      row?.[key as keyof Row] === item.id ||
                      (!('archived' in item && item.archived) &&
                        !('active' in item && !item.active) &&
                        item.id !== row?.id),
                  )
                  .map((item) => ({
                    value: item.id,
                    label:
                      'name' in item
                        ? 'active' in item && item.archived
                          ? `${item.name} (Deleted user)`
                          : item.name
                        : item.title,
                    disabled: item.archived || ('active' in item && !item.active),
                  }))
          }
        />
      )
    }
    if (key === 'title')
      return (
        <Input
          maxLength={150}
          autoCapitalize="sentences"
          placeholder={
            kind === 'tasks' ? 'What needs doing?' : kind === 'schedules' ? 'Event title' : 'Title'
          }
        />
      )
    return <Input />
  }
  return (
    <Drawer
      open
      rootClassName="recordEditor"
      push={!mobile}
      size={mobile ? '100%' : 580}
      title={
        recurring
          ? origin && !row
            ? 'Start maintenance'
            : row
              ? 'Edit service'
              : 'New service'
          : visit
            ? row
              ? 'Edit visit'
              : 'Plan visit'
            : `${row ? 'Edit' : 'New'} ${labels[kind].toLowerCase()}`
      }
      onClose={cancel}
      footer={
        <Space wrap>
          <Button
            loading={busy}
            type="primary"
            onClick={() => {
              another.current = false
              form.submit()
            }}
          >
            Save
          </Button>
          {kind === 'projects' && !row && !origin && (
            <Button
              disabled={busy}
              onClick={() => {
                another.current = true
                form.submit()
              }}
            >
              Save &amp; add another
            </Button>
          )}
          <Button disabled={busy} onClick={cancel}>
            Cancel
          </Button>
        </Space>
      }
    >
      <Form
        layout="vertical"
        form={form}
        initialValues={
          visit
            ? {
                ...values,
                participants: row ? people(row) : r.participants,
                visitDate: values.start,
                startTime: r.allDay ? settings.hours.start : values.start.format('HH:mm'),
                endTime: r.allDay ? settings.hours.end : values.end.format('HH:mm'),
              }
            : values
        }
        onFinish={submit}
        scrollToFirstError={{ focus: true }}
        onFinishFailed={({ errorFields }) => {
          another.current = false
          message.error(errorFields[0].errors[0], 'Check the required fields')
        }}
        onValuesChange={(changed) => {
          mark(true)
          if (changed.type === 'Meeting') collectRooms()
          if (changed.salesChannel) form.setFieldValue('upstreamId', null)
          if (changed.type === 'Onsite Visit' || changed.status === 'Onsite') {
            const project = data.projects.find((p) => p.id === form.getFieldValue('project'))
            form.setFieldsValue({
              client: project?.client,
              project: project?.client ? project.id : null,
              task: null,
            })
          }
          if ((onsite || kind === 'schedules') && 'client' in changed)
            form.setFieldValue('project', null)
          if (kind === 'schedules' && ('client' in changed || 'project' in changed))
            form.setFieldValue('task', null)
        }}
        className="fields"
      >
        {origin && (
          <div className="wide">
            Originating project: <strong>{origin.name}</strong>
            {origin.poNumber && <div className="muted">Project PO: {origin.poNumber}</div>}
          </div>
        )}
        {fields.map((key) =>
          key === 'logo' ? (
            settings.enableUploads && (
              <Suspense key={key}>
                <Form.Item name="logo" label="Company logo" className="wide">
                  <Logo company />
                </Form.Item>
              </Suspense>
            )
          ) : key === 'meetingLinks' ? (
            <Form.Item key={key} name={key} noStyle>
              <MeetingRooms />
            </Form.Item>
          ) : key === 'checklist' ? (
            <div className="wide" key={key}>
              <h3>Checklist</h3>
              <Form.List name="checklist">
                {(items, { add, remove }) => (
                  <>
                    {items.map((item) => (
                      <div className="row" key={item.key}>
                        <Form.Item name={[item.name, 'done']} valuePropName="checked">
                          <Checkbox />
                        </Form.Item>
                        <Form.Item
                          className="grow"
                          name={[item.name, 'label']}
                          rules={[{ required: true }]}
                        >
                          <Input />
                        </Form.Item>
                        <Button
                          icon={<DeleteOutlined />}
                          aria-label="Remove item"
                          onClick={() => remove(item.name)}
                        />
                      </div>
                    ))}
                    <Button icon={<PlusOutlined />} onClick={() => add({ label: '', done: false })}>
                      Add item
                    </Button>
                  </>
                )}
              </Form.List>
            </div>
          ) : !nativeTaskDates && kind === 'tasks' && key === 'start' ? (
            <Form.Item
              key="dateRange"
              name="dateRange"
              label="Date range"
              className="wide"
              initialValue={[values.start, values.end]}
              rules={[{ required: true, type: 'array', len: 2 }]}
            >
              <DrawerRange
                allowClear={false}
                placeholder={['Start', 'Due date']}
                format={settings.dateFormat}
                style={{ width: '100%' }}
              />
            </Form.Item>
          ) : (
            <Form.Item
              key={key}
              name={key}
              extra={
                kind === 'schedules' && key === 'description' && (eventType ?? r.type) === 'Meeting'
                  ? 'Paste a meeting link for a Join button, or a Zoom invite in English or Indonesian to fill the title and time.'
                  : undefined
              }
              className={
                [
                  'name',
                  'title',
                  'description',
                  'notes',
                  'members',
                  'participants',
                  'assignees',
                  'dependencies',
                  'password',
                  'address',
                  'serviceHours',
                  'coverage',
                ].includes(key) ||
                (mobile && timed && !allDay && ['start', 'end'].includes(key)) ||
                (onsite && ['location', 'task'].includes(key))
                  ? 'wide'
                  : ''
              }
              label={
                kind === 'tasks' && key === 'end'
                  ? 'Due date'
                  : recurring && serviceLabels[key]
                    ? serviceLabels[key]
                    : visit && key === 'participants'
                      ? 'Engineers'
                      : onsite && key === 'location'
                        ? 'Destination'
                        : kind === 'schedules' && key === 'task'
                          ? 'Related task (optional)'
                          : visit && key === 'title'
                            ? 'Visit purpose'
                            : key === 'end' && kind === 'projects'
                              ? 'Target completion'
                              : key === 'end' && allDay
                                ? 'End (exclusive)'
                                : (captions[key] ?? key[0].toUpperCase() + key.slice(1))
              }
              rules={[
                {
                  required:
                    required.has(key) ||
                    (key === 'assignees' && !defaultSelf) ||
                    ['allocatedHours', 'frequency'].includes(key) ||
                    (recurring &&
                      (!row ||
                        coverage.includes('Hour-based support') ||
                        (!!row.contractStart && !!row.contractEnd)) &&
                      ['contractStart', 'contractEnd'].includes(key)) ||
                    (kind === 'projects' && key === 'clientId' && (!row || !!row.clientId)) ||
                    (onsite &&
                      kind === 'schedules' &&
                      ['client', 'project', 'location'].includes(key)) ||
                    (kind === 'milestones' && key === 'project') ||
                    (visit && ['participants', 'visitDate', 'startTime', 'endTime'].includes(key)),
                },
                ...(key === 'password' ? [{ min: 12, max: 128 }] : []),
              ]}
              valuePropName={['active', 'allDay'].includes(key) ? 'checked' : 'value'}
            >
              {control(key)}
            </Form.Item>
          ),
        )}
      </Form>
    </Drawer>
  )
}
export function ClientInput({ placeholder, ...props }: { placeholder?: string }) {
  const { data } = useOps()
  return (
    <AutoComplete
      {...props}
      options={data.clients.filter((c) => !c.archived).map((c) => ({ value: c.name }))}
      showSearch={{
        filterOption: (text, item) => String(item?.value).toLowerCase().includes(text.toLowerCase()),
      }}
    >
      <Input maxLength={250} placeholder={placeholder} />
    </AutoComplete>
  )
}
export function Password({ user, close }: { user: string; close: () => void }) {
  const message = useFeedback()
  const [busy, set] = useState(false)
  const { me, run, endSession } = useOps(),
    self = user === me.id
  const [form] = Form.useForm()
  return (
    <Modal
      open
      title={self ? 'Change password' : 'Reset password'}
      onCancel={close}
      onOk={() => form.submit()}
      okText="Save and revoke sessions"
      confirmLoading={busy}
    >
      <Form
        layout="vertical"
        form={form}
        onFinishFailed={({ errorFields }) =>
          message.error(errorFields[0].errors[0], 'Check your password')
        }
        onFinish={async (v) => {
          set(true)
          const ok = await run(() => api('password', 'POST', { user, ...v }), 'Password changed').catch(
            () => null,
          )
          set(false)
          if (!ok) return
          close()
          if (self) endSession()
        }}
      >
        {self && (
          <Form.Item label="Current password" name="current" rules={[{ required: true }]}>
            <Input.Password autoComplete="current-password" />
          </Form.Item>
        )}
        <Form.Item label="New password" name="password" rules={[{ required: true, min: 12, max: 128 }]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  )
}
