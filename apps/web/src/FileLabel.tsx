import type { ProjectDocument } from '@ops/shared'

export function FileLabel({
  file,
  thumbnail = true,
}: {
  file: Pick<ProjectDocument, 'name'> & Partial<Pick<ProjectDocument, 'id' | 'mime' | 'title'>>
  thumbnail?: boolean
}) {
  const title = file.title || file.name
  const dot = title.lastIndexOf('.')
  const ext = dot > 0 && title.length - dot <= 8 ? title.slice(dot) : ''
  return (
    <span className="fileLabel" title={title}>
      {thumbnail && file.id && file.mime?.startsWith('image/') && (
        <img loading="lazy" alt="" src={`/api/files/${file.id}?thumbnail=1`} />
      )}
      <span>{ext ? title.slice(0, dot) : title}</span>
      {ext}
    </span>
  )
}
