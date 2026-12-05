import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { convertImages, cropImage, imageSize } from '../../src/main/services/image'
import { detectFormat } from '../../src/main/services/detect'
import { targetsFor } from '../../src/main/services/capabilities'

const png = async (w: number, h: number, alpha = 1): Promise<Uint8Array> =>
  new Uint8Array(
    await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 120, b: 255, alpha } } })
      .png()
      .toBuffer()
  )
const jpg = async (w: number, h: number, orientation?: number): Promise<Uint8Array> => {
  let img = sharp({ create: { width: w, height: h, channels: 3, background: '#3a3' } }).jpeg()
  if (orientation) img = img.withMetadata({ orientation })
  return new Uint8Array(await img.toBuffer())
}

describe('capabilities', () => {
  it('reports targets per format', () => {
    expect(targetsFor('png')).toEqual(['jpg', 'pdf'])
    expect(targetsFor('jpg')).toEqual(['png', 'pdf'])
    expect(targetsFor('pdf')).toEqual([])
  })
})

describe('convertImages', () => {
  it('PNG → JPG flattens transparency and keeps size', async () => {
    const [out] = await convertImages([{ name: 'logo.png', bytes: await png(30, 20, 0.2) }], 'jpg')
    expect(out.name).toBe('logo.jpg')
    expect(detectFormat(out.bytes)).toBe('jpg')
    const meta = await sharp(out.bytes).metadata()
    expect([meta.width, meta.height, meta.hasAlpha]).toEqual([30, 20, false])
  })

  it('JPG → PNG in batch, one output per input', async () => {
    const out = await convertImages(
      [
        { name: 'a.jpg', bytes: await jpg(10, 10) },
        { name: 'b.jpg', bytes: await jpg(12, 8) }
      ],
      'png'
    )
    expect(out.map((o) => o.name)).toEqual(['a.png', 'b.png'])
    expect(out.every((o) => detectFormat(o.bytes) === 'png')).toBe(true)
  })

  it('several images → one PDF, one page per image', async () => {
    const out = await convertImages(
      [
        { name: 'scan1.png', bytes: await png(50, 70) },
        { name: 'scan2.png', bytes: await png(80, 40, 0.5) }
      ],
      'pdf'
    )
    expect(out).toHaveLength(1)
    expect(out[0].name).toBe('scan1-combined.pdf')
    const doc = await PDFDocument.load(out[0].bytes)
    expect(doc.getPages().map((p) => [p.getWidth(), p.getHeight()])).toEqual([
      [50, 70],
      [80, 40]
    ])
  })

  it('JPG → PDF honours EXIF orientation', async () => {
    const [out] = await convertImages([{ name: 'p.jpg', bytes: await jpg(40, 20, 6) }], 'pdf')
    const page = (await PDFDocument.load(out.bytes)).getPage(0)
    expect([page.getWidth(), page.getHeight()]).toEqual([20, 40])
  })

  it('rejects unsupported targets and mixed inputs', async () => {
    await expect(convertImages([{ name: 'a.png', bytes: await png(2, 2) }], 'png')).rejects.toThrow(/Cannot convert/)
    await expect(
      convertImages(
        [
          { name: 'a.png', bytes: await png(2, 2) },
          { name: 'b.jpg', bytes: await jpg(2, 2) }
        ],
        'pdf'
      )
    ).rejects.toThrow(/same format/)
  })
})

describe('cropImage', () => {
  it('crops by fractions and keeps the format', async () => {
    const out = await cropImage({ name: 'shot.png', bytes: await png(100, 50) }, { x: 0.1, y: 0.2, w: 0.5, h: 0.4 })
    expect(out.file.name).toBe('shot-cropped.png')
    expect(detectFormat(out.file.bytes)).toBe('png')
    expect([out.width, out.height]).toEqual([50, 20])
    const meta = await sharp(out.file.bytes).metadata()
    expect([meta.width, meta.height]).toEqual([50, 20])
  })

  it('keeps at least 1 px', async () => {
    const out = await cropImage({ name: 'a.jpg', bytes: await jpg(10, 10) }, { x: 0.5, y: 0.5, w: 0, h: 0 })
    expect(detectFormat(out.file.bytes)).toBe('jpg')
    expect([out.width, out.height]).toEqual([1, 1])
  })

  it('crops in displayed (EXIF-oriented) coordinates', async () => {
    const bytes = await jpg(40, 20, 6) // shown as 20×40
    expect(await imageSize(bytes)).toEqual({ width: 20, height: 40 })
    const out = await cropImage({ name: 'p.jpg', bytes }, { x: 0, y: 0, w: 1, h: 0.5 })
    expect([out.width, out.height]).toEqual([20, 20])
    const meta = await sharp(out.file.bytes).metadata()
    expect([meta.width, meta.height, meta.orientation ?? 1]).toEqual([20, 20, 1])
  })
})
