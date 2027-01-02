import { z } from 'zod'
import { meetingProvider, splitMeeting } from './meetings.ts'
export const demoHostname = 'orbitail.codifiedtech.id'
export { meetingProvider, splitMeeting }
export { zoomInvitation } from './meetings.ts'
export * from './labs.ts'
export * from './ssh.ts'
export * from './alerts.ts'

const roomLinks = z
  .array(
    z
      .string()
      .max(6000)
      .refine((url) => !!meetingProvider(url), 'Use a supported meeting link'),
  )
  .refine((links) => links.join('').length <= 12000, 'Meeting links are too long')

export const priorities = ['Low', 'Medium', 'High', 'Critical'] as const
export const states = {
  projects: ['Planning', 'Active', 'On Hold', 'At Risk', 'Completed', 'Cancelled'],
  tasks: ['Backlog', 'To Do', 'In Progress', 'In Review', 'Blocked', 'Done', 'Cancelled'],
  availability: ['Office', 'Onsite', 'Remote', 'Leave', 'Sick', 'Off Duty'],
  milestones: ['Upcoming', 'In Progress', 'Achieved', 'Delayed', 'Cancelled'],
  schedules: ['Scheduled', 'Confirmed', 'In Progress', 'Completed', 'Cancelled'],
} as const
export const eventTypes = [
  'Meeting',
  'Onsite Visit',
  'Deployment',
  'Maintenance',
  'Client Appointment',
  'Internal Activity',
  'Training',
  'Other',
] as const
const title = z.string().trim().min(1).max(150)
const short = z.string().trim().max(250).default('')
const notes = z.string().trim().max(6000).default('')
const id = z.uuid()
const link = id.nullish().transform((v) => v ?? null)
const ids = z
  .array(id)
  .max(80)
  .default([])
  .transform((v) => Array.from(new Set(v)))
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,39}$/)
export const password = z.string().min(12).max(128)
export const commentMention =
  /(?<![\p{L}\p{N}._%+@-])@[a-z0-9][a-z0-9._-]{1,38}[a-z0-9_-](?![\p{L}\p{N}_-]|\.[a-z0-9_-])/giu
export const login = z.object({ username, password: z.string().min(1).max(128) })
export const phoneSessionDays = 7
export function phoneReadiness(p: PhoneRecord, now: number) {
  if (!p.expires || p.expires <= now) return 'Signed out'
  if (!p.lastSeen) return 'No signal yet'
  if (now - p.lastSeen > 180000) return 'Unreachable'
  const h = p.health
  if (!h) return 'Seen recently'
  if (
    !h.registered ||
    !h.notifications ||
    !h.fullScreen ||
    !h.channels ||
    !h.dndOff ||
    !h.volume ||
    !h.battery ||
    (!h.charging && h.level >= 0 && h.level <= 15) ||
    (!h.socket && p.state !== 'Approved')
  )
    return 'At risk'
  return 'Ready'
}
export const phoneHealth = z.object({
  model: z.string().trim().min(1).max(160),
  platform: z.string().max(32),
  level: z.int().min(-1).max(100),
  charging: z.boolean(),
  socket: z.boolean(),
  registered: z.boolean(),
  notifications: z.boolean(),
  fullScreen: z.boolean(),
  battery: z.boolean(),
  channels: z.boolean(),
  dndOff: z.boolean(),
  volume: z.int().min(0).max(1000),
  maxVolume: z.int().min(0).max(1000),
  build: z.string().max(80),
  completed: z.uuid().optional(),
})
export type PhoneRecord = {
  id: string
  user: string
  name: string
  version: number
  model: string
  platform: string
  patch: string
  build: string
  issues: string
  reason: string
  state: 'Trusted' | 'Pending' | 'Approved' | 'Rejected' | 'Revoked'
  until: number | null
  createdAt: string
  lastSeen: number | null
  expires: number | null
  standby: number
  command: string | null
  health: z.infer<typeof phoneHealth> | null
}
export type PhoneDirectory = {
  phones: PhoneRecord[]
  history: { createdAt: string; actor: string; action: string; entity: string }[]
}
const timestamp = z.iso.datetime().transform((v) => new Date(v).toISOString())
const interval = { start: timestamp, end: timestamp }
const plan = {
  start: z.iso.date(),
  end: z.iso.date(),
  actual: z.iso
    .date()
    .nullish()
    .transform((v) => v ?? null),
  priority: z.enum(priorities),
}
const effort = z.number().min(0).max(100000).default(0)
const base = { archived: z.boolean().default(false) }
export function workspaceTitle(name: string) {
  return name.trim().toLowerCase() === 'orbitail' ? 'Orbitail' : `${name} · Orbitail`
}
export const deliveryModels = ['Project-based', 'Recurring service'] as const
export const serviceCoverage = [
  'Scheduled maintenance',
  'On-demand support',
  'Hour-based support',
  'Onsite support',
  'Remote support',
] as const
export const salesChannels = ['Internal sales', 'Upstream subcontract'] as const
const company = z.object({
  ...base,
  name: z.string().trim().min(1).max(250),
  logo: link,
  contactPerson: short,
  phone: short,
  email: z
    .string()
    .trim()
    .max(250)
    .pipe(z.union([z.literal(''), z.email()]))
    .default(''),
  address: short,
  notes,
})
export const contractStates = [
  'Not Specified',
  'Upcoming',
  'Active',
  'Expiring Soon',
  'Expired',
] as const
const contractDate = z.iso
  .date()
  .nullish()
  .transform((v) => v ?? null)
