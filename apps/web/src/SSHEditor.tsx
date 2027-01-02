import { useState } from 'react'
import { Button, Checkbox, Drawer, Form, Input, InputNumber, Segmented, Tag } from 'antd'
import { Cable, Folder, KeyRound, Plus, Users, X } from 'lucide-react'
import {
  sshNetworkDefaults,
  sshRoute,
  type SSHAppearance,
  type SSHCredential,
  type SSHDirectory,
  type SSHHost,
} from '@ops/shared'
import { useOps } from './store'
import { Popconfirm, Select } from './Pickers'
import { drawerSize, useFeedback } from './Feedback'
import { FileDrop } from './FileDrop'
import { HostSettings } from './SSHSettings'

export type SSHSave = (data: unknown) => Promise<string>
export const revision = ({ id, version }: { id: string; version: number }) => ({ id, version })
const required = [{ required: true }]
const Field = Form.Item
export function projectOptions(projects: { id: string; name: string; archived: boolean }[]) {
  return projects.filter((p) => !p.archived).map((p) => ({ value: p.id, label: p.name }))
}
function ProjectField() {
  const { data } = useOps()
  return (
    <Field
      name="project"
      label="Project (optional)"
      extra="Organizes this entry without granting access."
      className="wide"
    >
      <Select
        allowClear
        showSearch={{ optionFilterProp: 'label' }}
        options={projectOptions(data.projects)}
        placeholder="No project"
      />
    </Field>
  )
}

function PrivateKeyInput({
  value,
  onChange,
  id,
  disabled,
}: {
  value?: File | string
  onChange?: (value?: File | string) => void
  id?: string
  disabled: boolean
}) {
  const form = Form.useFormInstance()
  const paste = typeof value === 'string'
  return (
    <div className="sshKeyInput" id={id}>
      <Segmented
        block
        options={['File', 'Paste']}
        value={paste ? 'Paste' : 'File'}
        onChange={(mode) => form.setFieldValue('privateKey', mode === 'Paste' ? '' : undefined)}
      />
      {paste ? (
        <Input.TextArea
          aria-label="Paste private key"
          placeholder="Paste your private key"
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          rows={4}
          maxLength={32768}
          spellCheck={false}
          autoComplete="off"
          className="sshSecret"
        />
      ) : value ? (
        <div className="row uploadRow">
          <KeyRound />
          <strong className="spacer">{value.name}</strong>
          <Button type="text" icon={<X />} aria-label="Remove key file" onClick={() => onChange?.()} />
        </div>
      ) : (
        <FileDrop
          label="Choose private key"
          accept=""
          hint="OpenSSH or PuTTY (.ppk) · 32 KiB max"
          limit={32 / 1024}
          busy={disabled}
          onFile={(file) => onChange?.(file)}
        />
      )}
    </div>
  )
}

function CredentialEditor({
  save,
  close,
  edit,
}: {
  save: SSHSave
  close: (id?: string) => void
  edit?: SSHCredential
}) {
  const [form] = Form.useForm()
  const key = Form.useWatch('kind', form) === 'key'
  const [pending, busy] = useState(false)
  const feedback = useFeedback()
  return (
    <Drawer
      open
      size={drawerSize.preview}
      push={false}
      title={edit ? 'Replace credential' : 'New credential'}
      onClose={() => !pending && close()}
      footer={
        <div className="row">
          <span className="spacer" />
          <Button disabled={pending} onClick={() => close()}>
            Cancel
          </Button>
          <Button type="primary" loading={pending} onClick={() => form.submit()}>
            {edit ? 'Replace for all hosts' : 'Save credential'}
          </Button>
        </div>
      }
    >
      <Form
        form={form}
        disabled={pending}
        scrollToFirstError
        layout="vertical"
        autoComplete="off"
        initialValues={{ name: edit?.name, kind: edit?.kind ?? 'password', project: edit?.project }}
        onFinish={async (values) => {
          busy(true)
          let privateKey = values.privateKey
          if (privateKey instanceof File) {
            try {
              privateKey = await privateKey.text()
            } catch {
              busy(false)
              return feedback.error('Could not read the key.')
            }
          }
          const auth = key
            ? { privateKey, passphrase: values.passphrase ?? '' }
            : { password: values.password }
          try {
            close(
              await save({
                action: 'credential',
                name: values.name,
                project: values.project ?? null,
                auth,
                previous: edit && revision(edit),
              }),
            )
          } catch {
            busy(false)
          }
        }}
      >
        <Field name="name" label="Credential name" rules={required}>
          <Input maxLength={80} placeholder="e.g. Staging deploy key" autoFocus />
        </Field>
        <ProjectField />
        <Field name="kind" label="Authentication">
          <Select
            options={[
              { value: 'password', label: 'Password' },
              { value: 'key', label: 'Private key · OpenSSH / PuTTY' },
            ]}
          />
        </Field>
        {key ? (
          <>
            <Field
              name="privateKey"
              label="Private key"
              rules={[{ required: true, message: 'Choose a file or paste a private key.' }]}
              preserve={false}
            >
              <PrivateKeyInput disabled={pending} />
            </Field>
            <Field name="passphrase" label="Key passphrase (optional)" preserve={false}>
              <Input.Password autoComplete="new-password" maxLength={1024} />
            </Field>
          </>
        ) : (
          <Field name="password" label="SSH password" rules={required} preserve={false}>
            <Input.Password autoComplete="new-password" maxLength={1024} />
          </Field>
        )}
        <p>
          Only you can assign this credential. Shared hosts can use it without revealing the saved value.
        </p>
      </Form>
    </Drawer>
  )
}

