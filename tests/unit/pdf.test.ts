import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { applyPdf, pageCount } from '../../src/main/services/pdf'

/** A PDF whose page widths encode their identity: page i of doc d is (100*d + i + 100) pt wide. */
async function makePdf(d: number, n: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < n; i++) doc.addPage([100 * d + i + 100, 300])
  return doc.save()
}

async function widths(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes)
  return doc.getPages().map((p) => p.getWidth())
}

describe('applyPdf', () => {
  it('reorders and removes pages of one document', async () => {
    const a = { name: 'report.pdf', bytes: await makePdf(0, 4) }
    const out = await applyPdf([a], [{ doc: 0, page: 3 }, { doc: 0, page: 0 }, { doc: 0, page: 2 }])
    expect(out.name).toBe('report-edited.pdf')
    expect(out.mime).toBe('application/pdf')
    expect(await widths(out.bytes)).toEqual([103, 100, 102])
  })

  it('merges pages of several documents in the given order', async () => {
    const a = { name: 'a.pdf', bytes: await makePdf(0, 2) }
    const b = { name: 'b.pdf', bytes: await makePdf(1, 3) }
    const order = [
      { doc: 1, page: 0 },
      { doc: 0, page: 1 },
      { doc: 1, page: 2 },
      { doc: 0, page: 0 },
      { doc: 1, page: 1 }
    ]
    const out = await applyPdf([a, b], order)
    expect(out.name).toBe('a-merged.pdf')
    expect(await widths(out.bytes)).toEqual([200, 101, 202, 100, 201])
    expect(await pageCount(out.bytes)).toBe(5)
  })

  it('rejects an empty page list and bad references', async () => {
    const a = { name: 'a.pdf', bytes: await makePdf(0, 2) }
    await expect(applyPdf([a], [])).rejects.toThrow(/At least one page/)
    await expect(applyPdf([a], [{ doc: 0, page: 5 }])).rejects.toThrow(/does not exist/)
    await expect(applyPdf([a], [{ doc: 3, page: 0 }])).rejects.toThrow(/Invalid page/)
  })
})
