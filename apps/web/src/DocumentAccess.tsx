import { countText } from './Count'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { App, Button, Form, Input, Modal, Tag } from 'antd'
import { Select } from './Pickers'
import { z } from 'zod'
import { documentSchema, visibility, type ProjectDocument, type Sharing } from '@ops/shared'
import { api, options, useOps } from './store'
import { Loading, Retry, SaveButton } from './Feedback'

export function AccessFields() {
  const { data } = useOps()
  const selected = Form.useWatch('visibility')
  const users = data.users
    .filter((u) => u.active && u.role === 'Member')
    .map((u) => ({ label: u.name, value: u.id }))
  return (
    <>
      <Form.Item name="visibility" label="Access" rules={[{ required: true }]}>
        <Select options={options(visibility.options)} />
      </Form.Item>
      {selected === 'Restricted' && (
        <>
          <Form.Item name="viewers" label="Viewers · preview, download and history">
            <Select mode="multiple" showSearch={{ optionFilterProp: 'label' }} options={users} />
          </Form.Item>
          <Form.Item name="contributors" label="Contributors · also upload revisions">
            <Select mode="multiple" showSearch={{ optionFilterProp: 'label' }} options={users} />
          </Form.Item>
        </>
      )}
    </>
  )
}

const request = z.object({
  id: z.uuid(),
  user: z.uuid(),
  reason: z.string(),
  requested: z.number(),
  expires: z.number(),
  status: z.string(),
  decidedBy: z.string().nullable(),
  decided: z.number().nullable(),
  response: z.string(),
  revokedBy: z.string().nullable(),
  revoked: z.number().nullable(),
})
const info = z.object({
  doc: documentSchema,
  viewers: z.string().array(),
  contributors: z.string().array(),
  requests: request.array(),
})
export function ManageAccess({
  project,
  targets,
  id,
  close,
  now,
}: {
  project: string
  targets: ProjectDocument[]
  id?: string
  close: () => void
  now: number
}) {
  const { run, name, fmt } = useOps()
  const { modal } = App.useApp()
  const [busy, setBusy] = useState(false)
  const { data, error, refetch } = useQuery({
    queryKey: ['document-access', id],
    enabled: !!id,
    staleTime: 0,
    queryFn: async () => info.parse(await api(`files/${id}/access`)),
  })
  const docs = data ? [data.doc] : targets
  const date = (v: number) => fmt(new Date(v).toISOString(), 'full')
  function decide(row: z.output<typeof request>, status: 'approved' | 'rejected' | 'revoked') {
    let response = ''
    modal.confirm({
      title:
        status === 'approved'
          ? `Allow ${name(row.user)} to preview for one hour?`
          : status === 'rejected'
            ? 'Reject this request?'
            : 'End preview access now?',
      content:
        status === 'rejected' ? (
          <Input.TextArea
            placeholder="Reason (optional)"
            maxLength={500}
            onChange={(e) => {
              response = e.target.value
            }}
          />
        ) : (
          data?.doc.name
        ),
      okText: status === 'approved' ? 'Approve' : status === 'rejected' ? 'Reject' : 'Revoke',
      okButtonProps: { danger: status !== 'approved' },
      onOk: () =>
        run(() => api(`document-requests/${row.id}`, 'PUT', { status, response }), `Preview ${status}`),
    })
  }
  return (
    <Modal open centered title="Manage access" onCancel={close} footer={null} width={580}>
      {error ? (
        <Retry error={error} retry={refetch} />
      ) : id && !data ? (
        <Loading />
      ) : (
        <>
          <h3>{data?.doc.name ?? `${countText(docs.length)} selected documents`}</h3>
          {!!data?.requests.length && (
            <section className="accessHistory">
              <strong>Preview requests</strong>
              {data.requests.map((row) => {
                const expired = ['pending', 'approved'].includes(row.status) && row.expires <= now
                return (
                  <div className="accessRequest" key={row.id}>
                    <div className="row">
                      <strong>{name(row.user)}</strong>
                      <Tag>{expired ? 'expired' : row.status}</Tag>
                    </div>
                    <small>Requested {date(row.requested)}</small>
                    <p>{row.reason}</p>
                    {row.decided && (
                      <small>
                        {row.status === 'rejected' ? 'Rejected' : 'Approved'} by {name(row.decidedBy)} ·{' '}
                        {date(row.decided)} {row.response}
                      </small>
                    )}
                    {row.revoked && (
                      <small>
                        Revoked by {name(row.revokedBy)} · {date(row.revoked)}
                      </small>
                    )}
                    {!expired && ['pending', 'approved'].includes(row.status) && (
                      <div className="row">
                        <small className="grow">Expires {date(row.expires)}</small>
                        {row.status === 'pending' ? (
                          <>
                            <Button onClick={() => decide(row, 'rejected')}>Reject</Button>
                            <Button type="primary" onClick={() => decide(row, 'approved')}>
                              Approve for 1 hour
                            </Button>
                          </>
                        ) : (
                          <Button danger onClick={() => decide(row, 'revoked')}>
                            Revoke
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </section>
          )}
          <Form
            key={data?.doc.accessVersion ?? 'bulk'}
            layout="vertical"
            initialValues={
              data
                ? {
                    visibility: data.doc.visibility,
                    viewers: data.viewers,
                    contributors: data.contributors,
                  }
                : {}
            }
            onFinish={async (policy: Sharing) => {
              setBusy(true)
              try {
                await run(
                  () =>
                    api(`projects/${project}/document-access`, 'PUT', {
                      ...policy,
                      targets: docs.map(({ id, version, accessVersion }) => ({
                        id,
                        version,
                        accessVersion,
                      })),
                    }),
                  'Document access updated',
                )
                close()
              } catch {
                void refetch()
              } finally {
                setBusy(false)
              }
            }}
          >
            <AccessFields />
            <p>
              Administrators always have access. Saving replaces sharing on all versions and ends active
              previews and pending requests for{' '}
              {docs.length === 1 ? 'this file' : `all ${docs.length} files`}.
            </p>
            <SaveButton htmlType="submit" loading={busy}>
              Save access
            </SaveButton>
          </Form>
        </>
      )}
    </Modal>
  )
}

export function RequestAccess({ doc, close }: { doc: ProjectDocument; close: () => void }) {
  const { run } = useOps()
  const [busy, setBusy] = useState(false)
  return (
    <Modal open centered title="Request preview access" footer={null} onCancel={close}>
      <strong>{doc.name}</strong>
      <p>
        All administrators will receive your request. It expires in one hour. Approval allows one hour of
        preview only.
      </p>
      <Form
        layout="vertical"
        onFinish={async (values) => {
          setBusy(true)
          try {
            await run(() => api(`files/${doc.id}/requests`, 'POST', values), 'Request sent')
            close()
          } catch {
            setBusy(false)
          }
        }}
      >
        <Form.Item
          name="reason"
          label="Why do you need access?"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input.TextArea rows={3} showCount maxLength={500} />
        </Form.Item>
        <Button htmlType="submit" type="primary" loading={busy}>
          Send request
        </Button>
      </Form>
    </Modal>
  )
}
