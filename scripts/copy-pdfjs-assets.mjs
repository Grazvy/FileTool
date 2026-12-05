// Copies pdf.js runtime data (CMaps, standard fonts, wasm decoders, ICC profiles)
// into the renderer's public folder so previews work fully offline.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const pkgDir = dirname(require.resolve('pdfjs-dist/package.json'))
const dest = join(root, 'src/renderer/public/pdfjs')

rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  const src = join(pkgDir, dir)
  if (existsSync(src)) cpSync(src, join(dest, dir), { recursive: true })
}
console.log('pdf.js assets copied to', dest)
