import type { StorageProviderID, StorageQuotaShortfall } from '@/app/integrations/storage'

/** Where a stored canvas lives besides its provider; see `StorageLocation`. */
type LocalCanvasLocation = {
  profileId?: string
  containerId?: string
}

/**
 * `trashed`: the provider holds the document in its Trash, and saves wait for a restore.
 * `quota`: the workspace owner's storage is full; edits stay safe on device until space is freed.
 * `revoked`: this account lost edit access; sync stops without auto-uploading elsewhere.
 */
export type LocalSyncStatus =
  | 'synced'
  | 'pending'
  | 'error'
  | 'conflict'
  | 'trashed'
  | 'quota'
  | 'revoked'

/** Metadata for a stored canvas cached on device (document bytes stored separately). */
export type LocalCanvasMeta = LocalCanvasLocation & {
  id: string
  providerId: StorageProviderID
  name: string
  updatedAt: string
  /** Monotonic local revision; increments on each local write. */
  revision: number
  syncStatus: LocalSyncStatus
  lastSyncedAt: string | null
  lastSyncError: string | null
  /** Soft-deleted; hidden from UI until remote delete completes. */
  tombstoned: boolean
  hasFig: boolean
  hasThumb: boolean
  /** Size of the cached fig blob in bytes (set on write; backfilled by eviction). */
  figSize?: number
  /** Last time this canvas was opened on this device (LRU eviction key). */
  lastOpenedAt?: string
  /** The provider revision the local bytes were edited from, when the provider tracks them. */
  remoteRevision?: string | null
  /** Last uploaded/downloaded file title, retained even when the server retitles the page. */
  lastSyncedName?: string
  /** The newer provider revision found when an upload conflicted, kept until resolved. */
  conflictRevision?: string | null
  /** Byte shortfall reported when a Cloud save hit the owner's storage limit. */
  quotaShortfall?: StorageQuotaShortfall | null
  /** The Cloud account that wrote this local copy, so signing out isolates it from other accounts. */
  accountId?: string | null
}

/** Index-only row for remote canvases not yet downloaded (no fig body). */
export type LocalCanvasIndexInput = Omit<
  LocalCanvasMeta,
  'hasFig' | 'hasThumb' | 'tombstoned' | 'revision'
> & {
  revision?: number
  hasFig?: boolean
  hasThumb?: boolean
}

export type LocalCanvasWriteInput = LocalCanvasLocation & {
  id: string
  providerId: StorageProviderID
  name: string
  updatedAt?: string
  /** The `.fig`; a Blob, as a save produces, is stored without being read into memory. */
  figBytes: Uint8Array | Blob
  thumbBytes?: Uint8Array | null
  /**
   * The cover the save drew for a provider that shows one, as Cloud's gallery does; a write
   * without one drops the cover an earlier write left, which no longer matches the file.
   */
  coverBytes?: Uint8Array | null
  /** If set, keep this revision; otherwise increment from existing. */
  revision?: number
  syncStatus?: LocalSyncStatus
  /** Replaces the base revision, as when the bytes come straight from the provider. */
  remoteRevision?: string | null
  /** The Cloud account that owns this local copy. */
  accountId?: string | null
}

/** The state a copy must still be in for a conditional removal to go ahead. */
export type LocalCanvasState = Pick<LocalCanvasMeta, 'revision' | 'syncStatus' | 'tombstoned'>
