import { renderAlertEmail } from '@ops/shared/alert-email'
import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Tag,
  Typography,
} from 'antd'
import {
  Plus,
  Plug,
  Mail,
  Search,
  ChevronRight,
  ArrowLeft,
  Folder,
  Repeat2,
  Users,
  Route,
  Sun,
  Moon,
  Timer,
  ArrowUpRight,
} from 'lucide-react'
import { Count, countText } from './Count'
import { usePageURL } from './navigation'
import { ProviderIcon } from './AlertGuide'
import {
  alertEmail,
  alertEmailDefaults,
  alertPolicy,
  alertRecipients,
  checkUrl,
  demoHostname,
  emailFields,
  httpFailureThreshold,
  people,
  severities,
  severityNames,
  type AlertContact,
  type AlertPolicy,
  type AlertSource,
  type Data,
} from '@ops/shared'
import { api, dayjs, options, useOps } from './store'
import { EmptyWork, Loading, Retry, SaveButton } from './Feedback'
import { Dropdown, Popconfirm, Select } from './Pickers'
import { TextBox } from './Notes'

type Project = Data['projects'][number]
type Config = { policy: AlertPolicy; sources: AlertSource[]; emailTransport: 'SMTP' | 'Resend' | null }
function Contacts() {
  const { data: records, run } = useOps()
  const [user, choose] = useState<string>()
  const path = 'alerts/contacts'
  const { data, error, refetch } = useQuery<AlertContact[]>({
    queryKey: [path],
    queryFn: () => api(path),
  })
  if (error) return <Retry error={error} retry={refetch} />
  if (!data) return <Loading />
  const contact = data.find((c) => c.user === user)
  return (
    <section className="surface stack alertContacts">
      <h2 className="alertBrand">
        <Users />
        Responder accounts
      </h2>
      <div className="muted">Link a responder’s Telegram ID and email once for all projects.</div>
      <div className="alertChannels">
        <span>
          <ProviderIcon provider="Telegram" />
          Telegram{' '}
          <strong>
            <Count value={data.filter((c) => c.telegram).length} />
          </strong>
        </span>
        <span>
          <Mail />
          Email{' '}
          <strong>
            <Count value={data.filter((c) => c.email).length} />
          </strong>
        </span>
      </div>
      <Select
        aria-label="Responder account"
        placeholder="Choose a responder"
        allowClear
        value={user}
        onChange={choose}
        options={records.users.map((u) => ({
          value: u.id,
          label:
            u.name +
            (data.some((c) => c.user === u.id && c.telegram) ? ' · Telegram' : '') +
            (data.some((c) => c.user === u.id && c.email) ? ' · Email' : ''),
        }))}
      />
      {user && (
        <Form
          layout="vertical"
          key={user + contact?.version}
          initialValues={contact}
          onFinish={(values) => {
            run(
              () =>
                api(path, 'PUT', {
                  user,
                  version: contact?.version ?? 0,
                  telegram: values.telegram?.trim() || null,
                  email: values.email?.trim() || null,
                }),
              'Contact saved',
            )
              .then(() => choose(undefined))
              .catch(() => {})
          }}
        >
          <Form.Item name="telegram" label="Telegram user ID">
            <Input inputMode="numeric" />
          </Form.Item>
          <Form.Item name="email" label="Alert email">
            <Input type="email" prefix={<Mail />} />
          </Form.Item>
          <Button type="primary" htmlType="submit">
            Save contact
          </Button>
        </Form>
      )}
    </section>
  )
}
function Directory() {
  const { data: records, admin } = useOps()
  const { page, go, field } = usePageURL()
  const [query, search] = field('q')
  const [pageSize, setPageSize] = useState(6)
  const list = useRef<HTMLDivElement>(null)
  const { data, error, refetch } = useQuery<{ id: string; sources: number }[]>({
    queryKey: ['alert-projects'],
    queryFn: () => api('alerts?view=integrations'),
  })
  useLayoutEffect(() => {
    const queue = list.current
    const viewport = queue?.closest('.alertIntegrationsScroll')
    const header = queue?.querySelector('header')
    const firstRow = queue?.querySelector('.alertProject')
    if (!viewport || !header || !firstRow) return
    const observer = new ResizeObserver(() => {
      const rowHeight = firstRow.getBoundingClientRect().height
      if (!rowHeight) return
      const available = viewport.clientHeight - header.getBoundingClientRect().height
      setPageSize(Math.max(1, Math.floor((available - 2) / rowHeight)))
    })
    observer.observe(viewport)
    observer.observe(header)
    observer.observe(firstRow)
    return () => observer.disconnect()
  }, [data, error, page, query, pageSize])
  if (error) return <Retry error={error} retry={refetch} />
  if (!data) return <Loading />
  const projects = new Map(records.projects.map((p) => [p.id, p]))
  const matches = data
    .filter(({ id }) => {
      const p = projects.get(id)
      return p && [p.name, p.code, p.client].join(' ').toLowerCase().includes(query.trim().toLowerCase())
    })
    .sort((a, b) => Number(b.sources > 0) - Number(a.sources > 0))
  const current = Math.min(page, Math.ceil(matches.length / pageSize) || 1)
  const start = (current - 1) * pageSize
  return (
    <div className="alertSetup alertDirectory">
      <div ref={list} className="surface alertQueue">
        <header>
          <h2>Projects & services</h2>
          <Input
            size="small"
            allowClear
            prefix={<Search />}
            aria-label="Search integrations"
            placeholder="Search by name, code or client"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {matches.length > 0 && (
            <Pagination
              className="alertPages"
              size="small"
              simple
              showSizeChanger={false}
              showTotal={(total, [from, to]) => `${from}–${to} of ${countText(total)}`}
              total={matches.length}
              pageSize={pageSize}
              current={current}
              onChange={go}
            />
          )}
        </header>
        {!matches.length && (
          <EmptyWork icon={Plug} title={data.length ? 'No matching projects' : 'No assigned projects'} />
        )}
        {matches.slice(start, start + pageSize).map(({ id, sources }) => {
          const project = projects.get(id)
          const service = project?.deliveryModel === 'Recurring service'
          const Icon = service ? Repeat2 : Folder
          return (
            project && (
              <Link
                className="alertProject"
                key={id}
                to={
                  location.hostname === demoHostname
                    ? `/alerts?view=integrations&project=${id}`
                    : `/projects/${id}?tab=alerts&view=integrations`
                }
              >
                <span className="alertProjectIcon" data-service={service} title={project.deliveryModel}>
                  <Icon aria-label={project.deliveryModel} />
                </span>
                <div className="alertProjectText">
                  <strong title={project.name}>{project.name}</strong>
                  <div className="alertProjectMeta">
                    {project.code && (
                      <small className="alertProjectCode" title={project.code}>
                        {project.code}
                      </small>
                    )}
                    {project.client && <small title={project.client}>{project.client}</small>}
                    {project.archived && <small>Archived</small>}
                  </div>
                </div>
                {sources ? (
                  <span className="alertBrand alertProjectStatus" title={sources.toLocaleString('en')}>
                    <Plug /> {countText(sources)} {sources === 1 ? 'integration' : 'integrations'}
                  </span>
                ) : (
                  <small className="alertProjectStatus">Not set up</small>
                )}
                <ChevronRight />
              </Link>
            )
          )
        })}
      </div>
      {admin && <Contacts />}
    </div>
  )
}
function Sources({ path, sources, manage }: { path: string; sources: AlertSource[]; manage: boolean }) {
  const { run, admin, fmt, now } = useOps()
  const [form] = Form.useForm()
  const provider = Form.useWatch('provider', form) ?? 'PRTG'
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  function save(values: object, id?: string) {
    setBusy(true)
    run(
      () => api(path + '/sources' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', values),
      'Integration saved',
    )
      .then((result) => {
        setToken(result.token || '')
        if (!id) form.resetFields()
      })
      .catch(() => {})
      .finally(() => setBusy(false))
  }
  return (
    <section className="surface stack">
      <h2 className="alertBrand">
        <Plug /> Monitoring integrations
        <span className="sectionCount">
          <Count value={sources.length} />
        </span>
      </h2>
      {sources.map((source) => (
        <div className="stack alertSource" key={source.id}>
          <strong className="alertBrand">
            <ProviderIcon provider={source.provider} />
            {source.name} · {source.provider}
            {!!source.disabled && (source.provider === 'HTTP' ? ' · Paused' : ' · Disabled')}
          </strong>
          {source.muteUntil && source.muteUntil > now ? (
            <div className="row">
              <small>Muted until {fmt(source.muteUntil)}</small>
              {manage && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    save({ action: 'mute', minutes: 0, version: source.version }, source.id)
                  }
                >
                  Unmute
                </Button>
              )}
            </div>
          ) : (
            manage &&
            !source.disabled && (
              <div>
                <Dropdown
                  trigger={['click']}
                  menu={{
                    items: [
                      { key: '60', label: '1 hour' },
                      { key: '240', label: '4 hours' },
                      { key: '1440', label: '24 hours' },
                      { key: '10080', label: '7 days' },
                    ],
                    onClick: ({ key }) =>
                      save({ action: 'mute', minutes: Number(key), version: source.version }, source.id),
                  }}
                >
                  <Button disabled={busy}>Mute notifications</Button>
                </Dropdown>
              </div>
            )
          )}
          {source.provider === 'HTTP' ? (
            <>
              <div>{source.checkUrl}</div>
              <div>
                <strong
                  className={
                    source.result ? (source.result === 'HTTP 200' ? 'alertResolved' : 'alertLate') : ''
                  }
                >
                  {source.result ?? 'Waiting for first check'}
                </strong>
                {' · '}
                {source.checkSeverity}
                {source.pendingFailures > 0 && source.checkSeverity && (
                  <small>
                    Awaiting confirmation · {source.pendingFailures} of{' '}
                    {httpFailureThreshold[source.checkSeverity]} consecutive failures
                  </small>
                )}
                {source.checkedAt && <small>Last checked {fmt(source.checkedAt)}</small>}
              </div>
              {manage && admin && (
                <div>
                  <Popconfirm
                    title={
                      source.disabled ? 'Resume checks?' : 'Pause checks? Existing alerts stay open.'
                    }
                    onConfirm={() =>
                      save(
                        { action: source.disabled ? 'resume' : 'disable', version: source.version },
                        source.id,
                      )
                    }
                  >
                    <Button disabled={busy}>{source.disabled ? 'Resume check' : 'Pause check'}</Button>
                  </Popconfirm>
                </div>
              )}
            </>
          ) : (
            <>
              <Typography.Text
                copyable
              >{`${location.origin}/api/hooks/${source.provider.toLowerCase()}`}</Typography.Text>
              {manage && (
                <div className="row">
                  <Popconfirm
                    title="Replace the integration token?"
                    onConfirm={() => save({ action: 'rotate', version: source.version }, source.id)}
                  >
                    <Button disabled={busy}>{source.disabled ? 'Reactivate' : 'Rotate token'}</Button>
                  </Popconfirm>
                  {!source.disabled && (
                    <Popconfirm
                      title="Disable this integration?"
                      onConfirm={() => save({ action: 'disable', version: source.version }, source.id)}
                    >
                      <Button disabled={busy}>Disable</Button>
                    </Popconfirm>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      ))}
      {!sources.length && <span className="muted">No integrations yet.</span>}
      {manage && (
        <>
          <Form
            form={form}
            layout="vertical"
            initialValues={{ provider: 'PRTG', checkSeverity: 'P2' }}
            onFinish={(values) => save(values)}
          >
            <Form.Item
              name="name"
              label="Integration name"
              rules={[{ required: true, whitespace: true }]}
            >
              <Input maxLength={100} placeholder="e.g. Datacenter sensors" />
            </Form.Item>
            <Form.Item name="provider" label="Integration type">
              <Select
                prefix={<ProviderIcon provider={provider} />}
                options={[
                  { value: 'PRTG', label: 'PRTG · form POST' },
                  { value: 'JSON', label: 'Generic · JSON POST' },
                  ...(admin ? [{ value: 'HTTP', label: 'HTTP status check' }] : []),
                ]}
              />
            </Form.Item>
            {provider === 'HTTP' && (
              <>
                <Form.Item
                  name="checkUrl"
                  label="Website or health URL"
                  rules={[
                    { required: true },
                    {
                      async validator(_, value) {
                        const valid = checkUrl.safeParse(value)
                        if (value && !valid.success) throw new Error(valid.error.issues[0].message)
                      },
                    },
                  ]}
                >
                  <Input type="url" placeholder="https://app.example.org/health" maxLength={1024} />
                </Form.Item>
                <Form.Item name="checkSeverity" label="Failure severity">
                  <Select
                    options={severities.map((value) => ({
                      value,
                      label: `${value} ${severityNames[value]} · ${httpFailureThreshold[value]} failed ${value === 'P1' ? 'check' : 'checks in a row'}`,
                    }))}
                  />
                </Form.Item>
              </>
            )}
            <Button htmlType="submit" icon={<Plus />} loading={busy}>
              {provider === 'HTTP' ? 'Add HTTP check' : 'Add integration'}
            </Button>
          </Form>
          {provider === 'HTTP' ? (
            <div className="muted">
              Checks every minute. Follows up to five redirects. Only a final HTTP 200 is healthy.
              Requests time out after 8 seconds.
            </div>
          ) : (
            <div className="muted">
              Send sensorId, status (Down or Up), severity (P1–P4), title and message. Include token in
              the PRTG form or use a Bearer token for JSON.
            </div>
          )}
        </>
      )}
      <Modal
        open={!!token}
        title="Copy the integration token"
        onCancel={() => setToken('')}
        footer={
          <Button type="primary" onClick={() => setToken('')}>
            Done
          </Button>
        }
      >
        <p>Save it in your monitoring server now. You can only see this token once.</p>
        <Typography.Text code copyable>
          {token}
        </Typography.Text>
      </Modal>
    </section>
  )
}
function EmailTemplate({
  transport,
  project,
}: {
  transport: Config['emailTransport']
  project: string
}) {
  const form = Form.useFormInstance()
  const enabled = Form.useWatch('email', form)
  const emailSubject = Form.useWatch('emailSubject', form)
  const emailBody = Form.useWatch('emailBody', form)
  const preview = renderAlertEmail(
    { emailSubject: emailSubject ?? '', emailBody: emailBody ?? '' },
    {
      id: 'a9c87b35',
      event: 'Customer portal · HTTP check failed',
      severity: 'P1',
      route: 'L1',
      deadline: '2026-12-26 16:15 UTC',
      link: location.origin + '/alerts/a9c87b35',
    },
  )
  const validate = (key: keyof typeof alertEmailDefaults) => ({
    async validator(_: unknown, value: string) {
      const result = alertEmail.shape[key].safeParse(value)
      if (!result.success) throw new Error(result.error.issues[0].message)
    },
  })
  return (
    <section className="wide stack alertEmail">
      <h3 className="alertBrand">
        <Mail />
        Email alerts
      </h3>
      <Form.Item name="email" valuePropName="checked">
        <Checkbox>Email linked recipients as well as sending Web Push</Checkbox>
      </Form.Item>
      {enabled && (
        <div className="stack">
          <div className="muted">
            {transport ? `Delivery via ${transport}. ` : 'Delivery is pending administrator setup. '}
            <Link
              target="_blank"
              rel="noopener"
              to={`/alerts?view=documentation&guide=delivery&project=${project}`}
            >
              Email setup guide
            </Link>
          </div>
          <Form.Item name="emailSubject" label="Email subject" rules={[validate('emailSubject')]}>
            <Input maxLength={160} />
          </Form.Item>
          <Form.Item
            name="emailBody"
            label="Message body"
            rules={[validate('emailBody')]}
            extra="Use {{event}} for the event name and {{id}} for its reference. The alert link is always included."
          >
            <TextBox label="Message body" />
          </Form.Item>
          <div className="row">
            {emailFields.map((key) => (
              <Typography.Text key={key} code copyable>{`{{${key}}}`}</Typography.Text>
            ))}
          </div>
          <div className="alertExample">
            <small>Preview · Sample L1 alert</small>
            <strong>{preview.subject}</strong>
            <div dangerouslySetInnerHTML={{ __html: preview.html }} />
          </div>
          <div>
            <Button onClick={() => form.setFieldsValue(alertEmailDefaults)}>
              Restore default template
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
function Routing({
  project,
  policy,
  emailTransport,
  path,
  manage,
}: {
  project: Project
  policy: AlertPolicy
  emailTransport: Config['emailTransport']
  path: string
  manage: boolean
}) {
  const { data, run, settings, admin, now, edit, fmt, name } = useOps()
  const [busy, setBusy] = useState(false)
  const members = data.users
    .filter((u) => u.active && people(project).includes(u.id))
    .map((u) => ({ value: u.id, label: u.name }))
  const eligible = members.map((member) => member.value)
  const local = dayjs(now).tz(settings.timezone)
  const clock = local.format('HH:mm')
  const office =
    settings.workingDays.includes(local.day()) &&
    clock >= settings.hours.start &&
    clock < settings.hours.end
  const shift = data.standby
    .filter(
      (s) =>
        !s.archived &&
        s.project === project.id &&
        s.start <= now &&
        s.end > now &&
        eligible.includes(s.member) &&
        (!policy.category || s.category === policy.category),
    )
    .sort((a, b) => b.start.localeCompare(a.start) || a.id.localeCompare(b.id))[0]
  const { officeRecipients, backup, pic } = alertRecipients(
    policy,
    eligible,
    project.owner,
    office ? null : shift,
  )
  const first = office
    ? officeRecipients.map(name).join(', ')
    : shift
      ? name(shift.member)
      : backup
        ? name(backup)
        : pic
          ? name(pic)
          : ''
  const next = office || shift ? backup : null
  const final = office || shift || backup ? pic : null
  const mute =
    policy.muteUntil && policy.muteUntil > now
      ? dayjs(policy.muteUntil).tz(settings.timezone).format('YYYY-MM-DDTHH:mm')
      : ''
  function save(values: AlertPolicy) {
    setBusy(true)
    run(
      () =>
        api(
          path,
          'PUT',
          alertPolicy.parse({
            ...policy,
            ...values,
            version: policy.version,
            backup: values.backup || null,
            pic: values.pic || null,
            muteUntil: values.muteUntil
              ? dayjs.tz(values.muteUntil, settings.timezone).toISOString()
              : null,
          }),
        ),
      'Routing saved',
    )
      .catch(() => {})
      .finally(() => setBusy(false))
  }
  return (
    <section className="surface alertRouting">
      <h2 className="alertBrand">
        <Route /> Routing &amp; coverage
      </h2>
      <div className="routingPreview">
        <h3>Who gets paged now?</h3>
        <p>
          {office ? 'Office hours' : 'After hours'} · {clock} · {settings.timezone} · Saved routing
        </p>
        {project.archived ? (
          <p>This project is archived. Paging is off.</p>
        ) : (
          <>
            {mute && (
              <p>
                Project paging is muted until {fmt(policy.muteUntil)}. The order below applies once
                paging resumes.
              </p>
            )}
            <dl>
              <div>
                <dt>First page</dt>
                <dd>
                  {first || 'No eligible responder'}
                  {!office && shift && <small>On standby until {fmt(shift.end)}</small>}
                  {!office && !shift && (
                    <small>
                      {backup
                        ? 'Project backup'
                        : pic
                          ? 'Final escalation contact'
                          : 'Set a backup to cover this gap'}
                    </small>
                  )}
                </dd>
              </div>
              {next && (
                <div>
                  <dt>If unclaimed</dt>
                  <dd>
                    {name(next)} <small>Backup, at {policy.backupPercent}% of the response target</small>
                  </dd>
                </div>
              )}
              {final && (
                <div>
                  <dt>At deadline</dt>
                  <dd>
                    {name(final)} <small>Final escalation contact</small>
                  </dd>
                </div>
              )}
            </dl>
            {!office && !shift && (
              <p>
                No eligible standby assignment covers this project now
                {policy.category ? ` for ${policy.category}` : ''}.
              </p>
            )}
            <p>
              {(office ? policy.officeGroup : policy.nightGroup)
                ? 'Telegram group configured for this period.'
                : 'No Telegram group configured for this period.'}{' '}
              Personal delivery depends on each responder’s notification setup.
            </p>
          </>
        )}
      </div>
      {manage && (
        <Button
          onClick={() =>
            edit('standby', undefined, {
              project: project.id,
              category: policy.category || settings.standbyCategories[0],
            })
          }
        >
          Schedule standby coverage
        </Button>
      )}
      <Form
        layout="vertical"
        className="fields"
        disabled={!manage}
        initialValues={{ ...policy, muteUntil: mute }}
        onFinish={save}
      >
        <div>
          <h3 className="alertBrand">
            <Sun /> During office hours
          </h3>
          <Form.Item
            label="First page recipients"
            name="recipients"
            extra={`${settings.hours.start}–${settings.hours.end} on workspace working days. Leave empty to page all active project members.`}
          >
            <Select
              mode="multiple"
              placeholder="All active project members"
              options={members}
              allowClear
            />
          </Form.Item>
        </div>
        <div>
          <h3 className="alertBrand">
            <Moon /> After hours
          </h3>
          <Form.Item
            label="Eligible standby category"
            name="category"
            extra="The latest eligible shift is paged first."
          >
            <Select
              options={[
                { value: '', label: 'Any project shift' },
                ...options(settings.standbyCategories),
              ]}
            />
          </Form.Item>
        </div>
        <h3 className="wide alertBrand">
          <ArrowUpRight /> Escalation
        </h3>
        <Form.Item
          label="Project backup"
          name="backup"
          extra="Used when there is no eligible shift backup. If nobody is on standby, this is the first page."
        >
          <Select allowClear placeholder="No project backup" options={members} />
        </Form.Item>
        <Form.Item
          label="Final escalation contact"
          name="pic"
          extra="Defaults to the project owner. Also covers after hours if nobody is on standby and no backup is eligible."
        >
          <Select allowClear placeholder={name(project.owner)} options={members} />
        </Form.Item>
        <Form.Item
          label="Page backup at % of response target"
          name="backupPercent"
          rules={[{ required: true }]}
        >
          <InputNumber min={10} max={80} precision={0} />
        </Form.Item>
        <h3 className="wide alertBrand">
          <ProviderIcon provider="Telegram" />
          Telegram destinations
        </h3>
        <Form.Item label="Office Telegram group ID" name="officeGroup">
          <Input disabled={!admin || !manage} />
        </Form.Item>
        <Form.Item label="After-hours Telegram group ID" name="nightGroup">
          <Input disabled={!admin || !manage} />
        </Form.Item>
        <EmailTemplate transport={emailTransport} project={project.id} />
        <h3 className="wide alertBrand">
          <Timer /> Acknowledgement targets
        </h3>
        {severities.map((key) => (
          <Form.Item
            key={key}
            label={`${key} ${severityNames[key]}${key === 'P4' ? '' : ' (minutes)'}`}
            name={['targets', key]}
            rules={[{ required: true }]}
          >
            {key === 'P4' ? (
              <Select<number>
                options={[
                  { label: '6 hours', value: 360 },
                  { label: '12 hours', value: 720 },
                ]}
              />
            ) : (
              <InputNumber min={5} max={10080} precision={0} />
            )}
          </Form.Item>
        ))}
        <Form.Item
          className="wide"
          name="muteUntil"
          label={`Mute until (${settings.timezone})`}
          extra="Checks continue. Muted incidents stay visible but are excluded from active counters until maintenance ends."
        >
          <Input type="datetime-local" />
        </Form.Item>
        {manage && (
          <div className="wide">
            <SaveButton loading={busy} htmlType="submit">
              Save routing
            </SaveButton>
          </div>
        )}
      </Form>
    </section>
  )
}
export default function AlertSettings({ project }: { project?: Project }) {
  const { me, admin } = useOps()
  const path = `projects/${project?.id}/alerts`
  const { data, error, refetch } = useQuery<Config>({
    enabled: !!project,
    queryKey: [path],
    queryFn: () => api(path),
  })
  if (!project) return <Directory />
  if (error) return <Retry error={error} retry={refetch} />
  if (!data) return <Loading />
  const demo = location.hostname === demoHostname
  const manage = !demo && !project.archived && (admin || project.owner === me.id)
  return (
    <>
      {demo && (
        <div className="toolbar demoIntegrationHeader">
          <Link to="/alerts?view=integrations">
            <ArrowLeft /> Projects & services
          </Link>
          <strong>{project.name}</strong>
          <Tag color="purple">Read-only demo</Tag>
        </div>
      )}
      {!demo && !manage && (
        <Alert
          type="info"
          title={
            project.archived
              ? 'Archived project'
              : 'Only project owners and administrators can edit routing.'
          }
        />
      )}
      <div className="alertSetup projectIntegrations">
        <Routing
          key={data.policy.version}
          project={project}
          path={path}
          policy={data.policy}
          emailTransport={data.emailTransport}
          manage={manage}
        />
        <Sources path={path} sources={data.sources} manage={manage} />
      </div>
    </>
  )
}
