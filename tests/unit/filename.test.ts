import { describe, expect, it } from 'vitest'
import { deriveName, safeFilename, sanitize, stem } from '../../src/shared/filename'

describe('filenames', () => {
  it('keeps printable ASCII only, folding accents', () => {
    expect(sanitize('Žąsų ataskaita')).toBe('Zasu ataskaita')
    expect(sanitize('报告 2024')).toBe('2024')
    expect(sanitize('tab\there\nnew')).toBe('tabherenew')
    expect(sanitize('a/b\\c:d*e?f"g<h>i|j')).toBe('a-b-c-d-e-f-g-h-i-j')
    expect(sanitize('...hidden')).toBe('hidden')
    for (const ch of sanitize('Ünïcødé ✓ 😀 name')) {
      const c = ch.charCodeAt(0)
      expect(c >= 0x20 && c <= 0x7e).toBe(true)
    }
  })

  it('derives output names from the upload', () => {
    expect(stem('/x/y/report.final.pdf')).toBe('report.final')
    expect(stem('日本.png')).toBe('file')
    expect(deriveName('report.pdf', 'edited', 'pdf')).toBe('report-edited.pdf')
    expect(deriveName('report-edited.pdf', 'edited', 'pdf')).toBe('report-edited.pdf')
    expect(deriveName('photo.PNG', '', 'jpg')).toBe('photo.jpg')
    expect(deriveName('Nuotrauka ą.jpg', 'cropped', 'jpg')).toBe('Nuotrauka a-cropped.jpg')
  })

  it('guards a final filename and its extension', () => {
    expect(safeFilename('../../etc/passwd', 'pdf')).toBe('passwd.pdf')
    expect(safeFilename('a.p\u0000df', 'pdf')).toBe('a.pdf')
    expect(safeFilename('', 'png')).toBe('file.png')
  })
})
