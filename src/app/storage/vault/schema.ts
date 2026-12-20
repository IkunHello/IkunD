import * as v from 'valibot'

export const vaultSyncStatusSchema = v.picklist([
  'local',
  'pending',
  'syncing',
  'synced',
  'cloud',
  'conflict',
  'error'
])

export const vaultDocumentMetaSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  name: v.string(),
  kind: v.string(),
  createdAt: v.string(),
  updatedAt: v.string(),
  byteLength: v.number(),
  sha256: v.string(),
  syncStatus: vaultSyncStatusSchema,
  remoteVersionId: v.optional(v.string()),
  remoteVersionFile: v.optional(v.string()),
  remoteSha256: v.optional(v.string()),
  remoteUpdatedAt: v.optional(v.string()),
  conflictOf: v.optional(v.string())
})

export const ossRemoteDocMetaSchema = v.object({
  schemaVersion: v.number(),
  docId: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  name: v.string(),
  kind: v.string(),
  updatedAt: v.string(),
  latestVersionId: v.string(),
  latestVersionFile: v.string(),
  sha256: v.string(),
  byteLength: v.number(),
  hasCover: v.optional(v.boolean(), false)
})

export type VaultSyncStatus = v.InferOutput<typeof vaultSyncStatusSchema>
export type VaultDocumentMeta = v.InferOutput<typeof vaultDocumentMetaSchema>
export type OssRemoteDocumentMeta = v.InferOutput<typeof ossRemoteDocMetaSchema>
