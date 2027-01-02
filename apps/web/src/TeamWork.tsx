import { useState } from 'react'
import { Button, Modal, Form, Input, Select, Dropdown } from 'antd'
import { useQuery } from '@tanstack/react-query'
import type { Row, Daily } from '@ops/shared'
import { api, refresh, useOps } from './store'
import { useFeedback } from './Feedback'

export function TeamLog({ task }: { task: Row }) {
  const { data, today } = useOps(),
    feedback = useFeedback()
  const [open, set] = useState(false),
    [busy, save] = useState(false)
  const options = data.users
    .filter((u) => u.active && [task.assignee, ...(task.collaborators ?? [])].includes(u.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((u) => ({ value: u.id, label: u.name }))
  return (
    <>
      <Button onClick={() => set(true)}>Log team activity</Button>
      <Modal
        open={open}
        destroyOnHidden
        title="Log team activity"
        onCancel={() => set(false)}
        footer={null}
      >
        <Form
          layout="vertical"
          initialValues={{ members: options.map((o) => o.value), title: task.title, date: today }}
          onFinish={async (values) => {
            save(true)
            try {
              await api('team-work', 'POST', { ...values, task: task.id, version: task.version })
              feedback.success('Sent for individual confirmation')
              set(false)
              void refresh()
            } catch (e) {
              feedback.error((e as Error).message)
            } finally {
              save(false)
            }
          }}
        >
          <Form.Item label="Engineers" name="members" rules={[{ required: true }]}>
            <Select mode="multiple" options={options} />
          </Form.Item>
          <Form.Item label="Work summary" name="title">
            <Input required maxLength={150} />
          </Form.Item>
          <div className="row">
            <Form.Item label="Date" name="date">
              <Input type="date" required />
            </Form.Item>
            <Form.Item label="Start" name="startTime">
              <Input type="time" required />
            </Form.Item>
            <Form.Item label="End" name="endTime">
              <Input type="time" required />
            </Form.Item>
          </div>
          <Button type="primary" htmlType="submit" loading={busy}>
            Send for confirmation
          </Button>
        </Form>
      </Modal>
    </>
  )
}
export function TeamInbox() {
  const { logWork, me, today } = useOps()
  const { data = [] } = useQuery<(Daily & { sender: string; onsite: number })[]>({
    queryKey: ['team-work', me.id],
    queryFn: () => api('team-work'),
  })
  const items = data
    .filter((r) => r.date <= today)
    .map((r) => ({
      key: r.id,
      label: `${r.date} · ${r.title} · ${r.sender}`,
      onClick: () =>
        logWork({
          invitation: r.id,
          task: r.task!,
          project: r.project,
          initial: {
            date: r.date,
            title: r.title,
            startTime: r.startTime,
            endTime: r.endTime,
            workMode: r.onsite ? 'Onsite' : 'Unspecified',
          },
        }),
    }))
  return items.length ? (
    <Dropdown menu={{ items }} trigger={['click']}>
      <Button>Confirm work ({items.length})</Button>
    </Dropdown>
  ) : null
}
