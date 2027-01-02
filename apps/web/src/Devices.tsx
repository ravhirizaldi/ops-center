import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { App, Button, Dropdown, Drawer, Empty, Input, Segmented, Tag } from 'antd'
import {
  BatteryCharging,
  History,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Ellipsis,
  LogOut,
  ShieldBan,
  Clock3,
  BellRing,
} from 'lucide-react'
import { MemberAvatar } from './Collection'
import {
  demoHostname,
  phoneReadiness as readiness,
  type PhoneDirectory,
  type PhoneRecord,
} from '@ops/shared'
import { api, dayjs, useOps } from './store'
import { drawerSize, Loading, Retry, useFeedback } from './Feedback'

function trust(p: PhoneRecord, now: number) {
  return p.state === 'Approved' ? (p.until! > now ? 'Exception' : 'Expired') : p.state
}
function status(text: string) {
  return (
    <Tag
      color={
        ['Trusted', 'Ready'].includes(text)
          ? 'green'
          : ['Unreachable', 'Revoked', 'Rejected'].includes(text)
            ? 'red'
            : ['Pending', 'At risk', 'Exception', 'Expired'].includes(text)
              ? 'orange'
              : undefined
      }
    >
      {text}
    </Tag>
  )
}

function Facts({ values }: { values: Record<string, string | boolean | null | undefined> }) {
  return (
    <dl className="deviceFacts">
      {Object.entries(values).map(([label, value]) =>
        value !== null && value !== undefined && value !== '' ? (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}
export function Devices() {
  const { me, settings, now, data: workspace } = useOps()
  const { modal } = App.useApp(),
    feedback = useFeedback()
  const [view, setView] = useState('Overview'),
    [query, search] = useState(''),
    [id, open] = useState(''),
    [days, setDays] = useState(1)
  const { data, error, refetch, isFetching } = useQuery<PhoneDirectory>({
    queryKey: ['admin', 'phones'],
    queryFn: () => api('admin/phones'),
    refetchInterval: 60000,
  })
  if (!data) return error ? <Retry error={error} retry={refetch} /> : <Loading />
  const stamp = (time: string | number | null) =>
    time ? dayjs(time).tz(settings.timezone).format('DD MMM YYYY · HH:mm') : '—'
  const time = Date.parse(now)
  const phones = data.phones,
    current = phones.find((p) => p.id === id),
    h = current?.health
  const pending = phones.filter((p) => p.state === 'Pending')
  const history = data.history.filter((e) => e.entity === id)
  const legacy = current?.model.toLowerCase().includes('legacy')
  const active = !!current?.expires && current.expires > time
  const demo = location.hostname === demoHostname
  const rows = (view === 'Requests' ? pending : phones).filter((p) =>
    `${p.name} ${p.model} ${p.build}`.toLowerCase().includes(query.trim().toLowerCase()),
  )
  function confirm(p: PhoneRecord, label: string, danger = false) {
    const drill = label === 'Test pager'
    modal.confirm({
      title: `${label} · ${p.name}?`,
      content: drill
        ? 'This sends a real standby drill to all registered phones for this member.'
        : label === 'Approve'
          ? `Allow pager and ACK only on ${p.model} for ${days} day(s). The member must sign in again.`
          : label === 'Restore'
            ? 'Allow this device to sign in again. Exceptions still require approval.'
            : label === 'Revoke'
              ? 'End this session and block this enrollment until an administrator restores it.'
              : label === 'Sign out'
                ? 'End this session. The member can sign in again.'
                : p.model,
      okText: label,
      okButtonProps: { danger },
      onOk: async () => {
        try {
          if (drill) await api('drills', 'POST', { engineer: p.user })
          else await api(`admin/phones/${p.id}`, 'PUT', { version: p.version, action: label, days })
          feedback.success(drill ? 'Standby drill sent' : 'Device updated')
          if (view === 'Requests') open('')
        } catch (e) {
          feedback.error((e as Error).message)
        }
        await refetch()
      },
    })
  }
  function action(p: PhoneRecord, label: string, danger = false) {
    return (
      <Button
        key={label}
        type={['Approve', 'Recheck', 'Restore'].includes(label) ? 'primary' : 'default'}
        danger={danger}
        icon={label === 'Recheck' ? <ShieldCheck /> : label === 'Test pager' ? <BellRing /> : undefined}
        disabled={demo || (p.user === me.id && ['Approve', 'Restore'].includes(label))}
        onClick={() => confirm(p, label, danger)}
      >
        {label}
      </Button>
    )
  }
  return (
    <section className="phoneFleet">
      <div className="row fleetTools">
        <Segmented
          value={view}
          onChange={setView}
          aria-label="Device view"
          options={[
            { value: 'Overview', label: 'Overview', icon: <Smartphone /> },
            { value: 'Registered', label: `Devices (${phones.length})` },
            { value: 'Requests', label: `Requests (${pending.length})`, icon: <ShieldCheck /> },
            { value: 'History', label: 'Security history', icon: <History /> },
          ]}
        />
        {view !== 'History' && (
          <Input
            allowClear
            aria-label="Filter devices"
            placeholder="Member, model or build"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        )}
        <Button
          icon={<RefreshCw />}
          loading={isFetching}
          aria-label="Refresh devices"
          onClick={() => void refetch()}
        />
      </div>
      {error && <Retry error={error} retry={refetch} />}
      {view === 'Overview' && (
        <div className="fleetTotals">
          {['Ready', 'At risk', 'Unreachable', 'On standby'].map((label) => (
            <div key={label}>
              <strong>
                {
                  rows.filter((p) => (label === 'On standby' ? p.standby : readiness(p, time) === label))
                    .length
                }
              </strong>
              {label}
            </div>
          ))}
        </div>
      )}
      <div className="fleetScroll">
        {view === 'History' ? (
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Device</th>
              </tr>
            </thead>
            <tbody>
              {data.history.map((event, i) => {
                const device = phones.find((p) => p.id === event.entity)
                return (
                  <tr key={i}>
                    <td>{stamp(event.createdAt)}</td>
                    <td>{event.actor}</td>
                    <td>{event.action}</td>
                    <td>
                      <Button type="link" onClick={() => open(event.entity)}>
                        {device?.model} · {device?.name}
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Android device</th>
                <th>Member</th>
                <th>Trust</th>
                <th>Pager</th>
                <th>Battery</th>
                <th>Last seen</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => {
                    open(p.id)
                    setDays(1)
                  }}
                >
                  <td>
                    <button type="button">{p.model}</button>
                    <small>
                      {p.platform && `Android ${p.platform} · `}
                      {p.build}
                    </small>
                  </td>
                  <td>
                    {p.name}
                    {!!p.standby && <small>On standby</small>}
                  </td>
                  <td>{status(trust(p, time))}</td>
                  <td>{status(readiness(p, time))}</td>
                  <td>
                    {p.health && p.health.level >= 0 ? `${p.health.level}%` : '—'}{' '}
                    {p.health?.charging && <BatteryCharging aria-label="Charging" />}
                  </td>
                  <td>{stamp(p.lastSeen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!(view === 'History' ? data.history : rows).length && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={view === 'Requests' ? 'No pending requests' : 'No device records'}
          />
        )}
      </div>
      <Drawer
        title={legacy ? 'Android device' : current?.model}
        size={`min(100vw, ${drawerSize.preview}px)`}
        open={!!current}
        onClose={() => open('')}
        footer={
          current && (
            <div className="fleetActions">
              {current.state === 'Pending' && (
                <>
                  {action(current, 'Approve')}
                  {action(current, 'Reject', true)}
                </>
              )}
              {active && (
                <>
                  {!current.command && !legacy && action(current, 'Recheck')}
                  {action(current, 'Test pager')}
                </>
              )}
              {current.state === 'Revoked' ? (
                action(current, 'Restore')
              ) : (
                <Dropdown
                  trigger={['click']}
                  placement="topRight"
                  menu={{
                    onClick: ({ key }) => confirm(current, key, key !== 'Check update'),
                    items: [
                      ...(active && !current.command && !legacy
                        ? [
                            {
                              key: 'Check update',
                              label: 'Check for update',
                              icon: <RefreshCw size={16} />,
                            },
                          ]
                        : []),
                      ...(active
                        ? [{ key: 'Sign out', label: 'Sign out', icon: <LogOut size={16} /> }]
                        : []),
                      {
                        key: 'Revoke',
                        label: 'Revoke access',
                        danger: true,
                        icon: <ShieldBan size={16} />,
                      },
                    ],
                  }}
                >
                  <Button disabled={demo} aria-label="More device actions" icon={<Ellipsis />} />
                </Dropdown>
              )}
            </div>
          )
        }
      >
        {current && (
          <div className="deviceProfile">
            <header>
              <MemberAvatar
                size={44}
                user={
                  workspace.users.find((u) => u.id === current.user) ?? {
                    id: current.user,
                    name: current.name,
                  }
                }
              />
              <div>
                <h2>{current.name}</h2>
                {status(trust(current, time))} {status(readiness(current, time))}
              </div>
            </header>
            {current.issues && <p>{current.issues}</p>}
            {current.reason && <p style={{ overflowWrap: 'anywhere' }}>Request: {current.reason}</p>}
            {current.state === 'Pending' && (
              <>
                <p>
                  {current.user === me.id
                    ? 'Another administrator must review this request.'
                    : 'Temporary access to pager and ACK only'}
                </p>
                <Segmented
                  aria-label="Approval duration"
                  value={days}
                  onChange={setDays}
                  options={[
                    { value: 1, label: '24 hours' },
                    { value: 7, label: '7 days' },
                    { value: 30, label: '30 days' },
                  ]}
                />
              </>
            )}
            <h3>
              <Clock3 />
              Session
            </h3>
            <Facts
              values={{
                'Last seen': current.lastSeen ? stamp(current.lastSeen) : 'No signal yet',
                'Session ends': current.expires ? stamp(current.expires) : 'Signed out',
                Registered: stamp(current.createdAt),
                'Exception ends': current.until ? stamp(current.until) : null,
                Queued: current.command,
              }}
            />
            <h3>
              <Smartphone />
              Device
            </h3>
            <Facts
              values={{
                Enrollment: legacy ? 'Legacy Android' : null,
                Identity: 'Hardware verified at sign-in',
                Android: current.platform,
                'Security patch': current.patch?.replace(/^(\d{4})(\d{2})$/, '$2/$1'),
                'App build': current.build,
              }}
            />
            {h ? (
              <>
                <h3>
                  <BellRing />
                  Pager health
                </h3>
                <Facts
                  values={{
                    Battery: `${h.level >= 0 ? h.level + '%' : 'Unknown'}${h.charging ? ' · Charging' : ''}`,
                    'Live connection':
                      current.state === 'Approved'
                        ? 'Pager only'
                        : h.socket
                          ? 'Connected'
                          : 'Disconnected',
                    'Push registered': h.registered,
                    Notifications: h.notifications,
                    'Full screen': h.fullScreen,
                    'Alarm channels': h.channels,
                    'Alarm volume': `${h.volume} / ${h.maxVolume}`,
                    'Do not disturb': h.dndOff ? 'Off' : 'On',
                    'Battery unrestricted': h.battery,
                  }}
                />
              </>
            ) : (
              <p className="deviceHint">
                {legacy
                  ? 'Update Orbitail to 1.2.0 or later to see the phone model, battery and pager settings.'
                  : 'No pager health report yet.'}
              </p>
            )}
            <h3>
              <History />
              Security history
            </h3>
            {history.length ? (
              history.map((e, i) => (
                <div className="deviceEvent" key={i}>
                  <div>
                    <strong>{e.action}</strong>
                    <br />
                    {e.actor}
                  </div>
                  <time>{stamp(e.createdAt)}</time>
                </div>
              ))
            ) : (
              <p className="muted">No recent security events.</p>
            )}
          </div>
        )}
      </Drawer>
    </section>
  )
}
