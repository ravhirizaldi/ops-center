import type { Command } from '@ops/shared'

export const recipes: Record<string, { title: string; command: Command }> = {}
for (const [key, title, platform, code, expected] of [
  [
    'disk',
    'Check filesystem usage',
    'Linux',
    'df -h',
    'Mounted filesystems with used and available space.',
  ],
  [
    'capacity',
    'Review volume capacity',
    'Windows PowerShell',
    'Get-Volume | Select-Object DriveLetter, FileSystemLabel, Size, SizeRemaining',
    'Volume labels and available bytes.',
  ],
  [
    'service',
    'Check a service',
    'Linux',
    'systemctl status {{service}} --no-pager',
    'Current service state and recent status messages.',
  ],
  [
    'pods',
    'Review workload status',
    'Kubernetes',
    'kubectl get pods --namespace {{namespace}}',
    'Ready containers, status, restarts and age for each pod.',
  ],
  [
    'containers',
    'List running containers',
    'Docker',
    'docker ps',
    'Running containers, images, names and uptime.',
  ],
  [
    'datastores',
    'Review datastore capacity',
    'VMware PowerCLI',
    'Get-Datastore | Select-Object Name, CapacityGB, FreeSpaceGB',
    'Capacity and free space in each connected datastore.',
  ],
  [
    'uptime',
    'Check system load',
    'Linux',
    'uptime',
    'Uptime and average load over 1, 5 and 15 minutes.',
  ],
  [
    'jobs',
    'Review backup job status',
    'Veeam PowerShell',
    'Get-VBRJob | Select-Object Name, JobType, IsScheduleEnabled',
    'Job names, types and whether scheduling is enabled.',
  ],
])
  recipes[key] = { title, command: { tool: 'cookbook', platform, code, expected, impact: 'Read-only' } }
