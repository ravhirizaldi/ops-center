import { calculatorKeys, calculators, kinds, labels, type Data, type Kind, type Row } from '@ops/shared'
import {
  labApps,
  directoryTabs,
  directoryPath,
  milestonePath,
  settingsSections,
  labScopes,
} from './navigation'
import { recipes } from './labRecipes'
import { api, titleOf, type Ops } from './store'
import { z } from 'zod'

const hits = z.array(
  z.object({
    kind: z.enum(['document', 'renewal', 'activity', 'attachment', 'comment', 'lab']),
    id: z.uuid(),
    label: z.string(),
    detail: z.string(),
    project: z.string().nullable(),
    locked: z.coerce.boolean(),
    page: z.int(),
  }),
)
export async function searchMore(query: string) {
  const rows = hits.parse(await api('search?labs=1&q=' + encodeURIComponent(query)))
  return rows.map(({ kind, id, label, detail, project, locked, page }) => {
    const type = {
      lab: 'Engineering Labs',
      document: locked ? 'Locked document' : 'Document',
      renewal: 'Renewal',
      activity: 'Daily activity',
      attachment: 'Attachment',
      comment: 'Comment',
    }[kind]
    let path: string
    if (kind === 'lab') path = `/labs/items/${id}`
    else if (kind === 'renewal') path = `/renewals/${id}`
    else if (kind === 'activity') path = `/team-activities?date=${detail}&activity=${id}`
    else if (kind === 'document')
      path = `/projects/${project}?tab=documents&target=${id}${locked ? '' : `&file=${id}`}`
    else if (kind === 'comment')
      path = `/${project}?tab=${project?.startsWith('schedules/') ? 'discussion' : 'comments'}&page=${page}`
    else if (project?.startsWith('team-activities?')) path = `/${project}&file=${id}`
    else
      path = `/${project}?tab=${project?.startsWith('renewals/') ? 'documents' : `files&page=${page}`}&file=${id}`
    return { label: `${type} · ${label}`, detail, path }
  })
}

