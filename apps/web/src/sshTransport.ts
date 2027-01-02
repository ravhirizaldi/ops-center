import type { Terminal } from '@xterm/xterm'
import { sshNetworkDefaults, type SSHHost } from '@ops/shared'

export type Session = { host: SSHHost; nonce: string; started: number; recording?: boolean }
export type Challenge = { verify: string; fingerprint: string; version: number; ip: string }
export type Phase = 'Connecting' | 'Connected' | 'Resuming' | 'Disconnected' | 'Locked' | 'Verify host'
export type Status = {
  phase: Phase
  reason?: string
  retryAt?: number
  idleAt?: number
  ms?: number
  challenge?: Challenge
  resumable?: boolean
  endedAt?: number
}

export function transport(
  term: Terminal,
  target: HTMLElement,
  { host, nonce }: Session,
  update: (state: Status) => void,
  output: (data: Uint8Array) => void,
) {
  const network = host.network ?? sshNetworkDefaults
  let ws: WebSocket | undefined,
    offset = 0,
    attempts = 0,
    disposed = false,
    ready = false,
    locked = false,
    awayAt = 0
  let retry: number | undefined, heartbeat: number | undefined, lockTimer: number | undefined
  let state: Status = { phase: 'Connecting' }
  function report(value: Status) {
    state = value
    if (!disposed) update(state)
  }
  const hidden = () => document.hidden || !document.hasFocus() || !target.clientWidth
  function send(value: object) {
    if (ws?.readyState === 1) ws.send(JSON.stringify(value))
  }
  function visibility() {
    if (!ws || disposed || state.challenge || state.phase === 'Disconnected') return
    const away = hidden()
    if (away && !awayAt) awayAt = Date.now()
    clearTimeout(lockTimer)
    if (awayAt && Date.now() - awayAt >= 300000 && !locked) {
      locked = true
      ready = false
      report({ phase: 'Locked' })
    }
    if (!away) awayAt = 0
    else if (!locked)
      lockTimer = window.setTimeout(visibility, Math.max(1, 300000 - (Date.now() - awayAt)))
    send({ hidden: away })
  }
  const encoder = new TextEncoder()
  term.onData((data) => {
    if (!ready || locked || ws?.readyState !== 1 || hidden()) return
    const bytes = encoder.encode(data)
    for (let i = 0; i < bytes.length; i += 16384) ws.send(bytes.subarray(i, i + 16384))
    if ((state.idleAt ?? Infinity) - Date.now() <= 60000)
      report({ ...state, idleAt: Date.now() + network.idle * 60000 })
  })
  term.onResize((size) => {
    if (ready) send(size)
  })
  function connect() {
    if (disposed) return
    clearTimeout(retry)
    clearInterval(heartbeat)
    ready = false
    report({ phase: locked ? 'Locked' : ws ? 'Resuming' : 'Connecting' })
    const url = new URL(`/api/ssh/stream/${host.id}/${nonce}`, location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const peer = new WebSocket(url)
    ws = peer
    peer.binaryType = 'arraybuffer'
    let pending = 0,
      ackTimer: number | undefined,
      replay = true,
      lastReply = Date.now()
    function acknowledge() {
      ackTimer = undefined
      if (ws === peer && pending) send({ ack: pending })
      pending = 0
    }
    peer.onopen = () => {
      if (disposed || peer !== ws) return peer.close()
      visibility()
      if (!locked) send({ sync: offset })
    }
    peer.onmessage = (e) => {
      if (disposed || ws !== peer) return
      lastReply = Date.now()
      if (typeof e.data !== 'string') {
        const bytes = new Uint8Array(e.data)
        offset += bytes.length
        if (!replay) output(bytes)
        term.write(bytes, () => {
          pending += bytes.length
          if (ackTimer === undefined) ackTimer = window.setTimeout(acknowledge, hidden() ? 100 : 12)
        })
        return
      }
      const msg = JSON.parse(e.data)
      if (msg.verify) return report({ phase: 'Verify host', challenge: msg })
      if (msg.locked) {
        locked = true
        ready = false
        replay = true
        return report({ phase: 'Locked' })
      }
      if (msg.since !== undefined) {
        if (msg.reset) {
          term.reset()
          term.writeln('[Earlier output no longer available]')
        }
        offset = msg.since
      }
      if (msg.ready && !locked) {
        attempts = 0
        ready = true
        replay = false
        report({ phase: 'Connected', idleAt: Date.now() + (msg.remaining ?? network.idle * 60000) })
        send({ rows: term.rows, cols: term.cols })
        if (!hidden()) term.focus()
        clearInterval(heartbeat)
        heartbeat = window.setInterval(() => {
          if (!ready) return
          if (!document.hidden && Date.now() - lastReply > network.heartbeat * 3500)
            return peer.close(4000, 'Heartbeat timeout')
          send({ ping: Date.now() })
        }, network.heartbeat * 1000)
        send({ ping: Date.now() })
      } else if (ready && msg.remaining !== undefined)
        report({
          ...state,
          idleAt: Date.now() + msg.remaining,
          ms: msg.pong ? Date.now() - msg.pong : state.ms,
        })
    }
    peer.onclose = (e) => {
      clearTimeout(ackTimer)
      if (disposed || ws !== peer) return
      ready = false
      clearInterval(heartbeat)
      if (state.challenge) return
      const resumable = ![1000, 4001, 1008].includes(e.code)
      if (resumable && attempts < network.retries) {
        const delay = Math.min(15000, 2000 * 2 ** attempts++)
        report({
          phase: locked ? 'Locked' : 'Resuming',
          retryAt: Date.now() + delay,
          reason: `Attempt ${attempts} of ${network.retries}`,
        })
        retry = window.setTimeout(connect, delay)
      } else
        report({
          phase: locked ? 'Locked' : 'Disconnected',
          resumable,
          endedAt: Date.now(),
          reason:
            e.reason || 'Connection lost. The gateway keeps detached sessions for up to 5 minutes.',
        })
    }
  }
  const pagehide = () => {
    ws?.close()
    clearTimeout(retry)
  }
  function pageshow(e: PageTransitionEvent) {
    if (e.persisted) connect()
  }
  window.addEventListener('pagehide', pagehide)
  window.addEventListener('pageshow', pageshow)
  window.addEventListener('focus', visibility)
  window.addEventListener('blur', visibility)
  document.addEventListener('visibilitychange', visibility)
  const observer = new ResizeObserver(visibility)
  observer.observe(target)
  retry = window.setTimeout(connect, 0)
  return {
    resume() {
      attempts = 0
      locked = false
      awayAt = 0
      ws?.close()
      connect()
    },
    dispose() {
      disposed = true
      pagehide()
      clearInterval(heartbeat)
      clearTimeout(lockTimer)
      observer.disconnect()
      window.removeEventListener('pagehide', pagehide)
      window.removeEventListener('pageshow', pageshow)
      window.removeEventListener('focus', visibility)
      window.removeEventListener('blur', visibility)
      document.removeEventListener('visibilitychange', visibility)
    },
  }
}
