import { Button, Checkbox, Drawer, Form, Input, InputNumber, Switch } from 'antd'
import { ChevronRight, Monitor, Network, ScrollText, SlidersHorizontal } from 'lucide-react'
import { sshDefaults, sshNetworkDefaults, type SSHAppearance } from '@ops/shared'
import { drawerSize } from './Feedback'
import { Select } from './Pickers'

const Field = Form.Item
const options = (values: (string | number)[]) =>
  values.map((value) => ({ value, label: typeof value === 'number' ? value.toLocaleString() : value }))
function Appearance() {
  return (
    <>
      <Field name={['terminal', 'theme']} label="Palette">
        <Select options={options(['Orbitail', 'Midnight', 'Paper'])} />
      </Field>
      <Field name={['terminal', 'font']} label="Typeface">
        <Select options={options(['JetBrains Mono', 'Consolas', 'Monospace'])} />
      </Field>
      <Field name={['terminal', 'size']} label="Text size (px)" rules={[{ required: true }]}>
        <InputNumber min={11} max={26} precision={0} />
      </Field>
      <Field name={['terminal', 'lineHeight']} label="Line spacing" rules={[{ required: true }]}>
        <InputNumber min={1} max={1.6} step={0.05} />
      </Field>
      <Field name={['terminal', 'cursor']} label="Cursor">
        <Select options={options(['bar', 'block', 'underline'])} />
      </Field>
      <Field name={['terminal', 'buffer']} label="Scrollback (lines)">
        <Select options={options([5000, 10000, 20000])} />
      </Field>
      <Field name={['terminal', 'bell']} label="Bell">
        <Select options={options(['Visual', 'Sound', 'Off'])} />
      </Field>
      <Field label="Custom text / background">
        <div className="row">
          {(['foreground', 'background'] as const).map((k) => (
            <Field
              key={k}
              noStyle
              name={['terminal', k]}
              normalize={(v) => v || undefined}
              rules={[{ pattern: /^#[a-f0-9]{6}$/i, message: 'Use #RRGGBB' }]}
            >
              <Input allowClear aria-label={k} placeholder="#RRGGBB" maxLength={7} />
            </Field>
          ))}
        </div>
      </Field>
      {(
        [
          ['blink', 'Blink cursor'],
          ['smooth', 'Smooth scrolling'],
          ['gpu', 'GPU acceleration'],
          ['copy', 'Copy on selection'],
          ['rightPaste', 'Right-click to paste'],
          ['confirmPaste', 'Confirm multiline paste'],
          ['shortcuts', 'Terminal keyboard shortcuts'],
        ] as const
      ).map(([id, label]) => (
        <Field key={id} name={['terminal', id]} valuePropName="checked">
          <Checkbox>{label}</Checkbox>
        </Field>
      ))}
    </>
  )
}
export function Preferences({
  value,
  save,
  close,
}: {
  value: SSHAppearance
  save: (v: SSHAppearance) => void
  close: () => void
}) {
  const [form] = Form.useForm()
  return (
    <Drawer
      open
      title="Terminal preferences"
      size={drawerSize.editor}
      onClose={close}
      footer={
        <div className="row">
          <Button onClick={() => form.setFieldValue('terminal', sshDefaults)}>Restore defaults</Button>
          <span className="spacer" />
          <Button onClick={close}>Cancel</Button>
          <Button type="primary" onClick={() => form.submit()}>
            Apply
          </Button>
        </div>
      }
    >
      <Form
        form={form}
        className="sshEditor"
        layout="vertical"
        initialValues={{ terminal: value }}
        onFinish={(v) => save(v.terminal)}
      >
        <div className="sshHeading wide">
          <Monitor />
          Display & interaction
        </div>
        <p className="wide sshHint">
          Defaults for your account across desktops. Host overrides take priority. A larger scrollback
          uses more memory per tab.
        </p>
        <Appearance />
      </Form>
    </Drawer>
  )
}
const limits = [
  ['keepalive', 'SSH keep-alive (s)', 0, 120, 'Probes each hop. Zero turns probes off.'],
  ['missed', 'Missed probes', 1, 6, 'Before a silent SSH server is dropped.'],
  ['heartbeat', 'Browser heartbeat (s)', 10, 45, 'Checks the connection to the gateway.'],
  ['timeout', 'Connect timeout (s)', 5, 60, 'Per hop, including authentication.'],
  ['idle', 'Idle timeout (min)', 2, 15, 'Only terminal input resets this timer.'],
  ['lifetime', 'Session limit (min)', 15, 120, 'Includes time away from the terminal.'],
  ['retries', 'Resume attempts', 0, 5, 'Zero disables automatic retry.'],
] as const
export function HostSettings() {
  const form = Form.useFormInstance()
  const override = Form.useWatch('override', form)
  const record = Form.useWatch('recording', form)
  const network = Form.useWatch('network', form)
  const custom =
    (network && limits.some(([k]) => network[k] !== sshNetworkDefaults[k])) || network?.compression
  return (
    <>
      <details className="wide sshSection">
        <summary>
          <Monitor />
          Terminal<small>{override ? 'Host override' : 'My defaults'}</small>
          <ChevronRight />
        </summary>
        <div className="sshEditor">
          <Field name="override" valuePropName="checked" className="wide">
            <Checkbox>Customize this host for my account</Checkbox>
          </Field>
          {override && <Appearance />}
          <Field
            className="wide"
            name="startup"
            label="Startup command"
            extra="Runs once on a new shell, never on resume. Don’t include secrets."
          >
            <Input placeholder="e.g. cd /srv/stacks" maxLength={500} autoComplete="off" />
          </Field>
          <Field
            name="tmux"
            valuePropName="checked"
            className="wide"
            extra="Requires tmux on the server. Only for your own connections."
          >
            <Checkbox>Start or attach to tmux session “orbitail”</Checkbox>
          </Field>
        </div>
      </details>
      <details className="wide sshSection">
        <summary>
          <Network />
          Network & timeouts<small>{custom ? 'Customized' : 'Defaults'}</small>
          <ChevronRight />
        </summary>
        <div className="sshEditor">
          <p className="wide sshHint">
            Keep-alives never type into the shell. A dropped connection can resume for 5 minutes.
            Unfocused tabs lock after 5 minutes.
          </p>
          {limits.map(([id, label, min, max, help]) => (
            <Field
              key={id}
              name={['network', id]}
              label={label}
              extra={help}
              rules={[{ required: true, type: 'integer', min, max }]}
            >
              <InputNumber min={min} max={max} precision={0} />
            </Field>
          ))}
          <Field
            name={['network', 'compression']}
            valuePropName="checked"
            extra="For slow links. Uses extra CPU."
          >
            <Checkbox>SSH compression</Checkbox>
          </Field>
          <Button
            type="link"
            icon={<SlidersHorizontal />}
            onClick={() => form.setFieldValue('network', { ...sshNetworkDefaults })}
          >
            Restore defaults
          </Button>
        </div>
      </details>
      <details className="wide sshSection">
        <summary>
          <ScrollText />
          Session logging<small>{record ? 'On · private' : 'Off'}</small>
          <ChevronRight />
        </summary>
        <Field
          name="recording"
          valuePropName="checked"
          label="Record my sessions by default"
          extra="Output only, including commands echoed by the shell. Recordings stay private until you share them."
        >
          <Switch />
        </Field>
        <Field
          label="Keep recordings (days)"
          name="retention"
          rules={[{ required: true, type: 'integer', min: 1, max: 90 }]}
          extra="1–90 days. Exported files and attachments are separate copies."
        >
          <InputNumber min={1} max={90} precision={0} />
        </Field>
      </details>
    </>
  )
}
