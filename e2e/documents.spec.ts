import { test, expect } from '@playwright/test'
import { zipSync, strToU8 } from 'fflate'
import { readFileSync } from 'node:fs'
const login = JSON.parse(readFileSync('apps/api/.wrangler/demo.json', 'utf8'))

function office(main: string, type: string, files: Record<string, string>) {
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries({
          '[Content_Types].xml': `<Types><Override PartName="/${main}" ContentType="application/vnd.openxmlformats-officedocument.${type}.main+xml"/></Types>`,
          ...files,
        }).map(([path, content]) => [path, strToU8(content)]),
      ),
    ),
  )
}
test('open linked maintenance form, upload private documents, preview and replace', async ({ page }) => {
  page.setDefaultTimeout(12000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const headers = { 'X-Ops': '1' }
  const request = page.request
  expect((await request.post('/api/login', { headers, data: login })).ok()).toBeTruthy()
  const { me } = await (await request.get('/api/me')).json()
  const title = `Service test ${Date.now()}`
  const { items: clients } = await (await request.get('/api/clients')).json()
  const created = await request.post('/api/projects', {
    headers,
    data: {
      name: title,
      clientId: clients.find((client: { archived: boolean }) => !client.archived).id,
      code: 'DOC-' + Date.now(),
      start: '2026-02-01',
      end: '2026-04-20',
      owner: me.id,
      status: 'Completed',
      priority: 'Medium',
      projectType: 'Application Development',
      contractStart: '2025-06-01',
      contractEnd: '2025-12-01',
    },
  })
  expect(created.status()).toBe(201)
  const path = '/projects/' + (await created.json()).id
  try {
    await page.goto(path)
    await expect(page.getByText('Expired', { exact: true })).toBeVisible()
    await expect(page.locator('.ant-progress')).toBeVisible()
    await page.getByRole('button', { name: 'Start maintenance' }).click()
    await expect(page.getByLabel('Service name', { exact: true })).toHaveValue(title + ' maintenance')
    await expect(page.getByLabel('End client', { exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(page.locator('.ant-progress')).toBeVisible()
    await page.getByRole('tab', { name: 'Documents' }).click()
    const docx = office('word/document.xml', 'wordprocessingml.document', {
      'word/document.xml':
        '<w:document xmlns:w="word"><w:body><w:p><w:r><w:t>Word preview</w:t></w:r></w:p></w:body></w:document>',
    })
    const ns = 'http://schemas.openxmlformats.org'
    const rel = ns + '/officeDocument/2006/relationships'
    const sheet = ns + '/spreadsheetml/2006/main'
    const xlsx = office('xl/workbook.xml', 'spreadsheetml.sheet', {
      '[Content_Types].xml': `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
      '_rels/.rels': `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/workbook.xml': `<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="Costs" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      'xl/styles.xml': `<styleSheet xmlns="${sheet}"/>`,
      'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
      'xl/worksheets/sheet1.xml': `<worksheet xmlns="${sheet}"><sheetData><row r="1"><c r="B1" t="inlineStr"><is><t>Excel preview</t></is></c></row></sheetData></worksheet>`,
    })
    const pptx = office('ppt/presentation.xml', 'presentationml.presentation', {
      'ppt/presentation.xml':
        '<p:presentation xmlns:p="presentation" xmlns:r="rel"><p:sldIdLst><p:sldId id="1" r:id="id1"/></p:sldIdLst></p:presentation>',
      'ppt/_rels/presentation.xml.rels':
        '<Relationships><Relationship Id="id1" Target="slides/slide1.xml"/></Relationships>',
      'ppt/slides/slide1.xml':
        '<p:sld xmlns:p="presentation" xmlns:a="drawing"><a:p><a:r><a:t>Slide preview</a:t></a:r></a:p></p:sld>',
    })
    const files = {
      docx,
      xlsx,
      pptx,
      txt: Buffer.from('Text preview'),
      csv: Buffer.from('Name,Cost\n"CSV, preview",12'),
      pdf: await page.pdf(),
      png: await page.screenshot(),
    }
    const picker = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Upload documents' }).click()
    const chooser = await picker
    await chooser.setFiles(
      Object.entries(files).map(([ext, buffer]) => ({
        name: `sample.${ext}`,
        mimeType: 'application/octet-stream',
        buffer,
      })),
    )
    const drop = page.getByRole('dialog').getByRole('button', { name: 'Add documents' })
    const dataTransfer = await page.evaluateHandle(() => {
      const data = new DataTransfer()
      data.items.add(new File(['field,other\n"unclosed,quote'], 'incomplete.csv', { type: 'text/csv' }))
      return data
    })
    await drop.dispatchEvent('drop', { dataTransfer })
    await expect(page.locator('.uploadRow')).toHaveCount(8)
    await page.getByRole('button', { name: 'Upload', exact: true }).click()
    await expect(page.getByText('8 documents', { exact: true })).toBeVisible({ timeout: 20000 })
    await expect(page.getByRole('button', { name: 'Upload documents' })).toBeVisible()
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.getByRole('button', { name: 'incomplete.csv', exact: true }).click()
    await expect(page.getByText('Preview unavailable')).toBeVisible()
    await expect(page.getByRole('dialog').getByText('Download', { exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.documentViewport')).toHaveCount(0)
    const transfers: string[] = []
    page.on('response', (res) => {
      if (res.url().endsWith('/transfer')) transfers.push(res.headers()['content-type'])
    })
    for (const [ext, content] of Object.entries({
      txt: 'Text preview',
      csv: 'CSV, preview',
      docx: 'Word preview',
      xlsx: 'Excel preview',
      pptx: 'Slide preview',
      png: 'img',
      pdf: 'canvas',
    })) {
      await page.getByRole('button', { name: 'sample.' + ext, exact: true }).click()
      const viewer = page.locator('.documentViewport')
      await expect(
        ext === 'png' || ext === 'pdf'
          ? viewer.locator(content)
          : viewer.getByText(content).or(viewer.locator('[aria-busy=false] canvas')),
      ).toBeVisible({ timeout: 10000 })
      await page.getByRole('button', { name: 'Zoom in' }).click()
      if (!['pdf', 'docx', 'xlsx', 'csv'].includes(ext))
        await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible()
      if (ext === 'xlsx')
        await expect
          .poll(() =>
            viewer.evaluate((el) => {
              const sheet = el.querySelector('.officeSheet canvas')
              return (
                !!sheet &&
                Math.abs(sheet.clientWidth - el.clientWidth) < 2 &&
                Math.abs(sheet.clientHeight - el.clientHeight) < 2
              )
            }),
          )
          .toBe(true)
      await expect
        .poll(() =>
          viewer.evaluate((el) => {
            const box = el.getBoundingClientRect()
            return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth
          }),
        )
        .toBe(true)
      await page.keyboard.press('Escape')
      await expect(viewer).toHaveCount(0)
    }
    expect(transfers).toEqual(Array(4).fill('application/vnd.ops.transfer'))
    expect(page.context().pages()).toHaveLength(1)
    await page.getByPlaceholder('Search documents').fill('sample.txt')
    await expect(page.locator('.documentTile')).toHaveCount(1)
    await page.getByRole('button', { name: 'Actions for sample.txt', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Edit metadata' }).click()
    await page.getByLabel('Document title').fill('Release notes')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Release notes', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Actions for Release notes' }).click()
    await page.getByRole('menuitem', { name: 'Replace', exact: true }).click()
    await page
      .getByRole('dialog')
      .locator('input[type=file]')
      .setInputFiles({
        name: 'sample.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Updated release'),
      })
    await page.getByRole('dialog').getByRole('button', { name: 'Replace', exact: true }).click()
    await expect(page.getByText('Document replaced')).toBeVisible()
    await page.getByRole('button', { name: 'Release notes', exact: true }).click()
    await expect(page.getByText('Updated release')).toBeVisible()
    await page.setViewportSize({ width: 844, height: 390 })
    await page.goto(path + '?tab=schedule&view=Calendar&calendar=timeGridDay')
    await expect(page.locator('.fc-timegrid-body')).toBeVisible()
    await expect
      .poll(() =>
        page
          .locator('.fc-scroller-liquid-absolute')
          .last()
          .evaluate((el) => el.clientHeight),
      )
      .toBeGreaterThan(50)
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(390)
    expect(errors).toEqual([])
  } finally {
    const project = await (await request.get('/api' + path)).json()
    const { items } = await (await request.get('/api' + path + '/files')).json()
    for (const item of items) await request.delete('/api/files/' + item.id, { headers })
    await request.put('/api' + path, { headers, data: { ...project, archived: true } })
  }
})
