import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { settingsSections } from './navigation'
import { Anchor, Button, Form, Input, InputNumber, Switch } from 'antd'
import { MultiChoice, Select } from './Pickers'
import {
  Building2,
  CalendarClock,
  Folders,
  KeyRound,
  Monitor,
  Moon,
  NotebookPen,
  PanelLeft,
  Rows3,
  ShieldCheck,
} from 'lucide-react'
import { Clock } from './Clock'
import { SaveButton, useFeedback } from './Feedback'
import {
  categoryAccess,
  visibility,
  defaults,
  priorities,
  settingsSchema,
  states,
  type Settings,
} from '@ops/shared'
import { api, options, useGuard, useOps, useUI } from './store'
import { Password } from './Password'
import Logo from './Logo'
import { PushPreference, VapidSettings, requiresPush } from './PushPreference'
import './workOrbit.css'
import './settings.css'

const sections = [
  {
    id: 'workspace',
    title: settingsSections.workspace,
    icon: Building2,
    description:
      'Your application name and logo are public on sign-in and app icons. They also appear in navigation, notifications and reports. Orbitail Enterprise branding stays visible when you customize your workspace.',
    fields: ['appName', 'company', 'logo'],
  },
  {
    id: 'schedule',
    title: settingsSections.schedule,
    icon: CalendarClock,
    description: 'Daily reports are due at the end of each working day.',
    fields: ['timezone', 'workingDays', 'hours', 'dateFormat', 'timeFormat', 'allowOverlaps'],
  },
  {
    id: 'activities',
    title: settingsSections.activities,
    icon: NotebookPen,
    description:
      'Type a name and press Enter to add an option. Remove a tag to stop offering it for new entries.',
    fields: ['requestSources', 'activityCategories', 'standbyCategories'],
  },
  {
    id: 'projects',
    title: settingsSections.projects,
    icon: Folders,
    description: 'Choose defaults for new work and when to remind the team about deadlines.',
    fields: [
      'projectStatus',
      'defaultPriority',
      'projectTypes',
      'contractExpiryDays',
      'reminders',
      'notifications',
    ],
  },
  {
    id: 'renewals',
    title: settingsSections.renewals,
    icon: CalendarClock,
    description:
      'All active members receive inbox alerts when workspace notifications are on. Checks use the workspace time zone, at the next five-minute mark.',
    fields: [
      'renewalCategories',
      'renewalTypes',
      'renewalBillingCycles',
      'renewalReminders',
      'renewalExpiration',
      'renewalPush',
      'renewalIntervals',
      'renewalCheck',
    ],
  },
  {
    id: 'access',
    title: settingsSections.access,
    icon: ShieldCheck,
    description: 'Session changes apply at the next sign-in.',
    fields: ['documentCategories', 'documentAccess', 'fileLimitMB', 'sessionHours', 'enableUploads'],
  },
] as const
const displayOptions = [
  { key: 'dark', label: 'Dark theme', icon: Moon },
  { key: 'compact', label: 'Compact tables', icon: Rows3 },
  { key: 'collapsed', label: 'Collapsed sidebar', icon: PanelLeft },
] as const
const captions: Record<keyof Settings, string> = {
  renewalCategories: 'Renewal categories',
  renewalTypes: 'Renewal types',
  renewalBillingCycles: 'Billing cycles',
  renewalReminders: 'Upcoming reminders',
  renewalExpiration: 'Expiration alerts',
  renewalPush: 'Also send Web Push to subscribed devices',
  renewalIntervals: 'Days before expiry (1–3650)',
  renewalCheck: 'Daily check time',
  appName: 'Application name',
  company: 'Company',
  logo: 'Workspace logo',
  requestSources: 'Request sources',
  activityCategories: 'Activity categories',
  timezone: 'Time zone',
  dateFormat: 'Date format',
  timeFormat: 'Time format',
  workingDays: 'Working days',
  hours: 'Working hours',
  projectStatus: 'Default project status',
  projectTypes: 'Project types',
  documentCategories: 'Project document categories',
  documentAccess: 'Default access for new uploads',
  contractExpiryDays: 'Contract expiry warning (days)',
  defaultPriority: 'Default priority',
  reminders: 'Reminder days before deadline',
  notifications: 'Send notifications',
  allowOverlaps: 'Allow overlapping availability',
  standbyCategories: 'Standby categories',
  fileLimitMB: 'Attachment limit (MB)',
  sessionHours: 'Web session duration (hours)',
  enableUploads: 'Allow file uploads',
}
export default function Preferences() {
  const location = useLocation()
  useEffect(() => {
    const id = location.hash.slice(1)
    if (!Object.hasOwn(settingsSections, id)) return
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())
    return () => cancelAnimationFrame(frame)
  }, [location])
  const ui = useUI(),
    { admin, me, settings, run, mobile } = useOps(),
    message = useFeedback()
  const [previous, set] = useState(settings),
    [dirty, mark] = useState(false)
  const [form] = Form.useForm(),
    [busy, saving] = useState(false),
    [password, changePassword] = useState(false)
  useGuard(dirty)
  async function submit(raw: Record<string, unknown>) {
    const result = settingsSchema.safeParse({
      ...raw,
      logo: raw.logo instanceof File ? previous.logo : raw.logo,
      reminders: (raw.reminders as string[]).map(Number),
      renewalIntervals: (raw.renewalIntervals as string[]).map(Number),
    })
    if (!result.success) {
      const issue = result.error.issues[0]
      const key = issue.path[0] as keyof Settings
      form.scrollToField(key === 'hours' ? ['hours', 'start'] : key, { focus: true, block: 'center' })
      return message.error(
        key === 'hours' ? 'Set a start time before the end time.' : `${captions[key]}: ${issue.message}`,
      )
    }
    const data = { previous, settings: result.data }
    const upload = new FormData()
    if (raw.logo instanceof File) {
      upload.append('data', JSON.stringify(data))
      upload.append('logo', raw.logo)
    }
    saving(true)
    try {
      const saved = await run(() => api('settings', 'PUT', upload.has('logo') ? upload : data)).catch(
        () => null,
      )
      if (saved) {
        set(saved)
        form.setFieldsValue({
          ...saved,
          reminders: saved.reminders.map(String),
          renewalIntervals: saved.renewalIntervals.map(String),
        })
        mark(false)
      }
    } finally {
      saving(false)
    }
  }
  const enums: Partial<Record<keyof Settings, readonly string[]>> = {
    projectStatus: states.projects,
    defaultPriority: priorities,
    dateFormat: ['DD MMM YYYY', 'YYYY-MM-DD', 'DD/MM/YYYY'],
    timeFormat: ['HH:mm', 'hh:mm A'],
  }
  function field(k: keyof Settings) {
    if (k === 'hours')
      return ['start', 'end'].map((key) => (
        <Form.Item key={key} label={'Work ' + key} name={[k, key]}>
          <Clock />
        </Form.Item>
      ))
    if (typeof defaults[k] === 'boolean')
      return (
        <div key={k} className="preferenceRow wide">
          <label htmlFor={k}>{captions[k]}</label>
          <Form.Item name={k} valuePropName="checked" noStyle>
            <Switch
              id={k}
              aria-label={captions[k]}
              disabled={busy || (k === 'notifications' && requiresPush(mobile))}
            />
          </Form.Item>
        </div>
      )
    const wide =
      k === 'documentAccess' ||
      k === 'logo' ||
      k === 'timezone' ||
      (Array.isArray(defaults[k]) && k !== 'reminders')
    return (
      <Form.Item
        key={k}
        name={k}
        label={captions[k]}
        className={wide ? 'wide' : undefined}
        extra={k === 'reminders' ? 'Enter days from 0 to 90. Use 0 for the due date.' : undefined}
      >
        {k === 'documentAccess' ? (
          <CategoryDefaults />
        ) : k === 'renewalCheck' ? (
          <Clock />
        ) : k === 'logo' ? (
          <Logo />
        ) : k === 'workingDays' ? (
          <MultiChoice
            options={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => ({
              label,
              value: (i + 1) % 7,
            }))}
          />
        ) : typeof defaults[k] === 'number' ? (
          <InputNumber />
        ) : Array.isArray(defaults[k]) ? (
          <Select mode="tags" tokenSeparators={[',']} />
        ) : enums[k] ? (
          <Select options={options(enums[k]!)} />
        ) : (
          <Input />
        )}
      </Form.Item>
    )
  }
  const personal = (
    <section id="personal" className="surface settingsSection">
      <h2>
        <Monitor aria-hidden />
        Personal preferences
      </h2>
      <p>Display changes apply immediately on this device.</p>
      <PushPreference />
      {displayOptions.map(({ key, label, icon: Icon }) => (
        <div className="preferenceRow" key={key}>
          <Icon />
          <label htmlFor={key}>{label}</label>
          <Switch
            id={key}
            aria-label={label}
            checked={ui[key]}
            onChange={(checked) => ui.set({ [key]: checked })}
          />
        </div>
      ))}
      <div className="preferenceRow">
        <KeyRound />
        <span>
          {me.name}
          <small>@{me.username}</small>
        </span>
        <Button disabled={dirty} onClick={() => changePassword(true)}>
          Change password
        </Button>
      </div>
    </section>
  )
  return (
    <div className="page settingsPage">
      <div className={mobile ? 'toolbar' : 'workOrbit deskBanner'}>
        <div className={mobile ? undefined : 'orbitTitle'}>
          {!mobile && <img src="/orbi-service.svg" alt="" />}
          <h1>Settings</h1>
        </div>
        <div className="spacer" />
        {admin && (
          <>
            {dirty && (
              <Button
                disabled={busy}
                onClick={() => {
                  form.resetFields()
                  mark(false)
                }}
              >
                Discard
              </Button>
            )}
            <SaveButton disabled={!dirty} loading={busy} onClick={() => form.submit()}>
              Save settings
            </SaveButton>
          </>
        )}
      </div>
      {password && <Password user={me.id} close={() => changePassword(false)} />}
      {admin ? (
        <div className="settingsLayout">
          <nav aria-label="Settings sections">
            <Anchor
              affix={false}
              targetOffset={140}
              onClick={(e) => e.preventDefault()}
              items={[
                { id: 'personal', title: settingsSections.personal, icon: Monitor },
                ...sections,
              ].map(({ id, title, icon: Icon }) => ({
                key: id,
                href: '#' + id,
                title: (
                  <>
                    <Icon />
                    {title}
                  </>
                ),
              }))}
            />
          </nav>
          <Form
            form={form}
            disabled={busy}
            className="settingsForm"
            layout="vertical"
            initialValues={{
              ...previous,
              reminders: previous.reminders.map(String),
              renewalIntervals: previous.renewalIntervals.map(String),
            }}
            onValuesChange={() => mark(true)}
            onFinish={submit}
          >
            {personal}
            {sections.map(({ id, title, icon: Icon, description, fields }) => (
              <section id={id} key={id} className="surface settingsSection">
                <h2>
                  <Icon aria-hidden />
                  {title}
                </h2>
                <p>{description}</p>
                <div className="fields">{fields.map(field)}</div>
                {id === 'projects' && <VapidSettings />}
              </section>
            ))}
          </Form>
        </div>
      ) : (
        personal
      )}
    </div>
  )
}
function CategoryDefaults({
  value = {},
  onChange,
}: {
  value?: Settings['documentAccess']
  onChange?: (v: Settings['documentAccess']) => void
}) {
  const categories: string[] = Form.useWatch('documentCategories') ?? []
  return (
    <div className="accessDefaults">
      {categories.map((category) => (
        <div key={category} className="row">
          <span className="grow">{category}</span>
          <Select
            aria-label={`${category} access`}
            style={{ width: 190 }}
            options={options(visibility.options)}
            value={categoryAccess({ ...defaults, documentAccess: value }, category)}
            onChange={(choice) => onChange?.({ ...value, [category]: choice })}
          />
        </div>
      ))}
    </div>
  )
}
