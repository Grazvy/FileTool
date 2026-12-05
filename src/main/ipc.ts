import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { safeFilename } from '@shared/filename'
import type { CropBox, Format, LoadedFile, NamedBytes, OpenResult, OutFile, OutputReport, PageRef, Target } from '@shared/types'
import { detectFormat } from './services/detect'
import { applyPdf, pageCount } from './services/pdf'
import { convertImages, cropImage, imageSize } from './services/image'
import { targetsFor } from './services/capabilities'
import { extFromMime, writeAll } from './services/output'

const MAX_BYTES = 512 * 1024 * 1024

/** Read files from disk and keep those whose magic bytes match a supported format. */
export async function openPaths(paths: string[]): Promise<OpenResult> {
  const files: LoadedFile[] = []
  const errors: string[] = []
  for (const path of paths) {
    const name = basename(path)
    try {
      const data = await readFile(path)
      if (data.byteLength > MAX_BYTES) throw new Error('File is larger than 512 MB.')
      const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      const format = detectFormat(bytes)
      if (!format) throw new Error('Not a PDF, PNG or JPG file.')
      const file: LoadedFile = { name, format, bytes }
      if (format === 'pdf') file.pageCount = await pageCount(bytes)
      else Object.assign(file, await imageSize(bytes))
      files.push(file)
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return { files, errors }
}

const win = (e: IpcMainInvokeEvent): BrowserWindow | undefined => BrowserWindow.fromWebContents(e.sender) ?? undefined

const asBytes = (b: unknown): Uint8Array => {
  if (b instanceof Uint8Array) return b
  throw new Error('Expected bytes.')
}
const named = (list: NamedBytes[]): NamedBytes[] => list.map((n) => ({ name: String(n.name), bytes: asBytes(n.bytes) }))
const outFiles = (list: OutFile[]): OutFile[] =>
  list.map((f) => ({ name: String(f.name), mime: String(f.mime), bytes: asBytes(f.bytes) }))

async function saveAs(parent: BrowserWindow | undefined, files: OutFile[]): Promise<OutputReport> {
  if (files.length === 1) {
    const f = files[0]
    const ext = extFromMime(f.mime)
    const opts = {
      defaultPath: safeFilename(f.name, ext),
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
    }
    const r = parent ? await dialog.showSaveDialog(parent, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return { saved: [], canceled: true }
    // The user picked this path in the save panel (which already confirmed any overwrite);
    // only the name is restricted to printable ASCII.
    const dir = r.filePath.slice(0, r.filePath.length - basename(r.filePath).length)
    const target = dir + safeFilename(basename(r.filePath), ext)
    await writeFile(target, f.bytes)
    return { saved: [target], canceled: false }
  }
  const opts = {
    title: 'Choose a folder for the files',
    buttonLabel: 'Save here',
    properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>
  }
  const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
  if (r.canceled || r.filePaths.length === 0) return { saved: [], canceled: true }
  return { saved: await writeAll(r.filePaths[0], files), canceled: false }
}

export function registerIpc(): void {
  ipcMain.handle('files:open', (_e, paths: string[]) => openPaths(paths.map(String)))

  ipcMain.handle('files:pick', async (e) => {
    const opts = {
      title: 'Choose files',
      properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>
    }
    const parent = win(e)
    const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled) return { files: [], errors: [] }
    return openPaths(r.filePaths)
  })

  ipcMain.handle('capabilities:targets', (_e, format: Format) => targetsFor(format))
  ipcMain.handle('pdf:apply', (_e, docs: NamedBytes[], order: PageRef[]) =>
    applyPdf(
      named(docs),
      order.map((r) => ({ doc: Number(r.doc), page: Number(r.page) }))
    )
  )
  ipcMain.handle('image:convert', (_e, images: NamedBytes[], target: Target) => convertImages(named(images), target))
  ipcMain.handle('image:crop', (_e, image: NamedBytes, box: CropBox) => cropImage(named([image])[0], box))
  ipcMain.handle('output:download', async (_e, files: OutFile[]) => ({
    saved: await writeAll(app.getPath('downloads'), outFiles(files)),
    canceled: false
  }))
  ipcMain.handle('output:saveAs', (e, files: OutFile[]) => saveAs(win(e), outFiles(files)))
}
