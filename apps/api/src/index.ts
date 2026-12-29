import { DurableObject } from 'cloudflare:workers'
import { workspaceTitle } from '@ops/shared'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { ZodError } from 'zod'
import { authenticate, changePassword, devices, editProfile, logout, signIn } from './auth'
import { phoneChallenge, pager, verifyRequest } from './android'
import { androidPush, sendFirebase } from './firebase'
import { drill, drills } from './drills'
import { fail, log, throttled, updateConfig, uuid, type Bind } from './core'
import { kind, list, read, save, snapshot, moveProject, promoteClient } from './records'
import {
  activity,
  chooseAvatar,
  comment,
  details,
  file,
  inbox,
  mark,
  projectCounts,
  upload,
} from './collaboration'
import { eventTick, renewalTick, runJobs } from './jobs'
import {
  alertDetails,
  alertTick,
  changeAlert,
  listAlerts,
  receiveAlert,
  telegramCallback,
} from './alerts'
import { alertContacts, alertSettings, changeSource } from './alertConfig'
import { listRenewals, renewalDetails, saveRenewal, uploadRenewal } from './renewals'
import { documents, updateDocument, versions } from './documents'
import { search } from './search'
import { labHistory, labStars, listLabs, saveLab } from './labs'
import { branding, brandIcon, manifest } from './branding'
import { accessInfo, changeAccess, requestAccess, decideAccess } from './documentAccess'
import { dailyList, saveDaily, removeDaily } from './daily'
import { dayReports, system } from './reports'
import { createKeys, deliverPush, generatePushKeys, pushKeys, pushSettings } from './push'

export class Workspace extends DurableObject<Env> {
  async pushPublicKey() {
    return (await pushKeys(this.env, this.ctx.storage))?.publicKey ?? null
  }
  async generateVapid(actor: string) {
    if ((await this.pushPublicKey()) || !(await createKeys(this.ctx.storage))) return false
    await log(this.env.DB, actor, 'Generated VAPID keys', 'settings', 'webPush').run()
    return true
  }
  async sendPush() {
    await Promise.all([
      deliverPush(this.env, this.ctx.storage),
      sendFirebase(this.env).catch(() => console.warn({ event: 'android_push_failed' })),
    ])
  }
  fetch() {
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    return new Response(null, { status: 101, webSocket: pair[0] })
  }
  broadcast(id: string) {
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(id)
      } catch {
        socket.close(1011, 'Reconnect')
      }
    }
  }
  webSocketMessage(socket: WebSocket) {
    socket.close(1008, 'Read only')
  }
}
const api = new Hono<Bind>().basePath('/api')
api.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ error: e.message }, e.status)
  if (e instanceof ZodError)
    return c.json({ error: e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, 400)
  const conflict = e.message.match(
    /Event already logged for this day|Circular dependency|Overlapping availability|Last administrator|UNIQUE constraint failed|FOREIGN KEY constraint failed|NOT NULL constraint failed/,
  )
  if (conflict)
    return c.json(
      {
        error: conflict[0].includes('constraint')
          ? 'Duplicate, stale or invalid reference. Refresh and retry.'
          : conflict[0],
      },
      409,
    )
  console.error({
    event: 'request_failed',
    route: c.req.routePath,
    error: e.name,
  })
  return c.json({ error: 'Internal error' }, 500)
})
api.notFound((c) => c.json({ error: 'Not found' }, 404))
// Apply the same policy to JSON, streamed files and errors, including early rejections.
api.use('*', async (c, next) => {
  await next()
  if (c.res.status === 101) return
  if (c.req.url.startsWith('https:')) c.header('Strict-Transport-Security', 'max-age=31536000')
  c.header('Cache-Control', 'private, no-store')
  c.header(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; sandbox",
  )
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('X-Frame-Options', 'DENY')
  c.header('Cross-Origin-Resource-Policy', 'same-origin')
  c.header('Referrer-Policy', 'no-referrer')
})
api.use('*', async (c, next) => {
  const url = new URL(c.req.url)
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    fail(403, 'HTTPS required')
  const origin = c.req.header('Origin')
  const site = c.req.header('Sec-Fetch-Site')
  if ((origin && origin !== url.origin) || (site && site !== 'same-origin' && site !== 'none'))
    fail(403, 'Invalid request origin')
  const write = c.req.method !== 'GET',
    ws = c.req.path === '/api/live'
  const hook =
    c.req.method === 'POST' &&
    ['/api/hooks/prtg', '/api/hooks/json', '/api/hooks/telegram'].includes(c.req.path)
  if ((ws && !origin) || (write && !hook && c.req.header('X-Ops') !== '1'))
    fail(403, 'Invalid request origin')
  const key = c.req.header('CF-Connecting-IP') ?? 'local'
  if (!(await c.env.API_BURST.limit({ key })).success) throttled(c, 10)
  if (
    ['/api/login', '/api/android/login', '/api/android/challenge'].includes(c.req.path) &&
    !(await c.env.ACTION_LIMIT.limit({ key: `login:${key}` })).success
  )
    throttled(c, 60)
  await next()
  if (
    write &&
    c.res.ok &&
    c.req.path !== '/api/login' &&
    !c.req.path.startsWith('/api/android/') &&
    c.req.path !== '/api/hooks/telegram' &&
    c.req.path !== '/api/push' &&
    c.req.path !== '/api/labs/stars' &&
    !c.req.path.endsWith('/transfer')
  ) {
    c.executionCtx.waitUntil(
      c.env.ROOM.getByName('operations').broadcast(hook ? 'alerts:' + uuid() : uuid()),
    )
    if (c.var.config.notifications)
      c.executionCtx.waitUntil(c.env.ROOM.getByName('operations').sendPush())
  }
})
const limitBody = (maxSize: number) =>
  bodyLimit({ maxSize, onError: () => fail(413, 'Request too large') })
