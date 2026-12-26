import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Modal, Pagination, Spin, Tooltip } from 'antd'
import { Popconfirm, Select } from './Pickers'
import { useQuery } from '@tanstack/react-query'
import { usePageURL } from './navigation'
import { Notes, webLink } from './Notes'
import { archiveListing } from '@ops/shared/office'
import { FileLabel } from './FileLabel'
import {
  Download,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  History,
  RotateCcw,
  RotateCw,
  Scan,
  X,
  Info,
  Maximize,
  Minimize,
  Minus,
  Plus,
  FileWarning,
} from 'lucide-react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { documentSchema, type ProjectDocument } from '@ops/shared'
import { api, useOps } from './store'
import { cells, officePages, type PreviewPage } from './officePreview'
import './documents.css'
import { officeCanvas } from './officeCanvas'

async function transfer(path: string, size: number, signal: AbortSignal) {
  const res = await fetch(path + '/transfer', {
    method: 'POST',
    headers: { 'X-Ops': '1', 'Content-Type': 'application/json' },
    body: '{}',
    signal,
  })
  if (
    !res.ok ||
    !res.body ||
    res.headers.get('Content-Type') !== 'application/vnd.ops.transfer' ||
    Number(res.headers.get('X-Document-Bytes')) !== size
  )
    throw new Error('Unavailable')
  const bytes = new Uint8Array(size),
    reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let tail = '',
    offset = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const lines = (tail + value).split('\n')
    tail = lines.pop()!
    for (const line of lines) {
      const data = atob(JSON.parse(line))
      for (let i = 0; i < data.length; i++) bytes[offset++] = data.charCodeAt(i)
    }
  }
  if (tail || offset !== size) throw new Error('Incomplete transfer')
  return bytes
}

function PdfScroll({
  pdf,
  zoom,
  fitPage,
  onError,
  onPage,
  initialPage,
}: {
  pdf: PDFDocumentProxy
  zoom: number
  fitPage: boolean
  onError: () => void
  onPage: (page: number) => void
  initialPage: number
}) {
  const stack = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState<Set<number>>(() => new Set([initialPage]))
  useEffect(() => {
    const list = stack.current!
    const root = list.parentElement!
    const nearby = new Set<number>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const n = Number((entry.target as HTMLElement).dataset.page)
          if (entry.isIntersecting) nearby.add(n)
          else nearby.delete(n)
        }
        setVisible(new Set(nearby))
      },
      { root, rootMargin: '60% 0px' },
    )
    for (const child of list.children) observer.observe(child)
    function updatePage() {
      const y = root.scrollTop + root.clientHeight * 0.35
      let low = 0,
        high = list.children.length - 1
      while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if ((list.children[middle] as HTMLElement).offsetTop <= y) low = middle
        else high = middle - 1
      }
      onPage(low + 1)
    }
    if (initialPage > 1) root.scrollTop = (list.children[initialPage - 1] as HTMLElement).offsetTop
    root.addEventListener('scroll', updatePage)
    updatePage()
    return () => {
      observer.disconnect()
      root.removeEventListener('scroll', updatePage)
    }
  }, [pdf, initialPage, onPage])
  return (
    <div className="pdfStack" ref={stack}>
      {Array.from({ length: pdf.numPages }, (_, i) => (
        <div key={i} data-page={i + 1} className="pdfSlot">
          {visible.has(i + 1) && (
            <PdfPage pdf={pdf} page={i + 1} zoom={zoom} fitPage={fitPage} onError={onError} />
          )}
        </div>
      ))}
    </div>
  )
}

