import { useRef, useState } from 'react'
import { BriefcaseBusiness, ChevronDown } from 'lucide-react'
import { App, Button, Checkbox, Drawer, Form, Input, Space, type UploadFile } from 'antd'
import { FileDrop } from './FileDrop'
import {
  dailyInput,
  dailyStates,
  minutes,
  overlappingEvents,
  states,
  workModes,
  type Daily,
} from '@ops/shared'
import { api, dayjs, options, projectGroups, refresh, useGuard, useOps, type DailyDraft } from './store'
import { assignedEvents, eventFields, onDate, dateKey, duration, useDaily } from './daily'
import { discardChanges, drawerSize, SaveButton, useFeedback } from './Feedback'
import { Clock, PhoneDate, DrawerDate } from './Clock'
import { AutoComplete, Select } from './Pickers'
import { TextBox } from './Notes'

export default function DailyEditor({ draft, close }: { draft: DailyDraft; close: () => void }) {
  const { settings, me, today, now, data, admin, can, mobile } = useOps()
  const { modal } = App.useApp()
  const message = useFeedback()
  const { row, copy } = draft
  const context = useRef<HTMLDetailsElement>(null)
  const { data: recent = [] } = useDaily({ member: me.id, recent: true })
  const [form] = Form.useForm(),
    [dirty, mark] = useState(false),
    [action, saving] = useState<false | 'save' | 'another'>(false)
  const busy = !!action
  const [files, setFiles] = useState<UploadFile[]>([]),
    [saved, remember] = useState<Daily>(),
    [taskVersion, observe] = useState<number>()
  const taskId = Form.useWatch('task', form),
    projectId = Form.useWatch('project', form)
  const startTime = Form.useWatch('startTime', form),
    endTime = Form.useWatch('endTime', form)
  const task = data.tasks.find((t) => t.id === taskId)
  const eventId = Form.useWatch('event', form)
  const date = Form.useWatch('date', form)?.format(dateKey) ?? today
  const member = row?.member ?? me.id
  const events = assignedEvents(data, member)
  const eventVersion = useRef(events.find((e) => e.id === draft.initial?.event)?.version)
  const preserveWork = useRef(!!row || !!copy || !!draft.task || !!draft.project)
  const overlaps = overlappingEvents(events, member)
  const choices = events.filter(onDate(date, settings.timezone))
  const selectedEvent = data.schedules.find((e) => e.id === eventId)
  const dayEntries = useDaily({ member, from: date, to: date })
  const alreadyLogged = (id: string) => dayEntries.data?.some((a) => a.event === id && a.id !== row?.id)
  const client = Form.useWatch('client', form)
  const clientId = data.clients.find((c) => c.name === client)?.id
  const projects = data.projects.filter((p) => !p.archived || p.id === row?.project)
  const projectClient = (id?: string | null) => projects.find((p) => p.id === id)?.client
  const clients = new Set(data.clients.filter((c) => !c.archived).map((c) => c.name))
  for (const p of projects) if (!p.clientId && p.client) clients.add(p.client)
  const tasks = data.tasks.filter((t) => !t.archived || t.id === row?.task)
  const recentIds = new Set(recent.map((r) => r.project).filter(Boolean))
  const service = projects.find(
    (p) => p.id === projectId && p.deliveryModel === 'Recurring service' && p.allocatedHours,
  )
  const inContract =
    service?.contractStart &&
    service.contractEnd &&
    service.contractStart <= date &&
    date <= service.contractEnd
  const projectOptions = projectGroups(
    [...recentIds]
      .map((id) => projects.find((p) => p.id === id))
      .filter((p) => !!p)
      .concat(projects.filter((p) => !recentIds.has(p.id)))
      .filter((p) => (p.clientId ? p.clientId === clientId : p.client === client)),
    recentIds,
  )
  const locations = [...new Set(recent.map((r) => r.location).filter(Boolean))]
  const { requestSources, activityCategories } = settings
  const fallback = (list: string[]) => (list.includes('Other') ? 'Other' : list[0])
  function linkedFields(id?: string | null, current = row) {
    const event = events.find((e) => e.id === id)
    if (!event || !current) return {}
    const fields = eventFields(event, data, settings, date)
    if (
      (current.project && current.project !== fields.project) ||
      (current.client && current.client !== fields.client) ||
      (current.task && current.task !== fields.task)
    )
      return { event: id }
    return {
      event: id,
      project: current.project || fields.project,
      client: current.client || fields.client,
      task: current.task || fields.task,
    }
  }
  const initial = {
    status: 'Completed',
    source: fallback(requestSources),
    category: fallback(activityCategories),
    workMode: 'Unspecified',
    project: draft.project,
    task: draft.task,
    ...draft.initial,
    ...(draft.initial?.category && !activityCategories.includes(draft.initial.category)
      ? { category: fallback(activityCategories) }
      : {}),
    ...row,
    client: projectClient(row?.project ?? draft.project) || row?.client || draft.initial?.client,
    date: dayjs(row?.date ?? draft.initial?.date ?? today),
    ...linkedFields(draft.initial?.event),
  }
  function duplicate(r: Daily) {
    const project = projects.find((p) => p.id === r.project)?.id
    const related = tasks.find((t) => t.id === r.task && (!project || t.project === project))
    return {
      ...r,
      chargeable: false,
      event: null,
      ...(copy && !['Completed', 'Cancelled'].includes(r.status)
        ? { performed: '', result: '', status: 'In Progress' }
        : {}),
      project: related?.project ?? project,
      client: projectClient(related?.project ?? project) || r.client,
      task: related?.id,
      date: dayjs(today),
      taskStatus: undefined,
      category: activityCategories.includes(r.category) ? r.category : fallback(activityCategories),
      source: requestSources.includes(r.source) ? r.source : fallback(requestSources),
      links: [],
      startTime: '',
      endTime: '',
    }
  }
  useGuard(dirty || !!files.length)
  async function cancel() {
    if (
      !busy &&
      (!(dirty || files.length) ||
        (await modal.confirm(
          saved
            ? {
                ...discardChanges,
                title: 'Leave without uploading?',
                content: 'Your activity is saved. The remaining evidence won’t be uploaded.',
                okText: 'Leave',
              }
            : discardChanges,
        )))
    )
      close()
  }
  async function submit(another: boolean) {
    if (busy) return
    saving(another ? 'another' : 'save')
    try {
      let activity = saved
      if (!activity) {
        const values = await form.validateFields()
        const input = dailyInput.safeParse({ ...values, date: values.date.format(dateKey) })
        if (!input.success) {
          message.error(
            input.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
            'Check activity details',
          )
          const field = input.error.issues[0].path[0]
          if (context.current?.contains(document.getElementById(String(field))))
            context.current.open = true
          form.scrollToField(field, { focus: true })
          return
        }
        const entry = input.data
        if (entry.status !== 'Cancelled' && entry.startTime && entry.endTime) {
          const instant = (time: string) =>
            dayjs.tz(`${entry.date} ${time}`, settings.timezone).toISOString()
          const start = instant(entry.startTime),
            end = instant(entry.endTime)
          const existing =
            dayEntries.data ?? (await dayEntries.refetch({ throwOnError: true })).data ?? []
          const conflicts = [
            ...events
              .filter((e) => e.id !== entry.event && e.start < end && e.end > start)
              .map((e) => e.title),
            ...existing
              .filter(
                (a) =>
                  a.id !== row?.id &&
                  a.status !== 'Cancelled' &&
                  a.startTime &&
                  a.endTime &&
                  a.startTime < entry.endTime &&
                  a.endTime > entry.startTime,
              )
              .map((a) => a.title),
          ]
          if (
            conflicts.length &&
            !(await modal.confirm({
              title: 'Overlapping time',
              content: `This activity overlaps with ${[...new Set(conflicts)].join(', ')}.`,
              okText: 'Save anyway',
              cancelText: 'Review times',
            }))
          )
            return
        }
        activity = (await api(row ? 'daily/' + row.id : 'daily', row ? 'PUT' : 'POST', {
          ...input.data,
          invitation: draft.invitation,
          version: row?.version,
          eventVersion: eventVersion.current,
          taskStatus: values.taskStatus,
          taskVersion,
        })) as Daily
        remember(activity)
        mark(false)
      }
      for (const f of files) {
        const body = new FormData()
        body.append('file', f.originFileObj!)
        try {
          await api(`daily/${activity.id}/files`, 'POST', body)
        } catch (e) {
          message.error(
            `Activity saved. ${f.name}: ${(e as Error).message}. Remove the file or retry the remaining uploads.`,
            'Evidence upload incomplete',
          )
          return
        }
        setFiles((current) => current.filter((item) => item.uid !== f.uid))
      }
      message.success('Activity saved')
      if (!another) return close()
      preserveWork.current = !!activity.task || !!activity.project
      remember(undefined)
      if (context.current) context.current.open = false
      form.resetFields()
      form.setFieldsValue({
        title: '',
        startTime: '',
        endTime: '',
        chargeable: false,
        event: null,
        date: dayjs(activity.date),
        project: activity.project,
        task: activity.task,
        source: activity.source,
        category: activity.category,
        client: activity.client,
        location: activity.location,
        workMode: activity.workMode,
        request: '',
        performed: '',
        result: '',
        ticket: '',
        followUp: '',
        required: false,
        links: [],
        status: 'Completed',
      })
      form.scrollToField('title', { focus: true })
    } catch (e) {
      if (e instanceof Error) message.error(e.message, 'Activity not saved')
      else {
        message.error('Enter an activity title and date.', 'Activity not saved')
        form.scrollToField('title', { focus: true })
      }
    } finally {
      saving(false)
      void refresh()
    }
  }
  const choice = (items: readonly string[]) => (
    <Select showSearch={{ optionFilterProp: 'label' }} options={options(items)} />
  )
  const changeTask = task && !task.archived && can('tasks', task)
  const elapsed = minutes({ startTime, endTime })
  const evidence = settings.enableUploads && (
    <div className={mobile ? 'wide phoneEvidence' : undefined}>
      <FileDrop camera label="Add evidence" busy={busy} files={files} onFiles={setFiles} />
    </div>
  )
  return (
    <Drawer
      open
      rootClassName="activityEditor"
      push={!mobile}
      size={mobile ? '100%' : drawerSize.editor}
      onClose={cancel}
      title={
        eventId && eventId !== row?.event
          ? row
            ? 'Link existing activity'
            : 'Confirm attendance'
          : row
            ? 'Edit Activity'
            : 'Add Activity'
      }
      footer={
        <>
          <Space wrap>
            <SaveButton
              aria-label={saved ? 'Finish uploads' : 'Save'}
              loading={action === 'save'}
              disabled={action === 'another'}
              onClick={() => submit(false)}
            >
              {saved ? 'Finish uploads' : 'Save'}
            </SaveButton>
            {!row && !eventId && !saved && (
              <SaveButton
                type="default"
                aria-label="Save and add another"
                disabled={action === 'save'}
                loading={action === 'another'}
                onClick={() => submit(true)}
              >
                {mobile ? 'Save + next' : 'Save and add another'}
              </SaveButton>
            )}
            <Button disabled={busy} onClick={cancel}>
              {saved ? 'Close' : 'Cancel'}
            </Button>
          </Space>
        </>
      }
    >
      <div className="row entryHint">
        {!eventId && !row && !copy && recent.length > 0 && !saved && (
          <Button
            type="link"
            size="small"
            disabled={busy}
            onClick={async () => {
              if (
                dirty &&
                !(await modal.confirm({ title: 'Replace form values with the previous activity?' }))
              )
                return
              const next = duplicate(recent[0])
              preserveWork.current = true
              form.setFieldsValue({
                ...next,
                date: dayjs(draft.initial?.date ?? today),
                project: draft.task ? draft.project : (draft.project ?? next.project),
                client: draft.task || draft.project ? projectClient(draft.project) : next.client,
                task:
                  draft.task ??
                  (draft.project && next.project !== draft.project ? undefined : next.task),
              })
              mark(true)
            }}
          >
            Duplicate previous activity
          </Button>
        )}
      </div>
      <Form
        layout="vertical"
        form={form}
        className="fields"
        disabled={busy || !!saved}
        initialValues={copy ? duplicate(copy) : initial}
        onValuesChange={(changed) => {
          mark(true)
          if (
            [
              'title',
              'startTime',
              'endTime',
              'request',
              'location',
              'client',
              'project',
              'task',
              'workMode',
              'category',
              'chargeable',
            ].some((key) => key in changed)
          )
            preserveWork.current = true
          if ('project' in changed || 'client' in changed || 'date' in changed)
            form.setFieldValue('chargeable', false)
          if ('event' in changed) {
            const event = events.find((e) => e.id === changed.event)
            eventVersion.current = event?.version
            if (event) {
              if (preserveWork.current) {
                form.setFieldsValue(linkedFields(event.id, form.getFieldsValue()))
                return
              }
              const fields = eventFields(event, data, settings, date)
              form.setFieldsValue({
                ...fields,
                date: dayjs(fields.date),
                taskStatus: undefined,
              })
              observe(undefined)
            }
          }
          if ('taskStatus' in changed) observe(task?.version)
          if ('client' in changed) form.setFieldValue('project', undefined)
          if ('client' in changed || 'project' in changed) form.setFieldValue('task', undefined)
          if ('client' in changed || 'project' in changed || 'task' in changed) {
            form.setFieldValue('taskStatus', undefined)
            observe(undefined)
          }
        }}
      >
        <Form.Item
          className="wide"
          name="event"
          label="Calendar event"
          extra={
            selectedEvent && overlaps.has(selectedEvent.id) ? (
              <span className="overlapText">Overlap · Another event is scheduled during this time.</span>
            ) : undefined
          }
        >
          <Select
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder={
              row ? 'Optional · Link without replacing work details' : 'Optional · Fill from my calendar'
            }
            options={[
              ...choices,
              ...(selectedEvent && !choices.includes(selectedEvent) ? [selectedEvent] : []),
            ].map((e) => ({
              value: e.id,
              disabled: e.start > now || alreadyLogged(e.id),
              label: `${alreadyLogged(e.id) ? 'Already logged · ' : e.start > now ? 'Upcoming · ' : overlaps.has(e.id) ? 'Overlap · ' : ''}${e.allDay ? 'All day' : dayjs(e.start).tz(settings.timezone).format('HH:mm')} · ${e.title}`,
            }))}
            notFoundContent="No events assigned on this date"
          />
        </Form.Item>
        <Form.Item
          className="wide"
          name="title"
          label="Activity title"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input
            autoFocus={!mobile}
            autoCapitalize="sentences"
            maxLength={150}
            placeholder="What did you work on?"
          />
        </Form.Item>
        {mobile && evidence}
        <Form.Item name="date" label="Activity date" rules={[{ required: true }]}>
          {mobile ? (
            <PhoneDate max={today} />
          ) : (
            <DrawerDate
              allowClear={false}
              format={settings.dateFormat}
              style={{ width: '100%' }}
              prefix={date === today ? <span className="activityToday">Today</span> : undefined}
            />
          )}
        </Form.Item>
        <Form.Item name="status" label="Work status">
          {choice(dailyStates)}
        </Form.Item>
        <Form.Item name="startTime" label="Start time">
          <Clock />
        </Form.Item>
        <Form.Item name="endTime" label={'End time' + (elapsed > 0 ? ' · ' + duration(elapsed) : '')}>
          <Clock />
        </Form.Item>
        <Form.Item name="category" label="Activity category">
          {choice(activityCategories)}
        </Form.Item>
        <Form.Item name="source" label="Request source">
          {choice(requestSources)}
        </Form.Item>
        <Form.Item className="wide" name="result" label="Result or remarks">
          <TextBox label="Result or remarks" />
        </Form.Item>
        <Form.Item name="required" valuePropName="checked" className="wide">
          <Checkbox>Follow-up required</Checkbox>
        </Form.Item>
        <Form.Item noStyle shouldUpdate>
          {() => (
            <Form.Item
              name="followUp"
              label="Follow-up actions"
              className="wide"
              hidden={!form.getFieldValue('required') && !form.getFieldValue('followUp')}
            >
              <TextBox label="Follow-up actions" />
            </Form.Item>
          )}
        </Form.Item>
        <details ref={context} className="wide workContext" open={!!row}>
          <summary>
            <BriefcaseBusiness aria-hidden />
            <span>
              Work context
              <small>
                {task?.title ||
                  projects.find((p) => p.id === projectId)?.name ||
                  client ||
                  'Client, project, task and work details'}
              </small>
            </span>
            <ChevronDown aria-hidden />
          </summary>
          <div className="fields">
            <Form.Item name="client" label="Client" className="wide">
              <AutoComplete
                allowClear
                options={options([...clients])}
                showSearch={{
                  filterOption: (text, item) =>
                    String(item?.label).toLowerCase().includes(text.toLowerCase()),
                }}
              >
                <Input maxLength={250} placeholder="Select client" />
              </AutoComplete>
            </Form.Item>
            <Form.Item name="project" label="Project">
              <Select
                allowClear
                disabled={!clients.has(client) || busy || !!saved}
                placeholder={clients.has(client) ? 'Select project' : 'Select a client first'}
                notFoundContent="No matching projects"
                showSearch={{ optionFilterProp: 'label' }}
                options={projectOptions}
              />
            </Form.Item>
            <Form.Item name="task" label="Related task">
              <Select
                allowClear
                placeholder={projectId ? 'Select task' : 'Task without a project'}
                notFoundContent="No matching tasks"
                showSearch={{ optionFilterProp: 'label' }}
                options={tasks
                  .filter((t) => (projectId ?? null) === t.project || t.id === taskId)
                  .map((t) => ({ value: t.id, label: t.title }))}
              />
            </Form.Item>
            {changeTask && (
              <Form.Item
                className="wide"
                name="taskStatus"
                label="Update related task status"
                preserve={false}
              >
                <Select
                  allowClear
                  placeholder={'Leave unchanged · ' + task.status}
                  options={options(
                    states.tasks.filter((s) => s !== task.status && (admin || s !== 'Cancelled')),
                  )}
                />
              </Form.Item>
            )}
            <Form.Item name="ticket" label="Ticket or reference">
              <Input maxLength={250} />
            </Form.Item>
            <Form.Item name="workMode" label="Work mode">
              {choice(workModes)}
            </Form.Item>
            {(service || (row?.chargeable && projectId === row.project)) && (
              <Form.Item
                name="chargeable"
                valuePropName="checked"
                className="wide"
                extra={
                  inContract
                    ? 'Only completed work counts toward the contract hours.'
                    : 'Outside the current contract period.'
                }
              >
                <Checkbox
                  disabled={
                    busy ||
                    !!saved ||
                    (!inContract && !(row?.chargeable && date === row.date && projectId === row.project))
                  }
                >
                  Chargeable to service
                </Checkbox>
              </Form.Item>
            )}
            <Form.Item className="wide" name="location" label="Location or site">
              <AutoComplete
                options={options(locations)}
                showSearch={{
                  filterOption: (v, o) => String(o?.value).toLowerCase().includes(v.toLowerCase()),
                }}
              >
                <Input maxLength={250} />
              </AutoComplete>
            </Form.Item>
            {Object.entries({
              request: 'Request description',
              performed: 'Activity performed',
            }).map(([key, label]) => (
              <Form.Item className="wide" key={key} name={key} label={label}>
                <TextBox label={label} />
              </Form.Item>
            ))}
          </div>
        </details>
        <h3 className="wide formHeading">References & evidence</h3>
        <Form.Item className="wide" name="links" label="Reference URLs">
          <Select
            mode="tags"
            tokenSeparators={[' ', '\n']}
            open={false}
            placeholder={mobile ? 'Add reference URLs' : 'Paste an https:// link and press Enter'}
          />
        </Form.Item>
      </Form>
      {!mobile && evidence}
    </Drawer>
  )
}
