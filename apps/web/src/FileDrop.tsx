import { useEffect, useState, type ReactNode } from 'react'
import { Button, Progress, Spin, Upload, type UploadFile } from 'antd'
import { Camera, CloudUpload, File as FileIcon, FolderOpen, Images, Paperclip, X } from 'lucide-react'
import { acceptedDocuments } from '@ops/shared'
import { FileLabel } from './FileLabel'
import { useFeedback } from './Feedback'
import { useOps } from './store'
import { PhoneSheet } from './Pickers'
import './documents.css'

type Props = { label: string; busy?: boolean; accept?: string; hint?: string } & (
  | { files: UploadFile[]; onFiles: (files: UploadFile[]) => void; single?: boolean; camera?: boolean }
  | { onFile: (file: File) => void; image?: boolean; limit?: number }
)

export function EmptyDocuments({ hint, children }: { hint: string; children?: ReactNode }) {
  return (
    <div className="surface libraryEmpty">
      <img src="/orbi-archive.svg" alt="" />
      <h2>No documents yet</h2>
      <p>{hint}</p>
      {children}
    </div>
  )
}

export function DropPrompt({
  label,
  single,
  image,
  hint,
  limit,
  busy,
  onClick,
}: {
  label: string
  single?: boolean
  image?: boolean
  hint?: string
  limit: number
  busy?: boolean
  onClick?: () => void
}) {
  const { mobile } = useOps()
  return (
    <button type="button" className="dropPrompt" aria-label={label} disabled={busy} onClick={onClick}>
      {busy ? <Spin /> : <CloudUpload />}
      <span>
        {mobile ? (
          <strong>{label}</strong>
        ) : (
          <>
            Drop {single ? 'a file' : 'files'} here or <strong>click to browse</strong>
          </>
        )}
        <small>
          {hint ??
            `${image ? 'PNG or JPEG' : 'PDF, images, Office, text, data, code or ZIP'} · ${limit} MB ${single ? 'max' : 'each'}`}
        </small>
      </span>
    </button>
  )
}

function Photo({ file }: { file: File }) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    const url = URL.createObjectURL(file)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img src={src} alt="" width={46} height={46} style={{ objectFit: 'cover', borderRadius: 9 }} />
}

export function FileDrop(props: Props) {
  const { settings, mobile } = useOps()
  const message = useFeedback()
  const image = 'image' in props && props.image
  const limit = ('limit' in props && props.limit) || settings.fileLimitMB
  const single = 'onFile' in props || props.single
  const camera = mobile && 'camera' in props && props.camera
  const Drop = camera ? Upload : Upload.Dragger
  return (
    <>
      {camera && (
        <PhoneSheet
          title={props.label}
          trigger={
            <Button disabled={props.busy} icon={<Paperclip />}>
              {props.label}
            </Button>
          }
        >
          {(close) => (
            <div className="phoneOptions evidenceSources">
              {[
                { label: 'Camera', icon: Camera, accept: 'image/*', capture: true },
                { label: 'Photo library', icon: Images, accept: 'image/*' },
                { label: 'Browse files', icon: FolderOpen, accept: acceptedDocuments },
              ].map(({ label, icon: Icon, accept, capture }) => (
                <Upload
                  key={label}
                  accept={accept}
                  capture={capture ? 'environment' : undefined}
                  multiple={!capture}
                  hasControlInside
                  showUploadList={false}
                  disabled={props.busy}
                  fileList={props.files}
                  beforeUpload={(file) => {
                    const photo = accept === 'image/*'
                    if (
                      !file.size ||
                      file.size > limit * 1048576 ||
                      (photo && !/\.(jpe?g|png|webp|gif)$/i.test(file.name))
                    ) {
                      message.error(
                        `Choose a non-empty ${photo ? 'JPEG, PNG, WebP or GIF photo' : 'file'} up to ${limit} MB.`,
                      )
                      return Upload.LIST_IGNORE
                    }
                    return false
                  }}
                  onChange={({ fileList }) => {
                    props.onFiles(fileList)
                    close()
                  }}
                >
                  <Button type="text" icon={<Icon />} disabled={props.busy}>
                    {label}
                  </Button>
                </Upload>
              ))}
              <p>PDF, images, Office, text, data, code or ZIP · {limit} MB each</p>
            </div>
          )}
        </PhoneSheet>
      )}
      <Drop
        hasControlInside
        className="documentDrop"
        disabled={props.busy}
        multiple={!single}
        maxCount={single ? 1 : undefined}
        fileList={'files' in props ? props.files : []}
        accept={image ? 'image/png,image/jpeg' : (props.accept ?? acceptedDocuments)}
        beforeUpload={(file) => {
          if (
            !file.size ||
            file.size > limit * 1048576 ||
            (image && !['image/png', 'image/jpeg'].includes(file.type))
          ) {
            const size = limit < 1 ? `${limit * 1024} KiB` : `${limit} MB`
            message.error(`Choose a non-empty ${image ? 'PNG or JPEG' : 'file'} up to ${size}.`)
            return Upload.LIST_IGNORE
          }
          if ('onFile' in props) {
            props.onFile(file)
            return Upload.LIST_IGNORE
          }
          return false
        }}
        onChange={({ fileList }) => {
          if ('onFiles' in props) props.onFiles(fileList)
        }}
        itemRender={(_, file, __, actions) => (
          <div className="row uploadRow">
            {camera && file.originFileObj && file.type?.startsWith('image/') ? (
              <Photo file={file.originFileObj} />
            ) : (
              <FileIcon />
            )}
            <FileLabel file={file} />
            <small>{Math.ceil((file.size ?? 0) / 1024)} KB</small>
            {file.status === 'uploading' ? (
              <Progress type="circle" size={24} percent={file.percent} />
            ) : (
              <>
                {file.status === 'done' && <small className="done">Uploaded</small>}
                {file.status === 'error' && <small className="late">Failed</small>}
                <Button
                  type="text"
                  disabled={props.busy}
                  size="small"
                  icon={<X />}
                  aria-label={'Remove ' + file.name}
                  onClick={actions.remove}
                />
              </>
            )}
          </div>
        )}
      >
        {!camera && (
          <DropPrompt
            label={props.label}
            busy={props.busy}
            single={single}
            image={image}
            hint={props.hint}
            limit={limit}
          />
        )}
      </Drop>
    </>
  )
}
