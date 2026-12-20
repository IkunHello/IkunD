import { writeFile as tauriWrite } from '@tauri-apps/plugin-fs'

import { downloadBlob } from '@/app/document/io/browser'
import { readFigDocument } from '@/app/document/io/fig'
import { documentFileName } from '@/app/document/io/names'
import { chooseTauriFigSavePath } from '@/app/document/io/save/targets'
import type { OssRemoteDocMeta } from '@/app/integrations/storage/aliyun-oss/client'
import { bindStoreToVault, getVaultDocumentId } from '@/app/storage/vault/keeper'
import { readVaultDocument } from '@/app/storage/vault/store'
import { pullRemoteVaultDocument } from '@/app/storage/vault/sync'
import { figFile } from '@/app/tabs/open/fig'
import {
  failPreparation,
  releaseOpeningTab,
  reusableTabStore,
  showImportedGraph
} from '@/app/tabs/open/show'
import { getTabsSnapshot, switchTab } from '@/app/tabs/state'
import { IS_TAURI } from '@/constants'

function findOpenTabForVaultDoc(docId: string): string | null {
  for (const tab of getTabsSnapshot()) {
    if (tab.kind === 'document' && getVaultDocumentId(tab.store) === docId) {
      return tab.id
    }
  }
  return null
}

/**
 * Opens a managed Vault document in a tab (or switches to its existing tab if already open) and
 * binds real-time auto-save + background OSS sync to it.
 */
export async function openVaultDocumentInTab(docId: string): Promise<void> {
  const existingTabId = findOpenTabForVaultDoc(docId)
  if (existingTabId) {
    switchTab(existingTabId)
    return
  }

  const doc = await readVaultDocument(docId)
  if (!doc) {
    throw new Error('该文档已不存在于本地工作区。')
  }

  const opening = reusableTabStore()
  const { store } = opening
  const load = store.preparationController.begin({
    kind: 'document-open',
    subject: doc.name
  })
  let succeeded = false
  try {
    load.update({ phase: 'reading', detail: doc.name })
    const file = figFile(doc.figBytes, doc.name)
    load.update({ phase: 'decoding', detail: doc.name })
    const imported = await readFigDocument(file, load.signal)

    await showImportedGraph(
      store,
      imported,
      async () => {
        store.state.documentName = doc.name
        bindStoreToVault(store, doc.id)
      },
      load
    )
    succeeded = true
  } catch (error) {
    failPreparation(load, 'decode-failed', error)
    await releaseOpeningTab(opening, { keepRecovery: true })
    throw error
  } finally {
    if (succeeded) load.complete()
  }
}

/**
 * Downloads a cloud-only OSS v2 document into the local Vault (with SHA-256 verification) and
 * immediately opens it in an editor tab.
 */
export async function openRemoteVaultDocumentInTab(remoteMeta: OssRemoteDocMeta): Promise<void> {
  const existingTabId = findOpenTabForVaultDoc(remoteMeta.docId)
  if (existingTabId) {
    switchTab(existingTabId)
    return
  }
  await pullRemoteVaultDocument(remoteMeta)
  await openVaultDocumentInTab(remoteMeta.docId)
}

/** Exports a Vault document as a standalone `.fig` file to any folder chosen by the user. */
export async function exportVaultDocumentToDisk(docId: string): Promise<boolean> {
  const doc = await readVaultDocument(docId)
  if (!doc) return false
  const docKind = doc.kind === 'board' || doc.kind === 'slides' ? doc.kind : 'design'
  const fileName = documentFileName(doc.name, docKind)
  if (IS_TAURI) {
    const dest = await chooseTauriFigSavePath(docKind)
    if (!dest) return false
    await tauriWrite(dest, doc.figBytes)
    return true
  }
  downloadBlob(new Uint8Array(doc.figBytes), fileName, 'application/octet-stream')
  return true
}
