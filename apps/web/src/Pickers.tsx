import { countText } from './Count'
import {
  cloneElement,
  createContext,
  useContext,
  isValidElement,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react'
import {
  AutoComplete as AntAutoComplete,
  Button,
  Checkbox,
  ConfigProvider,
  Drawer,
  Dropdown as AntDropdown,
  Input,
  Menu,
  Modal,
  Popconfirm as AntPopconfirm,
  Popover as AntPopover,
  Select as AntSelect,
  type AutoCompleteProps,
  type DropdownProps,
  type InputProps,
  type PopoverProps,
  type SelectProps,
} from 'antd'
import { ArrowLeft, Check, ChevronDown, Plus, Search } from 'lucide-react'
import { useOps } from './store'

type Trigger = ReactElement<ButtonHTMLAttributes<HTMLButtonElement>>
type SheetPage = { title: ReactNode; content: (back: () => void) => ReactNode }
const SheetNavigation = createContext<((page: SheetPage) => void) | undefined>(undefined)

export function PhoneSheet({
  inlineChoices,
  trigger,
  title,
  children,
}: {
  inlineChoices?: boolean
  trigger: Trigger
  title?: ReactNode
  children: (close: () => void) => ReactNode
}) {
  const id = useId()
  const [page, setPage] = useState<SheetPage>()
  const back = () => setPage(undefined)
  const [open, show] = useState<boolean>()
  const [label, setLabel] = useState('')
  const close = () => show(false)
  return (
    <>
      {cloneElement(trigger, {
        'aria-haspopup': 'dialog',
        'aria-expanded': !!open,
        'aria-controls': open ? id : undefined,
        onClick: (e) => {
          const button = e.currentTarget
          setLabel(
            button.getAttribute('aria-label') ||
              button.labels?.[0]?.textContent ||
              button.textContent ||
              'Options',
          )
          show(true)
        },
      })}
      {open !== undefined && (
        <Drawer
          id={id}
          rootClassName="phoneSheet"
          placement="bottom"
          size="auto"
          push={false}
          title={
            page ? (
              <Button type="text" aria-label="Back to filters" icon={<ArrowLeft />} onClick={back}>
                {page.title}
              </Button>
            ) : (
              title || label
            )
          }
          open={open}
          onClose={close}
          afterOpenChange={(shown) => {
            if (!shown) {
              back()
              show(undefined)
            }
          }}
        >
          <SheetNavigation.Provider value={inlineChoices ? setPage : undefined}>
            {page ? page.content(back) : children(close)}
          </SheetNavigation.Provider>
        </Drawer>
      )}
    </>
  )
}

type Value = string | number
type Choice = { value: Value; label: string; disabled?: boolean; group?: string; members?: string[] }

function toggleTeam<T extends Value>(selected: T[], members: T[]) {
  return members.every((id) => selected.includes(id))
    ? selected.filter((id) => !members.includes(id))
    : [...new Set([...selected, ...members])]
}

function Choices({
  items,
  selected,
  field,
  custom,
  close,
}: {
  items: Choice[]
  selected: Value[]
  field: SelectProps
  custom?: number
  close: () => void
}) {
  const [query, search] = useState('')
  const [draft, set] = useState(selected)
  const tags = field.mode === 'tags'
  const many = !!field.mode
  const text = query.trim()
  const term = text.toLowerCase()
  const filtered: Choice[] = tags
    ? draft.map((value) => ({ value, label: String(value) }))
    : items.filter((item) => !term || item.label.toLowerCase().includes(term))
  function commit(value: Value | Value[] | undefined) {
    if (value !== field.value) field.onChange?.(value)
    close()
  }
  function withTags() {
    const split = field.tokenSeparators
    let parts = typeof split === 'function' ? split(text) : [text]
    if (Array.isArray(split))
      for (const separator of split) parts = parts.flatMap((v) => v.split(separator))
    return [...new Set([...draft, ...parts.map((v) => v.trim()).filter(Boolean)])]
  }
  function enter() {
    if (!text) return
    if (tags) {
      set(withTags())
      search('')
    } else if (custom) commit(text)
    else if (filtered.length === 1 && !filtered[0].disabled) pick(filtered[0].value)
  }
  function pick(value: Value) {
    if (!many) return commit(value)
    const members = items.find((item) => item.value === value)?.members
    if (members) return set(toggleTeam(draft, members))
    set(draft.includes(value) ? draft.filter((v) => v !== value) : [...draft, value])
  }
  return (
    <div className="phoneChoices">
      {(tags || custom || items.length > 8) && (
        <div className="phoneFind">
          <Input
            allowClear
            prefix={tags ? undefined : <Search />}
            aria-label={tags ? 'New value' : custom ? 'Search or enter text' : 'Search options'}
            placeholder={
              tags
                ? field.id === 'links'
                  ? 'Paste a link'
                  : 'Add a value'
                : custom
                  ? 'Search or enter text'
                  : 'Search options'
            }
            maxLength={custom}
            value={query}
            onChange={(e) => search(e.target.value)}
            onPressEnter={(e) => {
              e.preventDefault()
              if (!e.nativeEvent.isComposing) enter()
            }}
          />
          {tags && <Button icon={<Plus />} aria-label="Add value" disabled={!text} onClick={enter} />}
        </div>
      )}
      <div className="phoneOptions">
        {custom && text && !filtered.some((item) => item.value === text) && (
          <Button type="text" onClick={enter}>
            Use “{text}”
          </Button>
        )}
        {filtered.map(({ label, value, disabled, group, members }, i) => {
          const active = members ? members.every((id) => draft.includes(id)) : draft.includes(value)
          return (
            <div key={value}>
              {group && group !== filtered[i - 1]?.group && <h3>{group}</h3>}
              <Button type="text" aria-pressed={active} disabled={disabled} onClick={() => pick(value)}>
                {label}
                {active && <Check aria-hidden />}
              </Button>
            </div>
          )
        })}
        {!filtered.length && !tags && !(custom && text) && (
          <p className="muted">
            {term ? 'No matches' : (field.notFoundContent ?? 'No options available')}
          </p>
        )}
      </div>
      {(many || ((field.allowClear || custom) && selected.length > 0)) && (
        <div className="phoneChoiceActions">
          <Button
            type="text"
            disabled={!draft.length}
            onClick={() => (many ? set([]) : commit(custom ? '' : undefined))}
          >
            {many ? 'Clear all' : 'Clear selection'}
          </Button>
          {many && (
            <Button type="primary" onClick={() => commit(tags ? withTags() : draft)}>
              Done
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function Picker({ field, custom }: { field: SelectProps; custom?: number }) {
  const navigate = useContext(SheetNavigation)
  const { componentDisabled } = ConfigProvider.useConfig()
  const { id, value, options, placeholder, style, className, prefix } = field
  const selected: Value[] = Array.isArray(value) ? value : value == null || value === '' ? [] : [value]
  const items: Choice[] = []
  for (const group of options ?? []) {
    for (const option of group.options ?? [group]) {
      if (option.value != null)
        items.push({
          value: option.value,
          label: String(option.label ?? option.value),
          disabled: option.disabled,
          members: option.members,
          group: group.options ? String(group.label) : undefined,
        })
    }
  }
  const labels = selected.map((v) => items.find((item) => item.value === v)?.label ?? String(v))
  const trigger = (
    <button
      type="button"
      role="combobox"
      id={id}
      className={`ant-select phonePicker ${className ?? ''}`}
      style={style}
      aria-label={
        field['aria-label'] ?? (!id && typeof placeholder === 'string' ? placeholder : undefined)
      }
      aria-required={field['aria-required']}
      aria-invalid={field['aria-invalid']}
      aria-describedby={field['aria-describedby']}
      disabled={field.disabled || componentDisabled}
    >
      {prefix}
      <span className={labels.length ? '' : 'muted'}>
        {labels.length ? labels.join(', ') : placeholder || 'Select'}
      </span>
      <ChevronDown aria-hidden />
    </button>
  )
  const content = (close: () => void) => (
    <Choices field={field} items={items} selected={selected} close={close} custom={custom} />
  )
  if (navigate)
    return cloneElement(trigger, {
      'aria-expanded': false,
      onClick: () => navigate({ title: placeholder, content }),
    })
  return <PhoneSheet trigger={trigger}>{content}</PhoneSheet>
}

export function Select<V = string>(props: SelectProps<V>) {
  return useOps().mobile ? <Picker field={props} /> : <AntSelect {...props} />
}

export function AssignmentPicker({
  value = [],
  onChange,
  task,
  defaultSelf,
  ...props
}: {
  value?: string[]
  onChange?: (ids: string[]) => void
  task?: boolean
  defaultSelf?: boolean
  id?: string
}) {
  const { data, mobile } = useOps()
  const users = data.users
    .filter((u) => u.active || value.includes(u.id))
    .sort((a, b) => a.name.localeCompare(b.name))
  const people = users.map((u) => ({
    value: u.id,
    label: u.archived ? `${u.name} (Deleted user)` : u.active ? u.name : `${u.name} (inactive)`,
  }))
  const teams = data.teams
    .filter((t) => !t.archived)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((team) => {
      const members = users.filter((u) => u.active && u.team === team.id).map((u) => u.id)
      const selected = members.every((id) => value.includes(id))
      const action = mobile ? '' : selected ? 'Remove ' : 'Add '
      return {
        value: `team:${team.id}`,
        label: `${action}${team.name} · ${countText(members.length)}`,
        members,
      }
    })
    .filter((team) => team.members.length)
  const choices = teams.length ? 'people or teams' : 'people'
  return (
    <div className="assignmentPicker">
      <Select<string[]>
        {...props}
        mode="multiple"
        allowClear
        showSearch={{ optionFilterProp: 'label' }}
        placeholder={`Choose ${choices}${defaultSelf ? ' (default: me)' : ''}`}
        options={[
          ...(teams.length ? [{ label: 'Teams · active members', options: teams }] : []),
          { label: 'People', options: people },
        ]}
        value={value}
        onChange={(ids) => {
          const team = teams.find((t) => t.value === ids.at(-1))
          onChange?.(team ? toggleTeam(value, team.members) : ids)
        }}
      />
      {value.length > 1 && (
        <div className="assignmentSummary">
          <span className="muted">{countText(value.length)} people</span>
          {task && (
            <>
              <span>Primary assignee</span>
              <Select
                aria-label="Primary assignee"
                value={value[0]}
                options={users
                  .filter((u) => value.includes(u.id))
                  .map((u) => ({ value: u.id, label: u.name, disabled: !u.active }))}
                onChange={(id) => onChange?.([id, ...value.filter((v) => v !== id)])}
              />
            </>
          )}
        </div>
      )}
    </div>
  )
}

export function AutoComplete(props: AutoCompleteProps<string>) {
  const child = isValidElement<InputProps>(props.children) ? props.children.props : undefined
  if (!useOps().mobile) return <AntAutoComplete {...props} />
  return (
    <Picker
      field={{ ...props, placeholder: props.placeholder ?? child?.placeholder }}
      custom={props.maxLength ?? child?.maxLength ?? 250}
    />
  )
}

export function MultiChoice(props: {
  id?: string
  options: { value: Value; label: string }[]
  value?: Value[]
  onChange?: (v: Value[]) => void
}) {
  return useOps().mobile ? (
    <Picker field={{ ...props, mode: 'multiple' }} />
  ) : (
    <Checkbox.Group {...props} />
  )
}

export function Dropdown({ sheetTitle, ...props }: DropdownProps & { sheetTitle?: string }) {
  const { mobile } = useOps()
  if (!mobile) return <AntDropdown {...props} />
  const { children, disabled, menu, trigger } = props
  if (trigger?.includes('contextMenu')) return children
  return (
    <PhoneSheet
      title={sheetTitle}
      trigger={disabled ? cloneElement(children as Trigger, { disabled: true }) : (children as Trigger)}
    >
      {(close) => (
        <Menu
          selectable={false}
          {...menu}
          mode="inline"
          onClick={(event) => {
            close()
            menu?.onClick?.(event)
          }}
        />
      )}
    </PhoneSheet>
  )
}

export function Popover(
  props: Omit<PopoverProps, 'content' | 'title'> & { title?: string; content: ReactNode },
) {
  if (!useOps().mobile) return <AntPopover {...props} />
  return (
    <PhoneSheet title={props.title} trigger={props.children as Trigger}>
      {(close) => (
        <>
          {props.content}
          <div className="phoneChoiceActions">
            <Button block type="primary" onClick={close}>
              Done
            </Button>
          </div>
        </>
      )}
    </PhoneSheet>
  )
}

export function Popconfirm({
  children,
  title,
  description,
  okText,
  onConfirm,
  danger = false,
}: {
  children: Trigger
  title: string
  description?: ReactNode
  okText?: string
  onConfirm: () => unknown
  danger?: boolean
}) {
  const { mobile } = useOps()
  const [open, show] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!mobile)
    return (
      <AntPopconfirm title={title} description={description} okText={okText} onConfirm={onConfirm}>
        {children}
      </AntPopconfirm>
    )
  return (
    <>
      {cloneElement(children, { 'aria-haspopup': 'dialog', onClick: () => show(true) })}
      {open && (
        <Modal
          open
          centered
          className="phoneConfirm"
          title={title}
          width={440}
          closable={false}
          cancelText="Cancel"
          okText={okText ?? (danger ? 'Remove' : 'Confirm')}
          okButtonProps={{ danger }}
          confirmLoading={busy}
          cancelButtonProps={{ disabled: busy }}
          onCancel={() => {
            if (!busy) show(false)
          }}
          onOk={async () => {
            if (busy) return
            setBusy(true)
            try {
              await onConfirm()
              show(false)
            } catch {
              /* The request handler displays the error. */
            } finally {
              setBusy(false)
            }
          }}
        >
          {description}
        </Modal>
      )}
    </>
  )
}

export function PageSize(props: {
  value: number
  onChange: (n: number) => void
  disabled: boolean
  className: string
}) {
  return (
    <Select
      {...props}
      aria-label="Rows per page"
      options={[...new Set([10, 20, 25, 50, 100, props.value])]
        .sort((a, b) => a - b)
        .map((value) => ({ value, label: `${value} / page` }))}
    />
  )
}
