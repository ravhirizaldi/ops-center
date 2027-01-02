import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, type Editor, type JSONContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Mention from '@tiptap/extension-mention'
import Placeholder from '@tiptap/extension-placeholder'
import { Markdown } from '@tiptap/markdown'
import type { SuggestionProps } from '@tiptap/suggestion'
import { AtSign, Bold, Italic, Link2, List, ListOrdered, Undo2, Type } from 'lucide-react'
import { Button, ConfigProvider, Input, Modal } from 'antd'
import { useOps } from './store'
import { marker, webLink } from './Notes'

type Member = { name: string; username: string }
function suggestions() {
  const menu = document.createElement('div')
  menu.className = 'mentionList'
  menu.setAttribute('role', 'listbox')
  let unmount: (() => void) | undefined,
    index = 0
  function highlight() {
    Array.from(menu.children).forEach((el, i) => el.setAttribute('aria-selected', String(i === index)))
    menu.children[index]?.scrollIntoView({ block: 'nearest' })
  }
  function update({ items, command }: SuggestionProps<Member>) {
    index = 0
    menu.replaceChildren(
      ...items.map((u) => {
        const option = document.createElement('button'),
          username = document.createElement('small')
        option.type = 'button'
        option.setAttribute('role', 'option')
        username.textContent = '@' + u.username
        option.append(u.name, username)
        option.onmousedown = (e) => e.preventDefault()
        option.onclick = () => command({ id: u.username })
        return option
      }),
    )
    menu.hidden = !items.length
    highlight()
  }
  return {
    onStart: (props: SuggestionProps<Member>) => {
      update(props)
      unmount = props.mount(menu)
    },
    onUpdate: update,
    onExit: () => unmount?.(),
    onKeyDown: ({ event }: { event: KeyboardEvent }) => {
      const n = menu.children.length
      if (!n) return false
      if (event.key === 'Enter' || event.key === 'Tab')
        (menu.children[index] as HTMLButtonElement).click()
      else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        index = (index + (event.key === 'ArrowDown' ? 1 : n - 1)) % n
        highlight()
      } else return false
      return true
    },
  }
}

