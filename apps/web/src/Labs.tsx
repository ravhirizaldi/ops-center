import { countText } from './Count'
import { lazy, Suspense, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Drawer, Input, Pagination, Segmented, Tag, Tooltip } from 'antd'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BatteryCharging,
  BookOpen,
  Building2,
  Calculator,
  Cable,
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
  type LabEntry,
  type LabLink,
} from '@ops/shared'
import { labScopes, usePageURL } from './navigation'
import { api, options, useOps } from './store'
import { EmptyWork, Loading, Retry, useFeedback } from './Feedback'
import { Popconfirm, Select } from './Pickers'
import { blankCommand, labNumber, loadLabs, referenceName, toolName, type EditorDraft } from './labStore'
import { recipes } from './labRecipes'
import './labs.css'

const Editor = lazy(() => import('./LabEditor'))
const Sizing = lazy(() => import('./LabCalculator'))
const Cookbook = lazy(() => import('./LabCommand'))
const featured: CalculatorKey[] = ['raid', 'bandwidth', 'backup', 'virtualization']
const icons: Record<string, LucideIcon> = {
  raid: HardDrive,
  backup: DatabaseBackup,
  bandwidth: Cable,
  virtualization: Server,
  cookbook: BookOpen,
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
    <Drawer open size={mobile ? '100%' : 520} title="Version history" onClose={close}>
      {versions.error ? (
        <Retry error={versions.error} retry={versions.refetch} />
      ) : !versions.data ? (
        <Loading />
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
                <p className="copy">{row.content.expected}</p>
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
  const cache = useQueryClient()
  const starKey = ['lab-stars', me.id]
  const favorites = useQuery({
    queryKey: starKey,
    queryFn: async () => z.array(labTarget).parse(await api('labs/stars')),
  })
  const stars = new Set<string>(favorites.data)
  const toggle = useMutation({
    mutationFn: async (target: string) =>
      z.array(labTarget).parse(await api('labs/stars', 'PUT', { target, starred: !stars.has(target) })),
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
  const [section, id] = path.split('/')
  const item = section === 'items' ? entries.find((e) => e.id === id) : undefined
  const recipe = section === 'cookbook' && Object.hasOwn(recipes, id) ? recipes[id] : undefined
  const content = item?.content ?? recipe?.command
  const tool =
    content?.tool ?? (section === 'calculators' ? calculatorKey.safeParse(id).data : undefined)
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
  function toolCard(k: CalculatorKey | 'cookbook') {
    const title = toolName(k)
    const spec = k === 'cookbook' ? null : calculators[k]
    const Icon = icons[k] ?? icons[spec?.group ?? ''] ?? Calculator
    return (
      <article key={k} className="labTool">
        <Link to={withLink(k === 'cookbook' ? '/labs/cookbook' : `/labs/calculators/${k}`)}>
          <Icon aria-hidden />
          <span>
            <strong>{title}</strong>
            <small>{spec?.hint ?? 'Reusable commands and runbooks'}</small>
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
  const platforms = [
    ...new Set([
      ...Object.values(recipes).map((r) => r.command.platform),
      ...entries.flatMap((r) => (r.content.tool === 'cookbook' ? [r.content.platform] : [])),
    ]),
  ].sort()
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
      (!book || !platform || (r.content.tool === 'cookbook' && r.content.platform === platform)) &&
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
  const page = Math.min(url.page, Math.ceil(filtered.length / 12) || 1)
  const top = home && !term ? (['cookbook', ...featured] as const) : []
  const pinned =
    home && !term ? (['cookbook', ...calculatorKeys] as const).filter((k) => stars.has(k)) : []
  const starter = Object.entries(recipes).filter(
    ([, r]) =>
      (!book || !platform || r.command.platform === platform) &&
      matches(r.title, r.command.platform, r.command.code),
  )
  async function archive(entry: LabEntry) {
    const keepTeam = entry.team === team?.id ? entry.team : null
    await run(
      () => api(`labs/${entry.id}`, 'PUT', { ...entry, team: keepTeam, archived: !entry.archived }),
      entry.archived ? 'Restored' : 'Archived',
    ).catch(() => null)
  }
  return (
    <section className="page labs">
      <header className="toolbar">
        {!home && (
          <Link to={withLink(back)} aria-label="Back" className="labBack">
            <ArrowLeft />
          </Link>
        )}
        <h1>{heading}</h1>
        {tool && !recipe && star(item?.id ?? tool, heading)}
        {book && star('cookbook', heading)}
        <div className="spacer" />
        {item && (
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
        )}
        {item && own && (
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
        {(home || book) && (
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
          {book && (
            <Select
              aria-label="Platform or vendor"
              placeholder="All platforms"
              allowClear
              options={options(platforms)}
              value={platform || undefined}
              onChange={selectPlatform}
            />
          )}
          {!home && <Link to={withLink('/labs')}>All tools</Link>}
          {catalog && <Link to={withLink('/labs/cookbook')}>Cookbook</Link>}
          {!catalog && (
            <Link to={withLink('/labs/calculators')}>
              All calculators <ArrowRight />
            </Link>
          )}
        </div>
      )}
      <div className="labScroll">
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
            size={mobile ? '100%' : 480}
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
        {home && !term && (
          <>
            {!!pinned.length && (
              <section>
                <h2>Favorite tools</h2>
                <div className="labTools">{pinned.map(toolCard)}</div>
              </section>
            )}
            {top.some((k) => !stars.has(k)) && (
              <section>
                <h2>Engineering tools</h2>
                <div className="labTools">{top.filter((k) => !stars.has(k)).map(toolCard)}</div>
              </section>
            )}
          </>
        )}
        {(home || catalog || book) && (
          <>
            {(catalog || (home && term)) &&
              groups.map((group) => {
                const list = tools.filter((k) => calculators[k].group === group)
                return list.length ? (
                  <section key={group}>
                    <h2>{group}</h2>
                    <div className="labTools">{list.map(toolCard)}</div>
                  </section>
                ) : null
              })}
            {home && term && matches('Command Cookbook commands runbooks') && (
              <div className="labTools">{toolCard('cookbook')}</div>
            )}
            <section className="surface flush labLibrary">
              <div className="row labHeading">
                <h2>{book ? 'Saved commands' : catalog ? 'Saved calculations' : 'Saved work'}</h2>
                {team && (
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
                <Loading rows={3} />
              ) : !filtered.length ? (
                <EmptyWork
                  icon={scope === 'Team' ? Users : book ? Terminal : Calculator}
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
                            : 'Save a calculation or add a command to start your library.'}
                </EmptyWork>
              ) : (
                filtered.slice((page - 1) * 12, page * 12).map((r) => {
                  const Icon = r.content.tool === 'cookbook' ? Terminal : Calculator
                  return (
                    <article className="labRow" key={r.id}>
                      <Link to={withLink(`/labs/items/${r.id}`)}>
                        <Icon />
                        <span>
                          <strong>{r.title}</strong>
                          <small>
                            {r.content.tool === 'cookbook'
                              ? `${r.content.platform} · ${r.content.impact}`
                              : toolName(r.content.tool)}
                            {r.tags.length ? ' · ' + r.tags.join(', ') : ''}
                            {r.links.length ? ` · ${countText(r.links.length)} linked` : ''}
                          </small>
                        </span>
                        <span className="labByline">
                          <Audience item={r} />
                          <small>
                            {name(r.owner)} · {fmt(r.updatedAt, 'date')}
                          </small>
                        </span>
                      </Link>
                      {star(r.id, r.title)}
                    </article>
                  )
                })
              )}
              <Pagination
                hideOnSinglePage
                showSizeChanger={false}
                pageSize={12}
                current={page}
                total={filtered.length}
                onChange={url.go}
              />
            </section>
            {(book || (home && term)) && !!starter.length && (
              <section>
                <h2>Starter commands</h2>
                <div className="labTools">
                  {starter.map(([key, r]) => (
                    <article className="labTool" key={key}>
                      <Link to={withLink(`/labs/cookbook/${key}`)}>
                        <Terminal />
                        <span>
                          <strong>{r.title}</strong>
                          <small>{r.command.platform}</small>
                        </span>
                        <ChevronRight />
                      </Link>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
        {item && (
          <div className="labMeta">
            <div className="row labButtons">
              {item.archived && <Tag>Archived</Tag>}
              <strong>{name(item.owner)}</strong>
              <span>
                <Audience item={item} /> · {fmt(item.updatedAt)} · v{item.version}
              </span>
              {item.tags.map((t) => (
                <Tag key={t}>{t}</Tag>
              ))}
            </div>
            {item.notes && <p className="copy">{item.notes}</p>}
            <References links={item.links} entries={entries} />
          </div>
        )}
        <Suspense fallback={<Loading />}>
          {content?.tool === 'cookbook' ? (
            <Cookbook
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
            !home &&
            !book &&
            !catalog &&
            (library.isPending ? (
              <Loading />
            ) : (
              <EmptyWork icon={LockKeyhole} title="Item unavailable">
                <Link to="/labs">Return to Engineering Labs</Link>
              </EmptyWork>
            ))
          )}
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
          {draft && <Editor draft={draft} entries={entries} close={() => edit(undefined)} />}
        </Suspense>
      </div>
    </section>
  )
}
