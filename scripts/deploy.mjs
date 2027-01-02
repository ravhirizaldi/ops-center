import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'

const env = process.argv[2]
if (env !== 'production' && env !== 'demo') throw new Error('Expected production or demo')

// Keep lazy imports working in open tabs. Never carry over HTML or service workers.
const assets = 'apps/web/dist/assets'
const releases = `apps/api/.wrangler/releases/${env}`
const pending = `${releases}/pending`
mkdirSync(releases, { recursive: true })
const previous = readdirSync(releases)
  .filter((name) => /^\d{13}$/.test(name))
  .sort()
  .reverse()
rmSync(pending, { recursive: true, force: true })
cpSync(assets, pending, { recursive: true })
for (const name of previous.slice(0, 3)) {
  cpSync(`${releases}/${name}`, assets, { recursive: true, force: false })
}
execFileSync('pnpm', ['--filter', 'api', 'exec', 'wrangler', 'deploy', '--env', env], {
  stdio: 'inherit',
})
renameSync(pending, `${releases}/${Date.now()}`)
for (const name of previous.slice(2)) rmSync(`${releases}/${name}`, { recursive: true })
