import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const svg = readFileSync(join(root, 'public/icon.svg'))
const sizes = [16, 48, 128]

for (const size of sizes) {
  const png = await sharp(svg).resize(size, size).png().toBuffer()
  writeFileSync(join(root, `public/icon${size}.png`), png)
  console.log(`wrote icon${size}.png (${png.length} bytes)`)
}
