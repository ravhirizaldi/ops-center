import { countText } from './Count'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  App,
  Button,
  Checkbox,
  Form,
  Input,
  Modal,
  Pagination,
  type UploadFile,
  type MenuProps,
} from 'antd'
import { Dropdown, Select } from './Pickers'
import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  MoreOutlined,
  HistoryOutlined,
  EyeOutlined,
  InfoCircleOutlined,
  SearchOutlined,
  SwapOutlined,
  UploadOutlined,
  LockOutlined,
} from '@ant-design/icons'
import {
  FileText,
  FileSpreadsheet,
  FileArchive,
  Presentation,
  FileCode2,
  FileImage,
  ListFilter,
  ListChecks,
  SquareDashed,
  X,
} from 'lucide-react'
import { DropPrompt, EmptyDocuments, FileDrop } from './FileDrop'
import { AccessFields, ManageAccess, RequestAccess } from './DocumentAccess'
import { z } from 'zod'
import {
  acceptedDocuments,
  categoryAccess,
  documentSchema,
  type ProjectDocument,
  type Row,
  type Sharing,
} from '@ops/shared'
import { api, options, refresh, useDelay, useGuard, useOps } from './store'
import './documents.css'
import { discardChanges, Loading, Retry, useFeedback } from './Feedback'
import { usePageURL } from './navigation'
import { TextBox, plain } from './Notes'
import { FileLabel } from './FileLabel'

const Preview = lazy(() => import('./Preview'))
const listing = z.object({
  serverTime: z.number(),
  items: documentSchema.array(),
  total: z.number(),
  categories: z.string().array(),
})
type Dialog =
  { action: 'upload'; files: UploadFile[] } | { action: 'edit' | 'replace'; doc: ProjectDocument }