export function contractStatus(
  r: { contractStart?: string | null; contractEnd?: string | null },
  today: string,
  days: number,
): (typeof contractStates)[number] {
  if (!r.contractStart && !r.contractEnd) return 'Not Specified'
  if (r.contractStart && r.contractStart > today) return 'Upcoming'
  if (r.contractEnd) {
    if (r.contractEnd < today) return 'Expired'
    if (Date.parse(r.contractEnd) - Date.parse(today) <= days * 86400000) return 'Expiring Soon'
  }
  return 'Active'
}
export const schemas = {
  users: z.object({
    archived: z.boolean().optional(),
    username,
    name: title,
    role: z.enum(['Administrator', 'Member']),
    active: z.boolean().default(true),
    team: link,
    position: short,
    superior: link,
    contact: short,
  }),
  teams: z.object({ name: title, ...base }),
  clients: company,
  upstreams: company,
  projects: z
    .object({
      ...base,
      ...plan,
      name: title,
      code: title.max(32).toUpperCase(),
      projectType: title.default('Other'),
      deliveryModel: z.enum(deliveryModels).default('Project-based'),
      contractStart: contractDate,
      contractEnd: contractDate,
      client: short,
      clientId: link,
      salesChannel: z.enum(salesChannels).nullable().default('Internal sales'),
      upstreamId: link,
      quotationNumber: short,
      poNumber: short,
      customerPic: short,
      serviceHours: short,
      originProject: link,
      coverage: z
        .array(z.enum(serviceCoverage))
        .max(serviceCoverage.length)
        .default([])
        .transform((v) => [...new Set(v)]),
      frequency: short,
      allocatedHours: z
        .number()
        .positive()
        .max(1000000)
        .nullish()
        .transform((v) => v ?? null),
      description: notes,
      owner: id,
      members: ids,
      status: z.enum(states.projects),
    })
    .refine((p) => (p.salesChannel === 'Upstream subcontract') === !!p.upstreamId, {
      path: ['upstreamId'],
      message: 'Select an upstream company for subcontract work only',
    })
    .refine((p) => !p.contractStart || !p.contractEnd || p.contractEnd >= p.contractStart, {
      path: ['contractEnd'],
      message: 'Contract end must be on or after contract start',
    }),
  tasks: z.object({
    ...base,
    ...plan,
    title,
    description: notes,
    project: link,
    assignee: id,
    collaborators: ids,
    status: z.enum(states.tasks),
    estimated: effort,
    spent: effort,
    weight: z.number().positive().max(10000).default(1),
    dependencies: ids,
    checklist: z
      .array(z.object({ label: title, done: z.boolean() }))
      .max(80)
      .default([]),
  }),
  milestones: z.object({
    ...base,
    title,
    project: id,
    end: z.iso.date(),
    status: z.enum(states.milestones),
    notes,
  }),
  availability: z.object({
    ...base,
    ...interval,
    member: id,
    status: z.enum(states.availability),
    location: short,
    client: short,
    project: link,
    notes,
  }),
  standby: z
    .object({
      ...base,
      ...interval,
      member: id,
      backup: link,
      category: title,
      project: link,
      area: short,
      notes,
    })
    .refine((v) => v.member !== v.backup, 'Backup must be another member'),
  schedules: z.object({
    ...base,
    ...interval,
    title,
    organizer: id,
    minutes: z.string().trim().default(''),
    meetingLinks: roomLinks.default([]),
    participants: ids,
    description: notes,
    location: short,
    project: link,
    task: link,
    allDay: z.boolean().default(false),
    type: z.enum(eventTypes),
    status: z.enum(states.schedules),
  }),
}
export const kinds = Object.keys(schemas) as Kind[]
export type Kind = keyof typeof schemas
export const kindSchema = z.enum(kinds)
export const recordFields = { id, version: z.int().positive(), creator: id.optional() }
type Resolution = { resolvedBy?: string; resolvedAt?: string }
export type Entity<K extends Kind> = z.output<(typeof schemas)[K]> &
  Resolution & {
    promotedTo?: string
    usedMinutes?: number
    id: string
    version: number
    creator?: string
    avatar?: string
  }
