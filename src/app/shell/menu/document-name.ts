import { createEventHook } from '@vueuse/core'
import { computed, onScopeDispose } from 'vue'

import { useInlineRename } from '@open-pencil/vue/editor/inline-rename'

import type { EditorStore } from '@/app/editor/active-store'

const DOCUMENT_NAME_ID = 'document-name'
const documentRenameHook = createEventHook<EditorStore>()

/** Triggers inline document rename for `store` from menus or shortcuts. */
export function triggerDocumentRename(store: EditorStore): void {
  void documentRenameHook.trigger(store)
}

export function useDocumentNameRename(store: EditorStore) {
  const rename = useInlineRename<'document-name'>((_id, name) => {
    store.renameDocument(name)
  })
  const editingName = computed(() => rename.editingId.value === DOCUMENT_NAME_ID)

  function startRename() {
    rename.start(DOCUMENT_NAME_ID, store.state.documentName)
  }

  function commitRename(e: Event) {
    rename.commit(DOCUMENT_NAME_ID, e)
  }

  const stop = documentRenameHook.on((target) => {
    if (target === store) startRename()
  })
  onScopeDispose(() => stop.off())

  return { rename, editingName, startRename, commitRename }
}
