import type { MinutesDocument } from '@ops/shared'
import { minutesPdf } from './minutesPdf'
import { plain } from './Notes'

export async function downloadMinutes(
  d: MinutesDocument,
  title: string,
  format: string,
  printWindow: Window | null,
) {
  const id = d.language === 'ID'
  const heading = id ? 'Notulen Rapat' : 'Minutes of Meeting'
  const lines: {
    text: string
    bold: boolean
    table?: string[][]
    image?: { data: string; width: number; height: number }
  }[] = []
  function line(text: string, bold = false) {
    if (text) lines.push({ text, bold })
  }
  line(d.company, true)
  line(heading + ' · ' + title, true)
  line(d.title, true)
  line(d.when)
  line(d.location)
  line([d.client, d.project, d.task].filter(Boolean).join(' · '))
  line(id ? 'Peserta' : 'Participants', true)
  for (const party of d.parties) {
    line([party.company, party.role].filter(Boolean).join(' · '), true)
    line(party.people)
  }
  line(id ? 'Pembahasan' : 'Discussion', true)
  line(plain(d.discussion))
  for (const section of d.sections) {
    line(section.heading, true)
    line(plain(section.text))
  }
  for (const table of d.tables ?? []) lines.push({ text: '', bold: false, table })
  if (d.actions.length) line(id ? 'Tindak lanjut' : 'Action items', true)
  for (const item of d.actions)
    line([item.description, item.owner, item.due].filter(Boolean).join(' · '))
  if (d.files?.length) line(id ? 'Lampiran' : 'Attachments', true)
  for (const file of d.files ?? []) {
    if (!file.mime.startsWith('image/')) {
      line(file.name)
      continue
    }
    const img = new Image()
    img.src = `/api/files/${file.id}?preview=1`
    await img.decode()
    const scale = Math.min(1, 1200 / img.width, 1400 / img.height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    lines.push({
      text: file.name,
      bold: false,
      image: { data: canvas.toDataURL(), width: canvas.width / 2, height: canvas.height / 2 },
    })
  }
  if (d.signatures) {
    line(id ? 'Persetujuan' : 'Acknowledgement', true)
    for (const party of d.parties) line(`${party.company}\n\n\n________________________`)
  }
  let mark = ''
  if (d.logo) {
    const image = new Image()
    image.src = `/api/files/${d.logo}?preview=1`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 180
    const scale = 180 / Math.max(image.width, image.height)
    const w = image.width * scale,
      h = image.height * scale
    canvas.getContext('2d')!.drawImage(image, (180 - w) / 2, (180 - h) / 2, w, h)
    mark = canvas.toDataURL()
  }
  if (format === 'pdf' || printWindow) {
    const [{ default: pdf }, { default: fonts }] = await Promise.all([
      import('pdfmake/build/pdfmake'),
      import('pdfmake/build/vfs_fonts'),
    ])
    pdf.addVirtualFileSystem(fonts)
    const images = lines.flatMap((line) => (line.image ? [line.image.data] : []))
    const output = pdf.createPdf(minutesPdf(d, title, mark, images))
    if (printWindow) await output.print(printWindow)
    else await output.download(title + '.pdf')
    return
  }
  const {
    Document,
    Paragraph,
    ImageRun,
    TextRun,
    Packer,
    Footer,
    PageNumber,
    Table,
    TableRow,
    TableCell,
    WidthType,
  } = await import('docx')
  const children: InstanceType<typeof Paragraph | typeof Table>[] = []
  if (mark)
    children.push(
      new Paragraph({
        children: [new ImageRun({ type: 'png', data: mark, transformation: { width: 64, height: 64 } })],
      }),
    )
  for (const { text, bold, table, image } of lines) {
    if (table) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: table.map(
            (row, i) =>
              new TableRow({
                tableHeader: i === 0,
                children: row.map((cell) => new TableCell({ children: [new Paragraph(cell)] })),
              }),
          ),
        }),
      )
      continue
    }
    if (image)
      children.push(
        new Paragraph({
          children: [
            new ImageRun({
              type: 'png',
              data: image.data,
              transformation: { width: image.width * 0.96, height: image.height * 0.96 },
            }),
          ],
        }),
      )
    for (const part of text.split('\n'))
      children.push(
        new Paragraph({
          spacing: { before: bold ? 200 : 60 },
          children: [
            new TextRun({ text: part, bold, size: bold ? 26 : 22, color: bold ? '50359B' : '231D39' }),
          ],
        }),
      )
  }
  const footer = new Footer({
    children: [
      new Paragraph({
        children: [
          new TextRun({ children: [title + ' · ', PageNumber.CURRENT, '/', PageNumber.TOTAL_PAGES] }),
        ],
      }),
    ],
  })
  const blob = await Packer.toBlob(
    new Document({ sections: [{ children, footers: { default: footer } }] }),
  )
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = title + '.docx'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
