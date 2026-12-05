import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'

// Everything stays inside the repo (test-results/ is git-ignored); no window is ever shown.
const ROOT = resolve(__dirname, '../..')
const WORK = join(ROOT, 'test-results', `e2e-${randomUUID().slice(0, 8)}`)
const FIX = join(WORK, 'fixtures')
const DOWNLOADS = join(WORK, 'downloads')
const SAVED = join(WORK, 'saved')

async function pdfWithWidths(widths: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const w of widths) doc.addPage([w, 400]).drawText(`w${w}`, { x: 20, y: 200, size: 24 })
  return doc.save()
}

test.beforeAll(async () => {
  for (const d of [FIX, DOWNLOADS, SAVED]) mkdirSync(d, { recursive: true })
  writeFileSync(join(FIX, 'a.pdf'), await pdfWithWidths([300, 301]))
  writeFileSync(join(FIX, 'b.pdf'), await pdfWithWidths([400, 401, 402]))
  // A PNG with a misleading extension: detection must use the bytes.
  writeFileSync(
    join(FIX, 'photo.pdf'),
    await sharp({ create: { width: 200, height: 100, channels: 3, background: '#2a6' } }).png().toBuffer()
  )
  writeFileSync(
    join(FIX, 'second.png'),
    await sharp({ create: { width: 60, height: 60, channels: 4, background: { r: 9, g: 9, b: 200, alpha: 0.5 } } })
      .png()
      .toBuffer()
  )
  writeFileSync(join(FIX, 'notes.png'), 'just text')
})

let app: ElectronApplication
let page: Page
let consoleProblems: string[] = []

test.beforeEach(async () => {
  app = await electron.launch({
    args: [ROOT],
    env: {
      ...process.env,
      FILETOOL_HIDDEN: '1',
      FILETOOL_DOWNLOADS: DOWNLOADS,
      FILETOOL_USERDATA: join(WORK, `profile-${randomUUID().slice(0, 8)}`)
    }
  })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1200, height: 820 })
  consoleProblems = []
  page.on('pageerror', (e) => consoleProblems.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleProblems.push(`${m.type()}: ${m.text()}`)
  })
})

test.afterEach(async () => {
  await app?.close()
  // CSP violations, blocked requests, pdf.js asset failures etc. all surface here.
  expect(consoleProblems).toEqual([])
})

const stubOpen = (paths: string[]): Promise<void> =>
  app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: p })) as typeof dialog.showOpenDialog
  }, paths)

const stubSave = (filePath: string): Promise<void> =>
  app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as typeof dialog.showSaveDialog
  }, filePath)

const summary = (): ReturnType<Page['getByTestId']> => page.getByTestId('summary')
const panel = (): ReturnType<Page['locator']> => page.locator('.panel')
const sources = async (): Promise<string[]> => panel().getByTestId('page-source').allInnerTexts()

