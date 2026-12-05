import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { detectFormat } from './services/detect'
import { applyPdf } from './services/pdf'
import { convertImages, cropImage } from './services/image'

/** Self-test for packaged builds: proves sharp's native binary and pdf-lib load and work. */
export async function runSmoke(): Promise<void> {
  const png = new Uint8Array(
    await sharp({ create: { width: 40, height: 20, channels: 4, background: { r: 200, g: 10, b: 10, alpha: 0.5 } } })
      .png()
      .toBuffer()
  )
  const [jpg] = await convertImages([{ name: 'a.png', bytes: png }], 'jpg')
  if (detectFormat(jpg.bytes) !== 'jpg') throw new Error('PNG→JPG failed')
  const crop = await cropImage({ name: 'a.png', bytes: png }, { x: 0.5, y: 0, w: 0.5, h: 1 })
  if (crop.width !== 20 || crop.height !== 20) throw new Error('crop failed')
  const doc = await PDFDocument.create()
  doc.addPage()
  doc.addPage()
  const merged = await applyPdf([{ name: 'a.pdf', bytes: await doc.save() }], [{ doc: 0, page: 1 }])
  if ((await PDFDocument.load(merged.bytes)).getPageCount() !== 1) throw new Error('PDF apply failed')
}
