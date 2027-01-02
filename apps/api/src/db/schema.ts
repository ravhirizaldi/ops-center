import {
  sqliteTable as table,
  text,
  integer,
  real,
  index,
  primaryKey,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core'
import { sql } from 'drizzle-orm'
const id = () => text().primaryKey()
const at = () =>
  text()
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`)
const bool = () => integer({ mode: 'boolean' }).notNull().default(false)
const str = () => text().notNull().default('')
const common = () => ({ id: id(), version: integer().notNull().default(1) })
const record = () => ({ ...common(), archived: bool() })
const span = () => ({ start: text().notNull(), end: text().notNull() })
const plan = () => ({ ...span(), actual: text(), priority: text().notNull(), description: str() })
export const teams = table('teams', { ...record(), name: text().notNull().unique() })
const company = () => ({
  ...record(),
  name: text().notNull(),
  logo: text().references((): AnySQLiteColumn => attachments.id),
  contactPerson: str(),
  phone: str(),
  email: str(),
  address: str(),
  notes: str(),
})
export const clients = table(
  'clients',
  {
    ...company(),
    promotedTo: text().references((): AnySQLiteColumn => upstreams.id),
  },
  (t) => [uniqueIndex('client_name').on(sql`lower(${t.name})`)],
)
export const upstreams = table('upstreams', company(), (t) => [
  uniqueIndex('upstream_name').on(sql`lower(${t.name})`),
])
export const users = table(
  'users',
  {
    ...record(),
    username: text().notNull().unique(),
    password: text().notNull(),
    name: text().notNull(),
    role: text().notNull(),
    active: integer({ mode: 'boolean' }).notNull().default(true),
    team: text().references(() => teams.id),
    position: str(),
    superior: text().references((): AnySQLiteColumn => users.id),
    contact: str(),
  },
  (t) => [index('user_team').on(t.team), index('user_name').on(t.name)],
)
const user = () => text().references(() => users.id)
export const sshPreferences = table('ssh_preferences', {
  owner: user().primaryKey(),
  version: integer().notNull().default(1),
  appearance: text().notNull(),
})
export const sshCredentials = table(
  'ssh_credentials',
  {
    ...record(),
    owner: user().notNull(),
    project: text().references((): AnySQLiteColumn => projects.id),
    name: text().notNull(),
    kind: text().notNull(),
    sealed: text().notNull(),
  },
  (t) => [index('ssh_credential_owner').on(t.owner)],
)
export const sshLogs = table(
  'ssh_logs',
  {
    ...common(),
    owner: user().notNull(),
    title: text().notNull(),
    created: integer().notNull(),
    expires: integer().notNull(),
    shared: bool(),
  },
  (t) => [index('ssh_log_expiry').on(t.expires), index('ssh_log_owner').on(t.owner, t.created)],
)
export const sshHosts = table(
  'ssh_hosts',
  {
    ...record(),
    owner: user().notNull(),
    credential: text()
      .notNull()
      .references(() => sshCredentials.id),
    via: text().references((): AnySQLiteColumn => sshHosts.id),
    profile: text().notNull(),
    fingerprint: text(),
  },
  (t) => [index('ssh_host_owner').on(t.owner)],
)
export const labEntries = table(
  'lab_entries',
  {
    ...record(),
    owner: user().notNull(),
    team: text().references(() => teams.id),
    workspace: bool(),
    title: text().notNull(),
    content: text().notNull(),
    updatedAt: at(),
  },
  (t) => [index('lab_owner').on(t.owner, t.updatedAt), index('lab_team').on(t.team, t.updatedAt)],
)
const labEntry = () =>
  text()
    .notNull()
    .references(() => labEntries.id)
export const labLinks = table(
  'lab_links',
  {
    entry: labEntry(),
    href: text().notNull(),
    label: str(),
  },
  (t) => [primaryKey({ columns: [t.entry, t.href] })],
)
export const labHistory = table(
  'lab_history',
  {
    entry: labEntry(),
    version: integer().notNull(),
    snapshot: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.entry, t.version] })],
)
export const labStars = table(
  'lab_stars',
  {
    user: user().notNull(),
    target: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.user, t.target] })],
)
export const phones = table(
  'phones',
  {
    ...common(),
    user: user().notNull(),
    identity: text().notNull(),
    model: str(),
    platform: str(),
    patch: str(),
    build: str(),
    issues: str(),
    reason: str(),
    state: text().notNull(),
    until: integer(),
    createdAt: at(),
    lastSeen: integer(),
    health: text(),
    command: text(),
  },
  (t) => [uniqueIndex('phone_owner').on(t.user, t.identity)],
)
export const sessions = table(
  'sessions',
  {
    hash: id(),
    user: user().notNull(),
    expires: integer().notNull(),
    androidKey: text(),
    phone: text().references(() => phones.id),
    pagerOnly: bool(),
  },
  (t) => [index('session_user').on(t.user), index('expiry').on(t.expires)],
)
export const androidPush = table('android_push', {
  session: text()
    .primaryKey()
    .references(() => sessions.hash, { onDelete: 'cascade' }),
  token: text().notNull().unique(),
  pending: text(),
  retryAt: integer().notNull().default(0),
})
export const pagerDrills = table(
  'pager_drills',
  {
    ...common(),
    engineer: user().notNull(),
    sender: user().notNull(),
    createdAt: at(),
    deadline: text().notNull(),
    acknowledgedAt: text(),
    cancelledAt: text(),
  },
  (t) => [index('drill_target').on(t.engineer, t.deadline)],
)
export const limits = table('login_windows', {
  key: id(),
  attempts: integer().notNull(),
  expires: integer().notNull(),
})
export const projects = table(
  'projects',
  {
    ...record(),
    ...plan(),
    name: text().notNull(),
    code: text().notNull().unique(),
    projectType: text().notNull().default('Other'),
    deliveryModel: text().notNull().default('Project-based'),
    contractStart: text(),
    contractEnd: text(),
    client: str(),
    clientId: text().references(() => clients.id),
    salesChannel: text(),
    upstreamId: text().references(() => upstreams.id),
    quotationNumber: str(),
    poNumber: str(),
    customerPic: str(),
    serviceHours: str(),
    originProject: text().references((): AnySQLiteColumn => projects.id),
    coverage: text().notNull().default('[]'),
    frequency: str(),
    allocatedHours: real(),
    owner: user().notNull(),
    status: text().notNull(),
  },
  (t) => [
    index('owner').on(t.owner),
    index('project_status').on(t.status, t.end),
    index('project_name').on(t.name),
    index('contract_expiry').on(t.contractEnd),
    index('project_client').on(t.clientId),
    index('service_origin').on(t.originProject),
    index('project_upstream').on(t.upstreamId),
  ],
)
const project = () => text().references(() => projects.id)
export const tasks = table(
  'tasks',
  {
    ...record(),
    ...plan(),
    title: text().notNull(),
    project: project(),
    creator: user().notNull(),
    assignee: user().notNull(),
    status: text().notNull(),
    estimated: real().notNull().default(0),
    spent: real().notNull().default(0),
    weight: real().notNull().default(1),
  },
  (t) => [
    index('assigned').on(t.assignee, t.status),
    index('due').on(t.end, t.status),
    index('task_project').on(t.project),
    index('task_title').on(t.title),
    index('created').on(t.creator),
  ],
)
const task = () => text().references(() => tasks.id)
export const dutyTasks = table(
  'duty_tasks',
  { duty: text().notNull(), date: text().notNull(), task: task().notNull().unique() },
  (t) => [primaryKey({ columns: [t.duty, t.date] })],
)
export const teamWork = table(
  'team_work',
  {
    id: id(),
    task: task().notNull(),
    member: user().notNull(),
    date: text().notNull(),
    title: text().notNull(),
    startTime: str(),
    endTime: str(),
    onsite: bool(),
    sender: user().notNull(),
  },
  (t) => [uniqueIndex('team_work_day').on(t.task, t.member, t.date)],
)
export const milestones = table(
  'milestones',
  {
    ...record(),
    project: project().notNull(),
    title: text().notNull(),
    end: text().notNull(),
    status: text().notNull(),
    notes: str(),
  },
  (t) => [index('target').on(t.project, t.end)],
)
export const availability = table(
  'availability',
  {
    ...record(),
    ...span(),
    member: user().notNull(),
    status: text().notNull(),
    project: project(),
    client: str(),
    location: str(),
    notes: str(),
  },
  (t) => [index('available').on(t.member, t.start, t.end), index('onsite').on(t.project)],
)
export const standby = table(
  'standby_assignments',
  {
    ...record(),
    ...span(),
    member: user().notNull(),
    backup: user(),
    creator: user().notNull(),
    category: text().notNull(),
    project: project(),
    area: str(),
    notes: str(),
  },
  (t) => [
    index('coverage').on(t.category, t.start, t.end),
    index('primary_member').on(t.member),
    index('backup').on(t.backup),
    index('area').on(t.project),
  ],
)
export const schedules = table(
  'schedules',
  {
    ...record(),
    ...span(),
    title: text().notNull(),
    description: str(),
    type: text().notNull(),
    status: text().notNull(),
    allDay: bool(),
    location: str(),
    project: project(),
    task: task(),
    organizer: user().notNull(),
    minutes: str(),
    meetingLinks: text().notNull().default('[]'),
  },
  (t) => [
    index('agenda').on(t.start, t.end),
    index('org').on(t.organizer),
    index('event_project').on(t.project),
    index('event_task').on(t.task),
  ],
)
const schedule = () => text().references(() => schedules.id)
export const meetingMinutes = table(
  'meeting_minutes',
  {
    event: schedule().notNull(),
    revision: integer().notNull(),
    version: integer().notNull(),
    document: text().notNull(),
    finalized: bool(),
    author: user().notNull(),
    updatedBy: user().notNull(),
    updatedAt: at(),
  },
  (t) => [primaryKey({ columns: [t.event, t.revision] })],
)
export const members = table(
  'project_members',
  { project: project().notNull(), user: user().notNull() },
  (t) => [primaryKey({ columns: [t.project, t.user] }), index('member').on(t.user)],
)
export const collaborators = table(
  'task_collaborators',
  { task: task().notNull(), user: user().notNull() },
  (t) => [primaryKey({ columns: [t.task, t.user] }), index('collab').on(t.user)],
)
export const participants = table(
  'schedule_participants',
  { schedule: schedule().notNull(), user: user().notNull() },
  (t) => [primaryKey({ columns: [t.schedule, t.user] }), index('participant').on(t.user)],
)
export const dependencies = table(
  'task_dependencies',
  { task: task().notNull(), depends: task().notNull() },
  (t) => [primaryKey({ columns: [t.task, t.depends] }), index('depends').on(t.depends)],
)
export const checks = table(
  'task_checklists',
  {
    id: id(),
    task: task().notNull(),
    label: text().notNull(),
    done: bool(),
    position: integer().notNull(),
  },
  (t) => [index('steps').on(t.task, t.position)],
)
export const comments = table(
  'task_comments',
  {
    id: id(),
    task: task(),
    project: project(),
    schedule: schedule(),
    actor: user().notNull(),
    text: text().notNull(),
    createdAt: at(),
  },
  (t) => [
    index('thread').on(t.task, t.createdAt),
    index('discussion').on(t.project, t.createdAt),
    index('event_discussion').on(t.schedule, t.createdAt),
  ],
)
export const dailyActivities = table(
  'daily_activities',
  {
    ...record(),
    date: text().notNull(),
    member: user().notNull(),
    title: text().notNull(),
    source: text().notNull(),
    category: text().notNull(),
    ticket: str(),
    request: str(),
    performed: str(),
    event: schedule(),
    chargeable: bool(),
    project: project(),
    task: task(),
    client: str(),
    location: str(),
    workMode: text().notNull(),
    startTime: str(),
    endTime: str(),
    status: text().notNull(),
    result: str(),
    followUp: str(),
    required: bool(),
    createdAt: at(),
  },
  (t) => [
    index('daily_date').on(t.archived, t.date),
    index('daily_member').on(t.member, t.date),
    index('daily_project').on(t.project, t.date),
    index('daily_task').on(t.task, t.date),
    index('daily_event_member_date').on(t.event, t.member, t.date),
  ],
)
const daily = () => text().references(() => dailyActivities.id)
export const dailyReports = table(
  'daily_reports',
  {
    date: text().notNull(),
    member: user().notNull(),
    version: integer().notNull(),
    submittedAt: text(),
    reviewedAt: text(),
    reviewer: user(),
  },
  (t) => [primaryKey({ columns: [t.date, t.member] })],
)
export const dailyLinks = table(
  'daily_references',
  { activity: daily().notNull(), url: text().notNull() },
  (t) => [primaryKey({ columns: [t.activity, t.url] })],
)
export const renewals = table(
  'renewals',
  {
    ...common(),
    name: text().notNull(),
    customer: text().references(() => clients.id),
    project: project(),
    pic: user().notNull(),
    team: text().references(() => teams.id),
    category: text().notNull(),
    status: text().notNull(),
    ...span(),
    details: text().notNull(),
    period: integer().notNull().default(1),
    updatedAt: at(),
    renewedAt: text(),
    deleted: bool(),
  },
  (t) => [
    index('renewal_expiry').on(t.end),
    index('renewal_workflow').on(t.status),
    index('renewal_client').on(t.customer),
    index('renewal_project').on(t.project),
    index('renewal_pic').on(t.pic),
    index('renewal_category').on(t.category),
  ],
)
const renewal = () => text().references(() => renewals.id)
export const renewalPeriods = table(
  'renewal_periods',
  {
    renewal: renewal().notNull(),
    period: integer().notNull(),
    actor: user().notNull(),
    createdAt: at(),
    before: text().notNull(),
    after: text().notNull(),
    reference: str(),
    notes: str(),
  },
  (t) => [primaryKey({ columns: [t.renewal, t.period] })],
)
export const renewalEvents = table(
  'renewal_events',
  {
    id: id(),
    renewal: renewal().notNull(),
    expiry: text().notNull(),
    event: text().notNull(),
    createdAt: at(),
  },
  (t) => [uniqueIndex('renewal_event_once').on(t.renewal, t.expiry, t.event)],
)
export const renewalChecks = table('renewal_checks', { day: id(), createdAt: at() })
export const attachments = table(
  'attachments',
  {
    id: id(),
    task: task(),
    project: project(),
    schedule: schedule(),
    user: user(),
    activity: daily(),
    renewal: renewal(),
    period: integer(),
    branding: bool(),
    actor: user().notNull(),
    name: text().notNull(),
    mime: text().notNull(),
    size: integer().notNull(),
    title: str(),
    category: text().notNull().default('Other'),
    description: str(),
    updatedAt: text(),
    objectKey: text(),
    updatedBy: user(),
    modifiedAt: integer(),
    visibility: text().notNull().default('Workspace'),
    accessVersion: integer().notNull().default(1),
    version: integer().notNull().default(1),
    createdAt: at(),
    deleted: bool(),
  },
  (t) => [
    index('documents').on(t.project),
    index('event_files').on(t.schedule, t.deleted, t.createdAt),
    index('renewal_files').on(t.renewal, t.period),
    index('files').on(t.task),
    index('avatars').on(t.user),
    index('daily_evidence').on(t.activity, t.deleted),
    uniqueIndex('attachment_key').on(t.objectKey),
    index('document_category').on(t.project, t.deleted, t.category),
  ],
)
const attachment = () =>
  text()
    .notNull()
    .references(() => attachments.id)
export const documentShares = table(
  'document_shares',
  {
    attachment: attachment(),
    user: user().notNull(),
    permission: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.attachment, t.user] })],
)
export const documentRequests = table(
  'document_requests',
  {
    id: id(),
    attachment: attachment(),
    user: user().notNull(),
    reason: text().notNull(),
    requested: integer().notNull(),
    status: text().notNull(),
    expires: integer().notNull(),
    decidedBy: user(),
    decided: integer(),
    response: str(),
    revokedBy: user(),
    revoked: integer(),
  },
  (t) => [index('document_request_history').on(t.attachment, t.user, t.requested)],
)
export const documentVersions = table(
  'document_versions',
  {
    attachment: text()
      .notNull()
      .references(() => attachments.id),
    version: integer().notNull(),
    objectKey: text().notNull(),
    snapshot: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.attachment, t.version] }), index('revision_object').on(t.objectKey)],
)
const ref = () => ({ id: id(), kind: text().notNull(), entity: text().notNull(), createdAt: at() })
export const notifications = table(
  'notifications',
  { ...ref(), user: user().notNull(), text: text().notNull(), seen: bool(), dedup: text() },
  (t) => [index('inbox').on(t.user, t.seen, t.createdAt), uniqueIndex('reminder').on(t.dedup)],
)
export const pushSubscriptions = table('push_subscriptions', {
  endpoint: id(),
  session: text()
    .notNull()
    .unique()
    .references(() => sessions.hash, { onDelete: 'cascade' }),
  p256dh: text().notNull(),
  auth: text().notNull(),
  pending: text(),
  retryAt: integer().notNull().default(0),
})
export const pushDeliveries = table(
  'push_deliveries',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    notification: text()
      .notNull()
      .references(() => notifications.id),
    endpoint: text()
      .notNull()
      .references(() => pushSubscriptions.endpoint, { onDelete: 'cascade' }),
    retryAt: integer().notNull().default(0),
  },
  (t) => [uniqueIndex('push_once').on(t.notification, t.endpoint), index('push_retry').on(t.retryAt)],
)
export const activity = table(
  'activity_logs',
  { ...ref(), actor: user(), action: text().notNull(), before: text(), after: text(), private: bool() },
  (t) => [index('history').on(t.kind, t.entity, t.createdAt), index('log').on(t.private, t.createdAt)],
)
export const settings = table('app_settings', {
  key: id(),
  value: text().notNull(),
  data_type: text().notNull(),
  category: text().notNull(),
  description: str(),
  is_public: bool(),
  created_at: at(),
  updated_at: at(),
  updated_by: user(),
})
export const alertPolicies = table('alert_policies', {
  project: project().primaryKey(),
  version: integer().notNull(),
  policy: text().notNull(),
})
export const alertContacts = table('alert_contacts', {
  user: user().primaryKey(),
  version: integer().notNull(),
  telegram: text().unique(),
  email: text(),
})
export const alertSources = table(
  'alert_sources',
  {
    ...common(),
    project: project().notNull(),
    provider: text().notNull(),
    name: text().notNull(),
    digest: text().notNull().unique(),
    disabled: bool(),
    checkUrl: text(),
    checkSeverity: text(),
    muteUntil: text(),
    nextCheck: integer(),
    checkedAt: text(),
    result: text(),
    pendingChecks: text(),
  },
  (t) => [index('sources_project').on(t.project), index('sources_due').on(t.nextCheck)],
)
export const alerts = table(
  'alerts',
  {
    ...common(),
    project: project().notNull(),
    integration: text()
      .notNull()
      .references(() => alertSources.id),
    sensorId: text().notNull(),
    severity: text().notNull(),
    title: text().notNull(),
    message: str(),
    occurrences: integer().notNull().default(1),
    openedAt: at(),
    lastAt: at(),
    deadline: text().notNull(),
    backupAt: text().notNull(),
    responder: user(),
    acknowledgedAt: text(),
    recoveredAt: text(),
    closedAt: text(),
    stage: integer().notNull().default(0),
    routedTo: user(),
    nextAt: text(),
    chat: text(),
    messageId: integer(),
    telegramDue: integer(),
    mention: user(),
  },
  (t) => [
    uniqueIndex('open_problem')
      .on(t.integration, t.sensorId)
      .where(sql`${t.recoveredAt} is null`),
    index('alert_queue').on(t.project, t.recoveredAt, t.deadline),
    index('alert_history')
      .on(sql`${t.recoveredAt} desc`, t.id)
      .where(sql`${t.recoveredAt} is not null`),
    index('alert_due').on(t.nextAt),
    index('telegram_due').on(t.telegramDue),
  ],
)
const alertRef = () =>
  text()
    .notNull()
    .references(() => alerts.id)
export const alertEvents = table(
  'alert_events',
  {
    id: id(),
    alert: alertRef(),
    action: text().notNull(),
    actor: user(),
    createdAt: at(),
    note: str(),
    task: task(),
    activity: daily(),
  },
  (t) => [index('alert_timeline').on(t.alert, t.createdAt)],
)
export const alertMail = table(
  'alert_mail',
  {
    id: id(),
    alert: alertRef(),
    user: user().notNull(),
    subject: text().notNull(),
    body: text(),
    html: text(),
    retryAt: integer().notNull().default(0),
  },
  (t) => [index('alert_mail_due').on(t.retryAt), index('mail_alert').on(t.alert)],
)
