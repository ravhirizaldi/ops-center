import { marked, type Token, type Tokens } from 'marked'
import type { z } from 'zod'
import { emailPlaceholder, type alertEmail, type emailFields } from './alerts'

export function renderAlertEmail(
  template: z.infer<typeof alertEmail>,
  fields: Record<(typeof emailFields)[number], string>,
) {
  const fill = (value: string) =>
    value.replace(emailPlaceholder, (_, key: keyof typeof fields) => fields[key])
  const escape = (s: string) =>
    s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
  const anchor = (href: string, label: string) =>
    /^https?:\/\/[^\s]+$/i.test(href)
      ? `<a style="color:#5941b1;font-weight:600" href="${escape(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`
      : label
  const link = anchor(fields.link, 'Open incident →')
  const rich = template.emailBody.startsWith('!md\n')
  const body = rich ? template.emailBody.slice(4) : template.emailBody
  // Only emit editor-supported tags. Substitute event data after Markdown parsing.
  function render(tokens: Token[], html: boolean): string {
    return tokens
      .map((t) => {
        const wrap = (tag: string, content: string) => (html ? `<${tag}>${content}</${tag}>` : content)
        switch (t.type) {
          case 'space':
            return ''
          case 'br':
            return html ? '<br>' : '\n'
          case 'list':
            return (
              wrap(
                t.ordered ? 'ol' : 'ul',
                t.items
                  .map((item: Tokens.ListItem, i: number) =>
                    wrap(
                      'li',
                      (html ? '' : t.ordered ? `${i + 1}. ` : '- ') + render(item.tokens ?? [], html),
                    ),
                  )
                  .join(html ? '' : '\n'),
              ) + (html ? '' : '\n\n')
            )
          case 'paragraph':
            return wrap('p', render(t.tokens ?? [], html)) + (html ? '' : '\n\n')
          case 'strong':
          case 'em':
            return wrap(t.type, render(t.tokens ?? [], html))
          case 'link': {
            const label = render(t.tokens ?? [], html)
            return html ? anchor(t.href, label) : label === t.href ? label : `${label} (${t.href})`
          }
          case 'text':
            if (t.tokens) return render(t.tokens, html)
        }
        const value = t.type === 'escape' ? t.text : t.raw
        return html
          ? value
              .split('{{link}}')
              .map((part: string) => escape(fill(part)))
              .join(link)
              .replaceAll('\n', '<br>')
          : fill(value)
      })
      .join('')
  }
  const tokens: Token[] = rich
    ? marked.lexer(body, { gfm: false })
    : [{ type: 'text', text: body, raw: body }]
  const text = render(tokens, false).trim()
  const hasLink = template.emailBody.includes('{{link}}')
  const content = render(tokens, true)
  return {
    subject: fill(template.emailSubject).replace(/[\r\n]+/g, ' '),
    text: `${hasLink ? text : `${text}\n\n${fields.link}`}\n\nPowered by Orbitail`,
    html: `<div style="font:15px/1.55 Arial,sans-serif;background:#fff;color:#241e3e;border:1px solid #e4e0f0;border-top:4px solid #5941b1;border-radius:10px;padding:20px;max-width:560px"><b style="color:#5941b1;font-size:12px;letter-spacing:1px">Alert Center · ${escape(fields.severity)}</b><div style="margin-top:12px">${content}${hasLink ? '' : `<p>${link}</p>`}</div><div style="margin-top:20px;padding-top:12px;border-top:1px solid #e4e0f0;font-size:12px;color:#655e7b">Powered by <b>Orbitail</b></div></div>`,
  }
}
