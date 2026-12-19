#!/usr/bin/env node
/**
 * Generates and verifies IkunD desktop release manifests for Tauri auto-updates and the static
 * download website.
 *
 * Outputs into `--out-dir`:
 *   - latest.json     (Tauri v2 updater feed: windows-x86_64, darwin-aarch64, darwin-x86_64)
 *   - downloads.json  (Static website installer manifest: .exe / .dmg first-install packages)
 *   - SHA256SUMS.txt  (Standard SHA-256 checksums for all release binaries)
 *
 * Usage:
 *   node tools/release/ikund-desktop/generate-manifests.mjs \
 *     --version 1.0.0 \
 *     --artifacts-dir ./release-artifacts \
 *     --base-url https://github.com/IkunHello/IkunD-Releases/releases/download/v1.0.0 \
 *     --out-dir ./release-manifests \
 *     --channel stable \
 *     --notes "首个本地桌面正式版"
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    const next = argv[i + 1]
    if (!next || next.startsWith('--')) {
      args[key] = true
    } else {
      args[key] = next
      i++
    }
  }
  return args
}

function sha256File(filePath) {
  const hash = createHash('sha256')
  hash.update(readFileSync(filePath))
  return hash.digest('hex')
}

function readSignature(sigPath) {
  if (!existsSync(sigPath)) {
    throw new Error(`Missing required Tauri signature file: ${sigPath}`)
  }
  const content = readFileSync(sigPath, 'utf8').trim()
  if (content.length < 32) {
    throw new Error(`Invalid or empty signature file: ${sigPath}`)
  }
  return content
}

function requireFile(dir, fileName) {
  const full = join(dir, fileName)
  if (!existsSync(full)) {
    throw new Error(`Missing required release artifact: ${fileName} (expected at ${full})`)
  }
  const size = statSync(full).size
  if (size <= 0) {
    throw new Error(`Release artifact is empty: ${fileName}`)
  }
  return {
    fileName,
    fullPath: full,
    size,
    sha256: sha256File(full)
  }
}

export function buildReleaseManifests({
  version,
  artifactsDir,
  baseURL,
  channel = 'stable',
  notes = '',
  pubDate = new Date().toISOString(),
  signingStatus = '公开测试版（Tauri 更新已签名，系统级公证待补齐）'
}) {
  if (!SEMVER_RE.test(version)) {
    throw new Error(`Invalid semantic version: ${version}`)
  }
  if (!['stable', 'staging'].includes(channel)) {
    throw new Error(`Channel must be 'stable' or 'staging', received: ${channel}`)
  }
  const parsedBase = new URL(baseURL)
  if (parsedBase.protocol !== 'https:') {
    throw new Error(`Release baseURL must use HTTPS, received: ${baseURL}`)
  }
  const cleanBase = baseURL.replace(/\/+$/, '')

  const winExe = requireFile(artifactsDir, `IkunD_${version}_x64-setup.exe`)
  const winSig = readSignature(join(artifactsDir, `${winExe.fileName}.sig`))

  const macArmDmg = requireFile(artifactsDir, `IkunD_${version}_aarch64.dmg`)
  const macArmTar = requireFile(artifactsDir, `IkunD_${version}_aarch64.app.tar.gz`)
  const macArmSig = readSignature(join(artifactsDir, `${macArmTar.fileName}.sig`))

  const macX64Dmg = requireFile(artifactsDir, `IkunD_${version}_x64.dmg`)
  const macX64Tar = requireFile(artifactsDir, `IkunD_${version}_x64.app.tar.gz`)
  const macX64Sig = readSignature(join(artifactsDir, `${macX64Tar.fileName}.sig`))

  const latestJSON = {
    version,
    notes,
    pub_date: pubDate,
    platforms: {
      'windows-x86_64': {
        signature: winSig,
        url: `${cleanBase}/${winExe.fileName}`
      },
      'darwin-aarch64': {
        signature: macArmSig,
        url: `${cleanBase}/${macArmTar.fileName}`
      },
      'darwin-x86_64': {
        signature: macX64Sig,
        url: `${cleanBase}/${macX64Tar.fileName}`
      }
    }
  }

  // Website download manifest strictly exposes first-install packages (.exe / .dmg), never .app.tar.gz.
  const downloadsJSON = {
    schemaVersion: 1,
    channel,
    version,
    pubDate,
    notes,
    signingStatus,
    checksumsUrl: `${cleanBase}/SHA256SUMS.txt`,
    installers: [
      {
        id: 'windows-x64',
        platform: 'windows',
        arch: 'x64',
        label: 'Windows (x64)',
        requirement: 'Windows 10 / 11 (64-bit)',
        fileName: winExe.fileName,
        url: `${cleanBase}/${winExe.fileName}`,
        size: winExe.size,
        sha256: winExe.sha256
      },
      {
        id: 'macos-arm64',
        platform: 'macos',
        arch: 'arm64',
        label: 'macOS (Apple Silicon)',
        requirement: 'macOS 13.0+ (M1 / M2 / M3 / M4)',
        fileName: macArmDmg.fileName,
        url: `${cleanBase}/${macArmDmg.fileName}`,
        size: macArmDmg.size,
        sha256: macArmDmg.sha256
      },
      {
        id: 'macos-x64',
        platform: 'macos',
        arch: 'x64',
        label: 'macOS (Intel)',
        requirement: 'macOS 13.0+ (x86_64)',
        fileName: macX64Dmg.fileName,
        url: `${cleanBase}/${macX64Dmg.fileName}`,
        size: macX64Dmg.size,
        sha256: macX64Dmg.sha256
      }
    ]
  }

  const allFiles = [winExe, macArmDmg, macArmTar, macX64Dmg, macX64Tar]
  const sha256Sums = `${allFiles.map((f) => `${f.sha256}  ${f.fileName}`).join('\n')}\n`

  return { latestJSON, downloadsJSON, sha256Sums }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2))
  if (!args.version || !args['artifacts-dir'] || !args['base-url'] || !args['out-dir']) {
    console.error(
      'Usage: generate-manifests.mjs --version <semver> --artifacts-dir <dir> --base-url <https-url> --out-dir <dir> [--channel stable|staging] [--notes <text>]'
    )
    process.exit(1)
  }

  const { latestJSON, downloadsJSON, sha256Sums } = buildReleaseManifests({
    version: String(args.version),
    artifactsDir: String(args['artifacts-dir']),
    baseURL: String(args['base-url']),
    channel: args.channel ? String(args.channel) : 'stable',
    notes: args.notes ? String(args.notes) : '',
    signingStatus: args['signing-status']
      ? String(args['signing-status'])
      : '公开测试版（Tauri 更新已签名，系统级公证待补齐）'
  })

  const outDir = String(args['out-dir'])
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'latest.json'), `${JSON.stringify(latestJSON, null, 2)}\n`, 'utf8')
  writeFileSync(
    join(outDir, 'downloads.json'),
    `${JSON.stringify(downloadsJSON, null, 2)}\n`,
    'utf8'
  )
  writeFileSync(join(outDir, 'SHA256SUMS.txt'), sha256Sums, 'utf8')
  process.stdout.write(
    `Generated verified ${downloadsJSON.channel} manifests for IkunD ${downloadsJSON.version} in ${outDir}\n`
  )
}
