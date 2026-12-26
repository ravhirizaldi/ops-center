import type { ReactNode } from 'react'
import { officeFormats, officePackage, type OfficeFormat } from '@ops/shared/office'

export interface PreviewPage {
  label?: string
  source?: boolean
  content: ReactNode
}
export function cells(rows: string[][]) {
  if (!rows.length || rows.length > 10000 || rows.reduce((n, r) => n + r.length, 0) > 50000)
    throw new Error('Unsupported table size')
  return (
    <table>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            <th scope="row">{i + 1}</th>
            {Array.from(row, (value, j) => (
              <td key={j}>{value}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
type Xml = XMLDocument | Element
const all = (node: Xml, tag: string) => Array.from(node.getElementsByTagNameNS('*', tag))
const first = (node: Xml, tag: string) => node.getElementsByTagNameNS('*', tag)[0]
const text = (node: Xml) =>
  all(node, 't')
    .map((t) => t.textContent)
    .join('')
const attr = (node: Element, name: string) =>
  Array.from(node.attributes).find((a) => a.localName === name)?.value

// Parse XML as data only. Never inject Office markup, follow external relationships or evaluate formulas.
export function officePages(
  bytes: Uint8Array,
  name: string,
  local: (blob: Blob) => string,
): PreviewPage[] {
  const format = name.split('.').pop()!.toLowerCase() as OfficeFormat
  const { parts } = officePackage(bytes, format, true)
  function xml(path: string) {
    const part = parts[path]
    if (!part || part.length > 8000000) throw new Error('Missing or large document part')
    const value = new TextDecoder().decode(part)
    if (/<!DOCTYPE|<!ENTITY/i.test(value)) throw new Error('Unsupported XML')
    const doc = new DOMParser().parseFromString(value, 'application/xml')
    if (first(doc, 'parsererror')) throw new Error('Invalid XML')
    return doc
  }
  function relationships(path: string) {
    const dir = path.slice(0, path.lastIndexOf('/') + 1)
    const rels = dir + '_rels/' + path.slice(dir.length) + '.rels'
    const links = new Map<string, string>()
    if (parts[rels])
      for (const link of all(xml(rels), 'Relationship')) {
        const target = link.getAttribute('Target')
        if (!target || link.getAttribute('TargetMode') === 'External' || target.includes(':')) continue
        const resolved = new URL(target, 'https://package.invalid/' + dir)
        if (resolved.hostname === 'package.invalid')
          links.set(link.getAttribute('Id')!, resolved.pathname.slice(1))
      }
    return links
  }
  const path = officeFormats[format][0],
    root = xml(path),
    links = relationships(path)
  const imageUrls = new Map<string, string>()
  function pictures(node: Xml, relationships: Map<string, string>) {
    return [...all(node, 'blip'), ...all(node, 'imagedata')].map((b, i) => {
      const target = relationships.get(attr(b, 'embed') ?? attr(b, 'id') ?? '')
      if (!target || !parts[target] || !/\.(jpe?g|png|gif|webp)$/i.test(target)) return null
      if (!imageUrls.has(target))
        imageUrls.set(
          target,
          local(
            new Blob([new Uint8Array(parts[target])], {
              type: /jpe?g$/i.test(target)
                ? 'image/jpeg'
                : 'image/' + target.split('.').pop()!.toLowerCase(),
            }),
          ),
        )
      return <img key={i} alt="Embedded illustration" src={imageUrls.get(target)} />
    })
  }
  if (format === 'docx') {
    const body = first(root, 'body')
    if (!body || body.children.length > 5000) throw new Error('Unsupported Word layout')
    let blocks = 0
    function block(node: Element, i: number, depth = 0): ReactNode {
      if (++blocks > 50000 || depth > 24) throw new Error('Unsupported Word layout')
      const children = () => Array.from(node.children, (el, j) => block(el, j, depth + 1))
      if (node.localName === 'tbl')
        return (
          <div className="readingTable" key={i}>
            <table>
              <tbody>{children()}</tbody>
            </table>
          </div>
        )
      if (node.localName === 'tr') return <tr key={i}>{children()}</tr>
      if (node.localName === 'tc') {
        const grid = first(node, 'gridSpan')
        const span = grid ? Number(attr(grid, 'val')) : 1
        return (
          <td key={i} colSpan={Number.isInteger(span) && span > 0 && span <= 100 ? span : 1}>
            {children()}
          </td>
        )
      }
      if (['sdt', 'sdtContent', 'customXml', 'ins'].includes(node.localName)) return children()
      if (node.localName !== 'p') return null
      const style = first(node, 'pStyle')
      return (
        <p
          key={i}
          className={style && /Heading|Title/i.test(attr(style, 'val') ?? '') ? 'wordHeading' : ''}
        >
          {all(node, 'r').map((run, j) => (
            <span
              key={j}
              style={{
                fontWeight: first(run, 'b') ? 'bold' : undefined,
                fontStyle: first(run, 'i') ? 'italic' : undefined,
              }}
            >
              {Array.from(run.children, (item, k) => {
                if (item.localName === 't') return item.textContent
                if (item.localName === 'tab') return '\t'
                if (item.localName === 'br' || item.localName === 'cr') return <br key={k} />
                return null
              })}
              {pictures(run, links)}
            </span>
          ))}
        </p>
      )
    }
    const content = Array.from(body.children, (node, i) => block(node, i))
    if (!text(body) && !imageUrls.size) throw new Error('No readable content')
    return [{ label: 'Reading view', content: <article className="wordReading">{content}</article> }]
  }
  if (format === 'xlsx') {
    const strings = parts['xl/sharedStrings.xml'] ? all(xml('xl/sharedStrings.xml'), 'si').map(text) : []
    const sheets = all(root, 'sheet').filter(
      (s) => !['hidden', 'veryHidden'].includes(s.getAttribute('state') ?? ''),
    )
    if (!sheets.length || sheets.length > 50) throw new Error('Unsupported workbook')
    let total = 0
    return sheets.map((sheet) => {
      const data = xml(links.get(attr(sheet, 'id')!)!)
      const rows: string[][] = []
      for (const row of all(data, 'row')) {
        const n = Number(row.getAttribute('r') ?? rows.length + 1)
        if (!Number.isInteger(n) || n > 10000 || n < 1) throw new Error('Invalid row')
        while (rows.length < n) rows.push([])
        for (const cell of all(row, 'c')) {
          const column = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0]
          const index = column
            ? [...column].reduce((v, s) => v * 26 + s.charCodeAt(0) - 64, 0) - 1
            : rows[n - 1].length
          if (index >= 512 || ++total > 50000) throw new Error('Large spreadsheet')
          const type = cell.getAttribute('t'),
            v = first(cell, 'v')?.textContent ?? ''
          rows[n - 1][index] =
            type === 's'
              ? (strings[Number(v)] ?? '')
              : type === 'inlineStr'
                ? text(cell)
                : type === 'b'
                  ? v === '1'
                    ? 'TRUE'
                    : 'FALSE'
                  : v || first(cell, 'f')?.textContent || ''
        }
      }
      return {
        label: sheet.getAttribute('name') ?? 'Worksheet',
        content: rows.length ? cells(rows) : 'Empty worksheet',
      }
    })
  }
  const slides = all(root, 'sldId')
  if (!slides.length || slides.length > 250) throw new Error('Unsupported presentation')
  return slides.map((slide, i) => {
    const target = links.get(slide.getAttribute('r:id')!)!
    const doc = xml(target),
      images = pictures(doc, relationships(target))
    const paragraphs = all(doc, 'p').map(text).filter(Boolean)
    if (!paragraphs.length && !images.some(Boolean)) throw new Error('Unsupported slide layout')
    return {
      label: `Slide ${i + 1}`,
      content: (
        <article className="slide">
          <h2>{paragraphs[0]}</h2>
          {paragraphs.slice(1).map((s, j) => (
            <p key={j}>{s}</p>
          ))}
          {images}
        </article>
      ),
    }
  })
}
