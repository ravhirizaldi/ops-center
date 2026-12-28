import { minutes, type Settings } from '@ops/shared'
import type { Content, TableCell } from 'pdfmake/interfaces'
import { duration, distributions, groups, metrics, monday, reportTrend, type Entry } from './daily'
import { dayjs } from './store'

const navy = '241C43',
  blue = '5941B1',
  pale = 'F2EFFF'
const evidence = (r: Entry) => [
  ...r.links,
  ...r.files.map((f) => `${f.name}: ${location.origin}/api/files/${f.id}`),
]
function details(r: Entry) {
  return {
    'Activity date': r.date,
    Member: r.reporter,
    'Job title': r.position,
    'Reporting superior': r.superior,
    Activity: r.title,
    Status: r.status,
    Start: r.startTime,
    End: r.endTime,
    Duration: r.endTime ? duration(minutes(r)) : '—',
    Project: r.projectName,
    Task: r.taskName,
    Client: r.clientName,
    Category: r.category,
    Source: r.source,
    Ticket: r.ticket,
    'Work mode': r.workMode,
    Location: r.location,
    Request: r.request,
    'Work performed': r.performed,
    'Result / remarks': r.result,
    'Follow-up required': r.required ? 'Yes' : 'No',
    'Follow-up actions': r.followUp,
  }
}
async function logo(id: string) {
  const image = new Image()
  image.src = id ? `/api/files/${id}?preview=1` : '/mark.svg'
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 192
  const scale = 192 / Math.max(image.width, image.height)
  const w = image.width * scale,
    h = image.height * scale
  canvas.getContext('2d')!.drawImage(image, (192 - w) / 2, (192 - h) / 2, w, h)
  return canvas.toDataURL()
}
export async function exportReport(
  format: 'pdf' | 'xlsx',
  rows: Entry[],
  settings: Settings,
  title: string,
  from: string,
  to: string,
  scope: string,
  byMonth: boolean,
) {
  const mark = await logo(settings.logo)
  const period = `${from} – ${to}  ·  ${settings.timezone}`
  const brand = `${settings.company}  /  ${settings.appName}`
  const file = `${byMonth ? 'Monthly' : 'Weekly'}_Activities_${from}_${to}.${format}`
  const members = groups(rows, (r) => r.member).map(([, list]) => [
    list[0].reporter,
    list[0].position,
    list[0].superior,
  ])
  const memberTitles = ['Reporting member', 'Job title', 'Reporting superior']
  const summary = metrics(rows)
  const weekly = groups(rows, (r) => monday(r.date)),
    monthly = groups(rows, (r) => r.date.slice(0, 7))
  const breakdown = Object.entries(distributions(rows)).flatMap(([label, items]) =>
    items.map(({ label: value, count }) => [label, value, count]),
  )
  const notes = rows
    .filter((r) => r.required || r.status === 'Blocked' || r.status === 'Pending')
    .map((r) => [
      r.date,
      r.reporter,
      r.title,
      r.status,
      r.result || r.request,
      r.required ? r.followUp || 'Required' : '—',
    ])
  const noteTitles = ['Date', 'Member', 'Activity', 'Status', 'Issue / remarks', 'Outstanding follow-up']
  const rule =
    'Open = In Progress + Pending + Blocked. Completion = Completed / Total, including cancellations. Times are recorded working intervals.'
  if (format === 'xlsx') {
    const { default: Excel } = await import('exceljs')
    const book = new Excel.Workbook()
    book.creator = settings.company
    const logoId = book.addImage({ base64: mark, extension: 'png' })
    for (const name of ['Daily Activity Report', 'Weekly Summary', 'Monthly Summary']) {
      const daily = name.startsWith('Daily')
      const sheet = book.addWorksheet(name, {
        views: [{ state: 'frozen', ySplit: daily ? 5 : 4, xSplit: daily ? 2 : 0, showGridLines: false }],
        pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
      })
      function line(values: (number | string)[], header = false) {
        const row = sheet.addRow(values)
        row.height = header
          ? 26
          : Math.min(
              400,
              Math.max(
                26,
                ...values.map(
                  (v, i) =>
                    String(v)
                      .split('\n')
                      .reduce(
                        (n, s) =>
                          n + Math.ceil((s.length + 1) / ((sheet.getColumn(i + 1).width ?? 24) * 0.9)),
                        0,
                      ) * 16,
                ),
              ),
            )
        row.eachCell((cell) => {
          cell.font = {
            name: 'Calibri',
            size: 11,
            bold: header,
            color: { argb: 'FF' + (header ? 'FFFFFF' : navy) },
          }
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF' + (header ? blue : row.number % 2 ? pale : 'FFFFFF') },
          }
          cell.alignment = { vertical: 'middle', wrapText: true, indent: 1 }
        })
        return row
      }
      const columns = daily
        ? [...Object.keys(details(rows[0])), 'Evidence references']
        : ['Period', ...Object.keys(summary)]
      columns.forEach((c, i) => {
        sheet.getColumn(i + 1).width = daily
          ? /Activity$|performed|remarks|actions|references|Request|Project|Task/.test(c)
            ? 42
            : 24
          : i < 6
            ? 31
            : 21
      })
      for (const [i, value] of [
        brand + '     /     ' + name,
        period + '     /     ' + scope,
        Object.entries(summary)
          .map(([k, v]) => `${k}: ${v}`)
          .join('   ·   '),
        rule,
      ].entries()) {
        const n = i + 1
        sheet.mergeCells(n, 1, n, Math.min(columns.length, 10))
        const cell = sheet.getCell(n, 1)
        cell.value = value
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + (i ? pale : navy) } }
        cell.font = { bold: i < 2, size: i ? 11 : 15, color: { argb: 'FF' + (i ? navy : 'FFFFFF') } }
        cell.alignment = { vertical: 'middle', indent: i ? 1 : 6, wrapText: true }
        sheet.getRow(n).height = i === 0 ? 42 : i === 1 && scope.length > 120 ? 65 : 32
      }
      sheet.addImage(logoId, { tl: { col: 0.06, row: 0.08 }, ext: { width: 44, height: 44 } })
      line(columns, true)
      if (daily) {
        for (const r of rows)
          line([...Object.values(details(r)), evidence(r).join('\n').slice(0, 32767)])
        sheet.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: columns.length } }
        sheet.addRow([])
        line(['Date', 'Member', 'Activity', 'Evidence reference'], true)
        for (const r of rows) for (const ref of evidence(r)) line([r.date, r.reporter, r.title, ref])
      } else {
        for (const [key, list] of name.startsWith('Weekly') ? weekly : monthly)
          line([key, ...Object.values(metrics(list))])
        sheet.addRow([])
        line(memberTitles, true)
        members.forEach((m) => line(m))
        sheet.addRow([])
        line(['Distribution', 'Group', 'Activities'], true)
        breakdown.forEach((v) => line(v))
        if (notes.length) {
          sheet.addRow([])
          line(noteTitles, true)
          notes.forEach((n) => line(n))
        }
      }
    }
    const url = URL.createObjectURL(
      new Blob([await book.xlsx.writeBuffer()], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    )
    const link = document.createElement('a')
    link.download = file
    link.href = url
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    return
  }
  const [{ default: pdf }, { default: fonts }] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ])
  pdf.addVirtualFileSystem(fonts)
  const heading = (text: string): Content => ({
    text,
    headlineLevel: 1,
    bold: true,
    color: '#' + navy,
    fontSize: 12,
    margin: [0, 14, 0, 6],
  })
  const table = (
    headers: string[],
    values: (number | string)[][],
    widths: (number | string)[] = headers.map(() => '*'),
  ): Content => ({
    layout: 'lightHorizontalLines',
    table: {
      headerRows: 1,
      widths,
      body: [
        headers.map<TableCell>((text) => ({
          text,
          bold: true,
          color: 'white',
          fillColor: '#' + blue,
          margin: [0, 3, 0, 3],
        })),
        ...values.map((row, i) =>
          row.map<TableCell>((v) => ({
            text: String(v),
            fillColor: i % 2 ? '#' + pale : '#FFFFFF',
            margin: [0, 2, 0, 2],
          })),
        ),
      ],
    },
  })
  const content: Content[] = [
    {
      columns: [
        { image: mark, fit: [42, 42], width: 55 },
        {
          stack: [
            { text: brand, color: '#' + blue, bold: true, fontSize: 11 },
            { text: title, bold: true, fontSize: 20 },
            { text: period + '   /   ' + scope },
          ],
        },
      ],
    },
    heading('Service summary'),
    table(Object.keys(summary), [Object.values(summary)]),
    { text: rule, margin: [0, 5, 0, 10] },
    table(memberTitles, members),
    heading(byMonth ? 'Weekly trends' : 'Daily trends'),
    table(
      [byMonth ? 'Week of' : 'Date', ...Object.keys(summary)],
      reportTrend(rows, from, to, byMonth).map(([date, list]) => [
        date,
        ...Object.values(metrics(list)),
      ]),
    ),
    heading('Activity distribution'),
    table(
      ['Dimension', 'Group', 'Activities'],
      breakdown.filter(([label]) => label !== 'Work status'),
      [145, '*', 65],
    ),
  ]
  if (notes.length)
    content.push(
      heading('Issues and outstanding actions'),
      table(noteTitles, notes, [56, 94, 135, 66, '*', '*']),
    )
  content.push({
    text: 'Detailed activity report',
    id: 'details',
    fontSize: 16,
    bold: true,
    margin: [0, 16, 0, 6],
  })
  for (const r of rows) {
    content.push(
      {
        text: `${r.date}    ${r.startTime ? `${r.startTime} – ${r.endTime || '…'}` : ''}    ${r.title}    /    ${r.status}`,
        headlineLevel: 2,
        bold: true,
        color: 'white',
        background: '#' + navy,
        fontSize: 11,
        margin: [0, 9, 0, 5],
      },
      {
        text: [
          r.reporter,
          r.projectName,
          r.taskName,
          r.clientName,
          r.workMode,
          r.location,
          r.endTime && duration(minutes(r)),
        ]
          .filter(Boolean)
          .join('   ·   '),
        bold: true,
      },
      { text: [r.category, r.source, r.ticket].filter(Boolean).join('   ·   ') },
    )
    for (const [label, v] of Object.entries({
      Request: r.request,
      Performed: r.performed,
      Result: r.result,
      'Follow-up': r.followUp || (r.required ? 'Required' : ''),
    }))
      if (v) content.push({ text: [{ text: label + ': ', bold: true }, v], margin: [0, 3, 0, 0] })
    for (const ref of evidence(r)) content.push({ text: ref, color: '#' + blue, margin: [0, 3, 0, 0] })
  }
  await pdf
    .createPdf({
      pageSize: 'A4',
      pageOrientation: 'landscape',
      pageMargins: [34, 36, 34, 40],
      pageBreakBefore: (node, page) => {
        const minimum = node.id === 'details' ? 3 : node.headlineLevel
        return !!minimum && page.getFollowingNodesOnPage().length < minimum
      },
      info: { title, author: settings.company, creator: settings.appName },
      defaultStyle: { fontSize: 9, color: '#' + navy },
      footer: (n, total) => ({
        columns: [
          { image: mark, width: 22 },
          { text: brand, bold: true, color: '#' + blue, margin: [8, 5, 0, 0] },
          {
            text: `${dayjs(from).format(settings.dateFormat)} – ${dayjs(to).format(settings.dateFormat)}     /     ${n} of ${total}`,
            alignment: 'right',
            width: 230,
            margin: [0, 5, 0, 0],
          },
        ],
        margin: [34, 6, 34, 0],
      }),
      content,
    })
    .download(file)
}
