import { createServer } from 'node:http'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { resolve4 } from 'node:dns/promises'
import { isIPv4 } from 'node:net'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { WebSocketServer } from 'ws'
import ssh from 'ssh2'
import ipaddr from 'ipaddr.js'
import { convert } from './putty.mjs'

const { ACCESS_DOMAIN, ACCESS_AUD, ACCESS_ID, SSH_GATEWAY_HOST } = process.env
if (!['ssh-dev.avior.id', 'ssh-gateway.avior.id'].includes(SSH_GATEWAY_HOST))
  throw Error('Invalid gateway hostname')
const bridge = Buffer.from(process.env.SSH_BRIDGE_SECRET ?? '', 'base64')
if (bridge.length !== 32) throw Error('Missing bridge secret')
if (!ACCESS_DOMAIN || !ACCESS_ID || !ACCESS_AUD) throw Error('Missing Access policy')
const issuer = `https://${ACCESS_DOMAIN}`
const keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer))
const pending = new Map(),
  active = new Map()
async function authorize(req) {
  if (req.headers.host !== SSH_GATEWAY_HOST) return
  const ticket = req.headers['x-ssh-ticket']
  if (!/^[\w-]{43}$/.test(ticket)) return
  try {
    const { payload } = await jwtVerify(req.headers['cf-access-jwt-assertion'], keys, {
      issuer,
      audience: ACCESS_AUD,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    })
    if (payload.type === 'app' && payload.common_name === ACCESS_ID && payload.sub === '') return ticket
  } catch {
    return
  }
}

function signed(req, ticket, body = '') {
  const expires = req.headers['x-ssh-expires']
  const remaining = Number(expires) - Date.now()
  if (!(remaining > 0 && remaining <= 35000)) return false
  const proof = Buffer.from(req.headers['x-ssh-proof'] ?? '', 'base64url')
  const expected = createHmac('sha256', bridge)
    .update([req.url, expires, ticket, body].join('\n'))
    .digest()
  return proof.length === expected.length && timingSafeEqual(proof, expected)
}

// Only the authenticated Worker can stage a route; terminal frames never carry credentials.
const server = createServer(async (req, res) => {
  const ticket = await authorize(req)
  if (!ticket || req.method !== 'POST') return res.writeHead(403).end()
  if (['/renew', '/close', '/resume', '/logout', '/detached'].includes(req.url)) {
    if (!signed(req, ticket)) return res.writeHead(403).end()
    if (req.url === '/detached') {
      const tabs = Array.from(active.values())
        .filter((s) => s.principal === ticket && s.detached())
        .slice(0, 9)
        .map((s) => s.tab)
      return res
        .writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        .end(JSON.stringify(tabs))
    }
    if (req.url === '/logout') {
      for (const [id, item] of pending) if (item.principal === ticket) drop(id)
      for (const item of active.values()) if (item.principal === ticket) item.stop('Signed out.')
    } else if (req.url === '/close') {
      drop(ticket)
      active.get(ticket)?.stop('Session closed.')
    } else {
      const item = active.get(ticket)
      if (!item) return res.writeHead(409).end()
      if (req.url === '/renew') item.refresh()
      else item.unlock()
    }
    return res.writeHead(204).end()
  }
  if (
    req.url !== '/prepare' ||
    pending.size + active.size >= 40 ||
    pending.has(ticket) ||
    active.has(ticket)
  )
    return res.writeHead(409).end()
  try {
    let body = ''
    req.setEncoding('utf8')
    for await (const part of req) {
      body += part
      if (body.length > 300000) return res.writeHead(413).end()
    }
    if (!signed(req, ticket, body)) return res.writeHead(403).end()
    const entry = JSON.parse(body)
    const { path, network, principal } = entry
    if (
      !Array.isArray(path) ||
      path.length < 1 ||
      path.length > 4 ||
      !network ||
      !/^[\w-]{43}$/.test(principal) ||
      pending.has(ticket) ||
      active.has(ticket)
    )
      throw Error()
    pending.set(ticket, { ...entry, timeout: setTimeout(() => pending.delete(ticket), 30000) })
    res.writeHead(204).end()
  } catch {
    res.writeHead(400).end()
  }
})
function drop(ticket) {
  clearTimeout(pending.get(ticket)?.timeout)
  pending.delete(ticket)
}
const sockets = new WebSocketServer({ noServer: true, maxPayload: 65536 })
const usedProofs = new Set()
server.on('upgrade', async (req, socket, head) => {
  socket.on('error', () => socket.destroy())
  const ticket = req.url === '/stream' && (await authorize(req))
  const entry = pending.get(ticket)
  const existing = active.get(ticket)
  const proof = Buffer.from(req.headers['x-ssh-proof'] ?? '', 'base64url').toString('base64url')
  if ((!entry && !existing) || !signed(req, ticket) || usedProofs.has(proof))
    return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
  usedProofs.add(proof)
  setTimeout(() => usedProofs.delete(proof), 35000)
  drop(ticket)
  sockets.handleUpgrade(req, socket, head, (ws) =>
    existing ? existing.attach(ws) : session(ws, ticket, entry),
  )
})

