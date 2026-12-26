import { randomBytes, pbkdf2Sync, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, existsSync, rmSync, mkdirSync } from 'node:fs'
import { defaults, username } from '../packages/shared/src/index.ts'
const dir = 'apps/api/.wrangler'
mkdirSync(dir, { recursive: true })
const local = `${dir}/demo.json`
const bootstrap = process.argv[2] === 'bootstrap'
const remote = bootstrap && process.argv.includes('--remote')
const login = bootstrap ? username.parse(process.argv[3]) : 'maya'
const secret =
  !bootstrap && existsSync(local)
    ? JSON.parse(readFileSync(local, 'utf8')).password
    : randomBytes(18).toString('base64url')
const hash = () => {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${pbkdf2Sync(secret, salt, 600000, 32, 'sha256').toString('hex')}`
}
const path = `${dir}/${randomUUID()}.sql`
const sql = []
const quote = (v) => (typeof v === 'number' ? v : `'${String(v).replaceAll("'", "''")}'`)
function insert(table, values) {
  sql.push(
    `INSERT OR IGNORE INTO ${table} (${Object.keys(values)}) VALUES (${Object.values(values).map(quote)});`,
  )
}
const uid = (n) => `acde0000-0000-4000-a000-${String(n).padStart(12, '0')}`
const now = Date.now(),
  time = (h) => new Date(now + h * 3600000).toISOString(),
  date = (d) => time(d * 24 + 7).slice(0, 10)
if (bootstrap) {
  sql.push(
    `INSERT INTO users (id,username,password,name,role) VALUES(CASE WHEN NOT EXISTS(SELECT 1 FROM users) THEN '${randomUUID()}' END,${quote(login)},'${hash()}',${quote(login)},'Administrator');`,
  )
} else {
  for (const [key, v] of Object.entries(defaults))
    insert('app_settings', {
      key,
      value: JSON.stringify(v),
      data_type: Array.isArray(v) ? 'array' : typeof v,
      category: 'Operations',
      description: key,
    })
  for (const [i, name] of ['Service Delivery', 'Engineering', 'Field Operations'].entries())
    insert('teams', { id: uid(20 + i), name })
  for (const [i, name] of [
    'Maya Pratama',
    'Arif Wijaya',
    'Nadia Putri',
    'Reza Santoso',
    'Dina Kusuma',
    'Bima Setiawan',
  ].entries()) {
    const username = name.split(' ')[0].toLowerCase()
    insert('users', {
      id: uid(i),
      name,
      username,
      password: hash(),
      role: i ? 'Member' : 'Administrator',
      team: uid(20 + (i % 3)),
      position: ['Operations lead', 'Systems engineer', 'Field engineer'][i % 3],
      contact: `${username}@example.test`,
    })
    insert('availability', {
      id: uid(30 + i),
      member: uid(i),
      status: ['Office', 'Remote', 'Onsite', 'Office', 'Remote', 'Onsite'][i],
      location: ['Jakarta HQ', 'Home', 'West warehouse'][i % 3],
      start: time(-3),
      end: time(5),
    })
  }
  const clients = ['Citra Retail', 'Nusa Logistics', 'Internal']
  for (const [i, name] of clients.entries()) insert('clients', { id: uid(200 + i), name })
  insert('upstreams', { id: uid(210), name: 'Prima Integrasi' })
  for (const [i, name] of [
    'Branch network rollout',
    'Warehouse migration',
    'Service desk upgrade',
    'Backup site handover',
  ].entries()) {
    const project = uid(40 + i)
    insert('projects', {
      id: project,
      name,
      code: `OPS-10${i + 1}`,
      client: clients[i === 3 ? 1 : i],
      clientId: uid(200 + (i === 3 ? 1 : i)),
      salesChannel: i === 1 ? 'Upstream subcontract' : 'Internal sales',
      ...(i === 1 ? { upstreamId: uid(210) } : {}),
      status: ['Active', 'At Risk', 'Active', 'Completed'][i],
      owner: uid(i),
      priority: i === 1 ? 'High' : 'Medium',
      start: date(-16),
      end: date(i === 3 ? -1 : 9 + i * 4),
    })
    for (const j of [0, 1, 2, 3]) insert('project_members', { project, user: uid(j) })
    insert('milestones', {
      id: uid(50 + i),
      title: ['Pilot sign-off', 'Cutover', 'Agent onboarding', 'Acceptance'][i],
      project,
      end: date(i + 2),
      status: i === 3 ? 'Achieved' : 'Upcoming',
    })
  }
  for (const [i, title] of [
    'Confirm branch access window',
    'Review migration runbook',
    'Publish support rota',
    'Validate firewall rules',
    'Send handover notes',
    'Update escalation matrix',
    'Check replacement switches',
    'Run pilot verification',
    'Provision staging tenant',
    'Verify rack inventory',
    'Schedule failover test',
    'Approve fiber survey',
    'Test incident routing',
    'Reconcile asset register',
    'Close support tickets',
  ].entries()) {
    insert('tasks', {
      id: uid(100 + i),
      title,
      project: uid(40 + (i === 4 ? 3 : i % 3)),
      assignee: uid(i < 6 ? 0 : i % 6),
      creator: uid(0),
      status: ['In Progress', 'In Review', 'To Do', 'Blocked', 'Done', 'Backlog', 'Done'][i % 7],
      priority: ['High', 'Medium', 'Low', 'Critical'][i % 4],
      start: date(-6),
      end: date([-1, 0, 0, 2, -2, 5, 3][i % 7]),
    })
  }
  for (const [i, title] of [
    'Operations sync',
    'Migration readiness review',
    'Branch access check',
    'Service desk training',
  ].entries()) {
    const schedule = uid(150 + i)
    insert('schedules', {
      id: schedule,
      title,
      type: 'Meeting',
      location: i % 2 ? 'Video call' : 'Meeting room 3',
      organizer: uid(i),
      status: 'Confirmed',
      start: time(i * 2 - 3),
      end: time(i * 2 - 2),
    })
    insert('schedule_participants', { schedule, user: uid(0) })
  }
  for (let i = 0; i < 6; i++)
    insert('standby_assignments', {
      id: uid(180 + i),
      member: uid(i),
      backup: uid((i + 2) % 6),
      creator: uid(0),
      start: time(i * 12 - 15),
      end: time(i * 12 - 3),
      category: 'Infrastructure',
      area: 'Jakarta',
    })
  insert('notifications', {
    id: uid(200),
    user: uid(0),
    kind: 'tasks',
    entity: uid(101),
    text: 'New assignment: Review migration runbook',
  })
  insert('activity_logs', {
    id: uid(201),
    actor: uid(0),
    action: 'Created',
    kind: 'projects',
    entity: uid(40),
  })
}
try {
  writeFileSync(path, sql.join('\n'), { mode: 0o600 })
  execFileSync(
    'pnpm',
    [
      '--filter',
      'api',
      'exec',
      'wrangler',
      'd1',
      'execute',
      'DB',
      ...(remote ? ['--remote', '--env', 'production'] : ['--local']),
      '--file',
      path.replace('apps/api/', ''),
      '--yes',
    ],
    { stdio: 'inherit' },
  )
  if (bootstrap) console.log(`Save this one-time display securely: ${login} / ${secret}`)
  else {
    writeFileSync(local, JSON.stringify({ username: login, password: secret }), { mode: 0o600 })
    console.log(`Local login saved to ${local}`)
  }
} finally {
  rmSync(path, { force: true })
}
