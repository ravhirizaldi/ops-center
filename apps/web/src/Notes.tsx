import { Children, lazy, Suspense, type ReactNode } from 'react'
import { PreviewLink as Link } from './PreviewLink'
import { commentMention } from '@ops/shared'
import type { BoxProps } from './TextBox'

const Editor = lazy(() => import('./TextBox'))
const Markdown = lazy(() => import('react-markdown'))
export const marker = '!md\n'
export function webLink(url: string) {
  return /^https?:\/\/[^\s]+$/i.test(url) && URL.canParse(url)
}
export function plain(text = '') {
  return text.startsWith(marker)
    ? text
        .slice(marker.length)
        .replace(/\[([^\]]+)\]\(https?:\/\/[^)\s]+\)/gi, '$1')
        .replace(/(\*\*|__|\*|_)(.+?)\1/g, '$2')
        .replace(/\\([\\*_`])/g, '$1')
    : text
}
export function Notes({ text = '', members }: { text?: string; members?: Map<string, string> }) {
  function linked(children: ReactNode) {
    if (!members) return children
    return Children.map(children, (child) => {
      if (typeof child !== 'string') return child
      const parts: ReactNode[] = []
      let offset = 0
      for (const { 0: handle, index } of child.matchAll(commentMention)) {
        const id = members.get(handle.slice(1).toLowerCase())
        if (!id) continue
        parts.push(
          child.slice(offset, index),
          <Link className="mentionLink" key={index} to={`/users/${id}`}>
            {handle}
          </Link>,
        )
        offset = index + handle.length
      }
      return [...parts, child.slice(offset)]
    })
  }
  if (!text.startsWith(marker))
    return (
      <div className="copy">
        {text.split(/(\bhttps?:\/\/[^\s<>]+[^\s<>.,;:!?])/gi).map((part, i) =>
          i % 2 && webLink(part) ? (
            <a key={i} href={part} target="_blank" rel="noopener noreferrer">
              {part}
            </a>
          ) : (
            linked(part)
          ),
        )}
      </div>
    )
  return (
    <div className="formatted">
      <Suspense fallback={plain(text)}>
        <Markdown
          components={{
            a: ({ href, children }) =>
              href && webLink(href) ? (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {children}
                </a>
              ) : (
                <>{children}</>
              ),
            p: ({ children }) => <p>{linked(children)}</p>,
            li: ({ children }) => <li>{linked(children)}</li>,
            strong: ({ children }) => <strong>{linked(children)}</strong>,
            em: ({ children }) => <em>{linked(children)}</em>,
          }}
          allowedElements={['p', 'strong', 'em', 'ul', 'ol', 'li', 'br', 'code', 'a']}
          unwrapDisallowed
        >
          {text.slice(marker.length)}
        </Markdown>
      </Suspense>
    </div>
  )
}
export function TextBox(props: BoxProps) {
  return (
    <Suspense
      fallback={
        <div className="textBox" role="status" aria-label={`Loading ${props.label}`} aria-busy="true">
          <div className="tiptap muted">{plain(props.value) || props.label}</div>
          <div className="textTools" aria-hidden>
            <span className="textToolsLoading" />
          </div>
        </div>
      }
    >
      <Editor {...props} />
    </Suspense>
  )
}