export type User = Entity<'users'>
export const minutesDocument = z
  .object({
    language: z.enum(['EN', 'ID']),
    title: z.string().max(300),
    company: z.string().max(300),
    logo: z.union([id, z.literal('')]),
    when: z.string().max(300),
    location: z.string().max(500),
    project: z.string().max(300),
    client: z.string().max(300),
    task: z.string().max(300),
    parties: z
      .array(
        z.object({
          company: z.string().max(300),
          role: z.string().max(100),
          people: z.string().max(6000),
        }),
      )
      .max(30),
    discussion: z.string().max(60000),
    tables: z
      .array(
        z
          .array(z.array(z.string().max(2000)).min(1).max(8))
          .min(1)
          .max(100),
      )
      .max(10)
      .optional(),
    files: z
      .array(z.object({ id, name: z.string().max(500), mime: z.string().max(150) }))
      .max(20)
      .optional(),
    sections: z.array(z.object({ heading: z.string().max(200), text: z.string().max(20000) })).max(30),
    actions: z
      .array(
        z.object({
          description: z.string().max(1000),
          owner: z.string().max(300),
          due: z.union([z.iso.date(), z.literal('')]),
        }),
      )
      .max(200),
    signatures: z.boolean(),
  })
  .strict()
export type MinutesDocument = z.infer<typeof minutesDocument>
export const minutesWrite = z
  .object({
    event: id,
    version: z.int().nonnegative(),
    action: z.enum(['save', 'finalize', 'revise']),
    document: minutesDocument,
  })
  .strict()
export type MinutesWrite = z.infer<typeof minutesWrite>
export type MinutesRecord = {
  event: string
  version: number
  revision: number
  finalized: boolean
  document: MinutesDocument
  author: string
  updatedBy: string
  updatedAt: string
}
export function eventStatus(
  event: Pick<Entity<'schedules'>, 'status' | 'start' | 'end' | 'archived'>,
  now: string,
) {
  if (event.archived || event.status === 'Cancelled' || event.status === 'Completed') return event.status
  if (now >= event.end) return 'Completed'
  if (now >= event.start) return 'In Progress'
  return event.status === 'In Progress' ? 'Scheduled' : event.status
}
export type Data = { [K in Kind]: Entity<K>[] }
const moved = { id, version: recordFields.version }
const dates = { start: plan.start, end: plan.end }
export const moveDelta = z.discriminatedUnion('kind', [
  z.strictObject({
    ...moved,
    ...dates,
    kind: z.literal('tasks'),
    status: schemas.tasks.shape.status,
    done: z.array(z.boolean()).max(80),
  }),
  z.strictObject({
    ...moved,
    ...interval,
    kind: z.literal('schedules'),
    allDay: z.boolean(),
    status: schemas.schedules.shape.status,
  }),
  z.strictObject({ ...moved, ...dates, kind: z.literal('projects') }),
  z.strictObject({ ...moved, kind: z.literal('milestones'), end: plan.end }),
])
type UnionFields<T> = T extends unknown ? keyof T : never
type FieldOf<T, K> = T extends unknown ? (K extends keyof T ? T[K] : never) : never
type Fields = z.output<(typeof schemas)[Kind]>
export type Row = Resolution & {
  promotedTo?: string
  id: string
  version: number
  creator?: string
  avatar?: string
  usedMinutes?: number
} & {
  [K in UnionFields<Fields>]?: FieldOf<Fields, K>
}
export function parseRecord(kind: Kind, input: unknown) {
  const data = schemas[kind].parse(input)
  if ('meetingLinks' in data && data.type === 'Meeting') {
    const rooms = splitMeeting(data.description, data.location, data.meetingLinks)
    roomLinks.parse(rooms.meetingLinks)
    Object.assign(data, rooms)
  }
  if (
    'start' in data &&
    (data.start.length === 10 ? data.start > data.end : Date.parse(data.start) >= Date.parse(data.end))
  )
    throw new z.ZodError([{ code: 'custom', path: ['end'], message: 'Check the start and end dates' }])
  return data
}
const hour = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const choices = z
  .array(title)
  .min(1)
  .max(80)
  .refine((list) => new Set(list.map((v) => v.toLowerCase())).size === list.length, 'Use unique names')
