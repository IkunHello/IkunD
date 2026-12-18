import { tryOnScopeDispose, useOnline } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'

import type { StorageDocumentBinding } from '@/app/integrations/storage/types'
import { getLocalCanvasStore, type LocalCanvasMeta } from '@/app/storage/local-store'
import {
  localPersistenceFailedStores,
  markLocalPersistenceFailed,
  hasLocalPersistenceFailed,
  hasAnyLocalPersistenceFailure
} from '@/app/storage/sync/local-failure'
import { pendingSyncCount, syncUIState, uploadProgressByCanvas } from '@/app/storage/sync'
import { onStorageWorkspaceEvent } from '@/app/storage/workspace/events'

import { cloudServerHost } from '../servers/address'
import { findCloudServer } from '../servers/store'
import { cloudConnection } from '../sessions/connection'
import { CLOUD_STORAGE_PROVIDER_ID } from '../sessions/token'

/** Where a Cloud document stands between this device and the server. */
export type CloudSyncState =
  | 'synced'
  | 'uploading'
  | 'pending'
  | 'offline'
  | 'conflict'
  | 'error'
  | 'trashed'
  | 'quota'
  | 'revoked'

export {
  hasAnyLocalPersistenceFailure,
  hasLocalPersistenceFailed,
  localPersistenceFailedStores,
  markLocalPersistenceFailed
}

/** The signed-in Cloud account ID for a storage location, or null when not a signed-in Cloud server. */
export function cloudAccountIdForLocation(location: {
  providerId: string
  profileId?: string
}): string | null {
  if (location.providerId !== CLOUD_STORAGE_PROVIDER_ID || !location.profileId) return null
  return cloudConnection(location.profileId).account?.id ?? null
}

/**
 * The state from what this device recorded about the document: a choice to make or a failure
 * first, then an upload in flight, then changes waiting — offline or not — and otherwise saved.
 */
export function cloudSyncState(
  meta:
    | (Pick<LocalCanvasMeta, 'syncStatus'> & Partial<Pick<LocalCanvasMeta, 'lastSyncError'>>)
    | null,
  uploading: boolean,
  online: boolean
): CloudSyncState {
  if (meta?.syncStatus === 'conflict') return 'conflict'
  if (meta?.syncStatus === 'quota') return 'quota'
  if (meta?.syncStatus === 'revoked') return 'revoked'
  if (meta?.syncStatus === 'error') return 'error'
  if (meta?.syncStatus === 'trashed') return 'trashed'
  if (uploading) return 'uploading'
  if (meta?.syncStatus === 'pending') {
    if (!online) return 'offline'
    return meta.lastSyncError ? 'error' : 'pending'
  }
  return 'synced'
}

export function isCloudBinding(binding: StorageDocumentBinding | null): boolean {
  return binding?.providerId === CLOUD_STORAGE_PROVIDER_ID
}

/** Documents on this device with changes that have not reached this server yet. */
export async function unsentCloudDocumentCount(serverId: string): Promise<number> {
  const metas = await getLocalCanvasStore().listMetas()
  return metas.filter(
    (meta) =>
      meta.providerId === CLOUD_STORAGE_PROVIDER_ID &&
      meta.profileId === serverId &&
      meta.syncStatus !== 'synced'
  ).length
}

/** The open document's Cloud status, kept current while the component using it lives. */
export function useCloudDocumentStatus(binding: () => StorageDocumentBinding | null) {
  const meta = shallowRef<LocalCanvasMeta | null>(null)
  const online = useOnline()
  let reading = 0

  async function refresh(): Promise<void> {
    const current = binding()
    const read = ++reading
    const next =
      isCloudBinding(current) && current
        ? await getLocalCanvasStore().getMeta(current.documentId)
        : null
    if (read === reading) meta.value = next
  }

  watch([binding, syncUIState, pendingSyncCount], () => void refresh(), {
    immediate: true
  })
  tryOnScopeDispose(
    onStorageWorkspaceEvent((event) => {
      if (event.documentId && event.documentId === binding()?.documentId) void refresh()
    })
  )

  const location = computed(() => {
    const current = binding()
    if (!current || !isCloudBinding(current) || !current.profileId) return null
    const server = findCloudServer(current.profileId)
    if (!server) return null
    const connection = cloudConnection(server.id)
    const workspace = connection.workspaces.find(
      (candidate) => candidate.id === current.containerId
    )
    return {
      serverId: server.id,
      host: cloudServerHost(server.url),
      workspace: workspace?.name,
      role: workspace?.role ?? null,
      isOwner: workspace?.owner === true
    }
  })

  const state = computed(() => {
    const current = binding()
    if (!location.value || !current) return null
    return cloudSyncState(
      meta.value,
      uploadProgressByCanvas.value.has(current.documentId),
      online.value
    )
  })

  return { state, location, meta }
}
