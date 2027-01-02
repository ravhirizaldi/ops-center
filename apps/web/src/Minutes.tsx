import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Button, Checkbox, Input, Result, Segmented } from 'antd'
import { ArrowLeft, Download, Eye, Pencil, Plus, Printer, Trash2 } from 'lucide-react'
import {
  people,
  type Entity,
  type MinutesDocument,
  type MinutesRecord,
  type MinutesWrite,
} from '@ops/shared'
import { api, client, dayjs, useConnection, useGuard, useOps, writeMinutes, type Ops } from './store'
import { Loading, Retry, useFeedback } from './Feedback'
import { Dropdown, Select, AutoComplete } from './Pickers'
import { Notes, TextBox } from './Notes'
import { FileDrop } from './FileDrop'
import './workOrbit.css'
import './minutes.css'

type Meeting = Entity<'schedules'>
type Response = {
  record: MinutesRecord | null
  history: Pick<MinutesRecord, 'revision' | 'updatedAt' | 'updatedBy'>[]
}
function initial(e: Meeting, { data, settings, fmt }: Ops): MinutesDocument {
  const task = data.tasks.find((t) => t.id === e.task)
  const project = data.projects.find((p) => p.id === (e.project ?? task?.project))
  const members = people(e)
    .map((id) => data.users.find((u) => u.id === id))
    .map((u) => [u?.name, u?.position].filter(Boolean).join(' · '))
    .join('\n')
  const dates = [
    ...new Set([fmt(e.start, 'date'), fmt(dayjs(e.end).subtract(1, 'ms').toISOString(), 'date')]),
  ]
  return {
    title: e.title,
    company: settings.company,
    logo: settings.logo,
    language: 'EN',
    when: `${e.allDay ? dates.join(' – ') : `${fmt(e.start)} – ${fmt(e.end)}`} · ${settings.timezone}`,
    location: e.location,
    client: project?.client ?? '',
    project: project?.name ?? '',
    task: task?.title ?? '',
    parties: [
      { company: settings.company, role: 'Internal', people: members },
      ...(project?.client ? [{ company: project.client, role: 'Client', people: '' }] : []),
    ],
    discussion: e.minutes,
    sections: [],
    actions: [],
    signatures: false,
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
type Draft = { base: MinutesDocument; changes: Partial<MinutesDocument>; revision: number }
export default function Minutes() {
  const { id } = useParams()
  const ops = useOps()
  const { data, fmt, name, edit } = ops
  const event = data.schedules.find((e) => e.id === id)
  const navigate = useNavigate()
  const from = useLocation().state?.minutesFrom
  const message = useFeedback()
  const [revision, setRevision] = useState<number>()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Draft>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [details, expand] = useState(false)
  const [participants, showParticipants] = useState(false)
  const [finalizing, setFinalizing] = useState(false)
  const [picking, setPicking] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [filePage, setFilePage] = useState(1)
  const attachments = useQuery<{ files: NonNullable<MinutesDocument['files']>; more: boolean }>({
    queryKey: ['details', `schedules/${id}`, filePage, 'files'],
    queryFn: () => api(`schedules/${id}/details?page=${filePage}&section=files`),
    enabled: picking,
  })
  const connected = useConnection((state) => !!state.socket)
  const key = ['minutes', id, revision]
  const query = useQuery<Response>({
    queryKey: key,
    queryFn: () => api(`minutes/${id}${revision ? `?revision=${revision}` : ''}`),
    enabled: !!event,
  })
  const record = query.data?.record
  const source = record?.document ?? (event && initial(event, ops))
  const doc = source && { ...source, ...draft?.changes }
  const locked = !!revision || !!record?.finalized || !!event?.archived
  const conflict =
    draft &&
    source &&
    (locked ||
      draft.revision !== (record?.revision ?? 1) ||
      (Object.keys(draft.changes) as (keyof MinutesDocument)[]).some(
        (k) => !same(source[k], draft.base[k]) && !same(source[k], draft.changes[k]),
      ))
  useGuard(!!draft || busy || uploading)
  function change(changes: Partial<MinutesDocument>) {
    if (!source || locked) return
    setDraft((prev) => ({
      base: prev?.base ?? source,
      changes: { ...prev?.changes, ...changes },
      revision: prev?.revision ?? record?.revision ?? 1,
    }))
  }
  async function save(action: MinutesWrite['action']) {
    if (!event || !doc || busy || conflict) return
    setBusy(true)
    setFinalizing(action === 'finalize')
    try {
      const ack = await writeMinutes({
        event: event.id,
        version: record?.version ?? 0,
        action,
        document: doc,
      })
      await client.cancelQueries({ queryKey: key })
      client.setQueryData<Response>(key, (current) => {
        if (current?.record && current.record.version > ack.version) return current
        return {
          record: { ...ack, document: doc },
          history: [ack, ...(current?.history ?? []).filter((h) => h.revision !== ack.revision)],
        }
      })
      setDraft((current) => {
        if (!current || current === draft) return undefined
        const changes = Object.fromEntries(
          Object.entries(current.changes).filter(
            ([key, value]) => !same(value, doc[key as keyof MinutesDocument]),
          ),
        )
        return Object.keys(changes).length ? { ...current, base: doc, changes } : undefined
      })
      if (action !== 'save') setEditing(action === 'revise')
      if (!record) void client.invalidateQueries({ queryKey: ['minutes', 'index'] })
    } catch (e) {
      setError((e as Error).message)
      void query.refetch()
    } finally {
      setBusy(false)
      setFinalizing(false)
    }
  }
  useEffect(() => {
    if (!connected || !draft || busy || error || conflict) return
    const timer = setTimeout(() => void save('save'), 650)
    return () => clearTimeout(timer)
  }, [connected, draft, busy, error, conflict, record?.version])
  if (!event || !doc) return <Result status="404" title="Event not found" />
  if (query.isPending) return <Loading />
  if (query.error && !query.data) return <Retry error={query.error} retry={query.refetch} />
  const exists = !!record || !!event.minutes || editing || !!draft
  const write = editing && !locked
  const tables = doc.tables ?? []
  const files = doc.files ?? []
  const members = data.users
    .filter((u) => u.active && !u.archived)
    .map((u) => ({ value: `${u.name} (@${u.username})`, id: u.id }))
  const upload = async (file: File) => {
    const form = new FormData()
    form.set('file', file)
    setUploading(true)
    try {
      await api(`schedules/${id}/files`, 'POST', form)
      setFilePage(1)
      await attachments.refetch()
    } catch (e) {
      message.error((e as Error).message)
    } finally {
      setUploading(false)
    }
  }
  const ind = doc.language === 'ID'
  const label = ind ? 'Notulen Rapat' : 'Minutes of Meeting'
  const headings = ind
    ? ['Agenda', 'Keputusan', 'Rapat berikutnya', 'Lainnya']
    : ['Agenda', 'Decisions', 'Next meeting', 'Custom section']
  const title = `MoM-${event.id.slice(0, 8).toUpperCase()}-R${record?.revision ?? 1}`
  const fields = {
    title: ind ? 'Judul' : 'Title',
    when: ind ? 'Waktu' : 'Date & time',
    location: ind ? 'Lokasi' : 'Location',
    client: ind ? 'Klien' : 'Client',
    project: ind ? 'Proyek' : 'Project',
    task: ind ? 'Tugas' : 'Task',
  }
  const backLabel = from === 'list' ? 'Back to MoM' : from === 'preview' ? 'Back' : 'Back to event'
  const back = () => {
    if (from) return navigate(-1)
    return navigate(`/schedules/${id}?tab=overview`, { replace: true })
  }
  const exporting = async (format: string) => {
    const printWindow = format === 'print' ? window.open() : null
    if (format === 'print' && !printWindow) {
      message.error('Allow pop-ups to print, or download the PDF.')
      return
    }
    try {
      await (await import('./minutesExport')).downloadMinutes(doc, title, format, printWindow)
    } catch (e) {
      printWindow?.close()
      message.error((e as Error).message)
    }
  }
  return (
    <section className="page minutesPage">
      <div className={ops.mobile ? 'toolbar' : 'workOrbit deskBanner minutesTools'}>
        <Button icon={<ArrowLeft />} aria-label={backLabel} title={backLabel} onClick={back} />
        <div className={ops.mobile ? undefined : 'orbitTitle'}>
          {!ops.mobile && <img src="/orbi-logbook.svg" alt="" />}
          <div>
            <h1>Minutes of Meeting</h1>
            <span className={ops.mobile ? 'muted' : undefined} role="status">
              {!connected
                ? 'Reconnecting…'
                : busy
                  ? 'Saving…'
                  : conflict
                    ? 'Conflict'
                    : error
                      ? 'Not saved'
                      : draft
                        ? 'Unsaved'
                        : record?.finalized
                          ? 'Finalized'
                          : record
                            ? `Saved · ${name(record.updatedBy)}`
                            : ''}
            </span>
          </div>
        </div>
        <div className="spacer" />
        {exists && !write && (
          <>
            {!!query.data?.history.length && (
              <Select
                aria-label="Version history"
                value={revision ?? 0}
                onChange={(v) => setRevision(v || undefined)}
                options={query.data.history.map((h, i) => ({
                  value: i ? h.revision : 0,
                  label: `Rev ${h.revision} · ${fmt(h.updatedAt, 'date')}`,
                }))}
              />
            )}
            <Button icon={<Printer />} onClick={() => void exporting('print')}>
              Print
            </Button>
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  { key: 'pdf', label: 'PDF' },
                  { key: 'docx', label: 'Word (.docx)' },
                ],
                onClick: ({ key }) => void exporting(key),
              }}
            >
              <Button icon={<Download />}>Download</Button>
            </Dropdown>
            {!revision && !event.archived && (
              <Button
                type="primary"
                icon={<Pencil />}
                disabled={busy || !!draft}
                onClick={() => (record?.finalized ? void save('revise') : setEditing(true))}
              >
                {record?.finalized ? 'New revision' : 'Edit document'}
              </Button>
            )}
          </>
        )}
        {write && (
          <>
            <Button icon={<Eye />} disabled={busy || !!draft} onClick={() => setEditing(false)}>
              Preview
            </Button>
            <Button
              type="primary"
              disabled={!connected || uploading || busy || !!draft}
              onClick={() => void save('finalize')}
            >
              Finalize
            </Button>
          </>
        )}
      </div>
      {!busy && (conflict || error) && (
        <div className="row" role="alert">
          {conflict
            ? 'Another edit changed the same section. Download your copy before reloading.'
            : error}
          <Button onClick={() => void exporting('docx')}>Download my copy</Button>
          {conflict ? (
            <Button
              onClick={() => {
                setError('')
                setDraft(undefined)
                setEditing(false)
              }}
            >
              Discard mine & reload
            </Button>
          ) : (
            <Button
              onClick={() => {
                setError('')
                void query.refetch()
              }}
            >
              Retry
            </Button>
          )}
        </div>
      )}
      <div className="scroll">
        {!exists ? (
          <div className="surface libraryEmpty">
            <img src="/orbi-logbook.svg" alt="" />
            <h2>{event.title}</h2>
            <p>{doc.when}</p>
            {!event.archived && (
              <Button
                type="primary"
                icon={<Plus />}
                onClick={() => {
                  setEditing(true)
                  change({})
                }}
              >
                Create Minutes of Meeting
              </Button>
            )}
          </div>
        ) : (
          <article className="surface minutesPaper" inert={finalizing}>
            <header>
              {doc.logo && <img src={`/api/files/${doc.logo}?preview=1`} alt="" />}
              <div>
                <strong>{doc.company}</strong>
                <small>{title}</small>
              </div>
              {write ? (
                <Segmented<'EN' | 'ID'>
                  options={['EN', 'ID']}
                  value={doc.language}
                  onChange={(language) => change({ language })}
                />
              ) : (
                <b>{label}</b>
              )}
            </header>
            <h2>{doc.title}</h2>
            {write && (
              <Button type="link" onClick={() => expand(!details)}>
                {details ? 'Done' : 'Edit meeting information'}
              </Button>
            )}
            <dl>
              {Object.entries(fields).map(([field, label]) => {
                const key = field as keyof typeof fields
                return write && details ? (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>
                      <Input
                        aria-label={label}
                        value={doc[key]}
                        onChange={(e) => change({ [key]: e.target.value })}
                      />
                    </dd>
                  </div>
                ) : key !== 'title' && doc[key] ? (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{doc[key]}</dd>
                  </div>
                ) : null
              })}
            </dl>
            <h3>
              {ind ? 'Peserta' : 'Participants'}{' '}
              {write && (
                <Button
                  type="link"
                  size="small"
                  aria-expanded={participants}
                  onClick={() => showParticipants(!participants)}
                >
                  {participants ? 'Done' : 'Edit participants'}
                </Button>
              )}
            </h3>
            {write && !participants ? (
              <div className="muted">
                {doc.parties
                  .map((p) => `${p.company} (${p.people.split('\n').filter(Boolean).length})`)
                  .join(' · ')}
              </div>
            ) : (
              <div className="momParties">
                {doc.parties.map((party, i) => {
                  const update = (values: Partial<typeof party>) =>
                    change({ parties: doc.parties.map((p, n) => (n === i ? { ...p, ...values } : p)) })
                  return (
                    <section key={i}>
                      {write ? (
                        <>
                          <div className="row">
                            <AutoComplete
                              placeholder="Company"
                              value={party.company}
                              options={[...data.clients, ...data.upstreams]
                                .filter((c) => !c.archived)
                                .map((c) => ({ value: c.name }))}
                              onChange={(company) => update({ company })}
                            />
                            <Button
                              type="text"
                              icon={<Trash2 />}
                              aria-label="Remove party"
                              onClick={() => change({ parties: doc.parties.filter((_, n) => n !== i) })}
                            />
                          </div>
                          <Input
                            placeholder="Role"
                            value={party.role}
                            onChange={(e) => update({ role: e.target.value })}
                          />
                          <Input.TextArea
                            autoSize={{ minRows: 2 }}
                            placeholder="Name · Position, one per line"
                            value={party.people}
                            onChange={(e) => update({ people: e.target.value })}
                          />
                        </>
                      ) : (
                        <>
                          <strong>{party.company}</strong>
                          <small>{party.role}</small>
                          <p>{party.people}</p>
                        </>
                      )}
                    </section>
                  )
                })}
              </div>
            )}
            {write && participants && (
              <Button
                type="link"
                icon={<Plus />}
                onClick={() =>
                  change({ parties: [...doc.parties, { company: '', role: '', people: '' }] })
                }
              >
                Add party
              </Button>
            )}
            <h3>{ind ? 'Pembahasan' : 'Discussion'}</h3>
            {write ? (
              <TextBox
                label="Discussion"
                showCount={false}
                value={doc.discussion}
                onChange={(discussion) => change({ discussion })}
              />
            ) : (
              <Notes text={doc.discussion} />
            )}
            {doc.sections.map((section, i) => {
              const update = (values: Partial<typeof section>) =>
                change({ sections: doc.sections.map((s, n) => (n === i ? { ...s, ...values } : s)) })
              return (
                <section key={i}>
                  {write ? (
                    <>
                      <div className="row">
                        <Input
                          placeholder="Section title"
                          value={section.heading}
                          onChange={(e) => update({ heading: e.target.value })}
                        />
                        <Button
                          icon={<Trash2 />}
                          aria-label="Remove section"
                          onClick={() => change({ sections: doc.sections.filter((_, n) => n !== i) })}
                        />
                      </div>
                      <TextBox
                        label={section.heading || 'Notes'}
                        showCount={false}
                        value={section.text}
                        onChange={(text) => update({ text })}
                      />
                    </>
                  ) : (
                    <>
                      <h3>{section.heading}</h3>
                      <Notes text={section.text} />
                    </>
                  )}
                </section>
              )
            })}
            {tables.map((table, i) => {
              const update = (rows: string[][]) =>
                change({ tables: tables.map((t, n) => (n === i ? rows : t)) })
              return (
                <section key={i}>
                  <div className="momTable">
                    <table>
                      <tbody>
                        {table.map((row, r) => (
                          <tr key={r}>
                            {row.map((value, c) => (
                              <td key={c}>
                                {write ? (
                                  <Input.TextArea
                                    autoSize
                                    aria-label={`Row ${r + 1} column ${c + 1}`}
                                    value={value}
                                    onChange={(e) =>
                                      update(
                                        table.map((cells, j) =>
                                          j === r
                                            ? cells.map((cell, k) => (k === c ? e.target.value : cell))
                                            : cells,
                                        ),
                                      )
                                    }
                                  />
                                ) : (
                                  value
                                )}
                              </td>
                            ))}
                            {write && table.length > 1 && (
                              <td>
                                <Button
                                  type="text"
                                  icon={<Trash2 />}
                                  aria-label="Remove row"
                                  onClick={() => update(table.filter((_, j) => j !== r))}
                                />
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {write && (
                    <div className="row">
                      <Button
                        disabled={table.length >= 100}
                        onClick={() => update([...table, table[0].map(() => '')])}
                      >
                        Add row
                      </Button>
                      <Button
                        disabled={table[0].length >= 8}
                        onClick={() => update(table.map((row) => [...row, '']))}
                      >
                        Add column
                      </Button>
                      <Button
                        disabled={table[0].length <= 1}
                        onClick={() => update(table.map((row) => row.slice(0, -1)))}
                      >
                        Remove last column
                      </Button>
                      <Button onClick={() => change({ tables: tables.filter((_, n) => n !== i) })}>
                        Remove table
                      </Button>
                    </div>
                  )}
                </section>
              )
            })}
            {!!doc.actions.length && <h3>{ind ? 'Tindak lanjut' : 'Action items'}</h3>}
            {doc.actions.map((item, i) => (
              <div key={i} className="momAction">
                {write ? (
                  <>
                    {(['description', 'owner', 'due'] as const).map((key) =>
                      key === 'owner' ? (
                        <AutoComplete
                          key={key}
                          placeholder="PIC · Company"
                          options={members}
                          value={item.owner}
                          onChange={(owner) =>
                            change({
                              actions: doc.actions.map((a, n) => (n === i ? { ...a, owner } : a)),
                            })
                          }
                        />
                      ) : (
                        <Input
                          key={key}
                          type={key === 'due' ? 'date' : 'text'}
                          placeholder={key}
                          value={item[key]}
                          onChange={(e) =>
                            change({
                              actions: doc.actions.map((a, n) =>
                                n === i ? { ...a, [key]: e.target.value } : a,
                              ),
                            })
                          }
                        />
                      ),
                    )}
                    <Button
                      aria-label="Remove action"
                      icon={<Trash2 />}
                      onClick={() => change({ actions: doc.actions.filter((_, n) => n !== i) })}
                    />
                  </>
                ) : (
                  <>
                    <span>{item.description}</span>
                    <span>{item.owner}</span>
                    <span>{item.due}</span>
                    {!revision && !event.archived && members.some((m) => m.value === item.owner) && (
                      <Button
                        className="momTools"
                        size="small"
                        onClick={() =>
                          edit('tasks', undefined, {
                            title: item.description.slice(0, 150),
                            project: event.project,
                            assignee: members.find((m) => m.value === item.owner)?.id,
                            description: `${doc.title} · ${location.origin}/schedules/${event.id}/minutes`,
                            start: item.due && item.due < ops.today ? item.due : ops.today,
                            end: item.due || ops.today,
                          })
                        }
                      >
                        Create task
                      </Button>
                    )}
                  </>
                )}
              </div>
            ))}
            {!!files.length && <h3>{ind ? 'Lampiran' : 'Attachments'}</h3>}
            {files.map((file) => (
              <section key={file.id}>
                {file.mime.startsWith('image/') && (
                  <img className="momImage" alt={file.name} src={`/api/files/${file.id}?preview=1`} />
                )}
                <a href={`/api/files/${file.id}`} download>
                  {file.name}
                </a>
                {write && (
                  <Button
                    type="text"
                    icon={<Trash2 />}
                    aria-label="Remove attachment"
                    onClick={() => change({ files: files.filter((f) => f.id !== file.id) })}
                  />
                )}
              </section>
            ))}
            {write && picking && (
              <section>
                <h3>Choose event files</h3>
                {ops.can('schedules', event) && (
                  <FileDrop label="Upload to event" busy={uploading} onFile={upload} />
                )}
                {attachments.error ? (
                  <Retry error={attachments.error} retry={attachments.refetch} />
                ) : attachments.isPending ? (
                  <Loading />
                ) : (
                  <div className="row">
                    {!attachments.data.files.length && <span>No event files yet.</span>}
                    {attachments.data.files.map(({ id, name, mime }) => (
                      <Button
                        key={id}
                        disabled={files.length >= 20 || files.some((f) => f.id === id)}
                        onClick={() => change({ files: [...files, { id, name, mime }] })}
                      >
                        {name}
                      </Button>
                    ))}
                    {filePage > 1 && <Button onClick={() => setFilePage(filePage - 1)}>Previous</Button>}
                    {attachments.data.more && (
                      <Button onClick={() => setFilePage(filePage + 1)}>Next</Button>
                    )}
                  </div>
                )}
              </section>
            )}
            {write && (
              <div className="row momTools">
                <Button
                  disabled={tables.length >= 10}
                  icon={<Plus />}
                  onClick={() =>
                    change({
                      tables: [
                        ...tables,
                        [
                          ['', ''],
                          ['', ''],
                        ],
                      ],
                    })
                  }
                >
                  Table
                </Button>
                <Button onClick={() => setPicking(!picking)}>{picking ? 'Done' : 'Attachments'}</Button>
                <Dropdown
                  trigger={['click']}
                  menu={{
                    items: headings.map((label, i) => ({ key: String(i), label })),
                    onClick: ({ key }) =>
                      change({
                        sections: [
                          ...doc.sections,
                          {
                            heading: key === '3' ? '' : headings[Number(key)],
                            text: '',
                          },
                        ],
                      }),
                  }}
                >
                  <Button icon={<Plus />}>Add section</Button>
                </Dropdown>
                <Button
                  icon={<Plus />}
                  onClick={() =>
                    change({ actions: [...doc.actions, { description: '', owner: '', due: '' }] })
                  }
                >
                  Action item
                </Button>
                <Checkbox
                  checked={doc.signatures}
                  onChange={(e) => change({ signatures: e.target.checked })}
                >
                  Signatures
                </Checkbox>
              </div>
            )}
            {doc.signatures && (
              <>
                <h3>{ind ? 'Persetujuan' : 'Acknowledgement'}</h3>
                <div className="momParties">
                  {doc.parties.map((party, i) => (
                    <div className="momSignature" key={i}>
                      {party.company}
                    </div>
                  ))}
                </div>
              </>
            )}
            {record && (
              <footer>
                {title} · {name(record.author)} · {fmt(record.updatedAt)}
              </footer>
            )}
          </article>
        )}
      </div>
    </section>
  )
}
