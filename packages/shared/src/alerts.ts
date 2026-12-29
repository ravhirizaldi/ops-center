import { z } from 'zod'

export const severities = ['P1', 'P2', 'P3', 'P4'] as const
export const severityNames = { P1: 'Critical', P2: 'High', P3: 'Medium', P4: 'Low' }
export const httpFailureThreshold = { P1: 1, P2: 2, P3: 3, P4: 3 } as const
export const httpFlapMinutes = 15
export type AlertOverview = {
  asOf: string
  open: {
    severity: (typeof severities)[number]
    muted: number
    waiting: number
    owned: number
    overdue: number
  }[]
  hours: { opened: number; recovered: number }[]
}
export type PagerDrill = {
  id: string
  version: number
  engineer: string
  sender: string
  createdAt: string
  deadline: string
  acknowledgedAt: string | null
  cancelledAt: string | null
}
export function drillState(drill: PagerDrill, now: string) {
  if (drill.acknowledgedAt) return 'Acknowledged'
  if (drill.cancelledAt) return 'Cancelled'
  return drill.deadline <= now ? 'Expired' : 'Waiting'
}
export function alertRecipients(
  policy: Pick<AlertPolicy, 'recipients' | 'backup' | 'pic'>,
  members: string[],
  owner: string | undefined,
  shift?: { member: string; backup: string | null } | null,
) {
  const eligible = (id?: string | null) => (id && members.includes(id) ? id : null)
  return {
    officeRecipients: members.filter(
      (id) => !policy.recipients.length || policy.recipients.includes(id),
    ),
    backup: eligible(shift?.backup) ?? eligible(policy.backup),
    pic: eligible(policy.pic) ?? eligible(owner),
  }
}
const group = z
  .string()
  .regex(/^(-[1-9]\d{0,15})?$/, 'Use a negative Telegram group ID')
  .default('')
const minutes = z.int().min(5).max(10080)
export const alertEmailDefaults = {
  emailSubject: '[{{severity}}] {{event}} · #{{id}}',
  emailBody:
    '!md\n**{{event}}**\n\nIncident #{{id}} · {{severity}}\n\n- **Routed to:** {{route}}\n- **Acknowledge by:** {{deadline}}\n\nOpen the incident to acknowledge it or review the latest updates.\n\n{{link}}',
}
export const emailFields = ['event', 'id', 'severity', 'route', 'deadline', 'link'] as const
export const emailPlaceholder = new RegExp(`\\{\\{(${emailFields.join('|')})\\}\\}`, 'g')
function validTemplate(value: string) {
  return !/[{}]/.test(value.replace(emailPlaceholder, ''))
}
export const alertEmail = z.object({
  emailSubject: z
    .string()
    .max(160)
    .regex(/^[^\r\n]+$/, 'Use one line')
    .trim()
    .min(1)
    .refine(validTemplate, 'Unknown placeholder')
    .refine((s) => !s.includes('{{link}}'), 'Use the link in the message body')
    .default(alertEmailDefaults.emailSubject),
  emailBody: z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .refine(validTemplate, 'Unknown placeholder')
    .default(alertEmailDefaults.emailBody),
})
export const alertPolicy = z.object({
  ...alertEmail.shape,
  version: z.int().nonnegative().default(0),
  recipients: z.array(z.uuid()).max(81).default([]),
  category: z.string().trim().max(150).default(''),
  backup: z.uuid().nullable().default(null),
  pic: z.uuid().nullable().default(null),
  officeGroup: group,
  nightGroup: group,
  email: z.boolean().default(false),
  muteUntil: z.iso.datetime().nullable().default(null),
  targets: z
    .object({ P1: minutes, P2: minutes, P3: minutes, P4: z.union([z.literal(360), z.literal(720)]) })
    .default({ P1: 15, P2: 30, P3: 180, P4: 360 }),
  backupPercent: z.int().min(10).max(80).default(60),
})
export type AlertPolicy = z.infer<typeof alertPolicy>
export function checkDestination(url: URL) {
  return (
    ['http:', 'https:'].includes(url.protocol) &&
    !url.username &&
    !url.password &&
    !url.port &&
    z.hostname().safeParse(url.hostname).success &&
    /\.[a-z]{2,}$/i.test(url.hostname) &&
    !/\.(localhost|local|lan|internal|home|arpa)$/i.test(url.hostname)
  )
}
export const checkUrl = z
  .string()
  .trim()
  .max(1024)
  .refine((value) => {
    const url = URL.parse(value)
    return url && checkDestination(url) && !/[?#]/.test(value)
  }, 'Use a public HTTP or HTTPS domain with no credentials, query, fragment or custom port')
const sourceName = z.string().trim().min(1).max(100)
export const alertSource = z.discriminatedUnion('provider', [
  z.object({ name: sourceName, provider: z.enum(['PRTG', 'JSON']) }),
  z.object({
    name: sourceName,
    provider: z.literal('HTTP'),
    checkUrl,
    checkSeverity: z.enum(severities).default('P2'),
  }),
])
export type AlertSource = {
  name: string
  provider: z.infer<typeof alertSource>['provider']
  checkUrl: string | null
  checkSeverity: (typeof severities)[number] | null
  checkedAt: string | null
  result: string | null
  pendingFailures: number
  id: string
  project: string
  version: number
  disabled: number
  muteUntil: string | null
}
export const alertContact = z.object({
  user: z.uuid(),
  version: z.int().nonnegative(),
  telegram: z
    .string()
    .regex(/^[1-9]\d{0,15}$/)
    .nullable(),
  email: z.email().max(254).nullable(),
})
export type AlertContact = z.infer<typeof alertContact>
export const monitorEvent = z.object({
  sensorId: z.union([z.string().trim().min(1).max(160), z.int().nonnegative()]).transform(String),
  status: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(['up', 'down', 'warning', 'problem', 'recovery'])),
  severity: z.enum(severities).default('P2'),
  title: z.string().trim().max(250).default(''),
  message: z.string().trim().max(4000).default(''),
})
export type MonitoringAlert = {
  id: string
  version: number
  project: string
  integration: string
  sensorId: string
  title: string
  message: string
  severity: (typeof severities)[number]
  occurrences: number
  openedAt: string
  lastAt: string
  deadline: string
  backupAt: string
  responder: string | null
  acknowledgedAt: string | null
  recoveredAt: string | null
  closedAt: string | null
  stage: number
  routedTo: string | null
}
export type AlertEvent = {
  id: string
  action: string
  actor: string | null
  createdAt: string
  note: string
  task: string | null
  activity: string | null
  activityDate: string | null
  activityTitle: string | null
}
export function responseTimes(now: number, severity: MonitoringAlert['severity'], policy: AlertPolicy) {
  const duration = policy.targets[severity] * 60000
  return {
    deadline: new Date(now + duration).toISOString(),
    backupAt: new Date(now + (duration * policy.backupPercent) / 100).toISOString(),
  }
}
