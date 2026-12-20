import { showOpenURLDialog } from '@/app/document/io/url/dialog'
import { openFileDialog } from '@/app/shell/menu/files'
import {
  activeTab,
  closeTab,
  createDocumentTab,
  openNewFileTab,
  switchAdjacentTab
} from '@/app/tabs'

/** File and tab actions shared by the browser menu and the desktop menu. */
export function createTabMenuActions(): Partial<Record<string, () => void>> {
  return {
    new: () => createDocumentTab('design'),
    'new-board': () => createDocumentTab('board'),
    'new-slides': () => createDocumentTab('slides'),
    'new-tab': () => openNewFileTab(),
    open: () => void openFileDialog(),
    'open-url': showOpenURLDialog,
    close: () => {
      if (activeTab.value) void closeTab(activeTab.value.id)
    },
    'previous-tab': () => switchAdjacentTab(-1),
    'next-tab': () => switchAdjacentTab(1)
  }
}
