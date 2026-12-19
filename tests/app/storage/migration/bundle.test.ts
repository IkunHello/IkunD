import { describe, expect, test } from 'vitest'

import { createMemoryRecoveryStore } from '@/app/document/recovery/memory'
import {
  exportRecoveryMigrationBundle,
  importMigrationBundle,
  parseMigrationBundle,
  previewMigrationBundle
} from '@/app/storage/migration/bundle'

describe('storage/migration/bundle', () => {
  test('exports, validates, deduplicates, preserves conflicts, and rejects corrupted drafts', async () => {
    const source = createMemoryRecoveryStore()
    await source.write({
      id: 'doc-a',
      sessionId: 'sess-1',
      documentName: 'Homepage',
      figBytes: new Uint8Array([1, 2, 3, 4])
    })
    await source.write({
      id: 'doc-b',
      sessionId: 'sess-1',
      documentName: 'Icons',
      figBytes: new Uint8Array([5, 6, 7, 8])
    })

    const bundle = await exportRecoveryMigrationBundle(source, 'IkunD-Legacy')
    expect(bundle.schemaVersion).toBe(1)
    expect(bundle.drafts).toHaveLength(2)

    const parsed = parseMigrationBundle(JSON.stringify(bundle))
    expect(parsed).not.toBeNull()
    expect(parseMigrationBundle('{"schemaVersion":99}')).toBeNull()

    const target = createMemoryRecoveryStore()
    // Pre-seed doc-a with identical bytes (duplicate) and doc-b with different bytes (conflict).
    await target.write({
      id: 'doc-a',
      sessionId: 'sess-2',
      documentName: 'Homepage',
      figBytes: new Uint8Array([1, 2, 3, 4])
    })
    await target.write({
      id: 'doc-b',
      sessionId: 'sess-2',
      documentName: 'Icons Local',
      figBytes: new Uint8Array([9, 9, 9, 9])
    })

    // Add a corrupted draft with mismatched SHA-256.
    const mutated = {
      ...bundle,
      drafts: [
        ...bundle.drafts,
        {
          id: 'doc-bad',
          documentName: 'Corrupt',
          updatedAt: new Date().toISOString(),
          byteLength: 4,
          sha256: '0'.repeat(64),
          figBase64: bundle.drafts[0].figBase64
        }
      ]
    }

    const preview = await previewMigrationBundle(mutated, target)
    expect(preview.find((item) => item.id === 'doc-a')?.status).toBe('duplicate')
    expect(preview.find((item) => item.id === 'doc-b')?.status).toBe('conflict')
    expect(preview.find((item) => item.id === 'doc-bad')?.status).toBe('corrupted')

    const result = await importMigrationBundle(mutated, target)
    expect(result).toEqual({
      imported: 0,
      conflictsPreserved: 1,
      duplicatesSkipped: 1,
      corruptedRejected: 1
    })

    const all = await target.list()
    expect(all).toHaveLength(3)
    expect(all.some((item) => item.documentName === 'Icons Local')).toBe(true)
    expect(all.some((item) => item.documentName === 'Icons (导入副本)')).toBe(true)
  })
})
