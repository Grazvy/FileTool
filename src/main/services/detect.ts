import type { Format } from '@shared/types'

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const PDF_SIG = [0x25, 0x50, 0x44, 0x46, 0x2d] // "%PDF-"
/** PDF readers accept the header anywhere in the first 1024 bytes. */
const PDF_WINDOW = 1024

function startsWith(bytes: Uint8Array, sig: number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false
  return sig.every((b, i) => bytes[offset + i] === b)
}

/** Detect the format from magic bytes only; the name and MIME type are ignored. */
export function detectFormat(bytes: Uint8Array): Format | null {
  if (startsWith(bytes, PNG_SIG)) return 'png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg'
  const limit = Math.min(bytes.length, PDF_WINDOW) - PDF_SIG.length
  for (let i = 0; i <= limit; i++) {
    if (startsWith(bytes, PDF_SIG, i)) return 'pdf'
  }
  return null
}
