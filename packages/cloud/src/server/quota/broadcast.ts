import type { CloudDatabase } from '#cloud/server/db'
import type { CloudPolicy } from '#cloud/server/policy/policy'
import { storageLimitReached } from '#cloud/server/policy/storage'
import {
  advanceWorkspaceAccess,
  notifyWorkspaceAccess
} from '#cloud/server/workspaces/collaboration'
import type { Kysely } from 'kysely'

export type StorageAccessBroadcastOptions = {
  policy?: CloudPolicy
  deploymentMode?: 'official' | 'self-hosted'
  onDocumentAccessChanged?: (documentId: string) => void
}

/**
 * Advances collaboration epochs and notifies live relay rooms across every workspace sharing the
 * same owner's storage pool, so open tabs immediately pick up read-only or restored edit access.
 */
export async function notifyOwnerStorageAccessChanged(
  database: Kysely<CloudDatabase>,
  workspaceId: string,
  onDocumentAccessChanged?: (documentId: string) => void
): Promise<void> {
  if (!onDocumentAccessChanged) return
  const workspace = await database
    .selectFrom('workspace')
    .select('ownerId')
    .where('id', '=', workspaceId)
    .executeTakeFirst()
  const workspaceIds = workspace?.ownerId
    ? (
        await database
          .selectFrom('workspace')
          .select('id')
          .where('ownerId', '=', workspace.ownerId)
          .orderBy('id')
          .execute()
      ).map((row) => row.id)
    : [workspaceId]
  await database.transaction().execute(async (tx) => {
    for (const id of workspaceIds) await advanceWorkspaceAccess(tx, id)
  })
  for (const id of workspaceIds) {
    await notifyWorkspaceAccess(database, id, onDocumentAccessChanged)
  }
}

/**
 * Compares the workspace's storage-full state before and after a mutation; only a transition
 * (full -> available or available -> full) broadcasts to open collaboration rooms.
 */
export async function notifyIfStorageLimitChanged(
  database: Kysely<CloudDatabase>,
  options: StorageAccessBroadcastOptions,
  workspaceId: string,
  wasFull: boolean
): Promise<boolean> {
  if (!options.onDocumentAccessChanged) return false
  const isFull = await storageLimitReached(
    database,
    options.policy,
    { workspaceId },
    options.deploymentMode ?? 'self-hosted'
  )
  if (isFull === wasFull) return false
  await notifyOwnerStorageAccessChanged(database, workspaceId, options.onDocumentAccessChanged)
  return true
}