async function destination(hostname) {
  if (typeof hostname !== 'string' || !/^[a-z0-9.-]{1,253}$/i.test(hostname)) throw Error()
  const ips = isIPv4(hostname) ? [hostname] : await resolve4(hostname)
  if (!ips.length || ips.some((ip) => ipaddr.parse(ip).range() !== 'unicast')) throw Error()
  return ips[0]
}
const size = (n) => Number.isInteger(n) && n > 0 && n <= 1000
function session(initial, ticket, { path, network, principal, nonce, tmux, startup }) {
  const clients = [],
    abort = new AbortController()
  let stream,
    ws,
    detach,
    lock,
    paused,
    synced = false,
    locked = false,
    alive = true
  let offset = 0,
    backlog = 0,
    lastInput = Date.now(),
    warned = false,
    unlockUntil = 0
  const history = []
  const idleMs = network.idle * 60000
  const lifetime = setTimeout(
    () => stop('Session limit reached.'),
    Math.min(network.lifetime, 120) * 60000,
  )
  const start = setTimeout(
    () => stop('Connection timed out.'),
    (network.timeout * path.length + 10) * 1000,
  )
  const lease = setTimeout(() => stop('Access expired.'), 120000)
  active.set(ticket, {
    principal,
    tab: { host: path.at(-1).id, nonce, started: Date.now() },
    detached: () => !ws,
    stop,
    attach,
    refresh: () => lease.refresh(),
    unlock() {
      if (locked) unlockUntil = Date.now() + 30000
    },
  })
  function send(message) {
    if (ws?.readyState === 1) ws.send(JSON.stringify(message))
  }
  function away(hidden) {
    if (!hidden) {
      clearTimeout(lock)
      lock = undefined
    } else if (!lock)
      lock = setTimeout(() => {
        locked = true
        synced = false
        flow()
        send({ locked: true })
      }, 300000)
  }
  function flow() {
    if (!stream) return
    const shouldPause = synced && backlog > (paused ? 65536 : 262144)
    if (shouldPause === paused) return
    paused = shouldPause
    for (const output of [stream, stream.stderr])
      if (paused) output.pause()
      else output.resume()
  }
  function write(data) {
    if (ws?.readyState !== 1) return
    if (ws.bufferedAmount > 4194304) return ws.terminate()
    backlog += data.length
    ws.send(data)
    flow()
  }
  function output(data) {
    const chunk = Buffer.from(data)
    history.push({ offset, chunk })
    offset += chunk.length
    while (history.length > 1 && (offset - history[0].offset > 524288 || history.length > 4096))
      history.shift()
    if (synced) write(chunk)
  }
  function sync(since) {
    if (locked) return send({ locked: true })
    if (!stream || synced) return
    const first = history[0]?.offset ?? offset
    const reset = since < first || since > offset
    if (reset) since = first
    send({ since, reset })
    synced = true
    backlog = 0
    for (const item of history) {
      if (item.offset + item.chunk.length > since)
        write(item.chunk.subarray(Math.max(0, since - item.offset)))
    }
    send({ ready: true, remaining: idleMs - (Date.now() - lastInput) })
  }
  function disconnected(peer) {
    if (ws !== peer || abort.signal.aborted) return
    ws = undefined
    synced = false
    away(true)
    flow()
    detach = setTimeout(() => stop('Resume window expired.'), 300000)
  }
  function attach(peer) {
    if (abort.signal.aborted) return peer.close(1000, 'Session closed.')
    const old = ws
    ws = peer
    old?.close(4001, 'Opened in another tab.')
    if (locked && unlockUntil > Date.now()) {
      locked = false
      unlockUntil = 0
      away(false)
    }
    clearTimeout(detach)
    synced = false
    alive = true
    flow()
    peer.on('pong', () => {
      if (peer === ws) alive = true
    })
    peer.on('error', () => peer.terminate())
    peer.on('close', () => disconnected(peer))
    peer.on('message', (data, binary) => {
      if (peer !== ws || abort.signal.aborted) return
      try {
        if (!binary) {
          const msg = JSON.parse(data.toString())
          if (msg.close) return stop('Session closed.')
          if (typeof msg.hidden === 'boolean') away(msg.hidden)
          if (Number.isSafeInteger(msg.sync) && msg.sync >= 0) return sync(msg.sync)
          if (locked || !synced) return
          if (Number.isInteger(msg.ack) && msg.ack > 0) {
            backlog = Math.max(0, backlog - msg.ack)
            flow()
          }
          if (size(msg.rows) && size(msg.cols)) stream.setWindow(msg.rows, msg.cols, 0, 0)
          if (typeof msg.ping === 'number')
            send({ pong: msg.ping, remaining: idleMs - (Date.now() - lastInput) })
          return
        }
        if (locked || !synced || !data.length) return
        lastInput = Date.now()
        warned = false
        if (stream.writableLength > 262144) return stop('Input too large.')
        stream.write(data)
      } catch {
        stop('Invalid terminal input.')
      }
    })
  }
  attach(initial)
  const ping = setInterval(() => {
    if (!ws) return
    if (!alive) return ws.terminate()
    alive = false
    if (ws.readyState === 1) ws.ping()
  }, network.heartbeat * 1000)
  const idle = setInterval(() => {
    const remaining = idleMs - (Date.now() - lastInput)
    if (remaining <= 0) return stop('Idle timeout.')
    if (remaining <= 60000 && !warned) {
      send({ remaining })
      warned = true
    }
  }, 1000)
  function stop(reason) {
    if (abort.signal.aborted) return
    abort.abort()
    active.delete(ticket)
    clearInterval(ping)
    clearInterval(idle)
    for (const timer of [detach, lock, lifetime, start, lease]) clearTimeout(timer)
    for (const client of clients.reverse()) client.destroy()
    ws?.close(1000, reason)
  }
  async function dial(i, via) {
    const hop = path[i]
    const ip = await destination(hop.address)
    if (abort.signal.aborted) return
    if (!Number.isInteger(hop.port) || hop.port < 1 || hop.port > 65535) throw Error()
    const auth = hop.auth
    if (auth.privateKey && /^PuTTY-User-Key-File-[23]:/.test(auth.privateKey)) {
      try {
        auth.privateKey = await convert(auth.privateKey, auth.passphrase || '', abort.signal)
        delete auth.passphrase
      } catch {
        return stop('Check PuTTY key or passphrase.')
      }
    }
    if (abort.signal.aborted) return
    const sock = via
      ? await new Promise((resolve, reject) =>
          via.forwardOut('127.0.0.1', 0, ip, hop.port, (err, s) => (err ? reject(err) : resolve(s))),
        )
      : undefined
    if (abort.signal.aborted) return sock?.destroy()
    const client = new ssh.Client()
    clients.push(client)
    client.on('error', (err) =>
      stop(
        err.level === 'client-authentication'
          ? `Authentication failed at hop ${i + 1}.`
          : `SSH failed at hop ${i + 1}.`,
      ),
    )
    client.on('close', () => stop('Disconnected.'))
    client.on('ready', () => {
      if (abort.signal.aborted) return
      if (i + 1 < path.length)
        return void dial(i + 1, client).catch(() => stop('Jump connection failed.'))
      client.shell({ term: 'xterm-256color', rows: 24, cols: 80 }, (err, shell) => {
        if (err || abort.signal.aborted) return stop('Shell unavailable.')
        clearTimeout(start)
        stream = shell
        shell
          .on('data', output)
          .on('close', () => stop('Disconnected.'))
          .on('error', () => stop('Shell closed.'))
        shell.stderr.on('data', output)
        if (ws) sync(0)
        if (startup) shell.write(startup + '\r')
        if (tmux) shell.write('tmux new-session -A -s orbitail\r')
      })
    })
    client.connect({
      host: ip,
      port: hop.port,
      sock,
      username: hop.username,
      password: auth.password,
      privateKey: auth.privateKey,
      passphrase: auth.passphrase || undefined,
      readyTimeout: network.timeout * 1000,
      keepaliveInterval: network.keepalive * 1000,
      keepaliveCountMax: network.missed,
      ...(network.compression ? { algorithms: { compress: ['zlib@openssh.com', 'none'] } } : {}),
      hostVerifier(key) {
        const fingerprint =
          'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '')
        if (hop.fingerprint === fingerprint) return true
        if (!hop.fingerprint) send({ verify: hop.id, version: hop.version, fingerprint, ip })
        queueMicrotask(() =>
          stop(
            hop.fingerprint
              ? 'Host key changed. Verify with the owner.'
              : 'Host key verification required.',
          ),
        )
        return false
      },
    })
  }
  void dial(0).catch(() => stop('Check host, public IPv4 address and key.'))
}
server.listen(8080, '0.0.0.0')
