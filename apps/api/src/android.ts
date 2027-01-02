import 'reflect-metadata'
import { HTTPException } from 'hono/http-exception'
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { AsnParser, type OctetString } from '@peculiar/asn1-schema'
import { KeyDescription, AttestationApplicationId, id_ce_keyDescription } from '@peculiar/asn1-android'
import {
  X509Certificate,
  BasicConstraintsExtension,
  KeyUsagesExtension,
  KeyUsageFlags,
} from '@peculiar/x509'
import { z } from 'zod'
import { fail, type Ctx } from './core'
import { recordHealth } from './phones'

const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
const hex = z.string().regex(/^[0-9a-f]{64}$/)
const signer = '3309856018d1733c17eb61d6470003607b3236e9fd4bb996784b9a16d503ef2c'
// asn1-android declares OctetString but decodes primitive application fields as ArrayBuffer.
const bytes = (value: ArrayBuffer | OctetString) =>
  Buffer.from(value instanceof ArrayBuffer ? value : value.buffer)
export function trustedApp(identity: ArrayBuffer) {
  const app = AsnParser.parse(identity, AttestationApplicationId)
  return (
    app.packageInfos.length === 1 &&
    bytes(app.packageInfos[0].packageName).toString() === 'id.codifiedtech.opscenter' &&
    app.packageInfos[0].version >= 1 &&
    app.signatureDigests.length === 1 &&
    bytes(app.signatureDigests[0]).toString('hex') === signer
  )
}
// DER SHA-256 pins from https://android.googleapis.com/attestation/root
const roots = new Set([
  'cedb1cb6dc896ae5ec797348bce9286753c2b38ee71ce0fbe34a9a1248800dfc',
  '6d9db4ce6c5c0b293166d08986e05774a8776ceb525d9e4329520de12ba4bcc0',
  '186b2e7eeb8d5b6a644fb6cf26d03ffed25c803da1fb7791d798dac390c4ae28',
])
export function bootIssue(k: KeyDescription, code: string, now: Date) {
  const hw = k.teeEnforced,
    root = hw.rootOfTrust
  const patch = hw.osPatchLevel ?? 0
  const age =
    now.getUTCFullYear() * 12 + now.getUTCMonth() + 1 - (Math.floor(patch / 100) * 12 + (patch % 100))
  if (![1, 2].includes(k.attestationSecurityLevel) || ![1, 2].includes(k.keymasterSecurityLevel))
    return 'hardware'
  if (!root || ![0, 1, 2].includes(root.verifiedBootState)) return 'boot integrity unavailable'
  if ((hw.osVersion ?? 0) < 130000) return 'Android version'
  if (hw.origin !== 0) return 'key origin'
  if (Buffer.from(k.attestationChallenge.buffer).toString('hex') !== code) return 'challenge'
  if (!patch || patch % 100 < 1 || patch % 100 > 12 || age < -1) return 'invalid patch date'
  if (!root.deviceLocked || root.verifiedBootState !== 0) return 'verified boot'
  if (age > 12) return 'patch date'
  return null
}
export function signedBy(key: string, payload: string, signature: string) {
  try {
    return verify(
      'sha256',
      Buffer.from(payload),
      createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }),
      Buffer.from(signature, 'base64'),
    )
  } catch {
    return false
  }
}
export async function verifyRequest(c: Ctx, key: string, session: string) {
  const url = new URL(c.req.url),
    stamp = c.req.header('X-Ops-Time') ?? '',
    signature = c.req.header('X-Ops-Signature') ?? ''
  if (!/^\d{13}$/.test(stamp) || Math.abs(Date.now() - Number(stamp)) > 60000 || signature.length > 256)
    fail(401, 'Check the phone clock and sign in again')
  const write = c.req.method !== 'GET'
  const digest = write ? hash(Buffer.from(await c.req.arrayBuffer())) : hash('')
  const payload = [session, stamp, c.req.method, url.pathname + url.search, digest]
  const health = c.req.header('X-Ops-Health')
  if (health && c.req.path === '/api/android/pager' && !write) payload.push(health)
  if (!signedBy(key, payload.join('\n'), signature)) fail(401, 'Invalid device signature')
  if (write) {
    const used = await c.env.DB.prepare(
      'INSERT OR IGNORE INTO login_windows(key,attempts,expires) VALUES(?,1,?)',
    )
      .bind(hash(payload.join('\n')), Number(stamp) + 60001)
      .run()
    if (!used.meta.changes) fail(409, 'Duplicate request')
  }
}
function reject(stage: string): never {
  fail(403, `Device check failed: ${stage}.`)
}
async function attestedKey(c: Ctx, chain: string[], code: string) {
  let stage = 'certificate format'
  try {
    const certs = chain.map((s) => new X509Certificate(Buffer.from(s, 'base64')))
    if (!roots.has(hash(Buffer.from(certs.at(-1)!.rawData)))) reject('trust anchor')
    const now = new Date()
    for (const [i, cert] of certs.entries()) {
      stage = `certificate ${i}`
      if (cert.notBefore > now || cert.notAfter < now) reject(`certificate ${i} dates`)
      if (i) {
        const basic = cert.getExtension(BasicConstraintsExtension)
        const usage = cert.getExtension(KeyUsagesExtension)
        if (
          !basic?.ca ||
          (basic.pathLength !== undefined && basic.pathLength < i - 1) ||
          (usage && !(usage.usages & KeyUsageFlags.keyCertSign)) ||
          cert.getExtension(id_ce_keyDescription)
        )
          reject(`issuer ${i} constraints`)
        const child = certs[i - 1]
        if (child.issuer !== cert.subject) reject(`issuer ${i} name`)
        stage = `issuer ${i} signature`
        if (!(await child.verify({ publicKey: cert.publicKey }, crypto))) reject(stage)
      }
    }
    const leaf = certs[0],
      extensions = leaf.getExtensions(id_ce_keyDescription)
    if (extensions.length !== 1 || leaf.getExtension(BasicConstraintsExtension)?.ca)
      reject('key extension')
    stage = 'Android key description'
    const desc = AsnParser.parse(extensions[0].value, KeyDescription)
    const identity = desc.softwareEnforced.attestationApplicationId
    if (!identity) reject('missing app identity')
    const issue = bootIssue(desc, code, now)
    if (issue && issue !== 'verified boot' && issue !== 'patch date') reject(issue)
    stage = 'app identity'
    if (!trustedApp(identity.buffer)) reject('app identity or signer')
    stage = 'revocation cache'
    let revoked = await c.env.CACHE.get<Record<string, unknown>>('android-revocations', 'json')
    if (!revoked) {
      stage = 'Google certificate status'
      const r = await fetch('https://android.googleapis.com/attestation/status', {
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      })
      if (!r.ok) reject(stage)
      revoked = z.object({ entries: z.record(z.string(), z.unknown()) }).parse(await r.json()).entries
      c.executionCtx.waitUntil(
        c.env.CACHE.put('android-revocations', JSON.stringify(revoked), { expirationTtl: 1800 }).catch(
          () => {},
        ),
      )
    }
    if (certs.some((cert) => Object.hasOwn(revoked, cert.serialNumber.toLowerCase().replace(/^0+/, ''))))
      reject('revoked certificate')
    stage = 'device public key'
    const hw = desc.teeEnforced,
      root = hw.rootOfTrust!
    const issues: string[] = []
    if (!root.deviceLocked) issues.push('Unlocked bootloader')
    if (root.verifiedBootState !== 0) issues.push('Non-stock boot chain')
    const patch = hw.osPatchLevel!
    if (
      now.getUTCFullYear() * 12 +
        now.getUTCMonth() +
        1 -
        (Math.floor(patch / 100) * 12 + (patch % 100)) >
      12
    )
      issues.push('Security patch older than 12 months')
    return {
      key: Buffer.from(leaf.publicKey.rawData).toString('base64'),
      issues,
      patch: String(patch),
      platform: String(Math.floor(hw.osVersion! / 10000)),
    }
  } catch (e) {
    if (e instanceof HTTPException) throw e
    reject(stage)
  }
}
export async function phoneChallenge(c: Ctx) {
  const code = randomBytes(32).toString('hex')
  await c.env.DB.prepare('INSERT INTO login_windows(key,attempts,expires) VALUES(?,0,?)')
    .bind(hash('challenge:' + code), Date.now() + 120000)
    .run()
  return c.json({ code })
}
export async function verifyPhone(c: Ctx, raw: unknown) {
  const { code, chain, signature, profile, identity, proof } = z
    .object({
      code: hex,
      chain: z.array(z.string().max(8192)).min(2).max(8),
      signature: z.string().max(256),
      profile: z.string().max(2048).optional(),
      identity: z.string().max(256).optional(),
      proof: z.string().max(256).optional(),
    })
    .parse(raw)
  const grant = await c.env.DB.prepare(
    'DELETE FROM login_windows WHERE key=? AND attempts=0 AND expires>?',
  )
    .bind(hash('challenge:' + code), Date.now())
    .run()
  if (!grant.meta.changes) fail(401, 'Sign-in expired. Try again.')
  const phone = await attestedKey(c, chain, code)
  const payload = profile ? `${code}\n${profile}` : code
  if (!signedBy(phone.key, payload, signature)) reject('device signature')
  if (identity && !signedBy(identity, `${payload}\n${phone.key}`, proof ?? ''))
    reject('enrollment signature')
  if (!profile && phone.issues.length) reject(phone.issues.join(', '))
  let detail: unknown = { model: 'Legacy Android', build: '', root: false, custom: false, reason: '' }
  if (profile !== undefined) {
    try {
      detail = JSON.parse(profile)
    } catch {
      fail(400, 'Invalid device profile')
    }
  }
  const info = z
    .object({
      model: z.string().trim().min(1).max(160),
      build: z.string().max(80),
      root: z.boolean(),
      custom: z.boolean(),
      reason: z.string().trim().max(400),
    })
    .parse(detail)
  if (info.root) phone.issues.push('Root detected')
  if (info.custom) phone.issues.push('Custom OS build')
  return { ...phone, ...info, identity: identity ?? phone.key }
}
export const pendingPages = `SELECT DISTINCT a.id,a.severity,a.deadline FROM notifications n JOIN alerts a ON n.entity=a.id
 JOIN projects p ON p.id=a.project JOIN alert_sources s ON s.id=a.integration LEFT JOIN alert_policies g ON g.project=a.project
 WHERE n.user=?1 AND n.kind='alerts' AND p.archived=0 AND a.responder IS NULL AND a.recoveredAt IS NULL
 AND coalesce(s.muteUntil,'')<=?2 AND coalesce(g.policy->>'muteUntil','')<=?2
 AND (p.owner=?1 OR EXISTS(SELECT 1 FROM project_members WHERE project=p.id AND user=?1)) ORDER BY a.severity,a.deadline LIMIT 24`
export async function pager(c: Ctx) {
  if (!c.req.header('Authorization')) fail(403, 'Android session required')
  const now = new Date().toISOString(),
    db = c.env.DB
  recordHealth(c)
  const command = c.var.phoneCommand ? JSON.parse(c.var.phoneCommand) : undefined
  if (!c.var.config.notifications) return c.json({ pages: [], updates: [], enabled: false, command })
  const [pages, updates, drills] = await db.batch([
    db.prepare(pendingPages).bind(c.var.me.id, now),
    db
      .prepare(
        `SELECT id,kind FROM notifications WHERE user=? AND seen=0 AND kind!='alerts' AND createdAt>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-5 minutes') ORDER BY createdAt DESC LIMIT 10`,
      )
      .bind(c.var.me.id),
    db
      .prepare(
        `SELECT id,deadline FROM pager_drills WHERE engineer=? AND deadline>?
      AND acknowledgedAt IS NULL AND cancelledAt IS NULL LIMIT 1`,
      )
      .bind(c.var.me.id, now),
  ])
  return c.json({
    pages: pages.results,
    command,
    updates: c.var.pagerOnly ? [] : updates.results,
    drill: drills.results[0],
    enabled: true,
  })
}