export const renewalCategories = [
  'Domain',
  'SSL Certificate',
  'Software License',
  'Security License',
  'Cloud Subscription',
  'VPS / Hosting',
  'Maintenance Contract',
  'Hardware Support',
  'Service Contract',
  'Warranty',
  'SaaS Subscription',
  'Other',
]
export const renewalStates = [
  'Active',
  'Renewal in Progress',
  'Renewed',
  'Cancelled',
  'Archived',
] as const
export const renewalCurrencies = ['IDR', 'USD'] as const
export const renewalInput = z
  .object({
    name: title,
    description: notes,
    category: title,
    customer: link,
    project: link,
    vendor: title,
    external: short,
    start: z.iso.date(),
    end: z.iso.date(),
    contract: short,
    renewalType: title,
    billing: title,
    auto: z.boolean().default(false),
    cost: z.number().min(0).max(999999999999999),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/),
    tax: short,
    payment: notes,
    pic: id,
    department: short,
    team: link,
    tags: z.array(title).max(40).default([]),
    notes,
    articles: ids,
    vault: ids,
    status: z.enum(renewalStates).default('Active'),
  })
  .refine((r) => r.start <= r.end, { message: 'Expiry must be on or after start', path: ['end'] })
export const renewalSchema = renewalInput.safeExtend({
  id,
  version: z.int(),
  period: z.int(),
  updatedAt: z.string(),
  renewedAt: z.string().nullable(),
})
export type Renewal = z.output<typeof renewalSchema>
export function renewalDays(end: string, today: string) {
  return (Date.parse(end) - Date.parse(today)) / 86400000
}
export const renewalWindowDays = 30
export function renewalExpiry(r: Pick<Renewal, 'end' | 'status'>, today: string) {
  if (r.status === 'Cancelled' || r.status === 'Archived') return r.status
  const days = renewalDays(r.end, today)
  return days < 0 ? 'Expired' : days <= renewalWindowDays ? 'Expiring Soon' : 'Active'
}
export const visibility = z.enum(['Workspace', 'Project members', 'Restricted', 'Administrators only'])
export const sharing = z.object({
  visibility,
  viewers: z.array(id).max(100).default([]),
  contributors: z.array(id).max(100).default([]),
})
export type Sharing = z.output<typeof sharing>
export function categoryAccess(settings: Settings, category: string) {
  return Object.hasOwn(settings.documentAccess, category)
    ? settings.documentAccess[category]
    : /^(contract|proposal|purchase order( \(po\))?|po|quotation|invoice)$/i.test(category)
      ? 'Administrators only'
      : 'Project members'
}
export const settingsSchema = z
  .object({
    appName: title.max(32).default('Orbitail'),
    company: title.default('Operations'),
    logo: z.union([id, z.literal('')]).default(''),
    timezone: title
      .refine((v) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: v })
          return true
        } catch {
          return false
        }
      }, 'Unknown timezone')
      .default('Asia/Jakarta'),
    dateFormat: z.enum(['DD MMM YYYY', 'YYYY-MM-DD', 'DD/MM/YYYY']).default('DD MMM YYYY'),
    timeFormat: z.enum(['HH:mm', 'hh:mm A']).default('HH:mm'),
    workingDays: z.array(z.int().min(0).max(6)).min(1).max(7).default([1, 2, 3, 4, 5]),
    hours: z
      .object({ start: hour, end: hour })
      .strict()
      .refine((v) => v.start < v.end)
      .default({ start: '09:00', end: '17:00' }),
    projectStatus: z.enum(states.projects).default('Planning'),
    requestSources: choices.default([
      'Microsoft Teams',
      'Ticketing System',
      'Client PIC',
      'Email',
      'WhatsApp',
      'Phone Call',
      'Internal Assignment',
      'Scheduled Maintenance',
      'Self-Initiated',
      'Other',
    ]),
    activityCategories: choices.default([
      'Application Development',
      'Application Maintenance',
      'Troubleshooting',
      'Network Support',
      'Infrastructure Support',
      'Service Desk',
      'Preventive Maintenance',
      'Corrective Maintenance',
      'Deployment',
      'Installation',
      'Configuration',
      'Monitoring',
      'Site Survey',
      'Meeting',
      'Documentation',
      'Technical Coordination',
      'Training',
      'Internal Administration',
      'Other',
    ]),
    projectTypes: choices.default([
      'Application Development',
      'Application Maintenance',
      'IT Managed Services',
      'Service Desk',
      'Network Services',
      'Infrastructure Services',
      'Technical Support',
      'System Implementation',
      'Consulting',
      'Other',
    ]),
    contractExpiryDays: z.int().min(0).max(3650).default(30),
    documentAccess: z.record(title, visibility).default({}),
    documentCategories: choices.default([
      'Contract',
      'Proposal',
      'Statement of Work (SOW)',
      'Purchase Order (PO)',
      'Quotation',
      'Invoice',
      'Service Level Agreement (SLA)',
      'Technical Documentation',
      'Implementation Report',
      'Maintenance Report',
      'Meeting Minutes',
      'Acceptance Document',
      'Other',
    ]),
    defaultPriority: z.enum(priorities).default('Medium'),
    reminders: z.array(z.int().min(0).max(90)).max(16).default([0, 1, 3]),
    notifications: z.boolean().default(true),
    renewalCategories: choices.default(renewalCategories),
    renewalTypes: choices.default(['Manual', 'Automatic', 'Vendor-managed', 'Requires approval']),
    renewalBillingCycles: choices.default([
      'Annual',
      'Monthly',
      'Quarterly',
      'Semiannual',
      'Biennial',
      'Triennial',
      'One-time',
    ]),
    renewalReminders: z.boolean().default(true),
    renewalExpiration: z.boolean().default(true),
    renewalIntervals: z
      .array(z.int().min(1).max(3650))
      .min(1)
      .max(24)
      .refine((v) => new Set(v).size === v.length, 'Use unique intervals')
      .default([90, 60, 30, 14, 7, 1]),
    renewalPush: z.boolean().default(true),
    renewalCheck: hour
      .refine((v) => v <= '23:55', 'Choose a time up to 23:55 for the last daily check')
      .default('00:05'),
    allowOverlaps: z.boolean().default(false),
    standbyCategories: z
      .array(title)
      .min(1)
      .max(30)
      .default(['Infrastructure', 'Support', 'Applications']),
    fileLimitMB: z.int().min(1).max(20).default(10),
    sessionHours: z.int().min(1).max(72).default(12),
    enableUploads: z.boolean().default(true),
  })
  .strict()
