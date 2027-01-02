import { useId, useState } from 'react'
import { Button, Form, Input, Modal } from 'antd'
import { KeyRound, LockKeyhole, LogOut } from 'lucide-react'
import { MemberAvatar } from './Collection'
import { SaveButton } from './Feedback'
import { api, useOps } from './store'

export function Password({ user, close }: { user: string; close: () => void }) {
  const formId = useId()
  const [busy, set] = useState(false)
  const { me, data, run, endSession } = useOps(),
    self = user === me.id
  const account = self ? me : data.users.find((u) => u.id === user)
  const title = self ? 'Change password' : 'Reset password'
  return (
    <Modal
      open
      centered
      width={420}
      className="passwordDialog"
      title={title}
      onCancel={() => !busy && close()}
      closable={!busy}
      footer={
        <div className="passwordActions">
          <Button disabled={busy} onClick={close}>
            Cancel
          </Button>
          <SaveButton form={formId} htmlType="submit" loading={busy}>
            {title}
          </SaveButton>
        </div>
      }
    >
      {account && (
        <div className="passwordAccount">
          <MemberAvatar user={account} size={36} />
          <div>
            <strong>{account.name}</strong>
            <small>@{account.username}</small>
          </div>
        </div>
      )}
      <Form
        id={formId}
        layout="vertical"
        requiredMark={false}
        disabled={busy}
        scrollToFirstError={{ focus: true }}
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
          <Form.Item
            label="Current password"
            name="current"
            rules={[{ required: true, message: 'Enter your current password.' }]}
          >
            <Input.Password prefix={<LockKeyhole aria-hidden />} autoComplete="current-password" />
          </Form.Item>
        )}
        <Form.Item
          label="New password"
          name="password"
          rules={[{ required: true, min: 12, max: 128, message: 'Use 12–128 characters.' }]}
        >
          <Input.Password
            prefix={<KeyRound aria-hidden />}
            placeholder="12–128 characters"
            autoComplete="new-password"
          />
        </Form.Item>
      </Form>
      <div className="passwordNotice">
        <LogOut aria-hidden />
        {self
          ? 'Saving signs you out on all devices, including this one.'
          : 'Resetting signs this member out on all devices.'}
      </div>
    </Modal>
  )
}
