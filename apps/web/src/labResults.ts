import type { Calculation } from '@ops/shared'

const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
export function metric(n: number, unit = '') {
  const value = n !== 0 && Math.abs(n) < 0.001 ? n.toExponential(2).replace('.', ',') : number.format(n)
  return value + (unit ? ' ' + unit : '')
}
function duration(seconds: number) {
  if (seconds < 60) return metric(seconds, 's')
  const mins = Math.ceil(seconds / 60)
  return `${metric(Math.floor(mins / 60))} h ${mins % 60} min`
}
const dotted = (n: number) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.')
export function calculate({ tool, inputs: v, ip }: Calculation) {
  const tb = (n: number) => metric(n, 'TB')
  const mbps = (n: number) => metric(n, 'Mbps')
  const watts = (n: number) => metric(n, 'W')
  const gib = (n: number) => metric(n, 'GiB')
  const extra = 1 + v.headroom / 100,
    available = 1 - v.reserve / 100
  const rows: Record<string, string> = {}
  const result = (
    values: Record<string, string>,
    formula: string,
    bar?: { label: string; percent: number },
  ) => ({ rows: { ...rows, ...values }, formula, bar })
  switch (tool) {
    case 'raid': {
      const n = v.disks - v.spare
      const data =
        v.level === 1 ? 1 : v.level === 10 ? n / 2 : n - (v.level === 6 ? 2 : v.level === 5 ? 1 : 0)
      const efficiency = (data / v.disks) * 100
      const tolerance = v.level === 0 ? 0 : v.level === 1 ? n - 1 : v.level === 6 ? 2 : 1
      return result(
        {
          'Usable capacity': tb(data * v.disk),
          'Raw capacity': tb(v.disks * v.disk),
          'Parity or mirrors': tb((n - data) * v.disk),
          'Hot spares': tb(v.spare * v.disk),
          'Guaranteed disk failures': metric(tolerance),
          'Usable (binary)': metric((data * v.disk * 1e12) / 2 ** 40, 'TiB'),
        },
        `Usable = ${metric(data)} data disks × ${metric(v.disk)} TB, before formatting. Equal disks. ${v.level === 10 ? 'Each mirrored pair can lose one disk.' : v.level === 1 ? 'All active disks mirror one copy.' : 'Hot spares do not add parity.'}`,
        { label: 'Usable share of raw capacity', percent: efficiency },
      )
    }
    case 'backup': {
      const total = (v.size * (v.full + (v.incremental * v.change) / 100)) / v.reduction
      return result(
        {
          'Repository size': tb(total / available),
          'Stored backups': tb(total),
          'Space reserved': tb(total / available - total),
        },
        'Source × (fulls + incrementals × change rate) ÷ reduction ÷ usable fraction. Excludes staging and growth.',
        { label: 'Planned usage', percent: available * 100 },
      )
    }
    case 'retention': {
      const full = v.size * (v.weekly + v.monthly + v.yearly),
        daily = (v.size * v.daily * v.change) / 100
      return result(
        { 'Total retained': tb(full + daily), 'Full backups': tb(full), Incrementals: tb(daily) },
        'One full copy per weekly, monthly and yearly point, plus daily changes. No shared points or deduplication.',
      )
    }
    case 'backup-window': {
      const seconds = (v.size * 1e6) / v.speed
      return result(
        {
          'Full backup': duration(seconds),
          Window: seconds <= v.windowHours * 3600 ? 'Fits' : 'Too short',
          'Minimum throughput': metric((v.size * 1e6) / (v.windowHours * 3600), 'MB/s'),
        },
        'Duration = decimal megabytes ÷ sustained throughput. Assumes no setup time.',
      )
    }
    case 'growth': {
      const total = v.size * (1 + v.growth / 100) ** v.years
      return result(
        { 'Projected capacity': tb(total), 'Additional capacity': tb(total - v.size) },
        'Source × (1 + annual growth rate) raised to the number of years.',
      )
    }
    case 'iops': {
      const raw = v.disks * v.iops
      return result(
        {
          'Logical IOPS': metric(raw / (1 + ((v.penalty - 1) * v.writes) / 100)),
          'Raw IOPS': metric(raw),
        },
        'Raw IOPS ÷ (read fraction + write fraction × penalty). Assumes random I/O without caching.',
      )
    }
    case 'replication': {
      const daily = (v.size * v.change) / 100
      return result(
        {
          'Required link': mbps((daily * 8e6) / ((v.windowHours * 3600 * v.efficiency) / 100)),
          'Daily changes': tb(daily),
        },
        'Changed data in megabits ÷ window in seconds ÷ link efficiency. Excludes the initial seed.',
      )
    }
    case 'deduplication':
      return result(
        { 'Stored data': tb(v.size / v.reduction), 'Saved space': tb(v.size - v.size / v.reduction) },
        'Stored data = original size ÷ reduction ratio.',
        { label: 'Space saved', percent: 100 - 100 / v.reduction },
      )
    case 'bandwidth': {
      const users = Math.ceil((v.users * v.active) / 100)
      return result(
        {
          'Required link': mbps(users * v.speed * extra),
          'Concurrent users': metric(users),
          Baseline: mbps(users * v.speed),
        },
        'Round concurrent users up, multiply by Mbps per user, then add the requested headroom.',
      )
    }
    case 'subnet':
    case 'vlan': {
      const address = ip!.split('.').reduce((a, b) => a * 256 + Number(b), 0)
      const size = 2 ** (32 - v.prefix),
        network = Math.floor(address / size) * size
      if (tool === 'vlan') {
        const bits = Math.ceil(Math.log2(v.hosts + 2)),
          block = 2 ** bits
        const subnet = (i: number) => `${dotted(network + i * block)}/${32 - bits}`
        rows['Subnet per VLAN'] = `/${32 - bits} · ${metric(block - 2)} usable`
        rows['First VLAN'] = `${v.first} · ${subnet(0)}`
        rows['Last VLAN'] = `${v.first + v.vlans - 1} · ${subnet(v.vlans - 1)}`
        return result(
          { 'Unallocated addresses': metric(size - block * v.vlans) },
          'Allocate consecutive, equal power-of-two blocks from the parent network, reserving network and broadcast addresses per block.',
        )
      }
      const broadcast = network + size - 1,
        skip = size > 2 ? 1 : 0
      return result(
        {
          Network: `${dotted(network)}/${v.prefix}`,
          'Subnet mask': dotted(2 ** 32 - size),
          'First usable': dotted(network + skip),
          'Last usable': dotted(broadcast - skip),
          Broadcast: skip ? dotted(broadcast) : 'None',
          'Usable addresses': metric(size - skip * 2),
        },
        'Block size = 2^(32 − prefix). /31 uses both point-to-point addresses; /32 identifies one host.',
      )
    }
    case 'transfer': {
      const effective = (v.rate * v.efficiency) / 100
      return result(
        {
          'Transfer time': duration((v.gb * 8000) / effective),
          'Effective speed': metric(effective / 8, 'MB/s'),
        },
        'File size in decimal megabits ÷ (link rate × efficiency).',
      )
    }
    case 'cctv': {
      const rate = v.cameras * v.bitrate
      return result(
        { 'Video storage': tb((rate * v.hours * 3600 * v.days) / 8e6), 'Peak bandwidth': mbps(rate) },
        'Cameras × constant bitrate × recorded seconds ÷ 8. Excludes audio, metadata and redundancy.',
      )
    }
    case 'poe': {
      const total = v.ports * v.watts * extra
      return result(
        {
          'Required budget': watts(total),
          'Power remaining': watts(v.budget - total),
          'Devices within budget': metric(Math.floor(v.budget / (v.watts * extra))),
        },
        'Devices × peak draw × (1 + headroom). Check per-port ratings separately.',
      )
    }
    case 'fiber': {
      const loss = v.km * v.loss + v.connectors * v.connectorLoss + v.splices * v.spliceLoss
      return result(
        {
          'Power margin': metric(v.tx - loss - v.rx, 'dB'),
          'Path loss': metric(loss, 'dB'),
          'Received power': metric(v.tx - loss, 'dBm'),
        },
        'Margin = transmit power − fiber, connector and splice losses − receiver sensitivity. Negative margin indicates a shortfall.',
      )
    }
    case 'virtualization':
    case 'ha':
    case 'consolidation': {
      const n = v.vms ?? v.servers ?? 1
      const cpu = Math.floor(v.cores * v.ratio * available),
        ram = v.ram * available
      if (cpu < 1 || (tool !== 'ha' && (cpu < v.cpu || ram < v.memory)))
        return result(
          { 'Host size': 'Too small' },
          'Increase host resources or reduce reserve. Each host must fit at least one workload.',
        )
      const active =
        tool === 'ha'
          ? Math.ceil(Math.max(v.cpu / cpu, v.memory / ram))
          : Math.ceil(n / Math.floor(Math.min(cpu / v.cpu, ram / v.memory)))
      rows['Hosts including failover'] = metric(active + v.spares)
      rows['Active hosts'] = metric(active)
      rows['Guest vCPUs'] = metric(n * v.cpu)
      rows['Guest RAM'] = gib(n * v.memory)
      if (tool === 'virtualization') rows['Guest storage'] = gib(n * v.disk)
      if (tool === 'consolidation') rows['Servers saved'] = metric(n - active - v.spares)
      return result(
        {},
        'Use the tighter CPU or RAM limit after reserve, then add failover hosts. HA uses aggregate demand; VM estimates pack whole guests. Shared storage assumed.',
      )
    }
    case 'hci': {
      const nodes =
        Math.max(v.copies, Math.ceil((v.size * v.copies) / (v.capacity * available))) + v.spares
      return result(
        {
          'Storage nodes': metric(nodes),
          'Installed capacity': tb(nodes * v.capacity),
          'Usable during outage': tb(((nodes - v.spares) * v.capacity * available) / v.copies),
        },
        'Size for full copies on distinct surviving nodes after reserve. Storage only; excludes metadata and vendor minimums.',
      )
    }
    case 'overcommit':
      return result(
        {
          'vCPU to core ratio': `${metric(v.cpu / (v.hosts * v.cores))}:1`,
          'Physical cores': metric(v.hosts * v.cores),
        },
        'Allocated vCPUs ÷ total physical cores. Excludes SMT threads.',
      )
    case 'memory':
      return result(
        {
          'RAM required': gib((v.vms * v.memory + v.overhead) / available),
          'Guest RAM': gib(v.vms * v.memory),
        },
        '(Guest RAM + host overhead) ÷ usable fraction. No memory overcommit.',
      )
    case 'ups':
      return result(
        { 'Apparent power': metric((v.load * extra) / v.pf, 'VA'), 'Real power': watts(v.load * extra) },
        'Load × (1 + headroom) ÷ power factor. The UPS must meet both ratings.',
      )
    case 'runtime': {
      const energy = (v.volts * v.ah * v.usable * v.efficiency) / 10000
      return result(
        {
          'Estimated runtime': duration((energy / v.load) * 3600),
          'Delivered energy': metric(energy, 'Wh'),
        },
        'Voltage × Ah × usable fraction × efficiency ÷ load. Idealized estimate; use manufacturer curves for final sizing.',
      )
    }
    case 'electricity': {
      const energy = (v.load / 1000) * v.hours * v.days
      return result(
        { 'Monthly cost': `IDR ${metric(energy * v.price)}`, Consumption: metric(energy, 'kWh') },
        'Kilowatts × hours per day × days × unit tariff. Excludes fees and taxes.',
      )
    }
    case 'cooling':
      return result(
        {
          'Required cooling': metric(v.load * extra * 3.412142, 'BTU/h'),
          'Thermal load': metric((v.load * extra) / 1000, 'kW'),
        },
        'IT watts × 3,412142 × (1 + headroom). Add other room heat sources separately.',
      )
    case 'rack': {
      const n = Math.min(
        Math.floor((v.units - v.reserved) / v.height),
        Math.floor(v.budget / v.watts),
        Math.floor(v.limit / v.weight),
      )
      return result(
        {
          'Devices per rack': metric(n),
          'Space used': metric(n * v.height, 'U'),
          'Power used': watts(n * v.watts),
          Weight: metric(n * v.weight, 'kg'),
        },
        'Minimum of available rack units, power and weight divided by each device requirement, rounded down.',
      )
    }
  }
}