export type Settings = z.output<typeof settingsSchema>
export const defaults = settingsSchema.parse({})
export const labels: Record<Kind, string> = {
  users: 'Member',
  teams: 'Team',
  clients: 'Client',
  upstreams: 'Upstream company',
  projects: 'Project',
  tasks: 'Task',
  schedules: 'Event',
  milestones: 'Milestone',
  standby: 'Standby assignment',
  availability: 'Availability',
}
export function onsiteDuty(k: Kind, r: Row) {
  return (
    (k === 'schedules' && r.type === 'Onsite Visit') || (k === 'availability' && r.status === 'Onsite')
  )
}
// Creation is independent of assignment, ownership transfers and team membership.
export function canDelete(me: User, k: Kind, r: Row, project?: Row) {
  return (
    !r.archived &&
    r.creator === me.id &&
    !(k === 'users' && r.id === me.id) &&
    allowed(me, k, r, project)
  )
}
export function allowed(me: User, k: Kind, r?: Row, project?: Row) {
  if (me.role === 'Administrator') return true
  if (k === 'users' || k === 'teams' || k === 'clients' || k === 'upstreams' || r?.archived) return false
  if (k === 'milestones')
    return (
      !!project && !project.archived && (project.owner === me.id || !!project.members?.includes(me.id))
    )
  if (!r) return true
  switch (k) {
    case 'tasks':
      return [r.creator, r.assignee, project?.owner, ...(r.collaborators ?? [])].includes(me.id)
    case 'projects':
      return r.owner === me.id || !!r.members?.includes(me.id)
    case 'schedules':
      return r.organizer === me.id
    case 'availability':
      return r.member === me.id
    case 'standby':
      return r.creator === me.id || r.member === me.id
  }
}
export function people(r: Partial<Row>) {
  // The dispatcher need not attend a visit. Older solo events have only an organizer.
  if (r.type === 'Onsite Visit' && r.participants?.length) return r.participants
  return [
    ...new Set(
      [
        r.owner,
        r.assignee,
        r.member,
        r.backup,
        r.organizer,
        ...(r.members ?? []),
        ...(r.collaborators ?? []),
        ...(r.participants ?? []),
      ].filter((v): v is string => !!v),
    ),
  ]
}
export function overlappingEvents(events: Entity<'schedules'>[], member?: string) {
  const flagged = new Set<string>()
  const last = new Map<string, Entity<'schedules'>>()
  for (const event of events
    .filter((e) => !e.archived && e.status !== 'Cancelled')
    .sort((a, b) => a.start.localeCompare(b.start))) {
    for (const id of people(event)) {
      if (member && member !== id) continue
      const prior = last.get(id)
      if (prior && event.start < prior.end) {
        flagged.add(prior.id)
        flagged.add(event.id)
      }
      if (!prior || prior.end <= event.end) last.set(id, event)
    }
  }
  return flagged
}
export function conflicts(a: Row, b: Row) {
  return (
    a.id !== b.id &&
    !a.archived &&
    !b.archived &&
    a.status !== 'Cancelled' &&
    b.status !== 'Cancelled' &&
    a.start! < b.end! &&
    b.start! < a.end! &&
    ((!!a.category && a.category === b.category) || people(a).some((i) => people(b).includes(i)))
  )
}
export function gaps(rows: Row[], start: string, end: string) {
  let cursor = start
  const result: string[][] = []
  for (const r of rows
    .filter((r) => !r.archived && r.start! < end && r.end! > start)
    .sort((a, b) => a.start!.localeCompare(b.start!))) {
    if (r.start! > cursor) result.push([cursor, r.start!])
    if (r.end! > cursor) cursor = r.end!
  }
  if (cursor < end) result.push([cursor, end])
  return result
}
export function progress(rows: Row[]) {
  let total = 0,
    done = 0
  for (const r of rows)
    if (!r.archived && r.status !== 'Cancelled') {
      total += r.weight ?? 1
      if (r.status === 'Done') done += r.weight ?? 1
    }
  return total ? Math.round((100 * done) / total) : 0
}
export const detailSchema = z.object({ id, actor: id, text: z.string(), createdAt: z.string() })
export const fileSchema = z.object({
  id,
  name: z.string(),
  mime: z.string(),
  size: z.number(),
  actor: id,
  createdAt: z.string(),
})
export const documentMetadata = z.object({
  title: z.string().trim().min(1).max(255),
  category: title,
  description: notes,
})
export const documentSchema = fileSchema.extend({
  visibility: visibility.optional(),
  accessVersion: z.int().optional(),
  access: z.enum(['locked', 'pending', 'temporary', 'viewer', 'contributor', 'manager']).optional(),
  expires: z.number().nullish(),
  decision: z.string().nullish(),
  ...documentMetadata.shape,
  updatedBy: id.nullish(),
  modifiedAt: z.int().nonnegative().nullish(),
  updatedAt: z.string(),
  version: z.int().positive(),
})
export type ProjectDocument = z.output<typeof documentSchema>
export const textDocuments = [
  'txt',
  'csv',
  'tsv',
  'md',
  'log',
  'json',
  'xml',
  'yaml',
  'yml',
  'ini',
  'conf',
  'cfg',
  'sql',
  'js',
  'ts',
  'py',
  'php',
]
export const acceptedDocuments =
  '.pdf,.png,.jpg,.jpeg,.gif,.webp,.docx,.xlsx,.pptx,.doc,.xls,.ppt,.zip,' +
  textDocuments.map((ext) => '.' + ext).join(',')