api.get('/health', (c) => c.json({ ok: true }))
api.get('/login/config', async (c) =>
  c.json({ sitekey: c.env.TURNSTILE_SITEKEY ?? '', ...(await branding(c.env.DB)) }),
)
api.get('/brand/icon.png', brandIcon)
api.get('/manifest.webmanifest', manifest)
api.post('/login', limitBody(8192), signIn)
api.post('/android/login', limitBody(70000), signIn)
api.post('/android/challenge', limitBody(512), phoneChallenge)
api.post('/hooks/prtg', limitBody(32768), receiveAlert)
api.post('/hooks/json', limitBody(32768), receiveAlert)
api.post('/hooks/telegram', limitBody(32768), telegramCallback)
api.use('*', authenticate)
api.use('*', async (c, next) => {
  const path = c.req.path
  const companyLogo =
    /^\/api\/(clients|upstreams)(\/[^/]+)?$/.test(path) &&
    c.req.header('Content-Type')?.startsWith('multipart/form-data')
  const upload =
    (c.req.method === 'POST' && path.endsWith('/files')) ||
    (c.req.method === 'PUT' && path.endsWith('/content'))
  const action =
    upload || companyLogo
      ? 'upload'
      : path === '/api/live'
        ? 'live'
        : path.endsWith('/transfer')
          ? 'transfer'
          : null
  if (action && !(await c.env.ACTION_LIMIT.limit({ key: `${action}:${c.var.me.id}` })).success)
    throttled(c, 60)
  const maxSize = upload
    ? (c.var.config.fileLimitMB + 1) * 1048576
    : path === '/api/settings' || companyLogo
      ? 2 * 1048576
      : path === '/api/password'
        ? 8192
        : 256 * 1024
  return limitBody(c.var.androidKey ? Math.min(maxSize, 6 * 1048576) : maxSize)(c, next)
})
api.use('*', async (c, next) => {
  if (c.var.androidKey) await verifyRequest(c, c.var.androidKey, c.var.hash)
  await next()
})
api.get('/android/pager', pager)
api.on(['PUT', 'DELETE'], '/android/push', androidPush)
api.post('/android/test', androidPush)
api.on(['GET', 'POST'], '/drills', drills)
api.on(['GET', 'PUT'], '/drills/:id', drill)
api.get('/me', (c) => c.json({ me: c.var.me, settings: c.var.config }))
api.put('/me', editProfile)
api.put('/users/:id/avatar', chooseAvatar)
api.on(['GET', 'DELETE'], '/me/devices', devices)
api.get('/workspace', snapshot)
api.get('/alerts', listAlerts)
api.on(['GET', 'PUT'], '/alerts/contacts', alertContacts)
api.get('/alerts/:id', alertDetails)
api.put('/alerts/:id', changeAlert)
api.on(['GET', 'PUT'], '/projects/:project/alerts', alertSettings)
api.post('/projects/:project/alerts/sources', changeSource)
api.put('/projects/:project/alerts/sources/:source', changeSource)
api.get('/labs', listLabs)
api.get('/labs/stars', labStars)
api.put('/labs/stars', labStars)
api.get('/labs/:id/history', labHistory)
api.post('/labs', saveLab)
api.put('/labs/:id', saveLab)
api.get('/search', search)
api.post('/logout', logout)
api.post('/password', changePassword)
api.put('/settings', updateConfig)
api.get('/live', (c) => {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') fail(400, 'WebSocket required')
  return c.env.ROOM.getByName('operations').fetch(c.req.raw)
})
api.get('/activity', activity)
api.get('/system', system)
api.get('/day-reports', dayReports)
api.post('/day-reports', dayReports)
api.get('/daily', dailyList)
api.post('/daily', saveDaily)
api.put('/daily/:id', saveDaily)
api.delete('/daily/:id', removeDaily)
api.get('/notifications', inbox)
api.post('/push/generate', generatePushKeys)
api.on(['GET', 'PUT', 'DELETE'], '/push', pushSettings)
api.put('/notifications/:id', mark)
api.get('/files/:key', file)
api.get('/files/:key/access', accessInfo)
api.post('/files/:key/requests', requestAccess)
api.put('/document-requests/:request', decideAccess)
api.put('/projects/:id/document-access', changeAccess)
api.post('/files/:key/transfer', file)
api.get('/files/:key/versions', versions)
api.get('/files/:key/versions/:revision', file)
api.post('/files/:key/versions/:revision/transfer', file)
api.put('/files/:key/versions/:revision/restore', updateDocument)
api.get('/projects/:id/files', documents)
api.get('/projects/:id/counts', projectCounts)
api.put('/projects/:id/move', moveProject)
api.post('/clients/:id/promote', promoteClient)
api.put('/files/:key', updateDocument)
api.put('/files/:key/content', updateDocument)
api.delete('/files/:key', file)
api.get('/renewals', listRenewals)
api.post('/renewals', saveRenewal)
api.get('/renewals/:id', renewalDetails)
api.on(['PUT', 'DELETE'], '/renewals/:id', saveRenewal)
api.post('/renewals/:id/renew', saveRenewal)
api.post('/renewals/:id/files', uploadRenewal)
api.get('/:kind', list)
api.get('/:kind/:id', async (c) => c.json(await read(c.env.DB, kind(c), c.req.param('id'))))
api.post('/:kind', save)
api.put('/:kind/:id', save)
api.get('/:kind/:id/details', details)
api.post('/:kind/:id/comments', comment)
api.post('/:kind/:id/files', upload)
export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url)
    if (pathname === '/manifest.webmanifest' && request.method === 'GET')
      return api.fetch(new Request(new URL('/api/manifest.webmanifest', request.url), request), env, ctx)
    if (pathname === '/api' || pathname.startsWith('/api/')) return api.fetch(request, env, ctx)
    let asset = await env.ASSETS.fetch(request)
    if (asset.status === 404) {
      // A stale chunk must never cache the SPA HTML under an immutable asset URL.
      if (pathname.startsWith('/assets/'))
        return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
      if (request.method !== 'GET' && request.method !== 'HEAD') return asset
      asset = await env.ASSETS.fetch(new URL('/', request.url), { method: request.method })
    }
    if (!asset.headers.get('Content-Type')?.startsWith('text/html')) return asset

    // Cloudflare copies the response nonce onto its injected JavaScript Detections script.
    const headers = new Headers(asset.headers)
    const policy = headers.get('Content-Security-Policy')
    if (!policy) return new Response('Missing page security policy', { status: 500 })
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
    headers.set('Content-Security-Policy', policy.replace('script-src ', `script-src 'nonce-${nonce}' `))
    headers.set('Cache-Control', 'private, no-store')
    headers.delete('ETag')
    const { appName } = await branding(env.DB)
    return new HTMLRewriter()
      .on('title', {
        element(el) {
          el.setInnerContent(workspaceTitle(appName))
        },
      })
      .on('meta[name="apple-mobile-web-app-title"]', {
        element(el) {
          el.setAttribute('content', appName)
        },
      })
      .transform(new Response(asset.body, { status: asset.status, headers }))
  },
  async scheduled(event, env) {
    await Promise.all([
      alertTick(env, event.scheduledTime),
      eventTick(env, event.scheduledTime),
      sendFirebase(env).catch(() => console.warn({ event: 'android_push_retry_failed' })),
      event.cron !== '1-59 * * * *' || new Date(event.scheduledTime).getUTCMinutes() % 5 === 0
        ? renewalTick(env, event.scheduledTime)
        : undefined,
      event.cron === '0 * * * *' ? runJobs(env) : undefined,
    ])
  },
} satisfies ExportedHandler<Env>
