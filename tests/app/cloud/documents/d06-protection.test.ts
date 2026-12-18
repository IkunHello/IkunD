import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { openCachedCloudDocument } from '@/app/cloud/documents/offline'
import {
  cloudSyncState,
  hasAnyLocalPersistenceFailure,
  hasLocalPersistenceFailed,
  markLocalPersistenceFailed
} from '@/app/cloud/documents/status'
import { forgetCloudAccountCopies } from '@/app/cloud/sessions/forget'
import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/sessions/token'
import { createMemoryRecoveryStore } from '@/app/document/recovery/memory'
import { resetRecoveryStoreForTests } from '@/app/document/recovery/store'
import type { EditorStore } from '@/app/editor/session'
import {
  resetStorageProviderRegistryForTests,
  StorageAccessRevokedError,
  StorageProviderRegistry,
  StorageQuotaExceededError,
  StorageRevisionConflictError,
  type StorageAdapter,
  type StorageLocation
} from '@/app/integrations/storage'
import { createMemoryLocalCanvasStore, type LocalCanvasStore } from '@/app/storage/local-store'
import { resetLocalCanvasStoreForTests } from '@/app/storage/local-store/store'
import {
  createMemoryOutbox,
  getOutbox,
  keepBothVersions,
  kickSyncEngine,
  persistStorageCanvasLocally,
  resetOutboxForTests,
  resumeStorageSync
} from '@/app/storage/sync'
import { isParkedJob } from '@/app/storage/sync/types'

const location: StorageLocation = {
  providerId: CLOUD_STORAGE_PROVIDER_ID,
  profileId: 'server-ikund',
  containerId: 'ws-main'
}

function createFakeCloudProvider() {
  const documents = new Map<string, { bytes: Uint8Array; revision: string; name: string }>()
  let counter = 0
  let quotaFull = false
  let revoked = false
  let putCalls = 0
  const adapter: StorageAdapter = {
    async testConnection() {
      return { ok: true, message: '' }
    },
    async listDocuments() {
      return [...documents].map(([id, doc]) => ({
        id,
        name: doc.name,
        updatedAt: '',
        revision: doc.revision
      }))
    },
    async getDocument(id) {
      const doc = documents.get(id)
      if (!doc) throw new Error('missing')
      return { bytes: doc.bytes, revision: doc.revision }
    },
    async putDocument(id, bytes, metadata, _progress, options) {
      putCalls += 1
      if (revoked) {
        throw new StorageAccessRevokedError('You no longer have permission to edit this file')
      }
      if (quotaFull) {
        throw new StorageQuotaExceededError('Cloud storage is full', {
          requiredBytes: bytes.byteLength,
          availableBytes: 18 * 1024 * 1024,
          shortfallBytes: Math.max(0, bytes.byteLength - 18 * 1024 * 1024)
        })
      }
      const current = documents.get(id)
      const base = options?.baseRevision ?? null
      if (current && current.revision !== base) {
        throw new StorageRevisionConflictError(current.revision)
      }
      counter += 1
      documents.set(id, { bytes, revision: `r${counter}`, name: metadata.name })
      return { revision: `r${counter}` }
    },
    async deleteDocument(id) {
      documents.delete(id)
    },
    async getUsage() {
      return { bytesUsed: 0, objectCount: 0, documentCount: documents.size }
    }
  }
  return {
    adapter,
    documents,
    setQuotaFull(full: boolean) {
      quotaFull = full
    },
    setRevoked(value: boolean) {
      revoked = value
    },
    putCalls: () => putCalls,
    saveElsewhere(id: string, bytes: Uint8Array) {
      counter += 1
      const name = documents.get(id)?.name ?? id
      documents.set(id, { bytes, revision: `r${counter}`, name })
    }
  }
}

let store: LocalCanvasStore
let provider: ReturnType<typeof createFakeCloudProvider>

beforeEach(() => {
  store = createMemoryLocalCanvasStore()
  provider = createFakeCloudProvider()
  resetLocalCanvasStoreForTests(store)
  resetOutboxForTests(createMemoryOutbox())
  resetRecoveryStoreForTests(createMemoryRecoveryStore())
  resetStorageProviderRegistryForTests(
    new StorageProviderRegistry([
      {
        id: CLOUD_STORAGE_PROVIDER_ID,
        label: 'IkunD',
        description: '',
        preferenceFields: [],
        credentialFields: [],
        createAdapter: () => provider.adapter
      }
    ])
  )
})

afterEach(() => {
  resetLocalCanvasStoreForTests()
  resetOutboxForTests()
  resetRecoveryStoreForTests()
  resetStorageProviderRegistryForTests()
})

