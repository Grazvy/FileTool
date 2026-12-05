import { wouldCut } from '@shared/crop'
import type { CropBox, CropOutput, Format, ImageFormat, LoadedFile, OutFile, PageRef } from '@shared/types'

export interface PdfDoc {
  id: string
  name: string
  bytes: Uint8Array
  pageCount: number
}

export interface ImageItem {
  id: string
  name: string
  format: ImageFormat
  bytes: Uint8Array
  width: number
  height: number
}

export interface PageEntry {
  docId: string
  /** Zero-based page index within the doc. */
  page: number
}

export interface Result {
  files: OutFile[]
  note: string
}

/** One undo step: everything needed to restore the editor exactly. */
export interface Snapshot {
  kind: Format | null
  docs: PdfDoc[]
  pageOrder: PageEntry[]
  images: ImageItem[]
  crop: CropBox | null
  result: Result | null
}

export const EMPTY: Snapshot = { kind: null, docs: [], pageOrder: [], images: [], crop: null, result: null }

let seq = 0
const newId = (): string => `f${++seq}`

const label = (f: Format): string => f.toUpperCase()

function toDoc(f: LoadedFile): PdfDoc {
  return { id: newId(), name: f.name, bytes: f.bytes, pageCount: f.pageCount ?? 0 }
}

function toImage(f: LoadedFile): ImageItem {
  return {
    id: newId(),
    name: f.name,
    format: f.format as ImageFormat,
    bytes: f.bytes,
    width: f.width ?? 1,
    height: f.height ?? 1
  }
}

const pagesOf = (d: PdfDoc): PageEntry[] => Array.from({ length: d.pageCount }, (_, page) => ({ docId: d.id, page }))

/** A dropped set of files starts a new session; they must all share one format. */
export function sessionFrom(files: LoadedFile[]): Snapshot {
  if (files.length === 0) throw new Error('No supported files.')
  const kind = files[0].format
  const other = files.find((f) => f.format !== kind)
  if (other) throw new Error(`Files must all be the same format (got ${label(kind)} and ${label(other.format)}).`)
  return addFiles({ ...EMPTY, kind }, files)
}

/** "+ Add file": append files of the session's format. */
export function addFiles(s: Snapshot, files: LoadedFile[]): Snapshot {
  if (!s.kind) return sessionFrom(files)
  const wrong = files.find((f) => f.format !== s.kind)
  if (wrong) throw new Error(`Only ${label(s.kind)} files can be added to this session (${wrong.name} is ${label(wrong.format)}).`)
  if (files.length === 0) return s
  if (s.kind === 'pdf') {
    const docs = files.map(toDoc)
    return { ...s, docs: [...s.docs, ...docs], pageOrder: [...s.pageOrder, ...docs.flatMap(pagesOf)] }
  }
  const images = [...s.images, ...files.map(toImage)]
  return { ...s, images, crop: images.length === 1 ? s.crop : null }
}

// ---------- PDF ----------

export const canRemovePage = (s: Snapshot): boolean => s.pageOrder.length > 1

export function removePage(s: Snapshot, index: number): Snapshot {
  if (!canRemovePage(s) || index < 0 || index >= s.pageOrder.length) return s
  return { ...s, pageOrder: s.pageOrder.filter((_, i) => i !== index) }
}

export function movePage(s: Snapshot, index: number, delta: -1 | 1): Snapshot {
  const to = index + delta
  if (index < 0 || index >= s.pageOrder.length || to < 0 || to >= s.pageOrder.length) return s
  const order = [...s.pageOrder]
  ;[order[index], order[to]] = [order[to], order[index]]
  return { ...s, pageOrder: order }
}

/** True when the visible pages are exactly the single document's pages in their original order. */
export function isPristine(s: Snapshot): boolean {
  if (s.docs.length !== 1) return false
  const d = s.docs[0]
  return s.pageOrder.length === d.pageCount && s.pageOrder.every((p, i) => p.docId === d.id && p.page === i)
}

export const isPdfDirty = (s: Snapshot): boolean => s.kind === 'pdf' && s.docs.length > 0 && !isPristine(s)

export const applyLabel = (s: Snapshot): string => (s.docs.length > 1 ? 'Merge & apply changes' : 'Apply changes')

export function pageRefs(s: Snapshot): PageRef[] {
  const index = new Map(s.docs.map((d, i) => [d.id, i]))
  return s.pageOrder.map((p) => ({ doc: index.get(p.docId) ?? -1, page: p.page }))
}

/** The applied PDF becomes the one working document. */
export function withAppliedPdf(s: Snapshot, file: OutFile): Snapshot {
  const doc: PdfDoc = { id: newId(), name: file.name, bytes: file.bytes, pageCount: s.pageOrder.length }
  const note =
    s.docs.length > 1
      ? `Merged ${s.docs.length} files into ${doc.pageCount} page${doc.pageCount === 1 ? '' : 's'}.`
      : `Applied changes: ${doc.pageCount} page${doc.pageCount === 1 ? '' : 's'}.`
  return { ...s, docs: [doc], pageOrder: pagesOf(doc), result: { files: [file], note } }
}

export const docName = (s: Snapshot, docId: string): string => s.docs.find((d) => d.id === docId)?.name ?? ''

// ---------- Images ----------

export const canUseCrop = (s: Snapshot): boolean => s.kind !== 'pdf' && s.images.length === 1

export const canCrop = (s: Snapshot): boolean =>
  canUseCrop(s) && wouldCut(s.crop, s.images[0].width, s.images[0].height)

export function withCropBox(s: Snapshot, crop: CropBox | null): Snapshot {
  if (!canUseCrop(s)) return s
  const same =
    crop === s.crop ||
    (crop && s.crop && crop.x === s.crop.x && crop.y === s.crop.y && crop.w === s.crop.w && crop.h === s.crop.h)
  return same ? s : { ...s, crop }
}

/** The cropped image becomes the working file and the result. */
export function withCropped(s: Snapshot, out: CropOutput): Snapshot {
  const prev = s.images[0]
  const image: ImageItem = { ...prev, id: newId(), bytes: out.file.bytes, width: out.width, height: out.height }
  return {
    ...s,
    images: [image],
    crop: null,
    result: { files: [out.file], note: `Cropped to ${out.width} × ${out.height} px.` }
  }
}

export function withConverted(s: Snapshot, files: OutFile[], target: Format): Snapshot {
  const n = s.images.length
  const note =
    target === 'pdf'
      ? `Converted ${n} image${n === 1 ? '' : 's'} into one PDF.`
      : `Converted ${n} image${n === 1 ? '' : 's'} to ${label(target)}.`
  return { ...s, result: { files, note } }
}

export function summary(s: Snapshot): string {
  if (s.kind === 'pdf') {
    const n = s.docs.length
    return `${n} PDF${n === 1 ? '' : 's'} · ${s.pageOrder.length} page${s.pageOrder.length === 1 ? '' : 's'}`
  }
  if (s.kind) {
    const n = s.images.length
    if (n === 1) return `${label(s.kind)} · ${s.images[0].width} × ${s.images[0].height} px`
    return `${n} ${label(s.kind)} images`
  }
  return ''
}
