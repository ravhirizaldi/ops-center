import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Checkbox, Form, Input, InputNumber, Modal, Pagination, Typography } from 'antd'
import { Plus, Plug, Mail, Search, ChevronRight, Folder, Repeat2, Users } from 'lucide-react'
import { Count, countText } from './Count'
import { usePageURL } from './navigation'
import { ProviderIcon } from './AlertGuide'
import {
  alertEmail,
  alertEmailDefaults,
  alertPolicy,
  checkUrl,
  emailFields,
  people,
  renderAlertEmail,
  severities,
  severityNames,
  type AlertContact,
  type AlertPolicy,
  type AlertSource,
  type Data,
} from '@ops/shared'
import { api, dayjs, options, useOps } from './store'
import { EmptyWork, Loading, Retry } from './Feedback'
import { Popconfirm, Select } from './Pickers'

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
const pageSize = 6
function Directory() {
  const { data: records, admin } = useOps()
  const { page, go, field } = usePageURL()
  const [query, search] = field('q')
  const { data, error, refetch } = useQuery<{ id: string; sources: number }[]>({
    queryKey: ['alert-projects'],
    queryFn: () => api('alerts?view=integrations'),
  })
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
      <div className="surface alertQueue">
        <header>
          <h2>Projects & services</h2>
          <Input
            allowClear
            prefix={<Search />}
            aria-label="Search integrations"
            placeholder="Search by name, code or client"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {matches.length > pageSize && (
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
          const Icon = project?.deliveryModel === 'Recurring service' ? Repeat2 : Folder
          return (
            project && (
              <Link
                className="alertProject"
                key={id}
                to={`/projects/${id}?tab=alerts&view=integrations`}
              >
                <Icon aria-label={project.deliveryModel} />
                <div>
                  <strong>{project.name}</strong>
                  <small>
                    {project.code}
                    {project.client && ` · ${project.client}`}
                    {project.archived && ' · Archived'}
                  </small>
                </div>
                {sources ? (
                  <span className="alertBrand" title={sources.toLocaleString('en')}>
                    <Plug /> {countText(sources)} {sources === 1 ? 'integration' : 'integrations'}
                  </span>
                ) : (
                  <small>Not set up</small>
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
  const { run, admin, fmt } = useOps()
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
      <h2>Monitoring integrations</h2>
      {sources.map((source) => (
        <div className="stack alertSource" key={source.id}>
          <strong className="alertBrand">
            <ProviderIcon provider={source.provider} />
            {source.name} · {source.provider}
            {!!source.disabled && (source.provider === 'HTTP' ? ' · Paused' : ' · Disabled')}
          </strong>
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
                      label: `${value} ${severityNames[value]}`,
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
              to={`/projects/${project}?tab=alerts&view=documentation&guide=delivery`}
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
            extra="Plain text. If you omit the alert link, it’s added at the end."
          >
            <Input.TextArea maxLength={4000} autoSize={{ minRows: 5, maxRows: 12 }} />
          </Form.Item>
          <div className="row">
            {emailFields.map((key) => (
              <Typography.Text key={key} code copyable>{`{{${key}}}`}</Typography.Text>
            ))}
          </div>
          <div className="alertExample">
            <small>Preview · Sample L1 alert</small>
            <strong>{preview.subject}</strong>
            <div className="alertText">{preview.text}</div>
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
  const active = data.standby.filter(
    (s) =>
      !s.archived &&
      s.project === project.id &&
      s.start <= now &&
      s.end > now &&
      (!policy.category || s.category === policy.category),
  )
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
    <section className="surface">
      <h2>Routing & coverage</h2>
      <p>
        Office hours: {settings.hours.start}–{settings.hours.end} · {settings.timezone}. Outside working
        hours, page the project’s L1 standby.
      </p>
      {active.map((s) => (
        <div key={s.id}>
          {name(s.member)} · {s.category} until {fmt(s.end)}
        </div>
      ))}
      {manage && (
        <Button
          onClick={() =>
            edit('standby', undefined, {
              project: project.id,
              category: policy.category || settings.standbyCategories[0],
            })
          }
        >
          Add standby assignment
        </Button>
      )}
      <Form
        layout="vertical"
        className="fields"
        disabled={!manage}
        initialValues={{ ...policy, muteUntil: mute }}
        onFinish={save}
      >
        <Form.Item className="wide" label="Office recipients" name="recipients">
          <Select mode="multiple" placeholder="All assigned engineers" options={members} allowClear />
        </Form.Item>
        <Form.Item label="L1 standby category" name="category">
          <Select
            options={[{ value: '', label: 'Any project shift' }, ...options(settings.standbyCategories)]}
          />
        </Form.Item>
        <Form.Item label="Fallback backup" name="backup">
          <Select allowClear placeholder="Use shift backup" options={members} />
        </Form.Item>
        <Form.Item label="PM / PIC" name="pic">
          <Select allowClear placeholder={name(project.owner)} options={members} />
        </Form.Item>
        <Form.Item label="Page backup at % of target" name="backupPercent" rules={[{ required: true }]}>
          <InputNumber min={10} max={80} precision={0} />
        </Form.Item>
        <h3 className="wide alertBrand">
          <ProviderIcon provider="Telegram" />
          Telegram destinations
        </h3>
        <Form.Item label="Office Telegram group ID" name="officeGroup">
          <Input disabled={!admin || !manage} />
        </Form.Item>
        <Form.Item label="L1 Telegram group ID" name="nightGroup">
          <Input disabled={!admin || !manage} />
        </Form.Item>
        <EmailTemplate transport={emailTransport} project={project.id} />
        <h3 className="wide">Acknowledgement targets</h3>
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
          extra="Events still count. Unresolved problems are checked again when maintenance ends."
        >
          <Input type="datetime-local" />
        </Form.Item>
        {manage && (
          <div className="wide">
            <Button loading={busy} type="primary" htmlType="submit">
              Save routing
            </Button>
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
  const manage = !project.archived && (admin || project.owner === me.id)
  return (
    <>
      {!manage && (
        <Alert
          type="info"
          title={
            project.archived
              ? 'Archived project'
              : 'Only project owners and administrators can edit routing.'
          }
        />
      )}
      <div className="alertSetup">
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
