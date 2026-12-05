import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PdfDoc } from '../state/session'

GlobalWorkerOptions.workerSrc = workerUrl

/** CSS pixels per PDF point that pages are rendered at; previews never display larger. */
export const RENDER_SCALE = 1.5

export interface RenderedPage {
  url: string
  /** Largest size (CSS px) the preview may be shown at without upscaling. */
  width: number
  height: number
}

const assets = new URL('pdfjs/', document.baseURI).href
const docs = new Map<string, Promise<PDFDocumentProxy>>()
const pages = new Map<string, Promise<RenderedPage>>()

function load(doc: PdfDoc): Promise<PDFDocumentProxy> {
  let p = docs.get(doc.id)
  if (!p) {
    p = getDocument({
      data: doc.bytes.slice(), // pdf.js transfers the buffer to its worker; keep ours intact
      cMapUrl: `${assets}cmaps/`,
      standardFontDataUrl: `${assets}standard_fonts/`,
      wasmUrl: `${assets}wasm/`,
      iccUrl: `${assets}iccs/`
    }).promise
    docs.set(doc.id, p)
  }
  return p
}

async function render(doc: PdfDoc, index: number): Promise<RenderedPage> {
  const pdf = await load(doc)
  const page = await pdf.getPage(index + 1)
  const dpr = window.devicePixelRatio || 1
  const viewport = page.getViewport({ scale: RENDER_SCALE * dpr })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(viewport.width))
  canvas.height = Math.max(1, Math.floor(viewport.height))
  await page.render({ canvas, viewport }).promise
  page.cleanup()
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Render failed'))), 'image/png')
  )
  canvas.width = canvas.height = 0
  return { url: URL.createObjectURL(blob), width: viewport.width / dpr, height: viewport.height / dpr }
}

/** Render a page once and cache it; panel and modal share the same image. */
export function renderPage(doc: PdfDoc, index: number): Promise<RenderedPage> {
  const key = `${doc.id}:${index}`
  let p = pages.get(key)
  if (!p) {
    p = render(doc, index)
    p.catch(() => pages.delete(key))
    pages.set(key, p)
  }
  return p
}

export function peekPage(doc: PdfDoc, index: number): Promise<RenderedPage> | undefined {
  return pages.get(`${doc.id}:${index}`)
}

/** Drop every cached render; called when a new upload replaces the session (and its history). */
export function clearPdfCache(): void {
  for (const p of pages.values()) p.then((r) => URL.revokeObjectURL(r.url), () => undefined)
  for (const d of docs.values()) d.then((pdf) => pdf.loadingTask.destroy(), () => undefined)
  pages.clear()
  docs.clear()
}
