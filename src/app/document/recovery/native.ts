import { invoke } from '@tauri-apps/api/core'

import type {
  RecoverySnapshot,
  RecoverySnapshotInput,
  RecoverySnapshotMeta,
  RecoveryStore
} from '@/app/document/recovery/types'

interface NativeRecoverySnapshotData extends RecoverySnapshotMeta {
  figBytes: number[]
}

/**
 * Disk-backed recovery store for the Tauri desktop app.
 * Persists atomic, SHA-256 verified snapshots under `$APP_DATA_DIR/recovery/` independent of
 * WebView IndexedDB so upgrades or cache resets never drop unsaved drafts.
 */
export function createNativeRecoveryStore(): RecoveryStore {
  return {
    async list(): Promise<RecoverySnapshotMeta[]> {
      return invoke<RecoverySnapshotMeta[]>('recovery_list')
    },

    async read(id: string): Promise<RecoverySnapshot | null> {
      const data = await invoke<NativeRecoverySnapshotData | null>('recovery_read', { id })
      if (!data) return null
      return {
        ...data,
        figBytes: new Uint8Array(data.figBytes)
      }
    },

    async readCover(id: string): Promise<Uint8Array | null> {
      const bytes = await invoke<number[] | null>('recovery_read_cover', { id })
      return bytes ? new Uint8Array(bytes) : null
    },

    async write(input: RecoverySnapshotInput): Promise<RecoverySnapshotMeta> {
      return invoke<RecoverySnapshotMeta>('recovery_write', {
        input: {
          id: input.id,
          sessionId: input.sessionId,
          documentName: input.documentName || 'Untitled',
          updatedAt: new Date().toISOString(),
          figBytes: Array.from(input.figBytes),
          cover: input.cover ? Array.from(input.cover) : null,
          scope: input.scope ?? null
        }
      })
    },

    async remove(id: string): Promise<void> {
      await invoke('recovery_remove', { id })
    },

    async claim(id: string, sessionId: string): Promise<void> {
      await invoke('recovery_claim', { id, sessionId })
    },

    async clear(): Promise<void> {
      await invoke('recovery_clear')
    }
  }
}
