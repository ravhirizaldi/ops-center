import { useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { App, Button, Drawer, Form, Input } from 'antd'
import { Link2, Plus, X } from 'lucide-react'
import { labEntry, labInput, labLink, type LabEntry, type LabLink } from '@ops/shared'
import { api, options, useDelay, useGuard, useOps } from './store'
import { discardChanges, useFeedback } from './Feedback'
import { Select } from './Pickers'
import { searchMenus, searchMore, searchRecords } from './workspaceSearch'
import { referenceName, type EditorDraft } from './labStore'

function References({
  value = [],
  onChange,
  entries,
}: {
  value?: LabLink[]
  onChange?: (next: LabLink[]) => void
  entries: LabEntry[]
}) {
  const ops = useOps()
  const { data, me } = ops
  const [text, set] = useState('')
  const q = text.trim()
  const term = useDelay(q)
  const direct = labLink.safeParse({ label: '', href: q })
  const remote = useQuery({
    queryKey: ['lab-references', me.id, me.team, term],
    queryFn: () => searchMore(term),
    enabled:
      term === q && term.length >= 2 && term.length <= 150 && !direct.success && !term.includes('://'),
    gcTime: 0,
    refetchInterval: false,
  })
  function add(link: LabLink) {
    if (value.some((l) => l.href === link.href)) return
    onChange?.([...value, link])
    set('')
  }
  const choices =
    q && !direct.success
      ? [
          ...searchRecords(data, q, () => {}).slice(0, 6),
          ...searchMenus(q, ops).slice(0, 5),
          ...(term === q ? (remote.data ?? []) : []),
        ]
      : []
  function paste() {
    if (!direct.success) return
    const url = new URL(direct.data.href, location.origin)
    const href = url.origin === location.origin ? url.pathname + url.search + url.hash : url.href
    if (labLink.safeParse({ href, label: '' }).success) add({ href, label: '' })
  }
  return (
    <div className="labLinks">
      {value.map((l) => (
        <div className="row" key={l.href}>
          <Link2 />
          <span className="grow">
            {entries.find((r) => l.href === `/labs/items/${r.id}`)?.title ?? referenceName(data, l)}
          </span>
          <Button
            type="text"
            icon={<X />}
            aria-label={`Remove ${referenceName(data, l)}`}
            onClick={() => onChange?.(value.filter((v) => v.href !== l.href))}
          />
        </div>
      ))}
      {value.length < 20 && (
        <>
          <div className="row">
            <Input
              aria-label="Link a record or URL"
              prefix={<Link2 />}
              placeholder="Find workspace records or paste an HTTPS URL"
              value={text}
              maxLength={2000}
              allowClear
              onChange={(e) => set(e.target.value)}
              onPressEnter={(e) => {
                e.preventDefault()
                paste()
              }}
            />
            {direct.success && (
              <Button icon={<Plus />} onClick={paste}>
                Link
              </Button>
            )}
          </div>
          {q && !direct.success && (
            <div className="labMatches">
              {choices.map((r) => (
                <button
                  className="plain"
                  type="button"
                  key={r.path + r.label}
                  disabled={value.some((v) => v.href === r.path)}
                  onClick={() =>
                    add({
                      href: r.path,
                      label: r.path.includes('tab=documents')
                        ? 'Project document'
                        : r.path.startsWith('/labs/items/')
                          ? 'Engineering Labs item'
                          : r.label.slice(0, 200),
                    })
                  }
                >
                  {r.label}
                </button>
              ))}
              {!choices.length && (
                <small>
                  {remote.isFetching
                    ? 'Searching…'
                    : remote.error
                      ? 'Search unavailable. Paste a link instead.'
                      : 'No matches. Try a name or a valid HTTPS link.'}
                </small>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default function LabEditor({
  draft,
  entries,
  close,
  onCreatedCommand,
}: {
  draft: EditorDraft
  entries: LabEntry[]
  close: () => void
  onCreatedCommand?: (id: string) => void
}) {
  const { original, values } = draft
  const { data, me, run, mobile } = useOps()
  const team = data.teams.find((t) => t.id === me.team && !t.archived)
  const [form] = Form.useForm()
  const [dirty, mark] = useState(false)
  const [busy, setBusy] = useState(false)
  const { modal } = App.useApp()
  const message = useFeedback()
  const navigate = useNavigate()
  useGuard(dirty || busy)
  const command = values.content.tool === 'cookbook'
  async function cancel() {
    if (!busy && (!dirty || (await modal.confirm(discardChanges)))) close()
  }
  async function submit(fields: Record<string, unknown>) {
    const parsed = labInput.safeParse({
      ...fields,
      team:
        fields.visibility === 'private' || fields.visibility === 'workspace' ? null : fields.visibility,
      workspace: fields.visibility === 'workspace',
      content: command ? { tool: 'cookbook', ...(fields.content as object) } : values.content,
    })
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return message.error(`${issue.path.join('.')}: ${issue.message}`)
    }
    setBusy(true)
    try {
      const saved = await run(
        async () =>
          labEntry.parse(
            await api(original ? `labs/${original.id}` : 'labs', original ? 'PUT' : 'POST', {
              ...parsed.data,
              version: original?.version,
            }),
          ),
        command ? 'Command saved' : 'Calculation saved',
      )
      flushSync(close)
      if (!original) {
        if (command && onCreatedCommand) onCreatedCommand(saved.id)
        else navigate(`/labs/items/${saved.id}`)
      }
    } catch {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      size={mobile ? '100%' : 580}
      push={false}
      title={`${original ? 'Edit' : 'Save'} ${command ? 'command' : 'calculation'}`}
      onClose={cancel}
      footer={
        <div className="row">
          <div className="spacer" />
          <Button disabled={busy} onClick={cancel}>
            Cancel
          </Button>
          <Button type="primary" loading={busy} onClick={() => form.submit()}>
            Save
          </Button>
        </div>
      }
    >
      <Form
        form={form}
        layout="vertical"
        disabled={busy}
        onValuesChange={() => mark(true)}
        onFinish={submit}
        scrollToFirstError
        initialValues={{
          ...values,
          visibility: original?.workspace
            ? 'workspace'
            : team && values.team === team.id
              ? team.id
              : 'private',
        }}
      >
        <Form.Item name="title" label="Title" rules={[{ required: true, whitespace: true }]}>
          <Input maxLength={150} />
        </Form.Item>
        {command && (
          <>
            <Form.Item
              name={['content', 'platform']}
              label="Platform or vendor"
              rules={[{ required: true, whitespace: true }]}
            >
              <Input maxLength={80} />
            </Form.Item>
            <Form.Item name={['content', 'impact']} label="Impact">
              <Select options={options(['Read-only', 'Changes configuration'])} />
            </Form.Item>
            <Form.Item
              name={['content', 'code']}
              label="Command or runbook"
              rules={[{ required: true, whitespace: true }]}
              extra="Use {{parameter}} for values to fill in before copying. Keep credentials out of saved text."
            >
              <Input.TextArea
                className="labCode"
                autoSize={{ minRows: 4, maxRows: 16 }}
                maxLength={12000}
              />
            </Form.Item>
            <Form.Item name={['content', 'expected']} label="Expected output">
              <Input.TextArea
                className="labCode labOutput"
                wrap="off"
                autoSize={{ minRows: 2, maxRows: 8 }}
                maxLength={3000}
              />
            </Form.Item>
          </>
        )}
        <Form.Item name="notes" label="Notes">
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 10 }} maxLength={6000} />
        </Form.Item>
        <Form.Item name="tags" label="Tags">
          <Select mode="tags" tokenSeparators={[',']} maxCount={12} placeholder="Enter tags" />
        </Form.Item>
        <Form.Item name="links" label="Related records and links">
          <References entries={entries} />
        </Form.Item>
        <Form.Item
          name="visibility"
          label="Visibility"
          extra="Members with access can view and copy this item. Only you can edit it. Linked records keep their own permissions."
        >
          <Select
            options={[
              { value: 'private', label: 'Only me' },
              ...(team ? [{ value: team.id, label: `My team · ${team.name}` }] : []),
              { value: 'workspace', label: 'All workspace members' },
            ]}
          />
        </Form.Item>
      </Form>
    </Drawer>
  )
}
