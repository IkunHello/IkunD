import { invoke } from '@tauri-apps/api/core'
import { computed, watch } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'

import { isCloudBinding } from '@/app/cloud/integration'
import { DONATION_URL } from '@/app/donation'
import { useEditorStore } from '@/app/editor/active-store'
import { getVaultDocumentId } from '@/app/storage/vault/keeper'
import { activeTab, showsDocument } from '@/app/tabs'
import { canSelfUpdate } from '@/app/tauri/capabilities'
import { isTauri } from '@/app/tauri/env'

import type { AppMenuFeature } from './schema'

const store = useEditorStore()

const available: Record<AppMenuFeature, () => boolean> = {
  // Home and a New file tab hold no document, so they leave out what edits or shows one.
  document: () => showsDocument(),
  // Managed Vault and Cloud documents always auto-save; manual toggle is only for disk files.
  'local-file': () => {
    const activeStore = activeTab.value?.store
    return (
      store.hasWritableSource() &&
      !store.getStorageBinding() &&
      !(activeStore && getVaultDocumentId(activeStore))
    )
  },
  // Version history lives on the Cloud server that keeps the document.
  'cloud-document': () => isCloudBinding(store.getStorageBinding()),
  donation: () => DONATION_URL !== null,
  // The browser and packages a store or package manager updates have no updater to open.
  'self-update': () => canSelfUpdate(),
  // IkunD does not expose a minimap, including in native menus.
  minimap: () => false,
  // A board has no rulers, as FigJam has none.
  rulers: () => showsDocument() && resolveEditorProfile(store.state).rulers
}

/** Whether a menu item that waits for a feature shows; items without one always do. */
export function menuFeatureAvailable(feature: AppMenuFeature | undefined): boolean {
  return feature === undefined || available[feature]()
}

const availableFeatures = computed(() =>
  (Object.keys(available) as AppMenuFeature[]).filter((feature) => available[feature]())
)

/** Keeps the desktop menu's feature items in step: it builds them only once told they're on. */
export function watchNativeMenuFeatures(): () => void {
  return watch(
    availableFeatures,
    (features) => {
      if (!isTauri()) return
      invoke('set_native_menu_features', { features }).catch((error: unknown) => {
        console.warn('[Menu] Failed to update the native menu', error)
      })
    },
    { immediate: true }
  )
}