export function SSHVault({
  save,
  close,
  directory,
}: {
  save: SSHSave
  close: () => void
  directory: SSHDirectory
}) {
  const [edit, set] = useState<SSHCredential | 'new'>()
  const { data } = useOps()
  return (
    <>
      <Drawer
        open
        size={drawerSize.editor}
        push={false}
        title="My credentials"
        onClose={close}
        footer={
          <Button type="primary" icon={<Plus />} onClick={() => set('new')}>
            New credential
          </Button>
        }
      >
        {!directory.credentials.length && (
          <p>Save a password or private key once, then assign it to multiple hosts.</p>
        )}
        {directory.credentials.map((cred) => {
          const hosts = directory.hosts.filter((h) => h.credential === cred.id)
          return (
            <div className="sshVaultRow" key={cred.id}>
              <KeyRound size={18} />
              <div>
                <strong>{cred.name}</strong>
                <small>
                  {cred.kind} · {hosts.map((h) => h.name).join(', ') || 'Unused'}
                </small>
                <Select
                  size="small"
                  allowClear
                  placeholder="No project"
                  aria-label={'Project for ' + cred.name}
                  showSearch={{ optionFilterProp: 'label' }}
                  options={projectOptions(data.projects)}
                  value={cred.project ?? undefined}
                  onChange={(project) => {
                    void save({ action: 'link', ...revision(cred), project: project ?? null }).catch(
                      () => {},
                    )
                  }}
                />
              </div>
              <Button onClick={() => set(cred)}>Replace</Button>
              <Popconfirm
                title="Remove this credential permanently?"
                onConfirm={() => save({ action: 'archive', kind: 'credential', ...revision(cred) })}
              >
                <Button disabled={!!hosts.length} danger>
                  Remove
                </Button>
              </Popconfirm>
            </div>
          )
        })}
      </Drawer>
      {edit && (
        <CredentialEditor
          save={save}
          close={() => set(undefined)}
          edit={edit === 'new' ? undefined : edit}
        />
      )}
    </>
  )
}

