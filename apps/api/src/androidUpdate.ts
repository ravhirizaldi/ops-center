import { z } from 'zod'
import { fail, type Ctx } from './core'

const repo = 'ravhirizaldi/ops-center'
const policySchema = z.object({
  paused: z.boolean().default(false),
  minimumVersionCode: z.int().nonnegative().default(0),
  recommended: z.boolean().default(false),
})

export function androidRelease(input: unknown) {
  const release = z
    .object({
      draft: z.literal(false),
      prerelease: z.literal(false),
      tag_name: z.string(),
      body: z.string().nullish(),
      assets: z.array(z.object({ name: z.string() }).passthrough()),
    })
    .parse(input)
  const match = /^android-v(\d{1,5}\.\d{1,5}\.\d{1,5})-([1-9]\d{0,9})$/.exec(release.tag_name)
  if (!match) throw new Error('Expected an Android release')
  const [, versionName, code] = match
  const versionCode = z.int().max(2100000000).parse(Number(code))
  const file = `Orbitail-${versionName}-${code}-arm64.apk`
  const asset = z
    .object({
      state: z.literal('uploaded'),
      size: z
        .int()
        .positive()
        .max(128 * 1024 * 1024),
      digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
      browser_download_url: z.literal(
        `https://github.com/${repo}/releases/download/${release.tag_name}/${file}`,
      ),
    })
    .parse(release.assets.find((a) => a.name === file))
  const changes = (release.body ?? '')
    .split(/\r?\n/)
    .filter((line) => /^[-*] \S/.test(line))
    .slice(0, 8)
    .map((line) => line.slice(2, 242))
  return { versionName, versionCode, size: asset.size, sha256: asset.digest.slice(7), changes }
}

async function latest(c: Ctx) {
  const key = 'android:release:v1'
  const cached = await c.env.CACHE.get<ReturnType<typeof androidRelease>>(key, 'json')
  if (cached) return cached
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { 'User-Agent': 'Orbitail-Enterprise', Accept: 'application/vnd.github+json' },
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok || !response.body) throw new Error('Release unavailable')
  const decoder = new TextDecoder()
  let text = ''
  for await (const chunk of response.body) {
    text += decoder.decode(chunk, { stream: true })
    if (text.length > 512 * 1024) throw new Error('Release metadata too large')
  }
  const release = androidRelease(JSON.parse(text + decoder.decode()))
  c.executionCtx.waitUntil(c.env.CACHE.put(key, JSON.stringify(release), { expirationTtl: 600 }))
  return release
}

export async function androidUpdate(c: Ctx) {
  if (!c.var.androidKey) fail(403, 'Android session required')
  try {
    const policy = policySchema.parse((await c.env.CACHE.get('android:policy', 'json')) ?? {})
    if (policy.paused) return c.json({ paused: true })
    return c.json({ ...policy, ...(await latest(c)) })
  } catch {
    fail(503, 'Could not check Android releases. Try again later.')
  }
}
