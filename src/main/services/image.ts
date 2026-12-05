import sharp, { type Sharp } from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { cropToPixels } from '@shared/crop'
import { deriveName } from '@shared/filename'
import { MIME, type CropBox, type CropOutput, type ImageFormat, type NamedBytes, type OutFile, type Target } from '@shared/types'
import { detectFormat } from './detect'
import { targetsFor } from './capabilities'

const JPEG_QUALITY = 92

function imageFormat(bytes: Uint8Array): ImageFormat {
  const f = detectFormat(bytes)
  if (f !== 'png' && f !== 'jpg') throw new Error('Not a PNG or JPG image.')
  return f
}

const buf = (b: Uint8Array): Buffer => Buffer.from(b.buffer, b.byteOffset, b.byteLength)
const u8 = (b: Buffer): Uint8Array => new Uint8Array(b.buffer, b.byteOffset, b.byteLength)

/** Dimensions as displayed, i.e. after EXIF orientation. */
export async function imageSize(bytes: Uint8Array): Promise<{ width: number; height: number }> {
  const meta = await sharp(buf(bytes)).metadata()
  const o = meta.autoOrient ?? { width: meta.width, height: meta.height }
  if (!o.width || !o.height) throw new Error('Could not read image dimensions.')
  return { width: o.width, height: o.height }
}

async function encode(img: Sharp, format: ImageFormat): Promise<Buffer> {
  return format === 'png'
    ? img.png().toBuffer()
    : img.flatten({ background: '#ffffff' }).jpeg({ quality: JPEG_QUALITY }).toBuffer()
}

/** Bytes pdf-lib can embed directly, oriented and in sRGB. */
async function forPdf(bytes: Uint8Array): Promise<{ kind: ImageFormat; data: Buffer }> {
  const kind = imageFormat(bytes)
  const meta = await sharp(buf(bytes)).metadata()
  const plainJpeg = kind === 'jpg' && (meta.orientation ?? 1) === 1 && meta.space === 'srgb' && meta.channels === 3
  if (plainJpeg) return { kind, data: buf(bytes) } // embed as-is, no re-encoding loss
  const img = sharp(buf(bytes)).autoOrient().toColourspace('srgb')
  return kind === 'png'
    ? { kind, data: await img.png().toBuffer() }
    : { kind, data: await img.jpeg({ quality: 95 }).toBuffer() }
}

export async function imagesToPdf(images: NamedBytes[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  for (const image of images) {
    const { kind, data } = await forPdf(image.bytes)
    const embedded = kind === 'png' ? await pdf.embedPng(data) : await pdf.embedJpg(data)
    const page = pdf.addPage([embedded.width, embedded.height])
    page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height })
  }
  return pdf.save()
}

/**
 * PDF target: all images become one PDF, one page each.
 * Image target: every image is converted on its own (batch).
 */
export async function convertImages(images: NamedBytes[], target: Target): Promise<OutFile[]> {
  if (images.length === 0) throw new Error('No images.')
  const formats = images.map((i) => imageFormat(i.bytes))
  if (formats.some((f) => f !== formats[0])) throw new Error('All images must have the same format.')
  if (!targetsFor(formats[0]).includes(target)) throw new Error(`Cannot convert ${formats[0]} to ${target}.`)

  if (target === 'pdf') {
    const name = deriveName(images[0].name, images.length > 1 ? 'combined' : '', 'pdf')
    return [{ name, mime: MIME.pdf, bytes: await imagesToPdf(images) }]
  }
  const out: OutFile[] = []
  for (const image of images) {
    const data = await encode(sharp(buf(image.bytes)).autoOrient(), target)
    out.push({ name: deriveName(image.name, '', target), mime: MIME[target], bytes: u8(data) })
  }
  return out
}

/** Crop to a fractional box of the displayed (oriented) image; keeps the source format. */
export async function cropImage(image: NamedBytes, box: CropBox): Promise<CropOutput> {
  const format = imageFormat(image.bytes)
  const { width, height } = await imageSize(image.bytes)
  const rect = cropToPixels(box, width, height)
  // Orient into a buffer first: sharp applies extract before rotation within one pipeline.
  const oriented = await sharp(buf(image.bytes)).autoOrient().keepIccProfile().toBuffer()
  const img = sharp(oriented).extract(rect).keepIccProfile()
  const data = format === 'png' ? await img.png().toBuffer() : await img.jpeg({ quality: 95 }).toBuffer()
  return {
    file: { name: deriveName(image.name, 'cropped', format), mime: MIME[format], bytes: u8(data) },
    width: rect.width,
    height: rect.height
  }
}
