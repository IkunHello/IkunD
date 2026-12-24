#!/usr/bin/env bun
/**
 * Generates Windows NSIS installer branding bitmaps (24-bit uncompressed BMP):
 *   - desktop/windows/installer-sidebar.bmp (164 x 314, Welcome & Finish pages)
 *   - desktop/windows/installer-header.bmp  (150 x 57,  Header banner on inner pages)
 *
 * Usage:
 *   bun tools/generate/brand/src/nsis.ts [--preview-dir <dir>]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'

import sharp from 'sharp'

import { repositoryRoot } from './config.ts'

/**
 * Encodes a raw RGB buffer (3 bytes/pixel, top-down) into a standard Windows 24-bit
 * uncompressed BMP (BITMAPFILEHEADER + BITMAPINFOHEADER, bottom-up BGR with 4-byte row padding).
 */
function encodeBmp24(rgbBuffer: Buffer, width: number, height: number): Buffer {
  const rowStride = Math.ceil((width * 3) / 4) * 4
  const pixelArraySize = rowStride * height
  const fileSize = 54 + pixelArraySize
  const bmp = Buffer.alloc(fileSize)

  // BITMAPFILEHEADER (14 bytes)
  bmp.write('BM', 0, 2, 'ascii')
  bmp.writeUInt32LE(fileSize, 2)
  bmp.writeUInt32LE(0, 6)
  bmp.writeUInt32LE(54, 10)

  // BITMAPINFOHEADER (40 bytes)
  bmp.writeUInt32LE(40, 14)
  bmp.writeInt32LE(width, 18)
  bmp.writeInt32LE(height, 22)
  bmp.writeUInt16LE(1, 26)
  bmp.writeUInt16LE(24, 28)
  bmp.writeUInt32LE(0, 30)
  bmp.writeUInt32LE(pixelArraySize, 34)
  bmp.writeInt32LE(2835, 38)
  bmp.writeInt32LE(2835, 42)
  bmp.writeUInt32LE(0, 46)
  bmp.writeUInt32LE(0, 50)

  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 3
    const dstRow = 54 + y * rowStride
    for (let x = 0; x < width; x++) {
      const s = srcRow + x * 3
      const d = dstRow + x * 3
      bmp[d] = rgbBuffer[s + 2] ?? 0
      bmp[d + 1] = rgbBuffer[s + 1] ?? 0
      bmp[d + 2] = rgbBuffer[s] ?? 0
    }
  }
  return bmp
}

const sidebarSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314" viewBox="0 0 164 314" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="164" y2="314" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#09090B"/>
      <stop offset="58%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#172554"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.88" r="0.65">
      <stop offset="0%" stop-color="#2563EB" stop-opacity="0.48"/>
      <stop offset="100%" stop-color="#2563EB" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="tile" x1="50" y1="54" x2="114" y2="118" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#222328"/>
      <stop offset="100%" stop-color="#0C0D10"/>
    </linearGradient>
    <pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse">
      <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#FFFFFF" stroke-opacity="0.045" stroke-width="1"/>
    </pattern>
  </defs>

  <rect width="164" height="314" fill="url(#bg)"/>
  <rect width="164" height="314" fill="url(#grid)"/>
  <rect width="164" height="314" fill="url(#glow)"/>
  <rect x="0" y="0" width="164" height="3" fill="#2563EB"/>

  <!-- Vector selection frame motif behind icon -->
  <rect x="44" y="48" width="76" height="76" rx="18" stroke="#3B82F6" stroke-opacity="0.28" stroke-width="1" stroke-dasharray="3 3"/>
  <rect x="41.5" y="45.5" width="5" height="5" rx="1" fill="#09090B" stroke="#60A5FA" stroke-width="1.2"/>
  <rect x="117.5" y="45.5" width="5" height="5" rx="1" fill="#09090B" stroke="#60A5FA" stroke-width="1.2"/>
  <rect x="41.5" y="121.5" width="5" height="5" rx="1" fill="#09090B" stroke="#60A5FA" stroke-width="1.2"/>
  <rect x="117.5" y="121.5" width="5" height="5" rx="1" fill="#09090B" stroke="#60A5FA" stroke-width="1.2"/>

  <!-- Official IkunD dark app icon tile (64x64) -->
  <g transform="translate(50 54)">
    <rect x="0.5" y="0.5" width="63" height="63" rx="14.4" fill="url(#tile)" stroke="#FFFFFF" stroke-opacity="0.16"/>
    <g transform="translate(9.39 10.24) scale(0.68)">
      <rect x="11" y="10" width="10.5" height="44" fill="#FFFFFF"/>
      <path d="M27.5 10H36C48.15 10 55.5 18.4 55.5 32C55.5 45.6 48.15 54 36 54H27.5V43.5H35.5C41.8 43.5 45 38.9 45 32C45 25.1 41.8 20.5 35.5 20.5H27.5V10Z" fill="#2563EB"/>
    </g>
  </g>

  <!-- Brand Wordmark -->
  <text x="82" y="158" text-anchor="middle" fill="#FFFFFF" font-family="Segoe UI, Microsoft YaHei, Arial, sans-serif" font-size="25" font-weight="700" letter-spacing="-0.6">Ikun<tspan fill="#3B82F6">D</tspan></text>
  <rect x="68" y="170" width="28" height="2.5" rx="1.25" fill="#2563EB"/>

  <!-- Tagline -->
  <text x="82" y="194" text-anchor="middle" fill="#CBD5E1" font-family="Microsoft YaHei, Segoe UI, sans-serif" font-size="11.5" font-weight="500">设计稿留在自己手里</text>
  <text x="82" y="212" text-anchor="middle" fill="#64748B" font-family="Segoe UI, Arial, sans-serif" font-size="9" font-weight="600" letter-spacing="1.4">DESKTOP STUDIO</text>

  <!-- Bottom feature pills -->
  <g transform="translate(22 246)">
    <rect width="120" height="22" rx="11" fill="#FFFFFF" fill-opacity="0.06" stroke="#FFFFFF" stroke-opacity="0.1"/>
    <circle cx="14" cy="11" r="3" fill="#2563EB"/>
    <text x="24" y="14.5" fill="#E2E8F0" font-family="Microsoft YaHei, Segoe UI, sans-serif" font-size="9.5">本地优先 · 自动落盘</text>
  </g>
  <g transform="translate(22 274)">
    <rect width="120" height="22" rx="11" fill="#FFFFFF" fill-opacity="0.06" stroke="#FFFFFF" stroke-opacity="0.1"/>
    <circle cx="14" cy="11" r="3" fill="#60A5FA"/>
    <text x="24" y="14.5" fill="#E2E8F0" font-family="Microsoft YaHei, Segoe UI, sans-serif" font-size="9.5">免注册 · 私有 OSS</text>
  </g>