function PdfPage({
  pdf,
  page,
  zoom,
  fitPage,
  onError,
}: {
  pdf: PDFDocumentProxy
  page: number
  zoom: number
  fitPage: boolean
  onError: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!
    let disposed = false,
      observer: ResizeObserver | undefined,
      task: RenderTask | undefined
    pdf
      .getPage(page)
      .then((p) => {
        if (disposed) return
        const base = p.getViewport({ scale: 1 })
        observer = new ResizeObserver(
          ([
            {
              contentRect: { width, height },
            },
          ]) => {
            if (disposed || !width || !height) return
            const scale = zoom * Math.min(width / base.width, fitPage ? height / base.height : Infinity)
            const w = Math.floor(base.width * scale),
              h = Math.floor(base.height * scale)
            if (!Number.isFinite(w + h) || w < 1 || h < 1 || Math.max(w, h) > 50000) return onError()
            // Keep the CSS fit independent of the raster budget, including on high-DPI screens.
            const ratio = Math.min(
              devicePixelRatio,
              Math.sqrt(16000000 / ((w + 1) * (h + 1))),
              8192 / (Math.max(w, h) + 1),
            )
            task?.cancel()
            const viewport = p.getViewport({ scale: scale * ratio })
            el.width = Math.floor(viewport.width)
            el.height = Math.floor(viewport.height)
            el.style.width = w + 'px'
            el.style.height = h + 'px'
            el.parentElement!.style.height = h + 'px'
            const current = p.render({ canvas: el, viewport })
            task = current
            current.promise.catch(() => {
              if (!disposed && task === current) onError()
            })
          },
        )
        observer.observe(el.closest('.documentViewport')!)
      })
      .catch(() => {
        if (!disposed) onError()
      })
    return () => {
      disposed = true
      observer?.disconnect()
      task?.cancel()
    }
  }, [pdf, page, zoom, fitPage, onError])
  return <canvas ref={canvas} aria-label={'PDF page ' + page} />
}
function Photo({
  src,
  alt,
  zoom,
  rotation,
  onError,
}: {
  src: string
  alt: string
  zoom: number
  rotation: number
  onError: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [natural, setNatural] = useState({ width: 0, height: 0 })
  const [available, setAvailable] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const viewport = box.current!.parentElement!
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect))
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [])
  const sideways = rotation % 180 !== 0
  const w = sideways ? natural.height : natural.width,
    h = sideways ? natural.width : natural.height
  const factor = w && h ? (Math.min(1, available.width / w, available.height / h) * zoom) / 100 : 0
  return (
    <div className="previewPhoto" ref={box} style={{ width: w * factor, height: h * factor }}>
      <img
        src={src}
        alt={alt}
        draggable={false}
        onError={onError}
        onLoad={({ currentTarget: img }) =>
          setNatural({ width: img.naturalWidth, height: img.naturalHeight })
        }
        style={{
          width: natural.width * factor,
          transform: `translate(-50%,-50%) rotate(${rotation}deg)`,
        }}
      />
    </div>
  )
}
type Props = {
  doc: ProjectDocument
  close: () => void
  gallery?: { id: string }[]
  history?: boolean
  canRestore?: boolean
  minutes?: number
}
export default function Preview({
  doc: current,
  close,
  gallery = [],
  history,
  canRestore,
  minutes,
}: Props) {
  const [initialWide] = useState(
    () => current.mime === 'application/pdf' || /\.(docx?|xlsx?|csv|tsv)$/i.test(current.name),
  )
  const fileKey = `${current.id}:${current.version}:${current.accessVersion}:${current.access}`
  const temporary = minutes !== undefined
  const [activeFile, setActiveFile] = useState(fileKey)
  const [older, select] = useState<ProjectDocument>()
  const [reading, setReading] = useState(false)
  const doc = older ?? current
  const url = usePageURL()
  const index = gallery.findIndex((f) => f.id === doc.id)
  const photo = doc.mime.startsWith('image/')
  const { name, fmt, run, mobile } = useOps()
  const phone =
    mobile || matchMedia('(pointer: coarse) and (max-height: 500px) and (max-width: 960px)').matches
  const wide = phone || (url.params.has('wide') ? url.params.get('wide') !== '0' : initialWide),
    panel = url.params.get('info')
  const versions = useQuery({
    queryKey: ['versions', current.id, current.version],
    enabled: !!history && panel === 'history',
    queryFn: async () => documentSchema.array().parse(await api(`files/${current.id}/versions`)),
  })
  const zoom = Math.max(25, Math.min(300, url.number('zoom', 100)))
  const scale = (zoom: number) => url.update({ zoom }, true)
  const [pages, show] = useState<PreviewPage[]>([]),
    [pdf, load] = useState<PDFDocumentProxy>(),
    [failed, fail] = useState(false)
  const path = '/api/files/' + doc.id + (older ? `/versions/${older.version}` : '')
  const viewport = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [viewer, ready] = useState<Awaited<ReturnType<typeof officeCanvas>>>()
  const count = viewer?.count ?? pdf?.numPages ?? pages.length
  const page = Math.min(count || 1, url.number('sheet'))
  const ext = doc.name.split('.').pop()!.toUpperCase()
  const sheet = /^(XLSX?|CSV|TSV)$/.test(ext)
  const slide = /^PPTX?$/.test(ext)
  const word = /^DOCX?$/.test(ext)
  const fit = url.params.get('fit') ?? (slide ? 'page' : word ? 'natural' : 'width')
  const fitPage = fit === 'page'
  const [attempt, retry] = useState(0)
  const [visiblePage, setVisiblePage] = useState(1)
  const [rotation, rotate] = useState(0)
  const [imageSrc, setImageSrc] = useState('')
  const loading = !failed && !viewer && !pdf && !pages.length && !imageSrc
  const renderError = useCallback(() => fail(true), [])
  function clearContent() {
    setVisiblePage(1)
    setReading(false)
    rotate(0)
    setImageSrc('')
    ready(undefined)
    show([])
    load(undefined)
    fail(false)
    retry((n) => n + 1)
  }
  // Reset only the renderer before painting a new file; keep the dialog and its focus mounted.
  if (activeFile !== fileKey) {
    setActiveFile(fileKey)
    select(undefined)
    clearContent()
  }
  function reset() {
    clearContent()
    url.update({ sheet: '', zoom: '', fit: '' }, true)
  }
  function go(n: number) {
    url.update({ sheet: n }, true)
  }
  function switchLayout() {
    reset()
    setReading(!reading && !pages.length)
  }
  const office = /^(DOCX?|PPTX?|XLSX?)$/.test(ext) && doc.mime.startsWith('application/')
  useEffect(() => {
    if (!viewer || !viewport.current || failed) return
    let disposed = false
    const resize = new ResizeObserver(() => {
      void viewer.zoom(zoom / 100, fit).catch(() => {
        if (!disposed) fail(true)
      })
    })
    resize.observe(viewport.current)
    return () => {
      disposed = true
      resize.disconnect()
    }
  }, [viewer, zoom, fit, failed])
  useEffect(() => {
    if (!viewer || failed) return
    let disposed = false
    void viewer.navigate(page - 1).catch(() => {
      if (!disposed) fail(true)
    })
    return () => {
      disposed = true
    }
  }, [viewer, page, failed])
  useEffect(() => {
    if (!pdf) viewport.current?.scrollTo(0, 0)
  }, [page, path, attempt, pdf])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey ||
        (e.target instanceof Element &&
          e.target.closest('input,button,select,textarea,[contenteditable],.officeSheet,.ant-popover'))
      )
        return
      if (pdf || word) return
      if (e.key === 'ArrowLeft' && page > 1) go(page - 1)
      if (e.key === 'ArrowRight' && page < count) go(page + 1)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  useEffect(() => {
    const controller = new AbortController()
    const urls: string[] = []
    function local(blob: Blob) {
      const url = URL.createObjectURL(blob)
      urls.push(url)
      return url
    }
    let destroy: (() => void) | undefined
    async function render() {
      if (doc.mime === 'application/zip') {
        const bytes = await transfer(path, doc.size, controller.signal)
        if (controller.signal.aborted) return
        const files = archiveListing(bytes)
        show([
          {
            content: (
              <article className="zipList">
                <h2>Archive contents</h2>
                <p>{files.length.toLocaleString()} entries</p>
                {files.map(({ name, size }, i) => (
                  <div key={i}>
                    <span>{name}</span>
                    <small>{name.endsWith('/') ? 'Folder' : size.toLocaleString() + ' bytes'}</small>
                  </div>
                ))}
              </article>
            ),
          },
        ])
        return
      }
      if (doc.mime === 'application/pdf') {
        const [lib, worker, bytes] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
          transfer(path, doc.size, controller.signal),
        ])
        if (controller.signal.aborted) return
        lib.GlobalWorkerOptions.workerSrc = worker.default
        const task = lib.getDocument({
          data: bytes,
          useWorkerFetch: false,
          useWasm: false,
          enableXfa: false,
          maxImageSize: 16000000,
          stopAtErrors: true,
        })
        destroy = () => {
          void task.destroy()
        }
        task.onPassword = () => {
          fail(true)
          void task.destroy()
        }
        const loaded = await task.promise
        if (!controller.signal.aborted) load(loaded)
        return
      }
      if (office) {
        const bytes = await transfer(path, doc.size, controller.signal)
        if (controller.signal.aborted) return
        if (ext === 'DOCX' && reading) {
          show(officePages(bytes, doc.name, local))
          return
        }
        try {
          const rendered = await officeCanvas(
            host.current!,
            doc.name,
            bytes,
            controller.signal,
            setVisiblePage,
          )
          if (!controller.signal.aborted) ready(rendered)
        } catch (e) {
          if (controller.signal.aborted) return
          if (!/\.(docx|xlsx|pptx)$/i.test(doc.name)) throw e
          show(officePages(bytes, doc.name, local))
        }
        return
      }
      let blob: Blob
      if (temporary) {
        blob = new Blob([await transfer(path, doc.size, controller.signal)], { type: doc.mime })
      } else {
        const response = await fetch(path + '?preview=1', { signal: controller.signal })
        if (!response.ok || response.headers.get('Content-Type') !== doc.mime)
          throw new Error('Unavailable')
        blob = await response.blob()
      }
      if (controller.signal.aborted) return
      let content: ReactNode
      if (doc.mime.startsWith('image/')) {
        setImageSrc(local(blob))
        return
      } else if (doc.mime === 'text/csv' || ext === 'TSV') {
        const { default: Papa } = await import('papaparse')
        const result = Papa.parse<string[]>(await blob.text(), {
          delimiter: ext === 'TSV' ? '\t' : '',
          skipEmptyLines: true,
          preview: 10001,
        })
        if (result.errors.some((e) => e.type === 'Quotes') || result.meta.truncated)
          throw new Error('Unsupported CSV')
        content = cells(result.data)
      } else if (doc.mime === 'text/plain') {
        const text = await blob.text()
        if (ext === 'MD' && text.length <= 250000) {
          const { default: Markdown } = await import('react-markdown')
          content = (
            <article className="markdownPreview">
              <Markdown
                skipHtml
                disallowedElements={['img']}
                components={{
                  a: ({ href, children }) =>
                    href && webLink(href) ? (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {children}
                      </a>
                    ) : (
                      <>{children}</>
                    ),
                }}
              >
                {text}
              </Markdown>
            </article>
          )
        } else if (ext === 'TXT') {
          content = <pre>{text}</pre>
        } else {
          const { sourcePreview } = await import('./SourcePreview')
          content = await sourcePreview(doc.name, text)
          if (!controller.signal.aborted) show([{ content, source: true }])
          return
        }
      } else throw new Error('Unsupported format')
      if (!controller.signal.aborted) show([{ content }])
    }
    Promise.resolve()
      .then(() => {
        if (!controller.signal.aborted) return render()
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    return () => {
      controller.abort()
      destroy?.()
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [doc.mime, doc.name, doc.size, path, office, attempt, ext, reading, temporary])
  const stepper = index >= 0 && gallery.length > 1
  function showFile(index: number) {
    url.update({ file: gallery[index].id, sheet: '', zoom: '', fit: '' }, true)
  }
  const closeButton = <Button type="text" aria-label="Close" icon={<X />} onClick={close} />
  return (
    <Modal
      open
      centered
      closable={false}
      className={
        'filePreview' +
        (wide ? ' fullPreview' : '') +
        (phone ? ' phonePreview' : '') +
        (photo ? ' photoPreview' : '')
      }
      width={wide ? '100vw' : 'min(94vw, 1440px)'}
      onCancel={close}
      title={
        <div className="row previewTitle">
          {phone && closeButton}
          <span
            className="previewType"
            data-type={photo ? 'image' : sheet ? 'sheet' : slide ? 'slide' : ext}
          >
            {ext}
          </span>
          <div className="grow">
            <FileLabel file={doc} thumbnail={false} />
            <small>
              {stepper && `${index + 1} / ${gallery.length} · `}
              {doc.category} ·{' '}
              {doc.size >= 1048576
                ? `${(doc.size / 1048576).toFixed(1)} MB`
                : `${Math.ceil(doc.size / 1024).toLocaleString()} KB`}
              {history && ` · Version ${doc.version}`}
            </small>
            {phone && temporary && <span className="accessTimer">Preview only · {minutes}m left</span>}
          </div>
          {history && (
            <Tooltip title="Version history">
              <Button
                type="text"
                icon={<History />}
                aria-label="Version history"
                aria-pressed={panel === 'history'}
                onClick={() => url.update({ info: panel === 'history' ? '' : 'history' }, true)}
              />
            </Tooltip>
          )}
          <Tooltip title="File information">
            <Button
              type="text"
              aria-label="File information"
              aria-pressed={panel === 'details'}
              icon={<Info />}
              onClick={() => url.update({ info: panel === 'details' ? '' : 'details' }, true)}
            />
          </Tooltip>
          {temporary ? (
            !phone && <span className="accessTimer">Preview only · {minutes}m left</span>
          ) : (
            <Button
              className="previewDownload"
              type={phone || photo ? 'text' : 'primary'}
              aria-label="Download"
              href={path}
              download={doc.name}
              icon={<Download />}
            >
              {!phone && 'Download'}
            </Button>
          )}
          {!phone && (
            <Button
              type="text"
              aria-label={wide ? 'Exit fullscreen' : 'Fullscreen'}
              icon={wide ? <Minimize /> : <Maximize />}
              onClick={() => url.update({ wide: wide ? 0 : 1 }, true)}
            />
          )}
          {!phone && closeButton}
        </div>
      }
      footer={
        <>
          {stepper && (
            <Button
              type="text"
              aria-label="Previous file"
              disabled={index === 0}
              icon={<ChevronLeft />}
              onClick={() => showFile(index - 1)}
            />
          )}
          {failed || loading ? (
            <div className="previewTools" aria-hidden="true" />
          ) : (
            <div className="previewTools">
              {ext === 'DOCX' && (
                <Button type="text" onClick={switchLayout}>
                  {pages.length ? 'Print layout' : 'Reading view'}
                </Button>
              )}
              {sheet && viewer && (
                <Select
                  className="previewSheet"
                  aria-label="Worksheet"
                  value={page}
                  onChange={go}
                  options={Array.from({ length: count }, (_, i) => ({
                    value: i + 1,
                    label: viewer.label(i),
                  }))}
                />
              )}
              {(pdf || (word && viewer)) && (
                <span className="muted">
                  Page {visiblePage} of {count}
                </span>
              )}
              {count > 1 && !pdf && !word && !(sheet && viewer) && (
                <div className="row pageStepper">
                  <span>{slide ? 'Slide' : sheet ? 'Sheet' : 'Page'}</span>
                  <Pagination
                    simple
                    current={page}
                    total={count}
                    pageSize={1}
                    onChange={go}
                    showSizeChanger={false}
                  />
                </div>
              )}
              <div className="row">
                <Button
                  type="text"
                  aria-label="Zoom out"
                  disabled={zoom <= 25}
                  icon={<Minus />}
                  onClick={() => scale(zoom - 25)}
                />
                <Button
                  type="text"
                  aria-label="Reset zoom"
                  onClick={() => (word ? url.update({ fit: '', zoom: '' }, true) : scale(100))}
                >
                  {zoom}%
                </Button>
                <Button
                  type="text"
                  aria-label="Zoom in"
                  disabled={zoom >= 300}
                  icon={<Plus />}
                  onClick={() => scale(zoom + 25)}
                />
              </div>
              {photo && (
                <Tooltip title="Rotate clockwise">
                  <Button
                    type="text"
                    aria-label="Rotate clockwise"
                    icon={<RotateCw />}
                    onClick={() => rotate((r) => (r + 90) % 360)}
                  />
                </Tooltip>
              )}
              {(pdf || (viewer && !sheet)) && (
                <div className="row fitTools">
                  <Tooltip title="Fit width">
                    <Button
                      type="text"
                      aria-label="Fit width"
                      icon={<ArrowLeftRight />}
                      aria-pressed={fit === 'width' && zoom === 100}
                      onClick={() => url.update({ fit: 'width', zoom: '' }, true)}
                    >
                      Fit width
                    </Button>
                  </Tooltip>
                  <Tooltip title="Fit page">
                    <Button
                      type="text"
                      aria-label="Fit page"
                      icon={<Scan />}
                      aria-pressed={fitPage && zoom === 100}
                      onClick={() => url.update({ fit: 'page', zoom: '' }, true)}
                    />
                  </Tooltip>
                </div>
              )}
            </div>
          )}
          {stepper && (
            <Button
              type="text"
              aria-label="Next file"
              disabled={index === gallery.length - 1}
              icon={<ChevronRight />}
              onClick={() => showFile(index + 1)}
            />
          )}
        </>
      }
    >
      {older && (
        <div className="previewNote revisionBar">
          <History /> Viewing version {older.version}
          <Button
            type="link"
            size="small"
            onClick={() => {
              select(undefined)
              reset()
            }}
          >
            Back to current
          </Button>
          {canRestore && (
            <Popconfirm
              title={`Restore version ${older.version}?`}
              description="The current file and details will stay in history."
              okText="Restore"
              onConfirm={async () => {
                await run(
                  () =>
                    api(`files/${current.id}/versions/${older.version}/restore`, 'PUT', {
                      version: current.version,
                    }),
                  'Version restored',
                )
                close()
              }}
            >
              <Button size="small" icon={<RotateCcw />}>
                Restore
              </Button>
            </Popconfirm>
          )}
        </div>
      )}
      {viewer?.partial && (
        <small className="previewNote" role="status">
          Some Word elements could not be displayed. Download the original for the complete layout.
        </small>
      )}
      {pages[page - 1]?.label && (
        <small className="previewNote">
          {pages[page - 1].label} · Simplified preview. Download for original formatting.
        </small>
      )}
      <div className="previewSplit">
        {(panel === 'details' || (history && panel === 'history')) && (
          <aside className="previewInfo">
            <div className="panelHeading">
              <strong>{panel === 'details' ? 'File information' : 'Version history'}</strong>
              <Button
                type="text"
                size="small"
                aria-label="Close panel"
                icon={<X />}
                onClick={() => url.update({ info: '' }, true)}
              />
            </div>
            {panel === 'details' ? (
              <dl>
                {Object.entries({
                  'Original file': doc.name,
                  Category: doc.category,
                  Size: doc.size.toLocaleString() + ' bytes',
                  'Uploaded by': name(doc.actor),
                  'Upload date': fmt(doc.createdAt),
                  ...(doc.updatedBy ? { 'Updated by': name(doc.updatedBy) } : {}),
                  'Last updated': fmt(doc.updatedAt),
                  ...(doc.modifiedAt != null
                    ? { 'File modified': fmt(new Date(doc.modifiedAt).toISOString(), 'full') }
                    : {}),
                  Description: doc.description ? <Notes text={doc.description} /> : '—',
                }).map(([label, children]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{children}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <>
                {[current, ...(versions.data ?? [])].map((v) => (
                  <button
                    key={v.version}
                    className="revisionChoice"
                    aria-pressed={doc.version === v.version}
                    onClick={() => {
                      if (v.version !== doc.version) {
                        select(v === current ? undefined : v)
                        reset()
                      }
                      if (phone || window.matchMedia('(max-width: 760px)').matches)
                        url.update({ info: '', sheet: '', zoom: '', fit: '' }, true)
                    }}
                  >
                    <strong>
                      Version {v.version}
                      {v === current ? ' · Current' : ''}
                    </strong>
                    <FileLabel file={v} thumbnail={false} />
                    <small>
                      {name(v.updatedBy ?? v.actor)} · {fmt(v.updatedAt)}
                    </small>
                  </button>
                ))}
                {versions.isPending ? (
                  <Spin />
                ) : versions.isError ? (
                  <Button onClick={() => versions.refetch()}>Retry history</Button>
                ) : (
                  !versions.data?.length && <p className="muted">No earlier versions saved.</p>
                )}
              </>
            )}
          </aside>
        )}
        <div
          className={'scroll documentViewport' + (photo ? ' photoViewport' : '')}
          ref={viewport}
          tabIndex={0}
          aria-label="Document preview"
        >
          {office && !reading && !failed && !pages.length && (
            <div
              className={word ? 'officeWord' : sheet ? 'officeSheet' : 'officePaper'}
              ref={host}
              aria-busy={!viewer}
            />
          )}
          {failed ? (
            <div className="previewMessage">
              <FileWarning />
              <strong>Preview unavailable</strong>
              {!temporary && 'Download the file to open it in its original application.'}
              <Button onClick={reset}>Try again</Button>
              {ext === 'DOCX' && !reading && <Button onClick={switchLayout}>Reading view</Button>}
            </div>
          ) : viewer ? null : pdf ? (
            <PdfScroll
              pdf={pdf}
              initialPage={page}
              onPage={setVisiblePage}
              zoom={zoom / 100}
              fitPage={fitPage}
              onError={renderError}
            />
          ) : imageSrc ? (
            <Photo src={imageSrc} alt={doc.name} rotation={rotation} zoom={zoom} onError={renderError} />
          ) : pages.length ? (
            <div
              className="documentPage"
              style={
                pages[page - 1].source ? { fontSize: `${(14 * zoom) / 100}px` } : { zoom: zoom / 100 }
              }
            >
              {pages[page - 1].content}
            </div>
          ) : (
            <div className="previewMessage" role="status">
              <Spin />
              Opening file…
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
