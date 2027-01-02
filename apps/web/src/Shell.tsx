import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { searchMenus, searchRecords, searchMore } from './workspaceSearch'
import { PushPreference, requiresPush, restorePush } from './PushPreference'
import { Link, Navigate, Route, Routes, useBlocker, useLocation, useNavigate } from 'react-router'
import { App, Badge, Breadcrumb, Button, Drawer, Layout, Menu, Modal } from 'antd'
import { SearchPalette, type WorkspaceCommand } from './SearchPalette'
import { countText } from './Count'
import { Password } from './Password'
import { Dropdown } from './Pickers'
import { PoweredBy } from './PoweredBy'
import { ReleaseNotice } from './ReleaseNotice'
import {
  LayoutDashboard,
  NotebookPen,
  CalendarDays,
  CalendarClock,
  FlaskConical,
  RefreshCw,
  Users,
  FolderKanban,
  ListChecks,
  ChartNoAxesGantt,
  MapPin,
  Info,
  Building2,
  ArrowUpRight,
  ClipboardCheck,
  CalendarRange,
  ChartColumn,
  Contact,
  Settings as Cog,
  ShieldCheck,
  ChartPie,
  Bell,
  Siren,
  ChevronDown,
  KeyRound,
  LogOut,
  PanelLeft,
  Moon,
  Plus,
  Search,
  Sun,
  UserRound,
  ArrowLeft,
} from 'lucide-react'
import { discardChanges, Loading, PageLoader, Retry, useFeedback } from './Feedback'
import { useQuery } from '@tanstack/react-query'
import {
  allowed,
  conflicts,
  eventStatus,
  kinds,
  labels,
  parseRecord,
  type Kind,
  type Row,
  type User,
  type Settings,
} from '@ops/shared'
import {
  api,
  clearSession,
  Context,
  dayjs,
  drafts,
  currentStatus,
  client,
  moveRecord,
  refreshAlerts,
  refreshMoves,
  refresh,
  titleOf,
  useDelay,
  useLive,
  useUI,
  workspaceQuery,
  type Editor,
  type DailyDraft,
  type Ops,
} from './store'
import { Collection, MemberAvatar } from './Collection'
import { desktopSSH, directoryPath, directoryTabs, milestonePath, phoneDevice } from './navigation'
import { PhoneNav, phoneSection } from './PhoneNav'
import DailyEditor from './DailyEditor'
import { EditDrawer } from './Editor'
import { RecordPreview } from './RecordPreview'
const PhoneWork = lazy(() => import('./PhoneWork'))
const Dashboard = lazy(() => import('./Dashboard').then((m) => ({ default: m.Dashboard })))
const Feed = lazy(() => import('./Feed').then((m) => ({ default: m.Feed })))
const Notifications = lazy(() => import('./Feed').then((m) => ({ default: m.Notifications })))
const Details = lazy(() => import('./Details'))
const Minutes = lazy(() => import('./Minutes'))
const Timeline = lazy(() => import('./Gantt'))
const PhoneTimeline = lazy(() => import('./PhoneTimeline'))
const Admin = lazy(() => import('./Admin'))
const Preferences = lazy(() => import('./Settings'))
const Activities = lazy(() => import('./Activities'))
const DayReports = lazy(() => import('./DayReports'))
const Duty = lazy(() => import('./Duty'))
const Renewals = lazy(() => import('./Renewals'))
const Alerts = lazy(() => import('./Alerts'))
const Labs = lazy(() => import('./Labs'))
const SSHConsole = lazy(() => import('./SSHConsole'))
const nav = [
  [
    'My work',
    [
      ['home', 'My Workspace', <LayoutDashboard />],
      ['daily', 'Daily activities', <NotebookPen />],
      ['tasks', 'Tasks', <ListChecks />],
      ['schedules', 'Calendar', <CalendarDays />],
    ],
  ],
  [
    'Operations',
    [
      ['overview', 'Team overview', <ChartPie />],
      ['team-activities', 'Team activities', <Users />],
      ['projects', 'Projects & services', <FolderKanban />],
      ['alerts', 'Alert Center', <Siren />],
      ['timeline', 'Timeline', <ChartNoAxesGantt />],
      ['duty', 'Onsite duty', <MapPin />],
    ],
  ],
  [
    'Reports',
    [
      ['submissions', 'Daily submissions', <ClipboardCheck />],
      ['weekly', 'Weekly report', <CalendarRange />],
      ['monthly', 'Monthly report', <ChartColumn />],
    ],
  ],
  [
    'Workspace',
    [
      ['directory', 'Directory', <Contact />],
      ['renewals', 'Renewal Tracker', <CalendarClock />],
      ['labs', 'Engineering Labs', <FlaskConical />],
      ['administration', 'Administration', <ShieldCheck />],
      ['settings', 'Settings', <Cog />],
    ],
  ],
] as const
// Keep the route mounted so its sections can load in parallel. Watch only the first reveal.
function InitialPageLoader() {
  const marker = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  useLayoutEffect(() => {
    const main = marker.current?.parentElement
    if (!main) return
    const reveal = () => {
      if (main.querySelector('.loadingRows, .pageLoader:not(.initialPageLoader)')) return
      observer.disconnect()
      setReady(true)
    }
    const observer = new MutationObserver(reveal)
    const watch = () => {
      observer.observe(main, { childList: true, subtree: true })
      reveal()
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      watch()
      return () => observer.disconnect()
    }
    const timer = window.setTimeout(watch, 420)
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
    }
  }, [])
  return ready ? null : <PageLoader marker={marker} />
}

