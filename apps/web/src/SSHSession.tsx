import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { ArrowDown, ArrowUp, Circle, Copy, Minus, Plus, Search, Square, X } from 'lucide-react'
import type { SSHAppearance } from '@ops/shared'
import { useOps } from './store'
import { useFeedback } from './Feedback'
import { recorder } from './sshRecording'
import { transport, type Challenge, type Session, type Phase, type Status } from './sshTransport'
import '@fontsource-variable/jetbrains-mono/index.css'
import '@xterm/xterm/css/xterm.css'

const theme = {
  background: '#11121c',
  foreground: '#e6e8fb',
  cursor: '#ffd399',
  selectionBackground: '#55497c',
  black: '#45465a',
  red: '#ff7b91',
  green: '#88dca1',
  yellow: '#ffd284',
  blue: '#85adff',
  magenta: '#ce9dff',
  cyan: '#6dd9e3',
  white: '#d3d6e6',
  brightBlack: '#8f94b2',
  brightRed: '#ffa1af',
  brightGreen: '#a6f4bc',
  brightYellow: '#ffe3a4',
  brightBlue: '#aecbff',
  brightMagenta: '#e0bfff',
  brightCyan: '#9df7fb',
  brightWhite: '#ffffff',
}

export default function SSHSession({
  session,
  active,
  reconnect,
  verify,
  preferences,
  statusChanged,
  recordingChanged: record,
  close,
  unlock,
  edit,
}: {
  session: Session
  active: boolean
  reconnect: () => void
  verify: (challenge: Challenge) => void
  preferences: SSHAppearance
  statusChanged: (phase: Phase) => void
  recordingChanged: (enabled: boolean) => void
  close: () => void
  unlock: (resume: () => void) => void
  edit?: () => void
}) {
  const { nonce, host } = session
  const { settings } = useOps()
  const feedback = useFeedback()
  const options = { ...preferences, ...host.terminal }
  const channel = useRef<ReturnType<typeof transport>>(null)
  const capture = useRef<ReturnType<typeof recorder>>(null)
  const recording = !!(session.recording ?? host.recording) && !!settings.enableUploads
  const [confirmRecord, askRecord] = useState(false)
  const [paste, askPaste] = useState('')
  const [now, tick] = useState(Date.now)
  const [view, viewOutput] = useState(false)
  const pane = useRef<HTMLDivElement>(null)
  const terminal = useRef<Terminal>(null)
  const sizing = useRef<FitAddon>(null)
  const search = useRef<SearchAddon>(null)
  const [finding, find] = useState(false)
  const [matches, setMatches] = useState('')
  const [font, zoom] = useState(options.size)
  const [state, setStatus] = useState<Status>({ phase: 'Connecting' })
  const { phase, reason, retryAt, challenge } = state
  const ended = phase === 'Disconnected'
  const locked = phase === 'Locked'
  const covered = locked || (!view && (ended || !!challenge || phase === 'Resuming'))
  const idle = Math.ceil(((state.idleAt ?? Infinity) - now) / 1000)
  const elapsed = Math.max(0, Math.floor(((state.endedAt ?? now) - session.started) / 1000))
  const duration = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`
  const shortcutsEnabled = useEffectEvent(() => options.shortcuts)
  const [copied, copyState] = useState('')
  const [query, setQuery] = useState('')
  function copy() {
    const text = terminal.current?.getSelection()
    if (!text) return copyState('Select text first')
    void navigator.clipboard.writeText(text).then(
      () => copyState('Copied'),
      () => copyState('Copy blocked'),
    )
  }
  const handlePaste = useEffectEvent((text: string) => {
    if (phase !== 'Connected' || !active) return
    if (options.confirmPaste && /[\r\n]/.test(text)) askPaste(text)
    else terminal.current?.paste(text)
  })
  const selection = useEffectEvent(() => {
    if (options.copy && active && !covered && terminal.current?.hasSelection()) copy()
  })
  const rightClick = useEffectEvent((e: MouseEvent) => {
    if (!options.rightPaste || !active || phase !== 'Connected') return
    e.preventDefault()
    void navigator.clipboard.readText().then(handlePaste, () => copyState('Paste blocked'))
  })
  const bell = useEffectEvent(() => {
    if (!active || options.bell === 'Off') return
    if (options.bell === 'Visual')
      pane.current?.animate([{ boxShadow: 'inset 0 0 0 3px #ffd399' }, { boxShadow: 'none' }], 220)
    else {
      const context = new AudioContext(),
        osc = context.createOscillator(),
        gain = context.createGain()
      gain.gain.value = 0.04
      osc.connect(gain).connect(context.destination)
      osc.onended = () => void context.close()
      osc.start()
      osc.stop(context.currentTime + 0.09)
    }
  })
  const report = useEffectEvent((next: Status) => {
    if (next.phase !== phase) {
      statusChanged(next.phase)
      viewOutput(false)
      askPaste('')
      askRecord(false)
      find(false)
      tick(Date.now())
    }
    if (recording && (next.phase === 'Disconnected' || next.challenge)) record(false)
    setStatus(next)
  })
  useEffect(() => {
    if (!active || ended) return
    tick(Date.now())
    const timer = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active, ended])
  useEffect(() => zoom(options.size), [options.size])
  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => copyState(''), 1600)
    return () => clearTimeout(id)
  }, [copied])
  useEffect(() => {
    const target = pane.current!
    const term = new Terminal({
      theme,
      allowTransparency: false,
      cursorBlink: true,
      cursorStyle: 'bar',
      fontFamily: '"JetBrains Mono Variable", monospace',
      fontSize: font,
      lineHeight: options.lineHeight,
      scrollback: options.buffer,
      minimumContrastRatio: 4.5,
      screenReaderMode: true,
    })
    const fit = new FitAddon(),
      finder = new SearchAddon()
    term.loadAddon(fit)
    sizing.current = fit
    term.loadAddon(finder)
    terminal.current = term
    search.current = finder
    term.open(target)
    let disposed = false,
      frame = 0
    function resize() {
      if (disposed || frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        if (!disposed && target.clientWidth && target.clientHeight) fit.fit()
      })
    }
    const observer = new ResizeObserver(resize)
    observer.observe(target)
    void document.fonts.load('15px "JetBrains Mono Variable"').then(resize)
    const recording = recorder(
      host.name,
      host.retention ?? 30,
      () => term,
      (message) => {
        record(false)
        feedback.error(message)
      },
    )
    capture.current = recording
    const link = transport(term, target, session, report, recording.output)
    channel.current = link
    term.onBell(bell)
    function pasted(e: ClipboardEvent) {
      if (!e.clipboardData) return
      e.preventDefault()
      e.stopPropagation()
      handlePaste(e.clipboardData.getData('text/plain'))
    }
    target.addEventListener('paste', pasted, true)
    target.addEventListener('mouseup', selection)
    target.addEventListener('contextmenu', rightClick, true)
    term.attachCustomKeyEventHandler((e) => {
      if (!shortcutsEnabled()) return true
      if (e.type !== 'keydown') return true
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyC') {
        e.preventDefault()
        copy()
        return false
      }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyV') return false
      return !e.defaultPrevented
    })
    function saveLog() {
      recording.flush()
    }
    window.addEventListener('pagehide', saveLog)
    return () => {
      disposed = true
      window.removeEventListener('pagehide', saveLog)
      recording.set(false)
      link.dispose()
      target.removeEventListener('paste', pasted, true)
      target.removeEventListener('mouseup', selection)
      target.removeEventListener('contextmenu', rightClick, true)
      cancelAnimationFrame(frame)
      observer.disconnect()
      term.dispose()
      terminal.current = null
      sizing.current = null
      search.current = null
    }
  }, [nonce, host.id])
  useEffect(() => capture.current?.set(recording), [recording])
  useEffect(() => {
    const term = terminal.current
    if (!term) return
    const palette =
      options.theme === 'Paper'
        ? {
            background: '#faf9ff',
            foreground: '#242035',
            cursor: '#52359b',
            selectionBackground: '#dcd4fa',
          }
        : options.theme === 'Midnight'
          ? { background: '#050910', foreground: '#d0e6ff' }
          : {}
    const colors = { ...theme, ...palette }
    if (options.background) colors.background = options.background
    if (options.foreground) colors.foreground = options.foreground
    pane.current!.style.background = colors.background
    term.options = {
      theme: colors,
      scrollback: options.buffer,
      cursorStyle: options.cursor,
      cursorBlink: options.blink,
      fontFamily:
        options.font === 'JetBrains Mono'
          ? '"JetBrains Mono Variable", monospace'
          : options.font + ', monospace',
      lineHeight: options.lineHeight,
      smoothScrollDuration:
        options.smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 75 : 0,
    }
    if (active) sizing.current?.fit()
  }, [preferences, host.terminal, active])
  useEffect(() => {
    if (!active || !options.gpu || !terminal.current) return
    let disposed = false,
      release: (() => void) | undefined
    void import('@xterm/addon-webgl')
      .then(({ WebglAddon }) => {
        if (disposed || !terminal.current) return
        const addon = new WebglAddon()
        terminal.current.loadAddon(addon)
        release = () => addon.dispose()
        addon.onContextLoss(() => {
          release?.()
          release = undefined
        })
      })
      .catch(() => {
        /* xterm keeps its DOM renderer when WebGL is unavailable. */
      })
    return () => {
      disposed = true
      release?.()
    }
  }, [active, options.gpu])
  useEffect(() => {
    const t = terminal.current
    if (!active || !t) return
    t.options.fontSize = font
    sizing.current?.fit()
    if (!finding && !covered && !paste && !confirmRecord) t.focus()
    function key(e: KeyboardEvent) {
      if (!options.shortcuts || covered || paste || confirmRecord) return
      if (e.target instanceof Element && !e.target.closest('.sshSession')) return
      if (!e.ctrlKey || !e.shiftKey) return
      if (e.code === 'KeyF') find(true)
      else if (e.code === 'Equal') zoom((n) => Math.min(26, n + 1))
      else if (e.code === 'Minus') zoom((n) => Math.max(11, n - 1))
      else if (e.code === 'Digit0') zoom(options.size)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [active, font, finding, covered, paste, confirmRecord, options.size, options.shortcuts])
  function lookup(q: string, back = false) {
    const found = back ? search.current?.findPrevious(q) : search.current?.findNext(q)
    setMatches(q && !found ? 'No match' : '')
  }
  const trouble =
    reason?.startsWith('Authentication') ||
    reason?.includes('host key') ||
    reason?.includes('Host key') ||
    reason?.includes('PuTTY')
  const title = locked
    ? 'Session locked'
    : challenge
      ? 'Verify the host key'
      : phase === 'Resuming'
        ? 'Connection interrupted'
        : reason === 'Idle timeout.'
          ? 'Idle timeout'
          : reason?.startsWith('Host key changed')
            ? 'Host key changed'
            : reason?.startsWith('Authentication')
              ? 'Authentication failed'
              : trouble
                ? 'Check connection settings'
                : 'Session disconnected'
  return (
    <section hidden={!active} className="sshSession">
      <div className="sshPane" ref={pane} inert={covered || !!paste || confirmRecord} />
      {finding && (
        <div className="sshFind">
          <input
            aria-label="Search terminal"
            placeholder="Find in scrollback"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              lookup(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') find(false)
              if (e.key === 'Enter') lookup(query, e.shiftKey)
            }}
          />
          {matches}
          <button aria-label="Previous result" onClick={() => lookup(query, true)}>
            <ArrowUp />
          </button>
          <button aria-label="Next result" onClick={() => lookup(query)}>
            <ArrowDown />
          </button>
          <button aria-label="Close search" onClick={() => find(false)}>
            <X />
          </button>
        </div>
      )}
      {(covered || paste || confirmRecord) && (
        <div className="sshVeil">
          <div className="sshNotice" role="dialog" aria-label={title}>
            <img
              src={
                locked ? '/orbi-rest.svg' : challenge || trouble ? '/lab-ssh.svg' : '/orbi-lookout.svg'
              }
              alt=""
            />
            <h2>{paste ? 'Paste multiple lines?' : confirmRecord ? 'Record this session?' : title}</h2>
            {paste ? (
              <>
                <p>New lines can execute commands immediately.</p>
                <pre>
                  {paste.slice(0, 1200)}
                  {paste.length > 1200 ? '…' : ''}
                </pre>
                <div>
                  <button onClick={() => askPaste('')}>Cancel</button>
                  <button
                    onClick={() => {
                      terminal.current?.paste(paste)
                      askPaste('')
                    }}
                  >
                    Paste
                  </button>
                </div>
              </>
            ) : confirmRecord ? (
              <>
                <p>
                  Output may include secrets and echoed commands. Private recordings expire in{' '}
                  {host.retention ?? 30} days.
                </p>
                <div>
                  <button onClick={() => askRecord(false)}>Cancel</button>
                  <button
                    onClick={() => {
                      record(true)
                      askRecord(false)
                    }}
                  >
                    Start recording
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>
                  {host.name} · {host.username}@{host.address}:{host.port} · {duration}
                </p>
                {challenge ? (
                  <>
                    <code>
                      {challenge.ip} · {challenge.fingerprint}
                    </code>
                    <p>Compare this fingerprint with your server administrator.</p>
                  </>
                ) : (
                  <p>
                    {locked
                      ? 'Away for 5 minutes. Enter your Orbitail password to continue.'
                      : reason === 'Idle timeout.'
                        ? 'No terminal input. Reconnect to start a new shell.'
                        : reason}
                    {retryAt && ` · Retrying in ${Math.max(0, Math.ceil((retryAt - now) / 1000))}s`}
                  </p>
                )}
                <div>
                  <button onClick={close}>Close</button>
                  {ended && <button onClick={() => viewOutput(true)}>View output</button>}
                  {ended && state.resumable && (
                    <button onClick={() => channel.current?.resume()}>Resume shell</button>
                  )}
                  {locked ? (
                    <button onClick={() => unlock(() => channel.current?.resume())}>Unlock</button>
                  ) : challenge ? (
                    <button onClick={() => verify(challenge)}>Review host and save key</button>
                  ) : trouble && edit ? (
                    <button onClick={edit}>Edit host</button>
                  ) : phase === 'Resuming' ? (
                    retryAt ? (
                      <button onClick={() => channel.current?.resume()}>Resume now</button>
                    ) : null
                  ) : (
                    <button onClick={reconnect}>Reconnect</button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      <div className="sshBar">
        <span data-phase={phase} aria-live="polite">
          {phase}
        </span>
        {phase === 'Connected' && (
          <>
            <span className="sshMetrics">
              {duration}
              {state.ms !== undefined && ` · ${state.ms} ms`}
            </span>
            {idle <= 60 && <strong role="alert">Idle timeout in {Math.max(0, idle)}s</strong>}
            {settings.enableUploads && (
              <button
                className={recording ? 'sshRec' : ''}
                title={recording ? 'Stop and save recording' : 'Record output'}
                aria-label={recording ? 'Stop recording' : 'Record output'}
                onClick={() => (recording ? record(false) : askRecord(true))}
              >
                {recording ? (
                  <>
                    <Square /> REC
                  </>
                ) : (
                  <Circle />
                )}
              </button>
            )}
          </>
        )}
        {view && <button onClick={reconnect}>Reconnect</button>}
        <span className="spacer" />
        {copied}
        {!covered && (
          <>
            <button title="Copy selection (Ctrl Shift C)" aria-label="Copy selection" onClick={copy}>
              <Copy />
            </button>
            <button
              title="Search (Ctrl Shift F)"
              aria-label="Search terminal"
              onClick={() => find(true)}
            >
              <Search />
            </button>
            <button aria-label="Smaller font" onClick={() => zoom((n) => Math.max(11, n - 1))}>
              <Minus />
            </button>
            <button aria-label="Reset font" onClick={() => zoom(options.size)}>
              {font}px
            </button>
            <button aria-label="Larger font" onClick={() => zoom((n) => Math.min(26, n + 1))}>
              <Plus />
            </button>
          </>
        )}
      </div>
    </section>
  )
}
