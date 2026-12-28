import { defaults, settingsSchema } from '@ops/shared'
import type { Ctx } from './core'

// Public branding must never resolve a project file, an old logo or a supplied file ID.
export async function branding(db: D1Database) {
  const row = await db
    .prepare(
      `SELECT
    (SELECT json_extract(value,'$') FROM app_settings WHERE key='appName' AND json_valid(value)) AS name,
    (SELECT a.id FROM app_settings s JOIN attachments a ON a.id=CASE WHEN json_valid(s.value) THEN json_extract(s.value,'$') END
     WHERE s.key='logo' AND a.branding=1 AND a.deleted=0 AND a.mime='image/png') AS logo`,
    )
    .first<{ name: string | null; logo: string | null }>()
  return {
    appName: settingsSchema.shape.appName.safeParse(row?.name).data ?? defaults.appName,
    logo: row?.logo ?? '',
  }
}

export async function brandIcon(c: Ctx) {
  const { logo } = await branding(c.env.DB)
  const file = logo && (await c.env.FILES.get(logo))
  if (!file) return c.redirect('/icon-512.png')
  return new Response(file.body, { headers: { 'Content-Type': 'image/png' } })
}

export async function manifest(c: Ctx) {
  const { appName, logo } = await branding(c.env.DB)
  return new Response(
    JSON.stringify({
      id: '/',
      name: appName,
      short_name: appName,
      start_url: '/',
      scope: '/',
      display: 'standalone',
      background_color: '#f7f6fc',
      theme_color: '#5941b1',
      icons: logo
        ? [{ src: `/api/brand/icon.png?v=${logo}`, sizes: '384x384', type: 'image/png' }]
        : [192, 512].map((size) => ({
            src: `/icon-${size}.png`,
            sizes: `${size}x${size}`,
            type: 'image/png',
          })),
      shortcuts: [
        { name: 'Daily', url: '/daily' },
        { name: 'Events', url: '/schedules?view=Table' },
        { name: 'Tasks', url: '/mine' },
        { name: 'On duty', url: '/duty' },
        { name: 'Schedule', url: '/schedules' },
      ],
    }),
    { headers: { 'Content-Type': 'application/manifest+json' } },
  )
}