const compact = (value: string) => value.toLowerCase().replace(/[.\s/_#-]+/g, '')

export function searchMenus(query: string, { admin, phone, me, data }: Ops) {
  if (phone) return []
  const terms = query.split(/\s+/).map(compact).filter(Boolean)
  if (!terms.length) return []
  const results: { label: string; detail: string; path: string; rank: number }[] = []
  function add(label: string, path: string, detail: string, keywords = '') {
    const title = compact(label)
    const fields = [title, compact(detail), compact(keywords)]
    if (terms.every((t) => fields.some((f) => f.includes(t))))
      results.push({
        label,
        path,
        detail,
        rank: title === compact(query) ? 0 : terms.every((t) => title.includes(t)) ? 1 : 2,
      })
  }
  for (const tab of directoryTabs) {
    if (tab === 'teams' && !admin) continue
    add(tab[0].toUpperCase() + tab.slice(1), directoryPath(tab), 'Directory', labels[tab])
  }
  add('My tasks', '/tasks?scope=Mine', 'Tasks', 'Mine')
  add('Team tasks', '/tasks?scope=Team', 'Tasks')
  add('Recurring services', '/projects?model=Recurring+service', 'Projects & services')
  add('Events', '/schedules?calendar=listWeek&layer=Events', 'Calendar', 'Meetings schedule agenda')
  for (const view of ['Table', 'Calendar'])
    add(`Task ${view.toLowerCase()}`, `/tasks?view=${view}`, 'Tasks')
  for (const view of ['Table', 'Grid'])
    add(`Project ${view.toLowerCase()}`, `/projects?view=${view}`, 'Projects & services')
  for (const view of ['Records', 'Calendar'])
    add(`Renewal ${view.toLowerCase()}`, `/renewals?view=${view}`, 'Renewal Tracker')
  add('Notifications', '/notifications', 'Workspace', 'Inbox')
  add('Unread notifications', '/notifications?filter=Unread', 'Inbox')
  add('Mentions', '/notifications?filter=Mentions', 'Inbox')
  add(
    'Change log',
    admin ? '/administration?tab=changes' : '/activity',
    admin ? 'Administration' : 'Workspace',
    'Activity',
  )
  if (admin) {
    add('System', '/administration?tab=info', 'Administration')
    add('Android devices & approvals', '/administration?tab=devices', 'Administration')
    add('Audit log', '/administration?tab=audit', 'Administration')
  }
  for (const [id, label] of Object.entries(settingsSections))
    if (admin || id === 'personal')
      add(
        `${label} settings`,
        `/settings#${id}`,
        'Settings',
        id === 'personal' ? 'Dark mode theme preferences' : '',
      )
  for (const app of labApps) add(app.title, `/labs/${app.id}`, 'Engineering Labs', app.keywords)
  const team = data.teams.some((t) => t.id === me.team && !t.archived)
  for (const scope of labScopes(team))
    add(`${scope} · Saved work`, `/labs?scope=${scope}`, 'Engineering Labs', 'calculations commands')
  for (const group of new Set(calculatorKeys.map((k) => calculators[k].group)))
    add(group, `/labs/calculators?q=${encodeURIComponent(group)}`, 'Engineering calculators', 'Labs')
  for (const key of calculatorKeys) {
    const spec = calculators[key]
    add(
      spec.name,
      `/labs/calculators/${key}`,
      `Engineering Labs · ${spec.group}`,
      `calculator ${key} ${spec.hint}`,
    )
  }
  for (const [key, { title, command }] of Object.entries(recipes))
    add(title, `/labs/cookbook/${key}`, `Command Cookbook · ${command.platform}`, command.code)
  return results.sort((a, b) => a.rank - b.rank)
}

export function searchRecords(data: Data, query: string, open: (kind: Kind, id: string) => void) {
  const terms = query.split(/\s+/).map(compact).filter(Boolean)
  const needle = compact(query)
  if (!needle) return []
  const names = new Map<string, string>()
  for (const kind of kinds) for (const r of data[kind]) names.set(r.id, titleOf(r))
  const results: { label: string; detail: string; rank: number; path: string; action: () => void }[] = []
  for (const kind of kinds)
    for (const row of data[kind]) {
      const r: Row = row
      const type = r.deliveryModel === 'Recurring service' ? 'Recurring service' : labels[kind]
      const label = `${type} · ${titleOf(r)}${r.code ? ' · ' + r.code : ''}${r.archived ? ' · Archived' : ''}`
      const refs = [
        ['PO', r.poNumber],
        ['Quotation', r.quotationNumber],
      ].flatMap(([key, value]) => {
        if (!value) return []
        const number = compact(value)
        const aliases = key === 'PO' ? ['po', 'purchaseorder'] : ['quot', 'quote', 'quotation']
        const match = number.includes(needle) || aliases.some((a) => (a + number).includes(needle))
        return [
          {
            text: `${key} ${value}`,
            match,
            exact: number === needle || aliases.some((a) => a + number === needle),
            aliases,
          },
        ]
      })
      const fields: string[] = []
      for (const [key, value] of Object.entries(r)) {
        if (['id', 'version', 'avatar'].includes(key)) continue
        for (const v of Array.isArray(value) ? value : [value]) {
          if (typeof v === 'string' && v) fields.push(names.get(v) ?? v)
          else if (typeof v === 'number') fields.push(String(v))
          else if (v && typeof v === 'object' && 'label' in v) fields.push(v.label)
        }
      }
      const title = compact(label)
      const ref = refs.find((x) => x.match)
      const haystack = [title, ...refs.flatMap((x) => x.aliases), ...fields.map(compact)].join(' ')
      if (!ref && !terms.every((term) => haystack.includes(term))) continue
      const rank =
        refs.some((x) => x.exact) || compact(r.code ?? '') === needle
          ? 0
          : ref
            ? 1
            : title.includes(needle)
              ? 2
              : 3
      results.push({
        path: kind === 'milestones' ? milestonePath(r.project, r.id) : `/${kind}/${r.id}`,
        label,
        rank: rank + (r.archived ? 4 : 0),
        detail:
          ref?.text ??
          (refs.length
            ? refs.map((x) => x.text).join(' · ')
            : r.client || names.get(r.project ?? '') || r.start || ''),
        action: () => open(kind, r.id),
      })
    }
  return results.sort((a, b) => a.rank - b.rank)
}
