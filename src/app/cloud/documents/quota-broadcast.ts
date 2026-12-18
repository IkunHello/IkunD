import { getLocalCanvasStore } from '@/app/storage/local-store'
import { resumeStorageSync } from '@/app/storage/sync'

import { refreshStorageLimitedRooms } from '../rooms/live'
import { CLOUD_STORAGE_PROVIDER_ID } from '../sessions/token'

const QUOTA_BROADCAST_CHANNEL = 'ikund-storage-quota'

export type StorageQuotaBroadcastEvent = {
  type: 'storage-freed'
  workspaceId: string
  at: number
}

/**
 * Announces across browser tabs that storage space was freed, so open editor tabs immediately
 * retry parked quota-blocked saves and refresh read-only collaboration rooms without re-login.
 */
export function broadcastStorageQuotaChanged(workspaceId: string): void {
  const payload: StorageQuotaBroadcastEvent = {
    type: 'storage-freed',
    workspaceId,
    at: Date.now()
  }
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(QUOTA_BROADCAST_CHANNEL)
      channel.postMessage(payload)
      channel.close()
    } catch {
      // Fall through to same-tab recovery.
    }
  }
  void handleStorageQuotaFreed()
}

export async function handleStorageQuotaFreed(): Promise<void> {
  const store = getLocalCanvasStore()
  const metas = await store.listMetas().catch(() => [])
  const hasQuotaBlocked = metas.some(
    (meta) => meta.providerId === CLOUD_STORAGE_PROVIDER_ID && meta.syncStatus === 'quota'
  )
  if (hasQuotaBlocked) await resumeStorageSync()
  await refreshStorageLimitedRooms()
}

/** Listens for cross-tab storage cleanup events for as long as Cloud is running. */
export function watchStorageQuotaBroadcasts(): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined
  try {
    const channel = new BroadcastChannel(QUOTA_BROADCAST_CHANNEL)
    const onMessage = (event: MessageEvent<unknown>) => {
      const data = event.data as Partial<StorageQuotaBroadcastEvent> | null
      if (data?.type === 'storage-freed') void handleStorageQuotaFreed()
    }
    channel.addEventListener('message', onMessage)
    return () => {
      channel.removeEventListener('message', onMessage)
      channel.close()
    }
  } catch {
    return () => undefined
  }
}
