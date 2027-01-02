import { useId, useRef, useState, type ReactNode } from 'react'
import { Input, Modal, type InputRef } from 'antd'
import {
  ArrowUpRight,
  CornerDownLeft,
  Files,
  LayoutGrid,
  PanelsTopLeft,
  Search,
  Zap,
} from 'lucide-react'
import './searchPalette.css'

const scopes = [
  ['All', LayoutGrid],
  ['Pages', PanelsTopLeft],
  ['Actions', Zap],
  ['Records', Files],
] as const
type Scope = (typeof scopes)[number][0]
export type WorkspaceCommand = {
  label: string
  detail?: string
  icon: ReactNode
  scope?: Exclude<Scope, 'All'>
  action: () => void
}

export function SearchPalette({
  open,
  close,
  query,
  search,
  commands,
  go,
  loading,
  failed,
}: {
  open: boolean
  close: () => void
  query: string
  search: (value: string) => void
  commands: WorkspaceCommand[]
  go: (action: () => void) => void
  loading: boolean
  failed: boolean
}) {
  const id = useId()
  const input = useRef<InputRef>(null)
  const list = useRef<HTMLDivElement>(null)
  const [scope, setScope] = useState<Scope>('All')
  const [index, setIndex] = useState(0)
  const results = commands.filter((cmd) => scope === 'All' || (cmd.scope ?? 'Actions') === scope)
  const active = Math.min(index, results.length - 1)
  const group = (cmd: WorkspaceCommand) =>
    cmd.scope === 'Pages' ? cmd.detail : (cmd.scope ?? 'Actions')
  const records = scope === 'All' || scope === 'Records'
  function reset() {
    setIndex(0)
    list.current?.scrollTo(0, 0)
  }
  return (
    <Modal
      open={open}
      centered
      destroyOnHidden
      width={736}
      className="searchPalette"
      title="Search workspace"
      onCancel={close}
      afterClose={() => {
        setScope('All')
        reset()
      }}
      footer={
        <div className="paletteKeys">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> Navigate
          </span>
          <span>
            <kbd>Enter</kbd> Open
          </span>
          <span>
            <kbd>Esc</kbd> Close
          </span>
        </div>
      }
    >
      <Input
        ref={input}
        autoFocus
        allowClear
        variant="borderless"
        prefix={<Search aria-hidden />}
        value={query}
        onChange={(e) => {
          search(e.target.value)
          reset()
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || active < 0) return
          if (e.key === 'Enter') {
            e.preventDefault()
            go(results[active].action)
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
            setIndex(next)
            document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' })
          }
        }}
        maxLength={150}
        role="combobox"
        aria-expanded={open}
        aria-controls={id}
        aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
        aria-autocomplete="list"
        aria-label="Search workspace"
        placeholder="Search pages, tools, projects, PO, documents…"
      />
      <div className="paletteBody">
        <nav aria-label="Search filters">
          {scopes.map(([label, Icon]) => (
            <button
              key={label}
              className="plain"
              aria-pressed={scope === label}
              onClick={() => {
                setScope(label)
                reset()
                input.current?.focus()
              }}
            >
              <Icon aria-hidden />
              {label}
            </button>
          ))}
          <img src="/orbi-lookout.svg" alt="" />
        </nav>
        <div className="palette" ref={list} id={id} role="listbox" aria-label="Search results">
          {results.map((cmd, i) => (
            <div key={i} role="presentation">
              {!query.trim() && (!i || group(results[i - 1]) !== group(cmd)) && (
                <div className="paletteGroup" role="presentation">
                  {group(cmd)}
                </div>
              )}
              <div
                role="option"
                id={`${id}-${i}`}
                aria-selected={active === i}
                className="paletteOption"
                data-group={group(cmd)}
                onMouseMove={() => setIndex(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(cmd.action)}
              >
                <span className="paletteIcon">{cmd.icon}</span>
                <span className="searchHit" title={cmd.label}>
                  <span>{cmd.label}</span>
                  {query.trim() && cmd.detail && <small>{cmd.detail}</small>}
                </span>
                {active === i ? <CornerDownLeft aria-hidden /> : <ArrowUpRight aria-hidden />}
              </div>
            </div>
          ))}
          {records && loading ? (
            <p role="status">Searching workspace records…</p>
          ) : records && failed ? (
            <p role="alert">Could not load additional workspace results.</p>
          ) : (
            !results.length && <p role="status">No results. Try another search or filter.</p>
          )}
        </div>
      </div>
    </Modal>
  )
}
