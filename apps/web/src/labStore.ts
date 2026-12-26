import {
  labEntry,
  calculators,
  kinds,
  labels,
  type Data,
  type LabEntry,
  type LabLink,
} from '@ops/shared'
import { z } from 'zod'
import { api, titleOf } from './store'

const result = z.object({ items: z.array(labEntry), more: z.boolean() })
export const labNumber = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 20 })
export async function loadLabs(path = 'labs') {
  const rows: LabEntry[] = []
  for (let page = 1; ; page++) {
    const data = result.parse(await api(`${path}?limit=50&page=${page}`))
    rows.push(...data.items)
    if (!data.more) return rows
  }
}
export const toolName = (tool: LabEntry['content']['tool']) =>
  tool === 'cookbook' ? 'Command Cookbook' : calculators[tool].name
export function referenceName(data: Data, { href, label }: LabLink) {
  const [, kind, id] = href.split(/[/?]/)
  const k = kinds.find((v) => v === kind)
  const row = k && data[k].find((r) => r.id === id)
  if (k && row && !href.includes('?')) return `${labels[k]} · ${titleOf(row)}`
  if (label) return label
  if (kind === 'renewals' && id) return `Renewal · ${id.slice(0, 8)}`
  if (kind === 'team-activities')
    return `Activity · ${new URLSearchParams(href.split('?')[1]).get('date') ?? ''}`
  return href
}
export type EditorDraft = {
  original?: LabEntry
  values: Pick<LabEntry, 'title' | 'tags' | 'notes' | 'links' | 'team' | 'content'>
}
export const blankCommand: LabEntry['content'] = {
  tool: 'cookbook',
  platform: 'Linux',
  impact: 'Read-only',
  code: '',
  expected: '',
}
