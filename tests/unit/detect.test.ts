import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { detectFormat } from '../../src/main/services/detect'

describe('detectFormat (magic bytes only)', () => {
  it('detects real PNG, JPG and PDF bytes', async () => {
    const img = sharp({ create: { width: 2, height: 2, channels: 3, background: '#f00' } })
    expect(detectFormat(new Uint8Array(await img.clone().png().toBuffer()))).toBe('png')
    expect(detectFormat(new Uint8Array(await img.clone().jpeg().toBuffer()))).toBe('jpg')
    const doc = await PDFDocument.create()
    doc.addPage()
    expect(detectFormat(await doc.save())).toBe('pdf')
  })

  it('accepts a PDF header preceded by junk within 1024 bytes', () => {
    const junk = new Uint8Array(500).fill(0x20)
    const pdf = new TextEncoder().encode('%PDF-1.7\n')
    expect(detectFormat(new Uint8Array([...junk, ...pdf]))).toBe('pdf')
    const far = new Uint8Array(1100).fill(0x20)
    expect(detectFormat(new Uint8Array([...far, ...pdf]))).toBeNull()
  })

  it('rejects other files, including text that merely mentions a format', () => {
    expect(detectFormat(new TextEncoder().encode('hello.png'))).toBeNull()
    expect(detectFormat(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeNull() // GIF
    expect(detectFormat(new Uint8Array([0xff, 0xd8]))).toBeNull() // truncated
    expect(detectFormat(new Uint8Array())).toBeNull()
  })
})