test('PDF: merge, remove, move, apply, download, undo/redo, modal sync', async () => {
  await stubOpen([join(FIX, 'a.pdf')])
  await page.getByTestId('choose').click()
  await expect(summary()).toHaveText('1 PDF · 2 pages')
  const apply = panel().getByTestId('apply')
  await expect(apply).toHaveText('Apply changes')
  await expect(apply).toBeDisabled()

  // Previews render through pdf.js (worker + CSP) and are not upscaled.
  const thumb = panel().locator('.page-card img').first()
  await expect(thumb).toBeVisible({ timeout: 15_000 })
  const size = await thumb.evaluate((img: HTMLImageElement) => ({
    shown: img.getBoundingClientRect().width,
    max: parseFloat(img.style.maxWidth),
    natural: img.naturalWidth
  }))
  expect(size.natural).toBeGreaterThan(0)
  expect(size.shown).toBeLessThanOrEqual(size.max + 0.5)

  await stubOpen([join(FIX, 'b.pdf')])
  await page.getByTestId('add-file').click()
  await expect(summary()).toHaveText('2 PDFs · 5 pages')
  await expect(apply).toHaveText('Merge & apply changes')
  await expect(apply).toBeEnabled()
  expect(await sources()).toEqual(['a.pdf · p. 1', 'a.pdf · p. 2', 'b.pdf · p. 1', 'b.pdf · p. 2', 'b.pdf · p. 3'])

  // A different format cannot be added.
  await stubOpen([join(FIX, 'second.png')])
  await page.getByTestId('add-file').click()
  await expect(page.getByTestId('status')).toContainText('Only PDF files can be added')

  // Remove the first page, move the (new) first page down.
  await panel().getByRole('button', { name: 'Remove page' }).first().click()
  await panel().getByRole('button', { name: 'Move page down' }).first().click()
  expect(await sources()).toEqual(['b.pdf · p. 1', 'a.pdf · p. 2', 'b.pdf · p. 2', 'b.pdf · p. 3'])
  expect(await panel().getByTestId('page-no').allInnerTexts()).toEqual(['1', '2', '3', '4'])

  // The modal shows the same state; edits there show up in the panel.
  await panel().getByTestId('expand').click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByTestId('page-card')).toHaveCount(4)
  await modal.getByRole('button', { name: 'Move page up' }).last().click()
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  expect(await sources()).toEqual(['b.pdf · p. 1', 'a.pdf · p. 2', 'b.pdf · p. 3', 'b.pdf · p. 2'])

  // Backdrop click and Close button also close it.
  await panel().getByTestId('expand').click()
  await page.getByTestId('backdrop').click({ position: { x: 5, y: 5 } })
  await expect(modal).toHaveCount(0)
  await panel().getByTestId('expand').click()
  await page.getByTestId('close-modal').click()
  await expect(modal).toHaveCount(0)

  await apply.click()
  await expect(summary()).toHaveText('1 PDF · 4 pages')
  await expect(apply).toHaveText('Apply changes')
  await expect(apply).toBeDisabled()
  await expect(page.getByTestId('output-bar')).toContainText('a-merged.pdf')

  await page.getByTestId('download').click()
  await expect(page.getByTestId('status')).toContainText('a-merged.pdf')
  const merged = await PDFDocument.load(readFileSync(join(DOWNLOADS, 'a-merged.pdf')))
  expect(merged.getPages().map((p) => p.getWidth())).toEqual([400, 301, 402, 401])

  // Undo steps back over the apply (and the result), redo brings it back.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(summary()).toHaveText('2 PDFs · 4 pages')
  await expect(page.getByTestId('output-bar')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(summary()).toHaveText('1 PDF · 4 pages')
  await page.getByTestId('undo').click()
  await page.getByTestId('undo').click()
  expect(await sources()).toEqual(['b.pdf · p. 1', 'a.pdf · p. 2', 'b.pdf · p. 2', 'b.pdf · p. 3'])
  await page.getByTestId('redo').click()
  await expect(summary()).toHaveText('2 PDFs · 4 pages')
  await page.getByTestId('redo').click()
  await expect(summary()).toHaveText('1 PDF · 4 pages')
  await expect(page.getByTestId('redo')).toBeDisabled()
})

test('PDF: the last page cannot be removed; a new upload clears history', async () => {
  await stubOpen([join(FIX, 'a.pdf')])
  await page.getByTestId('choose').click()
  await panel().getByRole('button', { name: 'Remove page' }).first().click()
  await expect(panel().getByRole('button', { name: 'Remove page' })).toBeDisabled()
  await expect(page.getByTestId('undo')).toBeEnabled()

  // "Open…" starts a new session through the same path as a drop.
  await stubOpen([join(FIX, 'b.pdf')])
  await page.getByTestId('open').click()
  await expect(summary()).toHaveText('1 PDF · 3 pages')
  await expect(page.getByTestId('undo')).toBeDisabled()
  await expect(page.getByTestId('redo')).toBeDisabled()
})

test('No network: remote requests are cancelled before they are sent', async () => {
  const outcome = await app.evaluate(async ({ net }) => {
    try {
      await net.fetch('https://example.com/')
      return 'sent'
    } catch (e) {
      return String(e)
    }
  })
  expect(outcome).toMatch(/BLOCKED_BY_CLIENT/)
})

