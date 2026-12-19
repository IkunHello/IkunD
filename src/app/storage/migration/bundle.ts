import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { fromUint8Array, isValid, toUint8Array } from 'js-base64'
import * as v from 'valibot'

import { randomHex } from '@open-pencil/std/random'

import { getRecoveryStore } from '@/app/document/recovery/store'
import type { RecoveryStore } from '@/app/document/recovery/types'

import {
  migrationBundleSchema,
  type MigrationBundle,
  type MigrationDraft
} from './schema'

export interface MigrationPreviewItem {
  id: string
  documentName: string
  byteLength: number
  sha256: string
  status: 'new' | 'duplicate' | 'conflict' | 'corrupted'
}

export interface MigrationImportResult {
  imported: number
  conflictsPreserved: number
  duplicatesSkipped: number
  corruptedRejected: number
}

const IMPORT_SESSION_ID = 'imported-migration-bundle'
/** Give Safari and desktop WebViews time to start the file download before revoking the blob URL. */
const BACKUP_DOWNLOAD_REVOKE_DELAY_MS = 1000

/** Triggers a local JSON download of a verified migration bundle. */
export function downloadMigrationBundle(bundle: MigrationBundle): void {
  const payload = JSON.stringify(bundle, null, 2)
  const blob = new Blob([payload], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `ikund-drafts-backup-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), BACKUP_DOWNLOAD_REVOKE_DELAY_MS)
}

function verifyDraftBytes(draft: MigrationDraft): Uint8Array | null {
  if (!isValid(draft.figBase64)) return null
  const bytes = toUint8Array(draft.figBase64)
  if (bytes.byteLength !== draft.byteLength) return null
  if (bytesToHex(sha256(bytes)) !== draft.sha256) return null
  return bytes
}

/**
 * Exports all current recovery drafts into a self-contained, SHA-256 verified migration bundle.
 * Credentials, tokens, and remote sessions are never included.
 */
export async function exportRecoveryMigrationBundle(
  store: RecoveryStore = getRecoveryStore(),
  sourceApp = 'IkunD'
): Promise<MigrationBundle> {
  const metas = await store.list()
  const drafts: MigrationDraft[] = []

  for (const meta of metas) {
    const snapshot = await store.read(meta.id)
    if (!snapshot) continue
    const digest = bytesToHex(sha256(snapshot.figBytes))
    drafts.push({
      id: snapshot.id,
      documentName: snapshot.documentName || 'Untitled',
      updatedAt: snapshot.updatedAt,
      byteLength: snapshot.figBytes.byteLength,
      sha256: digest,
      figBase64: fromUint8Array(snapshot.figBytes)
    })
  }

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    sourceApp,
    drafts
  }
}

/** Parses and validates a migration JSON string using Valibot. */
export function parseMigrationBundle(text: string): MigrationBundle | null {
  const parsed = v.safeParse(v.pipe(v.string(), v.parseJson(), migrationBundleSchema), text)
  return parsed.success ? parsed.output : null
}

/**
 * Previews every draft in a migration bundle against the target store: verifies SHA-256 digests
 * and classifies each item as new, duplicate, conflict, or corrupted.
 */
export async function previewMigrationBundle(
  bundle: MigrationBundle,
  store: RecoveryStore = getRecoveryStore()
): Promise<MigrationPreviewItem[]> {
  const existing = await store.list()
  const existingById = new Map(existing.map((entry) => [entry.id, entry]))
  const items: MigrationPreviewItem[] = []

  for (const draft of bundle.drafts) {
    const bytes = verifyDraftBytes(draft)
    if (!bytes) {
      items.push({
        id: draft.id,
        documentName: draft.documentName,
        byteLength: draft.byteLength,
        sha256: draft.sha256,
        status: 'corrupted'
      })
      continue
    }

    const match = existingById.get(draft.id)
    if (!match) {
      items.push({
        id: draft.id,
        documentName: draft.documentName,
        byteLength: draft.byteLength,
        sha256: draft.sha256,
        status: 'new'
      })
      continue
    }

    let existingDigest = match.sha256
    if (!existingDigest) {
      const full = await store.read(match.id)
      if (full) existingDigest = bytesToHex(sha256(full.figBytes))
    }

    items.push({
      id: draft.id,
      documentName: draft.documentName,
      byteLength: draft.byteLength,
      sha256: draft.sha256,
      status: existingDigest === draft.sha256 ? 'duplicate' : 'conflict'
    })
  }

  return items
}

/**
 * Imports verified drafts from a migration bundle into the recovery store.
 * - Identical SHA-256 duplicates are skipped.
 * - Conflicts (same ID, different content) are preserved as separate copies with a fresh ID.
 * - Corrupted entries (SHA-256 or byte length mismatch) are rejected.
 */
export async function importMigrationBundle(
  bundle: MigrationBundle,
  store: RecoveryStore = getRecoveryStore()
): Promise<MigrationImportResult> {
  const preview = await previewMigrationBundle(bundle, store)
  const statusByKey = new Map(preview.map((item) => [`${item.id}:${item.sha256}`, item.status]))
  const result: MigrationImportResult = {
    imported: 0,
    conflictsPreserved: 0,
    duplicatesSkipped: 0,
    corruptedRejected: 0
  }

  for (const draft of bundle.drafts) {
    const status = statusByKey.get(`${draft.id}:${draft.sha256}`) ?? 'corrupted'
    if (status === 'corrupted') {
      result.corruptedRejected++
      continue
    }
    if (status === 'duplicate') {
      result.duplicatesSkipped++
      continue
    }
    const bytes = verifyDraftBytes(draft)
    if (!bytes) {
      result.corruptedRejected++
      continue
    }
    if (status === 'conflict') {
      await store.write({
        id: `${draft.id}-imported-${randomHex(4)}`,
        sessionId: IMPORT_SESSION_ID,
        documentName: `${draft.documentName} (导入副本)`,
        figBytes: bytes
      })
      result.conflictsPreserved++
      continue
    }

    await store.write({
      id: draft.id,
      sessionId: IMPORT_SESSION_ID,
      documentName: draft.documentName,
      figBytes: bytes
    })
    result.imported++
  }

  return result
}
