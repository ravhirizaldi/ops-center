import { countText } from './Count'
import { Fragment, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { viewIcon } from './viewIcons'
import { useNavigate } from 'react-router'
import { PreviewLink as Link } from './PreviewLink'
import { useQuery } from '@tanstack/react-query'
import {
  App,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Switch,
  Tabs,
  Tag,
  Timeline,
  type MenuProps,
  type UploadFile,
} from 'antd'
import { Dropdown, Popconfirm, Select } from './Pickers'
import { PhoneDate, DrawerDate, DrawerRange } from './Clock'
import {
  ArrowLeft,
  Archive,
  ArchiveRestore,
  ArrowRight,
  Download,
  Ellipsis,
  Pencil,
  RefreshCw,
  Trash2,
  ReceiptText,
  BriefcaseBusiness,
} from 'lucide-react'
import {
  documentSchema,
  renewalCurrencies,
  renewalDays,
  renewalExpiry,
  renewalSchema,
  renewalStates,
  type Renewal,
} from '@ops/shared'
import { z } from 'zod'
import { api, dayjs, liveWrite, options, projectGroups, useGuard, useOps } from './store'
import { discardChanges, drawerSize, Loading, Retry, SaveButton, useFeedback } from './Feedback'
import { usePageURL } from './navigation'
import { EmptyDocuments, FileDrop } from './FileDrop'
import { Feed } from './Feed'
import { Notes, TextBox } from './Notes'
import { Person } from './Collection'
import { LabShortcut, RecordMenu } from './LabShortcut'
import './workOverview.css'

const Preview = lazy(() => import('./Preview'))
const details = z.object({
  row: renewalSchema,
  files: documentSchema.extend({ period: z.int() }).array(),
  periods: z.array(
    z.object({
      actor: z.uuid(),
      period: z.int(),
      createdAt: z.string(),
      before: renewalSchema,
      after: renewalSchema,
      reference: z.string(),
      notes: z.string(),
    }),
  ),
})
async function upload(r: Renewal, file: File) {
  const form = new FormData()
  form.append('version', String(r.version))
  form.append('file', file)
  return api(`renewals/${r.id}/files`, 'POST', form)
}
const money = (r: Renewal) =>
  r.cost.toLocaleString('id-ID', {
    style: 'currency',
    currency: r.currency,
    minimumFractionDigits: r.currency === 'IDR' ? 0 : 2,
    maximumFractionDigits: 6,
  })
function formatCost(value: string | number | undefined, info: { userTyping: boolean; input: string }) {
  if (info.userTyping) {
    const [whole, fraction] = info.input.split(',')
    const grouped = whole.replace(/\./g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    return fraction === undefined ? grouped : `${grouped},${fraction}`
  }
  return value == null || value === ''
    ? ''
    : Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 })
}
type EditorProps = { row?: Renewal; renew?: boolean; close: () => void; saved: (r: Renewal) => void }
export function RenewalEditor({ row, renew, close, saved }: EditorProps) {
  const { data, me, settings, fmt, run, mobile } = useOps()
  const { modal } = App.useApp(),
    feedback = useFeedback()
  const [files, setFiles] = useState<UploadFile[]>([])
  const [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false)
  const [form] = Form.useForm()
  const customer = Form.useWatch('customer', form)
  const currency = Form.useWatch('currency', form) ?? row?.currency ?? 'IDR'
  useGuard(dirty || files.length > 0 || busy)
  const [completed, setCompleted] = useState<Renewal>()
  useEffect(() => {
    if (completed) saved(completed)
  }, [completed, saved])
  const title = renew ? 'Renew service' : row ? 'Edit renewal' : 'Add renewal'
  const initial = row
    ? {
        ...row,
        notes: renew ? '' : row.notes,
        dates: renew ? [dayjs(row.end).add(1, 'day'), null] : [dayjs(row.start), dayjs(row.end)],
      }
    : {
        pic: me.id,
        currency: 'IDR',
        auto: false,
        billing: settings.renewalBillingCycles[0],
        renewalType: settings.renewalTypes[0],
        status: 'Active',
      }
  const required = [{ required: true }]
  const directory = (key: 'users' | 'clients' | 'teams', existing?: string | null) =>
    data[key]
      .filter((r) => r.id === existing || ('active' in r ? r.active : !r.archived))
      .map((r) => ({ value: r.id, label: r.name }))
  function dismiss() {
    if (busy) return
    if (dirty || files.length) modal.confirm({ ...discardChanges, onOk: close })
    else close()
  }
  async function submit() {
    const values = form.getFieldsValue()
    const [start, end] = values.dates.map((d: ReturnType<typeof dayjs>) => d.format('YYYY-MM-DD'))
    if (renew && row && end <= row.end)
      return feedback.error('Choose an expiry later than the current date of expiry.')
    setBusy(true)
    try {
      const next = await run(
        async () =>
          renewalSchema.parse(
            await api(
              row ? `renewals/${row.id}${renew ? '/renew' : ''}` : 'renewals',
              row && !renew ? 'PUT' : 'POST',
              { ...row, ...values, start, end },
            ),
          ),
        renew ? 'Renewal completed' : 'Renewal saved',
      ).catch(() => null)
      if (!next) return
      const failed = []
      for (const file of files) {
        if (
          !file.originFileObj ||
          !(await run(() => upload(next, file.originFileObj!), '').catch(() => null))
        )
          failed.push(file.name)
      }
      if (failed.length) feedback.error(`Record saved. Reattach from Documents: ${failed.join(', ')}`)
      setDirty(false)
      setFiles([])
      setCompleted(next)
    } finally {
      setBusy(false)
    }
  }
  const search = { optionFilterProp: 'label' }
  return (
    <Drawer
      open
      title={title}
      push={!mobile}
      size={mobile ? '100%' : drawerSize.editor}
      onClose={dismiss}
      footer={
        <div className="row">
          <div className="spacer" />
          <Button disabled={busy} onClick={dismiss}>
            Cancel
          </Button>
          <SaveButton loading={busy} onClick={() => form.submit()}>
            {renew ? 'Confirm renewal' : 'Save'}
          </SaveButton>
        </div>
      }
    >
      {renew && row && (
        <p>
          <strong>{row.name}</strong> · {row.vendor}
          <br />
          {fmt(row.start)} – {fmt(row.end)} · {money(row)}
        </p>
      )}
      <Form
        form={form}
        layout="vertical"
        disabled={busy}
        initialValues={initial}
        onValuesChange={(changed) => {
          setDirty(true)
          if ('customer' in changed) form.setFieldValue('project', null)
        }}
        onFinish={submit}
        scrollToFirstError
      >
        <div className="fields">
          {!renew && (
            <>
              <Form.Item name="name" label="Record name" rules={required} className="wide">
                <Input maxLength={150} />
              </Form.Item>
              <Form.Item name="category" label="Category" rules={required}>
                <Select showSearch options={options(settings.renewalCategories)} />
              </Form.Item>
              <Form.Item name="customer" label="Customer (optional)">
                <Select
                  allowClear
                  placeholder="Internal · No customer"
                  showSearch={search}
                  options={directory('clients', row?.customer)}
                  notFoundContent="Add a client in Directory first"
                />
              </Form.Item>
              <Form.Item name="project" label="Project (optional)">
                <Select
                  allowClear
                  showSearch={search}
                  disabled={busy || !customer}
                  placeholder={customer ? 'Select project' : 'Select a customer first'}
                  notFoundContent="No matching projects"
                  options={projectGroups(
                    data.projects.filter(
                      (p) =>
                        customer && p.clientId === customer && (!p.archived || p.id === row?.project),
                    ),
                  )}
                />
              </Form.Item>
              <Form.Item name="external" label="External reference">
                <Input />
              </Form.Item>
              <Form.Item className="wide" name="description" label="Description">
                <TextBox label="Description" />
              </Form.Item>
              <Form.Item name="contract" label="Contract number (optional)">
                <Input maxLength={250} />
              </Form.Item>
              <Form.Item name="status" label="Workflow" rules={required}>
                <Select
                  options={options(
                    renewalStates.filter(
                      (s) => s !== 'Archived' && (s !== 'Renewed' || row?.status === 'Renewed'),
                    ),
                  )}
                />
              </Form.Item>
              <Form.Item name="renewalType" label="Renewal type" rules={required}>
                <Select showSearch options={options(settings.renewalTypes)} />
              </Form.Item>
              <Form.Item name="billing" label="Billing cycle" rules={required}>
                <Select showSearch options={options(settings.renewalBillingCycles)} />
              </Form.Item>
              <Form.Item name="auto" label="Auto-renewal" valuePropName="checked">
                <Switch />
              </Form.Item>
            </>
          )}
          <Form.Item name="vendor" label="Vendor / provider" rules={required}>
            <Input />
          </Form.Item>
          {mobile ? (
            ['Start', 'Expiry'].map((label, i) => (
              <Form.Item
                key={label}
                name={['dates', i]}
                label={renew ? 'New ' + label.toLowerCase() : label}
                rules={required}
              >
                <PhoneDate />
              </Form.Item>
            ))
          ) : renew ? (
            <>
              <Form.Item name={['dates', 0]} label="New start" rules={required}>
                <DrawerDate format={settings.dateFormat} />
              </Form.Item>
              <Form.Item name={['dates', 1]} label="New expiry" rules={required}>
                <DrawerDate
                  format={settings.dateFormat}
                  defaultPickerValue={dayjs(row?.end).add(1, 'day')}
                />
              </Form.Item>
            </>
          ) : (
            <Form.Item
              name="dates"
              label="Start and expiry"
              rules={[
                {
                  validator: (_, v) =>
                    v?.[0] && v?.[1]
                      ? Promise.resolve()
                      : Promise.reject(new Error('Select both dates')),
                },
              ]}
              className="wide"
            >
              <DrawerRange format={settings.dateFormat} style={{ width: '100%' }} />
            </Form.Item>
          )}
          <Form.Item name="currency" label="Currency" rules={required}>
            <Select options={options(renewalCurrencies)} />
          </Form.Item>
          <Form.Item name="cost" label="Renewal cost" rules={required}>
            <InputNumber<string | number>
              min={0}
              precision={2}
              controls={false}
              prefix={currency === 'IDR' ? 'Rp' : currency === 'USD' ? 'US$' : currency}
              placeholder={currency === 'IDR' ? '1.250.000' : '1.250,50'}
              decimalSeparator=","
              formatter={formatCost}
              parser={(value) =>
                (value ?? '')
                  .replace(/^(Rp|US\$|IDR|USD)\s*/i, '')
                  .replace(/\./g, '')
                  .replace(',', '.')
              }
              style={{ width: '100%' }}
            />
          </Form.Item>
          {renew ? (
            <Form.Item name="reference" label="Renewal reference">
              <Input />
            </Form.Item>
          ) : (
            <>
              <Form.Item name="tax" label="Tax information">
                <Input />
              </Form.Item>
              <Form.Item name="payment" label="Payment notes">
                <Input.TextArea />
              </Form.Item>
              <Form.Item name="pic" label="Assigned PIC" rules={required}>
                <Select showSearch={search} options={directory('users', row?.pic)} />
              </Form.Item>
              <Form.Item name="department" label="Department">
                <Input />
              </Form.Item>
              <Form.Item name="team" label="Responsible team">
                <Select allowClear showSearch={search} options={directory('teams', row?.team)} />
              </Form.Item>
              <Form.Item name="tags" label="Tags">
                <Select mode="tags" tokenSeparators={[',']} />
              </Form.Item>
            </>
          )}
          <Form.Item className="wide" name="notes" label={renew ? 'Renewal notes' : 'Notes'}>
            <TextBox label="Notes" />
          </Form.Item>
        </div>
        {settings.enableUploads && (
          <FileDrop label="Attach renewal documents" busy={busy} files={files} onFiles={setFiles} />
        )}
      </Form>
    </Drawer>
  )
}

