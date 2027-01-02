import { useSearchParams } from 'react-router'
import { demoHostname } from '@ops/shared'
import { z } from 'zod'
import type { TableProps } from 'antd'

type Changes = Record<string, string | number | undefined>

// A phone can cross the tablet breakpoint in landscape.
export const phoneDevice = /iPhone|iPod|Android.+Mobile/i.test(navigator.userAgent)
export const desktopSSH =
  !phoneDevice &&
  !/iPad|Android/i.test(navigator.userAgent) &&
  !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) &&
  location.hostname !== demoHostname
export const labApps = (
  [
    {
      id: 'cookbook',
      title: 'Command Cookbook',
      image: 'lab-console',
      keywords: 'commands runbooks',
      linkable: true,
      desktopOnly: false,
    },
    {
      id: 'calculators',
      title: 'Calculators',
      image: 'lab-tools',
      keywords: 'engineering calculators tools',
      linkable: true,
      desktopOnly: false,
    },
    {
      id: 'ssh',
      title: 'SSH Console',
      image: 'lab-ssh',
      keywords: 'terminal hosts keys connections',
      linkable: false,
      desktopOnly: true,
    },
  ] as const
).filter((app) => !app.desktopOnly || desktopSSH)
export const directoryTabs = ['users', 'teams', 'clients', 'upstreams'] as const
export const directoryPath = (tab = 'users') => `/directory?tab=${tab}`
export const milestonePath = (project?: string | null, id?: string) =>
  project ? `/projects/${project}?tab=milestones${id ? `&milestone=${id}` : ''}` : '/projects'
export const labScopes = (team: boolean) => [
  'Mine',
  ...(team ? ['Team'] : []),
  'Workspace',
  'Favorites',
  'Archived',
]
export const settingsSections = {
  personal: 'Personal preferences',
  workspace: 'Workspace',
  schedule: 'Work schedule',
  activities: 'Activities & standby',
  projects: 'Projects & alerts',
  renewals: 'Renewal Tracker',
  access: 'Files & access',
}

export function usePageURL(prefix = '') {
  const [raw, set] = useSearchParams()
  const params = prefix
    ? new URLSearchParams(
        [...raw].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]),
      )
    : raw
  function update(changes: Changes, replace = false) {
    const next = new URLSearchParams(raw)
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === '') next.delete(prefix + key)
      else next.set(prefix + key, String(value))
    }
    if (next.toString() !== raw.toString()) set(next, { replace })
  }
  function field(key: string, fallback = '', choices?: readonly string[]) {
    const value = params.get(key)
    return [
      value && (!choices || choices.includes(value)) ? value : fallback,
      (v: string | undefined) =>
        update(
          { [key]: v, ...(key === 'activity' || key === 'review' ? {} : { page: undefined }) },
          key === 'q',
        ),
    ] as const
  }
  function date(key: string, fallback: string) {
    return z.iso.date().safeParse(params.get(key)).data ?? fallback
  }
  function number(key: string, fallback = 1) {
    const n = Number(params.get(key))
    return Number.isInteger(n) && n > 0 && n <= 100000 ? n : fallback
  }
  return {
    params,
    update,
    field,
    date,
    number,
    page: number('page'),
    go: (page: number) => update({ page }),
    tab: (keys: string[], fallback = keys[0]) => ({
      activeKey: keys.find((k) => k.toLowerCase() === params.get('tab')) ?? fallback,
      onChange: (k: string) => set({ tab: k.toLowerCase() }),
      destroyOnHidden: true,
    }),
    file: params.get('file'),
    preview: (file?: string) =>
      update(
        { file, sheet: undefined, zoom: undefined, fit: undefined, info: undefined, wide: undefined },
        !file,
      ),
  }
}

export function useTableURL<T extends object>(prefix = '', scope = '') {
  const { params, update, number } = usePageURL(scope)
  const sort = prefix + 'sort',
    page = prefix + 'page'
  const onChange: NonNullable<TableProps<T>['onChange']> = (p, _, s) => {
    const first = Array.isArray(s) ? s[0] : s
    update({
      [page]: p.current,
      size: p.pageSize,
      [sort]: first?.order ? `${first.columnKey}:${first.order}` : undefined,
    })
  }
  function order(key: string) {
    const value = params.get(sort)
    return value === key + ':ascend'
      ? ('ascend' as const)
      : value === key + ':descend'
        ? ('descend' as const)
        : null
  }
  return { onChange, order, current: number(page), size: Math.min(100, number('size', 25)) }
}