/** Runs the sync engine until the outbox has no ready jobs left. */
async function drain() {
  for (let round = 0; round < 200; round++) {
    await kickSyncEngine()
    const ready = (await getOutbox().list()).filter((job) => job.nextAttemptAt <= Date.now())
    if (ready.length === 0) return
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  throw new Error('The sync engine did not settle')
}

describe('D06 editor quota protection, offline reconnect, and conflict safety', () => {
  test('parks quota-exceeded uploads with shortfall details and resumes after space is freed', async () => {
    provider.setQuotaFull(true)
    const bytes = new Uint8Array(32 * 1024 * 1024)
    bytes[0] = 7
    await persistStorageCanvasLocally({
      ...location,
      canvasId: 'doc-quota',
      name: 'Landing Page',
      figBytes: bytes,
      accountId: 'user-owner'
    })
    await drain()

    const meta = await store.getMeta('doc-quota')
    expect(meta?.syncStatus).toBe('quota')
    expect(meta?.quotaShortfall).toEqual({
      requiredBytes: 32 * 1024 * 1024,
      availableBytes: 18 * 1024 * 1024,
      shortfallBytes: 14 * 1024 * 1024
    })
    expect(cloudSyncState(meta, false, true)).toBe('quota')
    expect(provider.putCalls()).toBe(1)
    const jobs = await getOutbox().list()
    expect(jobs).toHaveLength(1)
    expect(isParkedJob(jobs[0]!)).toBe(true)
    // Local edits remain intact on device.
    expect((await store.readFig('doc-quota'))?.[0]).toBe(7)

    // Space is freed -> resuming sync uploads cleanly and clears shortfall.
    provider.setQuotaFull(false)
    await resumeStorageSync()
    await drain()

    const synced = await store.getMeta('doc-quota')
    expect(synced?.syncStatus).toBe('synced')
    expect(synced?.quotaShortfall).toBeNull()
    expect(provider.documents.has('doc-quota')).toBe(true)
  })

  test('T08: offline edit + peer save -> reconnect preserves both versions without overwriting peer', async () => {
    // Initial synced document at r1.
    await persistStorageCanvasLocally({
      ...location,
      canvasId: 'doc-t08',
      name: 'Poster',
      figBytes: new Uint8Array([1, 2, 3]),
      accountId: 'user-a'
    })
    await drain()
    expect((await store.getMeta('doc-t08'))?.remoteRevision).toBe('r1')

    // Peer saves r2 while this user edits locally from r1.
    provider.saveElsewhere('doc-t08', new Uint8Array([9, 9, 9]))
    await persistStorageCanvasLocally({
      ...location,
      canvasId: 'doc-t08',
      name: 'Poster',
      figBytes: new Uint8Array([4, 5, 6]),
      accountId: 'user-a'
    })
    await drain()

    const conflicted = await store.getMeta('doc-t08')
    expect(conflicted?.syncStatus).toBe('conflict')
    expect(conflicted?.conflictRevision).toBe('r2')
    // Peer's r2 on server was NOT overwritten.
    expect([...provider.documents.get('doc-t08')!.bytes]).toEqual([9, 9, 9])

    // Keeping both preserves the user's offline edits in a separate copy and keeps peer's r2 intact.
    const copyId = await keepBothVersions('doc-t08', 'Poster (conflict copy)')
    await drain()
    expect([...provider.documents.get('doc-t08')!.bytes]).toEqual([9, 9, 9])
    expect([...provider.documents.get(copyId)!.bytes]).toEqual([4, 5, 6])
  })

  test('revoked member stops syncing without retrying or uploading elsewhere', async () => {
    provider.setRevoked(true)
    await persistStorageCanvasLocally({
      ...location,
      canvasId: 'doc-revoked',
      name: 'Shared Deck',
      figBytes: new Uint8Array([10, 20]),
      accountId: 'user-removed'
    })
    await drain()

    const meta = await store.getMeta('doc-revoked')
    expect(meta?.syncStatus).toBe('revoked')
    expect(cloudSyncState(meta, false, true)).toBe('revoked')
    expect(provider.putCalls()).toBe(1)
    expect(provider.documents.size).toBe(0)
    const jobs = await getOutbox().list()
    expect(jobs).toHaveLength(1)
    expect(isParkedJob(jobs[0]!)).toBe(true)
  })

  test('tracks local persistence failure state separately from cloud sync state', () => {
    const fakeStore = {} as EditorStore
    expect(hasLocalPersistenceFailed(fakeStore)).toBe(false)
    expect(hasAnyLocalPersistenceFailure()).toBe(false)

    markLocalPersistenceFailed(fakeStore, true)
    expect(hasLocalPersistenceFailed(fakeStore)).toBe(true)
    expect(hasAnyLocalPersistenceFailure()).toBe(true)

    markLocalPersistenceFailed(fakeStore, false)
    expect(hasLocalPersistenceFailed(fakeStore)).toBe(false)
    expect(hasAnyLocalPersistenceFailure()).toBe(false)
  })

  test('isolates cached cloud documents and recovery snapshots across accounts on sign-out', async () => {
    await store.writeCanvas({
      id: 'doc-private',
      providerId: CLOUD_STORAGE_PROVIDER_ID,
      profileId: 'server-ikund',
      containerId: 'ws-main',
      name: 'Secret',
      figBytes: new Uint8Array([1, 2]),
      syncStatus: 'pending',
      accountId: 'account-alice'
    })
    const openedAsBob = await openCachedCloudDocument('doc-private', {
      id: 'server-ikund',
      url: 'https://ikund.example.com',
      account: { id: 'account-bob', name: 'Bob', email: 'bob@example.com' }
    })
    expect(openedAsBob).toBe(false)

    const recovery = createMemoryRecoveryStore()
    resetRecoveryStoreForTests(recovery)
    await recovery.write({
      id: 'rec-alice',
      sessionId: 'sess-1',
      documentName: 'Alice Unsaved',
      figBytes: new Uint8Array([5]),
      scope: { serverId: 'server-ikund', accountId: 'account-alice', workspaceId: 'ws-main' }
    })
    await recovery.write({
      id: 'rec-local',
      sessionId: 'sess-1',
      documentName: 'Local Draft',
      figBytes: new Uint8Array([6])
    })

    await forgetCloudAccountCopies('server-ikund')
    const remaining = await recovery.list()
    expect(remaining.map((item) => item.id)).toEqual(['rec-local'])
  })
})