export function RenewalDetails({ id }: { id: string }) {
  const { modal } = App.useApp()
  const { me, admin, data, fmt, settings, name, project, today, run, mobile, phone } = useOps()
  const url = usePageURL(),
    navigate = useNavigate()
  const [editor, edit] = useState<{ row: Renewal; renew: boolean }>()
  const path = 'renewals/' + id
  const query = useQuery({
    queryKey: ['renewals', me.id, id],
    queryFn: async () => details.parse(await api(path)),
  })
  if (query.error) return <Retry error={query.error} retry={query.refetch} />
  if (!query.data) return <Loading />
  const { row: r, periods, files } = query.data
  const archived = r.status === 'Archived',
    open = !archived && r.status !== 'Cancelled',
    can = admin || (!archived && r.pic === me.id)
  const state = renewalExpiry(r, today)
  const canUpload = can && settings.enableUploads
  const preview = files.find((f) => f.id === url.file)
  const changes = phone
    ? []
    : [
        {
          key: 'Changes',
          icon: viewIcon('Changes'),
          label: 'Change log',
          children: <Feed entity={id} />,
        },
      ]
  const change = (status: Renewal['status']) =>
    run(() =>
      liveWrite('move', { kind: 'renewals', record: r.id, changes: { version: r.version, status } }),
    ).catch(() => null)
  const docList = (period?: number) =>
    files
      .filter((f) => !period || f.period === period)
      .map((f) => (
        <div className="listitem" key={f.id}>
          <button className="plain link grow" onClick={() => url.preview(f.id)}>
            {f.name}
            <small>
              Period {f.period} · {fmt(f.createdAt)} · {name(f.actor)} · {Math.ceil(f.size / 1024)} KB
            </small>
          </button>
          <Button href={'/api/files/' + f.id} aria-label={'Download ' + f.name} icon={<Download />} />
          {can && (
            <Popconfirm
              danger
              title="Remove attachment?"
              description={f.name}
              onConfirm={() =>
                run(
                  () => api(`files/${f.id}?version=${f.version}`, 'DELETE'),
                  'Attachment removed',
                ).catch(() => null)
              }
            >
              <Button danger type="text" aria-label={'Remove ' + f.name} icon={<Trash2 />} />
            </Popconfirm>
          )}
        </div>
      ))
  const days = renewalDays(r.end, today)
  const span = renewalDays(r.end, r.start)
  const elapsed = span ? Math.max(0, Math.min(100, (100 * (span - days)) / span)) : days > 0 ? 0 : 100
  const countdown =
    days === 0
      ? 'Expires today'
      : `${countText(Math.abs(days))} ${Math.abs(days) === 1 ? 'day' : 'days'} ${days < 0 ? 'overdue' : 'left'}`
  const customer = data.clients.find((x) => x.id === r.customer)
  const service = {
    Customer: customer ? (
      <Link to={'/clients/' + customer.id}>{customer.name}</Link>
    ) : r.customer ? (
      '—'
    ) : (
      'Internal'
    ),
    'Assigned PIC': <Person id={r.pic} />,
    Workflow: (
      <Tag color={r.status === 'Renewal in Progress' ? 'blue' : open ? 'green' : 'default'}>
        {r.status}
      </Tag>
    ),
    Vendor: r.vendor,
    'Contract number': r.contract,
    Project: r.project && <Link to={'/projects/' + r.project}>{project(r.project)}</Link>,
    'External reference': r.external,
    Department: r.department,
    Team: data.teams.find((x) => x.id === r.team)?.name,
    Tags: r.tags.join(', '),
    Updated: fmt(r.updatedAt),
    'Knowledge Base': r.articles.join(', '),
    'Access Vault': r.vault.join(', '),
  }
  const billing = {
    'Billing cycle': r.billing,
    'Renewal type': r.renewalType,
    'Auto-renewal': r.auto ? 'Yes' : 'No',
    Tax: r.tax,
    'Payment notes': r.payment,
  }
  function facts(values: Record<string, ReactNode>) {
    return (
      <dl>
        {Object.entries(values).map(
          ([label, value]) =>
            value && (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </Fragment>
            ),
        )}
      </dl>
    )
  }
  const uploader = canUpload && (
    <FileDrop
      label="Upload document"
      onFile={(f) => void run(() => upload(r, f), 'Document uploaded').catch(() => null)}
    />
  )
  const archiveLabel = archived ? 'Restore' : 'Archive'
  const adminActions: MenuProps['items'] = admin
    ? [
        {
          key: 'archive',
          label: archiveLabel,
          icon: archived ? <ArchiveRestore /> : <Archive />,
          onClick: () =>
            modal.confirm({
              title: `${archiveLabel} this renewal?`,
              content: r.name,
              okText: archiveLabel,
              onOk: () => change(archived ? 'Active' : 'Archived'),
            }),
        },
        {
          key: 'delete',
          label: 'Delete renewal',
          danger: true,
          icon: <Trash2 />,
          onClick: () =>
            modal.confirm({
              title: 'Delete this renewal?',
              okText: 'Delete',
              okButtonProps: { danger: true },
              content: 'This removes it from the tracker and stops alerts.',
              onOk: () =>
                run(() => api(path, 'DELETE', { version: r.version }), 'Renewal deleted')
                  .then(() => navigate('/renewals'))
                  .catch(() => null),
            }),
        },
      ]
    : []
  return (
    <section className={`page renewals workDetail renewalDetail${mobile ? '' : ' recordDesk'}`}>
      <div className={mobile ? 'phoneDetailHead' : 'workOrbit deskBanner recordBanner'}>
        {!mobile && (
          <Button aria-label="All renewals" icon={<ArrowLeft />} onClick={() => navigate('/renewals')} />
        )}
        {!mobile && <img src="/orbi-renewal.svg" alt="" />}
        <div className="workTitle projectHeading">
          <div className="projectHeadline">
            <h1>{r.name}</h1>
          </div>
          <small>{r.category}</small>
          <Tag
            color={
              state === 'Expired'
                ? 'red'
                : state === 'Expiring Soon'
                  ? 'orange'
                  : open
                    ? 'green'
                    : 'default'
            }
          >
            {state}
          </Tag>
        </div>
        <div className={mobile ? 'phoneActions' : 'row projectTools'}>
          {mobile && <LabShortcut href={`/renewals/${r.id}`} />}
          {mobile && can && !archived && (
            <Button icon={<Pencil />} onClick={() => edit({ row: r, renew: false })}>
              Edit
            </Button>
          )}
          {can && open && r.status !== 'Renewal in Progress' && (
            <Button onClick={() => change('Renewal in Progress')}>Start renewal</Button>
          )}
          {can && open && (
            <Button type="primary" icon={<RefreshCw />} onClick={() => edit({ row: r, renew: true })}>
              Renew
            </Button>
          )}
          {!mobile ? (
            <RecordMenu
              href={`/renewals/${r.id}`}
              items={[
                can && !archived
                  ? {
                      key: 'edit',
                      label: 'Edit',
                      icon: <Pencil />,
                      onClick: () => edit({ row: r, renew: false }),
                    }
                  : null,
                admin ? { type: 'divider' } : null,
                ...adminActions,
              ]}
            />
          ) : (
            admin && (
              <Dropdown sheetTitle="Renewal actions" menu={{ items: adminActions }}>
                <Button aria-label="More actions" icon={<Ellipsis />} />
              </Dropdown>
            )
          )}
        </div>
      </div>
      <Tabs
        className="detailTabs"
        tabBarGutter={4}
        {...url.tab(['Overview', 'History', 'Documents', ...changes.map((tab) => tab.key)])}
        items={[
          {
            key: 'Overview',
            icon: !mobile && viewIcon('Overview'),
            label: 'Overview',
            children: (
              <div className="renewalOverview">
                <header className="workOrbit renewalPeriod" data-state={state}>
                  <div>
                    <span>Service period · {countText(r.period)}</span>
                    <h2>{open ? countdown : state}</h2>
                  </div>
                  <div className="periodRange">
                    <div className="periodTrack" aria-hidden>
                      <div style={{ width: `${elapsed}%` }} />
                    </div>
                    <div className="periodDates">
                      <time dateTime={r.start}>
                        <span>Start date</span>
                        {fmt(r.start)}
                      </time>
                      <time dateTime={r.end}>
                        <span>Expiry date</span>
                        {fmt(r.end)}
                      </time>
                    </div>
                  </div>
                  {mobile && <img src="/orbi-clock.svg" alt="" />}
                </header>
                <section className="surface">
                  <h2>
                    <BriefcaseBusiness />
                    Service details
                  </h2>
                  {facts(service)}
                  {r.description && (
                    <>
                      <h3>Description</h3>
                      <Notes text={r.description} />
                    </>
                  )}
                  {r.notes && (
                    <>
                      <h3>Notes</h3>
                      <Notes text={r.notes} />
                    </>
                  )}
                </section>
                <section className="surface">
                  <h2>
                    <ReceiptText />
                    Billing &amp; renewal
                  </h2>
                  <div className="renewalCost">
                    <span>Renewal cost</span>
                    <strong>{money(r)}</strong>
                  </div>
                  {facts(billing)}
                </section>
              </div>
            ),
          },
          {
            key: 'History',
            icon: !mobile && viewIcon('History'),
            label: 'History',
            children: (
              <div className="surface renewalHistory">
                {periods.length ? (
                  <Timeline
                    items={periods.map((p) => ({
                      content: (
                        <article>
                          <header>
                            <Person id={p.actor} />
                            <time dateTime={p.createdAt}>{fmt(p.createdAt)}</time>
                          </header>
                          <div className="periodChange">
                            <div>
                              <small>Before · Period {p.before.period}</small>
                              <strong>
                                {fmt(p.before.start)} – {fmt(p.before.end)}
                              </strong>
                              <span>
                                {money(p.before)} · {p.before.vendor}
                              </span>
                            </div>
                            <ArrowRight aria-hidden />
                            <div>
                              <small>After · Period {p.after.period}</small>
                              <strong>
                                {fmt(p.after.start)} – {fmt(p.after.end)}
                              </strong>
                              <span>
                                {money(p.after)} · {p.after.vendor}
                              </span>
                            </div>
                          </div>
                          {p.reference && <strong>Reference: {p.reference}</strong>}
                          {p.notes && (
                            <div className="renewalNote">
                              <ReceiptText aria-hidden />
                              <Notes text={p.notes} />
                            </div>
                          )}
                          {docList(p.period)}
                        </article>
                      ),
                    }))}
                  />
                ) : (
                  <div className="libraryEmpty">
                    <img src="/orbi-clock.svg" alt="" />
                    <h2>No previous periods</h2>
                    <p>Renewals and period corrections will appear here.</p>
                  </div>
                )}
                {docList(1)}
              </div>
            ),
          },
          {
            key: 'Documents',
            icon: !mobile && viewIcon('Documents'),
            label: mobile
              ? 'Files'
              : files.length
                ? `Documents (${countText(files.length)})`
                : 'Documents',
            children: files.length ? (
              <div className="surface">
                {uploader}
                {docList()}
              </div>
            ) : (
              <EmptyDocuments
                hint={
                  canUpload
                    ? 'Add a contract, invoice or proof of renewal.'
                    : 'Contracts, invoices and renewal records will appear here.'
                }
              >
                {uploader}
              </EmptyDocuments>
            ),
          },
          ...changes,
        ]}
      />
      {preview && (
        <Suspense fallback={<Loading floating />}>
          <Preview
            doc={preview}
            gallery={files.filter((f) => f.period === preview.period)}
            close={() => url.preview()}
          />
        </Suspense>
      )}
      {editor && (
        <RenewalEditor {...editor} close={() => edit(undefined)} saved={() => edit(undefined)} />
      )}
    </section>
  )
}
