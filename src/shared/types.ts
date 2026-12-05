export type Format = 'pdf' | 'png' | 'jpg'
export type ImageFormat = Exclude<Format, 'pdf'>
export type Target = Format

/** A file read from disk; its format comes from magic bytes only. */
export interface LoadedFile {
  name: string
  format: Format
  bytes: Uint8Array
  /** PDF only */
  pageCount?: number
  /** Images only: dimensions after EXIF orientation, i.e. as displayed. */
  width?: number
  height?: number
}

export interface OpenResult {
  files: LoadedFile[]
  /** Human-readable problems, one per rejected file. */
  errors: string[]
}

/** Crop box as fractions (0–1) of the displayed image. */
export interface CropBox {
  x: number
  y: number
  w: number
  h: number
}

export interface PixelRect {
  left: number
  top: number
  width: number
  height: number
}

export interface OutFile {
  name: string
  mime: string
  bytes: Uint8Array
}

export interface NamedBytes {
  name: string
  bytes: Uint8Array
}

export interface PageRef {
  /** Index into the docs array passed alongside. */
  doc: number
  /** Zero-based page index in that doc. */
  page: number
}

export interface CropOutput {
  file: OutFile
  width: number
  height: number
}

export interface OutputReport {
  saved: string[]
  canceled: boolean
}

/** The API the preload script exposes on window.api. */
export interface FileToolApi {
  pathForFile(file: File): string
  openPaths(paths: string[]): Promise<OpenResult>
  pickFiles(): Promise<OpenResult>
  targets(format: Format): Promise<Target[]>
  applyPdf(docs: NamedBytes[], order: PageRef[]): Promise<OutFile>
  convertImages(images: NamedBytes[], target: Target): Promise<OutFile[]>
  cropImage(image: NamedBytes, box: CropBox): Promise<CropOutput>
  download(files: OutFile[]): Promise<OutputReport>
  saveAs(files: OutFile[]): Promise<OutputReport>
}

export const MIME: Record<Format, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg'
}
