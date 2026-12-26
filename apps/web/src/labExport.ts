export async function exportCalculation(
  format: string,
  company: string,
  title: string,
  rows: string[][],
  formula: string,
) {
  const file = title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 90) + '.' + format
  if (format === 'pdf') {
    const [{ default: pdf }, { default: fonts }] = await Promise.all([
      import('pdfmake/build/pdfmake'),
      import('pdfmake/build/vfs_fonts'),
    ])
    pdf.addVirtualFileSystem(fonts)
    await pdf
      .createPdf({
        content: [
          { text: company, color: '#85234e', bold: true },
          { text: title, fontSize: 18, bold: true, margin: [0, 6, 0, 16] },
          {
            layout: 'lightHorizontalLines',
            table: {
              headerRows: 1,
              widths: rows[0].map(() => '*'),
              body: rows.map((row, i) =>
                row.map((text) =>
                  i === 0 || row[0] === 'Results'
                    ? { text, fillColor: '#501c3b', color: 'white', bold: true }
                    : text,
                ),
              ),
            },
          },
          { text: formula, margin: [0, 18, 0, 0], fontSize: 10 },
        ],
      })
      .download(file)
    return
  }
  const { default: Excel } = await import('exceljs')
  const book = new Excel.Workbook()
  const sheet = book.addWorksheet('Engineering Labs')
  sheet.columns = rows[0].map(() => ({ width: 36 }))
  sheet.addRow([company])
  sheet.addRow([title]).font = { bold: true, size: 15 }
  for (const [i, values] of rows.entries()) {
    const row = sheet.addRow(values)
    if (i === 0 || values[0] === 'Results') row.font = { bold: true, color: { argb: 'FF85234E' } }
  }
  const note = sheet.addRow([formula])
  sheet.mergeCells(note.number, 1, note.number, rows[0].length)
  note.alignment = { wrapText: true }
  note.height = 56
  const url = URL.createObjectURL(
    new Blob([await book.xlsx.writeBuffer()], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = file
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