export const dailyStates = ['Completed', 'In Progress', 'Pending', 'Blocked', 'Cancelled'] as const
export const reportStates = [
  'Missing',
  'Draft',
  'Due today',
  'Submitted',
  'Reviewed',
  'On leave',
  'Day off',
] as const
export const dayReport = z.object({
  date: z.iso.date(),
  member: id,
  version: z.int().nonnegative(),
  submittedAt: timestamp.nullable(),
  reviewedAt: timestamp.nullable(),
  reviewer: link,
  count: z.int(),
  duration: z.int(),
  coverage: z.int(),
  status: z.enum(reportStates),
})
export type DayReport = z.output<typeof dayReport>
export const workModes = ['Onsite', 'Remote', 'Office', 'Unspecified'] as const
const clock = hour.or(z.literal('')).default('')
export const dailyInput = z
  .object({
    date: z.iso.date(),
    title,
    source: title,
    category: title,
    ticket: short,
    request: notes,
    performed: notes,
    event: link,
    chargeable: z.boolean().default(false),
    project: link,
    task: link,
    client: short,
    location: short,
    workMode: z.enum(workModes).default('Unspecified'),
    startTime: clock,
    endTime: clock,
    status: z.enum(dailyStates).default('Completed'),
    result: notes,
    followUp: notes,
    required: z.boolean().default(false),
    links: z
      .array(z.string().trim().max(2048).pipe(z.httpUrl()))
      .max(30)
      .default([])
      .transform((v) => [...new Set(v)]),
  })
  .refine((v) => !v.endTime || (!!v.startTime && v.startTime < v.endTime), {
    path: ['endTime'],
    message: 'Enter a start time before the end time on the same day',
  })