export function SSHHostEditor({
  preferences,
  save,
  directory,
  edit,
  close,
}: {
  preferences: SSHAppearance
  save: SSHSave
  directory: SSHDirectory
  edit?: SSHHost
  close: () => void
}) {
  const { me, data } = useOps()
  const [form] = Form.useForm()
  const [adding, add] = useState(false)
  const [pending, busy] = useState(false)
  const audience = Form.useWatch('audience', form)
  const hosts = directory.hosts.filter((h) => h.owner === me.id && h.id !== edit?.id)
  const via = Form.useWatch('via', form)
  const parent = hosts.find((h) => h.id === via)
  const hops = parent && sshRoute(parent, hosts)
  const inUse = edit && hosts.some((h) => h.via === edit.id)
  const options = (list: { id: string; name: string }[]) =>
    list.map((v) => ({ value: v.id, label: v.name }))
  const defaults = {
    port: 22,
    via: null,
    group: '',
    tags: [],
    audience: 'private',
    members: [],
    teams: [],
    connect: false,
    ...edit,
    network: edit?.network ?? { ...sshNetworkDefaults },
    override: !!edit?.terminal,
    terminal: { ...preferences, ...edit?.terminal },
    recording: edit?.recording ?? false,
    retention: edit?.retention ?? 30,
  }
  async function submit(change: unknown) {
    busy(true)
    try {
      await save(change)
      close()
    } catch {
      busy(false)
    }
  }
  return (
    <>
      <Drawer
        open
        size={drawerSize.editor}
        push={false}
        title={edit ? 'Edit SSH host' : 'New SSH host'}
        onClose={() => !pending && close()}
        footer={
          <div className="row">
            {edit && (
              <Popconfirm
                title="Archive this host?"
                onConfirm={() => submit({ action: 'archive', kind: 'host', ...revision(edit) })}
              >
                <Button
                  disabled={!!inUse || pending}
                  danger
                  title={inUse ? 'Remove this jump from dependent hosts first' : ''}
                >
                  Archive
                </Button>
              </Popconfirm>
            )}
            <span className="spacer" />
            <Button disabled={pending} onClick={close}>
              Cancel
            </Button>
            <Button type="primary" loading={pending} onClick={() => form.submit()}>
              Save host
            </Button>
          </div>
        }
      >
        <Form
          form={form}
          disabled={pending}
          scrollToFirstError
          className="sshEditor"
          autoComplete="off"
          layout="vertical"
          initialValues={defaults}
          onFinishFailed={() =>
            document
              .querySelectorAll<HTMLDetailsElement>('.sshSection:has(.ant-form-item-has-error)')
              .forEach((d) => (d.open = true))
          }
          onFinish={({ override, ...values }) =>
            submit({
              action: 'host',
              ...values,
              terminal: override ? values.terminal : undefined,
              project: values.project ?? null,
              previous: edit && revision(edit),
              via: values.via ?? null,
              group: values.group ?? '',
              teams: audience === 'selected' ? (values.teams ?? []) : [],
              members: audience === 'selected' ? (values.members ?? []) : [],
              connect: audience !== 'private' && !!values.connect,
            })
          }
        >
          <div className="wide sshHeading">
            <Folder />
            General
          </div>
          <Field name="name" label="Host name" rules={required}>
            <Input placeholder="e.g. Staging API" maxLength={80} autoFocus />
          </Field>
          <Field name="group" label="Group">
            <Input list="ssh-groups" placeholder="Choose or type a group" maxLength={64} />
          </Field>
          <datalist id="ssh-groups">
            {Array.from(new Set(directory.hosts.map((h) => h.group).filter(Boolean)), (g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
          <ProjectField />
          <div className="wide sshHeading">
            <Cable />
            Connection
          </div>
          <Field name="address" label="Public IPv4 or hostname" rules={required}>
            <Input spellCheck={false} placeholder="server.example.com" />
          </Field>
          <div className="sshEndpoint">
            <Field name="username" label="Username" rules={required}>
              <Input maxLength={128} spellCheck={false} />
            </Field>
            <Field name="port" label="Port" rules={required}>
              <InputNumber min={1} max={65535} precision={0} />
            </Field>
          </div>
          <div className="sshCredential">
            <Field name="credential" label="My credential" rules={required}>
              <Select
                showSearch={{ optionFilterProp: 'label' }}
                options={options(directory.credentials)}
                placeholder="Select a password or key"
              />
            </Field>
            <Button icon={<Plus />} aria-label="New credential" onClick={() => add(true)} />
          </div>
          <Field name="via" label="Jump host (optional)">
            <Select
              allowClear
              placeholder="None"
              options={options(
                hosts.filter((h) => {
                  const path = sshRoute(h, hosts)
                  return path && path.length < 4
                }),
              )}
            />
          </Field>
          {hops && <p className="wide">{hops.map((h) => h.name).join(' → ')} → this host</p>}
          <Field name="tags" label="Tags" className="wide">
            <Select
              mode="tags"
              maxCount={12}
              tokenSeparators={[',']}
              options={Array.from(new Set(directory.hosts.flatMap((h) => h.tags)), (value) => ({
                value,
                label: value,
              }))}
              placeholder="Type a tag and press Enter"
            />
          </Field>
          <HostSettings />
          <div className="wide sshHeading">
            <Users />
            Sharing
          </div>
          <Field name="audience" label="Visibility">
            <Select
              options={[
                { value: 'private', label: 'Only me' },
                { value: 'workspace', label: 'Entire workspace' },
                { value: 'selected', label: 'Selected teams or members' },
              ]}
            />
          </Field>
          {audience && audience !== 'private' ? (
            <Field name="connect" label="Shared access" valuePropName="checked">
              <Checkbox>Allow terminal sessions</Checkbox>
            </Field>
          ) : (
            <span />
          )}
          {audience === 'selected' && (
            <>
              <Field name="teams" label="Teams">
                <Select
                  mode="multiple"
                  showSearch={{ optionFilterProp: 'label' }}
                  options={options(data.teams.filter((t) => !t.archived))}
                />
              </Field>
              <Field name="members" label="Members">
                <Select
                  mode="multiple"
                  showSearch={{ optionFilterProp: 'label' }}
                  options={options(data.users.filter((u) => u.active && !u.archived && u.id !== me.id))}
                />
              </Field>
            </>
          )}
          {audience !== 'private' && audience && (
            <p className="wide">
              View only by default. Allowing sessions grants shell access as this SSH user through the
              saved route.
            </p>
          )}
          {edit?.fingerprint && (
            <div className="wide sshPin">
              <Tag color="green">Known host</Tag>
              <code>{edit.fingerprint}</code>
              <Popconfirm
                title="Forget this host key? Verify the replacement before connecting."
                onConfirm={() => submit({ action: 'pin', ...revision(edit), fingerprint: null })}
              >
                <Button size="small">Forget</Button>
              </Popconfirm>
            </div>
          )}
        </Form>
      </Drawer>
      {adding && (
        <CredentialEditor
          save={save}
          close={(id) => {
            add(false)
            if (id) form.setFieldValue('credential', id)
          }}
        />
      )}
    </>
  )
}
