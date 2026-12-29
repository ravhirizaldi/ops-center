import { useState } from 'react'
import { Form, Input, Modal } from 'antd'
import { useFeedback } from './Feedback'
import { api, useOps } from './store'

export function Password({ user, close }: { user: string; close: () => void }) {
  const message = useFeedback()
  const [busy, set] = useState(false)
  const { me, run, endSession } = useOps(),
    self = user === me.id
  const [form] = Form.useForm()
  return (
    <Modal
      open
      title={self ? 'Change password' : 'Reset password'}
      onCancel={close}
      onOk={() => form.submit()}
      okText="Save and revoke sessions"
      confirmLoading={busy}
    >
      <Form
        layout="vertical"
        form={form}
        onFinishFailed={({ errorFields }) =>
          message.error(errorFields[0].errors[0], 'Check your password')
        }
        onFinish={async (v) => {
          set(true)
          const ok = await run(() => api('password', 'POST', { user, ...v }), 'Password changed').catch(
            () => null,
          )
          set(false)
          if (!ok) return
          close()
          if (self) endSession()
        }}
      >
        {self && (
          <Form.Item label="Current password" name="current" rules={[{ required: true }]}>
            <Input.Password autoComplete="current-password" />
          </Form.Item>
        )}
        <Form.Item label="New password" name="password" rules={[{ required: true, min: 12, max: 128 }]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  )
}
