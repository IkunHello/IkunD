import { reactive } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import {
  ossSyncListDocs,
  ossSyncPullCover,
  ossSyncPullVersion,
  ossSyncPushDoc,
  type OssRemoteDocMeta
} from '@/app/integrations/storage/aliyun-oss/client'
import { aliyunOssProfile } from '@/app/integrations/storage/aliyun-oss/store'
import { IS_TAURI } from '@/constants'

import {
  createVaultDocumentId,
  patchVaultDocumentMeta,
  readVaultCover,
  readVaultDocument,
  refreshVaultDocuments,
  writeVaultDocument
} from './store'

import type { VaultDocumentMeta } from './schema'

const VAULT_SYNC_DEBOUNCE_MS = 10_000

export type VaultGlobalSyncStatus = 'idle' | 'syncing' | 'offline' | 'error'

export const vaultSyncState = reactive<{
  status: VaultGlobalSyncStatus
  pendingIds: string[]
  lastSyncedAt: string | null
  lastError: string | null
  remoteOnlyDocs: OssRemoteDocMeta[]
}>({
  status: 'idle',
  pendingIds: [],
  lastSyncedAt: null,
  lastError: null,
  remoteOnlyDocs: []
})

let syncTimer: ReturnType<typeof setTimeout> | null = null
let activeSyncPromise: Promise<void> | null = null

export function scheduleVaultSync(docId: string): void {
  const profile = aliyunOssProfile.value
  if (!IS_TAURI || !profile || profile.mode !== 'backup') return
  if (!vaultSyncState.pendingIds.includes(docId)) {
    vaultSyncState.pendingIds.push(docId)
  }
  if (syncTimer) {
    clearTimeout(syncTimer)
  }
  syncTimer = setTimeout(() => {
    syncTimer = null
    void flushVaultSyncQueue()
  }, VAULT_SYNC_DEBOUNCE_MS)
}

export async function flushVaultSyncQueue(): Promise<void> {
  if (syncTimer) {
    clearTimeout(syncTimer)
    syncTimer = null
  }
  const profile = aliyunOssProfile.value
  if (!IS_TAURI || !profile || profile.mode !== 'backup') return
  if (vaultSyncState.pendingIds.length === 0) return

  vaultSyncState.status = 'syncing'
  vaultSyncState.lastError = null

  const queue = [...vaultSyncState.pendingIds]
  for (const docId of queue) {
    try {
      await patchVaultDocumentMeta({ id: docId, syncStatus: 'syncing' })
      await ossSyncPushDoc(profile, docId)
      vaultSyncState.pendingIds = vaultSyncState.pendingIds.filter((id) => id !== docId)
      vaultSyncState.lastSyncedAt = new Date().toISOString()
    } catch (error) {
      const msg = errorMessage(error)
      vaultSyncState.lastError = msg
      vaultSyncState.status = 'error'
      await patchVaultDocumentMeta({ id: docId, syncStatus: 'error' })
      return
    }
  }

  await refreshVaultDocuments()
  vaultSyncState.status = 'idle'
}

async function forkLocalConflictCopy(local: VaultDocumentMeta): Promise<void> {
  const data = await readVaultDocument(local.id)
  if (!data) return
  const cover = await readVaultCover(local.id)
  const forkId = createVaultDocumentId()
  await writeVaultDocument({
    id: forkId,
    name: `${local.name} (冲突副本)`,
    kind: local.kind,
    updatedAt: local.updatedAt,
    figBytes: data.figBytes,
    cover,
    syncStatus: 'conflict',
    conflictOf: local.id
  })
}

async function reconcileSingleDoc(
  local: VaultDocumentMeta,
  remote: OssRemoteDocMeta
): Promise<void> {
  const profile = aliyunOssProfile.value
  if (!profile) return

  if (local.sha256 === remote.sha256) {
    if (local.syncStatus !== 'synced' || local.remoteVersionId !== remote.latestVersionId) {
      await patchVaultDocumentMeta({
        id: local.id,
        syncStatus: 'synced',
        remoteVersionId: remote.latestVersionId,
        remoteVersionFile: remote.latestVersionFile,
        remoteSha256: remote.sha256,
        remoteUpdatedAt: remote.updatedAt
      })
    }
    return
  }

  const remoteUnchanged = local.remoteSha256 === remote.sha256
  if (remoteUnchanged) {
    if (profile.mode === 'backup' && !vaultSyncState.pendingIds.includes(local.id)) {
      vaultSyncState.pendingIds.push(local.id)
    }
    return
  }

  const localUnchanged = Boolean(local.remoteSha256 && local.sha256 === local.remoteSha256)
  if (localUnchanged) {
    await ossSyncPullVersion<VaultDocumentMeta>(profile, remote)
    return
  }

  // Both local and remote changed independently: preserve local work as a conflict fork first,
  // then pull remote latest so neither version is ever silently overwritten.
  await forkLocalConflictCopy(local)
  await ossSyncPullVersion<VaultDocumentMeta>(profile, remote)
}

export async function syncVaultWithOss(): Promise<void> {
  if (activeSyncPromise) return activeSyncPromise
  const profile = aliyunOssProfile.value
  if (!IS_TAURI || !profile) {
    vaultSyncState.remoteOnlyDocs = []
    vaultSyncState.status = 'idle'
    return
  }

  const task = (async () => {
    vaultSyncState.status = 'syncing'
    vaultSyncState.lastError = null
    try {
      const localDocs = await refreshVaultDocuments()
      const remoteDocs = await ossSyncListDocs(profile)
      const localMap = new Map(localDocs.map((d) => [d.id, d]))
      const remoteMap = new Map(remoteDocs.map((d) => [d.docId, d]))

      const remoteOnly: OssRemoteDocMeta[] = []
      for (const remote of remoteDocs) {
        const local = localMap.get(remote.docId)
        if (!local) {
          remoteOnly.push(remote)
          if (remote.hasCover) {
            void ossSyncPullCover(profile, remote.docId).catch(() => undefined)
          }
        } else {
          await reconcileSingleDoc(local, remote)
        }
      }
      vaultSyncState.remoteOnlyDocs = remoteOnly

      if (profile.mode === 'backup') {
        for (const local of localDocs) {
          if (!remoteMap.has(local.id) && !vaultSyncState.pendingIds.includes(local.id)) {
            vaultSyncState.pendingIds.push(local.id)
          }
        }
        await flushVaultSyncQueue()
      }

      await refreshVaultDocuments()
      vaultSyncState.lastSyncedAt = new Date().toISOString()
      vaultSyncState.status = 'idle'
    } catch (error) {
      vaultSyncState.lastError = errorMessage(error)
      vaultSyncState.status = 'error'
    }
  })()

  activeSyncPromise = task
  try {
    await task
  } finally {
    activeSyncPromise = null
  }
}

export async function pullRemoteVaultDocument(
  remoteMeta: OssRemoteDocMeta
): Promise<VaultDocumentMeta> {
  const profile = aliyunOssProfile.value
  if (!IS_TAURI || !profile) {
    throw new Error('未配置阿里云 OSS，无法拉取云端文档。')
  }
  const meta = await ossSyncPullVersion<VaultDocumentMeta>(profile, remoteMeta)
  vaultSyncState.remoteOnlyDocs = vaultSyncState.remoteOnlyDocs.filter(
    (item) => item.docId !== remoteMeta.docId
  )
  await refreshVaultDocuments()
  return meta
}