export default function Shell({ me, settings, width }: { me: User; settings: Settings; width: number }) {
  const ui = useUI(),
    navigate = useNavigate(),
    location = useLocation(),
    route = location.pathname.split('/')[1] || 'home',
    directoryKind = directoryTabs.find((k) => k === route),
    path = directoryKind ? 'directory' : ['standby', 'availability'].includes(route) ? 'duty' : route
  const { modal } = App.useApp()
  const message = useFeedback()
  const { data: snapshot, error, refetch } = useQuery(workspaceQuery(me.id))
  const notices = useQuery<{ unread: number }>({
    queryKey: ['notices', 'count', me.id],
    queryFn: () => api('notifications?view=count'),
  })
  const { data: alertTotal } = useQuery<{ count: number }>({
    queryKey: ['alerts?view=count', me.id],
    queryFn: () => api('alerts?view=count'),
    refetchInterval: 60000,
  })
  useLive(me.id)
  const unread = notices.data?.unread
  useEffect(() => {
    if (unread === undefined || !navigator.setAppBadge) return
    void (unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge()).catch(() => {})
  }, [unread])
  const [editor, edit] = useState<Editor>(),
    [draft, daily] = useState<DailyDraft>(),
    [password, change] = useState(false),
    [about, showAbout] = useState(false),
    [searchOpen, show] = useState(false),
    [query, search] = useState('')
  const blocker = useBlocker(() => drafts.size > 0)
  const [previews, setPreviews] = useState<{ kind: Kind; id: string }[]>([])
  useEffect(() => setPreviews([]), [location.pathname])
  function previewRecord(kind: Kind, id: string) {
    setPreviews((stack) => (stack.at(-1)?.id === id ? stack : [...stack, { kind, id }]))
  }
  const section = phoneSection(location.pathname)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname, section])
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    const dialog = modal.confirm({
      ...discardChanges,
      onOk: () => {
        daily(undefined)
        edit(undefined)
        blocker.proceed()
      },
      onCancel: () => blocker.reset(),
    })
    return () => dialog.destroy()
  }, [blocker, modal])
  const [now, tick] = useState(new Date().toISOString())
  const data = useMemo(
    () =>
      snapshot && {
        ...snapshot,
        schedules: snapshot.schedules.map((event) => {
          const status = eventStatus(event, now)
          return status === event.status ? event : { ...event, status }
        }),
      },
    [snapshot, now],
  )
  const [savingOffice, setSavingOffice] = useState(false)
  const small = width < 1100,
    mobile = width < 700,
    phone = mobile || phoneDevice
  const today = dayjs(now).tz(settings.timezone).format('YYYY-MM-DD')
  const { data: renewalTotal } = useQuery<{ count: number }>({
    queryKey: ['renewals', me.id, 'count', today, settings.timezone],
    queryFn: () => api('renewals?view=count'),
  })
  const palette = !phone && searchOpen
  const [sshOpen, setSSHOpen] = useState(() => desktopSSH && !!sessionStorage.getItem('ssh:' + me.id))
  const sshPage = location.pathname === '/labs/ssh' && !phone && desktopSSH
  useEffect(() => {
    if (phone) {
      show(false)
      search('')
    }
  }, [phone])
  const text = query.trim().toLowerCase()
  const delayed = useDelay(text)
  const records = useMemo(
    () => (palette && text && data ? searchRecords(data, text, previewRecord) : []),
    [palette, text, data],
  )
  const more = useQuery({
    queryKey: ['workspace-search', me.id, me.team, delayed],
    enabled: palette && delayed.length >= 2 && text === delayed,
    queryFn: () => searchMore(delayed),
    gcTime: 0,
    refetchInterval: false,
  })
  const admin = me.role === 'Administrator'
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  useEffect(() => {
    if (settings.notifications && !requiresPush(mobile)) void restorePush(me.id).catch(() => {})
  }, [me.id, settings.notifications, mobile])
  useEffect(() => {
    const id = setInterval(() => tick(new Date().toISOString()), 30000)
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || (e.target instanceof Element && e.target.closest('.sshConsole .xterm')))
        return
      if (!phone && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        show(true)
      }
      if (e.altKey && e.key.toLowerCase() === 'n' && !editor && !draft) {
        e.preventDefault()
        edit({ kind: 'tasks' })
      }
    }
    window.addEventListener('keydown', key)
    return () => {
      clearInterval(id)
      window.removeEventListener('keydown', key)
    }
  }, [editor, draft, phone])
  if (route === 'mine') {
    const filters = new URLSearchParams(location.search)
    if (!filters.has('scope')) filters.set('scope', 'Mine')
    return <Navigate replace to={`/tasks?${filters}`} />
  }
  const filters = new URLSearchParams(location.search)
  const directoryTab = directoryTabs.find(
    (k) => k === (directoryKind ?? filters.get('tab')) && (k !== 'teams' || admin),
  )
  if ((directoryKind && !location.pathname.split('/')[2]) || (route === 'directory' && !directoryTab)) {
    filters.delete('tab')
    return <Navigate replace to={directoryPath(directoryTab) + (filters.size ? '&' + filters : '')} />
  }
  if (!data) return error ? <Retry error={error} retry={refetch} /> : <PageLoader />
  const collapsed = !mobile && (small || ui.collapsed)
  const count = alertTotal?.count ?? 0
  const expiring = renewalTotal?.count ?? 0
  function countedLabel(label: string, total: number, description: string) {
    return total ? (
      <span className="alertMenuLabel">
        {label}
        <span className="navCount" title={`${total.toLocaleString('en')} ${description}`}>
          {countText(total)}
        </span>
      </span>
    ) : (
      label
    )
  }
  const alertLabel = countedLabel('Alert Center', count, 'active alerts')
  const groups = nav
    .map(([label, links]) => ({
      label,
      links: links.filter(([key]) =>
        phone ? key !== 'home' && phoneSection('/' + key) : admin || key !== 'administration',
      ),
    }))
    .filter((group) => group.links.length)
  const links = groups.flatMap((g) => g.links)
  const searchIcon = (key: string) =>
    links.find(([route]) => route === key)?.[2] ??
    (key === 'users' ? <UserRound /> : key === 'teams' ? <Users /> : <Search />)
  const active = links.find((l) => l[0] === path)
  const selected = groups.find((g) => g.links.some((l) => l[0] === path))
  const contextual =
    ['home', 'daily', 'schedules'].includes(path) ||
    (['projects', 'tasks', 'duty'].includes(path) && location.pathname.split('/')[2])
  const actions: Kind[] = ['tasks', 'projects', 'schedules']
  const run: Ops['run'] = async (fn, success = 'Saved', scope) => {
    try {
      const result = await fn()
      if (success) message.success(success)
      if (scope === 'alerts') refreshAlerts()
      else if (scope) void client.invalidateQueries({ queryKey: [scope] })
      else void refresh()
      return result
    } catch (e) {
      message.error((e as Error).message)
      throw e
    }
  }
  const fmt: Ops['fmt'] = (v, type = v?.length === 10 ? 'date' : 'full') =>
    v
      ? (v.length === 10 ? dayjs(v) : dayjs(v).tz(settings.timezone)).format(
          type === 'time'
            ? settings.timeFormat
            : type === 'date'
              ? settings.dateFormat
              : `${settings.dateFormat} · ${settings.timeFormat}`,
        )
      : '—'
  const ops: Ops = {
    mobile,
    phone,
    activeAlerts: alertTotal?.count,
    expiringRenewals: renewalTotal?.count,
    endSession: () => {
      clearSession()
      navigate('/', { replace: true })
    },
    logWork: (initial = {}) => daily(initial),
    data,
    settings,
    me,
    now,
    admin,
    fmt,
    run,
    today,
    edit: (kind, row, initial, followUpOf) => edit({ kind, row, initial, followUpOf }),
    open: previewRecord,
    can: (k, r) =>
      allowed(
        me,
        k,
        r,
        data.projects.find((p) => p.id === r?.project),
      ),
    name: (id) => {
      const user = data.users.find((u) => u.id === id)
      return user?.archived ? `${user.name} (Deleted user)` : (user?.name ?? '—')
    },
    project: (id) => data.projects.find((u) => u.id === id)?.name ?? 'Independent',
    move: (kind, row, changes) => ops.save(kind, { ...row, ...changes }, undefined, undefined, row),
    save: async (k, row, followUpOf, logo, previous) => {
      const parsed = parseRecord(k, row)
      if (['availability', 'standby', 'schedules'].includes(k)) {
        const candidates: Row[] =
          row.type === 'Onsite Visit'
            ? [...data.schedules, ...data.availability.filter((a) => a.status !== 'Office')]
            : data[k]
        const matches = candidates.filter((r) => conflicts(r, { id: '', version: 0, ...row }))
        if (matches.length && (k !== 'availability' || settings.allowOverlaps)) {
          const ok = await modal.confirm({
            title: 'Overlapping assignments',
            content: matches
              .map((r) => `${r.member ? ops.name(r.member) + ' · ' : ''}${titleOf(r)} · ${fmt(r.start)}`)
              .join('; '),
            okText: 'Save anyway',
          })
          if (!ok) throw new Error('Cancelled')
        }
      }
      const payload = {
        ...parsed,
        followUpOf,
        version: row.version,
        password: 'password' in row ? row.password : undefined,
      }
      const form = logo && new FormData()
      if (form) {
        form.set('data', JSON.stringify(payload))
        form.set('logo', logo)
      }
      const send = () => api(k + (row.id ? '/' + row.id : ''), row.id ? 'PUT' : 'POST', form ?? payload)
      if (previous) {
        try {
          return await moveRecord(me.id, k, { ...previous, ...row }, previous)
        } catch (error) {
          void refreshMoves()
          message.error((error as Error).message)
          throw error
        }
      }
      return run(send)
    },
  }
  const current = currentStatus(data, me.id, now, settings)
  async function setOffice() {
    const at = (time: string) => dayjs.tz(`${ops.today} ${time}`, settings.timezone).toISOString()
    const start = at(settings.hours.start)
    const end = at(settings.hours.end)
    const scheduled = ops.data.availability.some(
      (a) =>
        !a.archived && a.member === me.id && a.status === 'Office' && a.start <= start && a.end >= end,
    )
    if (scheduled) return message.success('Office already set for today')
    setSavingOffice(true)
    try {
      await ops.save('availability', { member: me.id, status: 'Office', start, end }).catch(() => null)
    } finally {
      setSavingOffice(false)
    }
  }
  const commands: WorkspaceCommand[] = !palette
    ? []
    : [
        ...groups.flatMap((group) =>
          group.links.map(([key, label, icon]) => ({
            label,
            scope: 'Pages' as const,
            detail: group.label,
            keywords:
              key === 'schedules'
                ? 'Schedule'
                : key === 'duty'
                  ? 'On duty standby availability'
                  : key === 'home'
                    ? 'Dashboard'
                    : '',
            icon,
            action: () => navigate(key === 'directory' ? directoryPath() : '/' + key),
          })),
        ),
        { label: 'My profile', icon: <UserRound />, action: () => ops.open('users', me.id) },
        { label: 'Change password', icon: <KeyRound />, action: () => change(true) },
        { label: 'Add activity', icon: <Plus />, action: () => ops.logWork() },
        ...actions.map((k) => ({
          label: k === 'projects' ? 'Create project or recurring service' : 'Create ' + labels[k],
          icon: <Plus />,
          action: () => ops.edit(k),
        })),
      ].filter((i) =>
        text
          .split(/\s+/)
          .every((word) =>
            [i.label, 'detail' in i ? i.detail : '', 'keywords' in i ? i.keywords : '']
              .join(' ')
              .toLowerCase()
              .includes(word),
          ),
      )
  if (palette && text) {
    const menus = searchMenus(text, ops)
    for (const hit of menus)
      commands.push({
        ...hit,
        scope: 'Pages',
        icon: searchIcon(hit.path.split(/[/?#]/)[1]),
        action: () => navigate(hit.path),
      })
    const top = records.slice(0, 40)
    const recordCommand = (r: (typeof top)[number]): WorkspaceCommand => ({
      ...r,
      scope: 'Records',
      icon: searchIcon(r.path.split('/')[1]),
    })
    commands.unshift(...top.filter((r) => r.rank < 2).map(recordCommand))
    commands.sort(
      (a, b) => Number(b.label.toLowerCase() === text) - Number(a.label.toLowerCase() === text),
    )
    commands.push(...top.filter((r) => r.rank >= 2).map(recordCommand))
    if (delayed === text && !more.error)
      for (const hit of more.data ?? []) {
        commands.push({
          ...hit,
          scope: 'Records',
          icon: searchIcon(hit.path.split(/[/?#]/)[1]),
          action: () => navigate(hit.path),
        })
      }
  } else if (palette) {
    commands.push(
      ...kinds
        .flatMap((k) =>
          data[k]
            .filter((r) => !('archived' in r && r.archived))
            .map((r) => ({
              label: `${labels[k]} · ${titleOf(r)} ${'code' in r ? r.code : ''}`,
              scope: 'Records' as const,
              icon: searchIcon(k),
              action: () => ops.open(k, r.id),
            })),
        )
        .slice(0, Math.max(0, 40 - commands.length)),
    )
  }
  const go = (action: () => void) => {
    show(false)
    search('')
    action()
  }
  const profile = data.users.find((u) => u.id === me.id) ?? me
  const detail = !!location.pathname.split('/')[2]
  const ProjectChoice = mobile ? Drawer : Modal
  const params = new URLSearchParams(location.search)
  const milestoneId = params.get('milestone')
  const linkedMilestone =
    params.get('tab') === 'milestones' && milestoneId
      ? data.milestones.find(
          (m) => m.id === milestoneId && location.pathname === `/projects/${m.project}`,
        )
      : undefined
  const preview =
    previews.at(-1) ?? (linkedMilestone && { kind: 'milestones' as const, id: linkedMilestone.id })
  function closeLinkedMilestone() {
    if (!linkedMilestone) return
    const next = new URLSearchParams(params)
    next.delete('milestone')
    navigate(
      { pathname: location.pathname, search: next.toString(), hash: location.hash },
      { replace: true },
    )
  }
  const dailyView =
    phone && params.get('home') === 'events' ? (
      <PhoneWork view="events" home />
    ) : (
      <Activities view="daily" />
    )
  const home = phone ? dailyView : <Dashboard />
  const brand = (
    <Link
      to={phone ? '/daily' : '/'}
      className={mobile ? 'phoneBrand' : 'brand'}
      aria-label={settings.appName}
      title={settings.appName}
    >
      <img alt="" src={settings.logo ? `/api/files/${settings.logo}?thumbnail=1` : '/mark.svg'} />
      {(mobile || !collapsed) && <span>{settings.appName}</span>}
    </Link>
  )
  const navigation = (
    <>
      {brand}
      <nav>
        {groups.map((g) => (
          <div key={g.label}>
            {!collapsed && (
              <button
                className="group"
                aria-expanded={!folded[g.label]}
                onClick={() => setFolded((prev) => ({ ...prev, [g.label]: !prev[g.label] }))}
              >
                {g.label}
                <ChevronDown size={16} />
              </button>
            )}
            {(collapsed || !folded[g.label]) && (
              <Menu
                aria-label={g.label}
                mode="inline"
                inlineCollapsed={collapsed}
                selectedKeys={[path]}
                items={g.links.map(([key, label, icon]) => ({
                  key,
                  label:
                    key === 'alerts'
                      ? alertLabel
                      : key === 'renewals'
                        ? countedLabel(label, expiring, 'expiring within 30 days')
                        : label,
                  icon:
                    collapsed && ((key === 'alerts' && count) || (key === 'renewals' && expiring)) ? (
                      <Badge dot>{icon}</Badge>
                    ) : (
                      icon
                    ),
                  title: label,
                }))}
                onClick={({ key }) => navigate(key === 'directory' ? directoryPath() : '/' + key)}
              />
            )}
          </div>
        ))}
      </nav>
      <button
        className="productCredit"
        aria-label="About Orbitail Enterprise"
        title="Powered by Orbitail Enterprise"
        onClick={() => showAbout(true)}
      >
        <PoweredBy compact={collapsed} />
      </button>
    </>
  )
  return (
    <Context.Provider value={ops}>
      <Modal
        open={about}
        className="orbitAbout"
        destroyOnHidden
        aria-label="About Orbitail Enterprise"
        centered
        width={600}
        footer={null}
        onCancel={() => showAbout(false)}
      >
        <div className="aboutSky">
          <button
            type="button"
            className="aboutFlight"
            aria-label="Make Orbi do a space flip"
            title="Click Orbi!"
            onClick={({ currentTarget }) => {
              if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
                message.success('Orbi says hi!')
                return
              }
              currentTarget.animate(
                [
                  { transform: 'rotate(0) scale(1)' },
                  { transform: 'rotate(-20deg) scale(.82)', offset: 0.18 },
                  { transform: 'rotate(375deg) scale(1.1)', offset: 0.82 },
                  { transform: 'rotate(360deg) scale(1)' },
                ],
                { duration: 950, easing: 'ease-in-out' },
              )
            }}
          >
            <img src="/orbi.svg" alt="" />
          </button>
          <div className="aboutWordmark">
            <img src="/mark.svg" width="46" height="46" alt="" />
            <h2>
              Orbitail <span>Enterprise</span>
            </h2>
            <p>Keep IT in orbit.</p>
          </div>
        </div>
        <div className="aboutLicense">
          <div className="aboutHolder">
            {settings.logo ? (
              <img src={`/api/files/${settings.logo}?thumbnail=1`} alt="" />
            ) : (
              <Building2 aria-hidden />
            )}
            <div>
              <small>Licensed to</small>
              <strong>{settings.company}</strong>
              {settings.appName !== settings.company && <span>{settings.appName}</span>}
            </div>
            <div className="aboutSeal" aria-hidden="true">
              <img src="/mark.svg" alt="" />
            </div>
          </div>
          <footer>
            <span>Build {import.meta.env.VITE_ORBITAIL_BUILD}</span>
            <a href="https://github.com/ravhirizaldi" target="_blank" rel="noopener noreferrer">
              © {new Date().getFullYear()} Ravhi Rizaldi <ArrowUpRight aria-hidden />
            </a>
          </footer>
        </div>
      </Modal>
      <Layout className="shell" hasSider={!mobile}>
        {!mobile && (
          <Layout.Sider width={228} collapsedWidth={64} collapsed={collapsed} className="rail">
            {navigation}
          </Layout.Sider>
        )}
        <Layout className="body">
          <header className="top">
            {!small && (
              <Button
                type="text"
                aria-label="Toggle sidebar"
                icon={<PanelLeft />}
                onClick={() => ui.set({ collapsed: !collapsed })}
              />
            )}
            {mobile ? (
              <>
                {(detail || !section) && (
                  <Button
                    type="text"
                    aria-label="Back"
                    icon={<ArrowLeft />}
                    onClick={() =>
                      window.history.state?.idx > 0 ? navigate(-1) : navigate(section?.to ?? '/daily')
                    }
                  />
                )}
                {brand}
              </>
            ) : (
              <Breadcrumb
                items={[
                  ...(small ? [] : [{ title: selected?.label }]),
                  {
                    title: phone ? (
                      (section?.label ?? (path === 'notifications' ? 'Notifications' : 'Details'))
                    ) : (
                      <Link to={path === 'directory' ? directoryPath(directoryTab) : '/' + path}>
                        {active?.[1] ?? (path === 'notifications' ? 'Notifications' : 'Details')}
                      </Link>
                    ),
                  },
                ]}
              />
            )}
            <div className="spacer" />
            {!phone && (
              <>
                <Button
                  className="search"
                  icon={<Search />}
                  aria-label="Global search"
                  onClick={() => show(true)}
                >
                  {!small && (collapsed || width >= 1260) && (
                    <>
                      Search workspace <kbd>Ctrl K</kbd>
                    </>
                  )}
                </Button>
                <Dropdown
                  menu={{
                    items: [
                      ...(contextual
                        ? []
                        : [{ key: 'daily', label: 'Add activity', icon: <NotebookPen /> }]),
                      ...actions
                        .filter(
                          (k) =>
                            (k !== path || k === 'projects') &&
                            !(k === 'tasks' && ['home', 'overview'].includes(path)),
                        )
                        .map((k) => ({
                          key: k,
                          icon:
                            k === 'projects' ? (
                              <FolderKanban />
                            ) : k === 'tasks' ? (
                              <ListChecks />
                            ) : (
                              <CalendarDays />
                            ),
                          label: k === 'projects' ? 'Project or recurring service' : labels[k],
                        })),
                    ],
                    onClick: ({ key }) => (key === 'daily' ? ops.logWork() : ops.edit(key as Kind)),
                  }}
                  trigger={['click']}
                >
                  <Button icon={<Plus />} aria-label="Quick create">
                    {!small && (
                      <>
                        Create <ChevronDown />
                      </>
                    )}
                  </Button>
                </Dropdown>
                <Dropdown
                  trigger={['click']}
                  disabled={savingOffice}
                  menu={{
                    items: [
                      {
                        key: 'office',
                        icon: <Building2 />,
                        label: `Set Office · Today ${settings.hours.start}–${settings.hours.end}`,
                      },
                      { key: 'plan', icon: <MapPin />, label: 'Plan location' },
                    ],
                    onClick: ({ key }) => {
                      if (key === 'office') void setOffice()
                      else ops.edit('availability', undefined, { status: 'Onsite' })
                    },
                  }}
                >
                  <Button
                    type="text"
                    aria-label={`Set location · ${current}`}
                    icon={<MapPin />}
                    loading={savingOffice}
                  >
                    {!small && (
                      <>
                        {current} <ChevronDown />
                      </>
                    )}
                  </Button>
                </Dropdown>
              </>
            )}
            {!phone && <span id="sshDock" />}
            <Button
              type="text"
              aria-label="Toggle theme"
              title={ui.dark ? 'Light mode' : 'Dark mode'}
              icon={ui.dark ? <Sun /> : <Moon />}
              onClick={() => ui.set({ dark: !ui.dark })}
            />
            <Button
              type="text"
              aria-label="Notifications"
              className="notificationBell"
              icon={<Bell />}
              onClick={() => navigate('/notifications')}
            >
              {unread ? (
                <span className="navCount" title={`${unread.toLocaleString('en')} unread`}>
                  {countText(unread)}
                </span>
              ) : null}
            </Button>
            <Dropdown
              trigger={['click']}
              placement="bottomRight"
              classNames={{ root: 'profileMenu' }}
              menu={{
                items: [
                  {
                    type: 'group',
                    label: (
                      <div className="profileIdentity">
                        <MemberAvatar user={profile} size={44} />
                        <div>
                          <strong>{profile.name}</strong>
                          <small>
                            @{profile.username} · {profile.role}
                          </small>
                        </div>
                      </div>
                    ),
                    children: [
                      { type: 'divider' },
                      ...(phone
                        ? [{ key: 'alerts', label: alertLabel, icon: <Siren /> }]
                        : [
                            { key: 'profile', label: 'My profile', icon: <UserRound /> },
                            { key: 'settings', label: 'Settings', icon: <Cog /> },
                          ]),
                      { key: 'password', label: 'Change password', icon: <KeyRound /> },
                      { key: 'about', label: 'About Orbitail', icon: <Info /> },
                    ],
                  },
                  { type: 'divider' },
                  { key: 'out', label: 'Sign out', danger: true, icon: <LogOut /> },
                ],
                onClick: async ({ key }) => {
                  if (key === 'profile') navigate('/users/' + me.id)
                  else if (key === 'alerts') navigate('/alerts')
                  else if (key === 'settings') navigate('/settings')
                  else if (key === 'password') change(true)
                  else if (key === 'about') showAbout(true)
                  else if (key === 'out') {
                    try {
                      await api('logout', 'POST')
                      sessionStorage.removeItem('ssh:' + me.id)
                    } catch (e) {
                      message.error((e as Error).message, 'Sign-out failed')
                      return
                    }
                    ops.endSession()
                    message.success('Signed out', 'session')
                  }
                },
              }}
            >
              <Button type="text" aria-label="Profile">
                <MemberAvatar user={profile} size={30} />
                <ChevronDown />
              </Button>
            </Dropdown>
          </header>
          {import.meta.env.PROD && <ReleaseNotice />}
          <main className={mobile ? 'main phoneRoot' : 'main'}>
            {error && <Retry error={error} retry={refetch} />}
            {location.pathname !== '/labs' && !sshPage && (
              <InitialPageLoader key={'loader:' + location.pathname} />
            )}
            <Suspense key={location.pathname} fallback={<Loading />}>
              <Routes>
                <Route path="/" element={home} />
                <Route path="/home" element={home} />
                <Route path="/overview" element={<Dashboard team />} />
                <Route path="/daily" element={dailyView} />
                {(['team-activities', 'weekly', 'monthly'] as const).map((view) => (
                  <Route key={view} path={'/' + view} element={<Activities key={view} view={view} />} />
                ))}
                <Route path="/directory" element={<Collection kind={directoryTab ?? 'users'} />} />
                <Route
                  path="/milestones"
                  element={
                    <Navigate
                      replace
                      to={milestonePath(data.projects.find((p) => p.id === params.get('project'))?.id)}
                    />
                  }
                />
                {kinds
                  .filter(
                    (k) =>
                      k !== 'availability' &&
                      k !== 'standby' &&
                      k !== 'milestones' &&
                      !directoryTabs.some((tab) => tab === k),
                  )
                  .map((k) => (
                    <Route
                      key={k}
                      path={'/' + k}
                      element={
                        mobile && k === 'tasks' ? (
                          <PhoneWork view="tasks" />
                        ) : mobile && k === 'schedules' ? (
                          <PhoneWork view={params.get('view') === 'Table' ? 'events' : 'schedule'} />
                        ) : (
                          <Collection key={k} kind={k} />
                        )
                      }
                    />
                  ))}
                <Route path="/timeline" element={mobile ? <PhoneTimeline /> : <Timeline />} />
                <Route
                  path="/projects/:projectId/milestones/:id"
                  element={<Details key={location.pathname} />}
                />
                <Route path="/schedules/:id/minutes" element={<Minutes key={location.pathname} />} />
                <Route path="/renewals/:id?" element={<Renewals />} />
                <Route path="/alerts/:id?" element={<Alerts />} />
                <Route path="/labs/ssh" element={sshPage ? null : <Navigate to="/labs" replace />} />
                <Route path="/labs/*" element={<Labs />} />
                <Route path="/duty" element={<Duty />} />
                {['availability', 'standby'].map((k) => (
                  <Route
                    key={k}
                    path={'/' + k}
                    element={<Navigate to={'/duty' + location.search} replace />}
                  />
                ))}
                <Route path="/submissions" element={<DayReports />} />
                <Route path="/notifications" element={<Notifications />} />
                {!phone && <Route path="/activity" element={admin ? <Admin /> : <Feed />} />}
                {admin && <Route path="/administration" element={<Admin />} />}
                <Route path="/settings" element={<Preferences />} />
                <Route path="/:kind/:id" element={<Details key={location.pathname} />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
            {desktopSSH && (sshPage || sshOpen) && (
              <Suspense fallback={sshPage ? <Loading /> : null}>
                <SSHConsole key={me.id} visible={sshPage} onSessions={setSSHOpen} />
              </Suspense>
            )}
          </main>
          {mobile && <PhoneNav active={section} count={count} />}
        </Layout>
        {preview && (
          <RecordPreview
            key={preview.id}
            {...preview}
            close={() => (previews.length ? setPreviews((s) => s.slice(0, -1)) : closeLinkedMilestone())}
            dismiss={() => {
              setPreviews([])
              closeLinkedMilestone()
            }}
          />
        )}
        {draft && <DailyEditor draft={draft} close={() => daily(undefined)} />}
        {editor?.kind === 'projects' && !editor.row && !editor.initial?.deliveryModel ? (
          <ProjectChoice
            open
            {...(mobile
              ? {
                  rootClassName: 'phoneSheet',
                  placement: 'bottom' as const,
                  size: 'auto',
                  push: false,
                  onClose: () => edit(undefined),
                }
              : { centered: true, width: 440, onCancel: () => edit(undefined) })}
            title="What are you adding?"
            footer={null}
          >
            <div className="projectChoices">
              <Button
                icon={<FolderKanban />}
                onClick={() => ops.edit('projects', undefined, { deliveryModel: 'Project-based' })}
              >
                <span>
                  Project<small>One-time delivery with tasks and milestones</small>
                </span>
              </Button>
              <Button
                icon={<RefreshCw />}
                onClick={() => ops.edit('projects', undefined, { deliveryModel: 'Recurring service' })}
              >
                <span>
                  Recurring service<small>Ongoing support or maintenance under a contract</small>
                </span>
              </Button>
            </div>
          </ProjectChoice>
        ) : (
          editor && <EditDrawer {...editor} close={() => edit(undefined)} />
        )}
        {password && <Password user={me.id} close={() => change(false)} />}
        {!requiresPush(mobile) && !editor && !draft && !password && !palette && (
          <PushPreference prompt />
        )}
        <SearchPalette
          open={palette}
          close={() => show(false)}
          query={query}
          search={search}
          commands={commands}
          go={go}
          loading={text.length >= 2 && (delayed !== text || more.isFetching)}
          failed={text.length >= 2 && !!more.error}
        />
      </Layout>
    </Context.Provider>
  )
}
