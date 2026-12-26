import { wordPreviewBuffer } from '@ops/shared/office'

// Resolve negative logo offsets before the renderer vertically centers the heading.
function positionHeadingImages(source: string) {
  if (!source.includes(':anchor') || !source.includes(':tblpPr') || source.includes('<!DOCTYPE')) return
  const xml = new DOMParser().parseFromString(source, 'application/xml')
  const ns = xml.documentElement.namespaceURI
  if (xml.documentElement.localName !== 'document' || !ns) return
  const child = (node: Element | undefined, tag: string) =>
    node && Array.from(node.children).find((el) => el.namespaceURI === ns && el.localName === tag)
  let changed = false
  for (const table of xml.getElementsByTagNameNS(ns, 'tbl')) {
    const position = child(child(table, 'tblPr'), 'tblpPr')
    if (
      position?.getAttributeNS(ns, 'vertAnchor') !== 'page' ||
      !/^\d+$/.test(position.getAttributeNS(ns, 'tblpY') ?? '')
    )
      continue
    const row = child(table, 'tr')
    if (!row) continue
    for (const cell of row.children) {
      if (
        cell.localName !== 'tc' ||
        child(child(cell, 'tcPr'), 'vAlign')?.getAttributeNS(ns, 'val') !== 'center'
      )
        continue
      const paragraph = child(cell, 'p')
      if (!paragraph) continue
      for (const anchor of paragraph.getElementsByTagNameNS('*', 'anchor')) {
        const vertical = anchor.getElementsByTagNameNS(anchor.namespaceURI, 'positionV')[0]
        const offset = vertical?.getElementsByTagNameNS(anchor.namespaceURI, 'posOffset')[0]
        if (
          !anchor.getElementsByTagNameNS('*', 'pic').length ||
          !anchor.getElementsByTagNameNS(anchor.namespaceURI, 'wrapNone').length ||
          vertical?.getAttribute('relativeFrom') !== 'paragraph' ||
          !offset ||
          !/^-\d+$/.test(offset.textContent ?? '')
        )
          continue
        // The canvas already applies the floating table's page offset. Keep the signed image offset.
        vertical.setAttribute('relativeFrom', 'page')
        changed = true
      }
    }
  }
  if (changed) return new XMLSerializer().serializeToString(xml)
}

export async function officeCanvas(
  host: HTMLDivElement,
  name: string,
  bytes: Uint8Array<ArrayBuffer>,
  signal: AbortSignal,
  onPage: (page: number) => void,
) {
  const ext = name.split('.').pop()!.toLowerCase()
  const canvas = document.createElement('canvas')
  const options = {
    enableHyperlinks: false,
    enableTextSelection: false,
    enableMediaPlayback: false,
    resourceLimits: {
      maxArchiveEntries: 3000,
      maxTotalInflatedBytes: 64 * 1048576,
      maxArchiveEntryBytes: 32 * 1048576,
    },
  }
  async function create() {
    if (ext === 'xls' || ext === 'xlsx') {
      // The sheet renderer uses inline dimensions for its resizable viewport.
      canvas.style.width = canvas.style.height = '100%'
      const { XlsxSheetViewer } = await import('@silurus/ooxml/xlsx')
      const legacyXls =
        ext === 'xls' ? (await import('@silurus/ooxml-legacy-office/xls')).legacyXls : undefined
      return new XlsxSheetViewer(canvas, { ...options, legacyXls })
    }
    if (ext === 'ppt' || ext === 'pptx') {
      const { PptxViewer } = await import('@silurus/ooxml/pptx')
      const legacyPpt =
        ext === 'ppt' ? (await import('@silurus/ooxml-legacy-office/ppt')).legacyPpt : undefined
      return new PptxViewer(canvas, { ...options, legacyPpt, width: Math.min(1100, host.clientWidth) })
    }
    const { DocxScrollViewer } = await import('@silurus/ooxml/docx')
    const legacyDoc =
      ext === 'doc' ? (await import('@silurus/ooxml-legacy-office/doc')).legacyDoc : undefined
    return new DocxScrollViewer(host, {
      ...options,
      legacyDoc,
      gap: 16,
      overscan: 1,
      paddingTop: 16,
      paddingBottom: 16,
      paddingLeft: 12,
      paddingRight: 12,
      background: 'transparent',
      enableZoom: false,
      refitOnResize: false,
      onVisiblePageChange: (i) => {
        if (!signal.aborted) onPage(i + 1)
      },
    })
  }
  host.replaceChildren(...(ext === 'docx' || ext === 'doc' ? [] : [canvas]))
  const viewer = await create()
  const cleanup = () => viewer.destroy()
  if (signal.aborted) {
    cleanup()
    return
  }
  signal.addEventListener('abort', cleanup, { once: true })
  try {
    // The renderer can transfer its buffer; keep the original for the simplified fallback.
    await viewer.load(
      ext === 'docx' ? wordPreviewBuffer(bytes, positionHeadingImages) : bytes.buffer.slice(0),
    )
    if ('pageCount' in viewer && !signal.aborted) await viewer.waitUntilLayoutComplete()
    if (signal.aborted) return
    const count =
      'pageCount' in viewer
        ? viewer.pageCount
        : 'slideCount' in viewer
          ? viewer.slideCount
          : viewer.sheetCount
    if (!count) throw new Error('No pages')
    const initialScale = viewer.getScale()
    return {
      count,
      partial: 'pageCount' in viewer && viewer.partFailures.length > 0,
      label: (i: number) =>
        'sheetNames' in viewer ? viewer.sheetNames[i] : 'pageCount' in viewer ? 'Page' : 'Slide',
      async navigate(i: number) {
        return 'scrollToPage' in viewer
          ? viewer.scrollToPage(i)
          : 'goToSlide' in viewer
            ? viewer.goToSlide(i)
            : viewer.goToSheet(i)
      },
      async zoom(n: number, fit: string) {
        if ('sheetNames' in viewer) return viewer.setScale(n * initialScale)
        if (fit === 'page') await viewer.fitPage()
        else await viewer.fitWidth()
        const fitted = viewer.getScale()
        const base = fit === 'natural' ? Math.min(1, fitted) : fitted
        if (n * base !== fitted && !signal.aborted) await viewer.setScale(n * base)
      },
    }
  } catch (e) {
    if (!signal.aborted) {
      signal.removeEventListener('abort', cleanup)
      cleanup()
    }
    throw e
  }
}
