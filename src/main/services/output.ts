import { constants } from 'node:fs'
import { access, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { safeFilename } from '@shared/filename'
import type { OutFile } from '@shared/types'

const extFromMime = (mime: string): string =>
  mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'bin'

async function exists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

/** "name.pdf", then "name (1).pdf", "name (2).pdf"… until the path is free and not taken by this batch. */
export async function uniquePath(dir: string, name: string, taken: Set<string> = new Set()): Promise<string> {
  const ext = extname(name)
  const base = name.slice(0, name.length - ext.length)
  for (let n = 0; ; n++) {
    const candidate = join(dir, n === 0 ? name : `${base} (${n})${ext}`)
    if (!taken.has(candidate) && !(await exists(candidate))) return candidate
  }
}

/** Write files into dir without overwriting anything; returns the written paths. */
export async function writeAll(dir: string, files: OutFile[]): Promise<string[]> {
  const taken = new Set<string>()
  const saved: string[] = []
  for (const f of files) {
    const path = await uniquePath(dir, safeFilename(f.name, extFromMime(f.mime)), taken)
    taken.add(path)
    await writeFile(path, f.bytes, { flag: 'wx' })
    saved.push(path)
  }
  return saved
}

export { extFromMime }
