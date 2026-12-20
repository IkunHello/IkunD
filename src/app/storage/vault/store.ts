import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { invoke } from '@tauri-apps/api/core'
import { revealItemInDir } from '@tauri-apps/plugin-opener'
import { ref } from 'vue'

import { randomHex } from '@open-pencil/std/random'

import { IS_TAURI } from '@/constants'

import type { VaultDocumentMeta, VaultSyncStatus } from './schema'

const BROWSER_DB_NAME = 'ikund-vault-v1'
const BROWSER_STORE_NAME = 'documents'

export interface VaultDocumentData extends VaultDocumentMeta {
  figBytes: Uint8Array
}

export interface VaultWriteParams {
  id: string
  name: string
  kind: string
  updatedAt?: string
  figBytes: Uint8Array
  cover?: Uint8Array | null
  syncStatus?: VaultSyncStatus
  remoteVersionId?: string
  remoteVersionFile?: string
  remoteSha256?: string
  remoteUpdatedAt?: string
  conflictOf?: string
}

export interface VaultMetaPatchParams {
  id: string
  name?: string
  syncStatus?: VaultSyncStatus
  remoteVersionId?: string
  remoteVersionFile?: string
  remoteSha256?: string
  remoteUpdatedAt?: string
  conflictOf?: string
}

interface BrowserVaultRecord {
  meta: VaultDocumentMeta
  figBytes: Uint8Array
  coverBytes?: Uint8Array
}

/** Reactive list of local managed-vault documents, sorted by updatedAt descending. */
export const vaultDocuments = ref<VaultDocumentMeta[]>([])
export const vaultLoading = ref(false)
export const vaultDirectoryPath = ref<string | null>(null)

export function createVaultDocumentId(): string {
  return `doc-${randomHex(8)}`
}

function openBrowserVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(BROWSER_DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(BROWSER_STORE_NAME)) {
        db.createObjectStore(BROWSER_STORE_NAME, { keyPath: 'meta.id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Failed to open browser vault DB'))
  })
}

async function browserList(): Promise<VaultDocumentMeta[]> {
  if (typeof indexedDB === 'undefined') return []
  const db = await openBrowserVaultDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BROWSER_STORE_NAME, 'readonly')
    const req = tx.objectStore(BROWSER_STORE_NAME).getAll()
    req.onsuccess = () => {
      const rows = (req.result as BrowserVaultRecord[]).map((r) => r.meta)
      rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      resolve(rows)
    }
    req.onerror = () => reject(req.error ?? new Error('Failed to list browser vault'))
  })
}

async function browserReadRecord(id: string): Promise<BrowserVaultRecord | null> {
  if (typeof indexedDB === 'undefined') return null
  const db = await openBrowserVaultDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BROWSER_STORE_NAME, 'readonly')
    const req = tx.objectStore(BROWSER_STORE_NAME).get(id)
    req.onsuccess = () => resolve((req.result as BrowserVaultRecord | undefined) ?? null)
    req.onerror = () => reject(req.error ?? new Error('Failed to read browser vault'))
  })
}

async function browserPutRecord(record: BrowserVaultRecord): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openBrowserVaultDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BROWSER_STORE_NAME, 'readwrite')
    tx.objectStore(BROWSER_STORE_NAME).put(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Failed to write browser vault'))
  })
}

async function browserDeleteRecord(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openBrowserVaultDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BROWSER_STORE_NAME, 'readwrite')
    tx.objectStore(BROWSER_STORE_NAME).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete browser vault document'))
  })
}

export async function getVaultDirectory(): Promise<string | null> {
  if (!IS_TAURI) return null
  const dir = await invoke<string>('vault_dir')
  vaultDirectoryPath.value = dir
  return dir
}

export async function revealVaultFolder(): Promise<void> {
  const dir = await getVaultDirectory()
  if (dir) {
    await revealItemInDir(dir)
  }
}

export async function listVaultDocuments(): Promise<VaultDocumentMeta[]> {
  if (IS_TAURI) {
    return invoke<VaultDocumentMeta[]>('vault_list')
  }
  return browserList()
}

export async function refreshVaultDocuments(): Promise<VaultDocumentMeta[]> {
  vaultLoading.value = true
  try {
    const list = await listVaultDocuments()
    vaultDocuments.value = list
    return list
  } finally {
    vaultLoading.value = false
  }
}

export async function readVaultDocument(id: string): Promise<VaultDocumentData | null> {
  if (IS_TAURI) {
    const raw = await invoke<(VaultDocumentMeta & { figBytes: number[] }) | null>('vault_read', {
      id
    })
    if (!raw) return null
    return {
      ...raw,
      figBytes: new Uint8Array(raw.figBytes)
    }
  }
  const record = await browserReadRecord(id)
  if (!record) return null
  return {
    ...record.meta,
    figBytes: record.figBytes
  }
}

