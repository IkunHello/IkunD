#!/usr/bin/env node
/**
 * Builds the standalone IkunD static download website into `dist-website/`.
 * Contains zero editor bundles, zero Cloud/API routes, and zero third-party analytics.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'

const repoRoot = process.cwd()
const srcDir = resolve(repoRoot, 'website')
const outDir = resolve(repoRoot, 'dist-website')

if (!existsSync(srcDir)) {
  console.error(`Missing website source directory: ${srcDir}`)
  process.exit(1)
}

rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })
cpSync(srcDir, outDir, { recursive: true })

mkdirSync(resolve(outDir, 'brand'), { recursive: true })
cpSync(resolve(repoRoot, 'assets/brand/mark.svg'), resolve(outDir, 'brand/mark.svg'))
cpSync(resolve(repoRoot, 'assets/brand/ikund.png'), resolve(outDir, 'brand/ikund.png'))
cpSync(resolve(repoRoot, 'LICENSE'), resolve(outDir, 'LICENSE'))

process.stdout.write(`Built standalone static download website into ${outDir}\n`)
