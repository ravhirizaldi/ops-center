import { generateKeyPairSync } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'

const local = process.argv[2] === '--local'
if (!local && process.stdout.isTTY) throw new Error('Pipe the key pair directly to Wrangler.')
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const { x, y, d } = privateKey.export({ format: 'jwk' })
const publicKey = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(x, 'base64url'),
  Buffer.from(y, 'base64url'),
]).toString('base64url')
const keys = JSON.stringify({ publicKey, privateKey: d })
if (local) {
  const file = new URL('../apps/api/.dev.vars', import.meta.url)
  if (existsSync(file) && readFileSync(file, 'utf8').includes('VAPID_KEYS'))
    throw new Error('Local VAPID keys already exist')
  appendFileSync(file, `\nVAPID_KEYS='${keys}'\n`, { mode: 0o600 })
} else {
  process.stdout.write(keys)
}
