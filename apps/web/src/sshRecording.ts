import { sshRecording, type SSHRecording } from '@ops/shared'
import { api } from './store'

export function castText(log: SSHRecording) {
  return (
    [
      JSON.stringify({ version: 2, width: log.width, height: log.height }),
      ...log.events.map((e) => JSON.stringify(e)),
    ].join('\n') + '\n'
  )
}
export function readRecording(text: string, cast: boolean) {
  if (!text.trim()) throw Error('Empty recording.')
  if (!cast)
    return sshRecording.parse({
      width: 120,
      height: 32,
      events: text.split('\n').map((line, i) => [i / 10, 'o', line + '\n']),
    })
  const [header, ...lines] = text.trim().split('\n')
  const { version, width, height } = JSON.parse(header)
  if (version !== 2) throw Error('Choose an asciicast v2 file.')
  return sshRecording.parse({
    width,
    height,
    events: lines
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line))
      .filter((e) => Array.isArray(e) && e[1] === 'o'),
  })
}
// Record only decoded output. Periodic segments keep uploads bounded and private.
export function recorder(
  title: string,
  retention: number,
  dimensions: () => { cols: number; rows: number },
  failed: (msg: string) => void,
) {
  let decoder = new TextDecoder(),
    bytes = 0,
    start = 0
  let events: SSHRecording['events'] = []
  let on = false,
    timer: number | undefined
  function flush(leaving = false) {
    if (!events.length) return
    const { cols: width, rows: height } = dimensions()
    const recording = { width, height, events }
    events = []
    bytes = 0
    const body = { title, retention, recording }
    const upload =
      leaving && new Blob([JSON.stringify(body)]).size < 60000
        ? fetch('/api/ssh/logs', {
            method: 'POST',
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json', 'X-Ops': '1' },
            keepalive: true,
          }).then((response) => {
            if (!response.ok) throw Error()
          })
        : api('ssh/logs', 'POST', body)
    void upload.catch(() => {
      on = false
      clearInterval(timer)
      failed('Recording upload failed. Logging stopped.')
    })
  }
  function write(text: string) {
    if (!text) return
    const size = JSON.stringify(text).length * 3
    if (bytes + size > 1350000 || events.length >= 10000) flush()
    if (!events.length) start = performance.now()
    bytes += size
    const t = Math.round(performance.now() - start) / 1000
    const last = events.at(-1)
    if (last && t - last[0] < 0.04) last[2] += text
    else events.push([t, 'o', text])
  }
  return {
    flush: () => flush(true),
    output(data: Uint8Array) {
      if (on) write(decoder.decode(data, { stream: true }))
    },
    set(enabled: boolean) {
      clearInterval(timer)
      on = enabled
      if (enabled) timer = window.setInterval(flush, 300000)
      else {
        write(decoder.decode())
        flush()
        decoder = new TextDecoder()
      }
    },
  }
}
