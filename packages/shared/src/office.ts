import { unzipSync, zipSync } from 'fflate'

export function wordPreviewBuffer(
  bytes: Uint8Array<ArrayBuffer>,
  adjust: (source: string) => string | undefined,
) {
  const main = 'word/document.xml'
  let total = 0,
    count = 0
  const part = unzipSync(bytes, {
    filter: (entry) => {
      total += Math.max(entry.size, entry.originalSize)
      if (++count > 3000 || total > 64 * 1048576 || entry.originalSize > 32 * 1048576)
        throw new Error('Oversized document')
      return entry.name === main && entry.originalSize <= 8000000
    },
  })[main]
  if (!part) return bytes.buffer.slice(0)
  const adjusted = adjust(new TextDecoder().decode(part))
  if (!adjusted) return bytes.buffer.slice(0)
  const parts = unzipSync(bytes)
  parts[main] = new TextEncoder().encode(adjusted)
  return zipSync(parts, { level: 0 }).slice().buffer
}

export function archiveListing(bytes: Uint8Array) {
  const entries: { name: string; size: number }[] = []
  // Inspect directory entries only. Never extract or execute archive contents.
  unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      if (
        entries.length >= 3000 ||
        name.length > 1024 ||
        !name ||
        /(^\/|\\|(^|\/)\.\.(\/|$)|\0)/.test(name)
      )
        throw new Error('Unsupported ZIP entry')
      entries.push({ name, size: originalSize })
      return false
    },
  })
  if (!entries.length) throw new Error('Empty archive')
  return entries
}

export const officeFormats = {
  docx: ['word/document.xml', 'wordprocessingml.document', 'document'],
  xlsx: ['xl/workbook.xml', 'spreadsheetml.sheet', 'workbook'],
  pptx: ['ppt/presentation.xml', 'presentationml.presentation', 'presentation'],
} as const
export type OfficeFormat = keyof typeof officeFormats
export function officePackage(bytes: Uint8Array, format: OfficeFormat, preview = false) {
  const [main, kind, root] = officeFormats[format]
  const mime = `application/vnd.openxmlformats-officedocument.${kind}`
  const manifest = '[Content_Types].xml'
  const names = new Set<string>()
  let total = 0
  const parts = unzipSync(bytes, {
    filter: ({ name, size, originalSize, compression }) => {
      total += Math.max(size, originalSize)
      if (
        names.size >= 3000 ||
        names.has(name) ||
        ((name === manifest || name === main) && originalSize > 8 * 1024 * 1024) ||
        total > 64 * 1024 * 1024 ||
        (!compression && size !== originalSize) ||
        /(^\/|\\|(^|\/)\.\.(\/|$)|vbaProject\.bin$|\/activeX\/|\/embeddings\/)/i.test(name)
      )
        throw new Error('Unsupported Office package')
      names.add(name)
      return (
        name === main || name === manifest || (preview && /\.(xml|rels|png|jpe?g|gif|webp)$/i.test(name))
      )
    },
  })
  const decode = new TextDecoder('utf-8', { fatal: true })
  const types = decode.decode(parts[manifest])
  const content = decode.decode(parts[main])
  if (
    !types.includes('/' + main) ||
    !types.includes(mime + '.main+xml') ||
    /macroEnabled|<!DOCTYPE/i.test(types) ||
    /<!DOCTYPE/i.test(content) ||
    !new RegExp(`<([\\w.-]+:)?${root}(?:\\s|>)`).test(content)
  )
    throw new Error('Invalid Office package')
  return { mime, parts }
}