function send(path: string, method: string, data: FormData, progress: (value: number) => void) {
  return new Promise<boolean>((resolve, reject) => {
    const req = new XMLHttpRequest()
    req.open(method, '/api/' + path)
    req.setRequestHeader('X-Ops', '1')
    req.responseType = 'json'
    req.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((100 * e.loaded) / e.total))
    }
    req.onerror = () => reject(new Error('Connection lost. Check the document list before retrying.'))
    req.onload = () =>
      req.status >= 200 && req.status < 300
        ? resolve(method === 'POST' && req.status === 200)
        : reject(new Error(req.response?.error ?? 'Upload failed'))
    req.send(data)
  })
}
function DocumentForm({
  project,
  dialog,
  close,
}: {
  project: string
  dialog: Dialog
  close: () => void
}) {
  const { settings, admin } = useOps(),
    { modal } = App.useApp(),
    message = useFeedback()
  const [form] = Form.useForm(),
    [busy, setBusy] = useState(false),
    [dirty, mark] = useState(false)
  const [files, setFiles] = useState<UploadFile[]>(dialog.action === 'upload' ? dialog.files : [])
  const editing = dialog.action === 'edit',
    replace = dialog.action === 'replace'
  const doc = dialog.action !== 'upload' ? dialog.doc : undefined
  const categories = settings.documentCategories
  const category = categories.includes('Other') ? 'Other' : categories[0]
  const chosen = Form.useWatch('category', form) ?? category
  useGuard(dirty || !!files.length)
  function update(file: UploadFile, v: Partial<UploadFile>) {
    setFiles((prev) => prev.map((row) => (row.uid === file.uid ? { ...row, ...v } : row)))
  }
  async function submit(
    values: { title?: string; category: string; description?: string } & Partial<Sharing>,
  ) {
    setBusy(true)
    let revisions = 0
    try {
      if (editing && doc) await api('files/' + doc.id, 'PUT', { ...values, version: doc.version })
      else {
        const waiting = files.filter((f) => f.status !== 'done')
        if (!waiting.length) throw new Error('Select a file to upload')
        for (const f of waiting) {
          if (!f.originFileObj) throw new Error('Select the file again')
          const data = new FormData()
          data.append('file', f.originFileObj)
          data.append('modifiedAt', String(f.originFileObj.lastModified))
          if (replace && doc) data.append('version', String(doc.version))
          else {
            if (admin)
              data.append(
                'sharing',
                JSON.stringify({
                  visibility: values.visibility,
                  viewers: values.viewers,
                  contributors: values.contributors,
                }),
              )
            data.append('title', (files.length === 1 && values.title?.trim()) || f.name)
            data.append('category', values.category)
            data.append('description', values.description ?? '')
          }
          update(f, { status: 'uploading', percent: 0 })
          try {
            const revised = await send(
              replace ? `files/${doc!.id}/content` : `projects/${project}/files`,
              replace ? 'PUT' : 'POST',
              data,
              (percent) => update(f, { percent }),
            )
            if (revised) revisions++
            update(f, { status: 'done', percent: 100 })
          } catch (e) {
            update(f, { status: 'error' })
            throw new Error(`${f.name}: ${(e as Error).message}`, { cause: e })
          }
        }
      }
      message.success(
        editing
          ? 'Document updated'
          : replace
            ? 'Document replaced'
            : revisions
              ? `Upload complete · ${revisions} new revision${revisions === 1 ? '' : 's'}`
              : 'Upload complete',
      )
      close()
    } catch (e) {
      message.error((e as Error).message, 'Document not saved')
    } finally {
      setBusy(false)
      void refresh()
    }
  }
  return (
    <Modal
      open
      centered
      width={600}
      className="documentForm"
      title={editing ? 'Edit document' : replace ? 'Replace document' : 'Upload documents'}
      okText={editing ? 'Save' : replace ? 'Replace' : 'Upload'}
      okButtonProps={{ disabled: !editing && !files.length }}
      onOk={() => form.submit()}
      confirmLoading={busy}
      cancelButtonProps={{ disabled: busy }}
      onCancel={async () => {
        if (!busy && (!(dirty || files.length) || (await modal.confirm(discardChanges)))) close()
      }}
    >
      <Form
        layout="vertical"
        form={form}
        disabled={busy}
        initialValues={doc ?? { category, visibility: categoryAccess(settings, category) }}
        onValuesChange={(changes) => {
          mark(true)
          if (changes.category && !doc)
            form.setFieldValue('visibility', categoryAccess(settings, changes.category))
        }}
        onFinish={submit}
        onFinishFailed={({ errorFields }) =>
          message.error(errorFields[0].errors[0], 'Check document details')
        }
      >
        {replace && (
          <p>
            Upload a new version of {doc?.name}. The current file will remain available in version
            history.
          </p>
        )}
        {!editing && !replace && (
          <small>
            Newer files with the same filename become revisions and keep their existing title, category
            and description.
          </small>
        )}
        {!editing && (
          <FileDrop
            label={replace ? 'Choose replacement' : 'Add documents'}
            single={replace}
            busy={busy}
            files={files}
            onFiles={setFiles}
          />
        )}
        {!replace && (
          <>
            {files.length > 1 && (
              <small>
                Filenames become titles. Category and description apply to all {files.length} files.
              </small>
            )}
            <div className="documentFields">
              {(editing || files.length === 1) && (
                <Form.Item
                  name="title"
                  label="Document title"
                  preserve={false}
                  rules={[{ required: editing, whitespace: true }]}
                >
                  <Input maxLength={255} placeholder={files[0]?.name} />
                </Form.Item>
              )}
              <Form.Item name="category" label="Category" rules={[{ required: true }]}>
                <Select options={options(categories)} />
              </Form.Item>
            </div>
            {!doc &&
              (admin ? (
                <AccessFields />
              ) : (
                <p>
                  New file access: <strong>{categoryAccess(settings, chosen)}</strong>
                </p>
              ))}
            <Form.Item name="description" label="Description">
              <TextBox label="Description" />
            </Form.Item>
          </>
        )}
      </Form>
    </Modal>
  )
}
export default function Documents({ project }: { project: Row }) {
  const { can, settings, me, admin, name, run, fmt, mobile } = useOps()
  const { modal } = App.useApp()
  const { field, page, go, file, preview, update, params } = usePageURL()
  const access = params.get('access') || undefined
  const target = params.get('target') || (!admin ? access : undefined)
  const [request, setRequest] = useState<ProjectDocument>()
  const [checked, check] = useState<string[]>([])
  const [bulk, setBulk] = useState<ProjectDocument[]>()
  const [clock, tick] = useState(Date.now)
  const [text, search] = field('q'),
    [category, filter] = field('category'),
    [dialog, show] = useState<Dialog>()
  const q = useDelay(text.trim())
  const writable = !project.archived && can('projects', project),
    upload = writable && settings.enableUploads
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['documents', me.id, project.id, q, category, page, target],
    staleTime: 0,
    refetchInterval: file ? 15000 : 60000,
    queryFn: async () => {
      const params = new URLSearchParams({ q, category, page: String(page), limit: '25' })
      if (target) params.set('target', target)
      const result = listing.parse(await api(`projects/${project.id}/files?${params}`))
      return { ...result, offset: result.serverTime - Date.now() }
    },
  })
  const categories = [...new Set([...settings.documentCategories, ...(data?.categories ?? [])])]
  const now = Math.max(clock + (data?.offset ?? 0), data?.serverTime ?? 0)
  const timed = !!data?.items.some((d) => d.expires) || !!access
  useEffect(() => {
    if (!timed) return
    const timer = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [timed])
  const available = (doc: ProjectDocument) =>
    doc.access !== 'locked' &&
    doc.access !== 'pending' &&
    (doc.access !== 'temporary' || (doc.expires ?? 0) > now)
  const gallery = data?.items.filter(available)
  const selected = gallery?.find((d) => d.id === file)
  const selection = data?.items.filter((d) => checked.includes(d.id)) ?? []
  useEffect(() => {
    if (file && data && !selected) preview()
  }, [file, data, selected, preview])
  const remaining = (doc: ProjectDocument) => Math.max(0, Math.ceil(((doc.expires ?? 0) - now) / 60000))
  const picker = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const message = useFeedback()
  function choose(files: FileList | null) {
    if (!upload || !files?.length) return
    const selected = Array.from(files)
    const invalid = selected.find(
      (file) =>
        !file.size ||
        file.size > settings.fileLimitMB * 1048576 ||
        !acceptedDocuments.split(',').some((ext) => file.name.toLowerCase().endsWith(ext)),
    )
    if (invalid) {
      message.error(
        `${invalid.name}: choose a supported, non-empty file up to ${settings.fileLimitMB} MB.`,
      )
      return
    }
    show({
      action: 'upload',
      files: selected.map((file) => {
        const uid = crypto.randomUUID()
        const originFileObj = Object.assign(file, { uid }) as NonNullable<UploadFile['originFileObj']>
        return { uid, name: file.name, size: file.size, originFileObj }
      }),
    })
  }
  const empty = data?.total === 0 && !text && !q && !category && !target && !error
  const uploadButton = upload && !empty && (
    <Button
      type="primary"
      className={mobile ? 'projectCreate' : undefined}
      shape={mobile ? 'circle' : 'default'}
      icon={<UploadOutlined />}
      aria-label="Upload documents"
      onClick={() => picker.current?.click()}
    >
      {!mobile && 'Upload'}
    </Button>
  )
  return (
    <section className="page documentLibrary">
      {mobile && (
        <h2 className="phoneSectionTitle">
          Documents {data && <span className="muted">({countText(data.total)})</span>}
        </h2>
      )}
      <div className="toolbar" hidden={empty}>
        <Input
          prefix={<SearchOutlined />}
          maxLength={100}
          placeholder="Search documents"
          allowClear
          value={text}
          onChange={(e) => {
            search(e.target.value)
          }}
        />
        <Select
          className={mobile ? 'categoryFilter' : undefined}
          aria-label={category ? `Document category: ${category}` : 'Document category'}
          prefix={mobile ? <ListFilter aria-hidden /> : undefined}
          placeholder="All categories"
          allowClear
          options={options(categories)}
          value={category || undefined}
          onChange={(v) => {
            filter(v ?? '')
          }}
        />
        {mobile ? (
          category && (
            <Button
              type="text"
              className="selectedCategory"
              aria-label={`Clear category: ${category}`}
              icon={<X />}
              onClick={() => filter('')}
            >
              {category}
            </Button>
          )
        ) : (
          <span className="muted">
            {countText(data?.total ?? 0)} {data?.total === 1 ? 'document' : 'documents'}
          </span>
        )}
        {target && (
          <Button onClick={() => update({ access: '', target: '', q: '', category: '', page: '' })}>
            All documents
          </Button>
        )}
        {admin && !!selection.length && (
          <Button onClick={() => setBulk(selection)}>
            Manage access ({countText(selection.length)})
          </Button>
        )}
        {admin && !mobile && !!data?.items.length && (
          <Dropdown
            trigger={['click']}
            placement="bottomRight"
            menu={{
              items: [
                {
                  key: 'page',
                  icon: <ListChecks />,
                  label: `Select page (${countText(data.items.length)})`,
                  disabled: selection.length === data.items.length,
                  onClick: () => check(data.items.map((doc) => doc.id)),
                },
                {
                  key: 'clear',
                  icon: <SquareDashed />,
                  label: 'Clear selection',
                  disabled: !selection.length,
                  onClick: () => check([]),
                },
                { type: 'divider' },
                {
                  key: 'access',
                  icon: <LockOutlined />,
                  label: 'Manage selected access',
                  disabled: !selection.length,
                  onClick: () => setBulk(selection),
                },
              ],
            }}
          >
            <Button aria-label="Bulk document actions" icon={<MoreOutlined />} />
          </Dropdown>
        )}
        {upload && (
          <>
            <input
              hidden
              ref={picker}
              type="file"
              multiple
              accept={acceptedDocuments}
              onChange={(e) => {
                choose(e.currentTarget.files)
                e.currentTarget.value = ''
              }}
            />
            {!mobile && uploadButton}
          </>
        )}
      </div>
      {mobile && uploadButton}
      {error ? (
        <Retry error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <div
            key={`${page}:${category}:${q}`}
            className="scroll documentGrid"
            role="region"
            aria-label="Document gallery"
            tabIndex={0}
            aria-busy={isFetching}
            data-dragging={upload && dragging}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes('Files')) return
              e.preventDefault()
              e.dataTransfer.dropEffect = upload ? 'copy' : 'none'
              setDragging(upload)
            }}
            onDragLeave={(e) => {
              if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
                setDragging(false)
            }}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              choose(e.dataTransfer.files)
            }}
          >
            {empty ? (
              <EmptyDocuments
                hint={
                  upload
                    ? 'Add project plans, reports or supporting files.'
                    : 'Project documents will appear here.'
                }
              >
                {upload && (
                  <DropPrompt
                    label="Upload documents"
                    limit={settings.fileLimitMB}
                    onClick={() => picker.current?.click()}
                  />
                )}
              </EmptyDocuments>
            ) : (
              !data.items.length && (
                <div className="surface libraryEmpty">
                  <img src="/orbi-lookout.svg" alt="" />
                  <h2>No matching documents</h2>
                  <Button
                    onClick={() => update({ access: '', target: '', q: '', category: '', page: '' })}
                  >
                    Show all documents
                  </Button>
                </div>
              )
            )}
            {data.items.map((doc) => {
              const locked = !available(doc)
              const pending = doc.access === 'pending' && remaining(doc) > 0
              const temporary = doc.access === 'temporary'
              const contribute = !project.archived && (admin || doc.access === 'contributor')
              const manage = contribute && (admin || doc.visibility !== 'Restricted')
              const ext = doc.name.split('.').pop()!.toUpperCase()
              const photo = doc.mime.startsWith('image/')
              const sheet = /^(XLSX?|CSV|TSV)$/.test(ext)
              const slide = /^PPTX?$/.test(ext)
              const Icon = photo
                ? FileImage
                : sheet
                  ? FileSpreadsheet
                  : slide
                    ? Presentation
                    : ext === 'ZIP'
                      ? FileArchive
                      : doc.mime === 'text/plain' && ext !== 'TXT'
                        ? FileCode2
                        : FileText
              const menu: MenuProps = {
                items:
                  locked || temporary
                    ? [
                        {
                          key: 'limited',
                          label: pending ? 'Request pending' : locked ? 'Request access' : 'Preview',
                          disabled: pending,
                          onClick: () => (locked ? setRequest(doc) : preview(doc.id)),
                        },
                      ]
                    : [
                        admin
                          ? {
                              key: 'access',
                              icon: <LockOutlined />,
                              label: 'Manage access',
                              onClick: () => update({ access: doc.id }),
                            }
                          : null,
                        {
                          key: 'preview',
                          icon: <EyeOutlined aria-hidden />,
                          label: 'Preview',
                          onClick: () => preview(doc.id),
                        },
                        {
                          key: 'download',
                          icon: <DownloadOutlined aria-hidden />,
                          label: (
                            <a href={'/api/files/' + doc.id} download={doc.name}>
                              Download
                            </a>
                          ),
                        },
                        {
                          key: 'info',
                          icon: <InfoCircleOutlined aria-hidden />,
                          label: 'File information',
                          onClick: () => update({ file: doc.id, info: 'details' }),
                        },
                        {
                          key: 'history',
                          icon: <HistoryOutlined aria-hidden />,
                          label: 'Version history',
                          onClick: () => update({ file: doc.id, info: 'history' }),
                        },
                        manage
                          ? {
                              key: 'edit',
                              icon: <EditOutlined aria-hidden />,
                              label: 'Edit metadata',
                              onClick: () => show({ action: 'edit', doc }),
                            }
                          : null,
                        contribute && settings.enableUploads
                          ? {
                              key: 'replace',
                              icon: <SwapOutlined aria-hidden />,
                              label: 'Replace',
                              onClick: () => show({ action: 'replace', doc }),
                            }
                          : null,
                        manage && (admin || doc.actor === me.id)
                          ? {
                              key: 'remove',
                              icon: <DeleteOutlined aria-hidden />,
                              label: 'Remove',
                              danger: true,
                              onClick: () => {
                                modal.confirm({
                                  title: 'Remove this document?',
                                  content: doc.name,
                                  okText: 'Remove',
                                  okButtonProps: { danger: true },
                                  onOk: async () => {
                                    await run(
                                      () => api(`files/${doc.id}?version=${doc.version}`, 'DELETE'),
                                      'Document removed',
                                    )
                                    if (page > 1 && data.items.length === 1) go(page - 1)
                                  },
                                })
                              },
                            }
                          : null,
                      ],
              }
              return (
                <article
                  className={`documentTile${locked ? ' lockedTile' : ''}`}
                  key={doc.id}
                  data-format={sheet ? 'sheet' : slide ? 'slide' : ext}
                >
                  <Dropdown trigger={['contextMenu']} menu={menu}>
                    <button
                      type="button"
                      className="tileOpen"
                      aria-label={
                        locked
                          ? `${pending ? 'Request pending' : 'Request access'}: ${doc.name}`
                          : doc.title
                      }
                      aria-disabled={pending}
                      onClick={() => (locked ? !pending && setRequest(doc) : preview(doc.id))}
                      title={[doc.name, plain(doc.description), name(doc.actor)]
                        .filter(Boolean)
                        .join('\n')}
                    >
                      <span className="tileTitle">
                        <Icon />
                        <FileLabel file={doc} thumbnail={false} />
                      </span>
                      <span className="tileArt">
                        {locked ? (
                          <>
                            <LockOutlined />
                            <span>
                              {pending
                                ? 'Awaiting approval'
                                : doc.decision === 'rejected'
                                  ? 'Request declined'
                                  : doc.decision === 'revoked'
                                    ? 'Access revoked'
                                    : doc.decision
                                      ? 'Expired'
                                      : 'Restricted access'}
                            </span>
                            <strong>
                              {pending ? `Pending · ${remaining(doc)}m` : 'Request access'}
                            </strong>
                          </>
                        ) : temporary ? (
                          <>
                            <Icon />
                            <strong>Preview · {remaining(doc)}m left</strong>
                          </>
                        ) : photo ? (
                          <img
                            loading="lazy"
                            alt=""
                            src={`/api/files/${doc.id}?thumbnail=1&v=${doc.version}`}
                          />
                        ) : (
                          <>
                            <Icon strokeWidth={1.35} />
                            <strong>{ext}</strong>
                          </>
                        )}
                      </span>
                      <span className="tileMeta">
                        <span>
                          {admin && doc.visibility !== 'Workspace' && (
                            <LockOutlined title={doc.visibility} />
                          )}{' '}
                          {doc.category}
                        </span>
                        <span>v{doc.version}</span>
                      </span>
                      <small>
                        {fmt(doc.updatedAt, 'date')} ·{' '}
                        {doc.size >= 1048576
                          ? `${(doc.size / 1048576).toFixed(1)} MB`
                          : `${Math.ceil(doc.size / 1024)} KB`}
                      </small>
                    </button>
                  </Dropdown>
                  {admin && (
                    <Checkbox
                      className="tileCheck"
                      aria-label={`Select ${doc.name}`}
                      checked={checked.includes(doc.id)}
                      onChange={(e) =>
                        check((ids) =>
                          e.target.checked ? [...ids, doc.id] : ids.filter((id) => id !== doc.id),
                        )
                      }
                    />
                  )}
                  <Dropdown trigger={['click']} placement="bottomRight" menu={menu}>
                    <Button
                      className="tileActions"
                      type="text"
                      aria-label={`Actions for ${doc.title}`}
                      icon={<MoreOutlined />}
                    />
                  </Dropdown>
                </article>
              )
            })}
          </div>
          <Pagination
            align="center"
            current={page}
            pageSize={25}
            total={data.total}
            onChange={go}
            showSizeChanger={false}
            hideOnSinglePage
          />
        </>
      )}
      {request && <RequestAccess doc={request} close={() => setRequest(undefined)} />}
      {admin && (access || bulk) && (
        <ManageAccess
          key={access ?? 'bulk'}
          now={now}
          id={access}
          targets={bulk ?? []}
          project={project.id}
          close={() => {
            update({ access: '' }, true)
            setBulk(undefined)
            check([])
          }}
        />
      )}
      {selected && !error ? (
        <Suspense fallback={<Loading floating />}>
          <Preview
            doc={selected}
            gallery={gallery}
            history={selected.access !== 'temporary'}
            minutes={selected.access === 'temporary' ? remaining(selected) : undefined}
            canRestore={writable && (admin || selected.visibility !== 'Restricted')}
            close={() => preview()}
          />
        </Suspense>
      ) : (
        dialog && <DocumentForm project={project.id} dialog={dialog} close={() => show(undefined)} />
      )}
    </section>
  )
}