export const dailySchema = dailyInput.safeExtend({
  ...recordFields,
  member: id,
  files: documentSchema.array(),
})
export type Daily = z.output<typeof dailySchema>
export function minutes({ startTime, endTime }: Pick<Daily, 'startTime' | 'endTime'>) {
  const value = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  return startTime && endTime ? value(endTime) - value(startTime) : 0
}
export function summarize(rows: Pick<Daily, 'status' | 'startTime' | 'endTime' | 'required'>[]) {
  const counts = { Completed: 0, 'In Progress': 0, Pending: 0, Blocked: 0, Cancelled: 0 }
  let duration = 0,
    followUps = 0
  for (const r of rows) {
    counts[r.status]++
    duration += minutes(r)
    if (r.required) followUps++
  }
  return {
    total: rows.length,
    counts,
    open: counts.Pending + counts.Blocked + counts['In Progress'],
    duration,
    followUps,
    rate: rows.length ? Math.round((1000 * counts.Completed) / rows.length) / 10 : 0,
  }
}
export const systemSummary = z.object({
  sessions: z.object({ total: z.int(), accounts: z.int() }),
  files: z.array(
    z.object({
      category: z.enum(['projects', 'tasks', 'daily', 'schedules', 'images']),
      count: z.int(),
      bytes: z.int(),
    }),
  ),
  days: z
    .array(z.object({ date: z.iso.date(), events: z.int(), signedIn: z.int(), failed: z.int() }))
    .length(30),
})
export type SystemSummary = z.output<typeof systemSummary>
export const activitySchema = z.object({
  id,
  actor: id.nullable(),
  action: z.string(),
  kind: z.string(),
  entity: z.string(),
  createdAt: z.string(),
  before: z.string().nullable(),
  after: z.string().nullable(),
})
export const inboxFilters = ['All', 'Unread', 'Mentions'] as const
export const noticeSchema = z.object({
  document: id.optional(),
  id,
  category: z
    .enum(['mention', 'comment', 'assignment', 'report', 'update', 'reminder'])
    .default('update'),
  activity: id.nullish(),
  actor: id.optional(),
  review: id.nullish(),
  comment: z.coerce.boolean().optional(),
  kind: kindSchema.or(z.enum(['daily', 'renewals', 'alerts'])),
  entity: id.or(z.iso.date()),
  text: z.string(),
  createdAt: z.string(),
  seen: z.coerce.boolean(),
})
export type Notice = z.output<typeof noticeSchema>
export type Activity = z.output<typeof activitySchema>