test('Images: magic-byte detection, crop, undo, save as, convert, batch', async () => {
  await stubOpen([join(FIX, 'notes.png'), join(FIX, 'photo.pdf')])
  await page.getByTestId('choose').click()
  await expect(summary()).toHaveText('PNG · 200 × 100 px')
  await expect(page.getByTestId('status')).toContainText('notes.png: Not a PDF, PNG or JPG file.')

  // Targets come from the backend.
  await expect(panel().getByTestId('target').locator('option')).toHaveText(['JPG', 'PDF'])

  const crop = panel().getByTestId('crop')
  await expect(crop).toBeDisabled()
  const stage = panel().getByTestId('crop-stage')
  const box = (await stage.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 5 })
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.8, { steps: 5 })
  await page.mouse.up()
  await expect(panel().getByTestId('crop-frame')).toBeVisible()
  await expect(crop).toBeEnabled()

  // Move the frame by dragging inside it.
  const before = (await panel().getByTestId('crop-frame').boundingBox())!
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  await page.mouse.move(before.x + before.width / 2 - 20, before.y + before.height / 2, { steps: 5 })
  await page.mouse.up()
  const after = (await panel().getByTestId('crop-frame').boundingBox())!
  expect(Math.abs(after.x - (before.x - 20))).toBeLessThanOrEqual(1.5)
  expect(Math.abs(after.width - before.width)).toBeLessThanOrEqual(1.5)

  // Resize with the east handle.
  const east = panel().locator('.handle.h-e')
  const eb = (await east.boundingBox())!
  await page.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2)
  await page.mouse.down()
  await page.mouse.move(eb.x + eb.width / 2 + 15, eb.y + eb.height / 2, { steps: 5 })
  await page.mouse.up()
  const resized = (await panel().getByTestId('crop-frame').boundingBox())!
  expect(Math.abs(resized.width - (after.width + 15))).toBeLessThanOrEqual(1.5)

  // The modal shows the same frame.
  await panel().getByTestId('expand').click()
  await expect(page.getByRole('dialog').getByTestId('crop-frame')).toBeVisible()
  await page.getByTestId('close-modal').click()

  await crop.click()
  await expect(summary()).not.toHaveText('PNG · 200 × 100 px')
  const cropped = await summary().innerText()
  expect(cropped).toMatch(/^PNG · \d+ × \d+ px$/)
  await expect(page.getByTestId('output-bar')).toContainText('photo-cropped.png')
  await expect(panel().getByTestId('crop-frame')).toHaveCount(0)

  // Undo restores the original image with its frame.
  await page.getByTestId('undo').click()
  await expect(summary()).toHaveText('PNG · 200 × 100 px')
  await expect(panel().getByTestId('crop-frame')).toBeVisible()
  await page.getByTestId('redo').click()
  await expect(summary()).toHaveText(cropped)

  // Save as… with a non-ASCII name; the name is reduced to printable ASCII.
  await stubSave(join(SAVED, 'Sävé ą.png'))
  await page.getByTestId('save-as').click()
  await expect(page.getByTestId('status')).toContainText('Save a.png')
  const savedMeta = await sharp(readFileSync(join(SAVED, 'Save a.png'))).metadata()
  expect(`PNG · ${savedMeta.width} × ${savedMeta.height} px`).toBe(cropped)

  // A click without dragging clears a frame.
  const s2 = (await stage.boundingBox())!
  await page.mouse.move(s2.x + 5, s2.y + 5)
  await page.mouse.down()
  await page.mouse.move(s2.x + s2.width - 5, s2.y + s2.height - 5, { steps: 4 })
  await page.mouse.up()
  await expect(panel().getByTestId('crop-frame')).toBeVisible()
  await page.mouse.click(s2.x + s2.width / 2, s2.y + s2.height / 2)
  await expect(panel().getByTestId('crop-frame')).toHaveCount(0)
  await expect(crop).toBeDisabled()

  // Convert PNG → JPG and download.
  await panel().getByTestId('target').selectOption('jpg')
  await panel().getByTestId('convert').click()
  await expect(page.getByTestId('output-bar')).toContainText('photo.jpg')
  await page.getByTestId('download').click()
  await expect(page.getByTestId('status')).toContainText('photo.jpg')
  const jpgBytes = readFileSync(join(DOWNLOADS, 'photo.jpg'))
  expect([...jpgBytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])

  // Several images: no crop, one PDF or batch.
  await stubOpen([join(FIX, 'second.png')])
  await page.getByTestId('add-file').click()
  await expect(summary()).toHaveText('2 PNG images')
  await expect(panel().getByTestId('crop')).toHaveCount(0)
  await expect(panel().getByTestId('target').locator('option')).toHaveText(['JPG (each file)', 'PDF (one file)'])
  await panel().getByTestId('target').selectOption('pdf')
  await panel().getByTestId('convert').click()
  await expect(page.getByTestId('output-bar')).toContainText('photo-combined.pdf')
  await page.getByTestId('download').click()
  const pdf = await PDFDocument.load(readFileSync(join(DOWNLOADS, 'photo-combined.pdf')))
  expect(pdf.getPageCount()).toBe(2)

  await panel().getByTestId('target').selectOption('jpg')
  await panel().getByTestId('convert').click()
  await expect(page.getByTestId('output-bar')).toContainText('2 files')
  await page.getByTestId('download').click()
  await expect(page.getByTestId('status')).toContainText('2 files')
  expect(readdirSync(DOWNLOADS)).toEqual(expect.arrayContaining(['photo (1).jpg', 'second.jpg']))
})
