import { countText } from './Count'
import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Button, Segmented, Tooltip } from 'antd'
import {
  Activity,
  ArrowUpRight,
  Bell,
  CalendarClock,
  Cloud,
  Database,
  HardDrive,
  History,
  KeyRound,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  Smartphone,
  Upload,
  Users,
} from 'lucide-react'
import { phoneSessionDays, systemSummary, type SystemSummary } from '@ops/shared'
import { Feed } from './Feed'
import { Devices } from './Devices'
import { Loading, Retry } from './Feedback'
import { directoryPath, directoryTabs, usePageURL } from './navigation'
import { api, dayjs, refresh, useOps } from './store'
import './workOrbit.css'
import './admin.css'

const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 })
function size(bytes: number) {
  const unit = Math.min(3, Math.floor(Math.log2(Math.max(1, bytes)) / 10))
  return `${number.format(bytes / 1024 ** unit)} ${['B', 'KB', 'MB', 'GB'][unit]}`
}

function ActivityChart({ days }: Pick<SystemSummary, 'days'>) {
  const [range, setRange] = useState(14)
  const series = days.slice(-range)
  const peak = Math.max(...series.map((d) => d.events))
  const step = Math.max(1, Math.ceil(peak / 4))
  const total = series.reduce((sum, d) => sum + d.events, 0)
  const signedIn = series.reduce((sum, d) => sum + d.signedIn, 0)
  const failed = series.reduce((sum, d) => sum + d.failed, 0)
  return (
    <section className="surface activityChart">
      <div className="row systemPanelHeader">
        <h2>
          <Activity /> Audit activity
        </h2>
        <Segmented
          size="small"
          aria-label="Audit period"
          value={range}
          onChange={setRange}
          options={[7, 14, 30].map((value) => ({ value, label: `${value}d`, icon: <CalendarClock /> }))}
        />
      </div>
      <div className="chartKey">
        <div>
          <b>{countText(total)}</b>
          <span>Total events</span>
        </div>
        <div>
          <b>{countText(total - signedIn - failed)}</b>
          <span>
            <i className="plotBlue" /> Other events
          </span>
        </div>
        <div>
          <b>{countText(signedIn)}</b>
          <span>
            <i className="plotTeal" /> Sign-ins
          </span>
        </div>
        <div>
          <b>{countText(failed)}</b>
          <span>
            <i className="plotRed" /> Failed sign-ins
          </span>
        </div>
      </div>
      <div className="auditPlot">
        <div className="plotTicks" aria-hidden="true">
          {[4, 3, 2, 1, 0].map((n) => (
            <span key={n}>{countText(n * step)}</span>
          ))}
        </div>
        <div className="plotDays">
          {series.map(({ date, events, signedIn, failed }, i) => {
            const day = dayjs(date).locale('id')
            const label = `${day.format('D MMM YYYY')} · ${events} events · ${signedIn} sign-ins · ${failed} failed`
            const tick =
              range === 7 || i === range - 1 || (i < range - 2 && i % (range === 14 ? 3 : 5) === 0)
            return (
              <Tooltip key={date} title={label} trigger={['hover', 'focus']}>
                <Link to={`?tab=audit&date=${date}`} aria-label={`Open audit log: ${label}`}>
                  <div className="plotBar" style={{ height: `${(events / (step * 4)) * 100}%` }}>
                    <i className="plotRed" style={{ flexGrow: failed }} />
                    <i className="plotTeal" style={{ flexGrow: signedIn }} />
                    <i className="plotBlue" style={{ flexGrow: events - signedIn - failed }} />
                  </div>
                  {tick && <span>{day.format(range === 7 ? 'ddd' : 'D MMM')}</span>}
                </Link>
              </Tooltip>
            )
          })}
        </div>
      </div>
      {!total && <small>No audit events in this period.</small>}
    </section>
  )
}

