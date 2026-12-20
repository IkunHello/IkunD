import type { EditorStore } from '@/app/editor/session'
import { drawHomeCardCover } from '@/app/recent-files'

import { patchVaultDocumentMeta, writeVaultDocument } from './store'
import { scheduleVaultSync } from './sync'

const storeVaultIds = new WeakMap<EditorStore, string>()

export function getVaultDocumentId(store: EditorStore): string | null {
  return storeVaultIds.get(store) ?? null
}

/**
 * Binds an open editor store to the managed local Vault (`$APP_DATA_DIR/vault/<docId>/` on
 * desktop, IndexedDB in browser preview). Every edit auto-saves locally without prompting for a
 * file path, and automatically queues background OSS sync when OSS backup mode is enabled.
 */
export function bindStoreToVault(store: EditorStore, docId: string): void {
  storeVaultIds.set(store, docId)
  store.state.autosaveEnabled = true

  store.setKeptDocumentSource({
    keep: async (file: File) => {
      const figBytes = new Uint8Array(await file.arrayBuffer())
      const cover = store.renderer ? drawHomeCardCover(store.graph, store.renderer) : null
      await writeVaultDocument({
        id: docId,
        name: store.state.documentName || 'Untitled',
        kind: store.state.documentKind,
        figBytes,
        cover
      })
      scheduleVaultSync(docId)
    }
  })

  store.onDocumentRenamed((nextName) => {
    void (async () => {
      try {
        await patchVaultDocumentMeta({ id: docId, name: nextName })
        scheduleVaultSync(docId)
      } catch (error: unknown) {
        console.warn('[Vault] Failed to persist document rename:', error)
      }
    })()
  })
}
