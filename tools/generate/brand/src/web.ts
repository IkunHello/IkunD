import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import sharp from 'sharp'

import { brand } from './config.ts'

export type BrandFiles = Map<string, Buffer>

export async function generateWeb(root: string): Promise<BrandFiles> {
  const photo = await readFile(join(root, 'assets/brand/ikund.png'))
  const files: BrandFiles = new Map()
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="32" height="32" viewBox="0 0 32 32"><image width="32" height="32" xlink:href="data:image/png;base64,${photo.toString('base64')}"/></svg>`
  )
  for (const name of [
    'app-icon',
    'favicon',
    'mark',
    'mark-dark',
    'mark-micro',
    'mark-micro-dark',
    'mark-mono',
    'mark-mono-dark',
    'bimi'
  ]) {
    files.set(`brand/${name}.svg`, svg)
  }
  const icon = (size: number) =>
    sharp(photo).resize(size, size, { fit: 'contain', background: '#00000000' })
  for (const [name, size] of [
    ['app-icon-1024', 1024],
    ['favicon-96x96', 96],
    ['pwa-192', 192],
    ['pwa-512', 512]
  ] as const) {
    files.set(`brand/${name}.png`, await icon(size).png().toBuffer())
  }
  const background = brand.background
  files.set(
    'apple-touch-icon.png',
    await sharp(await icon(180).png().toBuffer())
      .flatten({ background })
      .ensureAlpha()
      .png()
      .toBuffer()
  )
  files.set(
    'brand/pwa-maskable-512.png',
    await sharp(await icon(380).png().toBuffer())
      .flatten({ background })
      .ensureAlpha()
      .extend({ top: 66, bottom: 66, left: 66, right: 66, background })
      .png()
      .toBuffer()
  )
  // ICO directory followed by PNG frames.
  const sizes = [16, 32, 48]
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  const frames = [header]
  let offset = header.length
  for (const [index, size] of sizes.entries()) {
    const frame = await icon(size).png().toBuffer()
    const entry = 6 + index * 16
    header[entry] = header[entry + 1] = size
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(frame.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    frames.push(frame)
    offset += frame.length
  }
  files.set('favicon.ico', Buffer.concat(frames))
  return files
}