function Accounts({ sessions }: Pick<SystemSummary, 'sessions'>) {
  const { users } = useOps().data
  const active = users.filter((u) => u.active)
  const admins = active.filter((u) => u.role === 'Administrator').length
  const share = (n: number) => `${(100 * n) / Math.max(users.length, 1)}%`
  return (
    <section className="surface accountChart">
      <div className="row systemPanelHeader">
        <h2>
          <Users /> Account access
        </h2>
        <Link to={directoryPath()}>
          Directory <ArrowUpRight />
        </Link>
      </div>
      <div className="accountSplit">
        <div
          className="accountRing"
          style={{
            background: `conic-gradient(var(--plot-blue) ${share(active.length - admins)}, var(--plot-teal) 0 ${share(active.length)}, var(--line) 0)`,
          }}
        >
          <strong>{countText(active.length)}</strong>
          <small>Active</small>
        </div>
        <div className="accountKey">
          <div>
            <i className="plotBlue" />
            Members <b>{countText(active.length - admins)}</b>
          </div>
          <div>
            <i className="plotTeal" />
            Admins <b>{countText(admins)}</b>
          </div>
          <div>
            <i />
            Inactive <b>{countText(users.length - active.length)}</b>
          </div>
        </div>
      </div>
      <div className="sessionTotals">
        <div>
          <b>{countText(sessions.total)}</b> Valid sessions
        </div>
        <div>
          <b>{countText(sessions.accounts)}</b> Users signed in
        </div>
      </div>
    </section>
  )
}

const fileTypes = [
  ['projects', 'Project documents', 'plotBlue'],
  ['daily', 'Daily evidence', 'plotTeal'],
  ['tasks', 'Task files', 'plotGold'],
  ['schedules', 'Event files', 'plotRed'],
  ['images', 'Profiles & branding', 'plotSlate'],
] as const

function Storage({ files }: Pick<SystemSummary, 'files'>) {
  const total = files.reduce((sum, f) => sum + f.bytes, 0)
  const categories = fileTypes.map(([key, label, color]) => ({
    label,
    color,
    bytes: files.find((f) => f.category === key)?.bytes ?? 0,
  }))
  return (
    <section className="surface fileChart">
      <h2>
        <HardDrive /> File storage
      </h2>
      <div className="storageTotal">
        <strong>{size(total)}</strong> across {countText(files.reduce((sum, f) => sum + f.count, 0))}{' '}
        files
      </div>
      <div className="storageTrack" aria-hidden="true">
        {categories.map(({ label, bytes, color }) => (
          <i key={label} className={color} style={{ flexGrow: bytes }} />
        ))}
      </div>
      {categories.map(({ label, bytes, color }) => (
        <div className="fileKey" key={label}>
          <i className={color} />
          {label}
          <b>{size(bytes)}</b>
        </div>
      ))}
    </section>
  )
}

function Records() {
  const { data } = useOps()
  const groups = [
    ['projects', 'Projects'],
    ['tasks', 'Tasks'],
    ['schedules', 'Events'],
    ['teams', 'Teams'],
    ['clients', 'Clients'],
    ['upstreams', 'Upstreams'],
  ] as const
  const rows = groups.map(([kind, label]) => ({
    kind,
    label,
    count: data[kind].filter((r) => !r.archived).length,
  }))
  const max = Math.max(1, ...rows.map((r) => r.count))
  return (
    <section className="surface recordChart">
      <h2>
        <Database /> Workspace records
      </h2>
      {rows.map(({ kind, label, count }) => (
        <Link
          key={kind}
          to={
            kind === 'schedules'
              ? '/schedules?view=Table'
              : directoryTabs.some((tab) => tab === kind)
                ? directoryPath(kind)
                : '/' + kind
          }
        >
          {label}
          <span aria-hidden>
            <i style={{ width: `${(100 * count) / max}%` }} />
          </span>
          <b>{countText(count)}</b>
        </Link>
      ))}
    </section>
  )
}

function Policies() {
  const { settings: s } = useOps()
  return (
    <section className="surface systemPolicy">
      <h2>
        <Settings /> Workspace settings
      </h2>
      <div>
        <CalendarClock />
        Work hours{' '}
        <b>
          {s.hours.start}–{s.hours.end}
        </b>
      </div>
      <div className="policyWeek">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => {
          const working = s.workingDays.includes((i + 1) % 7)
          return (
            <span
              key={day}
              className={working ? 'working' : ''}
              title={working ? 'Working day' : 'Day off'}
            >
              {day}
            </span>
          )
        })}
      </div>
      <div>
        <KeyRound />
        Web / Android sessions{' '}
        <b>
          {s.sessionHours} h / {phoneSessionDays} days
        </b>
      </div>
      <div>
        <Upload />
        Uploads <b>{s.enableUploads ? `${s.fileLimitMB} MB / file` : 'Off'}</b>
      </div>
      <div>
        <Bell />
        Notifications <b>{s.notifications ? 'On' : 'Off'}</b>
      </div>
      <small>Session changes apply at the next sign-in.</small>
    </section>
  )
}