export type BoxProps = {
  autoFocus?: boolean
  id?: string
  value?: string
  onChange?: (v: string) => void
  onCommit?: () => void
  label: string
  disabled?: boolean
  comment?: boolean
  showCount?: boolean
  action?: React.ReactNode
}
function content(value: string): JSONContent | string {
  if (value.startsWith(marker)) return value.slice(marker.length).replaceAll('<', '&lt;')
  return {
    type: 'doc',
    content: value
      .split('\n')
      .map((text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })),
  }
}
function serialize(editor: Editor) {
  if (editor.isEmpty) return ''
  let rich = false
  editor.state.doc.descendants((node) => {
    if (node.marks.length || node.type.name.endsWith('List')) rich = true
  })
  return rich ? marker + editor.getMarkdown() : editor.getText({ blockSeparator: '\n' })
}
export default function TextBox({
  autoFocus,
  id,
  value = '',
  label,
  onChange,
  onCommit,
  comment,
  showCount = true,
  disabled,
  action,
}: BoxProps) {
  const { data, mobile } = useOps()
  const compact = comment && mobile
  const [formatting, showFormatting] = useState(false)
  const users = useRef(data.users)
  users.current = data.users
  const locked = ConfigProvider.useConfig().componentDisabled || !!disabled
  const last = useRef(value)
  const [link, setLink] = useState<{ url: string; title: string; editing: boolean; insert: boolean }>()
  const editor = useEditor({
    autofocus: autoFocus ? 'end' : false,
    shouldRerenderOnTransaction: true,
    editable: !locked,
    content: content(value),
    contentType: value.startsWith(marker) ? 'markdown' : 'json',
    editorProps: {
      attributes: {
        id: id ?? 'comment',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        autocapitalize: 'sentences',
      },
    },
    extensions: [
      StarterKit.configure({
        link: {
          openOnClick: false,
          defaultProtocol: 'https',
          isAllowedUri: webLink,
        },
        heading: false,
        horizontalRule: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        strike: false,
        underline: false,
      }),
      Markdown,
      Placeholder.configure({
        placeholder: comment ? 'Write a comment… Type @ to mention someone' : label,
      }),
      ...(comment
        ? [
            Mention.extend({ renderMarkdown: (node) => '@' + node.attrs?.id }).configure({
              suggestion: {
                allowSpaces: true,
                items: ({ query }) =>
                  users.current
                    .filter(
                      (u) =>
                        u.active &&
                        `${u.name} ${u.username}`.toLowerCase().includes(query.toLowerCase()),
                    )
                    .slice(0, 10),
                render: suggestions,
              },
            }),
          ]
        : []),
    ],
    onBlur: () => onCommit?.(),
    onUpdate: ({ editor, transaction }) => {
      last.current = serialize(editor)
      onChange?.(last.current)
      if (!onCommit || !/https?:\/\//i.test(last.current)) return
      // Phone keyboards can insert clipboard text as an ordinary edit.
      let pasted = transaction.getMeta('paste')
      for (const map of transaction.mapping.maps)
        map.forEach((_start, _end, from, to) => {
          if (to - from > 1) pasted = true
        })
      if (pasted) onCommit()
    },
  })
  // Extracting a pasted URL can leave the field at its previous value (often empty).
  useEffect(() => {
    if (editor && value !== last.current) {
      const selection = editor.isFocused ? editor.state.selection : null
      last.current = value
      editor.commands.setContent(content(value), {
        emitUpdate: false,
        contentType: value.startsWith(marker) ? 'markdown' : 'json',
      })
      if (selection) editor.commands.setTextSelection({ from: selection.from, to: selection.to })
    }
  })
  useEffect(() => {
    editor?.setEditable(!locked, false)
  }, [editor, locked])
  if (!editor) return null
  function openLink() {
    if (!editor || locked) return
    const href = editor.getAttributes('link').href as string | undefined
    setLink({
      url: href ?? '',
      title: '',
      editing: !!href,
      insert: !href && editor.state.selection.empty,
    })
  }
  function applyLink() {
    if (!editor || !link || locked || !webLink(link.url.trim())) return
    const href = new URL(link.url.trim()).href.replaceAll('(', '%28').replaceAll(')', '%29')
    const chain = editor.chain().focus()
    if (link.insert)
      chain
        .insertContent({
          type: 'text',
          text: link.title.trim() || href,
          marks: [{ type: 'link', attrs: { href } }],
        })
        .run()
    else chain.extendMarkRange('link').setLink({ href }).run()
    onCommit?.()
    setLink(undefined)
  }
  const tools = [
    ['Bold', Bold, 'bold', () => editor.chain().focus().toggleBold().run()],
    ['Italic', Italic, 'italic', () => editor.chain().focus().toggleItalic().run()],
    ['Insert or edit link', Link2, 'link', openLink],
    ['Bulleted list', List, 'bulletList', () => editor.chain().focus().toggleBulletList().run()],
    [
      'Numbered list',
      ListOrdered,
      'orderedList',
      () => editor.chain().focus().toggleOrderedList().run(),
    ],
    ['Undo', Undo2, '', () => editor.chain().focus().undo().run()],
  ] as const
  return (
    <div className="textBox">
      <EditorContent editor={editor} />
      <div className="textTools" role="group" aria-label={comment ? 'Comment tools' : 'Formatting'}>
        {compact && (
          <Button
            type="text"
            aria-label="Formatting"
            aria-expanded={formatting}
            disabled={locked}
            icon={<Type />}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => showFormatting(!formatting)}
          />
        )}
        {tools.map(([title, Icon, mark, action]) =>
          compact && mark !== 'link' && !formatting ? null : (
            <Button
              key={title}
              className={compact && mark !== 'link' ? 'commentFormat' : undefined}
              type="text"
              size="small"
              title={title}
              aria-label={title}
              aria-pressed={mark ? editor.isActive(mark) : undefined}
              disabled={locked}
              icon={<Icon />}
              onMouseDown={(e) => e.preventDefault()}
              onClick={action}
            />
          ),
        )}
        {comment && (
          <Button
            size="small"
            type="text"
            title="Mention member"
            aria-label="Mention member"
            disabled={locked}
            icon={<AtSign />}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertContent(editor.isEmpty ? '@' : ' @')
                .run()
            }
          />
        )}
        {showCount && value.length > (comment ? 3600 : 5600) && (
          <small>
            {value.length}/{comment ? 4000 : 6000}
          </small>
        )}
        {action}
      </div>
      {link && (
        <Modal
          open
          width={420}
          title={link.editing ? 'Edit link' : 'Insert link'}
          onCancel={() => setLink(undefined)}
          onOk={applyLink}
          okText={link.editing ? 'Update link' : 'Insert link'}
          okButtonProps={{ disabled: locked || !webLink(link.url.trim()) }}
          footer={(_, { OkBtn, CancelBtn }) => (
            <div className="row">
              {link.editing && (
                <Button
                  danger
                  type="text"
                  disabled={locked}
                  onClick={() => {
                    editor.chain().focus().extendMarkRange('link').unsetLink().run()
                    setLink(undefined)
                  }}
                >
                  Remove link
                </Button>
              )}
              <div className="spacer" />
              <CancelBtn />
              <OkBtn />
            </div>
          )}
        >
          <div className="stack">
            <label>
              Web address
              <Input
                autoFocus
                type="url"
                placeholder="https://example.com"
                value={link.url}
                onChange={(e) => setLink({ ...link, url: e.target.value })}
                onPressEnter={(e) => {
                  e.preventDefault()
                  applyLink()
                }}
              />
            </label>
            {link.url && !webLink(link.url.trim()) && (
              <small role="alert">Enter an address starting with https:// or http://.</small>
            )}
            {link.insert && (
              <label>
                Display text (optional)
                <Input
                  placeholder="Use web address"
                  value={link.title}
                  onChange={(e) => setLink({ ...link, title: e.target.value })}
                  onPressEnter={(e) => {
                    e.preventDefault()
                    applyLink()
                  }}
                />
              </label>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
