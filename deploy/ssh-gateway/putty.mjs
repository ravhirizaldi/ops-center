import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const run = promisify(execFile)
export async function convert(key, passphrase, signal) {
  if (/[\r\n\0]/.test(passphrase)) throw Error()
  const cwd = await mkdtemp('/dev/shm/putty-')
  try {
    await writeFile(cwd + '/key.ppk', key, { mode: 0o600 })
    await writeFile(cwd + '/old', passphrase + '\n', { mode: 0o600 })
    await writeFile(cwd + '/new', '\n', { mode: 0o600 })
    await run(
      'puttygen',
      [
        'key.ppk',
        '--old-passphrase',
        'old',
        '--new-passphrase',
        'new',
        '-P',
        '-O',
        'private-openssh-new',
        '-o',
        'converted',
      ],
      { cwd, env: { HOME: cwd, PATH: process.env.PATH }, timeout: 8000, signal, killSignal: 'SIGKILL' },
    )
    return await readFile(cwd + '/converted')
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}