</svg>
`

const headerSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="150" height="57" viewBox="0 0 150 57" fill="none">
  <rect width="150" height="57" fill="#FFFFFF"/>
  <g transform="translate(24 12.5)">
    <rect x="0.25" y="0.25" width="31.5" height="31.5" rx="7.2" fill="#0F172A" stroke="#1E293B" stroke-width="0.5"/>
    <g transform="translate(4.7 5.1) scale(0.34)">
      <rect x="11" y="10" width="10.5" height="44" fill="#FFFFFF"/>
      <path d="M27.5 10H36C48.15 10 55.5 18.4 55.5 32C55.5 45.6 48.15 54 36 54H27.5V43.5H35.5C41.8 43.5 45 38.9 45 32C45 25.1 41.8 20.5 35.5 20.5H27.5V10Z" fill="#2563EB"/>
    </g>
    <text x="41" y="23" fill="#111110" font-family="Segoe UI, Arial, sans-serif" font-size="21" font-weight="700" letter-spacing="-0.6">Ikun<tspan fill="#2563EB">D</tspan></text>
  </g>
  <rect x="0" y="55" width="150" height="2" fill="#2563EB"/>
</svg>
`

async function renderBmp(
  svg: string,
  width: number,
  height: number,
  outPath: string,
  previewPath: string | null
) {
  const { data, info } = await sharp(Buffer.from(svg), { density: 288 })
    .resize(width, height, { fit: 'fill' })
    .flatten({ background: '#09090B' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  writeFileSync(outPath, encodeBmp24(data, info.width, info.height))

  if (previewPath) {
    await sharp(Buffer.from(svg), { density: 288 })
      .resize(width * 2, height * 2, { fit: 'fill' })
      .png()
      .toFile(previewPath)
  }
}

const outDir = join(repositoryRoot, 'desktop/windows')
mkdirSync(outDir, { recursive: true })

const previewIdx = process.argv.indexOf('--preview-dir')
const previewArg = previewIdx >= 0 ? process.argv[previewIdx + 1] : undefined
const previewDir = previewArg ? resolve(previewArg) : null
if (previewDir) mkdirSync(previewDir, { recursive: true })

await renderBmp(
  sidebarSvg,
  164,
  314,
  join(outDir, 'installer-sidebar.bmp'),
  previewDir ? join(previewDir, 'installer-sidebar-preview.png') : null
)
await renderBmp(
  headerSvg,
  150,
  57,
  join(outDir, 'installer-header.bmp'),
  previewDir ? join(previewDir, 'installer-header-preview.png') : null
)

process.stdout.write(
  'Generated desktop/windows/installer-sidebar.bmp (164x314) and installer-header.bmp (150x57)\n'
)
