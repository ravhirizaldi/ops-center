import type { MinutesDocument } from '@ops/shared'
import type { Content, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces'

export function minutesPdf(
  d: MinutesDocument,
  ref: string,
  logo: string,
  images: string[],
): TDocumentDefinitions {
  const id = d.language === 'ID'
  const label = id ? 'Notulen Rapat' : 'Minutes of Meeting'
  const ink = '#211C36',
    plum = '#513779',
    muted = '#68657A',
    border = '#DAD8E3'
  const rule = (color = border): Content => ({
    canvas: [{ type: 'line', x1: 0, x2: 503, y1: 0, y2: 0, lineWidth: 0.7, lineColor: color }],
  })
  const content: Content[] = [
    {
      text: d.title,
      fontSize: 22,
      bold: true,
      lineHeight: 1.07,
      margin: [0, 0, d.title.length > 46 ? 90 : 0, 14],
    },
  ]
  const when = d.when.replace(
    /^(.+?) · (\d\d:\d\d) – \1 · (\d\d:\d\d) · Asia\/Jakarta$/,
    '$1 · $2–$3 WIB',
  )
  const details = [
    [id ? 'Waktu' : 'Date & time', when],
    [id ? 'Lokasi' : 'Location', d.location],
    [id ? 'Klien' : 'Client', d.client],
    [id ? 'Proyek' : 'Project', d.project],
    [id ? 'Tugas' : 'Task', d.task],
  ].filter(([, v]) => v)
  if (details.length)
    content.push({
      table: {
        widths: [78, '*'],
        body: details.map(([key, value]) => [
          { text: key, color: muted },
          { text: value, bold: true },
        ]),
      },
      layout: {
        fillColor: () => '#F5F4F9',
        hLineWidth: () => 0,
        vLineWidth: () => 0,
        paddingLeft: () => 10,
        paddingRight: () => 10,
        paddingTop: (i) => (i === 0 ? 9 : 2),
        paddingBottom: (i) => (i === details.length - 1 ? 9 : 2),
      },
      fontSize: 9.5,
    })
  let count = 0
  function section(text: string) {
    content.push({
      text: [{ text: String(++count).padStart(2, '0') + '    ', color: '#8167AA', fontSize: 10 }, text],
      headlineLevel: 1,
      bold: true,
      fontSize: 13,
      color: plum,
      margin: [0, 17, 0, 7],
    })
  }
  function notes(value: string) {
    const rich = value.startsWith('!md\n')
    for (const line of (rich ? value.slice(4) : value).split(/\n+/)) {
      if (!line.trim()) continue
      const list = line.match(/^\s*([-*+]|\d+\.)\s+/)
      const body = line.slice(list?.[0].length ?? 0)
      const text = rich
        ? body.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/gi).map((part) => {
            const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/i)
            if (link)
              return { text: link[1], link: link[2], color: plum, decoration: 'underline' as const }
            if (part.startsWith('**') && part.endsWith('**') && part.length > 4)
              return { text: part.slice(2, -2), bold: true }
            if (part.startsWith('*') && part.endsWith('*') && part.length > 2)
              return { text: part.slice(1, -1), italics: true }
            return part
          })
        : body
      content.push(
        list
          ? {
              columns: [
                { width: 17, text: list[1].endsWith('.') ? list[1] : '•', bold: true, color: plum },
                { text },
              ],
              margin: [0, 0, 0, 3],
            }
          : { text, margin: [0, 0, 0, 6] },
      )
    }
  }
  function grid(rows: string[][], widths: (number | string)[]) {
    const body: TableCell[][] = rows.map((row, i) =>
      row.map((text) => ({
        text,
        bold: i === 0,
        color: i === 0 ? '#FFFFFF' : ink,
        fillColor: i === 0 ? plum : i % 2 ? '#F5F4F9' : '#FFFFFF',
      })),
    )
    content.push({
      table: {
        headerRows: 1,
        keepWithHeaderRows: rows.length > 1 ? 1 : 0,
        dontBreakRows: true,
        widths,
        body,
      },
      fontSize: 9.5,
      layout: {
        vLineWidth: () => 0,
        hLineWidth: (i) => (i > 1 ? 0.45 : 0),
        hLineColor: () => border,
        paddingLeft: () => 8,
        paddingRight: () => 8,
        paddingTop: () => 6,
        paddingBottom: () => 6,
      },
      margin: [0, 2, 0, 4],
    })
  }
  const parties = d.parties.filter((p) => p.company || p.people)
  if (parties.length) section(id ? 'Peserta' : 'Participants')
  for (let i = 0; i < parties.length; i += 2) {
    content.push({
      columns: parties.slice(i, i + 2).map((p) => ({
        stack: [
          { text: p.company, bold: true },
          { text: p.role, fontSize: 9, color: muted, margin: [0, 1, 0, 4] as const },
          { text: p.people, lineHeight: 1.25 },
        ],
      })),
      columnGap: 20,
      margin: [0, 0, 0, 4],
      unbreakable: true,
    })
  }
  const sections = d.sections.filter((s) => s.text.trim())
  for (const s of sections.filter((s) => /^agenda$/i.test(s.heading.trim()))) {
    section(s.heading)
    notes(s.text)
  }
  if (d.discussion.trim()) {
    section(id ? 'Pembahasan' : 'Discussion')
    notes(d.discussion)
  }
  for (const s of sections.filter((s) => !/^agenda$/i.test(s.heading.trim()))) {
    if (s.heading) section(s.heading)
    notes(s.text)
  }
  if (d.tables?.length) section(id ? 'Tabel pendukung' : 'Supporting tables')
  for (const table of d.tables ?? [])
    grid(
      table,
      table[0].map(() => '*'),
    )
  const actions = d.actions.filter((a) => a.description || a.owner || a.due)
  if (actions.length) {
    section(id ? 'Tindak lanjut' : 'Action items')
    const date = new Intl.DateTimeFormat(id ? 'id-ID' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    })
    grid(
      [
        id ? ['Pekerjaan', 'Penanggung jawab', 'Tenggat'] : ['Action', 'Owner', 'Due date'],
        ...actions.map((a) => [
          a.description,
          a.owner.replace(/ \(@[^)]+\)$/, ''),
          a.due ? date.format(new Date(a.due)) : '—',
        ]),
      ],
      ['*', 126, 78],
    )
  }
  if (d.files?.length) section(id ? 'Lampiran' : 'Attachments')
  let imageIndex = 0
  for (const file of d.files ?? []) {
    if (file.mime.startsWith('image/'))
      content.push({
        unbreakable: true,
        stack: [
          { image: images[imageIndex++], fit: [500, 450] },
          { text: file.name, color: muted, fontSize: 9, margin: [0, 5, 0, 12] },
        ],
      })
    else content.push({ text: file.name })
  }
  if (d.signatures && parties.length) {
    section(id ? 'Tanda tangan' : 'Signatures')
    for (let i = 0; i < parties.length; i += 2)
      content.push({
        unbreakable: true,
        columnGap: 32,
        columns: parties.slice(i, i + 2).map((p) => ({
          width: 235,
          stack: [
            { text: p.company, bold: true },
            {
              canvas: [
                {
                  type: 'line' as const,
                  x1: 0,
                  x2: 220,
                  y1: 60,
                  y2: 60,
                  lineWidth: 0.6,
                  lineColor: muted,
                },
              ],
            },
            {
              text: id ? 'Nama dan jabatan' : 'Name and position',
              fontSize: 8.5,
              color: muted,
              margin: [0, 5, 0, 12] as const,
            },
          ],
        })),
      })
  }
  return {
    info: { title: d.title, author: d.company, subject: label, creator: 'Orbitail Enterprise' },
    pageSize: 'A4',
    pageMargins: [46, 83, 46, 59],
    defaultStyle: { fontSize: 10, lineHeight: 1.2, color: ink },
    pageBreakBefore: (node, page) => !!node.headlineLevel && !page.getFollowingNodesOnPage().length,
    header: () => ({
      margin: [46, 28, 46, 0],
      stack: [
        {
          columns: [
            ...(logo ? [{ image: logo, width: 30 }] : []),
            { text: d.company, bold: true, fontSize: 12, margin: [0, 6, 0, 0] },
            {
              text: label.toUpperCase(),
              width: 170,
              characterSpacing: 1.25,
              fontSize: 9,
              bold: true,
              alignment: 'right',
              color: plum,
              margin: [0, 8, 0, 0],
            },
          ],
          columnGap: 9,
          margin: [0, 0, 0, 10],
        },
        rule(plum),
      ],
    }),
    footer: (page, total) => ({
      margin: [46, 8, 46, 0],
      stack: [
        rule(),
        {
          columns: [
            { text: ref },
            { text: `${id ? 'Halaman' : 'Page'} ${page} / ${total}`, alignment: 'right' },
          ],
          color: muted,
          fontSize: 8.5,
          margin: [0, 9, 0, 0],
        },
      ],
    }),
    content,
  }
}
