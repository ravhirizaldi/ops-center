import { countText } from './Count'
import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Drawer, Input, Pagination, Segmented, Tag, Tooltip } from 'antd'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BatteryCharging,
  Building2,
  Calculator,
  Cable,
  Boxes,
  Copy,
  Layers,
  Monitor,
  ShipWheel,
  ChevronRight,
  Cpu,
  DatabaseBackup,
  HardDrive,
  History,
  Link2,
  LockKeyhole,
  Network,
  Plus,
  Search,
  Server,
  Star,
  Terminal,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { z } from 'zod'
import {
  calculatorKey,
  calculatorKeys,
  calculators,
  labLink,
  labTarget,
  type Calculator as CalculatorKey,
  type Command,
  type LabEntry,
  type LabLink,
} from '@ops/shared'
import { labApps, labScopes, usePageURL } from './navigation'
import { api, liveWrite, options, useOps } from './store'
import { DrawerLoader, drawerSize, EmptyWork, Loading, Retry, useFeedback } from './Feedback'
import { Popconfirm, Select } from './Pickers'
import { blankCommand, labNumber, loadLabs, referenceName, toolName, type EditorDraft } from './labStore'
import { recipes } from './labRecipes'
import Editor from './LabEditor'
import './workOrbit.css'
import './labs.css'

const platformIcons = new Map<string, LucideIcon>([
  ['docker', Boxes],
  ['kubernetes', ShipWheel],
  ['linux', Terminal],
  ['windows powershell', Monitor],
  ['vmware powercli', Server],
  ['veeam powershell', DatabaseBackup],
])

const Sizing = lazy(() => import('./LabCalculator'))
const Cookbook = lazy(() => import('./LabCommand'))
const featured: CalculatorKey[] = ['raid', 'bandwidth', 'backup', 'virtualization']
const icons: Record<string, LucideIcon> = {
  raid: HardDrive,
  backup: DatabaseBackup,
  bandwidth: Cable,
  virtualization: Server,
  'Storage & backup': HardDrive,
  Networking: Network,
  'Compute & virtualization': Cpu,
  'Data center': BatteryCharging,
}
const groups = [...new Set(calculatorKeys.map((k) => calculators[k].group))]
function Audience({ item }: { item: LabEntry }) {
  const { data } = useOps()
  if (item.workspace)
    return (
      <>
        <Building2 /> All workspace members
      </>
    )
  if (item.team)
    return (
      <>
        <Users /> {data.teams.find((t) => t.id === item.team)?.name ?? 'Team'}
      </>
    )
  return (
    <>
      <LockKeyhole /> Private
    </>
  )
}
function References({ links, entries = [] }: { links: LabLink[]; entries?: LabEntry[] }) {
  const { data } = useOps()
  return (
    <div className="labReferences">
      {links.map((l) => {
        const text =
          entries.find((r) => l.href === `/labs/items/${r.id}`)?.title ?? referenceName(data, l)
        return l.href.startsWith('/') ? (
          <Link key={l.href} to={l.href}>
            <Link2 />
            {text}
          </Link>
        ) : (
          <a key={l.href} href={l.href} rel="noopener noreferrer" target="_blank">
            <ArrowUpRight />
            {text}
          </a>
        )
      })}
    </div>
  )
}
function Versions({
  item,
  close,
  copy,
}: {
  item: LabEntry
  close: () => void
  copy: (row: LabEntry) => void
}) {
  const { fmt, mobile } = useOps()
  const versions = useQuery({
    queryKey: ['labs', item.owner, item.id, 'history', item.version],
    queryFn: () => loadLabs(`labs/${item.id}/history`),
    gcTime: 0,
  })
  return (
    <Drawer open size={mobile ? '100%' : drawerSize.preview} title="Version history" onClose={close}>
      {versions.error ? (
        <Retry error={versions.error} retry={versions.refetch} />
      ) : !versions.data ? (
        <DrawerLoader />
      ) : (
        versions.data.map((row) => (
          <details className="labRevision" key={row.version}>
            <summary>
              Version {row.version} · {fmt(row.updatedAt)}
            </summary>
            <h3>{row.title}</h3>
            <small>
              <Audience item={row} />
            </small>
            {row.content.tool === 'cookbook' ? (
              <>
                <small>
                  {row.content.platform} · {row.content.impact}
                </small>
                <pre className="labCode">{row.content.code}</pre>
                {row.content.expected && (
                  <pre className="labCode labOutput" tabIndex={0} aria-label="Expected output">
                    <samp>{row.content.expected}</samp>
                  </pre>
                )}
              </>
            ) : (
              <div>
                {row.content.ip}
                {Object.entries(calculators[row.content.tool].fields).map(([key, f]) => (
                  <p key={key}>
                    {f.label}: {'inputs' in row.content && labNumber.format(row.content.inputs[key])}
                  </p>
                ))}
              </div>
            )}
            <p className="copy">{row.notes}</p>
            <References links={row.links} />
            <Button onClick={() => copy(row)}>Save this version as a copy</Button>
          </details>
        ))
      )}
    </Drawer>
  )
}

