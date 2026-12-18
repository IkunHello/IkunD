import type { CloudServer } from '@/app/cloud/servers/store'
import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/sessions/token'
import { getLocalCanvasStore } from '@/app/storage/local-store'
import { openStorageDocumentInNewTab } from '@/app/tabs'

/** A network failure may reopen an existing local copy, never fetch a new or historical file. */
export async function openCachedCloudDocument(documentId: string, server: CloudServer) {
  if (!server.account) return false
  const local = await getLocalCanvasStore().getMeta(documentId)
  if (
    !local?.hasFig ||
    local.tombstoned ||
    local.profileId !== server.id ||
    local.providerId !== CLOUD_STORAGE_PROVIDER_ID ||
    (local.accountId && local.accountId !== server.account.id)
  )
    return false
  await openStorageDocumentInNewTab(
    {
      id: local.id,
      name: local.name,
      updatedAt: local.updatedAt,
      revision: local.remoteRevision ?? null
    },
    {
      providerId: CLOUD_STORAGE_PROVIDER_ID,
      profileId: server.id,
      containerId: local.containerId
    }
  )
  return true
}
