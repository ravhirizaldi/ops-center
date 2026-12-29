import { useState } from 'react'
import { Button, Input, Tag } from 'antd'
import { Copy, Pencil, Save } from 'lucide-react'
import type { Command } from '@ops/shared'
import { useFeedback } from './Feedback'

export default function LabCommand({
  command,
  save,
  own,
}: {
  command: Command
  save: (copy: boolean) => void
  own: boolean
}) {
  const message = useFeedback()
  const [params, set] = useState<Record<string, string>>({})
  const pattern = /\{\{([a-zA-Z][a-zA-Z0-9_]*)\}\}/g
  const fields = [...new Set([...command.code.matchAll(pattern)].map((m) => m[1]))]
  const code = command.code.replace(
    pattern,
    (token, key: string) => (Object.hasOwn(params, key) && params[key]) || token,
  )
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      message.success('Command copied')
    } catch {
      message.error('Select the command text and copy it manually.')
    }
  }
  return (
    <section className="surface labCommand">
      <div className="row labButtons">
        <h2>{command.platform}</h2>
        <Tag color={command.impact === 'Read-only' ? 'green' : 'orange'}>{command.impact}</Tag>
        <div className="spacer" />
        <Button type="primary" icon={<Copy />} onClick={copy}>
          Copy command
        </Button>
      </div>
      {!!fields.length && (
        <div className="labFields">
          {fields.map((key) => (
            <label key={key}>
              {key}
              <Input
                maxLength={250}
                value={Object.hasOwn(params, key) ? params[key] : ''}
                onChange={(e) => set({ ...params, [key]: e.target.value })}
                placeholder={`{{${key}}}`}
              />
            </label>
          ))}
        </div>
      )}
      <pre className="labCode" tabIndex={0}>
        <code>
          {code
            .split(/(\{\{[a-zA-Z]\w*\}\}|"[^"\n]*"|'[^'\n]*'|(?:^|\s)--?[\w-]+|#[^\n]*)/gm)
            .map((s, i) =>
              i % 2 ? (
                <span
                  key={i}
                  className={s.startsWith('{{') ? 'parameter' : s.startsWith('#') ? 'comment' : ''}
                >
                  {s}
                </span>
              ) : (
                s
              ),
            )}
        </code>
      </pre>
      {command.expected && (
        <>
          <h3>Expected output</h3>
          <pre className="labCode labOutput" tabIndex={0} aria-label="Expected output">
            <samp>{command.expected}</samp>
          </pre>
        </>
      )}
      <div className="row labButtons">
        {own && (
          <Button icon={<Pencil />} onClick={() => save(false)}>
            Edit command
          </Button>
        )}
        <Button icon={<Save />} onClick={() => save(true)}>
          Save a copy
        </Button>
      </div>
    </section>
  )
}