export default function Labs() {
  const { data, me, name, fmt, run, mobile } = useOps()
  const message = useFeedback()
  const path = useParams()['*'] ?? ''
  const locationEntry = useLocation()
  const navigate = useNavigate()
  const scroll = useRef<HTMLDivElement>(null)
  const url = usePageURL()
  const [query, search] = url.field('q')
  const team = data.teams.find((t) => t.id === me.team && !t.archived)
  const scopes = ['All', ...labScopes(!!team)]
  const [scope, choose] = url.field('scope', 'All', scopes)
  const rawLink = url.params.get('linked')
  const linked = rawLink?.startsWith('/')
    ? labLink.safeParse({ href: rawLink, label: '' }).data
    : undefined
  const withLink = (href: string) =>
    linked ? `${href}?linked=${encodeURIComponent(linked.href)}` : href
  const [draft, edit] = useState<EditorDraft>()
  const [history, showHistory] = useState(false)
  const [linking, showLinks] = useState(false)
  const library = useQuery({ queryKey: ['labs', me.id, team?.id], queryFn: () => loadLabs(), gcTime: 0 })
  const entries = library.data ?? []
  // Store the anchor on this browser history entry, not on the calculator URL.
  useLayoutEffect(() => {
    const anchor = window.history.state?.labAnchor
    if (!anchor || !scroll.current) return
    const link = Array.from(scroll.current.querySelectorAll<HTMLAnchorElement>('.labTool > a')).find(
      (el) => el.pathname === anchor.path,
    )
    if (!link) return
    scroll.current.scrollTop +=
      link.getBoundingClientRect().top - scroll.current.getBoundingClientRect().top - anchor.offset
    link.focus({ preventScroll: true })
  }, [locationEntry.key])
  const cache = useQueryClient()
  const starKey = ['lab-stars', me.id]
  const favorites = useQuery({
    queryKey: starKey,
    queryFn: async () => z.array(labTarget).parse(await api('labs/stars')),
  })
  const stars = new Set<string>(favorites.data)
  const toggle = useMutation({
    mutationFn: async (target: string) =>
      z.array(labTarget).parse(await liveWrite('star', { target, starred: !stars.has(target) })),
    onSuccess: (result) => cache.setQueryData(starKey, result),
    onError: (e) => message.error(e.message),
  })
  function star(target: string, title: string) {
    const active = stars.has(target)
    const label = active ? 'Remove from favorites' : 'Add to favorites'
    return (
      <Tooltip title={label}>
        <Button
          type="text"
          className="labStar"
          aria-pressed={active}
          aria-label={`${label}: ${title}`}
          icon={<Star fill={active ? 'currentColor' : 'none'} />}
          disabled={!favorites.data || toggle.isPending}
          onClick={() => toggle.mutate(target)}
        />
      </Tooltip>
    )
  }
  const home = !path,
    book = path === 'cookbook',
    catalog = path === 'calculators'
  const preview = (home || book) && url.params.get('command')
  const [section, id] = (preview || path).split('/')
  function commandLink(command: string) {
    const params = new URLSearchParams(url.params)
    params.set('command', command)
    return '?' + params.toString()
  }
  const item =
    section === 'items'
      ? entries.find((e) => e.id === id && (!preview || e.content.tool === 'cookbook'))
      : undefined
  const recipe = section === 'cookbook' && Object.hasOwn(recipes, id) ? recipes[id] : undefined
  const content = item?.content ?? recipe?.command
  const tool =
    content?.tool ??
    (!preview && section === 'calculators' ? calculatorKey.safeParse(id).data : undefined)
  const own = item?.owner === me.id
  const heading =
    item?.title ??
    recipe?.title ??
    (tool
      ? toolName(tool)
      : book
        ? 'Command Cookbook'
        : catalog
          ? 'Engineering calculators'
          : 'Engineering Labs')
  const back = tool === 'cookbook' ? '/labs/cookbook' : tool ? '/labs/calculators' : '/labs'
  function start(next: LabEntry['content'], copy = false, source = item) {
    const links = source?.links ?? []
    edit({
      original: copy ? undefined : source,
      values: {
        title: source
          ? (copy ? 'Copy of ' + source.title : source.title).slice(0, 150)
          : (recipe?.title ?? (next.tool === 'cookbook' ? '' : toolName(next.tool))),
        team: copy ? null : (source?.team ?? null),
        notes: source?.notes ?? '',
        tags: source?.tags ?? [],
        links: linked && !links.some((l) => l.href === linked.href) ? [...links, linked] : links,
        content: next,
      },
    })
  }
  function toolCard(k: CalculatorKey) {
    const title = toolName(k)
    const spec = calculators[k]
    const Icon = icons[k] ?? icons[spec.group] ?? Calculator
    return (
      <article key={k} className="labTool" data-group={spec.group}>
        <Link
          to={withLink(`/labs/calculators/${k}`)}
          state={{ fromLabList: true }}
          onClick={(e) => {
            if (!scroll.current || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            const link = e.currentTarget
            window.history.replaceState(
              {
                ...window.history.state,
                labAnchor: {
                  path: link.pathname,
                  offset: link.getBoundingClientRect().top - scroll.current.getBoundingClientRect().top,
                },
              },
              '',
            )
          }}
        >
          <Icon aria-hidden />
          <span>
            <strong>{title}</strong>
            <small>{spec.hint}</small>
          </span>
        </Link>
        {star(k, title)}
      </article>
    )
  }
  const term = query.trim().toLowerCase()
  const matches = (...values: unknown[]) => values.join(' ').toLowerCase().includes(term)
  const tools = calculatorKeys.filter((k) =>
    matches(toolName(k), calculators[k].group, calculators[k].hint),
  )
  const platformKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase()
  const platformNames = new Map<string, string>()
  for (const label of [
    ...Object.values(recipes).map((r) => r.command.platform),
    ...entries.flatMap((r) => (r.content.tool === 'cookbook' ? [r.content.platform] : [])),
  ]) {
    const key = platformKey(label)
    if (!platformNames.has(key)) platformNames.set(key, label.trim())
  }
  const platforms = [...platformNames.values()].sort((a, b) => a.localeCompare(b))
  const [platform, selectPlatform] = url.field('platform', '', platforms)
  const related = (r: LabEntry) =>
    !linked ||
    r.links.some(
      (l) =>
        l.href === linked.href ||
        l.href.startsWith(linked.href + (linked.href.includes('?') ? '&' : '?')),
    )
  const available = linked
    ? entries.filter((r) => r.owner === me.id && !r.archived && !related(r) && r.links.length < 20)
    : []
  const filtered = entries.filter(
    (r) =>
      (book ? r.content.tool === 'cookbook' : catalog ? r.content.tool !== 'cookbook' : true) &&
      related(r) &&
      (scope === 'Archived' ? r.archived : !r.archived) &&
      (scope !== 'Team' || (team && r.team === team.id)) &&
      (scope !== 'Workspace' || r.workspace) &&
      (scope !== 'Mine' || r.owner === me.id) &&
      (scope !== 'Favorites' || stars.has(r.id)) &&
      matches(
        r.title,
        r.notes,
        ...r.tags,
        name(r.owner),
        toolName(r.content.tool),
        ...r.links.flatMap((l) => [l.href, referenceName(data, l)]),
        ...(r.content.tool === 'cookbook'
          ? [r.content.code, r.content.platform, r.content.expected]
          : []),
      ),
  )
  const categories = ['All', 'Quick picks', ...groups]
  const [category, changeCategory] = url.field('category', 'All', categories)
  const pinned = calculatorKeys.filter((k) => stars.has(k))
  const picks = [...new Set([...pinned, ...featured])]
  const destinations = labApps
    .filter((app) => (!mobile || !app.desktopOnly) && matches(app.title, app.keywords))
    .sort((a, b) => Number(stars.has(b.id)) - Number(stars.has(a.id)))
  const commands =
    entries.filter((r) => !r.archived && r.content.tool === 'cookbook').length +
    Object.keys(recipes).length
  const summaries = {
    cookbook: `${countText(commands)} commands · ${platforms.length} platforms`,
    calculators: `${calculatorKeys.length} tools · ${groups.length} categories`,
    ssh: 'Hosts, keys and terminal sessions',
  }
  const starter = Object.entries(recipes).filter(([, r]) =>
    matches(r.title, r.command.platform, r.command.code),
  )
  async function archive(entry: LabEntry) {
    const keepTeam = entry.team === team?.id ? entry.team : null
    await run(
      () => api(`labs/${entry.id}`, 'PUT', { ...entry, team: keepTeam, archived: !entry.archived }),
      entry.archived ? 'Restored' : 'Archived',
    ).catch(() => null)
  }
  function savedRow(r: LabEntry) {
    const Icon = r.content.tool === 'cookbook' ? Terminal : Calculator
    return (
      <article className="labRow" key={r.id}>
        <Link
          to={
            r.content.tool === 'cookbook'
              ? commandLink('items/' + r.id)
              : withLink(`/labs/items/${r.id}`)
          }
        >
          <Icon />
          <span>
            <strong>{r.title}</strong>
            <small className="labAttributes">
              {r.content.tool === 'cookbook' ? (
                <>
                  {r.content.platform}
                  <Tag color={r.content.impact === 'Read-only' ? 'green' : 'orange'}>
                    {r.content.impact}
                  </Tag>
                </>
              ) : (
                toolName(r.content.tool)
              )}
              {r.tags.map((tag) => (
                <Tag key={tag}>{tag}</Tag>
              ))}
              {!!r.links.length && (
                <span>
                  <Link2 /> {countText(r.links.length)} linked
                </span>
              )}
            </small>
          </span>
          <span className="labByline">
            <Audience item={r} />
            <small>
              {name(r.owner)} <time dateTime={r.updatedAt}>{fmt(r.updatedAt, 'date')}</time>
            </small>
          </span>
        </Link>
        {star(r.id, r.title)}
      </article>
    )
  }
  function starterCard([key, r]: (typeof starter)[number]) {
    return (
      <article className="labTool" key={key}>
        <Link to={commandLink('cookbook/' + key)}>
          <Terminal />
          <span>
            <strong>{r.title}</strong>
            <small>{r.command.platform}</small>
          </span>
          <ChevronRight />
        </Link>
      </article>
    )
  }
  const groupsByPlatform = new Map<string, React.ReactNode[]>()
  function groupCommand(path: string, title: string, command: Command, entry?: LabEntry) {
    const key = platformKey(command.platform)
    const rows = groupsByPlatform.get(key) ?? []
    const href = commandLink(path)
    const params = /\{\{[a-zA-Z]\w*\}\}/.test(command.code)
    rows.push(
      <article className="recipeRow" key={path}>
        <Link to={href}>
          <strong>{title}</strong>
          <code>{command.code.split('\n', 1)[0]}</code>
          <span className="recipeSource">
            {entry ? name(entry.owner) : 'Starter'}
            {command.impact !== 'Read-only' && <Tag color="orange">{command.impact}</Tag>}
          </span>
        </Link>
        {entry && star(entry.id, title)}
        {params ? (
          <Link className="recipeFill" to={href} aria-label={'Fill parameters: ' + title}>
            Fill in <ChevronRight />
          </Link>
        ) : (
          <Tooltip title="Copy command">
            <Button
              type="text"
              icon={<Copy />}
              aria-label={'Copy command: ' + title}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(command.code)
                  message.success('Command copied')
                } catch {
                  message.error('Open the command to copy it manually.')
                }
              }}
            />
          </Tooltip>
        )}
      </article>,
    )
    groupsByPlatform.set(key, rows)
  }
  if (book) {
    for (const r of filtered)
      if (r.content.tool === 'cookbook') groupCommand('items/' + r.id, r.title, r.content, r)
    if (scope === 'All')
      for (const [key, r] of starter) groupCommand('cookbook/' + key, r.title, r.command)
  }
  const visiblePlatforms = platforms.filter(
    (label) => (!platform || platform === label) && groupsByPlatform.has(platformKey(label)),
  )
  const pageSize = 12
  const total = book
    ? visiblePlatforms.reduce((sum, label) => sum + groupsByPlatform.get(platformKey(label))!.length, 0)
    : filtered.length
  const page = Math.min(url.page, Math.ceil(total / pageSize) || 1)
  const startIndex = (page - 1) * pageSize
  const pagination = (
    <Pagination
      hideOnSinglePage
      showSizeChanger={false}
      pageSize={pageSize}
      current={page}
      total={total}
      onChange={url.go}
    />
  )
  let offset = 0
  const pageGroups = visiblePlatforms
    .map((label) => {
      const key = platformKey(label)
      const group = groupsByPlatform.get(key)!
      const rows = group.slice(
        Math.max(0, startIndex - offset),
        Math.max(0, startIndex + pageSize - offset),
      )
      offset += group.length
      return { key, label, rows }
    })
    .filter((group) => group.rows.length)
  function platformNav(label: string) {
    const key = platformKey(label)
    const Icon = label ? (platformIcons.get(key) ?? Terminal) : Layers
    const count = label
      ? (groupsByPlatform.get(key)?.length ?? 0)
      : filtered.length + (scope === 'All' ? starter.length : 0)
    return (
      <button
        key={label}
        type="button"
        aria-pressed={platform === label}
        onClick={() => selectPlatform(label)}
      >
        <Icon />
        <span>{label || 'All platforms'}</span>
        <small>{countText(count)}</small>
      </button>
    )
  }
  const actions = item && (
    <div className="row labButtons">
      <Tooltip title="Copy link">
        <Button
          icon={<Link2 />}
          aria-label="Copy link"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(`${location.origin}/labs/items/${item.id}`)
              message.success('Link copied')
            } catch {
              message.error('Copy the page URL from the address bar.')
            }
          }}
        />
      </Tooltip>
      {own && (
        <>
          {item.version > 1 && (
            <Button icon={<History />} aria-label="Version history" onClick={() => showHistory(true)}>
              {!mobile && 'History'}
            </Button>
          )}
          <Popconfirm
            title={item.archived ? 'Restore this item?' : 'Archive this item?'}
            onConfirm={() => archive(item)}
          >
            <Button
              icon={item.archived ? <ArchiveRestore /> : <Archive />}
              aria-label={item.archived ? 'Restore' : 'Archive'}
            >
              {!mobile && (item.archived ? 'Restore' : 'Archive')}
            </Button>
          </Popconfirm>
        </>
      )}
    </div>
  )
  const detail = (
    <>
      {item && (
        <div className="labMeta">
          <div className="row labButtons">
            {item.archived && <Tag>Archived</Tag>}
            <strong>{name(item.owner)}</strong>
            <Audience item={item} />
            <time dateTime={item.updatedAt}>{fmt(item.updatedAt)}</time>
            <Tag color="purple">v{item.version}</Tag>
            {item.tags.map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </div>
          {item.notes && <p className="copy">{item.notes}</p>}
          <References links={item.links} entries={entries} />
        </div>
      )}
      <Suspense fallback={preview ? <DrawerLoader /> : <Loading />}>
        {content?.tool === 'cookbook' ? (
          <Cookbook
            key={id}
            command={content}
            own={own && !item?.archived}
            save={(copy) => start(content, copy)}
          />
        ) : tool && tool !== 'cookbook' ? (
          <Sizing
            key={item?.version}
            tool={tool}
            title={item?.title}
            initial={content}
            own={own && !item?.archived}
            save={(v, copy) => start(v, copy)}
          />
        ) : (
          (preview || (!home && !book && !catalog)) &&
          (library.isPending ? (
            preview ? (
              <DrawerLoader />
            ) : (
              <Loading />
            )
          ) : (
            <EmptyWork icon={LockKeyhole} title="Item unavailable">
              <Link to="/labs">Return to Engineering Labs</Link>
            </EmptyWork>
          ))
        )}
      </Suspense>
    </>
  )
  return (
    <section className={book ? 'page labs cookbookPage' : home ? 'page labs labHome' : 'page labs'}>
      <header className={mobile ? 'toolbar' : 'workOrbit deskBanner labBanner'}>
        {!home && (
          <Link
            to={withLink(book ? '/labs' : back)}
            aria-label="Back"
            className="labBack"
            onClick={(e) => {
              if (!locationEntry.state?.fromLabList || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
                return
              e.preventDefault()
              navigate(-1)
            }}
          >
            <ArrowLeft />
          </Link>
        )}
        <div className={mobile ? undefined : 'orbitTitle'}>
          {!mobile && <img src={book ? '/orbi-logbook.svg' : '/orbi-survey.svg'} alt="" />}
          <h1>{book ? 'Command Cookbook' : home ? 'Engineering Labs' : heading}</h1>
        </div>
        <div className="spacer" />
        {!preview && actions}
        {!preview && tool && !recipe && star(item?.id ?? tool, heading)}
        {book && star('cookbook', heading)}
        {book && (
          <Button type="primary" icon={<Plus />} onClick={() => start(blankCommand)}>
            New command
          </Button>
        )}
      </header>
      {(home || catalog || book) && (
        <div className="toolbar labSearch">
          <Input
            value={query}
            prefix={<Search />}
            aria-label="Search Engineering Labs"
            placeholder={
              book ? 'Search commands, platforms and tags' : 'Search tools, saved work and tags'
            }
            allowClear
            onChange={(e) => search(e.target.value)}
          />
          {book && mobile && (
            <Select
              aria-label="Platform or vendor"
              placeholder="All platforms"
              allowClear
              options={options(platforms)}
              value={platform || undefined}
              onChange={selectPlatform}
            />
          )}
          {book && (
            <Select
              aria-label="Command collection"
              options={scopes.map((value) => ({
                value,
                label: value === 'All' ? 'All commands' : value,
              }))}
              value={scope}
              onChange={choose}
            />
          )}
        </div>
      )}
      <div className="labScroll" ref={scroll}>
        {linked && (
          <div className="row labContext">
            <Link2 />
            <span>
              Linked to <Link to={linked.href}>{referenceName(data, linked)}</Link>
            </span>
            <div className="spacer" />
            {home && !!available.length && (
              <Button icon={<Plus />} onClick={() => showLinks(true)}>
                Link existing work
              </Button>
            )}
            <Button type="link" onClick={() => url.update({ linked: undefined, page: undefined })}>
              Clear
            </Button>
          </div>
        )}
        {linked && linking && (
          <Drawer
            open
            title="Link existing work"
            onClose={() => showLinks(false)}
            size={mobile ? '100%' : drawerSize.preview}
          >
            <p>Select one of your items, then review its links and visibility before saving.</p>
            <div className="projectChoices">
              {available.map((r) => (
                <Button
                  key={r.id}
                  onClick={() => {
                    showLinks(false)
                    start(r.content, false, r)
                  }}
                >
                  <Link2 />
                  <span>
                    {r.title}
                    <small>{toolName(r.content.tool)}</small>
                  </span>
                </Button>
              ))}
            </div>
          </Drawer>
        )}
        {favorites.error && <Retry error={favorites.error} retry={favorites.refetch} />}
        {library.error && <Retry error={library.error} retry={library.refetch} />}
        {home && !!destinations.length && (
          <nav className="labDestinations" aria-label="Engineering Labs tools">
            {destinations.map((app) => (
              <article key={app.id} data-app={app.id}>
                <Link
                  to={app.linkable ? withLink(`/labs/${app.id}`) : `/labs/${app.id}`}
                  state={{ fromLabList: true }}
                >
                  <img src={`/${app.image}.svg`} alt="" />
                  <span>
                    <strong>{app.title}</strong>
                    <small>{summaries[app.id]}</small>
                  </span>
                  <ArrowRight />
                </Link>
                {star(app.id, app.title)}
              </article>
            ))}
          </nav>
        )}
        {home && !term && !!pinned.length && (
          <section className="labCatalog">
            <h2>Favorite calculators</h2>
            <div className="labTools">{pinned.map(toolCard)}</div>
          </section>
        )}
        {catalog && !term && (
          <section className="labPicks">
            <div className="labCategories">
              {categories.map((label) => {
                const Icon = icons[label] ?? (label === 'All' ? Calculator : Star)
                return (
                  <button
                    type="button"
                    key={label}
                    aria-pressed={category === label}
                    onClick={() => changeCategory(label)}
                  >
                    <Icon />
                    {label}
                  </button>
                )
              })}
            </div>
            {category === 'Quick picks' && <div className="labTools">{picks.map(toolCard)}</div>}
          </section>
        )}
        {(home || catalog || book) && (
          <>
            {(catalog || (home && term)) &&
              groups.map((group) => {
                if (catalog && !term && category !== 'All' && category !== group) return null
                const list = tools.filter((k) => calculators[k].group === group)
                return list.length ? (
                  <section key={group} className="labCatalog">
                    <h2>{group}</h2>
                    <div className="labTools">{list.map(toolCard)}</div>
                  </section>
                ) : null
              })}
            {book ? (
              library.isPending ? (
                <Loading compact />
              ) : (
                <div className="recipeLibrary">
                  {!mobile && (
                    <nav aria-label="Platforms">
                      {platformNav('')}
                      {platforms.map(platformNav)}
                    </nav>
                  )}
                  <div className="recipeList" key={`${platform}:${page}:${scope}`}>
                    {pageGroups.map(({ label, key, rows }) => {
                      const Icon = platformIcons.get(key) ?? Terminal
                      return (
                        <section key={key}>
                          <h2>
                            <Icon />
                            {label}
                          </h2>
                          {rows}
                        </section>
                      )
                    })}
                    {!visiblePlatforms.length && (
                      <EmptyWork icon={Terminal} title="No matching commands" />
                    )}
                    {pagination}
                  </div>
                </div>
              )
            ) : (
              <section className="surface flush labLibrary">
                <div className="row labHeading">
                  <h2>{catalog ? 'Saved calculations' : 'Saved work'}</h2>
                  {team && scope === 'Team' && (
                    <span className="muted">
                      <Users /> {team.name}
                    </span>
                  )}
                  <div className="spacer" />
                  {mobile ? (
                    <Select
                      aria-label="Show saved work"
                      options={scopes.map((value) => ({ value, label: value }))}
                      value={scope}
                      onChange={choose}
                    />
                  ) : (
                    <Segmented
                      aria-label="Show saved work"
                      options={scopes}
                      value={scope}
                      onChange={choose}
                    />
                  )}
                </div>
                {library.isPending ? (
                  <Loading compact />
                ) : !filtered.length ? (
                  <EmptyWork
                    icon={scope === 'Team' ? Users : Calculator}
                    title={
                      term
                        ? 'No matching saved work'
                        : scope === 'Team' || scope === 'Workspace'
                          ? 'No shared work yet'
                          : scope === 'Favorites'
                            ? 'No favorites yet'
                            : scope === 'Archived'
                              ? 'No archived items'
                              : 'No saved work yet'
                    }
                  >
                    {scope === 'Team'
                      ? `Choose “My team · ${team?.name}” when saving a calculation or command.`
                      : scope === 'Workspace'
                        ? 'Choose “All workspace members” when saving a calculation or command.'
                        : scope === 'Favorites'
                          ? 'Star a saved item to find it here.'
                          : linked
                            ? 'Save a calculation or command here to link it to this record.'
                            : scope === 'Archived' || term
                              ? null
                              : 'Save a calculation or command to find it here.'}
                  </EmptyWork>
                ) : (
                  filtered.slice(startIndex, startIndex + pageSize).map(savedRow)
                )}
                {pagination}
              </section>
            )}
            {home && term && !!starter.length && (
              <section className="labCatalog">
                <h2>Starter commands</h2>
                <div className="labTools">{starter.map(starterCard)}</div>
              </section>
            )}
          </>
        )}
        {!preview && detail}
      </div>
      {preview ? (
        <Drawer
          open
          size={mobile ? '100%' : drawerSize.preview}
          title={heading}
          onClose={() => url.update({ command: undefined }, true)}
          extra={item && star(item.id, heading)}
        >
          <div className="commandPreview">
            {actions}
            {detail}
          </div>
        </Drawer>
      ) : null}
      {history && item && own && (
        <Versions
          item={item}
          close={() => showHistory(false)}
          copy={(row) => {
            showHistory(false)
            start(row.content, true, row)
          }}
        />
      )}
      {draft && (
        <Editor
          draft={draft}
          entries={entries}
          close={() => edit(undefined)}
          onCreatedCommand={
            home || book ? (id) => url.update({ command: 'items/' + id }, !!preview) : undefined
          }
        />
      )}
    </section>
  )
}