function System() {
  const { settings, me, fmt, phone } = useOps()
  const { data, error, isFetching, dataUpdatedAt, refetch } = useQuery({
    queryKey: ['system', me.id, settings.timezone],
    queryFn: async () => systemSummary.parse(await api('system')),
  })
  return (
    <div className="systemGrid">
      <div className="surface systemIdentity">
        <img src={settings.logo ? `/api/files/${settings.logo}?thumbnail=1` : '/mark.svg'} alt="" />
        <div className="grow">
          <h2>{settings.appName}</h2>
          <small className="systemWorkspaceMeta">
            {settings.company && <span>{settings.company}</span>}
            <span>{location.origin}</span>
          </small>
        </div>
        <div className="systemRuntime">
          <span>
            <Cloud /> Cloudflare Workers
          </span>
          <span>
            <Database /> D1 database
          </span>
          <span>
            <HardDrive /> R2 storage
          </span>
        </div>
        <div className="systemRefresh">
          <div>
            <span>
              <CalendarClock /> {settings.timezone}
            </span>
            <small>
              {error
                ? 'Refresh failed'
                : dataUpdatedAt
                  ? `Updated ${fmt(new Date(dataUpdatedAt).toISOString(), 'time')}`
                  : 'Loading metrics…'}
            </small>
          </div>
          <Button
            aria-label="Refresh system metrics"
            icon={<RefreshCw />}
            loading={isFetching}
            onClick={() => void refresh()}
          />
        </div>
      </div>
      {error && <Retry error={error} retry={refetch} />}
      {data ? (
        <>
          {!phone && <ActivityChart days={data.days} />}
          <Accounts sessions={data.sessions} />
          <Storage files={data.files} />
        </>
      ) : (
        !error && <Loading compact />
      )}
      <Records />
      <Policies />
    </div>
  )
}

export default function Admin() {
  const url = usePageURL()
  const { phone } = useOps()
  const { pathname } = useLocation()
  if (pathname === '/activity') {
    const params = new URLSearchParams(url.params)
    params.set('tab', 'changes')
    return <Navigate replace to={{ pathname: '/administration', search: params.toString() }} />
  }
  const tab = url.params.get('tab')
  if (tab === 'users' || tab === 'teams')
    return <Navigate replace to={{ pathname: '/directory', search: url.params.toString() }} />
  const { activeKey, onChange } = url.tab(
    phone ? ['info', 'devices'] : ['info', 'devices', 'audit', 'changes'],
  )
  return (
    <div className={`page adminPage${phone ? '' : ' adminDesk'}`}>
      <header className={`workOrbit adminBanner${phone ? '' : ' deskBanner'}`}>
        <div className="orbitTitle">
          <img src="/orbi-archive.svg" alt="" />
          <h1>Administration</h1>
        </div>
        {phone ? (
          <Button
            aria-label={activeKey === 'devices' ? 'System' : 'Devices'}
            icon={activeKey === 'devices' ? <ShieldCheck /> : <Smartphone />}
            onClick={() => onChange(activeKey === 'devices' ? 'info' : 'devices')}
          />
        ) : (
          <Segmented
            aria-label="Administration section"
            value={activeKey}
            onChange={onChange}
            options={[
              { value: 'info', label: 'System', icon: <ShieldCheck /> },
              { value: 'devices', label: 'Devices', icon: <Smartphone /> },
              { value: 'audit', label: 'Audit log', icon: <ScrollText /> },
              { value: 'changes', label: 'Change log', icon: <History /> },
            ]}
          />
        )}
        <Link className="adminSettingsLink" to="/settings" aria-label="Settings">
          <Settings aria-hidden /> <span>Settings</span>
        </Link>
      </header>
      <div
        className="adminContent"
        data-tab={activeKey}
        role={activeKey === 'info' ? 'region' : undefined}
        aria-label={activeKey === 'info' ? 'System overview' : undefined}
        tabIndex={!phone && activeKey === 'info' ? 0 : undefined}
      >
        {activeKey === 'devices' ? (
          <Devices />
        ) : activeKey === 'info' ? (
          <System />
        ) : (
          <Feed key={activeKey} table audit={activeKey === 'audit'} />
        )}
      </div>
    </div>
  )
}
