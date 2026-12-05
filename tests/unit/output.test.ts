import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeAll } from '../../src/main/services/output'

describe('writeAll', () => {
  it('never overwrites and sanitizes names', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'filetool-'))
    await writeFile(join(dir, 'a.pdf'), 'existing')
    const saved = await writeAll(dir, [
      { name: 'a.pdf', mime: 'application/pdf', bytes: new Uint8Array([1]) },
      { name: 'a.pdf', mime: 'application/pdf', bytes: new Uint8Array([2]) },
      { name: '../évil.png', mime: 'image/png', bytes: new Uint8Array([3]) }
    ])
    expect(saved.map((p) => p.slice(dir.length + 1))).toEqual(['a (1).pdf', 'a (2).pdf', 'evil.png'])
    expect((await readdir(dir)).sort()).toEqual(['a (1).pdf', 'a (2).pdf', 'a.pdf', 'evil.png'])
    expect(await readFile(join(dir, 'a.pdf'), 'utf8')).toBe('existing')
  })
})
