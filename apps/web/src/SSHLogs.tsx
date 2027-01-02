import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Drawer, Form, Input, InputNumber, Segmented, Slider, Tag } from 'antd'
import {
  ArrowLeft,
  Download,
  FileText,
  Lock,
  Paperclip,
  Pause,
  Play,
  Share2,
  Trash2,
  Users,
} from 'lucide-react'
import type { SSHLog, SSHRecording } from '@ops/shared'
import { FileDrop } from './FileDrop'
import { api, dayjs, useOps, refresh } from './store'
import { useDaily } from './daily'
import { drawerSize, EmptyWork, Loading, useFeedback } from './Feedback'
import { Select, Popconfirm } from './Pickers'
import { castText, readRecording } from './sshRecording'

function plain(text: string) {
  // Interpret neither terminal control sequences nor HTML from imported recordings.
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007]*?(?:\u0007|\u001b\\)|.)/gs, '')
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
  )
}
function download(title: string, ext: string, text: string) {
  const a = document.createElement('a')
  a.download = title.replace(/[^\w .-]/g, '_') + ext
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
function Player({ log }: { log: SSHRecording }) {
  const [time, seek] = useState(0)
  const [speed, rate] = useState(1)
  const [playing, play] = useState(false)
  const screen = useRef<HTMLPreElement>(null)
  const duration = log.events.at(-1)![0]
  const frames = useMemo(() => log.events.map(([t, , text]) => ({ t, text: plain(text) })), [log])
  useEffect(() => {
    if (!playing) return
    const start = performance.now(),
      initial = time
    const timer = setInterval(() => {
      const next = initial + ((performance.now() - start) * speed) / 1000
      seek(Math.min(next, duration))
      if (next >= duration) play(false)
    }, 100)
    return () => clearInterval(timer)
  }, [playing, speed, duration])
  useEffect(() => {
    if (screen.current) screen.current.scrollTop = screen.current.scrollHeight
  }, [time])
  return (
    <>
      <pre className="sshPlayback" ref={screen}>
        {frames
          .filter((f) => f.t <= time)
          .map((f) => f.text)
          .join('')}
      </pre>
      <div className="row">
        <Button
          icon={playing ? <Pause /> : <Play />}
          aria-label={playing ? 'Pause' : 'Play'}
          disabled={!duration}
          onClick={() => {
            if (time === duration) seek(0)
            play(!playing)
          }}
        />
        <Slider
          className="spacer"
          value={time}
          onChange={(v) => {
            play(false)
            seek(v)
          }}
          step={0.1}
          min={0}
          max={duration || 1}
        />
        <small>
          {time.toFixed(1)} / {duration.toFixed(1)}s
        </small>
        <Select
          value={speed}
          onChange={rate}
          options={[0.5, 1, 2, 4].map((value) => ({ value, label: `${value}×` }))}
        />
      </div>
    </>
  )
}
function Attach({ title, text, close }: { title: string; text: string; close: () => void }) {
  const { data, me } = useOps()
  const [kind, select] = useState('daily')
  const [day, setDay] = useState(dayjs().format('YYYY-MM-DD'))
  const daily = useDaily({ from: day, to: day, member: me.id }, kind === 'daily' && !!day)
  const [target, choose] = useState<string>()
  const [name, rename] = useState(title)
  const [note, describe] = useState('')
  const [busy, wait] = useState(false)
  const feedback = useFeedback()
  const items =
    kind === 'daily'
      ? (daily.data ?? [])
      : (kind === 'tasks' ? data.tasks : data.schedules).filter((i) => !i.archived)
  async function submit() {
    if (!target || !text.trim() || !name.trim()) return
    wait(true)
    try {
      const body = new FormData()
      body.append(
        'file',
        new File(
          [(note.trim() ? note.trim() + '\n\n' : '') + text],
          name.trim().replace(/[^\w .-]/g, '_') + '.txt',
          { type: 'text/plain' },
        ),
      )
      await api(`${kind}/${target}/files`, 'POST', body)
      feedback.success('Transcript attached.')
      void refresh()
      close()
    } catch (e) {
      feedback.error((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <Drawer
      open
      title="Attach reviewed text"
      size={drawerSize.preview}
      onClose={close}
      footer={
        <Button
          block
          type="primary"
          loading={busy}
          disabled={!target || !name.trim() || !text.trim()}
          onClick={submit}
        >
          Attach to record
        </Button>
      }
    >
      <Form layout="vertical">
        <Form.Item label="Destination">
          <Segmented
            block
            value={kind}
            onChange={(v) => {
              select(v)
              choose(undefined)
            }}
            options={[
              { value: 'daily', label: 'Activity' },
              { value: 'tasks', label: 'Task' },
              { value: 'schedules', label: 'Event' },
            ]}
          />
        </Form.Item>
        {kind === 'daily' && (
          <Form.Item label="Activity date">
            <Input
              type="date"
              value={day}
              onChange={(e) => {
                setDay(e.target.value)
                choose(undefined)
              }}
            />
          </Form.Item>
        )}
        <Form.Item
          label="Record"
          extra={daily.error && kind === 'daily' ? daily.error.message : undefined}
        >
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            value={target}
            onChange={choose}
            options={items.map((i) => ({ value: i.id, label: i.title }))}
          />
        </Form.Item>
        <Form.Item label="File title">
          <Input value={name} maxLength={120} onChange={(e) => rename(e.target.value)} />
        </Form.Item>
        <Form.Item label="Notes">
          <Input.TextArea value={note} onChange={(e) => describe(e.target.value)} maxLength={2000} />
        </Form.Item>
        <p>
          Anyone with access to this record can read this separate text file. It stays attached after the
          original recording expires.
        </p>
      </Form>
    </Drawer>
  )
}

export default function SSHLogs({
  send,
  close,
}: {
  send: (path: string, data?: unknown, method?: string) => Promise<unknown>
  close: () => void
}) {
  const { me, name, settings } = useOps()
  const feedback = useFeedback()
  const [selected, pick] = useState<SSHLog>()
  const [busy, wait] = useState(false)
  const [recording, load] = useState<SSHRecording>()
  const [text, review] = useState('')
  const [attach, setAttach] = useState(false)
  const [retention, keep] = useState(30)
  const [mode, show] = useState('Playback')
  const [importing, toggle] = useState(false)
  const field = useRef<React.ComponentRef<typeof Input.TextArea>>(null)
  const list = useQuery({
    queryKey: ['ssh-logs', me.id],
    queryFn: async () => (await send('logs', undefined, 'GET')) as SSHLog[],
    gcTime: 0,
    retry: false,
    refetchInterval: false,
  })
  async function run(fn: () => Promise<void>) {
    wait(true)
    try {
      await fn()
    } catch (e) {
      feedback.error((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function save(title: string, value: SSHRecording) {
    if (new Blob([JSON.stringify(value)]).size > 1950000)
      throw Error('Recording too large. Choose a shorter excerpt.')
    await send('logs', { title: title.slice(0, 128), recording: value, retention })
    toggle(false)
    await list.refetch()
    feedback.success('Saved privately.')
  }
  function change(remove = false) {
    if (!selected) return
    return run(async () => {
      await send(
        'logs/' + selected.id,
        { version: selected.version, shared: !selected.shared },
        remove ? 'DELETE' : 'PUT',
      )
      pick(undefined)
      load(undefined)
      review('')
      await list.refetch()
    })
  }
  return (
    <Drawer
      open
      size={drawerSize.editor}
      onClose={close}
      title="Session logs"
      extra={
        !selected &&
        settings.enableUploads && (
          <Button onClick={() => toggle(!importing)}>{importing ? 'Cancel' : 'Import'}</Button>
        )
      }
    >
      {selected && recording ? (
        <>
          <Button
            type="text"
            icon={<ArrowLeft />}
            onClick={() => {
              pick(undefined)
              load(undefined)
              review('')
            }}
          >
            All recordings
          </Button>
          <h3>{selected.title}</h3>
          <p className="sshHint">
            {name(selected.owner)} · Expires {dayjs(selected.expires).format('D MMM YYYY')} ·{' '}
            {selected.shared ? 'Workspace' : 'Private'}
          </p>
          <Segmented block value={mode} onChange={show} options={['Playback', 'Review & redact']} />
          {mode === 'Playback' ? (
            <>
              <Player log={recording} />
              <p className="sshHint">
                Playback shows text output. Asciicast preserves terminal escapes and timing.
              </p>
              <Button
                icon={<Download />}
                onClick={() => download(selected.title, '.cast', castText(recording))}
              >
                Export original .cast
              </Button>
            </>
          ) : (
            <>
              <p>Remove sensitive lines before attaching. Edits only affect this copy.</p>
              <Input.TextArea
                ref={field}
                rows={12}
                value={text}
                spellCheck={false}
                onChange={(e) => review(e.target.value)}
              />
              <div className="row sshLogActions">
                <Button
                  onClick={() => {
                    const el = field.current?.resizableTextArea?.textArea
                    if (el && el.selectionStart !== el.selectionEnd)
                      review(text.slice(el.selectionStart, el.selectionEnd))
                  }}
                >
                  Keep selection
                </Button>
                <Button onClick={() => review(plain(recording.events.map((e) => e[2]).join('')))}>
                  Reset
                </Button>
                <Button icon={<Download />} onClick={() => download(selected.title, '.txt', text)}>
                  TXT
                </Button>
                {settings.enableUploads && (
                  <>
                    <Button icon={<Paperclip />} disabled={!text.trim()} onClick={() => setAttach(true)}>
                      Attach
                    </Button>
                    <Button
                      disabled={!text.trim() || busy}
                      onClick={() =>
                        run(() => save('Reviewed · ' + selected.title, readRecording(text, false)))
                      }
                    >
                      Save private copy
                    </Button>
                  </>
                )}
              </div>
            </>
          )}
          {selected.owner === me.id && (
            <div className="row sshLogActions">
              <Popconfirm
                title={
                  selected.shared
                    ? 'Make private again?'
                    : 'Share the complete original recording with the entire workspace?'
                }
                onConfirm={() => change()}
              >
                <Button disabled={busy} icon={<Share2 />}>
                  {selected.shared ? 'Make private' : 'Share original'}
                </Button>
              </Popconfirm>
              <Popconfirm title="Permanently delete recording?" onConfirm={() => change(true)}>
                <Button danger disabled={busy} icon={<Trash2 />}>
                  Delete
                </Button>
              </Popconfirm>
            </div>
          )}
          {attach && <Attach title={selected.title} text={text} close={() => setAttach(false)} />}
        </>
      ) : (
        <>
          {importing && (
            <>
              <p>Import output only. Input and metadata are discarded.</p>
              <Form.Item label="Keep for (days)">
                <InputNumber
                  value={retention}
                  min={1}
                  max={90}
                  precision={0}
                  onChange={(v) => keep(v ?? 30)}
                />
              </Form.Item>
              <FileDrop
                label="Import recording"
                hint="TXT or Asciicast v2 · 1 MB max"
                accept=".txt,.cast"
                limit={1}
                busy={busy}
                onFile={(file) =>
                  void run(async () => {
                    const content = await file.text()
                    let parsed
                    try {
                      parsed = readRecording(content, /\.cast$/i.test(file.name))
                    } catch {
                      throw Error('Invalid or empty recording. Use TXT or Asciicast v2.')
                    }
                    await save(file.name, parsed)
                  })
                }
              />
            </>
          )}
          <p className="sshHint">
            Only your recordings and recordings shared with the workspace appear here. Recording is off
            by default.
          </p>
          {list.isPending ? (
            <Loading compact />
          ) : list.error ? (
            <p role="alert">{list.error.message}</p>
          ) : !list.data.length ? (
            <EmptyWork icon={FileText} title="No recordings yet">
              Use Record output in a connected terminal.
            </EmptyWork>
          ) : (
            list.data.map((row) => (
              <button
                key={row.id}
                className="sshLogRow"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const value = (await send('logs/' + row.id, undefined, 'GET')) as SSHRecording
                    pick(row)
                    load(value)
                    review(plain(value.events.map((e) => e[2]).join('')))
                    show('Playback')
                  })
                }
              >
                {row.shared ? <Users /> : <Lock />}
                <span className="spacer">
                  {row.title}
                  <small>
                    {name(row.owner)} · {dayjs(row.created).format('D MMM YYYY, HH:mm')}
                  </small>
                </span>
                <Tag>{row.shared ? 'Workspace' : 'Private'}</Tag>
              </button>
            ))
          )}
        </>
      )}
    </Drawer>
  )
}
