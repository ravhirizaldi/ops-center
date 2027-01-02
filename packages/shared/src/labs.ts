import { z } from 'zod'

export type LabField = {
  label: string
  initial: number
  min: number
  max: number
  whole: boolean
  choices?: number[]
}
const amount = (label: string, initial: number, min = 0.001, max = 1e9): LabField => ({
  label,
  initial,
  min,
  max,
  whole: false,
})
const count = (label: string, initial: number, min = 1, max = 1000000): LabField => ({
  label,
  initial,
  min,
  max,
  whole: true,
})
const percent = (label: string, initial: number, min = 0, max = 100) => amount(label, initial, min, max)
const tool = (group: string, name: string, hint: string, fields: Record<string, LabField>) => ({
  group,
  name,
  hint,
  fields,
})
const storage = 'Storage & backup'
const network = 'Networking'
const compute = 'Compute & virtualization'
const power = 'Data center'
const size = amount('Source data (TB)', 10)
const change = percent('Daily change (%)', 5)
const efficiency = percent('Link efficiency (%)', 85, 1)
const rate = amount('Link speed (Mbps)', 1000)
const windowHours = amount('Transfer window (hours)', 8)
const host = {
  cores: count('Physical cores per host', 32),
  ratio: amount('vCPUs per core', 3),
  ram: amount('RAM per host (GiB)', 512),
  reserve: percent('CPU and RAM reserve (%)', 20, 0, 99),
  spares: count('Failover hosts', 1, 0),
}
const load = amount('IT load (W)', 2400)
const headroom = percent('Extra capacity (%)', 25)
const cameras = { cameras: count('Cameras', 24), bitrate: amount('Mbps per camera', 4) }
const disks = count('Disks', 12, 1, 10000)
export const calculators = {
  raid: tool(storage, 'RAID calculator', 'Usable capacity, parity and disk failures', {
    level: { ...count('RAID level', 6, 0, 10), choices: [0, 1, 5, 6, 10] },
    disks,
    disk: amount('Capacity per disk (TB)', 8),
    spare: count('Hot spares', 0, 0),
  }),
  backup: tool(storage, 'Backup sizing', 'Repository capacity and free space', {
    size,
    change,
    full: count('Retained full backups', 4),
    incremental: count('Retained incrementals', 24, 0),
    reduction: amount('Data reduction ratio (:1)', 2, 1),
    reserve: percent('Free space (%)', 20, 0, 99),
  }),
  retention: tool(storage, 'Retention planner', 'Daily, weekly, monthly and yearly restore points', {
    size,
    change,
    daily: count('Daily incrementals', 7, 0),
    weekly: count('Weekly fulls', 4, 0),
    monthly: count('Monthly fulls', 12, 0),
    yearly: count('Yearly fulls', 3, 0),
  }),
  'backup-window': tool(storage, 'Backup window', 'Time to complete a full backup', {
    size,
    speed: amount('Sustained speed (MB/s)', 300),
    windowHours,
  }),
  growth: tool(storage, 'Storage growth', 'Compound growth over time', {
    size,
    growth: percent('Annual growth (%)', 20, 0, 500),
    years: count('Years', 3, 1, 30),
  }),
  iops: tool(storage, 'Disk IOPS', 'Estimate read and write throughput', {
    disks,
    iops: amount('Random IOPS per disk', 180),
    writes: percent('Writes (%)', 30),
    penalty: count('Physical operations per write', 4),
  }),
  replication: tool(storage, 'Replication sizing', 'Link speed for a daily change set', {
    size,
    change,
    windowHours,
    efficiency,
  }),
  deduplication: tool(storage, 'Deduplication', 'Space saved by data reduction', {
    size,
    reduction: amount('Reduction ratio (:1)', 3, 1),
  }),
  bandwidth: tool(network, 'Bandwidth calculator', 'Size a connection for concurrent users', {
    users: count('Users', 100),
    active: percent('Concurrent users (%)', 60, 1),
    speed: amount('Mbps per active user', 5),
    headroom,
  }),
  subnet: tool(network, 'IP subnet calculator', 'IPv4 ranges, masks and usable addresses', {
    prefix: count('CIDR prefix', 24, 0, 32),
  }),
  vlan: tool(network, 'VLAN planner', 'Equal IPv4 subnets and VLAN IDs', {
    prefix: count('Parent CIDR prefix', 16, 0, 30),
    first: count('First VLAN ID', 10, 1, 4094),
    vlans: count('VLANs', 8, 1, 4094),
    hosts: count('Hosts per VLAN', 100),
  }),
  transfer: tool(network, 'Transfer time', 'File transfer duration and throughput', {
    gb: amount('File size (GB)', 100),
    rate,
    efficiency,
  }),
  cctv: tool(network, 'CCTV sizing', 'Camera bandwidth and video storage', {
    ...cameras,
    days: count('Retention (days)', 30),
    hours: amount('Recording hours per day', 24, 0.001, 24),
  }),
  poe: tool(network, 'PoE budget', 'Switch capacity and device power', {
    ports: count('Powered devices', 24),
    watts: amount('Peak draw per device (W)', 15),
    budget: amount('Switch budget (W)', 370),
    headroom,
  }),
  fiber: tool(network, 'Fiber link budget', 'Optical loss and receiver margin', {
    tx: amount('Minimum transmit power (dBm)', -3, -100, 100),
    rx: amount('Receiver sensitivity (dBm)', -20, -100, 100),
    km: amount('Fiber length (km)', 10),
    loss: amount('Attenuation (dB/km)', 0.35, 0),
    connectors: count('Connector pairs', 2, 0),
    connectorLoss: amount('Loss per pair (dB)', 0.5, 0),
    splices: count('Splices', 4, 0),
    spliceLoss: amount('Loss per splice (dB)', 0.1, 0),
  }),
  virtualization: tool(compute, 'Virtualization sizing', 'Size hosts for CPU, memory and storage', {
    vms: count('Virtual machines', 50),
    cpu: count('vCPUs per VM', 4),
    memory: amount('RAM per VM (GiB)', 16),
    disk: amount('Disk per VM (GiB)', 200),
    ...host,
  }),
  consolidation: tool(compute, 'VM consolidation', 'Estimate host count and server reduction', {
    servers: count('Source servers', 40),
    cpu: amount('vCPUs per server', 4),
    memory: amount('RAM per server (GiB)', 16),
    ...host,
  }),
  ha: tool(compute, 'HA cluster sizing', 'Active hosts and N+1 or N+2 failover', {
    cpu: count('Total vCPUs', 240),
    memory: amount('Total RAM (GiB)', 1000),
    ...host,
  }),
  hci: tool(compute, 'Hyperconverged sizing', 'Storage nodes and replication overhead', {
    size,
    capacity: amount('Raw TB per node', 8),
    copies: count('Copies per block', 3, 1, 10),
    reserve: percent('Free space (%)', 20, 0, 99),
    spares: count('Unavailable nodes', 1, 0),
  }),
  overcommit: tool(compute, 'CPU overcommit', 'vCPUs per physical core', {
    cpu: count('Total vCPUs', 240),
    hosts: count('Hosts', 4),
    cores: host.cores,
  }),
  memory: tool(compute, 'Memory sizing', 'Guest memory and hypervisor overhead', {
    vms: count('VMs per host', 24),
    memory: amount('RAM per VM (GiB)', 16),
    overhead: amount('Host overhead (GiB)', 16, 0),
    reserve: host.reserve,
  }),
  ups: tool(power, 'UPS sizing', 'Required real and apparent power', {
    load,
    pf: amount('Load power factor', 0.9, 0.01, 1),
    headroom,
  }),
  runtime: tool(power, 'UPS runtime', 'Battery energy and estimated runtime', {
    load,
    volts: amount('Bank voltage (V)', 48),
    ah: amount('Bank capacity (Ah)', 100),
    usable: percent('Usable battery energy (%)', 80, 1),
    efficiency: percent('Inverter efficiency (%)', 90, 1),
  }),
  electricity: tool(power, 'Power consumption', 'Monthly energy use and electricity cost', {
    load,
    hours: amount('Hours per day', 24, 0.001, 24),
    days: count('Days', 30, 1, 31),
    price: amount('Price per kWh (IDR)', 1500, 0),
  }),
  cooling: tool(power, 'Cooling capacity', 'Heat output and cooling requirement', { load, headroom }),
  rack: tool(power, 'Rack capacity', 'Space, weight and power constraints', {
    units: count('Rack units (U)', 42),
    reserved: count('Reserved units (U)', 4, 0),
    height: count('Units per device', 2),
    budget: amount('Power budget (W)', 5000),
    watts: amount('Power per device (W)', 400),
    limit: amount('Weight budget (kg)', 700),
    weight: amount('Weight per device (kg)', 25),
  }),
}
export type Calculator = keyof typeof calculators
export const calculatorKeys = Object.keys(calculators) as Calculator[]
export const calculatorKey = z.enum(calculatorKeys)
export const calculation = z
  .object({
    tool: calculatorKey,
    inputs: z.record(z.string(), z.number()),
    ip: z.ipv4().optional(),
  })
  .superRefine(({ tool, inputs, ip }, ctx) => {
    const fields = calculators[tool].fields
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
    if (Object.keys(inputs).length !== Object.keys(fields).length)
      return issue('Check the input fields.')
    for (const [key, f] of Object.entries(fields)) {
      const n = inputs[key]
      if (
        !Number.isFinite(n) ||
        n < f.min ||
        n > f.max ||
        (f.whole && !Number.isInteger(n)) ||
        (f.choices && !f.choices.includes(n))
      )
        return issue(
          `${f.label}: enter ${f.whole ? 'a whole number' : 'a value'} from ${f.min.toLocaleString('id-ID')} to ${f.max.toLocaleString('id-ID')}.`,
        )
    }
    if ((tool === 'subnet' || tool === 'vlan') && !ip) issue('Enter a valid IPv4 address.')
    if (tool === 'raid') {
      const active = inputs.disks - inputs.spare
      const min = inputs.level === 5 ? 3 : inputs.level === 6 || inputs.level === 10 ? 4 : 2
      if (active < min || (inputs.level === 10 && active % 2))
        issue(
          `RAID ${inputs.level} needs at least ${min} active disks${inputs.level === 10 ? ' in pairs' : ''}.`,
        )
    }
    if (tool === 'retention' && !inputs.weekly && !inputs.monthly && !inputs.yearly)
      issue('Include at least one full backup.')
    if (
      tool === 'vlan' &&
      (inputs.first + inputs.vlans > 4095 ||
        2 ** Math.ceil(Math.log2(inputs.hosts + 2)) * inputs.vlans > 2 ** (32 - inputs.prefix))
    )
      issue('These VLANs do not fit the parent network or VLAN ID range.')
    if (tool === 'rack' && inputs.reserved > inputs.units) issue('Reserved units exceed rack capacity.')
  })
