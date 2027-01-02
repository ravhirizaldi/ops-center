import { z } from 'zod'

const label = z.string().trim().min(1).max(80)
export const sshAppearance = z.strictObject({
  theme: z.enum(['Orbitail', 'Midnight', 'Paper']),
  font: z.enum(['JetBrains Mono', 'Consolas', 'Monospace']),
  size: z.int().min(11).max(26),
  lineHeight: z.number().min(1).max(1.6),
  cursor: z.enum(['bar', 'block', 'underline']),
  blink: z.boolean(),
  buffer: z.union([z.literal(5000), z.literal(10000), z.literal(20000)]),
  gpu: z.boolean(),
  smooth: z.boolean(),
  copy: z.boolean(),
  rightPaste: z.boolean(),
  confirmPaste: z.boolean(),
  shortcuts: z.boolean(),
  bell: z.enum(['Visual', 'Sound', 'Off']),
  foreground: z
    .string()
    .regex(/^#[\da-f]{6}$/i)
    .optional(),
  background: z
    .string()
    .regex(/^#[\da-f]{6}$/i)
    .optional(),
})
export type SSHAppearance = z.infer<typeof sshAppearance>
export const sshDefaults: SSHAppearance = {
  theme: 'Orbitail',
  font: 'JetBrains Mono',
  size: 15,
  lineHeight: 1.22,
  cursor: 'bar',
  blink: true,
  buffer: 5000,
  gpu: true,
  smooth: true,
  copy: false,
  rightPaste: false,
  confirmPaste: true,
  shortcuts: true,
  bell: 'Visual',
}
export const sshNetwork = z.strictObject({
  keepalive: z.int().min(0).max(120),
  missed: z.int().min(1).max(6),
  heartbeat: z.int().min(10).max(45),
  timeout: z.int().min(5).max(60),
  idle: z.int().min(2).max(15),
  lifetime: z.int().min(15).max(120),
  retries: z.int().min(0).max(5),
  compression: z.boolean(),
})
export const sshNetworkDefaults = {
  keepalive: 25,
  missed: 3,
  heartbeat: 15,
  timeout: 25,
  idle: 15,
  lifetime: 120,
  retries: 3,
  compression: false,
}
export const sshRetention = z.int().min(1).max(90)
export type SSHLog = {
  id: string
  owner: string
  title: string
  created: number
  expires: number
  shared: boolean
  version: number
}
export const sshRecording = z
  .strictObject({
    width: z.int().min(1).max(1000),
    height: z.int().min(1).max(1000),
    events: z
      .array(z.tuple([z.number().min(0).max(86400), z.literal('o'), z.string()]))
      .min(1)
      .max(50000),
  })
  .refine(
    ({ events }) => events.every(([t], i) => !i || t >= events[i - 1][0]),
    'Invalid playback order',
  )
export type SSHRecording = z.infer<typeof sshRecording>
export const sshProfile = z.strictObject({
  project: z.uuid().nullable().optional(),
  network: sshNetwork.optional(),
  terminal: sshAppearance.partial().optional(),
  startup: z
    .string()
    .trim()
    .max(500)
    .regex(/^[^\p{Cc}]*$/u)
    .optional(),
  tmux: z.boolean().optional(),
  recording: z.boolean().optional(),
  retention: sshRetention.optional(),
  name: label,
  address: z
    .string()
    .trim()
    .toLowerCase()
    .max(253)
    .regex(/^[a-z0-9][a-z0-9.-]*$/),
  port: z.int().min(1).max(65535),
  username: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[^\s\p{Cc}]+$/u),
  group: z.string().trim().max(64),
  tags: z.array(label.max(32)).max(12),
  audience: z.enum(['private', 'workspace', 'selected']),
  members: z.array(z.uuid()).max(200),
  teams: z.array(z.uuid()).max(100),
  connect: z.boolean(),
})
export const sshHostInput = sshProfile.extend({
  credential: z.uuid(),
  via: z.uuid().nullable(),
})
export type SSHHost = z.infer<typeof sshHostInput> & {
  id: string
  version: number
  owner: string
  fingerprint: string | null
}
export type SSHCredential = {
  id: string
  version: number
  name: string
  kind: 'password' | 'key'
  project?: string | null
}
export type SSHDirectory = {
  hosts: SSHHost[]
  credentials: SSHCredential[]
  preferences: SSHAppearance
  preferenceVersion: number
}

export function sshAccess(host: SSHHost, user: string, team: string | null) {
  if (host.owner === user) return 'owner'
  if (
    host.audience === 'workspace' ||
    (host.audience === 'selected' &&
      (host.members.includes(user) || (team && host.teams.includes(team))))
  )
    return host.connect ? 'connect' : 'view'
  return null
}

// Resolve from the inventory, never from hops supplied by a connecting viewer.
export function sshRoute(host: SSHHost, hosts: SSHHost[]) {
  const path = [host]
  while (path[0].via) {
    const parent = hosts.find((h) => h.id === path[0].via && h.owner === host.owner)
    if (!parent || path.length >= 4 || path.some((h) => h.id === parent.id)) return null
    path.unshift(parent)
  }
  return path
}
