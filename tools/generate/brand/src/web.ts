import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import sharp from 'sharp'

import { brand } from './config.ts'

export type BrandFiles = Map<string, Buffer>

const APP_ICON_BG = brand.background

export async function generateWeb(root: string): Promise<BrandFiles> {
  const kitDir = join(root, 'assets/brand/ikund-brand-svg')
  const [
    appIconSvg,
    markLightSvg,
    markDarkSvg,
    markMicroLightSvg,
    markMicroDarkSvg,
    markMonoBlackSvg,
    markMonoWhiteSvg
  ] = await Promise.all([
    readFile(join(kitDir, 'ikund-app-icon-dark.svg')),
    readFile(join(kitDir, 'ikund-mark-light.svg')),
    readFile(join(kitDir, 'ikund-mark-dark.svg')),
    readFile(join(kitDir, 'ikund-mark-micro-light.svg')),
    readFile(join(kitDir, 'ikund-mark-micro-dark.svg')),
    readFile(join(kitDir, 'ikund-mark-mono-black.svg')),
    readFile(join(kitDir, 'ikund-mark-mono-white.svg'))
  ])

  const files: BrandFiles = new Map([
    ['brand/app-icon.svg', appIconSvg],
    ['brand/favicon.svg', appIconSvg],
    ['brand/bimi.svg', appIconSvg],
    ['brand/mark.svg', markLightSvg],
    ['brand/mark-dark.svg', markDarkSvg],
    ['brand/mark-micro.svg', markMicroLightSvg],
    ['brand/mark-micro-dark.svg', markMicroDarkSvg],
    ['brand/mark-mono.svg', markMonoBlackSvg],
    ['brand/mark-mono-dark.svg', markMonoWhiteSvg]
  ])

  const renderAppIcon = (size: number) =>
    sharp(appIconSvg, { density: 384 }).resize(size, size, {
      fit: 'contain',
      background: '#00000000'
    })

  for (const [name, size] of [
    ['app-icon-1024', 1024],
    ['favicon-96x96', 96],
    ['pwa-192', 192],
    ['pwa-512', 512]
  ] as const) {
    files.set(`brand/${name}.png`, await renderAppIcon(size).png().toBuffer())
  }

  const renderMarkDark = (size: number) =>
    sharp(markDarkSvg, { density: 384 }).resize(size, size, {
      fit: 'contain',
      background: '#00000000'
    })

  files.set(
    'apple-touch-icon.png',
    await sharp(await renderMarkDark(124).png().toBuffer())
      .flatten({ background: APP_ICON_BG })
      .ensureAlpha()
      .extend({ top: 28, bottom: 28, left: 28, right: 28, background: APP_ICON_BG })
      .png()
      .toBuffer()
  )
  files.set(
    'brand/pwa-maskable-512.png',
    await sharp(await renderMarkDark(280).png().toBuffer())
      .flatten({ background: APP_ICON_BG })
      .ensureAlpha()
      .extend({ top: 116, bottom: 116, left: 116, right: 116, background: APP_ICON_BG })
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
    const frame = await renderAppIcon(size).png().toBuffer()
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
