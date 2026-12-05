import { PDFDocument } from 'pdf-lib'
import { deriveName } from '@shared/filename'
import { MIME, type NamedBytes, type OutFile, type PageRef } from '@shared/types'

export async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
  if (doc.isEncrypted) throw new Error('Password-protected PDFs are not supported.')
  return doc
}

export async function pageCount(bytes: Uint8Array): Promise<number> {
  return (await loadPdf(bytes)).getPageCount()
}

/**
 * Build one PDF from the given pages, in order. Pages from the same source are
 * copied in a single copyPages call so shared resources (fonts, images) are not duplicated.
 */
export async function applyPdf(docs: NamedBytes[], order: PageRef[]): Promise<OutFile> {
  if (docs.length === 0) throw new Error('No documents.')
  if (order.length === 0) throw new Error('At least one page must remain.')
  const sources = await Promise.all(docs.map((d) => loadPdf(d.bytes)))
  const out = await PDFDocument.create()

  const copied = new Map<string, ReturnType<PDFDocument['getPage']>>()
  for (let d = 0; d < sources.length; d++) {
    const indices = [...new Set(order.filter((r) => r.doc === d).map((r) => r.page))]
    if (indices.length === 0) continue
    const total = sources[d].getPageCount()
    for (const i of indices) {
      if (!Number.isInteger(i) || i < 0 || i >= total) throw new Error(`Page ${i + 1} does not exist in ${docs[d].name}.`)
    }
    const pages = await out.copyPages(sources[d], indices)
    indices.forEach((i, k) => copied.set(`${d}:${i}`, pages[k]))
  }
  for (const r of order) {
    const page = copied.get(`${r.doc}:${r.page}`)
    if (!page) throw new Error('Invalid page reference.')
    out.addPage(page)
  }

  const bytes = await out.save()
  const name = deriveName(docs[0].name, docs.length > 1 ? 'merged' : 'edited', 'pdf')
  return { name, mime: MIME.pdf, bytes }
}