export async function readVaultCover(id: string): Promise<Uint8Array | null> {
  if (IS_TAURI) {
    const raw = await invoke<number[] | null>('vault_read_cover', { id })
    return raw ? new Uint8Array(raw) : null
  }
  const record = await browserReadRecord(id)
  return record?.coverBytes ?? null
}

async function writeTauriVaultDocument(
  params: VaultWriteParams,
  updatedAt: string
): Promise<VaultDocumentMeta> {
  return invoke<VaultDocumentMeta>('vault_write', {
    input: {
      id: params.id,
      name: params.name,
      kind: params.kind,
      updatedAt,
      figBytes: Array.from(params.figBytes),
      cover: params.cover ? Array.from(params.cover) : null,
      syncStatus: params.syncStatus ?? null,
      remoteVersionId: params.remoteVersionId ?? null,
      remoteVersionFile: params.remoteVersionFile ?? null,
      remoteSha256: params.remoteSha256 ?? null,
      remoteUpdatedAt: params.remoteUpdatedAt ?? null,
      conflictOf: params.conflictOf ?? null
    }
  })
}

async function writeBrowserVaultDocument(
  params: VaultWriteParams,
  updatedAt: string
): Promise<VaultDocumentMeta> {
  const existing = await browserReadRecord(params.id)
  const digest = bytesToHex(sha256(params.figBytes))
  const existingStatus = existing?.meta.syncStatus
  const fallbackStatus: VaultSyncStatus =
    existingStatus === 'synced' ? 'pending' : (existingStatus ?? 'local')
  const meta: VaultDocumentMeta = {
    id: params.id,
    name: params.name.trim() || 'Untitled',
    kind: params.kind,
    createdAt: existing?.meta.createdAt ?? updatedAt,
    updatedAt,
    byteLength: params.figBytes.byteLength,
    sha256: digest,
    syncStatus: params.syncStatus ?? fallbackStatus,
    remoteVersionId: params.remoteVersionId ?? existing?.meta.remoteVersionId,
    remoteVersionFile: params.remoteVersionFile ?? existing?.meta.remoteVersionFile,
    remoteSha256: params.remoteSha256 ?? existing?.meta.remoteSha256,
    remoteUpdatedAt: params.remoteUpdatedAt ?? existing?.meta.remoteUpdatedAt,
    conflictOf: params.conflictOf ?? existing?.meta.conflictOf
  }
  await browserPutRecord({
    meta,
    figBytes: params.figBytes,
    coverBytes: params.cover ?? existing?.coverBytes
  })
  return meta
}

export async function writeVaultDocument(params: VaultWriteParams): Promise<VaultDocumentMeta> {
  const updatedAt = params.updatedAt ?? new Date().toISOString()
  const meta = IS_TAURI
    ? await writeTauriVaultDocument(params, updatedAt)
    : await writeBrowserVaultDocument(params, updatedAt)
  upsertReactiveMeta(meta)
  return meta
}

export async function patchVaultDocumentMeta(
  patch: VaultMetaPatchParams
): Promise<VaultDocumentMeta | null> {
  let updated: VaultDocumentMeta | null
  if (IS_TAURI) {
    updated = await invoke<VaultDocumentMeta | null>('vault_patch_meta', {
      patch: {
        id: patch.id,
        name: patch.name ?? null,
        syncStatus: patch.syncStatus ?? null,
        remoteVersionId: patch.remoteVersionId ?? null,
        remoteVersionFile: patch.remoteVersionFile ?? null,
        remoteSha256: patch.remoteSha256 ?? null,
        remoteUpdatedAt: patch.remoteUpdatedAt ?? null,
        conflictOf: patch.conflictOf ?? null
      }
    })
  } else {
    const existing = await browserReadRecord(patch.id)
    if (!existing) return null
    updated = { ...existing.meta }
    if (patch.name?.trim()) updated.name = patch.name.trim()
    if (patch.syncStatus) updated.syncStatus = patch.syncStatus
    if (patch.remoteVersionId) updated.remoteVersionId = patch.remoteVersionId
    if (patch.remoteVersionFile) updated.remoteVersionFile = patch.remoteVersionFile
    if (patch.remoteSha256) updated.remoteSha256 = patch.remoteSha256
    if (patch.remoteUpdatedAt) updated.remoteUpdatedAt = patch.remoteUpdatedAt
    if (patch.conflictOf) updated.conflictOf = patch.conflictOf
    await browserPutRecord({ ...existing, meta: updated })
  }
  if (updated) {
    upsertReactiveMeta(updated)
  }
  return updated
}

export async function removeVaultDocument(id: string): Promise<void> {
  if (IS_TAURI) {
    await invoke('vault_remove', { id })
  } else {
    await browserDeleteRecord(id)
  }
  vaultDocuments.value = vaultDocuments.value.filter((doc) => doc.id !== id)
}

function upsertReactiveMeta(meta: VaultDocumentMeta): void {
  const next = vaultDocuments.value.filter((item) => item.id !== meta.id)
  next.unshift(meta)
  next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  vaultDocuments.value = next
}