export type Calculation = z.output<typeof calculation>
export const labLink = z.object({
  label: z.string().trim().max(200),
  href: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .refine((value) => {
      if (/[\s\\\p{Cc}]/u.test(value) || !/^(?:\/(?!\/)|https:\/\/[^/])/i.test(value)) return false
      try {
        const url = new URL(value, 'https://workspace.invalid')
        return (
          !url.username &&
          !url.password &&
          (!value.startsWith('/') || !/^\/(?:\/|api(?:\/|$))/i.test(url.pathname))
        )
      } catch {
        return false
      }
    }, 'Use a workspace path or HTTPS URL without credentials.'),
})
export type LabLink = z.output<typeof labLink>
const command = z.object({
  tool: z.literal('cookbook'),
  platform: z.string().trim().min(1).max(80),
  impact: z.enum(['Read-only', 'Changes configuration']),
  code: z.string().trim().min(1).max(12000),
  expected: z.string().trim().max(3000),
})
export type Command = z.output<typeof command>
export const labInput = z
  .object({
    title: z.string().trim().min(1).max(150),
    team: z.uuid().nullable(),
    workspace: z.boolean().default(false),
    notes: z.string().trim().max(6000),
    tags: z.array(z.string().trim().min(1).max(50)).max(12),
    links: z
      .array(labLink)
      .max(20)
      .refine(
        (links) => new Set(links.map((l) => l.href)).size === links.length,
        'Remove duplicate links.',
      ),
    content: z.union([command, calculation]),
    archived: z.boolean().default(false),
  })
  .refine((r) => !r.workspace || !r.team, 'Choose either your team or all workspace members.')
export const labEntry = labInput.safeExtend({
  id: z.uuid(),
  owner: z.uuid(),
  version: z.int().positive(),
  updatedAt: z.iso.datetime(),
})
export type LabEntry = z.output<typeof labEntry>
export const labTarget = z.union([z.uuid(), calculatorKey, z.enum(['cookbook', 'calculators', 'ssh'])])
