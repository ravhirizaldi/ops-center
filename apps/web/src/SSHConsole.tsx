import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { z } from 'zod'
import { Link, useLocation, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Button, Drawer, Dropdown, Form, Input, Segmented, Tag } from 'antd'
import {
  ArrowLeft,
  ChevronRight,
  Folder,
  FolderKanban,
  GitBranch,
  KeyRound,
  Keyboard,
  LockKeyhole,
  Maximize,
  Minimize,
  PanelsTopLeft,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  ServerOff,
  ShieldQuestionMark,
  ShieldCheck,
  ScrollText,
  Settings2,
  Terminal,
  Users,
  X,
} from 'lucide-react'
import { sshAppearance, sshDefaults, type SSHDirectory, type SSHHost } from '@ops/shared'
import { Select } from './Pickers'
import { Preferences } from './SSHSettings'
import { api, useOps } from './store'
import { drawerSize, EmptyWork, Loading, useFeedback } from './Feedback'
import { SSHHostEditor, SSHVault, projectOptions, revision } from './SSHEditor'
import type { Challenge, Session, Phase } from './sshTransport'
import './workOrbit.css'
import './labs.css'
import './portfolio.css'
import './ssh.css'

const SSHSession = lazy(() => import('./SSHSession'))
const SSHLogs = lazy(() => import('./SSHLogs'))
const savedTabs = z.object({
  active: z.string(),
  tabs: z
    .array(
      z.object({
        host: z.string(),
        nonce: z.uuid(),
        started: z.number(),
        recording: z.boolean().optional(),
      }),
    )
    .max(9),
})
function stored(storage: Storage, key: string) {
  try {
    return JSON.parse(storage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
const shortcuts = [
  ['Alt H', 'Switch between hosts and terminal'],
  ['Alt 1–9', 'Switch session'],
  ['Alt D', 'Duplicate session'],
  ['Alt R', 'Reconnect'],
  ['Alt W', 'Close session'],
  ['Alt Enter', 'Toggle fullscreen'],
  ['Ctrl Shift F', 'Find in terminal'],
  ['Ctrl Shift C / V', 'Copy selection / paste'],
  ['Ctrl Shift + / −', 'Adjust font size'],
  ['Ctrl Shift 0', 'Reset font size'],
]
type Grant = { until: number; grant: string }
export default function SSHConsole({
  visible = true,
  onSessions,
}: {
  visible?: boolean
  onSessions?: (open: boolean) => void
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const { me, name, data } = useOps()
  const key = 'ssh:' + me.id
  const [panel, setPanel] = useState<'settings' | 'logs'>()
  const [project, setProject] = useState<string>()
  const [phases, setPhases] = useState<Record<string, Phase>>({})
  const restored = useRef(false)
  const [review, setReview] = useState<{ hop: SSHHost; challenge: Challenge; session: Session }>()
  const feedback = useFeedback()
  const area = useRef<HTMLDivElement>(null)
  const grant = useRef<Grant>(null)
  const [unlock, setUnlock] = useState<{ resume: () => void; cancel?: () => void }>()
  const [busy, wait] = useState(false)
  const [opening, setOpening] = useState('')
  const [editor, edit] = useState<SSHHost | 'new' | 'vault'>()
  const [help, showHelp] = useState(false)
  const [browsing, showHosts] = useState(true)
  const [scope, setScope] = useState('All')
  const [full, setFull] = useState(false)
  const [sessions, setSessions] = useState<Session[]>([])
  const [active, select] = useState('')
  const [query, search] = useState('')
  const current = sessions.find((s) => s.nonce === active)
  const endpoint = current && `${current.host.username}@${current.host.address}:${current.host.port}`
  const directory = useQuery<SSHDirectory>({
    queryKey: ['ssh', me.id],
    queryFn: () => api('ssh'),
    gcTime: 0,
    refetchInterval: false,
  })
  const { hosts = [], preferences = sshDefaults, preferenceVersion = 0 } = directory.data ?? {}
  const available = !!directory.data && !directory.error
  const detached = useQuery({
    queryKey: ['ssh-detached', me.id],
    enabled: visible && available && !sessions.length,
    queryFn: async () => savedTabs.shape.tabs.parse(await api('ssh/detached')),
    gcTime: 0,
    refetchInterval: false,
    staleTime: 0,
  })
  const projects = projectOptions(data.projects)
  const projectNames = new Map(projects.map((p) => [p.value, p.label]))
  const hostNames = new Map(hosts.map((h) => [h.id, h.name]))
  const credentials = new Map(directory.data?.credentials.map((c) => [c.id, c]))
  useEffect(() => {
    if (!directory.data || restored.current) return
    restored.current = true
    const saved = savedTabs.safeParse(stored(sessionStorage, key)).data
    if (!saved) return
    restore(saved)
  }, [directory.data])
  function restore(saved: z.infer<typeof savedTabs>) {
    const tabs = saved.tabs.flatMap((t) => {
      const host = hosts.find((h) => h.id === t.host && (h.owner === me.id || h.connect))
      return host && Date.now() - t.started < 7200000 ? [{ ...t, host }] : []
    })
    setSessions(tabs)
    if (tabs.length) showSession(tabs.find((t) => t.nonce === saved.active)?.nonce ?? tabs[0].nonce)
    else sessionStorage.removeItem(key)
  }
  useEffect(() => {
    if (!sessions.length) return
    onSessions?.(true)
    sessionStorage.setItem(
      key,
      JSON.stringify({
        active,
        tabs: sessions.map(({ host, nonce, started, recording }) => ({
          host: host.id,
          nonce,
          started,
          recording,
        })),
      }),
    )
  }, [sessions, active])
  const [, updateClock] = useState(0)
  useEffect(() => {
    if (visible || !sessions.length) return
    const timer = setInterval(() => updateClock((t) => t + 1), 30000)
    return () => clearInterval(timer)
  }, [visible, sessions.length])
  useEffect(() => {
    if (visible) return
    edit(undefined)
    showHelp(false)
    setPanel(undefined)
    setReview(undefined)
    unlock?.cancel?.()
    setUnlock(undefined)
    leaveFull()
  }, [visible])
  function disconnect(session: Session) {
    if (phases[session.nonce] === 'Verify host') return
    void api('ssh/close', 'POST', { host: session.host.id, nonce: session.nonce }).catch(() =>
      feedback.error('Could not confirm disconnect. The session will expire automatically.'),
    )
  }
  const groups = new Map<string, SSHHost[]>()
  for (const h of [...hosts].sort(
    (a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name),
  )) {
    if (scope === 'Mine' && h.owner !== me.id) continue
    if (scope === 'Shared with me' && h.owner === me.id) continue
    if (project && h.project !== project) continue
    const group = h.group || 'Ungrouped'
    const text = [
      h.name,
      h.address,
      h.username,
      h.port,
      group,
      ...h.tags,
      name(h.owner),
      h.project && projectNames.get(h.project),
    ]
      .join(' ')
      .toLowerCase()
    if (!text.includes(query.trim().toLowerCase())) continue
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group)!.push(h)
  }
  function leaveFull() {
    if (document.fullscreenElement === area.current) void document.exitFullscreen()
  }
  function fullscreen() {
    if (document.fullscreenElement) leaveFull()
    else void area.current?.requestFullscreen().catch(() => feedback.error('Fullscreen is unavailable.'))
  }
  function showSession(nonce: string) {
    select(nonce)
    showHosts(false)
  }
  function toggleHosts() {
    leaveFull()
    showHosts((v) => !v)
  }
  useEffect(() => {
    const changed = () => setFull(document.fullscreenElement === area.current)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])
  function guard(resume: () => void) {
    if ((grant.current?.until ?? 0) > Date.now() + 1000) resume()
    else {
      leaveFull()
      setUnlock({ resume })
    }
  }
  async function authorize({ password }: { password: string }) {
    wait(true)
    try {
      grant.current = await api('ssh/unlock', 'POST', { password })
      setUnlock(undefined)
      unlock?.resume()
    } catch (e) {
      feedback.error((e as Error).message)
    } finally {
      wait(false)
    }
  }
  function send(path: string, change?: unknown, method = 'POST') {
    return api('ssh/' + path, method, change, { 'X-SSH-Grant': grant.current?.grant ?? '' })
  }
  async function save(data: unknown) {
    if ((grant.current?.until ?? 0) <= Date.now() + 1000) {
      await new Promise<void>((resume, cancel) => setUnlock({ resume, cancel }))
    }
    try {
      const { id } = await send('save', data)
      await directory.refetch()
      return id
    } catch (e) {
      feedback.error((e as Error).message)
      throw e
    }
  }
  function connect(host: SSHHost, replace?: string) {
    if (opening) return
    if (!replace && sessions.length >= 9)
      return feedback.error('Close a session first. Nine tabs maximum.')
    guard(async () => {
      setOpening(host.id)
      try {
        const { nonce } = await send('open', { host: host.id, version: host.version })
        const session = { host, nonce, started: Date.now() }
        const previous = sessions.find((s) => s.nonce === replace)
        if (previous) disconnect(previous)
        setSessions((list) =>
          replace && list.some((s) => s.nonce === replace)
            ? list.map((s) => (s.nonce === replace ? session : s))
            : [...list, session],
        )
        showSession(nonce)
      } catch (e) {
        feedback.error((e as Error).message)
        void directory.refetch()
      } finally {
        setOpening('')
      }
    })
  }
  function close(nonce: string) {
    const closing = sessions.find((s) => s.nonce === nonce)
    if (closing) disconnect(closing)
    const remaining = sessions.filter((s) => s.nonce !== nonce)
    setSessions(remaining)
    if (active === nonce) select(remaining.at(-1)?.nonce ?? '')
    if (!remaining.length) {
      sessionStorage.removeItem(key)
      onSessions?.(false)
      showHosts(true)
      leaveFull()
    }
  }
  function verify(challenge: Challenge, session: Session) {
    const hop = hosts.find(
      (h) => h.id === challenge.verify && h.owner === me.id && h.version === challenge.version,
    )
    if (!hop) return feedback.error('Host changed. Refresh the directory and reconnect.')
    leaveFull()
    guard(() => setReview({ hop, challenge, session }))
  }
  async function trust() {
    if (!review || busy) return
    const { hop, challenge, session } = review
    const { host } = session
    guard(async () => {
      wait(true)
      try {
        await save({ action: 'pin', ...revision(hop), fingerprint: challenge.fingerprint })
        setReview(undefined)
        connect(
          host.id === hop.id
            ? { ...host, version: host.version + 1, fingerprint: challenge.fingerprint }
            : host,
          session.nonce,
        )
      } catch {
        // save already reported the error; keep the fingerprint visible.
      } finally {
        wait(false)
      }
    })
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        !visible ||
        !(current?.host.terminal?.shortcuts ?? preferences.shortcuts) ||
        !e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.repeat ||
        editor ||
        unlock ||
        panel ||
        help ||
        review
      )
        return
      const tab = sessions[Number(e.key) - 1]
      if (tab) showSession(tab.nonce)
      else if (e.code === 'KeyH' && current) toggleHosts()
      else if (!current || browsing || phases[current.nonce] === 'Locked') return
      else if (e.code === 'Enter') fullscreen()
      else if (e.code === 'KeyW') close(current.nonce)
      else if (e.code === 'KeyR' || e.code === 'KeyD')
        connect(current.host, e.code === 'KeyR' ? current.nonce : undefined)
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', shortcut, true)
    return () => window.removeEventListener('keydown', shortcut, true)
  })
  const shortcutsList = (
    <dl className="sshKeys">
      {shortcuts.map(([keys, label]) => (
        <div key={keys}>
          <dt>{label}</dt>
          <dd>
            <kbd>{keys}</kbd>
          </dd>
        </div>
      ))}
    </dl>
  )
  const dock = document.getElementById('sshDock')
  return (
    <>
      {!visible &&
        dock &&
        sessions.length > 0 &&
        createPortal(
          <Dropdown
            trigger={['click']}
            menu={{
              items: sessions.map((s) => ({
                key: s.nonce,
                label: `${s.host.name} · ${phases[s.nonce] ?? 'Connecting'} · ${Math.floor((Date.now() - s.started) / 60000)}m`,
              })),
              onClick: ({ key }) => {
                showSession(key)
                navigate('/labs/ssh')
              },
            }}
          >
            <Button type="text" icon={<Terminal />}>
              {sessions.filter((s) => !['Disconnected', 'Verify host'].includes(phases[s.nonce])).length}{' '}
              SSH
            </Button>
          </Dropdown>,
          dock,
        )}
      <section hidden={!visible} className={visible ? 'page labs sshConsole' : 'sshBackground'}>
        <header className="workOrbit deskBanner labBanner">
          <Link
            to="/labs"
            className="labBack"
            aria-label="Engineering Labs"
            onClick={(e) => {
              if (!location.state?.fromLabList || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
                return
              e.preventDefault()
              navigate(-1)
            }}
          >
            <ArrowLeft />
          </Link>
          <div className="orbitTitle">
            <img src="/lab-ssh.svg" alt="" />
            <h1>SSH Console</h1>
          </div>
          <div className="sshContext">
            {browsing ? (
              available && (
                <span>
                  {hosts.length} {hosts.length === 1 ? 'host' : 'hosts'}
                </span>
              )
            ) : (
              <code title={endpoint}>{endpoint}</code>
            )}
          </div>
          {sessions.length > 0 && (
            <span className="sshTabCount">
              <PanelsTopLeft size={15} />
              {sessions.length} {sessions.length === 1 ? 'tab' : 'tabs'}
            </span>
          )}
          {available && (
            <>
              <Button
                aria-label="Session logs"
                title="Session logs"
                icon={<ScrollText />}
                onClick={() => guard(() => setPanel('logs'))}
              />
              <Button
                aria-label="Terminal preferences"
                title="Terminal preferences"
                icon={<Settings2 />}
                onClick={() => setPanel('settings')}
              />
            </>
          )}
          {!browsing && (
            <Button aria-label="Shortcuts" icon={<Keyboard />} onClick={() => showHelp(true)}>
              Shortcuts
            </Button>
          )}
          {browsing && available && (
            <>
              {!sessions.length && !!detached.data?.length && (
                <Button
                  onClick={() => restore({ tabs: detached.data, active: '' })}
                  aria-label="Resume sessions"
                  icon={<RefreshCw />}
                >
                  Resume ({detached.data.length})
                </Button>
              )}
              <Button
                aria-label="My credentials"
                icon={<KeyRound />}
                onClick={() => guard(() => edit('vault'))}
              >
                My credentials
              </Button>
              <Button
                aria-label="New host"
                type="primary"
                icon={<Plus />}
                onClick={() => guard(() => edit('new'))}
              >
                New host
              </Button>
            </>
          )}
        </header>
        <div className="sshWork" ref={area} data-browsing={browsing}>
          {current && (
            <div className="sshTabs">
              {!full && (
                <button
                  aria-pressed={browsing}
                  title="Toggle hosts (Alt H)"
                  onClick={() => showHosts(true)}
                >
                  <Server /> Hosts
                </button>
              )}
              <div>
                {sessions.map(({ host, nonce }, i) => (
                  <div key={nonce} className={!browsing && nonce === active ? 'active' : ''}>
                    <i
                      data-phase={phases[nonce] ?? 'Connecting'}
                      title={phases[nonce] ?? 'Connecting'}
                    />
                    <button
                      aria-pressed={!browsing && active === nonce}
                      title={`${host.username}@${host.address} · Alt ${i + 1}`}
                      onClick={() => showSession(nonce)}
                    >
                      {host.name}
                    </button>
                    <button aria-label={`Close ${host.name}`} onClick={() => close(nonce)}>
                      <X />
                    </button>
                  </div>
                ))}
              </div>
              {!browsing && (
                <>
                  <button
                    aria-label="Duplicate session"
                    title="Duplicate (Alt D)"
                    onClick={() => connect(current.host)}
                  >
                    <Plus />
                  </button>
                  <button aria-label="Fullscreen" title="Fullscreen (Alt Enter)" onClick={fullscreen}>
                    {full ? <Minimize /> : <Maximize />}
                  </button>
                </>
              )}
            </div>
          )}
          <section className="sshHosts" aria-label="SSH hosts" hidden={!browsing}>
            {directory.error ? (
              <EmptyWork icon={ServerOff} title="Host directory unavailable">
                <span role="alert">{directory.error.message}</span>
                <Button
                  icon={<RefreshCw />}
                  loading={directory.isFetching}
                  onClick={() => void directory.refetch()}
                >
                  Retry
                </Button>
              </EmptyWork>
            ) : directory.isPending ? (
              <Loading compact />
            ) : !hosts.length ? (
              <EmptyWork icon={Server} title="No hosts yet">
                Choose New host to save a connection, or ask a teammate to share one.
              </EmptyWork>
            ) : (
              <>
                <div className="row sshFilters">
                  <Input
                    allowClear
                    aria-label="Search hosts"
                    placeholder="Search host, address, group or tag"
                    prefix={<Search />}
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  {!!projects.length && (
                    <Select
                      aria-label="Filter by project"
                      allowClear
                      showSearch={{ optionFilterProp: 'label' }}
                      placeholder="All projects"
                      options={projects}
                      value={project}
                      onChange={setProject}
                    />
                  )}
                  <Segmented
                    aria-label="Host ownership"
                    options={['All', 'Mine', 'Shared with me']}
                    value={scope}
                    onChange={setScope}
                  />
                  <Button
                    aria-label="Reload hosts"
                    icon={<RefreshCw />}
                    loading={directory.isFetching}
                    onClick={() => void directory.refetch()}
                  />
                </div>
                <div className="sshInventory portfolio">
                  {!groups.size && (
                    <EmptyWork icon={Search} title="No matching hosts">
                      <Button
                        onClick={() => {
                          search('')
                          setScope('All')
                          setProject(undefined)
                        }}
                      >
                        Clear filters
                      </Button>
                    </EmptyWork>
                  )}
                  {[...groups].map(([group, list]) => (
                    <details open key={group} className="portfolioGrid">
                      <summary>
                        <ChevronRight />
                        <Folder />
                        {group}
                        <span className="spacer" />
                        {list.length}
                      </summary>
                      <div className="cards sshHostGrid">
                        {list.map((h) => {
                          const mine = h.owner === me.id
                          const allowed = mine || h.connect
                          const jump = h.via && hostNames.get(h.via)
                          const projectName = h.project && projectNames.get(h.project)
                          const credential = mine && credentials.get(h.credential)
                          const connected = sessions.filter(
                            (s) => s.host.id === h.id && phases[s.nonce] === 'Connected',
                          ).length
                          const access =
                            h.audience === 'private'
                              ? 'Private'
                              : h.audience === 'workspace'
                                ? 'Workspace'
                                : 'Selected'
                          return (
                            <article key={h.id} className="surface workCard projectCard sshHost">
                              <header>
                                <span>
                                  <Server />
                                  {connected ? `${connected} connected` : mine ? 'My host' : 'Shared'}
                                </span>
                                <small className={h.fingerprint ? 'sshVerified' : ''}>
                                  {h.fingerprint ? (
                                    <>
                                      <ShieldCheck aria-label="Known host" />
                                      Verified
                                    </>
                                  ) : (
                                    <>
                                      <ShieldQuestionMark />
                                      Unverified
                                    </>
                                  )}
                                </small>
                              </header>
                              <strong>{h.name}</strong>
                              <code>
                                {h.username}@<wbr />
                                {h.address}:{h.port}
                              </code>
                              {projectName && (
                                <span className="cardFact">
                                  <FolderKanban />
                                  {projectName}
                                </span>
                              )}
                              {credential && (
                                <span className="cardFact">
                                  <KeyRound />
                                  {credential.name} · {credential.kind === 'key' ? 'Key' : 'Password'}
                                </span>
                              )}
                              {!mine && (
                                <span className="cardFact">
                                  <Users />
                                  Shared by {name(h.owner)}
                                </span>
                              )}
                              {mine && (
                                <span className="cardFact">
                                  <GitBranch />
                                  {jump ? `Via ${jump}` : 'Direct connection'}
                                </span>
                              )}
                              {!!h.tags.length && (
                                <div className="sshHostTags">
                                  {h.tags.map((tag, i) => (
                                    <Tag key={i}>{tag}</Tag>
                                  ))}
                                </div>
                              )}
                              <footer>
                                <span>
                                  {h.audience === 'private' ? <LockKeyhole /> : <Users />}
                                  <span>
                                    {access}
                                    {h.audience !== 'private' && (
                                      <small>{h.connect ? 'Can connect' : 'View only'}</small>
                                    )}
                                  </span>
                                </span>
                                {mine && (
                                  <Button
                                    type="text"
                                    aria-label={`Edit ${h.name}`}
                                    icon={<Pencil />}
                                    onClick={() => guard(() => edit(h))}
                                  />
                                )}
                                {allowed && (
                                  <Button
                                    size="small"
                                    icon={<Terminal />}
                                    loading={opening === h.id}
                                    disabled={!!opening}
                                    aria-label={`Connect to ${h.name}`}
                                    onClick={() => connect(h)}
                                  >
                                    Connect
                                  </Button>
                                )}
                              </footer>
                            </article>
                          )
                        })}
                        {Array.from({ length: 4 }, (_, i) => (
                          <span className="portfolioSlot" aria-hidden key={i} />
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
              </>
            )}
          </section>
          <Suspense fallback={<Loading compact />}>
            {sessions.map((s) => (
              <SSHSession
                key={s.nonce}
                session={s}
                active={visible && !browsing && active === s.nonce}
                preferences={preferences}
                recordingChanged={(recording) =>
                  setSessions((list) => list.map((t) => (t.nonce === s.nonce ? { ...t, recording } : t)))
                }
                close={() => close(s.nonce)}
                statusChanged={(phase) => {
                  if (phase === 'Locked') grant.current = null
                  setPhases((prev) => ({ ...prev, [s.nonce]: phase }))
                }}
                unlock={(resume) => {
                  leaveFull()
                  grant.current = null
                  setUnlock({
                    resume: async () => {
                      try {
                        await send('resume', { host: s.host.id, nonce: s.nonce })
                        resume()
                      } catch {
                        feedback.error('Session expired. Close this tab and connect again.')
                      }
                    },
                  })
                }}
                edit={
                  s.host.owner === me.id
                    ? () => {
                        leaveFull()
                        guard(() => edit(hosts.find((h) => h.id === s.host.id) ?? s.host))
                      }
                    : undefined
                }
                reconnect={() => connect(hosts.find((h) => h.id === s.host.id) ?? s.host, s.nonce)}
                verify={(challenge) => verify(challenge, s)}
              />
            ))}
          </Suspense>
        </div>
        {directory.data &&
          editor &&
          (editor === 'vault' ? (
            <SSHVault directory={directory.data} close={() => edit(undefined)} save={save} />
          ) : (
            <SSHHostEditor
              preferences={preferences}
              edit={editor === 'new' ? undefined : editor}
              directory={directory.data}
              close={() => edit(undefined)}
              save={save}
            />
          ))}
        {panel === 'settings' && (
          <Preferences
            value={preferences}
            close={() => setPanel(undefined)}
            save={async (value) => {
              const next = sshAppearance.safeParse(value)
              if (!next.success) return feedback.error('Check your terminal settings.')
              try {
                await api('ssh/preferences', 'PUT', {
                  appearance: next.data,
                  version: preferenceVersion,
                })
                setPanel(undefined)
              } catch (e) {
                feedback.error((e as Error).message)
              }
              void directory.refetch()
            }}
          />
        )}
        {panel === 'logs' && (
          <Suspense fallback={<Loading compact />}>
            <SSHLogs send={send} close={() => setPanel(undefined)} />
          </Suspense>
        )}
        {unlock && (
          <Drawer
            open
            title="Unlock SSH"
            size={drawerSize.preview}
            push={false}
            onClose={() => {
              if (!busy) {
                unlock.cancel?.()
                setUnlock(undefined)
              }
            }}
          >
            <Form layout="vertical" onFinish={authorize}>
              <Form.Item
                label="Your Orbitail password"
                name="password"
                rules={[{ required: true }]}
                extra="Unlock connections and edits for 15 minutes."
              >
                <Input.Password autoFocus autoComplete="current-password" />
              </Form.Item>
              <Button block type="primary" htmlType="submit" loading={busy}>
                Unlock
              </Button>
            </Form>
          </Drawer>
        )}
        {review && (
          <Drawer
            open
            size={drawerSize.preview}
            title={`Trust ${review.hop.name}?`}
            onClose={() => !busy && setReview(undefined)}
            footer={
              <div className="row">
                <span className="spacer" />
                <Button disabled={busy} onClick={() => setReview(undefined)}>
                  Cancel
                </Button>
                <Button type="primary" loading={busy} onClick={trust}>
                  Save and reconnect
                </Button>
              </div>
            }
          >
            <p>
              {review.hop.address}:{review.hop.port} · {review.challenge.ip}
            </p>
            <code style={{ overflowWrap: 'anywhere' }}>{review.challenge.fingerprint}</code>
            <p>
              Save only if this matches the host fingerprint from a trusted source. This key applies to
              shared sessions too.
            </p>
          </Drawer>
        )}
        {help && (
          <Drawer
            open
            size={drawerSize.preview}
            title="Terminal shortcuts"
            onClose={() => showHelp(false)}
          >
            {shortcutsList}
          </Drawer>
        )}
      </section>
    </>
  )
}
