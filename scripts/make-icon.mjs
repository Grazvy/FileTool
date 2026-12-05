// Renders build/icon.svg to build/icon.png (1024 px). electron-builder turns it into icon.icns.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../build')
await sharp(readFileSync(join(dir, 'icon.svg')), { density: 72 })
  .resize(1024, 1024)
  .png()
  .toFile(join(dir, 'icon.png'))
console.log('build/icon.png written')
